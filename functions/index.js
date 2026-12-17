// Ordu Haber: Cloud Functions (Firebase, europe-west3 / Frankfurt)
//  - fetchFeeds:     15 dakikada bir yerel haber sitelerinin RSS akışlarını okur
//  - refresh:        uygulamada aşağı çekip yenileyince (5 dk sınırlı); yönetici zorla yenileyebilir
//  - claimAdmin:     girişten sonra; e-posta bekleyen yöneticilerdeyse yönetici yapar
//  - admin*:         yönetim paneli işlemleri (yalnızca yönetici)
//  - deleteMyAccount: kullanıcının hesabını ve verisini siler
//  - onSourceWritten: kaynak açılıp kapanınca/ silinince haberlerinin görünürlüğünü günceller

import { createHash } from 'node:crypto';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';
import { XMLParser } from 'fast-xml-parser';
import { GoogleAuth } from 'google-auth-library';
import { CATEGORIES, classify, isNotice } from './category.js';
import { inQuiet, istParts, matchRule } from './notify-rules.js';
import { DISTRICTS, locality } from './locality.js';
import { breakingCondition, GENERAL_TOPIC, LEGACY_TOPIC } from './topics.js';
import { mergeServices } from './services.js';
import { LEAGUES, kickoffMs, parseGroups, parseStandings, parseWeekMatches, parseWeekNo, prettyTeam } from './sports.js';
import { activeAds, pickBulletin, safeAdUrl } from './digest.js';
import { keywords } from './search.js';
import { appleRoot, subscriptionState, verifyJws } from './appstore.js';

const REGION = 'europe-west3';
const DATABASE = 'haber';

setGlobalOptions({ region: REGION, maxInstances: 5 });
initializeApp();
const db = getFirestore(DATABASE);

const KEEP_DAYS = 45;
const THROTTLE_MS = 5 * 60_000;

// ---------------------------------------------------------------- yardımcılar

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  cdataPropName: '#cdata',
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
});

const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36 OrduHaber/1.0';

function txt(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return txt(v[0]);
  if (typeof v === 'object') return txt(v['#cdata'] ?? v['#text'] ?? v['@href'] ?? '');
  return '';
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', ndash: '–', mdash: '—' };
const decodeEntities = (s) =>
  s
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

const stripHtml = (html) =>
  decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

function absUrl(u, base) {
  if (!u) return null;
  try {
    const url = new URL(decodeEntities(u.trim()), base);
    if (url.protocol === 'http:') url.protocol = 'https:';
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function pickImage(item, html, base) {
  const cands = [];
  const push = (v) => {
    for (const x of Array.isArray(v) ? v : [v]) {
      if (x && typeof x === 'object') {
        const u = x['@url'] ?? x['@href'] ?? x['#text'];
        const type = x['@type'] ?? x['@medium'] ?? '';
        if (u && (!type || /image/i.test(type))) cands.push(u);
      } else if (typeof x === 'string') cands.push(x);
    }
  };
  push(item.enclosure);
  push(item['media:content']);
  push(item['media:thumbnail']);
  if (item['media:group']) {
    push(item['media:group']['media:content']);
    push(item['media:group']['media:thumbnail']);
  }
  push(item.image);
  push(item.ipimage);
  const m = html.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i);
  if (m) cands.push(m[1]);
  for (const c of cands) {
    const u = absUrl(c, base);
    if (u && !/\.(gif|svg)(\?|$)/i.test(u)) return u;
  }
  return null;
}

function parseDate(s) {
  const d = s ? new Date(s) : null;
  if (!d || isNaN(d.getTime())) return new Date();
  return d.getTime() > Date.now() + 5 * 60_000 ? new Date() : d;
}

async function fetchText(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' },
      redirect: 'follow',
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    const head = new TextDecoder('latin1').decode(buf.slice(0, 300));
    const ct = res.headers.get('content-type') ?? '';
    let charset = (ct.match(/charset=([\w-]+)/i)?.[1] ?? head.match(/encoding=["']([\w-]+)["']/i)?.[1] ?? 'utf-8').toLowerCase();
    if (charset === 'iso-8859-9') charset = 'windows-1254';
    try {
      return new TextDecoder(charset).decode(buf);
    } catch {
      return new TextDecoder('utf-8').decode(buf);
    }
  } finally {
    clearTimeout(t);
  }
}

/** RSS/Atom → haber satırları. Telif nedeniyle yalnızca başlık, kısa özet, görsel ve bağlantı saklanır. */
function parseFeed(xml, sourceId, base, sourceDistrict = null) {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml)) throw new Error('RSS değil');
  const doc = parser.parse(xml);
  const raw = doc?.rss?.channel?.item ?? doc?.['rdf:RDF']?.item ?? doc?.feed?.entry ?? [];
  const items = Array.isArray(raw) ? raw : [raw];
  const rows = new Map();
  for (const it of items.slice(0, 40)) {
    const title = stripHtml(txt(it.title));
    let link = txt(it.link);
    if (Array.isArray(it.link)) link = it.link.find((l) => !l['@rel'] || l['@rel'] === 'alternate')?.['@href'] ?? link;
    const linkAbs = absUrl(link, base);
    if (!title || !linkAbs) continue;
    const html = txt(it['content:encoded']) || txt(it.content) || txt(it.description) || txt(it.summary);
    let summary = stripHtml(txt(it.description) || txt(it.summary) || html).replace(/\s+/g, ' ');
    if (summary.startsWith(title)) summary = summary.slice(title.length).trim();
    if (summary.length > 280) summary = summary.slice(0, 277).replace(/\s+\S*$/, '') + '…';
    const labels = (Array.isArray(it.category) ? it.category : it.category ? [it.category] : []).map(txt).filter(Boolean);
    const guid = (txt(it.guid) || txt(it.id) || linkAbs).slice(0, 500);
    rows.set(guid, {
      id: createHash('sha1').update(`${sourceId}|${guid}`).digest('hex').slice(0, 24),
      sourceId,
      guid,
      title: title.slice(0, 300),
      summary: summary || null,
      link: linkAbs,
      imageUrl: pickImage(it, html, base),
      category: classify({ labels, title, summary, link: linkAbs }),
      labels: labels.slice(0, 5).map((l) => stripHtml(l).slice(0, 40)),
      ...locality({ title, summary, labels, sourceDistrict }),
      kw: keywords(title, summary),
      author: stripHtml(txt(it['dc:creator']) || txt(it.author?.name) || txt(it.author)).slice(0, 120) || null,
      publishedAt: Timestamp.fromDate(parseDate(txt(it.pubDate) || txt(it['dc:date']) || txt(it.published) || txt(it.updated))),
    });
  }
  return [...rows.values()];
}

async function commitInChunks(ops) {
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    ops.slice(i, i + 400).forEach((fn) => fn(batch));
    await batch.commit();
  }
}

/** Tek kaynağı okur ve yazar. Var olan haberde gizli/manşet durumuna, ilk yayın tarihine ve elle düzeltilen alanlara dokunmaz. */
const SAME_KEYS = ['title', 'summary', 'link', 'imageUrl', 'category', 'author', 'visible', 'labels', 'ilceler', 'yerel', 'kw'];
async function fetchSource(sourceDoc, fresh = []) {
  const s = sourceDoc.data();
  const now = Timestamp.now();
  try {
    const minTime = Date.now() - KEEP_DAYS * 86_400_000;
    const rows = parseFeed(await fetchText(s.feedUrl), sourceDoc.id, s.siteUrl, s.ilce ?? null).filter((r) => r.publishedAt.toMillis() >= minTime);
    let added = 0;
    let changed = 0;
    if (rows.length) {
      const refs = rows.map((r) => db.collection('articles').doc(r.id));
      const snaps = await db.getAll(...refs);
      const ops = [];
      rows.forEach((r, i) => {
        const { id, ...fields } = r;
        const old = snaps[i];
        if (old.exists) {
          const cur = old.data();
          // İlk görülen yayın tarihi korunur: tarihi bozuk akışlarda haber her turda en üste zıplamasın
          const { publishedAt, ...upd } = fields;
          upd.visible = !!s.active && !cur.hidden;
          for (const k of Object.keys(cur.manual ?? {})) delete upd[k];
          if (cur.manual?.title) upd.kw = keywords(cur.title, upd.summary ?? cur.summary);
          const same = (k) => JSON.stringify(upd[k] ?? null) === JSON.stringify(cur[k] ?? null);
          if (SAME_KEYS.every((k) => !(k in upd) || same(k))) return;
          changed++;
          ops.push((b) => b.update(refs[i], upd));
          return;
        }
        added++;
        if (!isNotice(r.title)) fresh.push({ ...r, sourceName: s.name, active: !!s.active });
        // İhale/resmi ilanlar otomatik gizlenir; panelde "Gizlenenler"de görünür, istenirse gösterilir
        const notice = isNotice(r.title);
        ops.push((b) =>
          b.set(refs[i], { ...fields, hidden: notice, hiddenReason: notice ? 'ilan' : null, pinned: false, pinnedAt: null, visible: !!s.active && !notice, createdAt: now }),
        );
      });
      await commitInChunks(ops);
    }
    const status = { lastFetchedAt: now, ...(rows.length ? { lastOkAt: now, lastError: null, failAlertAt: null } : { lastError: 'Akışta haber yok' }) };
    // Sayaçlar yeni haber geldiğinde ya da saatte bir yeniden hesaplanır (her turda 3 sorgu yerine)
    const stale = !s.countsAt || s.countsAt.toMillis() < Date.now() - 3_600_000;
    if (added || stale) await updateSourceCounts(sourceDoc.ref, { ...status, countsAt: now });
    else await sourceDoc.ref.update(status);
    return { id: sourceDoc.id, ok: rows.length > 0, count: rows.length, added, changed, withImage: rows.filter((r) => r.imageUrl).length };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    await sourceDoc.ref.update({ lastFetchedAt: now, lastError: msg });
    return { id: sourceDoc.id, ok: false, error: msg };
  }
}

/** 6 saattir okunamayan aktif kaynakları yöneticilere bir kez bildirir (kaynak düzelince sıfırlanır) */
const ADMIN_TOPIC = 'yonetim';
async function alertBrokenSources() {
  const limit = Date.now() - 6 * 3_600_000;
  const snap = await db.collection('sources').where('active', '==', true).get();
  const broken = snap.docs.filter((d) => {
    if (d.get('kind') === 'internal') return false;
    const ok = d.get('lastOkAt')?.toMillis() ?? d.get('createdAt')?.toMillis() ?? 0;
    return d.get('lastError') && ok < limit && !d.get('failAlertAt');
  });
  for (const d of broken) {
    await getMessaging().send({
      topic: ADMIN_TOPIC,
      notification: { title: 'Kaynak okunamıyor', body: `${d.get('name')} 6 saattir okunamıyor: ${String(d.get('lastError')).slice(0, 80)}` },
      data: { type: 'source', sourceId: d.id },
      android: { notification: { color: '#6B21A8' } },
    });
    await d.ref.update({ failAlertAt: FieldValue.serverTimestamp() });
  }
  return broken.length;
}

async function updateSourceCounts(ref, extra = {}) {
  const base = db.collection('articles').where('sourceId', '==', ref.id);
  const dayAgo = Timestamp.fromMillis(Date.now() - 86_400_000);
  const [all, today, latest] = await Promise.all([
    base.count().get(),
    base.where('publishedAt', '>', dayAgo).count().get(),
    base.orderBy('publishedAt', 'desc').limit(1).get(),
  ]);
  await ref.update({
    ...extra,
    articleCount: all.data().count,
    todayCount: today.data().count,
    latestAt: latest.docs[0]?.get('publishedAt') ?? null,
  });
}

async function runFetch({ force = false, all = false, source } = {}) {
  const col = db.collection('sources');
  let docs;
  if (source) {
    const d = await col.doc(source).get();
    if (!d.exists) throw new HttpsError('not-found', 'Kaynak bulunamadı');
    docs = [d];
  } else {
    docs = (all ? await col.get() : await col.where('active', '==', true).get()).docs;
  }
  // "okur" gibi iç kaynakların RSS'i yoktur
  const todo = docs.filter((d) => d.get('kind') !== 'internal' && (force || !d.get('lastFetchedAt') || d.get('lastFetchedAt').toMillis() < Date.now() - THROTTLE_MS));
  const fresh = [];
  const results = await Promise.all(todo.map((d) => fetchSource(d, fresh)));
  try {
    await updateServices(fresh);
  } catch (e) {
    logger.error('Bugün kartları güncellenemedi', e);
  }
  let auto = null;
  try {
    auto = await autoNotify(fresh);
  } catch (e) {
    logger.error('Otomatik bildirim hatası', e);
  }
  return { refreshed: results.length, skipped: docs.length - todo.length, results, fresh: fresh.length, auto };
}

/** Fındık fiyatı ve kesinti duyurularını "services/today" belgesine işler (uygulama tek okumayla alır) */
async function updateServices(fresh) {
  const ref = db.collection('services').doc('today');
  const cur = (await ref.get()).data() ?? {};
  const next = mergeServices(cur, fresh);
  if (next) await ref.set({ ...next, updatedAt: FieldValue.serverTimestamp() });
}

async function cleanup() {
  const cutoff = Timestamp.fromMillis(Date.now() - KEEP_DAYS * 86_400_000);
  const old = await db.collection('articles').where('publishedAt', '<', cutoff).limit(400).get();
  const ops = old.docs.filter((d) => !d.get('pinned')).map((d) => (b) => b.delete(d.ref));
  await commitInChunks(ops);
  return ops.length;
}

/** Yetki: 'admin' (her şey) ya da 'editor' (haber gizle/sabitle/düzenle, istatistik). Rolü olmayan eski kayıtlar admin sayılır. */
async function roleOf(uid) {
  if (!uid) return null;
  const d = await db.collection('admins').doc(uid).get();
  return d.exists ? (d.get('role') === 'editor' ? 'editor' : 'admin') : null;
}
async function isAdmin(uid) {
  return (await roleOf(uid)) !== null;
}

/** need: 'editor' = panele giren herkes, 'admin' = yalnızca tam yetkili */
async function requireAdmin(req, need = 'editor') {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Giriş yapmalısın');
  const role = await roleOf(req.auth.uid);
  if (!role) throw new HttpsError('permission-denied', 'Bu işlem için yönetici yetkisi gerekir');
  if (need === 'admin' && role !== 'admin') throw new HttpsError('permission-denied', 'Bu işlem için tam yönetici yetkisi gerekir (editör yapamaz)');
  return req.auth.uid;
}

/** Yönetim işlem kaydı: kim, ne zaman, neyi değiştirdi */
async function audit(req, action, target, detail = {}) {
  try {
    await db.collection('auditLog').add({
      uid: req.auth?.uid ?? null,
      email: req.auth?.token?.email ?? null,
      action,
      target: target ?? null,
      detail,
      at: FieldValue.serverTimestamp(),
    });
  } catch (e) {
    logger.warn('İşlem kaydı yazılamadı', e);
  }
}

const callOpts = { cors: true, invoker: 'public' };

// ---------------------------------------------------------------- zamanlanmış işler

export const fetchFeeds = onSchedule({ schedule: 'every 15 minutes', timeZone: 'Europe/Istanbul', timeoutSeconds: 300, memory: '512MiB' }, async () => {
  const r = await runFetch({ force: true });
  const removed = await cleanup();
  let alerts = 0;
  try {
    alerts = await alertBrokenSources();
  } catch (e) {
    logger.error('Kaynak uyarısı gönderilemedi', e);
  }
  const written = r.results.reduce((n, x) => n + (x.added ?? 0) + (x.changed ?? 0), 0);
  logger.info('RSS güncellendi', { refreshed: r.refreshed, ok: r.results.filter((x) => x.ok).length, removed, fresh: r.fresh, written, alerts, auto: r.auto });
});

// ---------------------------------------------------------------- herkese açık

/** Aşağı çekip yenile: herkes çağırabilir, kaynak başına 5 dk sınırlı. force/all/source yalnızca yönetici. */
export const refresh = onCall({ ...callOpts, timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  const { force, all, source } = req.data ?? {};
  // App Check henüz zorunlu değil: gerçek uygulamadan gelen isteklerin oranını ölçmek için kaydedilir
  logger.info('refresh çağrısı', { appCheck: !!req.app });
  if (force || all || source) await requireAdmin(req);
  return runFetch({ force: !!force, all: !!all, source: typeof source === 'string' ? source : undefined });
});

/** Girişten sonra: e-posta bekleyen yönetici listesindeyse yönetici yapar; kullanıcı kaydını tutar. */
export const claimAdmin = onCall(callOpts, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Giriş yapmalısın');
  const { uid, token } = req.auth;
  const email = (token.email ?? '').toLowerCase();
  const userRef = db.collection('users').doc(uid);
  const existing = await userRef.get();
  await userRef.set(
    {
      email,
      name: token.name ?? null,
      photoUrl: token.picture ?? null,
      lastLoginAt: FieldValue.serverTimestamp(),
      ...(existing.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
    },
    { merge: true },
  );
  if (email && token.email_verified) {
    const pending = db.collection('pendingAdmins').doc(email);
    const p = await pending.get();
    if (p.exists) {
      await db.collection('admins').doc(uid).set({ email, role: p.get('role') === 'editor' ? 'editor' : 'admin', addedBy: p.get('addedBy') ?? null, createdAt: FieldValue.serverTimestamp() });
      await pending.delete();
    }
  }
  const role = await roleOf(uid);
  return { isAdmin: role !== null, role };
});

/** Hesabı ve tüm kişisel veriyi siler (kaydedilenler, kullanıcı kaydı, yöneticilik, Google girişi). */
export const deleteMyAccount = onCall(callOpts, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Giriş yapmalısın');
  const uid = req.auth.uid;
  await db.recursiveDelete(db.collection('users').doc(uid));
  await db.collection('admins').doc(uid).delete();
  await getAuth().deleteUser(uid);
  return { ok: true };
});

