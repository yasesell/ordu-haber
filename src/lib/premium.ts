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
 * Reklamsız abonelik (aylık ya da yıllık).
 * Android: Google Play'de tek abonelik ("reklamsiz"), aylık ve yıllık temel planlarla.
 * iOS: App Store'da aynı abonelik grubunda iki ürün (reklamsiz_aylik, reklamsiz_yillik).
 * Sunucu (verifySubscription) satın almayı mağazaya göre doğrular; doğrulanan bitiş tarihi telefonda
 * saklanır, süresince reklam gösterilmez.
 */
export const SKU = 'reklamsiz';
const IOS_SKUS: Record<'aylik' | 'yillik', string> = { aylik: 'reklamsiz_aylik', yillik: 'reklamsiz_yillik' };
const IS_IOS = Platform.OS === 'ios';
const SKUS = IS_IOS ? Object.values(IOS_SKUS) : [SKU];
const KEY = 'ordu-haber:premium';
export const MANAGE_URL = IS_IOS
  ? 'https://apps.apple.com/account/subscriptions'
  : `https://play.google.com/store/account/subscriptions?sku=${SKU}&package=com.orduhaber.app`;
/** Apple'ın standart kullanım koşulları (abonelik ekranında gösterilmesi zorunlu) */
export const TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

export type PlanId = 'aylik' | 'yillik';
export type Plan = { id: PlanId; price: string; amount: number; token: string };
type State = { until: number; team: boolean; busy: boolean; error: string | null; price: string | null; available: boolean | null; plans: Plan[] };
let state: State = { until: 0, team: false, busy: false, error: null, price: null, available: null, plans: [] };

type Offer = { basePlanIdAndroid?: string | null; offerTokenAndroid?: string | null; displayPrice?: string; price?: number; id?: string };
/** Play'deki temel planlar (aylık, yıllık); indirim teklifleri değil, yalnızca temel planın kendisi */
function plansOf(prod: unknown): Plan[] {
  const offers = ((prod as { subscriptionOffers?: Offer[] | null } | undefined)?.subscriptionOffers ?? []).filter((o) => o.offerTokenAndroid);
  const out: Plan[] = [];
  for (const id of ['aylik', 'yillik'] as PlanId[]) {
    const mine = offers.filter((o) => o.basePlanIdAndroid === id);
    const base = mine.find((o) => !o.id || o.id === id || o.id === '') ?? mine[0];
    if (base) out.push({ id, price: base.displayPrice ?? '', amount: base.price ?? 0, token: base.offerTokenAndroid! });
  }
  // Eski kitaplıklarda basePlanId gelmezse ilk teklif aylık sayılır
  if (!out.length && offers[0]) out.push({ id: 'aylik', price: offers[0].displayPrice ?? '', amount: offers[0].price ?? 0, token: offers[0].offerTokenAndroid! });
  return out;
}
/** App Store'daki iki ürün (aylık, yıllık) */
function plansOfIos(products: unknown[]): Plan[] {
  const out: Plan[] = [];
  for (const id of ['aylik', 'yillik'] as PlanId[]) {
    const p = (products as { id?: string; displayPrice?: string; price?: number | null }[]).find((x) => x.id === IOS_SKUS[id]);
    if (p) out.push({ id, price: p.displayPrice ?? '', amount: p.price ?? 0, token: IOS_SKUS[id] });
  }
  return out;
}
const plansFrom = (products: unknown[] | null | undefined) => (IS_IOS ? plansOfIos(products ?? []) : plansOf(products?.[0]));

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
  if (!SKUS.includes(p.productId) || !p.purchaseToken) return;
  try {
    const r = await call<{ active: boolean; expiry: number | null }>('verifySubscription', {
      platform: IS_IOS ? 'ios' : 'android',
      productId: p.productId,
      purchaseToken: p.purchaseToken,
    });
    if (r.active && r.expiry) {
      set({ until: r.expiry, error: null });
      await AsyncStorage.setItem(KEY, JSON.stringify({ until: r.expiry })).catch(() => undefined);
    }
    // Play aboneliğin 3 gün içinde onaylanmasını ister; App Store'da da işlem bitirilmezse her açılışta yeniden gelir
    if (r.active || IS_IOS) await finishTransaction({ purchase: p, isConsumable: false }).catch(() => undefined);
  } catch (e) {
    set({ error: 'Satın alma doğrulanamadı; internet bağlantını kontrol edip "Satın alımları geri yükle"ye dokun.' });
  }
}

let started = false;
/** Uygulama açılışında: kayıtlı durumu yükle, mağazaya bağlan, bekleyen/aktif satın alımları doğrula */
export async function initPremium() {
  if (started) return;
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
    const products = await fetchProducts({ skus: SKUS, type: 'subs' });
    const plans = plansFrom(products as unknown[]);
    set({ available: plans.length > 0, price: plans.find((x) => x.id === 'aylik')?.price ?? null, plans });
  } catch {
    set({ available: false });
  }
}

/** Play'deki aktif aboneliği bulup yeniden doğrular (telefon değişince ya da veri silinince) */
export async function restore(report = true) {
  const list = await getAvailablePurchases().catch(() => [] as Purchase[]);
  const mine = list.filter((p) => SKUS.includes(p.productId));
  for (const p of mine) await verify(p);
  if (!mine.length) {
    // Süre bittiyse ya da iptal edildiyse reklamlar geri gelir
    if (state.until && state.until < Date.now()) set({ until: 0 });
    if (report) set({ error: `Bu ${IS_IOS ? 'Apple' : 'Google'} hesabında aktif bir reklamsız abonelik bulunamadı.` });
  }
}

export async function subscribe(plan: PlanId = 'aylik') {
  set({ busy: true, error: null });
  try {
    const products = await fetchProducts({ skus: SKUS, type: 'subs' });
    const plans = plansFrom(products as unknown[]);
    const chosen = plans.find((x) => x.id === plan) ?? plans[0];
    if (!chosen) throw new Error('Abonelik şu an satışta değil.');
    if (IS_IOS) await requestPurchase({ type: 'subs', request: { apple: { sku: chosen.token } } });
    else await requestPurchase({ type: 'subs', request: { google: { skus: [SKU], subscriptionOffers: [{ sku: SKU, offerToken: chosen.token }] } } });
  } catch (e) {
    set({ busy: false, error: (e as Error).message || 'Satın alma başlatılamadı.' });
  }
}
