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
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { logger } from 'firebase-functions';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getMessaging } from 'firebase-admin/messaging';
import { XMLParser } from 'fast-xml-parser';

const REGION = 'europe-west3';
const DATABASE = 'haber';

setGlobalOptions({ region: REGION, maxInstances: 5 });
initializeApp();
const db = getFirestore(DATABASE);

const KEEP_DAYS = 45;
const THROTTLE_MS = 5 * 60_000;
const NOTIFY_TOPIC = 'manset';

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

const CATEGORY_MAP = [
  [/asay[iı]ş|polis|jandarma|kaza|cinayet|yang[iı]n|adliye|g[uü]venlik/i, 'Asayiş'],
  [/spor|futbol|basketbol|voleybol|52 ?orduspor|lig/i, 'Spor'],
  [/ekonomi|esnaf|t[iı]caret|f[iı]nd[iı]k|tar[iı]m|borsa|i[sş] d[uü]nyas/i, 'Ekonomi'],
  [/siyaset|politika|se[cç]im|belediye meclis/i, 'Siyaset'],
  [/e[gğ]itim|okul|[uü]niversite/i, 'Eğitim'],
  [/sa[gğ]l[iı]k|hastane/i, 'Sağlık'],
  [/k[uü]lt[uü]r|sanat|etkinlik|magazin|cemiyet|ya[sş]am|seyahat|turizm/i, 'Kültür-Sanat'],
  [/vefat|taziye|[oö]l[uü]m ilan/i, 'Vefat'],
];
const normCategory = (raw) => {
  for (const [re, label] of CATEGORY_MAP) if (re.test(raw ?? '')) return label;
  return 'Gündem';
};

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
function parseFeed(xml, sourceId, base) {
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
    const cats = Array.isArray(it.category) ? it.category.map(txt).join(' ') : txt(it.category);
    const guid = (txt(it.guid) || txt(it.id) || linkAbs).slice(0, 500);
    rows.set(guid, {
      id: createHash('sha1').update(`${sourceId}|${guid}`).digest('hex').slice(0, 24),
      sourceId,
      guid,
      title: title.slice(0, 300),
      summary: summary || null,
      link: linkAbs,
      imageUrl: pickImage(it, html, base),
      category: normCategory(`${cats} ${linkAbs}`),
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

/** Tek kaynağı okur ve yazar. Var olan haberde gizli/manşet durumuna dokunmaz. */
async function fetchSource(sourceDoc) {
  const s = sourceDoc.data();
  const now = Timestamp.now();
  try {
    const minTime = Date.now() - KEEP_DAYS * 86_400_000;
    const rows = parseFeed(await fetchText(s.feedUrl), sourceDoc.id, s.siteUrl).filter((r) => r.publishedAt.toMillis() >= minTime);
    if (rows.length) {
      const refs = rows.map((r) => db.collection('articles').doc(r.id));
      const snaps = await db.getAll(...refs);
      const ops = rows.map((r, i) => {
        const { id, ...fields } = r;
        return snaps[i].exists
          ? (b) => b.update(refs[i], { ...fields, visible: !!s.active && !snaps[i].get('hidden') })
          : (b) => b.set(refs[i], { ...fields, hidden: false, pinned: false, pinnedAt: null, visible: !!s.active, createdAt: now });
      });
      await commitInChunks(ops);
    }
    await updateSourceCounts(sourceDoc.ref, { lastFetchedAt: now, ...(rows.length ? { lastOkAt: now, lastError: null } : { lastError: 'Akışta haber yok' }) });
    return { id: sourceDoc.id, ok: rows.length > 0, count: rows.length, withImage: rows.filter((r) => r.imageUrl).length };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    await sourceDoc.ref.update({ lastFetchedAt: now, lastError: msg });
    return { id: sourceDoc.id, ok: false, error: msg };
  }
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
  const todo = docs.filter((d) => force || !d.get('lastFetchedAt') || d.get('lastFetchedAt').toMillis() < Date.now() - THROTTLE_MS);
  const results = await Promise.all(todo.map(fetchSource));
  return { refreshed: results.length, skipped: docs.length - todo.length, results };
}

async function cleanup() {
  const cutoff = Timestamp.fromMillis(Date.now() - KEEP_DAYS * 86_400_000);
  const old = await db.collection('articles').where('publishedAt', '<', cutoff).limit(400).get();
  const ops = old.docs.filter((d) => !d.get('pinned')).map((d) => (b) => b.delete(d.ref));
  await commitInChunks(ops);
  return ops.length;
}

async function isAdmin(uid) {
  if (!uid) return false;
  return (await db.collection('admins').doc(uid).get()).exists;
}

async function requireAdmin(req) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Giriş yapmalısın');
  if (!(await isAdmin(req.auth.uid))) throw new HttpsError('permission-denied', 'Bu işlem için yönetici yetkisi gerekir');
  return req.auth.uid;
}

const callOpts = { cors: true, invoker: 'public' };

// ---------------------------------------------------------------- zamanlanmış işler

export const fetchFeeds = onSchedule({ schedule: 'every 15 minutes', timeZone: 'Europe/Istanbul', timeoutSeconds: 300, memory: '512MiB' }, async () => {
  const r = await runFetch({ force: true });
  const removed = await cleanup();
  logger.info('RSS güncellendi', { refreshed: r.refreshed, ok: r.results.filter((x) => x.ok).length, removed });
});

// ---------------------------------------------------------------- herkese açık

/** Aşağı çekip yenile: herkes çağırabilir, kaynak başına 5 dk sınırlı. force/all/source yalnızca yönetici. */
export const refresh = onCall({ ...callOpts, timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  const { force, all, source } = req.data ?? {};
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
      await db.collection('admins').doc(uid).set({ email, addedBy: p.get('addedBy') ?? null, createdAt: FieldValue.serverTimestamp() });
      await pending.delete();
    }
  }
  return { isAdmin: await isAdmin(uid) };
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
  return { ok: true };
});