// ---------------------------------------------------------------- yönetim

export const adminStats = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const a = db.collection('articles');
  const dayAgo = Timestamp.fromMillis(Date.now() - 86_400_000);
  const weekAgo = Date.now() - 7 * 86_400_000;
  const [articles, today, hidden, pinned, sources, bookmarks] = await Promise.all([
    a.count().get(),
    a.where('publishedAt', '>', dayAgo).count().get(),
    a.where('hidden', '==', true).count().get(),
    a.where('pinned', '==', true).count().get(),
    db.collection('sources').get(),
    db.collectionGroup('bookmarks').count().get(),
  ]);
  let users = 0;
  let usersWeek = 0;
  let pageToken;
  do {
    const page = await getAuth().listUsers(1000, pageToken);
    users += page.users.length;
    usersWeek += page.users.filter((u) => new Date(u.metadata.creationTime).getTime() > weekAgo).length;
    pageToken = page.pageToken;
  } while (pageToken);
  const active = sources.docs.filter((d) => d.get('active'));
  const lastFetch = active.map((d) => d.get('lastFetchedAt')?.toMillis() ?? 0).reduce((m, x) => Math.max(m, x), 0);
  return {
    articles: articles.data().count,
    today: today.data().count,
    hidden: hidden.data().count,
    pinned: pinned.data().count,
    sources_active: active.length,
    sources_error: active.filter((d) => d.get('lastError')).length,
    users,
    users_week: usersWeek,
    bookmarks: bookmarks.data().count,
    last_fetch: lastFetch ? new Date(lastFetch).toISOString() : null,
  };
});

export const adminSetHidden = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const { id, hidden } = req.data ?? {};
  const ref = db.collection('articles').doc(String(id));
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Haber bulunamadı');
  const src = await db.collection('sources').doc(snap.get('sourceId')).get();
  await ref.update(hidden ? { hidden: true, pinned: false, pinnedAt: null, visible: false } : { hidden: false, visible: !!src.get('active') });
  await audit(req, hidden ? 'article.hide' : 'article.show', snap.id, { title: snap.get('title') });
  return { ok: true };
});

