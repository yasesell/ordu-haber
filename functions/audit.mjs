// Salt okunur denetim: son haberlerin kategori dağılımı, kategori örnekleri, tekrar eden başlıklar, görsel oranı
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ projectId: 'orduhaber-99edd' });
const db = getFirestore('haber');
const snap = await db.collection('articles').orderBy('publishedAt', 'desc').limit(600).get();
const rows = snap.docs.map((d) => d.data());
const by = {};
for (const r of rows) (by[r.category] ??= []).push(r);
console.log('TOPLAM', rows.length, 'görselli', rows.filter((r) => r.imageUrl).length, 'özetsiz', rows.filter((r) => !r.summary).length);
for (const [c, list] of Object.entries(by)) {
  console.log(`\n== ${c}: ${list.length}`);
  for (const r of list.slice(0, 8)) console.log(`  [${r.sourceId}] ${r.title.slice(0, 90)}  <${r.link.slice(-60)}>`);
}
const norm = (t) => t.toLocaleLowerCase('tr-TR').replace(/[^a-zçğıöşü0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const seen = {};
for (const r of rows) (seen[norm(r.title)] ??= new Set()).add(r.sourceId);
const dup = Object.entries(seen).filter(([, s]) => s.size > 1);
console.log(`\nFARKLI KAYNAKTA AYNI BAŞLIK: ${dup.length}`);
for (const [t, s] of dup.slice(0, 10)) console.log(`  ${[...s].join(',')}: ${t}`);
const future = rows.filter((r) => r.publishedAt.toMillis() > Date.now());
console.log('GELECEK TARİHLİ', future.length);
const notif = await db.collection('notifications').orderBy('sentAt', 'desc').limit(10).get();
console.log('\nSON BİLDİRİMLER');
for (const d of notif.docs) console.log(`  ${d.get('sentAt')?.toDate().toISOString()} auto=${!!d.get('auto')} ${d.get('reason') ?? ''} ${d.get('body')?.slice(0, 70)}`);
