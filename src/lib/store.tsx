import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAnalytics, resetAnalyticsData, setAnalyticsCollectionEnabled } from '@react-native-firebase/analytics';
import { AppleAuthProvider, GoogleAuthProvider, onAuthStateChanged, signInWithEmailAndPassword, updateProfile, signInWithCredential, signOut as fbSignOut, type User } from '@react-native-firebase/auth';
import { getCrashlytics, setCrashlyticsCollectionEnabled, setUserId } from '@react-native-firebase/crashlytics';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from '@react-native-firebase/firestore';
import { getMessaging, requestPermission, subscribeToTopic, unsubscribeFromTopic, AuthorizationStatus } from '@react-native-firebase/messaging';
import { GoogleSignin, isCancelledResponse } from '@react-native-google-signin/google-signin';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, useColorScheme } from 'react-native';
import { auth, call, db, GOOGLE_WEB_CLIENT_ID } from './firebase';
import type { Article } from './news';
import { dark, light, type Colors } from './theme';
import { EMPTY_INTERESTS, learn, type Interests } from './foryou';
import { setTeamAdFree } from './premium';

export type ThemeMode = 'system' | 'light' | 'dark';

type Persisted = {
  theme: ThemeMode;
  textScale: number;
  bookmarks: Article[];
  hidden: string[];
  read: string[];
  /** Manşet bildirimleri: null = henüz sorulmadı */
  notify: boolean | null;
  analytics: boolean;
  /** İlçem: ana akışın süzüldüğü ilçe (null = tüm Ordu) */
  ilce: string | null;
  /** Son dakika bildirimleri: tüm Ordu mu, yalnızca seçilen ilçeler mi (en fazla 3) */
  notifyMode: 'all' | 'ilce';
  notifyIlceler: string[];
  /** Son dakikada istenmeyen kategoriler */
  notifyMuted: string[];
  /** Şu an abone olunan konular (değişiklikleri bulmak için) */
  topics: string[];
  /** İlk açılış tanıtımı gösterildi mi */
  welcomed: boolean;
  /** Sabah 08:00 / akşam 19:00 bülten bildirimi */
  notifyBulletin: boolean;
  /** Ordu takımlarının maç günü ve sonuç bildirimi */
  notifyMatch: boolean;
  /** "Senin için" sıralaması */
  personalize: boolean;
  /** Cihazda tutulan okuma ilgileri (sunucuya gitmez) */
  interests: Interests;
};

const KEY = 'ordu-haber:v1';
const DEFAULTS: Persisted = {
  theme: 'system',
  textScale: 1,
  bookmarks: [],
  hidden: [],
  read: [],
  notify: null,
  analytics: true,
  ilce: null,
  notifyMode: 'all',
  notifyIlceler: [],
  notifyMuted: [],
  topics: [],
  welcomed: false,
  notifyBulletin: true,
  notifyMatch: false,
  personalize: true,
  interests: EMPTY_INTERESTS,
};

/** Bildirim kategorileri (sunucudaki functions/topics.js ile aynı adlandırma) */
export const NOTIFY_CATEGORIES = ['Gündem', 'Asayiş', 'Spor', 'Ekonomi', 'Siyaset', 'Eğitim', 'Sağlık', 'Kültür-Sanat', 'Vefat'];
const foldTopic = (c: string) =>
  c
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9]+/g, '-');
const LEGACY_TOPIC = 'manset';

/** Tercihlere göre abone olunması gereken konular */
function wantedTopics(s: Persisted): string[] {
  if (!s.notify) return [];
  const places = s.notifyMode === 'ilce' && s.notifyIlceler.length ? s.notifyIlceler.map((i) => `sd-ilce-${i}`) : ['sd-tum'];
  const cats = NOTIFY_CATEGORIES.filter((c) => !s.notifyMuted.includes(c)).map((c) => `sd-kat-${foldTopic(c)}`);
  return ['genel', ...places, ...cats, ...(s.notifyBulletin ? ['bulten'] : []), ...(s.notifyMatch ? ['spor'] : [])];
}
const ADMIN_TOPIC = 'yonetim';

