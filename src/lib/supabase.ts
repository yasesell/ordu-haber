import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

/**
 * Supabase bağlantısı. Buradaki anahtar herkese açık "anon" anahtarıdır: uygulamanın içine
 * zaten gömülür, gizli değildir. Veriyi koruyan şey veritabanındaki RLS kurallarıdır.
 * service_role anahtarını ASLA buraya koyma.
 * İstersen .env dosyasıyla başka bir projeye yönlendirebilirsin (bkz. .env.example).
 */
export const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://qmvcpwjjvdkmkndyyitt.supabase.co';
export const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtdmNwd2pqdmRrbWtuZHl5aXR0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMTQwNjksImV4cCI6MjExMjU5MDA2OX0.4Ef1Xw3Echl6FJPRMmHUo3YAzYg-zHTxg3N9NUSWktw';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});

// Uygulama ön plandayken oturum yenilensin
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Supabase hatalarını kullanıcıya gösterilecek Türkçe metne çevirir */
export function errorText(e: unknown): string {
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/network|fetch|timeout|Failed to/i.test(msg)) return 'İnternet bağlantını kontrol et.';
  if (/expired|invalid.*(otp|token)|Token has expired/i.test(msg)) return 'Kod hatalı ya da süresi dolmuş. Yeni kod iste.';
  if (/rate limit|too many|security purposes/i.test(msg)) return 'Çok sık denendi. Biraz bekleyip tekrar dene.';
  if (/duplicate key|already exists/i.test(msg)) return 'Bu kayıt zaten var.';
  if (/row-level security|permission denied|Yetkin yok/i.test(msg)) return 'Bu işlem için yetkin yok.';
  return msg;
}
