// Bakım işleri (elle çalıştırılır): node maintenance.mjs <iş>
//   recategorize — elle düzeltilmemiş tüm haberlerin kategorisini yeni kurallarla yeniden hesaplar
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { classify, isNotice } from './category.js';
import { locality } from './locality.js';
import { mergeServices } from './services.js';
import { keywords } from './search.js';
import { pickBulletin } from './digest.js';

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
    if (isNotice(a.title) && !a.hidden) {
      batch.update(d.ref, { hidden: true, hiddenReason: 'ilan', visible: false, pinned: false });
      moves['ilan → gizlendi'] = (moves['ilan → gizlendi'] ?? 0) + 1;
      if (++n % 400 === 0) {
        await batch.commit();
        batch = db.batch();
      }
      continue;
    }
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
} else if (task === 'locality') {
  // Kaynaklara ilçe yaz, sonra tüm haberlerin ilçe ve yerel/ulusal etiketini hesapla
  const SOURCE_DISTRICT = { unyenet: 'unye', unyegundem: 'unye', unyemedya: 'unye', unyehaber: 'unye', unyesosyal: 'unye', fatsasoz: 'fatsa', fatsagunes: 'fatsa' };
  const sources = await db.collection('sources').get();
  const srcIlce = {};
  for (const d of sources.docs) {
    srcIlce[d.id] = d.get('ilce') ?? SOURCE_DISTRICT[d.id] ?? null;
    if (d.get('ilce') === undefined) await d.ref.update({ ilce: srcIlce[d.id] });
  }
  const snap = await db.collection('articles').get();
  let batch = db.batch();
  let n = 0;
  const stats = { yerel: 0, ulusal: 0, ilceli: 0 };
  const byIlce = {};
  for (const d of snap.docs) {
    const a = d.data();
    const loc = locality({ title: a.title, summary: a.summary ?? '', labels: a.labels ?? [], sourceDistrict: srcIlce[a.sourceId] });
    stats[loc.yerel ? 'yerel' : 'ulusal']++;
    if (loc.ilceler.length) stats.ilceli++;
    for (const i of loc.ilceler) byIlce[i] = (byIlce[i] ?? 0) + 1;
    if (JSON.stringify(a.ilceler ?? null) === JSON.stringify(loc.ilceler) && a.yerel === loc.yerel) continue;
    batch.update(d.ref, loc);
    if (++n % 400 === 0) {
      await batch.commit();
      batch = db.batch();
    }
  }
  await batch.commit();
  console.log(`${snap.size} haber; ${n} güncellendi`, stats);
  console.log('İlçelere göre:', byIlce);
  const ulusal = snap.docs.filter((d) => !locality({ title: d.get('title'), summary: d.get('summary') ?? '', labels: d.get('labels') ?? [], sourceDistrict: srcIlce[d.get('sourceId')] }).yerel);
  console.log('Ulusal sayılan örnekler:');
  for (const d of ulusal.slice(0, 15)) console.log(`  [${d.get('sourceId')}] ${d.get('title').slice(0, 90)}`);
} else if (task === 'keywords') {
  // Arama anahtarlarını (kw) tüm haberlere yazar
  const snap = await db.collection('articles').get();
  let batch = db.batch();
  let n = 0;
  for (const d of snap.docs) {
    const kw = keywords(d.get('title') ?? '', d.get('summary') ?? '');
    if (JSON.stringify(d.get('kw') ?? null) === JSON.stringify(kw)) continue;
    batch.update(d.ref, { kw });
    if (++n % 400 === 0) {
      await batch.commit();
      batch = db.batch();
    }
  }
  await batch.commit();
  console.log(`${snap.size} haber; ${n} haberin arama anahtarı yazıldı`);
} else if (task === 'check') {
  // Yeni özelliklerin verisini gösterir (yazmaz)
  const spor = (await db.collection('services').doc('spor').get()).data() ?? {};
  console.log('Maçlar:', JSON.stringify(spor.matches ?? null, null, 1));
  console.log('Spor durumu:', JSON.stringify((await db.collection('sportsState').doc('main').get()).data() ?? null));
  console.log('Reklam:', JSON.stringify((await db.collection('services').doc('reklam').get()).data()?.ads ?? null));
  const snap = await db.collection('articles').where('visible', '==', true).where('yerel', '==', true).orderBy('publishedAt', 'desc').limit(120).get();
  const since = Date.now() - 14 * 3_600_000;
  const rows = snap.docs.map((d) => ({ id: d.id, sourceId: d.get('sourceId'), pinned: !!d.get('pinned'), notified: !!d.get('notifiedAt'), local: (d.get('ilceler') ?? []).length > 0, publishedAt: d.get('publishedAt').toMillis(), title: d.get('title') })).filter((r) => r.publishedAt >= since);
  console.log('Bülten önizleme:', pickBulletin(rows, 5).map((r) => `[${r.sourceId}] ${r.title}`));
  const kw = await db.collection('articles').where('visible', '==', true).where('kw', 'array-contains', 'beled').orderBy('publishedAt', 'desc').limit(5).get();
  console.log('Arama "belediye":', kw.docs.map((d) => d.get('title')));
} else if (task === 'editor') {
  // Bir hesaba editör rolü verir (ör. Play inceleme hesabı). E-posta MAINT_EMAIL ortam değişkeninden gelir.
  const email = String(process.env.MAINT_EMAIL ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Geçerli bir e-posta girin');
  const u = await getAuth().getUserByEmail(email);
  const ref = db.collection('admins').doc(u.uid);
  const cur = await ref.get();
  if (cur.exists && cur.get('role') === 'admin') {
    console.log(`${email} zaten yönetici; değişiklik yapılmadı`);
  } else {
    await ref.set({ email, role: 'editor', addedBy: 'maintenance', note: 'Play inceleme hesabı', createdAt: FieldValue.serverTimestamp() });
    await db.collection('auditLog').add({ action: 'role.set', target: u.uid, detail: { email, role: 'editor', via: 'maintenance' }, by: null, at: FieldValue.serverTimestamp() });
    console.log(`${email} (${u.uid}) editör yapıldı`);
  }
} else if (task === 'services') {
  // Son 7 günün haberlerinden "bugün" belgesini baştan kur
  const since = new Date(Date.now() - 7 * 86_400_000);
  const snap = await db.collection('articles').where('publishedAt', '>', since).get();
  const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((a) => a.visible);
  const next = mergeServices({}, rows) ?? { findik: null, kesintiler: [] };
  await db.collection('services').doc('today').set({ ...next, updatedAt: new Date() });
  console.log('Fındık:', next.findik?.title ?? '-', JSON.stringify(next.findik?.prices ?? []));
  console.log('Kesintiler:', next.kesintiler.length);
  for (const k of next.kesintiler) console.log(`  [${k.kind}] ${k.title}`);
} else {
  console.error('Bilinmeyen iş:', task);
  process.exit(1);
}
