// Sunucu tarafı arama: her habere "kw" alanında arama anahtarları yazılır.
// Türkçe ekler için kelime kökü yerine önek kullanılır: "belediyesi" → bel, bele, … "beled" (en fazla 5 harf).
// Uygulama, aranan en uzun kelimenin önekiyle array-contains sorgusu yapar, kalan kelimeleri kendisi süzer.
// Testleri: test/search.test.js
import { fold } from './category.js';

export const MIN = 3;
export const MAX = 5;
const STOP = new Set(['ve', 'ile', 'bir', 'bu', 'da', 'de', 'icin', 'olan', 'gibi', 'daha', 'cok', 'en', 'mi', 'ne']);

export const words = (text) =>
  fold(text)
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= MIN && !STOP.has(w));

/** Başlık + özetten arama anahtarları (en fazla 300) */
export function keywords(title, summary) {
  const out = new Set();
  for (const w of [...words(title), ...words(summary ?? '')]) {
    for (let n = MIN; n <= Math.min(MAX, w.length); n++) out.add(w.slice(0, n));
    if (out.size >= 300) break;
  }
  return [...out].slice(0, 300);
}

/** Aranan metinden sorgu anahtarı: en uzun kelimenin en fazla 5 harfi */
export function queryKey(term) {
  const ws = words(term);
  if (!ws.length) return null;
  const longest = ws.reduce((a, b) => (b.length > a.length ? b : a));
  return longest.slice(0, MAX);
}
