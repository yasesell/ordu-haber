// Başlangıç verisi: kaynaklar ve ilk yönetici. Tekrar çalıştırılabilir; var olana dokunmaz.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

initializeApp({ projectId: 'orduhaber-99edd' });
const db = getFirestore('haber');

const SOURCES = [
  ['ordugazete', 'Ordu Gazete', 'https://www.ordugazete.com', 'https://www.ordugazete.com/rss', '#C62828', 10, true],
  ['orduolay', 'Ordu Olay', 'https://www.orduolay.com', 'https://www.orduolay.com/rss.xml', '#AD1457', 15, true],
  ['orduulak', 'Ordu Ulak', 'https://www.orduulak.com', 'https://www.orduulak.com/rss', '#1565C0', 20, true],
  ['orduajans', 'OrduAjans', 'https://www.orduajans.net', 'https://www.orduajans.net/rss.xml', '#EF6C00', 40, true],
  ['orducu', 'Orducu', 'https://www.orducu.com', 'https://www.orducu.com/rss', '#6A1B9A', 50, true],
  // İlçe haber siteleri (Aralık 2026'da RSS'leri denendi)
  ['unyenet', 'Ünye Net Haber', 'https://www.unyenethaber.com', 'https://www.unyenethaber.com/rss.xml', '#00838F', 60, true],
  ['unyegundem', 'Ünye Gündem', 'https://www.unyegundemhaber.com', 'https://www.unyegundemhaber.com/feed', '#2E7D32', 61, true],
  ['unyemedya', 'Ünye Medya', 'https://www.unyemedya.com', 'https://www.unyemedya.com/rss.xml', '#283593', 62, true],
  ['unyehaber', 'Ünye Haber', 'https://www.unyehaber.net', 'https://www.unyehaber.net/rss', '#4E342E', 63, true],
  ['unyesosyal', 'Ünye Sosyal', 'https://unyesosyal.com.tr', 'https://unyesosyal.com.tr/feed', '#D81B60', 64, true],
  ['fatsasoz', 'Fatsa Söz', 'https://www.fatsasozgazetesi.com', 'https://www.fatsasozgazetesi.com/feed/', '#F9A825', 70, true],
  ['fatsagunes', 'Güneş Gazetesi Fatsa', 'https://www.gunesgazetesi.net', 'https://www.gunesgazetesi.net/rss.xml', '#E65100', 71, true],
];
const FIRST_ADMINS = ['onurbalci52@gmail.com'];

let created = 0;
const SOURCE_DISTRICT = { unyenet: 'unye', unyegundem: 'unye', unyemedya: 'unye', unyehaber: 'unye', unyesosyal: 'unye', fatsasoz: 'fatsa', fatsagunes: 'fatsa' };
for (const [id, name, siteUrl, feedUrl, color, sort, active] of SOURCES) {
  const ref = db.collection('sources').doc(id);
  if (!(await ref.get()).exists) {
    await ref.set({ name, siteUrl, feedUrl, color, sort, active, ilce: SOURCE_DISTRICT[id] ?? null, articleCount: 0, todayCount: 0, latestAt: null, lastFetchedAt: null, lastOkAt: null, lastError: null, createdAt: FieldValue.serverTimestamp() });
    created++;
  }
}
const admins = await db.collection('admins').limit(1).get();
if (admins.empty) {
  for (const email of FIRST_ADMINS) await db.collection('pendingAdmins').doc(email).set({ addedBy: 'seed', createdAt: FieldValue.serverTimestamp() }, { merge: true });
}
console.log(`Kaynak: ${created} yeni, yönetici listesi ${admins.empty ? 'davet edildi' : 'zaten var'}`);

// Durum raporu + sayaç onarımı: kaynak sayaçlarını gerçek haber sayısıyla eşitler.
for (const d of (await db.collection('sources').get()).docs) {
  const s = d.data();
  let real = '?';
  try {
    real = (await db.collection('articles').where('sourceId', '==', d.id).count().get()).data().count;
    if (real !== s.articleCount) await d.ref.update({ articleCount: real });
  } catch (e) { real = `HATA: ${e.message}`; }
  console.log(`${d.id}: kayıtlı=${s.articleCount} gerçek=${real} sonOkuma=${s.lastFetchedAt?.toDate?.().toISOString() ?? '-'} hata=${s.lastError ?? '-'}`);
}
