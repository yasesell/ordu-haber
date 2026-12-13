import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as Linking from 'expo-linking';
import { Alert, useColorScheme } from 'react-native';
import type { Article } from './news';
import { supabase } from './supabase';
import { dark, light, type Colors } from './theme';

export type ThemeMode = 'system' | 'light' | 'dark';

type Persisted = {
  theme: ThemeMode;
  textScale: number;
  bookmarks: Article[];
  hidden: string[];
  read: string[];
};

const KEY = 'ordu-haber:v1';
const DEFAULTS: Persisted = { theme: 'system', textScale: 1, bookmarks: [], hidden: [], read: [] };

export type Account = { id: string; email: string; name: string; isAdmin: boolean };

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
  updateName: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  refreshAccount: () => Promise<void>;
};

const AppCtx = createContext<Ctx | null>(null);

/** Kaydedilen haberin buluta yazılacak hali (içerik dahil, internetsiz okunabilsin) */
const snapshot = (a: Article) => ({
  id: a.id,
  source_id: a.source_id,
  title: a.title,
  summary: a.summary,
  content: a.content,
  link: a.link,
  image_url: a.image_url,
  category: a.category,
  author: a.author,
  published_at: a.published_at,
});

export function AppProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme();
  const [state, setState] = useState<Persisted>(DEFAULTS);
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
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

  // Oturum
  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => setSession(data.session))
      .finally(() => setAuthReady(true));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // E-postadaki giriş bağlantısı uygulamayı açarsa (orduhaber://giris#access_token=...) oturumu kur
  useEffect(() => {
    const handle = async (url: string | null) => {
      if (!url || !/access_token|refresh_token|[?&#]code=|error_description/.test(url)) return;
      const params = new URLSearchParams(url.replace(/^[^?#]*[?#]/, '').replace('#', '&'));
      const err = params.get('error_description');
      if (err) {
        Alert.alert('Bağlantı geçersiz', 'Bağlantının süresi dolmuş ya da daha önce kullanılmış. Uygulamadan yeni kod iste.');
        return;
      }
      const access_token = params.get('access_token');
      const refresh_token = params.get('refresh_token');
      const code = params.get('code');
      const { error } = access_token && refresh_token
        ? await supabase.auth.setSession({ access_token, refresh_token })
        : code
          ? await supabase.auth.exchangeCodeForSession(code)
          : { error: null };
      if (error) Alert.alert('Giriş yapılamadı', 'Uygulamadan yeni kod isteyip tekrar dene.');
    };
    Linking.getInitialURL().then(handle).catch(() => undefined);
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => sub.remove();
  }, []);

  const loadAccount = useCallback(async (s: Session) => {
    const [{ data: profile }, { data: isAdmin }] = await Promise.all([
      supabase.from('profiles').select('name').eq('id', s.user.id).maybeSingle(),
      supabase.rpc('news_claim_admin'),
    ]);
    setAccount({
      id: s.user.id,
      email: s.user.email ?? '',
      name: (profile?.name as string | undefined) ?? s.user.email?.split('@')[0] ?? 'Ordulu',
      isAdmin: isAdmin === true,
    });
  }, []);

  /** Yerel kaydedilenleri buluta gönderir, sonra buluttaki listeyi alır */
  const syncBookmarks = useCallback(async (userId: string) => {
    setSyncing(true);
    try {
      const local = stateRef.current.bookmarks;
      if (local.length) {
        await supabase.from('news_bookmarks').upsert(
          local.map((a, i) => ({
            user_id: userId,
            article_id: a.id,
            article: snapshot(a),
            created_at: new Date(Date.now() - i * 1000).toISOString(),
          })),
          { onConflict: 'user_id,article_id', ignoreDuplicates: true },
        );
      }
      const { data, error } = await supabase
        .from('news_bookmarks')
        .select('article')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(300);
      if (!error && data) setState((st) => ({ ...st, bookmarks: data.map((r) => r.article as Article) }));
    } catch {
      /* internet yoksa yerel liste kalır */
    } finally {
      setSyncing(false);
    }
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!ready || !authReady) return;
    if (!session) {
      setAccount(null);
      return;
    }
    loadAccount(session).catch(() => undefined);
    syncBookmarks(session.user.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, ready, authReady]);

  const update = useCallback((fn: (s: Persisted) => Persisted) => setState(fn), []);

  const value = useMemo<Ctx>(() => {
    const isDark = state.theme === 'dark' || (state.theme === 'system' && scheme === 'dark');
    const readSet = new Set(state.read);
    const bmSet = new Set(state.bookmarks.map((b) => b.id));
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
          bookmarks: removing ? s.bookmarks.filter((b) => b.id !== a.id) : [a, ...s.bookmarks].slice(0, 300),
        }));
        if (userId) {
          const q = removing
            ? supabase.from('news_bookmarks').delete().eq('user_id', userId).eq('article_id', a.id)
            : supabase.from('news_bookmarks').upsert({ user_id: userId, article_id: a.id, article: snapshot(a) });
          Promise.resolve(q).catch(() => undefined);
        }
      },
      isRead: (id) => readSet.has(id),
      markRead: (id) => update((s) => (s.read.includes(id) ? s : { ...s, read: [id, ...s.read].slice(0, 600) })),
      clearRead: () => update((s) => ({ ...s, read: [] })),
      toggleSource: (id) =>
        update((s) => ({ ...s, hidden: s.hidden.includes(id) ? s.hidden.filter((h) => h !== id) : [...s.hidden, id] })),
      updateName: async (name) => {
        if (!userId) return;
        const { error } = await supabase.from('profiles').update({ name }).eq('id', userId);
        if (error) throw error;
        setAccount((a) => (a ? { ...a, name } : a));
      },
      signOut: async () => {
        await supabase.auth.signOut();
        // Kaydedilenler hesapta duruyor; bu cihazda bir sonraki kişiye kalmasın
        update((s) => ({ ...s, bookmarks: [] }));
      },
      deleteAccount: async () => {
        const { error } = await supabase.rpc('delete_my_account');
        if (error) throw error;
        await supabase.auth.signOut().catch(() => undefined);
        update((s) => ({ ...s, bookmarks: [] }));
      },
      refreshAccount: async () => {
        if (session) await loadAccount(session);
      },
    };
  }, [state, ready, scheme, update, account, authReady, syncing, userId, session, loadAccount]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const v = useContext(AppCtx);
  if (!v) throw new Error('AppProvider eksik');
  return v;
}
