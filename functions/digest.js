// Bülten ve yerel reklam için saf yardımcılar (testleri: test/digest.test.js)

/**
 * Bülten haberleri: önce manşet, sonra son dakika bildirimi gitmiş olanlar, sonra kaynaklar arasında sırayla
 * en yeniler (aynı kaynaktan art arda gelmesin); ilçe adı geçmeyenler sona. Her haberde { id, sourceId, pinned?, notified?, local?, publishedAt(ms) }.
 */
export function pickBulletin(articles, n = 5) {
  const sorted = [...articles].sort((a, b) => b.publishedAt - a.publishedAt);
  const out = [];
  const take = (a) => out.length < n && !out.includes(a) && out.push(a);
  sorted.filter((a) => a.pinned).forEach(take);
  sorted.filter((a) => a.notified).forEach(take);
  // İlçe adı geçen (gerçekten yerel) haberler, ulusal gündem haberlerinden önce
  const ranked = [...sorted.filter((a) => a.local !== false), ...sorted.filter((a) => a.local === false)];
  const bySource = new Map();
  for (const a of ranked) {
    if (out.includes(a)) continue;
    if (!bySource.has(a.sourceId)) bySource.set(a.sourceId, []);
    bySource.get(a.sourceId).push(a);
  }
  const queues = [...bySource.values()];
  for (let i = 0; out.length < n && queues.some((q) => q.length); i++) {
    const q = queues[i % queues.length];
    if (q.length) take(q.shift());
  }
  return out;
}

/** Yayında olan yerel reklamlar: açık, tarih aralığında, görseli ya da metni olan */
export function activeAds(ads, day) {
  return ads
    .filter((a) => a.active && (!a.start || a.start <= day) && (!a.end || day <= a.end) && (a.imageUrl || a.text) && a.url)
    .map((a) => ({
      id: a.id,
      advertiser: a.advertiser ?? '',
      title: a.title ?? '',
      text: a.text ?? '',
      url: a.url,
      imageUrl: a.imageUrl ?? null,
      ilceler: a.ilceler ?? [],
      placement: a.placement ?? 'ikisi',
      weight: Math.min(10, Math.max(1, Number(a.weight) || 1)),
    }));
}

/** Reklam bağlantısı: yalnızca https, tel: ya da WhatsApp */
export function safeAdUrl(u) {
  const s = String(u ?? '').trim();
  if (/^tel:\+?[0-9 ]{7,16}$/.test(s)) return s.replace(/ /g, '');
  try {
    const url = new URL(s);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}
