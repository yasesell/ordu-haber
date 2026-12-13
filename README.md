# Ordu Haber

Ordu'nun yerel haber sitelerini tek akışta toplayan, Bundle tarzı bir haber uygulaması. Expo (React Native) ile yazıldı; aynı kod Android ve iOS'ta çalışır. Arka uç **Firebase** (proje: `orduhaber-99edd`, veritabanı `haber`, bölge Frankfurt `europe-west3`).

## Özellikler
- **Akış:** manşet kartı, "Öne çıkanlar" şeridi, görselli son haberler, sonsuz kaydırma, kategoriler
- **Kaynaklar:** her kaynağın akışı; istemediğin kaynağı gizleme
- **Okuma ekranı:** başlık, kısa özet, görsel; haberin tamamı "Haberin devamını oku" ile kaynak sitede (telif)
- **Google ile giriş:** kaydedilenler buluta yazılır, her cihazda görünür; hesap silme
- **Bildirimler:** manşet ve yönetimden gönderilen bildirimler (FCM, `manset` konusu)
- **Çökme raporları** (Crashlytics) ve **kullanım istatistikleri** (Analytics; Ayarlar'dan kapatılabilir)
- **Yönetim paneli** (yalnızca yöneticiler): özet, kaynak ekle/düzenle/aç-kapat/"Şimdi oku", haber gizle, manşete sabitle (+ bildirim), serbest bildirim gönder, yönetici ekle/çıkar

## Mimari
```
RSS siteleri ──▶ Cloud Function fetchFeeds (15 dk, Cloud Scheduler)
                    └─▶ Firestore "haber": sources, articles ──▶ uygulama (kurallarla salt okunur)
uygulama ──▶ callable fonksiyonlar (refresh, claimAdmin, admin*, deleteMyAccount)
yönetim ──▶ FCM "manset" konusu ──▶ telefonlar
```
| Klasör | İçerik |
|---|---|
| `src/` | Uygulama (expo-router) |
| `functions/` | Cloud Functions (Node 22): RSS toplayıcı, yönetim, bildirim; `seed.mjs` başlangıç verisi |
| `firestore.rules`, `firestore.indexes.json` | Veritabanı erişim kuralları ve indeksler |
| `hosting/public/` | Web: ana sayfa, `/gizlilik`, `/hesap-silme` → https://orduhaber-99edd.web.app |
| `plugins/withReleaseSigning.js` | Sürüm derlemesini yükleme anahtarıyla imzalar |
| `scripts/gcp-setup.sh` | Google Cloud tek seferlik kurulum (Cloud Shell'de çalıştırıldı) |

## Yayın (GitHub Actions)
- **Firebase yayını** (`firebase.yml`): `functions/`, kurallar veya web sayfaları değişince Firebase'e yükler, başlangıç verisini ekler.
- **Android APK** (`android-apk.yml`): her `main` gönderiminde `.apk` (doğrudan kurulum) ve `.aab` (Google Play) üretir, Releases'e koyar, emülatörde açılış testi yapar.
- Google'a **anahtarsız** bağlanılır (Workload Identity Federation, yalnızca bu depo → `github-deploy` hesabı). Android yükleme anahtarı ve şifresi Google Cloud **Secret Manager**'da (`android-upload-keystore`, `android-upload-password`); depoda gizli bilgi yok.

## İlk yönetici
`functions/seed.mjs` içindeki `FIRST_ADMINS` e-postası, o Google hesabıyla ilk girişte yönetici olur. Sonraki yöneticiler uygulamadaki Yönetim → Yöneticiler ekranından eklenir.

## Google Play
- Yüklenecek dosya: Releases'teki `ordu-haber-N.aab`.
- Play App Signing açıldıktan sonra Play Console → Uygulama bütünlüğü'ndeki **uygulama imzalama anahtarının SHA-1**'ini Firebase → Proje ayarları → Android uygulaması → Parmak izi ekle'ye eklemek gerekir (yoksa Play'den indirilen sürümde Google girişi çalışmaz).
- Gizlilik politikası: https://orduhaber-99edd.web.app/gizlilik · Hesap silme: https://orduhaber-99edd.web.app/hesap-silme

## iOS
Firebase'e iOS uygulaması (`com.orduhaber.app`) eklenip `GoogleService-Info.plist` depoya konduktan sonra `npx eas-cli build -p ios` ile derlenir (Apple geliştirici hesabı gerekir).

## Geliştirme
```bash
npm install
npx expo prebuild && npx expo run:android   # Firebase yerel modül içerdiği için Expo Go'da çalışmaz
```
