import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  Timestamp,
  where,
} from '@react-native-firebase/firestore';

type Constraint = ReturnType<typeof where> | ReturnType<typeof orderBy> | ReturnType<typeof limit> | ReturnType<typeof startAfter>;
import { call, db } from './firebase';

export type Article = {
  id: string;
  source_id: string;
  title: string;
  summary: string | null;
  /** Telif nedeniyle haberin tam metni saklanmaz; eski kayıtlarla uyum için tutulur */
  content?: string | null;
  link: string;
  image_url: string | null;
  category: string | null;
  author: string | null;
  published_at: string;
};

export type Source = {
  id: string;
  name: string;
  color: string;
  site_url: string;
  sort: number;
  article_count: number;
  latest_at: string | null;
};

export const CATEGORIES = ['Tümü', 'Gündem', 'Asayiş', 'Spor', 'Ekonomi', 'Siyaset', 'Eğitim', 'Sağlık', 'Kültür-Sanat', 'Vefat'];
/** Ana akıştaki sekmeler: kategoriler + Ordu dışı (ulusal) haberler */
export const FEED_TABS = [...CATEGORIES, 'Türkiye'];
export const PAGE = 25;

type Snap = Awaited<ReturnType<typeof getDoc>>;

export const iso = (v: unknown): string | null => {
  if (!v) return null;
  if (v instanceof Timestamp) return v.toDate().toISOString();
  const t = v as { toDate?: () => Date; seconds?: number };
  if (typeof t.toDate === 'function') return t.toDate().toISOString();
  if (typeof t.seconds === 'number') return new Date(t.seconds * 1000).toISOString();
  return typeof v === 'string' ? v : null;
};

export function toArticle(d: Snap): Article {
  const x = (d.data() ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  return {
    id: d.id,
    source_id: x.sourceId,
    title: x.title,
    summary: x.summary ?? null,
    link: x.link,
    image_url: x.imageUrl ?? null,
    category: x.category ?? null,
    author: x.author ?? null,
    published_at: iso(x.publishedAt) ?? new Date().toISOString(),
  };
}

/** Ekranlar arası geçişte haberi yeniden indirmemek için bellek önbelleği (sayfalama imleçleriyle) */
const cache = new Map<string, Article>();
const cursors = new Map<string, Snap>();
export const cached = (id: string) => cache.get(id);
const remember = (docs: Snap[]) =>
  docs.map((d) => {
    const a = toArticle(d);
    cache.set(a.id, a);
    cursors.set(a.id, d);
    return a;
  });

export async function fetchSources(): Promise<Source[]> {
  const snap = await getDocs(query(collection(db(), 'sources'), where('active', '==', true)));
  return snap.docs
    .map((d) => {
      const x = d.data();
      return {
        id: d.id,
        name: x.name,
        color: x.color,
        site_url: x.siteUrl,
        sort: x.sort ?? 100,
        article_count: x.articleCount ?? 0,
        latest_at: iso(x.latestAt),
      };
    })
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'tr'));
}

export async function fetchArticles(opts: Parameters<typeof fetchArticlesPage>[0]): Promise<Article[]> {
  return (await fetchArticlesPage(opts)).rows;
}

/**
 * Bir sayfa haber. Okurun gizlediği kaynaklar telefonda süzülür; süzme sonrası sayfa boş kalırsa
 * bir sonraki sayfaya geçilir. `done`, sunucuda daha haber kalmadığını söyler (süzülmüş sayıya bakmaz).
 */