// ---------------------------------------------------------------- otomatik "son dakika" bildirimi

const notifyRef = () => db.collection('config').doc('notify');
const notifyStateRef = () => db.collection('config').doc('notifyState');
const DEFAULT_NOTIFY = {
  autoEnabled: true,
  keywords: ['son dakika', 'flaş', 'acı haber', 'sıcak gelişme', 'acil'],
  categories: [],
  sources: [],
  minGapMin: 30,
  dailyMax: 5,
  quietStart: 23,
  quietEnd: 7,
  maxAgeMin: 120,
  titlePrefix: 'Son dakika',
};

async function getNotifySettings() {
  const snap = await notifyRef().get();
  return { ...DEFAULT_NOTIFY, ...(snap.exists ? snap.data() : {}) };
}

/** Yeni gelen haberlerden kurallara uyan en yenisini, sınırlar içinde abonelere bildirir. */
async function autoNotify(fresh) {
  if (!fresh.length) return null;
  const s = await getNotifySettings();
  if (!s.autoEnabled) return { skipped: 'kapalı' };
  const now = Date.now();
  const cands = fresh
    .filter((a) => a.active && now - a.publishedAt.toMillis() <= s.maxAgeMin * 60_000)
    .map((a) => ({ a, why: matchRule(a, s) }))
    .filter((x) => x.why)
    .sort((x, y) => y.a.publishedAt.toMillis() - x.a.publishedAt.toMillis());
  if (!cands.length) return { skipped: 'uyan yok' };
  const { day, hour } = istParts();
  if (inQuiet(hour, s)) return { skipped: 'sessiz saat' };
  const pick = cands[0];
  const ok = await db.runTransaction(async (tx) => {
    const st = (await tx.get(notifyStateRef())).data() ?? {};
    const count = st.day === day ? st.count ?? 0 : 0;
    if (count >= s.dailyMax) return 'günlük sınır';
    if (st.lastAt && now - st.lastAt < s.minGapMin * 60_000) return 'aralık';
    tx.set(notifyStateRef(), { day, count: count + 1, lastAt: now }, { merge: true });
    return true;
  });
  if (ok !== true) return { skipped: ok };
  const a = pick.a;
  const title = `${s.titlePrefix || 'Son dakika'} · ${a.sourceName}`.slice(0, 80);
  await sendHeadline({ title, body: a.title, articleId: a.id, imageUrl: a.imageUrl ?? undefined, condition: breakingCondition(a) });
  await db.collection('articles').doc(a.id).update({ notifiedAt: FieldValue.serverTimestamp() });
  await db.collection('notifications').add({ title, body: a.title, articleId: a.id, auto: true, reason: pick.why, sentBy: null, sentAt: FieldValue.serverTimestamp() });
  logger.info('Otomatik bildirim gönderildi', { id: a.id, why: pick.why });
  return { sent: a.id, why: pick.why };
}

/** Elle gönderimler de aralık sayacını başlatır (art arda iki bildirim gitmesin) */
const markManualSend = () => notifyStateRef().set({ lastAt: Date.now() }, { merge: true });

/**
 * Bildirim gönderir. Eski uygulama sürümleri "manset" konusundadır, onlara her zaman gider.
 * Yeni sürüm: `condition` verilirse (son dakika: ilçe + kategori) ona, yoksa "genel" konusuna.
 */
async function sendHeadline({ title, body, articleId, imageUrl, condition }) {
  const base = {
    notification: { title, body, ...(imageUrl ? { imageUrl } : {}) },
    data: articleId ? { articleId } : {},
    android: { priority: 'high', notification: { color: '#6B21A8', ...(imageUrl ? { imageUrl } : {}) } },
    apns: { payload: { aps: { sound: 'default' } }, ...(imageUrl ? { fcmOptions: { imageUrl } } : {}) },
  };
  await getMessaging().send({ ...base, topic: LEGACY_TOPIC });
  return getMessaging().send(condition ? { ...base, condition } : { ...base, topic: GENERAL_TOPIC });
}

/** Manşete sabitler (aynı anda tek manşet). notify: true ise abonelere bildirim gönderir. */
export const adminSetPinned = onCall(callOpts, async (req) => {
  const { id, pinned, notify } = req.data ?? {};
  const uid = await requireAdmin(req, notify ? 'admin' : 'editor');
  const ref = db.collection('articles').doc(String(id));
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Haber bulunamadı');
  if (pinned) {
    const current = await db.collection('articles').where('pinned', '==', true).get();
    await commitInChunks(current.docs.map((d) => (b) => b.update(d.ref, { pinned: false, pinnedAt: null })));
    const src = await db.collection('sources').doc(snap.get('sourceId')).get();
    await ref.update({ pinned: true, pinnedAt: FieldValue.serverTimestamp(), hidden: false, visible: !!src.get('active') });
    if (notify) {
      await sendHeadline({ title: 'Ordu Haber · Manşet', body: snap.get('title'), articleId: snap.id, imageUrl: snap.get('imageUrl') });
      await db.collection('notifications').add({ title: 'Ordu Haber · Manşet', body: snap.get('title'), articleId: snap.id, auto: false, sentBy: uid, sentAt: FieldValue.serverTimestamp() });
      await snap.ref.update({ notifiedAt: FieldValue.serverTimestamp() });
      await markManualSend();
    }
  } else {
    await ref.update({ pinned: false, pinnedAt: null });
  }
  await audit(req, pinned ? (notify ? 'article.pin+notify' : 'article.pin') : 'article.unpin', snap.id, { title: snap.get('title') });
  return { ok: true };
});

/** Serbest bildirim: başlık + metin, isteğe bağlı bir habere bağlanır. */
export const adminNotify = onCall(callOpts, async (req) => {
  const uid = await requireAdmin(req, 'admin');
  const title = String(req.data?.title ?? '').trim().slice(0, 80);
  const body = String(req.data?.body ?? '').trim().slice(0, 240);
  const articleId = req.data?.articleId ? String(req.data.articleId) : undefined;
  if (title.length < 2 || body.length < 2) throw new HttpsError('invalid-argument', 'Başlık ve metin yaz');
  let imageUrl;
  if (articleId) imageUrl = (await db.collection('articles').doc(articleId).get()).get('imageUrl') ?? undefined;
  await sendHeadline({ title, body, articleId, imageUrl });
  await db.collection('notifications').add({ title, body, articleId: articleId ?? null, auto: false, sentBy: uid, sentAt: FieldValue.serverTimestamp() });
  await markManualSend();
  await audit(req, 'notify.send', articleId ?? null, { title, body });
  return { ok: true };
});

export const adminListAdmins = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const [admins, pending] = await Promise.all([db.collection('admins').get(), db.collection('pendingAdmins').get()]);
  const users = admins.empty ? { users: [] } : await getAuth().getUsers(admins.docs.map((d) => ({ uid: d.id })));
  const byId = Object.fromEntries(users.users.map((u) => [u.uid, u]));
  return [
    ...admins.docs.map((d) => ({
      user_id: d.id,
      email: byId[d.id]?.email ?? d.get('email') ?? '',
      name: byId[d.id]?.displayName ?? null,
      role: d.get('role') === 'editor' ? 'editor' : 'admin',
      pending: false,
      created_at: d.get('createdAt')?.toDate().toISOString() ?? null,
    })),
    ...pending.docs.map((d) => ({ user_id: null, email: d.id, name: null, role: d.get('role') === 'editor' ? 'editor' : 'admin', pending: true, created_at: d.get('createdAt')?.toDate().toISOString() ?? null })),
  ];
});

export const adminAddAdmin = onCall(callOpts, async (req) => {
  const uid = await requireAdmin(req, 'admin');
  const email = String(req.data?.email ?? '').trim().toLowerCase();
  const role = req.data?.role === 'editor' ? 'editor' : 'admin';
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpsError('invalid-argument', 'Geçerli bir e-posta yaz');
  try {
    const u = await getAuth().getUserByEmail(email);
    await db.collection('admins').doc(u.uid).set({ email, role, addedBy: uid, createdAt: FieldValue.serverTimestamp() });
    await audit(req, 'admin.add', u.uid, { email, role });
    return 'added';
  } catch (e) {
    if (e?.code !== 'auth/user-not-found') throw e;
    await db.collection('pendingAdmins').doc(email).set({ role, addedBy: uid, createdAt: FieldValue.serverTimestamp() });
    await audit(req, 'admin.invite', email, { role });
    return 'pending';
  }
});

export const adminRemoveAdmin = onCall(callOpts, async (req) => {
  const uid = await requireAdmin(req, 'admin');
  const { userId, email } = req.data ?? {};
  if (userId) {
    if (userId === uid) throw new HttpsError('failed-precondition', 'Kendi yetkini kaldıramazsın');
    await db.collection('admins').doc(String(userId)).delete();
  }
  if (email) await db.collection('pendingAdmins').doc(String(email).toLowerCase()).delete();
  await audit(req, 'admin.remove', userId ?? email ?? null);
  return { ok: true };
});

// ---------------------------------------------------------------- yönetim: bildirim ayarları ve geçmişi

const CATS = CATEGORIES;
const clampInt = (v, lo, hi, def) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};

export const adminGetNotify = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const [s, st] = await Promise.all([getNotifySettings(), notifyStateRef().get()]);
  const { day } = istParts();
  const state = st.data() ?? {};
  return {
    settings: s,
    today: state.day === day ? state.count ?? 0 : 0,
    last_at: state.lastAt ? new Date(state.lastAt).toISOString() : null,
  };
});

