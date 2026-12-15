import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  type Purchase,
} from 'expo-iap';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { setAdFree } from './ads';
import { call } from './firebase';

/**
 * Reklamsız abonelik (Google Play, aylık). Satın alma Play'de yapılır; sunucu (verifySubscription)
 * Google'a sorup doğrular. Doğrulanan bitiş tarihi telefonda saklanır, süresince reklam gösterilmez.
 */
export const SKU = 'reklamsiz';
const KEY = 'ordu-haber:premium';
export const MANAGE_URL = `https://play.google.com/store/account/subscriptions?sku=${SKU}&package=com.orduhaber.app`;

type State = { until: number; team: boolean; busy: boolean; error: string | null; price: string | null; available: boolean | null };
let state: State = { until: 0, team: false, busy: false, error: null, price: null, available: null };
const subs = new Set<(s: State) => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  setAdFree(state.until > Date.now() || state.team);
  subs.forEach((f) => f(state));
};

export function usePremium() {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    return () => {
      subs.delete(setS);
    };
  }, []);
  return { ...s, active: s.until > Date.now() || s.team };
}

/**
 * Yayın ekibi (editör/yönetici) hesapları reklamsız kullanır. Google Play inceleme hesabı da editör
 * olduğu için incelemeciler ücretli özelliği satın almadan görebilir.
 */
export function setTeamAdFree(on: boolean) {
  if (state.team !== on) set({ team: on });
}

async function verify(p: Purchase) {
  if (p.productId !== SKU || !p.purchaseToken) return;
  try {
    const r = await call<{ active: boolean; expiry: number | null }>('verifySubscription', { productId: SKU, purchaseToken: p.purchaseToken });
    if (r.active && r.expiry) {
      set({ until: r.expiry, error: null });
      await AsyncStorage.setItem(KEY, JSON.stringify({ until: r.expiry })).catch(() => undefined);
      // Play, aboneliğin 3 gün içinde onaylanmasını ister; aksi halde iade eder
      await finishTransaction({ purchase: p, isConsumable: false }).catch(() => undefined);
    }
  } catch (e) {
    set({ error: 'Satın alma doğrulanamadı; internet bağlantını kontrol edip "Satın alımları geri yükle"ye dokun.' });
  }
}

let started = false;
/** Uygulama açılışında: kayıtlı durumu yükle, mağazaya bağlan, bekleyen/aktif satın alımları doğrula */
export async function initPremium() {
  if (started || Platform.OS !== 'android') return;
  started = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) set({ until: (JSON.parse(raw) as { until: number }).until ?? 0 });
  } catch {
    /* kayıt yoksa reklamlı */
  }
  try {
    await initConnection();
    purchaseUpdatedListener((p) => {
      verify(p).finally(() => set({ busy: false }));
    });
    purchaseErrorListener((e) => set({ busy: false, error: /cancel/i.test(String(e.code ?? e.message)) ? null : 'Satın alma tamamlanamadı.' }));
    await restore(false);
    const products = await fetchProducts({ skus: [SKU], type: 'subs' });
    const prod = products?.[0];
    set({ available: !!prod, price: prod?.displayPrice ?? null });
  } catch {
    set({ available: false });
  }
}

/** Play'deki aktif aboneliği bulup yeniden doğrular (telefon değişince ya da veri silinince) */
export async function restore(report = true) {
  const list = await getAvailablePurchases().catch(() => [] as Purchase[]);
  const mine = list.filter((p) => p.productId === SKU);
  for (const p of mine) await verify(p);
  if (!mine.length) {
    // Süre bittiyse ya da iptal edildiyse reklamlar geri gelir
    if (state.until && state.until < Date.now()) set({ until: 0 });
    if (report) set({ error: 'Bu Google hesabında aktif bir reklamsız abonelik bulunamadı.' });
  }
}

export async function subscribe() {
  set({ busy: true, error: null });
  try {
    const products = await fetchProducts({ skus: [SKU], type: 'subs' });
    const prod = products?.[0] as { subscriptionOffers?: { offerTokenAndroid?: string | null }[] } | undefined;
    const offerToken = prod?.subscriptionOffers?.find((o) => o.offerTokenAndroid)?.offerTokenAndroid;
    if (!offerToken) throw new Error('Abonelik şu an satışta değil.');
    await requestPurchase({ type: 'subs', request: { google: { skus: [SKU], subscriptionOffers: [{ sku: SKU, offerToken }] } } });
  } catch (e) {
    set({ busy: false, error: (e as Error).message || 'Satın alma başlatılamadı.' });
  }
}