export async function fetchArticlesPage(opts: {
  category?: string;
  sourceId?: string;
  /** Sayfalama: bu haberden sonrakileri getir */
  afterId?: string;
  hidden?: string[];
  limit?: number;
  /** İlçe kısa adı (ör. "unye"): yalnızca o ilçeyle ilgili haberler */
  ilce?: string | null;
}): Promise<{ rows: Article[]; done: boolean }> {
  const base: Constraint[] = [where('visible', '==', true)];
  const national = opts.category === 'Türkiye';
  if (opts.sourceId) base.push(where('sourceId', '==', opts.sourceId));
  else if (opts.ilce) base.push(where('ilceler', 'array-contains', opts.ilce));
  // Ana akış ve kategoriler yalnızca Ordu haberlerini gösterir; "Türkiye" sekmesi ulusal haberleri
  else base.push(where('yerel', '==', !national));
  if (opts.category && opts.category !== 'Tümü' && !national) base.push(where('category', '==', opts.category));
  base.push(orderBy('publishedAt', 'desc'));
  const size = opts.limit ?? PAGE;
  const out: Article[] = [];
  let after: Snap | undefined = opts.afterId ? cursors.get(opts.afterId) : undefined;
  for (let round = 0; ; round++) {
    const snap = await getDocs(query(collection(db(), 'articles'), ...base, ...(after ? [startAfter(after)] : []), limit(size)));
    const rows = remember(snap.docs);
    out.push(...(opts.hidden?.length ? rows.filter((r) => !opts.hidden!.includes(r.source_id)) : rows));
    const done = snap.docs.length < size;
    // Gizli kaynaklar yüzünden sayfa çok boş kaldıysa (en fazla 3 kez) bir sonrakini de al
    if (done || out.length >= Math.min(size, 10) || round >= 3) return { rows: out, done };
    after = snap.docs[snap.docs.length - 1];
  }
}

/** Yöneticinin manşete sabitlediği haber (yoksa null) */
export async function fetchPinned(): Promise<Article | null> {
  try {
    const snap = await getDocs(
      query(collection(db(), 'articles'), where('visible', '==', true), where('pinned', '==', true), orderBy('pinnedAt', 'desc'), limit(1)),
    );
    return snap.docs[0] ? remember([snap.docs[0]])[0] : null;
  } catch {
    return null;
  }
}

export async function fetchArticle(id: string): Promise<Article | null> {
  const c = cache.get(id);
  if (c) return c;
  const d = await getDoc(doc(db(), 'articles', id));
  return d.exists() ? remember([d])[0] : null;
}

/** Arama: Firestore metin araması yapmadığı için son haberlerin başlık ve özetinde telefonda arar */
let searchPool: { at: number; rows: Article[] } | null = null;
const fold = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i');

export async function searchArticles(term: string): Promise<Article[]> {
  if (!searchPool || Date.now() - searchPool.at > 5 * 60_000) {
    const snap = await getDocs(query(collection(db(), 'articles'), where('visible', '==', true), orderBy('publishedAt', 'desc'), limit(400)));
    searchPool = { at: Date.now(), rows: remember(snap.docs) };
  }
  const words = fold(term).split(/\s+/).filter(Boolean);
  return searchPool.rows
    .filter((a) => {
      const hay = fold(`${a.title} ${a.summary ?? ''}`);
      return words.every((w) => hay.includes(w));
    })
    .slice(0, 60);
}

/** Sunucudaki RSS toplayıcıyı tetikler; en fazla `waitMs` bekler. Sunucu 5 dk içinde çekilmiş kaynakları atlar. */
export async function refreshFeeds(waitMs = 12000): Promise<void> {
  const req = call('refresh', {}, 90_000).catch(() => undefined);
  await Promise.race([req, new Promise((r) => setTimeout(r, waitMs))]);
  searchPool = null;
}

const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

export function timeAgo(isoDate: string): string {
  const d = new Date(isoDate);
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  if (s < 172800) return 'dün';
  if (s < 604800) return `${Math.floor(s / 86400)} gün önce`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function fullDate(isoDate: string): string {
  const d = new Date(isoDate);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} · ${hh}:${mm}`;
}

export function todayLabel(): string {
  const days = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  const full = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const d = new Date();
  return `${d.getDate()} ${full[d.getMonth()]} ${days[d.getDay()]}`;
}

/** Kaynak kısaltması: adların çoğu "Ordu" ile başladığından ikinci kelimenin harfini öne alır (Ordu Gazete → G, OrduAjans → A) */
export function initials(name: string): string {
  const rest = name.replace(/^Ordu\s*/i, '').trim();
  // Birden fazla kelimeli adlarda iki harf (Ünye Net Haber → ÜN, Ünye Medya → ÜM): aynı ilçedeki kaynaklar ayırt edilsin
  const words = rest.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0].charAt(0) + words[1].charAt(0)).toLocaleUpperCase('tr-TR');
  if (rest.length >= 3) return rest.charAt(0).toLocaleUpperCase('tr-TR');
  return name.charAt(0).toLocaleUpperCase('tr-TR');
}

/** Okuma süresi tahmini (dakika) — yalnızca özet olduğu için kısa */
export function readMinutes(a: Article): number {
  const words = `${a.title} ${a.summary ?? ''}`.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}