export const adminSaveNotify = onCall(callOpts, async (req) => {
  const uid = await requireAdmin(req, 'admin');
  const d = req.data ?? {};
  const words = (Array.isArray(d.keywords) ? d.keywords : String(d.keywords ?? '').split(','))
    .map((k) => String(k).trim())
    .filter((k) => k.length >= 2)
    .slice(0, 30);
  const s = {
    autoEnabled: !!d.autoEnabled,
    keywords: [...new Set(words)],
    categories: (Array.isArray(d.categories) ? d.categories : []).filter((c) => CATS.includes(c)),
    sources: (Array.isArray(d.sources) ? d.sources : []).map(String).slice(0, 50),
    minGapMin: clampInt(d.minGapMin, 5, 720, 30),
    dailyMax: clampInt(d.dailyMax, 0, 50, 5),
    quietStart: clampInt(d.quietStart, 0, 23, 23),
    quietEnd: clampInt(d.quietEnd, 0, 23, 7),
    maxAgeMin: clampInt(d.maxAgeMin, 15, 1440, 120),
    titlePrefix: String(d.titlePrefix ?? 'Son dakika').trim().slice(0, 30) || 'Son dakika',
    updatedBy: uid,
    updatedAt: FieldValue.serverTimestamp(),
  };
  await notifyRef().set(s);
  await audit(req, 'notify.settings', null, { autoEnabled: s.autoEnabled, keywords: s.keywords, categories: s.categories });
  return { ok: true };
});

/** Ayarları kaydetmeden önce dene: son 24 saatte hangi haberler kurala uyardı? */
export const adminPreviewNotify = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const s = { ...(await getNotifySettings()), ...(req.data ?? {}) };
  if (!Array.isArray(s.keywords)) s.keywords = String(s.keywords ?? '').split(',').map((k) => k.trim()).filter(Boolean);
  const dayAgo = Timestamp.fromMillis(Date.now() - 86_400_000);
  const snap = await db.collection('articles').where('publishedAt', '>', dayAgo).orderBy('publishedAt', 'desc').limit(400).get();
  const rows = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((a) => a.visible)
    .map((a) => ({ id: a.id, title: a.title, source_id: a.sourceId, published_at: a.publishedAt.toDate().toISOString(), why: matchRule(a, s) }))
    .filter((a) => a.why);
  return { count: rows.length, items: rows.slice(0, 30) };
});

export const adminNotifications = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const snap = await db.collection('notifications').orderBy('sentAt', 'desc').limit(60).get();
  const senders = [...new Set(snap.docs.map((d) => d.get('sentBy')).filter(Boolean))];
  const users = senders.length ? (await getAuth().getUsers(senders.map((uid) => ({ uid })))).users : [];
  const byId = Object.fromEntries(users.map((u) => [u.uid, u.email]));
  return snap.docs.map((d) => ({
    id: d.id,
    title: d.get('title'),
    body: d.get('body'),
    article_id: d.get('articleId') ?? null,
    auto: !!d.get('auto'),
    reason: d.get('reason') ?? null,
    sent_by: d.get('sentBy') ? byId[d.get('sentBy')] ?? 'yönetici' : null,
    sent_at: d.get('sentAt')?.toDate().toISOString() ?? null,
  }));
});

// ---------------------------------------------------------------- yönetim: haber düzenleme, üyeler, istatistik

/** Başlık / kategori düzeltir; RSS sonraki okumada bu alanları ezmez */
export const adminUpdateArticle = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const { id, title, category } = req.data ?? {};
  const ref = db.collection('articles').doc(String(id));
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Haber bulunamadı');
  const upd = {};
  const manual = { ...(snap.get('manual') ?? {}) };
  if (typeof title === 'string') {
    const t = title.trim().slice(0, 300);
    if (t.length < 5) throw new HttpsError('invalid-argument', 'Başlık çok kısa');
    upd.title = t;
    upd.kw = keywords(t, snap.get('summary'));
    manual.title = true;
  }
  if (typeof category === 'string') {
    if (!CATS.includes(category)) throw new HttpsError('invalid-argument', 'Geçersiz kategori');
    upd.category = category;
    manual.category = true;
  }
  if (!Object.keys(upd).length) return { ok: true };
  await ref.update({ ...upd, manual });
  await audit(req, 'article.edit', snap.id, { before: { title: snap.get('title'), category: snap.get('category') }, after: upd });
  return { ok: true };
});

export const adminUsers = onCall(callOpts, async (req) => {
  await requireAdmin(req, 'admin');
  const [admins, page] = await Promise.all([db.collection('admins').get(), getAuth().listUsers(1000)]);
  const adminIds = new Set(admins.docs.map((d) => d.id));
  return page.users
    .map((u) => ({
      uid: u.uid,
      email: u.email ?? '',
      name: u.displayName ?? null,
      photo: u.photoURL ?? null,
      created_at: u.metadata.creationTime ? new Date(u.metadata.creationTime).toISOString() : null,
      last_login: u.metadata.lastSignInTime ? new Date(u.metadata.lastSignInTime).toISOString() : null,
      is_admin: adminIds.has(u.uid),
      disabled: u.disabled,
    }))
    .sort((a, b) => (b.last_login ?? '').localeCompare(a.last_login ?? ''));
});

/** Son 7 günün haber sayıları: gün, kategori ve kaynak kırılımı */
export const adminInsights = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const since = Timestamp.fromMillis(Date.now() - 7 * 86_400_000);
  const [snap, notif] = await Promise.all([
    db.collection('articles').where('publishedAt', '>', since).orderBy('publishedAt', 'desc').limit(2000).get(),
    db.collection('notifications').where('sentAt', '>', since).get(),
  ]);
  const days = {};
  for (let i = 6; i >= 0; i--) days[istParts(new Date(Date.now() - i * 86_400_000)).day] = 0;
  const cats = {};
  const srcs = {};
  for (const d of snap.docs) {
    const day = istParts(d.get('publishedAt').toDate()).day;
    if (day in days) days[day]++;
    cats[d.get('category') ?? 'Gündem'] = (cats[d.get('category') ?? 'Gündem'] ?? 0) + 1;
    srcs[d.get('sourceId')] = (srcs[d.get('sourceId')] ?? 0) + 1;
  }
  return {
    days: Object.entries(days).map(([day, count]) => ({ day, count })),
    categories: Object.entries(cats).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    sources: Object.entries(srcs).map(([id, count]) => ({ id, count })).sort((a, b) => b.count - a.count),
    notifications_week: notif.size,
    notifications_auto_week: notif.docs.filter((d) => d.get('auto')).length,
  };
});

// ---------------------------------------------------------------- yönetim: roller, kaynaklar, işlem kaydı

export const adminSetRole = onCall(callOpts, async (req) => {
  const uid = await requireAdmin(req, 'admin');
  const { userId, email, role } = req.data ?? {};
  const r = role === 'editor' ? 'editor' : 'admin';
  if (userId) {
    if (userId === uid) throw new HttpsError('failed-precondition', 'Kendi rolünü değiştiremezsin');
    const ref = db.collection('admins').doc(String(userId));
    if (!(await ref.get()).exists) throw new HttpsError('not-found', 'Yönetici bulunamadı');
    await ref.update({ role: r });
  } else if (email) {
    await db.collection('pendingAdmins').doc(String(email).toLowerCase()).update({ role: r });
  }
  await audit(req, 'admin.role', userId ?? email ?? null, { role: r });
  return { ok: true };
});