/** role: 'admin' tam yetkili, 'editor' haber düzenler; isAdmin = panele girebilir */
export type Account = { id: string; email: string; name: string; photo: string | null; isAdmin: boolean; role: 'admin' | 'editor' | null };

type Ctx = Persisted & {
  ready: boolean;
  colors: Colors;
  isDark: boolean;
  account: Account | null;
  authReady: boolean;
  syncing: boolean;
  setTheme: (t: ThemeMode) => void;
  setTextScale: (n: number) => void;
  isBookmarked: (id: string) => boolean;
  toggleBookmark: (a: Article) => void;
  isRead: (id: string) => boolean;
  markRead: (id: string) => void;
  clearRead: () => void;
  toggleSource: (id: string) => void;
  signInWithGoogle: () => Promise<boolean>;
  /** Ekip ve inceleme hesapları: önceden açılmış e-posta/şifre hesabıyla giriş (kayıt yok) */
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  /** Yalnızca iOS: Apple ile giriş */
  signInWithApple: () => Promise<boolean>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  setNotify: (on: boolean) => Promise<boolean>;
  setAnalytics: (on: boolean) => void;
  setIlce: (ilce: string | null) => void;
  setNotifyPrefs: (p: Partial<Pick<Persisted, 'notifyMode' | 'notifyIlceler' | 'notifyMuted' | 'notifyBulletin' | 'notifyMatch'>>) => void;
  setPersonalize: (on: boolean) => void;
  /** Okunan haberle ilgileri günceller (yalnızca cihazda) */
  noteInterest: (a: Article) => void;
  finishWelcome: () => void;
};

const AppCtx = createContext<Ctx | null>(null);

GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });

/** Kaydedilen haberin buluta yazılacak hali (internetsiz okunabilsin diye özetiyle) */
const snapshot = (a: Article) => ({
  id: a.id,
  source_id: a.source_id,
  title: a.title,
  summary: a.summary ?? null,
  link: a.link,
  image_url: a.image_url ?? null,
  category: a.category ?? null,
  author: a.author ?? null,
  published_at: a.published_at,
});

