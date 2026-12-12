import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';

/**
 * Supabase bağlantısı. Buradaki anahtar herkese açık "anon" anahtarıdır: uygulamanın içine
 * zaten gömülür, gizli değildir. Veriyi koruyan şey veritabanındaki RLS kurallarıdır
 * (haber tabloları yalnızca okunabilir). service_role anahtarını ASLA buraya koyma.
 * İstersen .env dosyasıyla başka bir projeye yönlendirebilirsin (bkz. .env.example).
 */
export const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://qmvcpwjjvdkmkndyyitt.supabase.co';
export const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtdmNwd2pqdmRrbWtuZHl5aXR0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMTQwNjksImV4cCI6MjExMjU5MDA2OX0.4Ef1Xw3Echl6FJPRMmHUo3YAzYg-zHTxg3N9NUSWktw';

// Haber uygulamasında giriş yok; oturum saklanmaz.
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

export function errorText(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/network|fetch|timeout/i.test(msg)) return 'İnternet bağlantını kontrol et.';
  return msg;
}