const SOURCE_ID = /^[a-z0-9-]{2,40}$/;
function cleanSource(d) {
  const name = String(d.name ?? '').trim();
  const siteUrl = String(d.siteUrl ?? '').trim();
  const feedUrl = String(d.feedUrl ?? '').trim();
  const color = String(d.color ?? '').trim();
  const sort = clampInt(d.sort, 0, 999, 100);
  if (name.length < 2 || name.length > 60) throw new HttpsError('invalid-argument', 'Kaynak adı 2–60 karakter olmalı');
  if (!/^https?:\/\/.+/.test(siteUrl) || !/^https?:\/\/.+/.test(feedUrl)) throw new HttpsError('invalid-argument', 'Adresler http(s):// ile başlamalı');
  if (!/^#[0-9A-Fa-f]{6}$/.test(color)) throw new HttpsError('invalid-argument', 'Renk #RRGGBB biçiminde olmalı');
  const ilce = d.ilce && DISTRICTS[d.ilce] ? d.ilce : null;
  return { name, siteUrl, feedUrl, color, sort, active: !!d.active, ilce };
}

export const adminSaveSource = onCall(callOpts, async (req) => {
  await requireAdmin(req, 'admin');
  const id = String(req.data?.id ?? '');
  if (!SOURCE_ID.test(id)) throw new HttpsError('invalid-argument', 'Kısa ad yalnızca küçük harf, rakam ve tire olabilir');
  const fields = cleanSource(req.data ?? {});
  const ref = db.collection('sources').doc(id);
  const before = await ref.get();
  if (req.data?.isNew) {
    if (before.exists) throw new HttpsError('already-exists', 'Bu kısa adla bir kaynak zaten var');
    await ref.set({ ...fields, articleCount: 0, todayCount: 0, latestAt: null, lastFetchedAt: null, lastOkAt: null, lastError: null, createdAt: FieldValue.serverTimestamp() });
  } else {
    if (!before.exists) throw new HttpsError('not-found', 'Kaynak bulunamadı');
    await ref.update(fields);
  }
  await audit(req, req.data?.isNew ? 'source.add' : 'source.edit', id, fields);
  return { ok: true };
});

export const adminSetSourceActive = onCall(callOpts, async (req) => {
  await requireAdmin(req, 'admin');
  const id = String(req.data?.id ?? '');
  const ref = db.collection('sources').doc(id);
  if (!(await ref.get()).exists) throw new HttpsError('not-found', 'Kaynak bulunamadı');
  await ref.update({ active: !!req.data?.active });
  await audit(req, req.data?.active ? 'source.on' : 'source.off', id);
  return { ok: true };
});

export const adminDeleteSource = onCall(callOpts, async (req) => {
  await requireAdmin(req, 'admin');
  const id = String(req.data?.id ?? '');
  const ref = db.collection('sources').doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Kaynak bulunamadı');
  await ref.delete();
  await audit(req, 'source.delete', id, { name: snap.get('name') });
  return { ok: true };
});

export const adminAuditLog = onCall(callOpts, async (req) => {
  await requireAdmin(req, 'admin');
  const snap = await db.collection('auditLog').orderBy('at', 'desc').limit(150).get();
  return snap.docs.map((d) => ({
    id: d.id,
    email: d.get('email'),
    action: d.get('action'),
    target: d.get('target'),
    detail: d.get('detail') ?? {},
    at: d.get('at')?.toDate().toISOString() ?? null,
  }));
});

// ---------------------------------------------------------------- paylaşım sayfası

const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.orduhaber.app';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * https://orduhaber-99edd.web.app/h/<haber> — paylaşılan haber bağlantısı.
 * Uygulama yüklü Android telefonda doğrudan uygulamada açılır (App Links); değilse bu sayfa
 * önizleme (WhatsApp/Facebook kartı için og: etiketleri), kaynağa bağlantı ve Play bağlantısı gösterir.
 */
export const share = onRequest({ memory: '256MiB', maxInstances: 3 }, async (req, res) => {
  const id = String(req.path.split('/').filter(Boolean).pop() ?? '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 40);
  const snap = id ? await db.collection('articles').doc(id).get() : null;
  const a = snap?.exists && snap.get('visible') ? snap.data() : null;
  const src = a ? (await db.collection('sources').doc(a.sourceId).get()).data() : null;
  const title = a ? a.title : 'Ordu Haber';
  const desc = a ? a.summary ?? `${src?.name ?? 'Yerel kaynak'} haberi` : "Ordu'nun ve ilçelerinin yerel haberleri tek yerde.";
  const url = `https://orduhaber-99edd.web.app/h/${id}`;
  res.set('Cache-Control', 'public, max-age=300, s-maxage=600');
  res.status(a ? 200 : 404).send(`<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Ordu Haber</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="Ordu Haber">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">${a?.imageUrl ? `<meta property="og:image" content="${esc(a.imageUrl)}">` : ''}
<meta name="twitter:card" content="${a?.imageUrl ? 'summary_large_image' : 'summary'}">
<meta name="robots" content="noindex">
<style>:root{--bg:#fff;--text:#15121a;--soft:#4b4655;--muted:#837c8f;--accent:#6B21A8;--card:#f4f0f8}
@media(prefers-color-scheme:dark){:root{--bg:#0f0d12;--text:#f2eff6;--soft:#cbc4d6;--muted:#958da3;--accent:#B57BFF;--card:#1b1821}}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:640px;margin:0 auto;padding:20px 16px 48px}header{display:flex;align-items:center;gap:10px;margin-bottom:18px}
.logo{width:34px;height:34px;border-radius:10px;background:var(--accent);color:#fff;display:grid;place-items:center;font-weight:800}
img.hero{width:100%;border-radius:16px;aspect-ratio:16/9;object-fit:cover;background:var(--card)}h1{font-size:24px;line-height:1.25;margin:16px 0 8px}
p{color:var(--soft)}.muted{color:var(--muted);font-size:14px}.btn{display:block;text-align:center;padding:14px;border-radius:999px;font-weight:700;text-decoration:none;margin-top:12px}
.primary{background:var(--accent);color:#fff}.ghost{background:var(--card);color:var(--text)}</style></head>
<body><main><header><div class="logo">OH</div><strong>Ordu Haber</strong></header>
${a ? `${a.imageUrl ? `<img class="hero" src="${esc(a.imageUrl)}" alt="">` : ''}
<h1>${esc(a.title)}</h1><p>${esc(a.summary ?? '')}</p>
${a.sourceId === 'okur'
    ? '<p class="muted">Okur haberi: bir okurumuzun ihbarı, Ordu Haber editörlerince incelenip yayımlandı.</p>'
    : `<p class="muted">${esc(src?.name ?? '')} · Haberin tamamı ve tüm hakları kaynağına aittir.</p>
<a class="btn primary" href="${esc(a.link)}" rel="noopener">Haberin devamını ${esc(src?.name ?? 'kaynakta')} sitesinde oku</a>`}`
    : '<h1>Haber bulunamadı</h1><p>Bu haber kaldırılmış ya da süresi dolmuş olabilir.</p>'}
<a class="btn ghost" href="${PLAY_URL}">Ordu Haber uygulamasını indir</a>
</main></body></html>`);
});

// ---------------------------------------------------------------- yerel spor (TFF puan durumları)

async function fetchTff(pageId, groupId) {
  const url = `https://www.tff.org/Default.aspx?pageID=${pageId}${groupId ? `&grupID=${groupId}` : ''}`;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`TFF HTTP ${res.status}`);
    return new TextDecoder('windows-1254').decode(await res.arrayBuffer());
  } finally {
    clearTimeout(t);
  }
}

/** Ordu takımlarının bulunduğu grupların puan durumlarını "services/spor" belgesine yazar */
export async function updateSports() {
  const leagues = [];
  const matches = [];
  for (const lg of LEAGUES) {
    const first = await fetchTff(lg.pageId);
    const groups = parseGroups(first, lg.pageId);
    const pages = groups.length ? groups : [{ id: null, name: '' }];
    for (const g of pages) {
      const html = g.id ? await fetchTff(lg.pageId, g.id) : first;
      const rows = parseStandings(html);
      if (!rows.some((r) => r.ordu)) continue;
      const week = parseWeekNo(html);
      for (const mt of parseWeekMatches(html)) {
        if (mt.ordu) matches.push({ ...mt, home: prettyTeam(mt.home), away: prettyTeam(mt.away), league: lg.name, week });
      }
      leagues.push({
        id: `${lg.id}-${g.id ?? 'tek'}`,
        name: lg.name,
        group: /^\d+$/.test(g.name) ? `${Number(g.name)}.` : g.name,
        source: `https://www.tff.org/Default.aspx?pageID=${lg.pageId}${g.id ? `&grupID=${g.id}` : ''}`,
        rows: rows.map((r) => ({ ...r, team: prettyTeam(r.team) })),
      });
    }
  }
  matches.sort((a, b) => kickoffMs(a) - kickoffMs(b));
  if (leagues.length) await db.collection('services').doc('spor').set({ leagues, matches, updatedAt: FieldValue.serverTimestamp() });
  return { groups: leagues.length, matches };
}

// Maç günü: maç saatine yakın sık, diğer zamanlarda 3 saatte bir çekilir; maç günü ve sonuç bildirimi "spor" konusuna gider
const SPORT_TOPIC = 'spor';
const sportStateRef = () => db.collection('sportsState').doc('main');
const HOUR = 3_600_000;

function sportsDue(state, now = Date.now()) {
  if (!state.lastFetchAt || now - state.lastFetchAt > 3 * HOUR - 5 * 60_000) return true;
  // Maç saati yaklaşırken ve maçtan sonraki 4 saatte 20 dakikada bir
  return (state.upcoming ?? []).some((k) => now > k - HOUR && now < k + 4 * HOUR);
}

async function sendSport(title, body) {
  await getMessaging().send({
    topic: SPORT_TOPIC,
    notification: { title, body },
    data: { type: 'spor' },
    android: { priority: 'high', notification: { color: '#6B21A8' } },
    apns: { payload: { aps: { sound: 'default' } } },
  });
  await db.collection('notifications').add({ title, body, articleId: null, auto: true, reason: 'maç günü', sentBy: null, sentAt: FieldValue.serverTimestamp() });
}

export async function runSports({ force = false } = {}) {
  const ref = sportStateRef();
  const state = (await ref.get()).data() ?? {};
  if (!force && !sportsDue(state)) return { skipped: true };
  const { groups, matches } = await updateSports();
  const now = Date.now();
  const notified = { ...(state.notified ?? {}) };
  const { hour } = istParts();
  for (const mt of matches) {
    const k = kickoffMs(mt);
    const done = notified[mt.id] ?? [];
    const vs = `${mt.home} - ${mt.away}`;
    // Maç günü hatırlatması: başlamadan en fazla 5 saat önce, 08:00 sonrasında
    if (!mt.score && !done.includes('pre') && k > now && k - now < 5 * HOUR && hour >= 8) {
      await sendSport(`Maç günü · ${mt.league}`, `${vs} bugün ${mt.time ?? ''}`.trim());
      notified[mt.id] = [...done, 'pre'];
    }
    // Sonuç: skor açıklanmış ve başlama saatinden en az 100 dk geçmişse (son 24 saat)
    if (mt.score && !done.includes('res') && now > k + 100 * 60_000 && now - k < 24 * HOUR) {
      await sendSport(`Maç sonucu · ${mt.league}`, `${mt.home} ${mt.score[0]}-${mt.score[1]} ${mt.away}`);
      notified[mt.id] = [...(notified[mt.id] ?? done), 'res'];
    }
  }
  // Eski kayıtları temizle (yalnızca bu haftanın maçları kalır)
  const keep = new Set(matches.map((m) => m.id));
  for (const id of Object.keys(notified)) if (!keep.has(id)) delete notified[id];
  await ref.set({ lastFetchAt: now, upcoming: matches.map(kickoffMs).filter((k) => k > now - 5 * HOUR), notified });
  return { groups, matches: matches.length };
}

export const fetchSports = onSchedule({ schedule: 'every 20 minutes', timeZone: 'Europe/Istanbul', timeoutSeconds: 120, memory: '256MiB' }, async () => {
  const r = await runSports();
  if (!r.skipped) logger.info('Spor güncellendi', r);
});

// ---------------------------------------------------------------- ana ekran widget'ı

const agoTr = (ms) => {
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (m < 1) return 'az önce';
  if (m < 60) return `${m} dk önce`;
  if (m < 1440) return `${Math.floor(m / 60)} sa önce`;
  return `${Math.floor(m / 1440)} gün önce`;
};

/** /api/manset?ilce=unye — widget için son 5 yerel haber (CDN'de 5 dk önbellekli, tek istek) */
export const widgetFeed = onRequest({ memory: '256MiB', maxInstances: 3 }, async (req, res) => {
  const ilce = typeof req.query.ilce === 'string' && DISTRICTS[req.query.ilce] ? req.query.ilce : null;
  let q = db.collection('articles').where('visible', '==', true);
  q = ilce ? q.where('ilceler', 'array-contains', ilce) : q.where('yerel', '==', true);
  const snap = await q.orderBy('publishedAt', 'desc').limit(5).get();
  const srcIds = [...new Set(snap.docs.map((d) => d.get('sourceId')))];
  const srcs = srcIds.length ? await db.getAll(...srcIds.map((id) => db.collection('sources').doc(id))) : [];
  const names = Object.fromEntries(srcs.map((d) => [d.id, d.get('name') ?? d.id]));
  res.set('Cache-Control', 'public, max-age=120, s-maxage=300');
  res.json({
    items: snap.docs.map((d) => ({ id: d.id, title: d.get('title'), source: names[d.get('sourceId')] ?? '', ago: agoTr(d.get('publishedAt').toMillis()) })),
  });
});

