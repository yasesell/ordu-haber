// "Ordu'da bugün" kartları için yerel haberlerden derlenen bilgiler: fındık fiyatı ve kesinti duyuruları.
// Testleri: test/services.test.js
import { fold } from './category.js';

export const isHazelnutPrice = (title) => /\bfindik fiyat/.test(fold(title));

/** Özetten fiyatları çıkarır: "Levant kalite 245 TL, Giresun kalite 260 TL" → [{label, tl}] */
export function extractPrices(text) {
  const out = [];
  const re = /(\d{2,4}(?:[.,]\d{1,2})?)\s*(?:TL|₺|lira)/gi;
  let last = 0;
  let m;
  while ((m = re.exec(text)) && out.length < 4) {
    const tl = Number(m[1].replace(',', '.'));
    // Etiket: sayıdan önceki, önceki fiyattan ya da noktalamadan sonra gelen son 3 kelime
    const before = text.slice(last, m.index).split(/[,;.:’'()]/).pop() ?? '';
    last = re.lastIndex;
    const label = before.trim().split(/\s+/).filter(Boolean).slice(-3).join(' ');
    if (tl >= 50 && tl <= 5000) out.push({ label, tl });
  }
  return out;
}

/** Su ya da elektrik kesintisi duyurusu mu? Türü döner (su / elektrik) ya da null */
export function outageKind(title) {
  const t = fold(title);
  if (!/kesinti|kesilecek|kesik olacak|verilemeyecek|gelmeyecek/.test(t)) return null;
  if (/\b(su|sular|icme suyu|oski)\b/.test(t)) return 'su';
  if (/\b(elektrik|elektrikler|yedas|enerji)\b/.test(t)) return 'elektrik';
  if (/\bdogalgaz|dogal gaz\b/.test(t)) return 'dogalgaz';
  return null;
}

const WEEK = 7 * 86_400_000;
const ms = (v) => (typeof v === 'number' ? v : v?.toMillis?.() ?? Date.parse(v));

/**
 * Yeni haberlerle "bugün" belgesini günceller (saf fonksiyon).
 * @param cur mevcut belge ({ findik, kesintiler }) ya da {}
 * @param articles { id, title, summary, sourceId, ilceler, publishedAt }[]
 * @returns yeni belge ya da değişiklik yoksa null
 */
export function mergeServices(cur, articles, now = Date.now()) {
  let changed = false;
  let findik = cur.findik ?? null;
  let kesintiler = (cur.kesintiler ?? []).filter((k) => now - ms(k.at) < WEEK);
  if (kesintiler.length !== (cur.kesintiler ?? []).length) changed = true;
  for (const a of articles) {
    const at = ms(a.publishedAt);
    if (isHazelnutPrice(a.title) && (!findik || at > ms(findik.at))) {
      findik = { id: a.id, title: a.title, sourceId: a.sourceId, prices: extractPrices(`${a.title}. ${a.summary ?? ''}`), at };
      changed = true;
    }
    const kind = outageKind(a.title);
    if (kind && now - at < WEEK && !kesintiler.some((k) => k.id === a.id)) {
      kesintiler.push({ id: a.id, title: a.title, kind, sourceId: a.sourceId, ilceler: a.ilceler ?? [], at });
      changed = true;
    }
  }
  if (!changed) return null;
  kesintiler = kesintiler.sort((x, y) => ms(y.at) - ms(x.at)).slice(0, 15);
  return { findik, kesintiler };
}