async function sendHeadline({ title, body, articleId, imageUrl }) {
  const message = {
    topic: NOTIFY_TOPIC,
    notification: { title, body, ...(imageUrl ? { imageUrl } : {}) },
    data: articleId ? { articleId } : {},
    android: { priority: 'high', notification: { color: '#D7263D', ...(imageUrl ? { imageUrl } : {}) } },
    apns: { payload: { aps: { sound: 'default' } }, ...(imageUrl ? { fcmOptions: { imageUrl } } : {}) },
  };
  return getMessaging().send(message);
}

/** Manşete sabitler (aynı anda tek manşet). notify: true ise abonelere bildirim gönderir. */
export const adminSetPinned = onCall(callOpts, async (req) => {
  const uid = await requireAdmin(req);
  const { id, pinned, notify } = req.data ?? {};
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
      await db.collection('notifications').add({ title: 'Ordu Haber · Manşet', body: snap.get('title'), articleId: snap.id, sentBy: uid, sentAt: FieldValue.serverTimestamp() });
    }
  } else {
    await ref.update({ pinned: false, pinnedAt: null });
  }
  return { ok: true };
});

/** Serbest bildirim: başlık + metin, isteğe bağlı bir habere bağlanır. */
export const adminNotify = onCall(callOpts, async (req) => {
  const uid = await requireAdmin(req);
  const title = String(req.data?.title ?? '').trim().slice(0, 80);
  const body = String(req.data?.body ?? '').trim().slice(0, 240);
  const articleId = req.data?.articleId ? String(req.data.articleId) : undefined;
  if (title.length < 2 || body.length < 2) throw new HttpsError('invalid-argument', 'Başlık ve metin yaz');
  let imageUrl;
  if (articleId) imageUrl = (await db.collection('articles').doc(articleId).get()).get('imageUrl') ?? undefined;
  await sendHeadline({ title, body, articleId, imageUrl });
  await db.collection('notifications').add({ title, body, articleId: articleId ?? null, sentBy: uid, sentAt: FieldValue.serverTimestamp() });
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
      pending: false,
      created_at: d.get('createdAt')?.toDate().toISOString() ?? null,
    })),
    ...pending.docs.map((d) => ({ user_id: null, email: d.id, name: null, pending: true, created_at: d.get('createdAt')?.toDate().toISOString() ?? null })),
  ];
});

export const adminAddAdmin = onCall(callOpts, async (req) => {
  const uid = await requireAdmin(req);
  const email = String(req.data?.email ?? '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpsError('invalid-argument', 'Geçerli bir e-posta yaz');
  try {
    const u = await getAuth().getUserByEmail(email);
    await db.collection('admins').doc(u.uid).set({ email, addedBy: uid, createdAt: FieldValue.serverTimestamp() });
    return 'added';
  } catch (e) {
    if (e?.code !== 'auth/user-not-found') throw e;
    await db.collection('pendingAdmins').doc(email).set({ addedBy: uid, createdAt: FieldValue.serverTimestamp() });
    return 'pending';
  }
});

export const adminRemoveAdmin = onCall(callOpts, async (req) => {
  const uid = await requireAdmin(req);
  const { userId, email } = req.data ?? {};
  if (userId) {
    if (userId === uid) throw new HttpsError('failed-precondition', 'Kendi yetkini kaldıramazsın');
    await db.collection('admins').doc(String(userId)).delete();
  }
  if (email) await db.collection('pendingAdmins').doc(String(email).toLowerCase()).delete();
  return { ok: true };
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