// ---------------------------------------------------------------- okur ihbarı

const TIP_SOURCE = 'okur';
const tipText = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Okur haber ihbarı gönderir. Giriş gerekir; günde en fazla 3 ihbar; fotoğraf en fazla ~600 KB (JPEG, base64). */
export const submitTip = onCall({ ...callOpts, memory: '512MiB' }, async (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'İhbar göndermek için giriş yapmalısın');
  const uid = req.auth.uid;
  const title = tipText(req.data?.title, 120);
  const body = tipText(req.data?.body, 2000);
  const ilce = DISTRICTS[req.data?.ilce] ? req.data.ilce : null;
  const photo = typeof req.data?.photo === 'string' ? req.data.photo : null;
  if (title.length < 8) throw new HttpsError('invalid-argument', 'Başlık en az 8 karakter olmalı');
  if (body.length < 30) throw new HttpsError('invalid-argument', 'Açıklama en az 30 karakter olmalı');
  if (!req.data?.consent) throw new HttpsError('failed-precondition', 'Yayın iznini onaylamalısın');
  if (photo && (photo.length > 820_000 || !/^[A-Za-z0-9+/=]+$/.test(photo.slice(0, 2000)))) throw new HttpsError('invalid-argument', 'Fotoğraf çok büyük ya da geçersiz');
  const dayAgo = Timestamp.fromMillis(Date.now() - 86_400_000);
  const recent = await db.collection('tips').where('uid', '==', uid).where('createdAt', '>', dayAgo).count().get();
  if (recent.data().count >= 3) throw new HttpsError('resource-exhausted', 'Bugün en fazla 3 ihbar gönderebilirsin');
  const ref = await db.collection('tips').add({
    uid,
    email: req.auth.token.email ?? null,
    name: req.auth.token.name ?? null,
    title,
    body,
    ilce,
    photo,
    status: 'pending',
    createdAt: FieldValue.serverTimestamp(),
  });
  try {
    await getMessaging().send({
      topic: ADMIN_TOPIC,
      notification: { title: 'Yeni okur ihbarı', body: title },
      data: { type: 'tip', tipId: ref.id },
      android: { notification: { color: '#6B21A8' } },
    });
  } catch (e) {
    logger.warn('İhbar bildirimi gönderilemedi', e);
  }
  return { ok: true };
});

/** Yönetim: ihbar listesi (fotoğraf yerine fotoğraf adresi döner) */
export const adminTips = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const status = ['pending', 'approved', 'rejected'].includes(req.data?.status) ? req.data.status : 'pending';
  const snap = await db.collection('tips').where('status', '==', status).orderBy('createdAt', 'desc').limit(50).get();
  return snap.docs.map((d) => ({
    id: d.id,
    title: d.get('title'),
    body: d.get('body'),
    ilce: d.get('ilce'),
    email: d.get('email'),
    name: d.get('name'),
    photo_url: d.get('photo') ? `https://orduhaber-99edd.web.app/api/ihbar-foto/${d.id}` : null,
    status: d.get('status'),
    article_id: d.get('articleId') ?? null,
    created_at: d.get('createdAt')?.toDate().toISOString() ?? null,
  }));
});

/** Yönetim: ihbarı onayla (düzenlenmiş başlık/metin/kategoriyle "Okur haberi" olarak yayımla) ya da reddet */
export const adminReviewTip = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const { id, approve } = req.data ?? {};
  const ref = db.collection('tips').doc(String(id));
  const tip = await ref.get();
  if (!tip.exists) throw new HttpsError('not-found', 'İhbar bulunamadı');
  if (tip.get('status') !== 'pending') throw new HttpsError('failed-precondition', 'Bu ihbar zaten incelendi');
  if (!approve) {
    await ref.update({ status: 'rejected', reviewedBy: req.auth.uid, reviewedAt: FieldValue.serverTimestamp() });
    await audit(req, 'tip.reject', ref.id, { title: tip.get('title') });
    return { ok: true };
  }
  const title = tipText(req.data?.title ?? tip.get('title'), 200);
  const body = tipText(req.data?.body ?? tip.get('body'), 2000);
  const category = CATS.includes(req.data?.category) ? req.data.category : classify({ title, summary: body });
  const ilce = DISTRICTS[req.data?.ilce] ? req.data.ilce : tip.get('ilce');
  const src = db.collection('sources').doc(TIP_SOURCE);
  if (!(await src.get()).exists) {
    await src.set({ name: 'Okur Haberi', siteUrl: 'https://orduhaber-99edd.web.app', feedUrl: 'https://orduhaber-99edd.web.app', color: '#6B21A8', sort: 5, active: true, kind: 'internal', ilce: null, articleCount: 0, todayCount: 0, createdAt: FieldValue.serverTimestamp() });
  }
  const article = db.collection('articles').doc(`okur${ref.id}`.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24));
  const now = Timestamp.now();
  await article.set({
    sourceId: TIP_SOURCE,
    guid: `tip:${ref.id}`,
    title,
    summary: body,
    link: `https://orduhaber-99edd.web.app/h/${article.id}`,
    imageUrl: tip.get('photo') ? `https://orduhaber-99edd.web.app/api/ihbar-foto/${ref.id}` : null,
    category,
    labels: ['Okur haberi'],
    kw: keywords(title, body),
    author: null,
    ilceler: ilce ? [ilce] : [],
    yerel: true,
    publishedAt: now,
    hidden: false,
    pinned: false,
    pinnedAt: null,
    visible: true,
    manual: { title: true, category: true },
    createdAt: now,
  });
  await ref.update({ status: 'approved', articleId: article.id, reviewedBy: req.auth.uid, reviewedAt: FieldValue.serverTimestamp() });
  await audit(req, 'tip.approve', article.id, { title });
  return { ok: true, articleId: article.id };
});

/** /api/ihbar-foto/<id> — ihbar fotoğrafı (yalnızca onaylanmış ihbarlar herkese; bekleyenler yöneticiler için uygulamada) */
export const tipPhoto = onRequest({ memory: '256MiB', maxInstances: 3 }, async (req, res) => {
  const id = String(req.path.split('/').filter(Boolean).pop() ?? '').replace(/[^A-Za-z0-9]/g, '');
  const snap = id ? await db.collection('tips').doc(id).get() : null;
  const photo = snap?.exists ? snap.get('photo') : null;
  if (!photo || snap.get('status') === 'rejected') {
    res.status(404).send('Bulunamadı');
    return;
  }
  // Bekleyen ihbarın fotoğrafı tahmin edilemez kimliğiyle yalnızca panelde görünür; önbelleğe alınmaz
  res.set('Cache-Control', snap.get('status') === 'approved' ? 'public, max-age=86400' : 'private, no-store');
  res.set('Content-Type', 'image/jpeg');
  res.send(Buffer.from(photo, 'base64'));
});

// ---------------------------------------------------------------- reklamsız abonelik

const PACKAGE = 'com.orduhaber.app';
const SUB_SKU = 'reklamsiz';
// Play Developer API'ye, Play Console'da yetkisi olan hesapla erişilir (Play Console → Kullanıcılar ve izinler)
const PLAY_SA = 'github-deploy@orduhaber-99edd.iam.gserviceaccount.com';
const playAuth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/androidpublisher'] });

/** Uygulamadan gelen satın alma jetonunu Google Play'e sorar; aktifse bitiş tarihini döner. */
const IOS_SKUS = ['reklamsiz_aylik', 'reklamsiz_yillik'];

/** App Store satın alması: Apple imzalı işlem kaydı (JWS) sunucuda doğrulanır */
async function verifyAppleSubscription(req) {
  const jws = String(req.data?.purchaseToken ?? '');
  if (!IOS_SKUS.includes(req.data?.productId) || jws.length < 100 || jws.length > 20000) throw new HttpsError('invalid-argument', 'Geçersiz satın alma');
  let st;
  try {
    const tx = verifyJws(jws, await appleRoot());
    st = subscriptionState(tx, { bundleId: PACKAGE, productIds: IOS_SKUS });
    st.productId = tx.productId;
  } catch (e) {
    logger.warn('App Store satın alması doğrulanamadı', { msg: e?.message });
    throw new HttpsError('failed-precondition', 'Satın alma doğrulanamadı');
  }
  const id = createHash('sha256').update(`ios:${st.originalId ?? jws}`).digest('hex').slice(0, 40);
  await db.collection('purchases').doc(id).set(
    { store: 'app_store', productId: st.productId, env: st.environment, expiry: st.expiry ? Timestamp.fromMillis(st.expiry) : null, uid: req.auth?.uid ?? null, checkedAt: FieldValue.serverTimestamp() },
    { merge: true },
  );
  return { active: st.active, expiry: st.expiry };
}

export const verifySubscription = onCall({ ...callOpts, serviceAccount: PLAY_SA }, async (req) => {
  if (req.data?.platform === 'ios') return verifyAppleSubscription(req);
  const token = String(req.data?.purchaseToken ?? '');
  if (req.data?.productId !== SUB_SKU || token.length < 20 || token.length > 2000) throw new HttpsError('invalid-argument', 'Geçersiz satın alma');
  const client = await playAuth.getClient();
  let sub;
  try {
    const r = await client.request({ url: `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}` });
    sub = r.data;
  } catch (e) {
    logger.error('Abonelik doğrulanamadı', { status: e?.response?.status, msg: e?.message });
    throw new HttpsError('unavailable', 'Satın alma şu an doğrulanamadı');
  }
  const item = (sub.lineItems ?? []).find((l) => l.productId === SUB_SKU);
  const expiry = item?.expiryTime ? Date.parse(item.expiryTime) : null;
  const active = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD'].includes(sub.subscriptionState) && !!expiry && expiry > Date.now();
  // Kişisel veri saklanmaz: jetonun özeti, durum ve bitiş tarihi (iade/kötüye kullanım incelemesi için)
  await db.collection('purchases').doc(createHash('sha256').update(token).digest('hex').slice(0, 40)).set(
    { productId: SUB_SKU, state: sub.subscriptionState ?? null, expiry: expiry ? Timestamp.fromMillis(expiry) : null, uid: req.auth?.uid ?? null, checkedAt: FieldValue.serverTimestamp() },
    { merge: true },
  );
  return { active, expiry };
});

