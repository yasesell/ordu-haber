import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
} from '@react-native-firebase/firestore';

type Constraint = ReturnType<typeof where> | ReturnType<typeof orderBy> | ReturnType<typeof limit> | ReturnType<typeof startAfter>;
import { call, db } from './firebase';
import { iso, toArticle, type Article } from './news';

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

export type Role = 'admin' | 'editor';
export type AdminUser = { user_id: string | null; email: string; name: string | null; role: Role; pending: boolean; created_at: string | null };

export type AdminArticle = Article & { is_hidden: boolean; pinned_at: string | null };

export const stats = () => call<AdminStats>('adminStats');

export async function sources(): Promise<AdminSource[]> {
  const snap = await getDocs(collection(db(), 'sources'));
  return snap.docs
    .map((d) => {
      const x = d.data();
      return {
        id: d.id,
        name: x.name,
        site_url: x.siteUrl,
        feed_url: x.feedUrl,
        color: x.color,
        sort: x.sort ?? 100,
        is_active: !!x.active,
        last_fetched_at: iso(x.lastFetchedAt),
        last_ok_at: iso(x.lastOkAt),
        last_error: x.lastError ?? null,
        article_count: x.articleCount ?? 0,
        latest_at: iso(x.latestAt),
        today_count: x.todayCount ?? 0,
      };
    })
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'tr'));
}

export async function saveSource(
  s: Pick<AdminSource, 'id' | 'name' | 'site_url' | 'feed_url' | 'color' | 'sort' | 'is_active'>,
  isNew: boolean,
) {
  await call('adminSaveSource', { id: s.id, name: s.name, siteUrl: s.site_url, feedUrl: s.feed_url, color: s.color, sort: s.sort, active: s.is_active, isNew });
}

export const setSourceActive = (id: string, active: boolean) => call('adminSetSourceActive', { id, active });
export const deleteSource = (id: string) => call('adminDeleteSource', { id });

export type FetchResult = { id: string; ok: boolean; count?: number; withImage?: number; error?: string };

/** Toplayıcıyı yönetici yetkisiyle çalıştırır (5 dk sınırını atlar; source: yalnızca o kaynak) */
export async function runFetch(opts: { source?: string; all?: boolean } = {}): Promise<FetchResult[]> {
  const r = await call<{ results: FetchResult[] }>('refresh', { force: true, ...opts }, 120_000);
  return r.results ?? [];
}

const cursors = new Map<string, unknown>();

export async function articles(opts: { search?: string; filter?: 'all' | 'hidden' | 'pinned'; afterId?: string }): Promise<AdminArticle[]> {
  const parts: Constraint[] = [];
  if (opts.filter === 'hidden') parts.push(where('hidden', '==', true), orderBy('publishedAt', 'desc'));
  else if (opts.filter === 'pinned') parts.push(where('pinned', '==', true), orderBy('pinnedAt', 'desc'));
  else parts.push(orderBy('publishedAt', 'desc'));
  const cur = opts.afterId ? cursors.get(opts.afterId) : undefined;
  if (cur) parts.push(startAfter(cur));
  // Firestore metin araması yapmaz: aramada daha çok kayıt alıp telefonda süzeriz
  parts.push(limit(opts.search?.trim() ? 300 : 40));
  const snap = await getDocs(query(collection(db(), 'articles'), ...parts));
  let rows = snap.docs.map((d) => {
    cursors.set(d.id, d);
    const x = d.data();
    return { ...toArticle(d), is_hidden: !!x.hidden, pinned_at: x.pinned ? iso(x.pinnedAt) ?? new Date().toISOString() : null };
  });
  const term = opts.search?.trim().toLocaleLowerCase('tr-TR');
  if (term) rows = rows.filter((r) => r.title.toLocaleLowerCase('tr-TR').includes(term)).slice(0, 60);
  return rows;
}

export const setHidden = (id: string, hidden: boolean) => call('adminSetHidden', { id, hidden });

/** Manşete sabitler (aynı anda tek manşet). notify: abonelere bildirim de gönderir */
export const setPinned = (id: string, pinned: boolean, notify = false) => call('adminSetPinned', { id, pinned, notify });

export const sendNotification = (title: string, body: string, articleId?: string) => call('adminNotify', { title, body, articleId });

