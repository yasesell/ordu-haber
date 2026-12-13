// Bakım işleri (elle çalıştırılır): node maintenance.mjs <iş>
//   recategorize — elle düzeltilmemiş tüm haberlerin kategorisini yeni kurallarla yeniden hesaplar
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { classify } from './category.js';

initializeApp({ projectId: 'orduhaber-99edd' });
const db = getFirestore('haber');
const task = process.argv[2];

if (task === 'recategorize') {
  const snap = await db.collection('articles').get();
  const moves = {};
  let batch = db.batch();
  let n = 0;
  for (const d of snap.docs) {
    const a = d.data();
    if (a.manual?.category) continue;
    const cat = classify({ labels: a.labels ?? [], title: a.title, summary: a.summary ?? '', link: a.link });
    if (cat === a.category) continue;
    const k = `${a.category} → ${cat}`;
    moves[k] = (moves[k] ?? 0) + 1;
    batch.update(d.ref, { category: cat });
    if (++n % 400 === 0) {
      await batch.commit();
      batch = db.batch();
    }
  }
  await batch.commit();
  console.log(`${snap.size} haberden ${n} tanesinin kategorisi değişti`);
  for (const [k, v] of Object.entries(moves).sort((x, y) => y[1] - x[1])) console.log(`  ${k}: ${v}`);
} else {
  console.error('Bilinmeyen iş:', task);
  process.exit(1);
}
