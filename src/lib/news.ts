import { supabase } from './supabase';

export type Article = {
  id: string;
  source_id: string;
  title: string;
  summary: string | null;
  content: string | null;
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

export const CATEGORIES = ['Tümü', 'Gündem', 'Asayiş', 'Spor', 'Ekonomi', 'Siyaset', 'Eğitim', 'Sağlık', 'Kültür-Sanat'];

const COLS = 'id, source_id, title, summary, content, link, image_url, category, author, published_at';
export const PAGE = 25;

/** Ekranlar arası geçişte haberi yeniden indirmemek için bellek önbelleği */
const cache = new Map<string, Article>();
export const cached = (id: string) => cache.get(id);
const remember = (rows: Article[]) => {
  rows.forEach((r) => cache.set(r.id, r));
  return rows;
};

export async function fetchSources(): Promise<Source[]> {
  const { data, error } = await supabase.from('news_source_stats').select('*').order('sort');
  if (error) throw error;
  return (data ?? []) as Source[];
}

export async function fetchArticles(opts: {
  category?: string;
  sourceId?: string;
  search?: string;
  before?: string;
  hidden?: string[];
  limit?: number;
}): Promise<Article[]> {
  // Yöneticiler RLS'te gizli/pasif kayıtları da görür; akış herkes için aynı kalsın diye burada süzülür
  let q = supabase
    .from('news_articles')
    .select(`${COLS}, news_sources!inner(is_active)`)
    .eq('is_hidden', false)
    .eq('news_sources.is_active', true)
    .order('published_at', { ascending: false })
    .limit(opts.limit ?? PAGE);
  if (opts.category && opts.category !== 'Tümü') q = q.eq('category', opts.category);
  if (opts.sourceId) q = q.eq('source_id', opts.sourceId);
  if (opts.before) q = q.lt('published_at', opts.before);
  if (opts.hidden?.length) q = q.not('source_id', 'in', `(${opts.hidden.join(',')})`);
  if (opts.search) {
    const term = opts.search.replace(/[%_\\]/g, ' ').trim();
    q = q.ilike('title', `%${term}%`);
  }
  const { data, error } = await q;
  if (error) throw error;
  return remember((data ?? []) as Article[]);
}

/** Yöneticinin manşete sabitlediği haber (yoksa null) */
export async function fetchPinned(): Promise<Article | null> {
  const { data, error } = await supabase
    .from('news_articles')
    .select(COLS)
    .not('pinned_at', 'is', null)
    .eq('is_hidden', false)
    .order('pinned_at', { ascending: false })
    .limit(1);
  if (error) return null;
  return data?.[0] ? remember([data[0] as Article])[0] : null;
}

export async function fetchArticle(id: string): Promise<Article | null> {
  const c = cache.get(id);
  if (c) return c;
  const { data, error } = await supabase.from('news_articles').select(COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? remember([data as Article])[0] : null;
}

/** Sunucudaki RSS toplayıcıyı tetikler; en fazla `waitMs` bekler. Sunucu 5 dk içinde çekilmiş kaynakları atlar. */
export async function refreshFeeds(waitMs = 12000): Promise<void> {
  const call = supabase.functions.invoke('news-fetch', { body: {} }).catch(() => undefined);
  await Promise.race([call, new Promise((r) => setTimeout(r, waitMs))]);
}

const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

export function timeAgo(iso: string): string {
  const d = new Date(iso);
  const s = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  if (s < 172800) return 'dün';
  if (s < 604800) return `${Math.floor(s / 86400)} gün önce`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function fullDate(iso: string): string {
  const d = new Date(iso);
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

/** Okuma süresi tahmini (dakika) */
export function readMinutes(a: Article): number {
  const words = `${a.summary ?? ''} ${a.content ?? ''}`.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/** Kaynak kısaltması: adların çoğu "Ordu" ile başladığından ikinci kelimenin harfini öne alır (Ordu Gazete → G, OrduAjans → A) */
export function initials(name: string): string {
  const rest = name.replace(/^Ordu\s*/i, '').trim();
  if (rest.length >= 3) return rest.charAt(0).toLocaleUpperCase('tr-TR');
  return name.charAt(0).toLocaleUpperCase('tr-TR');
}