// ---------------------------------------------------------------- tetikleyiciler

/** Kaynak açılıp kapandığında haberlerinin görünürlüğünü günceller; kaynak silinince haberlerini siler. */
export const onSourceWritten = onDocumentWritten({ document: 'sources/{sourceId}', database: DATABASE }, async (event) => {
  const before = event.data?.before;
  const after = event.data?.after;
  const articles = db.collection('articles').where('sourceId', '==', event.params.sourceId);
  if (!after?.exists) {
    const snap = await articles.get();
    await commitInChunks(snap.docs.map((d) => (b) => b.delete(d.ref)));
    return;
  }
  if (before?.exists && before.get('active') === after.get('active')) return;
  const active = !!after.get('active');
  const snap = await articles.get();
  await commitInChunks(snap.docs.map((d) => (b) => b.update(d.ref, { visible: active && !d.get('hidden') })));
});

// ---------------------------------------------------------------- ölçüm sayaçları (kaynak sitelere giden okur, yerel reklam)

const SRC_ID = /^[a-z0-9_-]{2,40}$/i;
const AD_ID = /^[A-Za-z0-9]{6,40}$/;

/**
 * Uygulama biriktirdiği sayaçları gönderir: { events: [{ s: kaynak, k: 'view'|'click' } | { a: reklam, k: 'imp'|'click' }] }.
 * Kişisel veri yok; yalnızca gün bazında toplam sayı tutulur.
 */
export const countEvents = onCall({ ...callOpts, memory: '256MiB' }, async (req) => {
  const events = Array.isArray(req.data?.events) ? req.data.events.slice(0, 50) : [];
  const { day } = istParts();
  const src = new Map();
  const ads = new Map();
  for (const e of events) {
    if (e && typeof e.s === 'string' && SRC_ID.test(e.s) && (e.k === 'view' || e.k === 'click')) {
      const c = src.get(e.s) ?? { views: 0, clicks: 0 };
      c[e.k === 'view' ? 'views' : 'clicks']++;
      src.set(e.s, c);
    } else if (e && typeof e.a === 'string' && AD_ID.test(e.a) && (e.k === 'imp' || e.k === 'click')) {
      const c = ads.get(e.a) ?? { imps: 0, clicks: 0 };
      c[e.k === 'imp' ? 'imps' : 'clicks']++;
      ads.set(e.a, c);
    }
  }
  if (!src.size && !ads.size) return { ok: true };
  const b = db.batch();
  for (const [s, c] of src) {
    b.set(db.collection('sourceStats').doc(`${s}_${day}`), { sourceId: s, day, views: FieldValue.increment(c.views), clicks: FieldValue.increment(c.clicks) }, { merge: true });
  }
  for (const [a, c] of ads) {
    b.set(db.collection('houseAdStats').doc(`${a}_${day}`), { adId: a, day, imps: FieldValue.increment(c.imps), clicks: FieldValue.increment(c.clicks) }, { merge: true });
  }
  await b.commit();
  return { ok: true };
});

// ---------------------------------------------------------------- sabah ve akşam bülteni

const BULLETIN_TOPIC = 'bulten';
const ORDU = { lat: 40.9839, lon: 37.8764 };
const WMO_TR = (c) =>
  c === 0 ? 'açık' : c <= 2 ? 'parçalı bulutlu' : c === 3 ? 'kapalı' : c <= 48 ? 'sisli' : c <= 57 ? 'çiseleyen' : c <= 67 ? 'yağmurlu' : c <= 77 ? 'karlı' : c <= 82 ? 'sağanak' : c <= 86 ? 'kar sağanağı' : 'gök gürültülü';

async function ourWeather() {
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${ORDU.lat}&longitude=${ORDU.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Europe%2FIstanbul&forecast_days=1`,
      { signal: AbortSignal.timeout(8000) },
    );
    const d = (await res.json()).daily;
    return { code: d.weather_code[0], max: Math.round(d.temperature_2m_max[0]), min: Math.round(d.temperature_2m_min[0]), rain: d.precipitation_probability_max[0] ?? 0 };
  } catch {
    return null;
  }
}

export async function sendBulletin({ dryRun = false } = {}) {
  const { day, hour } = istParts();
  const morning = hour < 14;
  const since = Timestamp.fromMillis(Date.now() - (morning ? 14 : 11) * HOUR);
  const snap = await db
    .collection('articles')
    .where('visible', '==', true)
    .where('yerel', '==', true)
    .orderBy('publishedAt', 'desc')
    .limit(120)
    .get();
  const rows = snap.docs
    .filter((d) => d.get('publishedAt').toMillis() >= since.toMillis())
    .map((d) => ({ id: d.id, sourceId: d.get('sourceId'), pinned: !!d.get('pinned'), notified: !!d.get('notifiedAt'), local: (d.get('ilceler') ?? []).length > 0, publishedAt: d.get('publishedAt').toMillis(), title: d.get('title'), imageUrl: d.get('imageUrl') ?? null }));
  const items = pickBulletin(rows, 5);
  if (items.length < 3) return { skipped: 'az haber', count: items.length };
  const weather = morning ? await ourWeather() : null;
  const today = (await db.collection('services').doc('today').get()).data() ?? {};
  const findik = today.findik?.prices?.[0] ?? null;
  const id = `${day}-${morning ? 'sabah' : 'aksam'}`;
  const doc = {
    kind: morning ? 'sabah' : 'aksam',
    day,
    items: items.map(({ id: aid, sourceId, title, imageUrl }) => ({ id: aid, sourceId, title, imageUrl })),
    weather,
    findik,
    createdAt: FieldValue.serverTimestamp(),
  };
  const facts = [
    weather ? `${weather.min}°/${weather.max}° ${WMO_TR(weather.code)}${weather.rain >= 40 ? `, yağış %${weather.rain}` : ''}` : null,
    findik ? `fındık ${findik.tl} TL` : null,
  ].filter(Boolean);
  const title = `${morning ? 'Sabah' : 'Akşam'} bülteni · Ordu'da bugün${facts.length ? `: ${facts.join(', ')}` : ''}`.slice(0, 110);
  const body = `${items[0].title} ve ${items.length - 1} haber daha`.slice(0, 230);
  if (dryRun) return { id, title, body, items: doc.items.map((i) => i.title) };
  await db.collection('bulletins').doc(id).set(doc);
  await getMessaging().send({
    topic: BULLETIN_TOPIC,
    notification: { title, body, ...(items[0].imageUrl ? { imageUrl: items[0].imageUrl } : {}) },
    data: { type: 'bulten', bulletinId: id },
    android: { notification: { color: '#6B21A8', ...(items[0].imageUrl ? { imageUrl: items[0].imageUrl } : {}) } },
    apns: { payload: { aps: { sound: 'default' } } },
  });
  await db.collection('notifications').add({ title, body, articleId: null, auto: true, reason: 'bülten', sentBy: null, sentAt: FieldValue.serverTimestamp() });
  return { id, count: items.length };
}

export const bulletin = onSchedule({ schedule: '0 8,19 * * *', timeZone: 'Europe/Istanbul', timeoutSeconds: 120, memory: '256MiB' }, async () => {
  const r = await sendBulletin();
  logger.info('Bülten', r);
  await publishHouseAds().catch((e) => logger.warn('Reklam listesi güncellenemedi', { e: String(e) }));
});

/** Yönetici: bülteni önizler (göndermeden) ya da hemen gönderir */
export const adminBulletin = onCall(callOpts, async (req) => {
  const send = !!req.data?.send;
  await requireAdmin(req, send ? 'admin' : 'editor');
  const r = await sendBulletin({ dryRun: !send });
  if (send) await audit(req, 'bulletin.send', r.id ?? null, r);
  return r;
});

// ---------------------------------------------------------------- yerel reklam (esnaf reklamları)

const AD_IMG_MAX = 700_000; // base64 uzunluğu (~520 KB JPEG)

/** Yayındaki reklamları "services/reklam" belgesine yazar; uygulama oradan okur */
export async function publishHouseAds() {
  const snap = await db.collection('houseAds').get();
  const ads = activeAds(snap.docs.map((d) => ({ id: d.id, ...d.data() })), istParts().day);
  await db.collection('services').doc('reklam').set({ ads, updatedAt: FieldValue.serverTimestamp() });
  return ads.length;
}

const adText = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export const adminHouseAds = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const since = istParts(new Date(Date.now() - 29 * 86_400_000)).day;
  const [ads, stats] = await Promise.all([db.collection('houseAds').orderBy('createdAt', 'desc').get(), db.collection('houseAdStats').where('day', '>=', since).get()]);
  const tot = {};
  for (const d of stats.docs) {
    const t = (tot[d.get('adId')] ??= { imps: 0, clicks: 0 });
    t.imps += d.get('imps') ?? 0;
    t.clicks += d.get('clicks') ?? 0;
  }
  const today = istParts().day;
  return {
    ads: ads.docs.map((d) => {
      const a = d.data();
      const live = activeAds([{ id: d.id, ...a }], today).length > 0;
      return {
        id: d.id,
        advertiser: a.advertiser ?? '',
        title: a.title ?? '',
        text: a.text ?? '',
        url: a.url ?? '',
        imageUrl: a.imageUrl ?? null,
        ilceler: a.ilceler ?? [],
        placement: a.placement ?? 'ikisi',
        weight: a.weight ?? 1,
        start: a.start ?? null,
        end: a.end ?? null,
        active: !!a.active,
        live,
        last30: tot[d.id] ?? { imps: 0, clicks: 0 },
      };
    }),
  };
});

