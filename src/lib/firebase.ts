import { getApp } from '@react-native-firebase/app';
import { initializeAppCheck, ReactNativeFirebaseAppCheckProvider } from '@react-native-firebase/app-check';
import { getAuth } from '@react-native-firebase/auth';
import { getFirestore } from '@react-native-firebase/firestore';
import { getFunctions, httpsCallable } from '@react-native-firebase/functions';

/**
 * Firebase bağlantısı. Proje ayarları android/ios yapılandırma dosyalarından gelir
 * (google-services.json). Veriler "haber" adlı Firestore veritabanında, sunucu kodu
 * Frankfurt'ta (europe-west3) çalışır.
 */
export const DATABASE_ID = 'haber';
export const REGION = 'europe-west3';

/** Google ile giriş için web istemci kimliği (gizli değildir; google-services.json'da da var) */
export const GOOGLE_WEB_CLIENT_ID = '673631212657-7okrjbriog6tdbm0ah62f8neffnc6bbb.apps.googleusercontent.com';

/**
 * App Check: sunucuya gelen isteklerin gerçek uygulamadan geldiğini kanıtlar (Android: Play Integrity,
 * iOS: App Attest). Şimdilik yalnızca ölçülüyor; sunucu zorunlu tutmuyor.
 */
let appCheckStarted = false;
export function startAppCheck() {
  if (appCheckStarted) return;
  appCheckStarted = true;
  try {
    const provider = new ReactNativeFirebaseAppCheckProvider();
    provider.configure({
      android: { provider: __DEV__ ? 'debug' : 'playIntegrity' },
      apple: { provider: __DEV__ ? 'debug' : 'appAttestWithDeviceCheckFallback' },
    });
    initializeAppCheck(getApp(), { provider, isTokenAutoRefreshEnabled: true });
  } catch {
    /* App Check başlamazsa uygulama yine çalışır */
  }
}

export const db = () => getFirestore(getApp(), DATABASE_ID);
export const auth = () => getAuth(getApp());
const fns = () => getFunctions(getApp(), REGION);

/** Sunucu fonksiyonu çağırır; dönen veriyi verir */
export async function call<T = unknown>(name: string, data?: unknown, timeoutMs = 60_000): Promise<T> {
  const fn = httpsCallable<unknown, T>(fns(), name, { timeout: timeoutMs });
  const res = await fn(data ?? {});
  return res.data;
}

/** Firebase hatalarını kullanıcıya gösterilecek Türkçe metne çevirir */
export function errorText(e: unknown): string {
  const err = e as { code?: string; message?: string };
  const code = err?.code ?? '';
  const msg = err?.message ?? String(e);
  if (/network|unavailable|deadline|timeout|Failed to/i.test(code + msg)) return 'İnternet bağlantını kontrol et.';
  if (/permission-denied|PERMISSION_DENIED/i.test(code + msg)) return msg.includes('yönetici') ? msg.replace(/^\[.*?\]\s*/, '') : 'Bu işlem için yetkin yok.';
  if (/unauthenticated/i.test(code)) return 'Giriş yapmalısın.';
  if (/sign_in_cancelled|canceled|cancelled/i.test(code + msg)) return '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email|invalid-login/i.test(code + msg)) return 'E-posta ya da şifre hatalı.';
  if (/too-many-requests/i.test(code + msg)) return 'Çok fazla deneme yapıldı, biraz sonra tekrar dene.';
  if (/operation-not-allowed/i.test(code + msg)) return 'E-posta ile giriş şu an kapalı.';
  if (/DEVELOPER_ERROR/i.test(msg)) return 'Google girişi bu sürümde yapılandırılmamış. Uygulamayı güncelle.';
  if (/failed-precondition.*index|requires an index/i.test(code + msg)) return 'Veritabanı hazırlanıyor, birkaç dakika sonra tekrar dene.';
  return msg.replace(/^\[[\w/-]+\]\s*/, '');
}