export const users = () => call<AdminUser[]>('adminListAdmins');
export const addAdmin = (email: string, role: Role = 'admin') => call<'added' | 'pending'>('adminAddAdmin', { email, role });
export const setRole = (u: AdminUser, role: Role) => call('adminSetRole', u.pending ? { email: u.email, role } : { userId: u.user_id, role });
export const removeAdmin = (u: AdminUser) => call('adminRemoveAdmin', u.pending ? { email: u.email } : { userId: u.user_id });

// ---------------------------------------------------------------- otomatik bildirim

export type NotifySettings = {
  autoEnabled: boolean;
  keywords: string[];
  categories: string[];
  sources: string[];
  minGapMin: number;
  dailyMax: number;
  quietStart: number;
  quietEnd: number;
  maxAgeMin: number;
  titlePrefix: string;
};
export type NotifyInfo = { settings: NotifySettings; today: number; last_at: string | null };
export type NotifyPreview = { count: number; items: { id: string; title: string; source_id: string; published_at: string; why: string }[] };
export type SentNotification = {
  id: string;
  title: string;
  body: string;
  article_id: string | null;
  auto: boolean;
  reason: string | null;
  sent_by: string | null;
  sent_at: string | null;
};

export const getNotify = () => call<NotifyInfo>('adminGetNotify');
export const saveNotify = (s: NotifySettings) => call('adminSaveNotify', s);
export const previewNotify = (s: Partial<NotifySettings>) => call<NotifyPreview>('adminPreviewNotify', s);
export const notifications = () => call<SentNotification[]>('adminNotifications');

// ---------------------------------------------------------------- haber düzenleme, üyeler, istatistik

/** Başlık ya da kategoriyi düzeltir; kaynak sonraki okumada bunları ezmez */
export const updateArticle = (id: string, change: { title?: string; category?: string }) => call('adminUpdateArticle', { id, ...change });

export type Member = {
  uid: string;
  email: string;
  name: string | null;
  photo: string | null;
  created_at: string | null;
  last_login: string | null;
  is_admin: boolean;
  disabled: boolean;
};
export const members = () => call<Member[]>('adminUsers');

export type Insights = {
  days: { day: string; count: number }[];
  categories: { name: string; count: number }[];
  sources: { id: string; count: number }[];
  notifications_week: number;
  notifications_auto_week: number;
};
export const insights = () => call<Insights>('adminInsights');

export type AuditEntry = { id: string; email: string | null; action: string; target: string | null; detail: Record<string, unknown>; at: string | null };
export const auditLog = () => call<AuditEntry[]>('adminAuditLog');

// ---------------------------------------------------------------- okur ihbarları

export type Tip = {
  id: string;
  title: string;
  body: string;
  ilce: string | null;
  email: string | null;
  name: string | null;
  photo_url: string | null;
  status: 'pending' | 'approved' | 'rejected';
  article_id: string | null;
  created_at: string | null;
};
export const tips = (status: Tip['status']) => call<Tip[]>('adminTips', { status });
export const reviewTip = (id: string, approve: boolean, edit: { title: string; body: string; category: string; ilce: string | null }) =>
  call<{ ok: boolean; articleId?: string }>('adminReviewTip', { id, approve, ...edit });

// ---- Yerel reklamlar
export type AdminHouseAd = {
  id: string;
  advertiser: string;
  title: string;
  text: string;
  url: string;
  imageUrl: string | null;
  ilceler: string[];
  placement: 'akis' | 'haber' | 'ikisi';
  weight: number;
  start: string | null;
  end: string | null;
  active: boolean;
  live: boolean;
  last30: { imps: number; clicks: number };
};
export const houseAds = async () => (await call<{ ads: AdminHouseAd[] }>('adminHouseAds')).ads;
export const saveHouseAd = (ad: Partial<AdminHouseAd> & { image?: string | null }) => call<{ id: string; live: number }>('adminSaveHouseAd', ad, 90_000);
export const deleteHouseAd = (id: string) => call('adminDeleteHouseAd', { id });

// ---- Kaynak raporları
export type SourceStat = { views: number; clicks: number; days: Record<string, { views: number; clicks: number }> };
export const sourceStats = (days = 30) => call<{ since: string; stats: Record<string, SourceStat> }>('adminSourceStats', { days });
export const sourceReportLink = async (sourceId: string) => (await call<{ url: string }>('adminSourceReportLink', { sourceId })).url;

// ---- Bülten
export type BulletinPreview = { id?: string; title?: string; body?: string; items?: string[]; skipped?: string; count?: number };
export const bulletin = (send: boolean) => call<BulletinPreview>('adminBulletin', { send }, 90_000);