async function askNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    if (r !== PermissionsAndroid.RESULTS.GRANTED) return false;
  }
  const status = await requestPermission(getMessaging());
  return status === AuthorizationStatus.AUTHORIZED || status === AuthorizationStatus.PROVISIONAL;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme();
  const [state, setState] = useState<Persisted>(DEFAULTS);
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  // Yerel ayarlar
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setState({ ...DEFAULTS, ...(JSON.parse(raw) as Partial<Persisted>) });
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (ready) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => undefined);
  }, [state, ready]);

  // İstatistik ve çökme raporu tercihi
  useEffect(() => {
    if (!ready) return;
    setAnalyticsCollectionEnabled(getAnalytics(), state.analytics).catch(() => undefined);
    setCrashlyticsCollectionEnabled(getCrashlytics(), true).catch(() => undefined);
  }, [ready, state.analytics]);

  // Bildirim konuları: tercihler değişince eksik konulara abone ol, fazlalardan çık.
  // İzin ilk açılıştaki tanıtım ekranında istenir (bkz. Welcome).
  const wanted = wantedTopics(state).join(',');
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    (async () => {
      const m = getMessaging();
      // Eski sürümün tek konusu: yeni sürüm ilçe/kategori konularını kullanır
      await unsubscribeFromTopic(m, LEGACY_TOPIC).catch(() => undefined);
      const next = wanted ? wanted.split(',') : [];
      const prev = stateRef.current.topics;
      const ok: string[] = [];
      for (const t of next) {
        if (prev.includes(t)) ok.push(t);
        else if (await subscribeToTopic(m, t).then(() => true, () => false)) ok.push(t);
      }
      for (const t of prev) if (!next.includes(t)) await unsubscribeFromTopic(m, t).catch(() => undefined);
      if (alive) setState((s) => ({ ...s, topics: ok }));
    })();
    return () => {
      alive = false;
    };
  }, [ready, wanted]);

  // Oturum
  useEffect(() => {
    const unsub = onAuthStateChanged(auth(), (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadAccount = useCallback(async (u: User) => {
    let isAdmin = false;
    let role: Account['role'] = null;
    try {
      const r = await call<{ isAdmin: boolean; role?: Account['role'] }>('claimAdmin');
      isAdmin = r.isAdmin;
      role = r.role ?? (r.isAdmin ? 'admin' : null);
    } catch {
      /* internet yoksa yönetici durumu sonra güncellenir */
    }
    setAccount({ id: u.uid, email: u.email ?? '', name: u.displayName ?? u.email?.split('@')[0] ?? 'Ordulu', photo: u.photoURL, isAdmin, role });
    setUserId(getCrashlytics(), u.uid).catch(() => undefined);
  }, []);

  /** Yerel kaydedilenleri buluta gönderir, sonra buluttaki listeyi alır */
  const syncBookmarks = useCallback(async (uid: string) => {
    setSyncing(true);
    try {
      const col = collection(db(), 'users', uid, 'bookmarks');
      const local = stateRef.current.bookmarks;
      if (local.length) {
        const batch = writeBatch(db());
        local.slice(0, 400).forEach((a, i) =>
          batch.set(doc(col, a.id), { article: snapshot(a), createdAt: new Date(Date.now() - i * 1000) }, { merge: true }),
        );
        await batch.commit();
      }
      const snap = await getDocs(query(col, orderBy('createdAt', 'desc'), limit(300)));
      setState((st) => ({ ...st, bookmarks: snap.docs.map((d) => d.data().article as Article) }));
    } catch {
      /* internet yoksa yerel liste kalır */
    } finally {
      setSyncing(false);
    }
  }, []);

  const uid = user?.uid;
  useEffect(() => {
    if (!ready || !authReady) return;
    if (!user) {
      setAccount(null);
      return;
    }
    loadAccount(user);
    syncBookmarks(user.uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, ready, authReady]);

  // Yöneticiler, kaynak bozulunca gelen uyarılar için ayrı konuya abone olur
  const isAdminAccount = !!account?.isAdmin;
  useEffect(() => {
    if (!ready) return;
    const m = getMessaging();
    if (isAdminAccount && state.notify) subscribeToTopic(m, ADMIN_TOPIC).catch(() => undefined);
    else unsubscribeFromTopic(m, ADMIN_TOPIC).catch(() => undefined);
  }, [ready, isAdminAccount, state.notify]);

  const update = useCallback((fn: (s: Persisted) => Persisted) => setState(fn), []);

  // Yayın ekibi hesapları reklamsız (Play inceleme hesabı dahil)
  useEffect(() => {
    setTeamAdFree(!!account?.role);
  }, [account?.role]);

  const value = useMemo<Ctx>(() => {
    const isDark = state.theme === 'dark' || (state.theme === 'system' && scheme === 'dark');
    const readSet = new Set(state.read);
    const bmSet = new Set(state.bookmarks.map((b) => b.id));
    const clearLocalAccountData = () => update((s) => ({ ...s, bookmarks: [] }));
    return {
      ...state,
      ready,
      isDark,
      colors: isDark ? dark : light,
      account,
      authReady,
      syncing,
      setTheme: (theme) => update((s) => ({ ...s, theme })),
      setTextScale: (textScale) => update((s) => ({ ...s, textScale: Math.min(1.4, Math.max(0.85, textScale)) })),
      isBookmarked: (id) => bmSet.has(id),
      toggleBookmark: (a) => {
        const removing = bmSet.has(a.id);
        update((s) => ({
          ...s,
          bookmarks: removing ? s.bookmarks.filter((b) => b.id !== a.id) : [snapshot(a), ...s.bookmarks].slice(0, 300),
        }));
        if (uid) {
          const ref = doc(db(), 'users', uid, 'bookmarks', a.id);
          (removing ? deleteDoc(ref) : setDoc(ref, { article: snapshot(a), createdAt: serverTimestamp() })).catch(() => undefined);
        }
      },
      isRead: (id) => readSet.has(id),
      markRead: (id) => update((s) => (s.read.includes(id) ? s : { ...s, read: [id, ...s.read].slice(0, 600) })),
      clearRead: () => update((s) => ({ ...s, read: [] })),
      toggleSource: (id) =>
        update((s) => ({ ...s, hidden: s.hidden.includes(id) ? s.hidden.filter((h) => h !== id) : [...s.hidden, id] })),
      signInWithGoogle: async () => {
        await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const res = await GoogleSignin.signIn();
        if (isCancelledResponse(res)) return false;
        const idToken = res.data?.idToken;
        if (!idToken) throw new Error('Google girişi tamamlanamadı');
        await signInWithCredential(auth(), GoogleAuthProvider.credential(idToken));
        return true;
      },
      signInWithEmail: async (email, password) => {
        await signInWithEmailAndPassword(auth(), email.trim(), password);
        return true;
      },
      signInWithApple: async () => {
        // Firebase'e ham nonce, Apple'a SHA-256 özeti gider (yeniden oynatma saldırısına karşı)
        const rawNonce = Crypto.randomUUID() + Crypto.randomUUID();
        const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
        let cred: AppleAuthentication.AppleAuthenticationCredential;
        try {
          cred = await AppleAuthentication.signInAsync({
            requestedScopes: [
              AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
              AppleAuthentication.AppleAuthenticationScope.EMAIL,
            ],
            nonce: hashed,
          });
        } catch (e) {
          if ((e as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return false;
          throw e;
        }
        if (!cred.identityToken) throw new Error('Apple girişi tamamlanamadı');
        const r = await signInWithCredential(auth(), AppleAuthProvider.credential(cred.identityToken, rawNonce));
        // Apple adı yalnızca ilk girişte verir; profilde ad yoksa yaz
        const name = [cred.fullName?.givenName, cred.fullName?.familyName].filter(Boolean).join(' ');
        if (name && !r.user.displayName) await updateProfile(r.user, { displayName: name }).catch(() => undefined);
        return true;
      },
      signOut: async () => {
        await fbSignOut(auth());
        await GoogleSignin.signOut().catch(() => undefined);
        clearLocalAccountData();
      },
      deleteAccount: async () => {
        await call('deleteMyAccount');
        await fbSignOut(auth()).catch(() => undefined);
        await GoogleSignin.revokeAccess().catch(() => undefined);
        await GoogleSignin.signOut().catch(() => undefined);
        // Bu cihazdaki analiz kimliğini sıfırla; Crashlytics'teki kullanıcı kimliğini boşalt
        await resetAnalyticsData(getAnalytics()).catch(() => undefined);
        await setUserId(getCrashlytics(), '').catch(() => undefined);
        clearLocalAccountData();
      },
      refreshAccount: async () => {
        if (user) await loadAccount(user);
      },
      setNotify: async (on) => {
        if (on) {
          const ok = await askNotificationPermission().catch(() => false);
          update((s) => ({ ...s, notify: ok, welcomed: true }));
          return ok;
        }
        update((s) => ({ ...s, notify: false, welcomed: true }));
        return true;
      },
      setNotifyPrefs: (p) => update((s) => ({ ...s, ...p, notifyIlceler: (p.notifyIlceler ?? s.notifyIlceler).slice(0, 3) })),
      finishWelcome: () => update((s) => ({ ...s, welcomed: true })),
      setPersonalize: (on) => update((s) => ({ ...s, personalize: on, interests: on ? s.interests : EMPTY_INTERESTS })),
      noteInterest: (a) => update((s) => (s.personalize ? { ...s, interests: learn(s.interests, a) } : s)),
      setAnalytics: (on) => update((s) => ({ ...s, analytics: on })),
      setIlce: (ilce) => update((s) => ({ ...s, ilce })),
    };
  }, [state, ready, scheme, update, account, authReady, syncing, uid, user, loadAccount]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const v = useContext(AppCtx);
  if (!v) throw new Error('AppProvider eksik');
  return v;
}
