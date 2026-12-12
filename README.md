# Ordu Haber

Ordu'nun yerel haber sitelerini tek akışta toplayan, Bundle tarzı bir haber uygulaması. Expo (React Native) ile yazıldı; aynı kod Android ve iOS'ta çalışır.

## Özellikler
- **Akış:** manşet kartı, "Öne çıkanlar" şeridi, görselli son haberler listesi, sonsuz kaydırma
- **Kategoriler:** Gündem, Asayiş, Spor, Ekonomi, Siyaset, Eğitim, Sağlık, Kültür-Sanat
- **Kaynaklar:** her kaynağın kendi akışı; istemediğin kaynağı akıştan gizleme
- **Okuma ekranı:** RSS'teki metin, yazı boyutu, paylaş, kaydet, "Kaynakta aç" (uygulama içi tarayıcı)
- **Kaydedilenler:** internetsiz de okunur; okunan haberler soluk görünür
- **Arama**, açık/koyu tema

## Kaynaklar
Ordu Gazete, Ordu Olay, Ordu Ulak, OrduAjans, Orducu. Yeni kaynak eklemek için `news_sources` tablosuna bir satır eklemen yeterli; uygulamayı yeniden derlemek gerekmez.

## Nasıl çalışır
```
RSS siteleri ──▶ Supabase Edge Function "news-fetch" (15 dk'da bir, pg_cron)
                    └─▶ news_articles tablosu ──▶ uygulama (salt okunur, RLS)
```
- `supabase/functions/news-fetch/index.ts` — RSS/Atom okur, görseli ve kategoriyi bulur, tekrarları atlar, 45 günden eski haberleri siler.
- `supabase/migrations/` — tablolar, RLS kuralları, kaynak listesi.
- Uygulamada aşağı çekip yenileyince toplayıcı da tetiklenir (5 dk içinde çekilmiş kaynaklar atlanır).

## APK
`main` dalına her gönderimde GitHub Actions APK derler ve **Releases** altında yayınlar. Emülatörde açılış testi yapılır, ekran görüntüleri aynı sürüme eklenir.

## iOS
- Derleme kontrolü: Actions → "iOS derleme kontrolü" → Run workflow (imzasız simülatör derlemesi).
- App Store / TestFlight: Apple geliştirici hesabı gerekir: `npx eas-cli build -p ios` ve `npx eas-cli submit -p ios`.

## Geliştirme
```bash
npm install
npx expo start        # Expo Go ile telefonda dene
```
