import { supabase } from './supabase';
import type { Article } from './news';

export type AdminSource = {
  id: string;
  name: string;
  site_url: string;
  feed_url: string;
  color: string;
  sort: number;
  is_active: boolean;
  last_fetched_at: string | null;
  last_ok_at: string | null;
  last_error: string | null;
  article_count: number;
  latest_at: string | null;
  today_count: number;
};

export type AdminStats = {
  articles: number;
  today: number;
  hidden: number;
  pinned: number;
  sources_active: number;
  sources_error: number;
  users: number;
  users_week: number;
  bookmarks: number;
  last_fetch: string | null;
};

export type AdminUser = { user_id: string | null; email: string; name: string | null; pending: boolean; created_at: string };

export type AdminArticle = Article & { is_hidden: boolean; pinned_at: string | null };

const must = <T>(r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw r.error;
  return r.data as T;
};

export async function stats(): Promise<AdminStats> {
  return must(await supabase.rpc('news_admin_stats')) as AdminStats;
}

export async function sources(): Promise<AdminSource[]> {
  return (must(await supabase.rpc('news_admin_sources')) ?? []) as AdminSource[];
}

export async function saveSource(s: Pick<AdminSource, 'id' | 'name' | 'site_url' | 'feed_url' | 'color' | 'sort' | 'is_active'>, isNew: boolean) {
  if (isNew) {
    must(await supabase.from('news_sources').insert(s));
  } else {
    const { id, ...rest } = s;
    must(await supabase.from('news_sources').update(rest).eq('id', id));
  }
}

export async function setSourceActive(id: string, is_active: boolean) {
  must(await supabase.from('news_sources').update({ is_active }).eq('id', id));
}

export async function deleteSource(id: string) {
  must(await supabase.from('news_sources').delete().eq('id', id));
}

export type FetchResult = { id: string; ok: boolean; count?: number; withImage?: number; error?: string };

/** Toplayıcıyı yönetici yetkisiyle çalıştırır (force: 5 dk sınırını atlar; source: yalnızca o kaynak) */
export async function runFetch(opts: { source?: string; all?: boolean } = {}): Promise<FetchResult[]> {
  const { data, error } = await supabase.functions.invoke('news-fetch', { body: { force: true, ...opts } });
  if (error) {
    // Edge function hata gövdesini okumaya çalış
    const ctx = (error as { context?: Response }).context;
    const body = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) : null;
    throw new Error(body?.error ?? error.message);
  }
  return (data?.results ?? []) as FetchResult[];
}

export async function articles(opts: { search?: string; filter?: 'all' | 'hidden' | 'pinned'; before?: string }): Promise<AdminArticle[]> {
  let q = supabase
    .from('news_articles')
    .select('id, source_id, title, summary, content, link, image_url, category, author, published_at, is_hidden, pinned_at')
    .order(opts.filter === 'pinned' ? 'pinned_at' : 'published_at', { ascending: false })
    .limit(40);
  if (opts.filter === 'hidden') q = q.eq('is_hidden', true);
  if (opts.filter === 'pinned') q = q.not('pinned_at', 'is', null);
  if (opts.before) q = q.lt('published_at', opts.before);
  if (opts.search?.trim()) q = q.ilike('title', `%${opts.search.replace(/[%_\\]/g, ' ').trim()}%`);
  return (must(await q) ?? []) as AdminArticle[];
}

export async function setHidden(id: string, is_hidden: boolean) {
  must(await supabase.from('news_articles').update(is_hidden ? { is_hidden, pinned_at: null } : { is_hidden }).eq('id', id));
}

/** Manşete sabitler (aynı anda tek manşet: öncekiler kaldırılır) */
export async function setPinned(id: string, pinned: boolean) {
  if (pinned) {
    must(await supabase.from('news_articles').update({ pinned_at: null }).not('pinned_at', 'is', null));
    must(await supabase.from('news_articles').update({ pinned_at: new Date().toISOString(), is_hidden: false }).eq('id', id));
  } else {
    must(await supabase.from('news_articles').update({ pinned_at: null }).eq('id', id));
  }
}

export async function users(): Promise<AdminUser[]> {
  return (must(await supabase.rpc('news_admin_list')) ?? []) as AdminUser[];
}

export async function addAdmin(email: string): Promise<'added' | 'pending'> {
  return must(await supabase.rpc('news_admin_add', { p_email: email })) as 'added' | 'pending';
}

export async function removeAdmin(u: AdminUser) {
  must(await supabase.rpc('news_admin_remove', u.pending ? { p_email: u.email } : { p_user: u.user_id }));
}
