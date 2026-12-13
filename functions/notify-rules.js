// Otomatik "son dakika" bildirimi kuralları (saf fonksiyonlar; testleri test/notify-rules.test.js)
import { fold } from './category.js';

/** İstanbul saatine göre gün (YYYY-AA-GG) ve saat */
export const istParts = (d = new Date()) => {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(d);
  const g = (t) => f.find((x) => x.type === t)?.value;
  return { day: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) % 24 };
};

/** Saat h sessiz aralıkta mı? Aralık gece yarısını aşabilir (23 → 7). Başlangıç = bitiş ise sessiz saat yok. */
export const inQuiet = (h, s) =>
  s.quietStart === s.quietEnd ? false : s.quietStart > s.quietEnd ? h >= s.quietStart || h < s.quietEnd : h >= s.quietStart && h < s.quietEnd;

/** Bir haber kurallara uyuyor mu? Uyuyorsa nedeni ("anahtar kelime" ya da kategori), uymuyorsa null. */
export function matchRule(a, s) {
  if (s.sources?.length && !s.sources.includes(a.sourceId)) return null;
  const t = ` ${fold(a.title)} `;
  // Türkçe harf ve büyük/küçük harf farkı gözetmez; kelime ortasında eşleşmez ("acil" → "acile" evet, "kacil" hayır)
  const kw = (s.keywords ?? []).find((k) => k && t.includes(` ${fold(k)}`));
  if (kw) return `"${kw}"`;
  if (s.categories?.includes(a.category)) return a.category;
  return null;
}
