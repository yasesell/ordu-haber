// AdMob reklamları: izin (UMP), banner'lar ve seyrek geçiş reklamı.
// Geliştirme derlemesinde Google'ın test reklamları gösterilir; gerçek kimlikler yalnızca sürüm derlemesinde.
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import mobileAds, {
  AdsConsent,
  AdEventType,
  BannerAd,
  BannerAdSize,
  InterstitialAd,
  TestIds,
} from 'react-native-google-mobile-ads';
import { requestTrackingPermissionsAsync } from 'expo-tracking-transparency';

const REAL = Platform.select({
  ios: {
    feed: 'ca-app-pub-8120873568118403/1063698321', // Akış arası banner
    article: 'ca-app-pub-8120873568118403/4602799724', // Haber altı banner
    anchor: 'ca-app-pub-8120873568118403/7485957241', // Alt sabit banner
    interstitial: 'ca-app-pub-8120873568118403/3498289978', // Haber geçiş
  },
  default: {
    feed: 'ca-app-pub-8120873568118403/6103304415', // Akış arası banner
    article: 'ca-app-pub-8120873568118403/5560378934', // Haber altı banner
    anchor: 'ca-app-pub-8120873568118403/6574077704', // Alt sabit banner
    interstitial: 'ca-app-pub-8120873568118403/5879943132', // Haber geçiş
  },
});
const ID = __DEV__
  ? { feed: TestIds.BANNER, article: TestIds.BANNER, anchor: TestIds.ADAPTIVE_BANNER, interstitial: TestIds.INTERSTITIAL }
  : REAL;

/** iOS'ta AdMob açık (ayrı iOS uygulaması ve reklam birimleri) */
const IOS_ADS = true;

/** Akışta kaç haberde bir reklam gösterilir */
export const FEED_AD_EVERY = 7;
/** Geçiş reklamı: en az bu kadar haber açıldıktan ve bu kadar süre geçtikten sonra */
const INTERSTITIAL_EVERY = 5;
const INTERSTITIAL_GAP_MS = 3 * 60_000;

let ready = false;
const listeners = new Set<(v: boolean) => void>();
const setReady = (v: boolean) => {
  ready = v;
  // adFree aşağıda tanımlı; abonelikte reklam alanları açılmaz
  listeners.forEach((l) => l(v && !isAdFree()));
};
const isAdFree = () => adFree;

/** Telefonda kayıtlı, süresi dolmamış reklamsız abonelik var mı (premium.ts ile aynı anahtar) */
async function premiumOnDevice() {
  try {
    const raw = await AsyncStorage.getItem('ordu-haber:premium');
    return !!raw && ((JSON.parse(raw) as { until?: number }).until ?? 0) > Date.now();
  } catch {
    return false;
  }
}

/** Uygulama açılışında bir kez: izin formu (gerekliyse), ardından SDK başlatma. */
export async function initAds() {
  // iOS için AdMob'da ayrı uygulama ve reklam birimleri açılana kadar iOS'ta reklam gösterilmez
  if (Platform.OS === 'ios' && !IOS_ADS) return;
  // Reklamsız abonelikte reklam SDK'sı açılmaz, iOS'ta izleme izni de sorulmaz
  if (await premiumOnDevice()) return;
  try {
    await AdsConsent.gatherConsent();
  } catch {
    // İzin formu yüklenemezse önceki izin durumuyla devam edilir
  }
  try {
    const { canRequestAds } = await AdsConsent.getConsentInfo();
    if (!canRequestAds) return;
    if (Platform.OS === 'ios') {
      // Apple'ın izleme izni (ATT): reddedilirse kişiselleştirilmemiş reklam gösterilir
      await requestTrackingPermissionsAsync().catch(() => undefined);
    }
    await mobileAds().initialize();
    setReady(true);
    loadInterstitial();
  } catch {
    // Reklam açılamazsa uygulama reklamsız çalışır
  }
}

/** Ayarlar > Reklam tercihleri için: kullanıcı izin seçimini değiştirebilir mi? */
export async function privacyOptionsRequired() {
  try {
    const info = await AdsConsent.getConsentInfo();
    return info.privacyOptionsRequirementStatus === 'REQUIRED';
  } catch {
    return false;
  }
}
export const showPrivacyOptions = () => AdsConsent.showPrivacyOptionsForm().catch(() => undefined);

/** Reklamsız abonelik etkinse hiçbir reklam gösterilmez (bkz. premium.ts) */
let adFree = false;
export function setAdFree(v: boolean) {
  adFree = v;
  listeners.forEach((l) => l(ready && !adFree));
  freeListeners.forEach((l) => l(adFree));
}

/** Abonelik durumunu dinler (yerel reklamlar için; AdMob'un hazır olmasından bağımsız) */
const freeListeners = new Set<(v: boolean) => void>();
export function useAdFree() {
  const [v, setV] = useState(adFree);
  useEffect(() => {
    freeListeners.add(setV);
    return () => {
      freeListeners.delete(setV);
    };
  }, []);
  return v;
}

function useAdsReady() {
  const [v, setV] = useState(ready && !adFree);
  useEffect(() => {
    listeners.add(setV);
    return () => {
      listeners.delete(setV);
    };
  }, []);
  return v;
}

function Banner({ unitId, size, style }: { unitId: string; size: BannerAdSize | string; style?: object }) {
  const on = useAdsReady();
  const [failed, setFailed] = useState(false);
  if (!on || failed) return null;
  return (
    <View style={[{ alignItems: 'center' }, style]}>
      <BannerAd unitId={unitId} size={size} onAdFailedToLoad={() => setFailed(true)} />
    </View>
  );
}

/** Akış listesinde haberler arasına giren banner */
/** AdMob iOS'ta henüz kapalı; yerel reklam iOS'ta da gösterilir */
export const admobOn = () => !(Platform.OS === 'ios' && !IOS_ADS);
export const FeedAd = () => <Banner unitId={ID.feed} size={BannerAdSize.MEDIUM_RECTANGLE} style={{ marginVertical: 12 }} />;
/** Haber detayının altında */
export const ArticleAd = () => <Banner unitId={ID.article} size={BannerAdSize.MEDIUM_RECTANGLE} style={{ marginVertical: 16 }} />;
/** Sekme çubuğunun üstünde sabit */
export const AnchorAd = () => <Banner unitId={ID.anchor} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} />;

// ---- Geçiş reklamı ----
let interstitial: InterstitialAd | null = null;
let loaded = false;
let opens = 0;
let lastShown = 0;

function loadInterstitial() {
  if (!ready) return;
  interstitial = InterstitialAd.createForAdRequest(ID.interstitial);
  loaded = false;
  interstitial.addAdEventListener(AdEventType.LOADED, () => {
    loaded = true;
  });
  interstitial.addAdEventListener(AdEventType.CLOSED, () => loadInterstitial());
  interstitial.addAdEventListener(AdEventType.ERROR, () => {
    loaded = false;
    setTimeout(loadInterstitial, 60_000);
  });
  interstitial.load();
}

/** Haber açıldığında çağrılır; seyrek aralıklarla geçiş reklamı gösterir. */
export function onArticleOpened() {
  opens += 1;
  const now = Date.now();
  if (adFree || !ready || !loaded || !interstitial) return;
  if (opens % INTERSTITIAL_EVERY !== 0 || now - lastShown < INTERSTITIAL_GAP_MS) return;
  lastShown = now;
  interstitial.show().catch(() => undefined);
}
