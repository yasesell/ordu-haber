// "Senin için" sıralaması: cihazda, okuduğun haberlerin kategori, ilçe ve kaynağına göre akışı hafifçe yeniden sıralar.
// Hiçbir ilgi verisi sunucuya gönderilmez. Güncellik her zaman baskın kalır: bir haber en fazla ~6 saat "öne" alınabilir.
import type { Article } from './news';

export type Interests = { c: Record<string, number>; i: Record<string, number>; s: Record<string, number>; n: number };
export const EMPTY_INTERESTS: Interests = { c: {}, i: {}, s: {}, n: 0 };

const DECAY = 0.97; // her okumada eski ilgiler biraz söner
const bump = (m: Record<string, number>, k: string | null | undefined, w = 1) => {
  const out: Record<string, number> = {};
  for (const [key, v] of Object.entries(m)) if (v * DECAY > 0.05) out[key] = v * DECAY;
  if (k) out[k] = (out[k] ?? 0) + w;
  return out;
};

/** Okunan bir haberle ilgileri günceller */
export function learn(cur: Interests, a: Pick<Article, 'category' | 'source_id' | 'ilceler'>): Interests {
  let i = bump(cur.i, null);
  for (const il of (a.ilceler ?? []).slice(0, 3)) i = { ...i, [il]: (i[il] ?? 0) + 1 };
  return { c: bump(cur.c, a.category), s: bump(cur.s, a.source_id), i, n: cur.n + 1 };
}

const share = (m: Record<string, number>, k: string | null | undefined) => {
  if (!k) return 0;
  const total = Object.values(m).reduce((x, y) => x + y, 0);
  return total > 0 ? (m[k] ?? 0) / total : 0;
};

/** Saat cinsinden "öne alma" miktarı (0–6) */
export function boostHours(it: Interests, a: Article): number {
  if (it.n < 8) return 0; // yeterince okuma yoksa sıralamaya dokunma
  const c = share(it.c, a.category);
  const s = share(it.s, a.source_id);
  const i = Math.max(0, ...(a.ilceler ?? []).map((x) => share(it.i, x)));
  return Math.min(6, 6 * (0.5 * c + 0.2 * s + 0.6 * i));
}

/**
 * Akışı yeniden sıralar. Manşet yerinde kalır; okunmuş haberler hafifçe geri itilir.
 * Yalnızca "Tümü" sekmesinde kullanılır, sayfalama bozulmasın diye yüklü liste üzerinde çalışır.
 */
export function rank(list: Article[], it: Interests, read: Set<string>): Article[] {
  if (it.n < 8) return list;
  const now = Date.now();
  const score = (a: Article) => {
    const age = (now - Date.parse(a.published_at)) / 3_600_000;
    return -age + boostHours(it, a) - (read.has(a.id) ? 3 : 0);
  };
  const pinned = list.filter((a) => a.pinned);
  const rest = list.filter((a) => !a.pinned).map((a) => ({ a, k: score(a) }));
  rest.sort((x, y) => y.k - x.k);
  return [...pinned, ...rest.map((x) => x.a)];
}
