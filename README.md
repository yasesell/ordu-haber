# Ordu Haber

Ordu'nun yerel haber sitelerini tek akışta toplayan, Bundle tarzı bir haber uygulaması. Expo (React Native) ile yazıldı; aynı kod Android ve iOS'ta çalışır.

## Özellikler
- **Akış:** manşet kartı, "Öne çıkanlar" şeridi, görselli son haberler listesi, sonsuz kaydırma
- **Kategoriler:** Gündem, Asayiş, Spor, Ekonomi, Siyaset, Eğitim, Sağlık, Kültür-Sanat
- **Kaynaklar:** her kaynağın kendi akışı; istemediğin kaynağı akıştan gizleme
- **Okuma ekranı:** RSS'teki metin, yazı boyutu, paylaş, kaydet, "Kaynakta aç" (uygulama içi tarayıcı)
- **Kaydedilenler:** internetsiz de okunur; okunan haberler soluk görünür
- **Arama**, açık/koyu tema
- **Üyelik:** e-postaya gelen 6 haneli kodla giriş (şifre yok); kaydedilenler buluta yazılır, her cihazda görünür; hesap silme
- **Yönetim paneli** (yalnızca yöneticiler, Ayarlar → Yönetim paneli):
  - özet: son 24 saat, toplam haber, aktif kaynak, üye sayısı, hatalı kaynak uyarısı
  - kaynaklar: ekle, düzenle, aç/kapat, sil, "Şimdi oku" ile anında test, son hata mesajı
  - haberler: ara, **manşete sabitle** (akışın en üstünde durur), **gizle / yeniden göster**
  - yöneticiler: e-postayla yönetici ekle (henüz üye değilse ilk girişinde yönetici olur), kaldır
  - haber okurken alttaki kalkan simgesiyle hızlı sabitle/gizle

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

## Yetkiler
- Giriş, aynı Supabase projesini kullanan Ordu Cepte ile ortak hesap sistemidir; **yöneticiler ayrıdır** (`news_admins`).
- Ziyaretçi ve üyeler haberleri yalnızca okuyabilir; kaynak/haber değişikliği RLS ile yöneticiye sınırlıdır.
- Toplayıcıda zorla yenileme ve tek kaynak deneme yalnızca yönetici oturumuyla çalışır.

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
