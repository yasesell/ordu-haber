import type { Article } from './news';

/**
 * Aynı olayı anlatan haberleri gruplar (farklı sitelerin aynı basın bülteni, aynı kaza haberi…).
 * Başlıklar Türkçe harflerden arındırılıp kelime köklerine (ilk 5 harf) indirgenir; ortak kök oranı
 * (Jaccard) eşiği geçen ve aralarında 36 saatten az olan haberler tek kartta birleşir.
 */
const STOP = new Set(['ve', 'ile', 'icin', 'bir', 'bu', 'da', 'de', 'ta', 'te', 'mi', 'mu', 'son', 'dakika', 'haber', 'ordu', 'oldu', 'olan', 'gibi', 'daha', 'en', 'cok']);

const fold = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9]+/g, ' ');

export function stems(title: string): Set<string> {
  return new Set(
    fold(title)
      .split(' ')
      .filter((w) => (w.length >= 3 || /^\d+$/.test(w)) && !STOP.has(w))
      .map((w) => w.slice(0, 5)),
  );
}

/** Başlıktaki sayılar (yıl hariç): tarih, adet, skor */
const numbers = (s: Set<string>) => [...s].filter((w) => /^\d+$/.test(w) && !/^(19|20)\d\d$/.test(w)).sort().join(',');

export function similarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  // Farklı tarih/sayı içeren başlıklar ("Fındık fiyatı 12 Aralık" / "13 Aralık") aynı haber değildir
  const na = numbers(a);
  const nb = numbers(b);
  if (na && nb && na !== nb) return 0;
  let common = 0;
  for (const x of a) if (b.has(x)) common++;
  return common / (a.size + b.size - common);
}

const THRESHOLD = 0.45;
const WINDOW_MS = 36 * 3_600_000;

/** Diğer kaynaklardaki benzerleri: haber sayfası "Bu haber diğer kaynaklarda" bölümü için */
const others = new Map<string, Article[]>();
export const similarTo = (id: string) => others.get(id) ?? [];

/** Listeyi gruplar: her grubun ilk (en yeni) haberi kalır, diğerleri ona bağlanır */
export function groupSimilar(list: Article[]): Article[] {
  const out: { a: Article; s: Set<string>; t: number }[] = [];
  for (const a of list) {
    const s = stems(a.title);
    const t = Date.parse(a.published_at);
    const host = out.find((o) => o.a.source_id !== a.source_id && Math.abs(o.t - t) < WINDOW_MS && similarity(o.s, s) >= THRESHOLD);
    if (host) {
      const arr = others.get(host.a.id) ?? [];
      if (!arr.some((x) => x.id === a.id)) others.set(host.a.id, [...arr, a]);
      continue;
    }
    out.push({ a, s, t });
  }
  return out.map((o) => o.a);
}