export const adminSaveHouseAd = onCall({ ...callOpts, memory: '512MiB' }, async (req) => {
  await requireAdmin(req, 'admin');
  const d = req.data ?? {};
  const url = safeAdUrl(d.url);
  if (!url) throw new HttpsError('invalid-argument', 'Bağlantı https:// ile başlamalı ya da tel: numarası olmalı');
  const advertiser = adText(d.advertiser, 60);
  if (advertiser.length < 2) throw new HttpsError('invalid-argument', 'Reklam veren adını yaz');
  const ilceler = (Array.isArray(d.ilceler) ? d.ilceler : []).filter((i) => DISTRICTS[i]).slice(0, 19);
  const placement = ['akis', 'haber', 'ikisi'].includes(d.placement) ? d.placement : 'ikisi';
  if ((d.start && !isDay(d.start)) || (d.end && !isDay(d.end))) throw new HttpsError('invalid-argument', 'Tarihler YYYY-AA-GG biçiminde olmalı');
  if (d.start && d.end && d.end < d.start) throw new HttpsError('invalid-argument', 'Bitiş tarihi başlangıçtan önce olamaz');
  const image = typeof d.image === 'string' && d.image ? d.image : null;
  if (image && (image.length > AD_IMG_MAX || !/^[A-Za-z0-9+/=]+$/.test(image.slice(0, 2000)))) throw new HttpsError('invalid-argument', 'Görsel çok büyük ya da geçersiz');
  const ref = d.id && AD_ID.test(String(d.id)) ? db.collection('houseAds').doc(String(d.id)) : db.collection('houseAds').doc();
  const old = await ref.get();
  const fields = {
    advertiser,
    title: adText(d.title, 60),
    text: adText(d.text, 140),
    url,
    ilceler,
    placement,
    weight: Math.min(10, Math.max(1, Number(d.weight) || 1)),
    start: d.start || null,
    end: d.end || null,
    active: !!d.active,
    updatedAt: FieldValue.serverTimestamp(),
    ...(old.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
  };
  if (image) {
    const v = Date.now();
    await db.collection('houseAdImages').doc(ref.id).set({ data: image, v });
    fields.imageUrl = `https://orduhaber-99edd.web.app/api/reklam-gorsel/${ref.id}?v=${v}`;
  }
  if (!fields.imageUrl && !old.get('imageUrl') && !fields.text) throw new HttpsError('invalid-argument', 'Görsel ya da kısa metin ekle');
  await ref.set(fields, { merge: true });
  const live = await publishHouseAds();
  await audit(req, old.exists ? 'ad.edit' : 'ad.create', ref.id, { advertiser, url, active: fields.active, start: fields.start, end: fields.end });
  return { id: ref.id, live };
});

export const adminDeleteHouseAd = onCall(callOpts, async (req) => {
  await requireAdmin(req, 'admin');
  const id = String(req.data?.id ?? '');
  if (!AD_ID.test(id)) throw new HttpsError('invalid-argument', 'Geçersiz reklam');
  const snap = await db.collection('houseAds').doc(id).get();
  await db.collection('houseAds').doc(id).delete();
  await db.collection('houseAdImages').doc(id).delete();
  await publishHouseAds();
  await audit(req, 'ad.delete', id, { advertiser: snap.get('advertiser') ?? null });
  return { ok: true };
});

/** /api/reklam-gorsel/<id> */
export const houseAdImage = onRequest({ memory: '256MiB', maxInstances: 3 }, async (req, res) => {
  const id = String(req.path.split('/').filter(Boolean).pop() ?? '');
  const snap = AD_ID.test(id) ? await db.collection('houseAdImages').doc(id).get() : null;
  if (!snap?.exists) {
    res.status(404).send('Bulunamadı');
    return;
  }
  res.set('Cache-Control', 'public, max-age=604800, immutable');
  res.set('Content-Type', 'image/jpeg');
  res.send(Buffer.from(snap.get('data'), 'base64'));
});

// ---------------------------------------------------------------- haber sitelerine rapor

/** 30 günlük kaynak sayaçları: { [sourceId]: { views, clicks, days: { 'YYYY-AA-GG': { views, clicks } } } } */
async function sourceStatsSince(days, sourceId = null) {
  const since = istParts(new Date(Date.now() - (days - 1) * 86_400_000)).day;
  let q = db.collection('sourceStats').where('day', '>=', since);
  const snap = await q.get();
  const out = {};
  for (const d of snap.docs) {
    const s = d.get('sourceId');
    if (sourceId && s !== sourceId) continue;
    const t = (out[s] ??= { views: 0, clicks: 0, days: {} });
    const v = d.get('views') ?? 0;
    const c = d.get('clicks') ?? 0;
    t.views += v;
    t.clicks += c;
    t.days[d.get('day')] = { views: v, clicks: c };
  }
  return { since, stats: out };
}

export const adminSourceStats = onCall(callOpts, async (req) => {
  await requireAdmin(req);
  const days = Math.min(90, Math.max(7, Number(req.data?.days) || 30));
  return sourceStatsSince(days);
});

/** Bir kaynak için paylaşılabilir rapor bağlantısı üretir; öncekiler geçersiz olur */
export const adminSourceReportLink = onCall(callOpts, async (req) => {
  await requireAdmin(req, 'admin');
  const sourceId = String(req.data?.sourceId ?? '');
  if (!SRC_ID.test(sourceId) || !(await db.collection('sources').doc(sourceId).get()).exists) throw new HttpsError('not-found', 'Kaynak bulunamadı');
  const old = await db.collection('sourceReports').where('sourceId', '==', sourceId).get();
  const b = db.batch();
  old.docs.forEach((d) => b.delete(d.ref));
  const token = createHash('sha256').update(`${sourceId}|${Date.now()}|${Math.random()}|${req.auth.uid}`).digest('hex').slice(0, 32);
  b.set(db.collection('sourceReports').doc(token), { sourceId, createdAt: FieldValue.serverTimestamp(), createdBy: req.auth.uid });
  await b.commit();
  await audit(req, 'source.reportLink', sourceId, {});
  return { url: `https://orduhaber-99edd.web.app/rapor/${token}` };
});

/** /rapor/<token> — kaynak sitenin sahibine son 30 günde Ordu Haber'in gönderdiği okur sayısı */
export const sourceReport = onRequest({ memory: '256MiB', maxInstances: 3 }, async (req, res) => {
  const token = String(req.path.split('/').filter(Boolean).pop() ?? '').replace(/[^a-f0-9]/g, '');
  const rep = token.length === 32 ? await db.collection('sourceReports').doc(token).get() : null;
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Robots-Tag', 'noindex');
  if (!rep?.exists) {
    res.status(404).send('<!doctype html><meta charset="utf-8"><p>Bu rapor bağlantısı geçersiz ya da yenilenmiş.</p>');
    return;
  }
  const sourceId = rep.get('sourceId');
  const src = (await db.collection('sources').doc(sourceId).get()).data() ?? {};
  const { stats } = await sourceStatsSince(30, sourceId);
  const t = stats[sourceId] ?? { views: 0, clicks: 0, days: {} };
  const days = [];
  for (let i = 29; i >= 0; i--) {
    const day = istParts(new Date(Date.now() - i * 86_400_000)).day;
    days.push({ day, ...(t.days[day] ?? { views: 0, clicks: 0 }) });
  }
  const max = Math.max(1, ...days.map((d) => d.clicks));
  const count = (await db.collection('articles').where('sourceId', '==', sourceId).count().get()).data().count;
  const fmt = (n) => n.toLocaleString('tr-TR');
  const bars = days
    .map((d) => `<div class="bar" title="${d.day}: ${d.clicks} okur sitenize gitti, ${d.views} haber açıldı"><span style="height:${Math.round((d.clicks / max) * 100)}%"></span></div>`)
    .join('');
  res.send(`<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(src.name ?? sourceId)} · Ordu Haber okur raporu</title>
<style>:root{--bg:#f7f5fb;--fg:#1d1729;--mut:#6b6478;--card:#fff;--acc:#6B21A8;--line:#e7e2ef}@media(prefers-color-scheme:dark){:root{--bg:#0f1115;--fg:#eceaf2;--mut:#a29cb0;--card:#191b22;--line:#2a2c35;--acc:#b98cf0}}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}main{max-width:720px;margin:0 auto;padding:28px 16px 48px}
h1{font-size:26px;margin:0 0 4px}p{color:var(--mut);margin:0 0 20px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:20px 0}
.c{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px}.c b{display:block;font-size:26px}.c small{color:var(--mut)}
.chart{display:flex;align-items:flex-end;gap:3px;height:140px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px}
.bar{flex:1;height:100%;display:flex;align-items:flex-end}.bar span{display:block;width:100%;background:var(--acc);border-radius:3px 3px 0 0;min-height:2px}
.ax{display:flex;justify-content:space-between;color:var(--mut);font-size:13px;margin-top:6px}footer{margin-top:28px;color:var(--mut);font-size:14px}
@media(max-width:480px){.grid{grid-template-columns:1fr}}</style></head><body><main>
<h1>${esc(src.name ?? sourceId)}</h1><p>Ordu Haber uygulamasının son 30 günde sitenize gönderdiği okurlar.</p>
<div class="grid"><div class="c"><b>${fmt(t.clicks)}</b><small>okur haberi sitenizde açtı</small></div><div class="c"><b>${fmt(t.views)}</b><small>haberiniz uygulamada okundu</small></div><div class="c"><b>${fmt(count)}</b><small>haberiniz uygulamada listeleniyor</small></div></div>
<div class="chart" role="img" aria-label="Son 30 günde günlük sitenize giden okur sayısı">${bars}</div>
<div class="ax"><span>${esc(days[0].day)}</span><span>Günlük sitenize giden okur</span><span>${esc(days[29].day)}</span></div>
<footer>Sayılar kişisel veri içermez; uygulamada haber açılışları ve "Kaynakta aç" dokunuşları gün bazında toplanır. Her haber kartında siteniz adıyla ve bağlantısıyla gösterilir. Sorularınız için: <a href="mailto:destek@kodlune.com">destek@kodlune.com</a>.</footer>
</main></body></html>`);
});
