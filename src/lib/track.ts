// Ölçüm: Firebase Analytics olayları + kaynak sitelere gönderilen okur sayacı.
// Analitik, Ayarlar'da kapatılırsa Firebase hiçbir şey göndermez (setAnalyticsCollectionEnabled).
// Kaynak sayacı kişisel veri içermez: yalnızca kaynak + gün + sayı tutulur.
import { getAnalytics, logEvent } from '@react-native-firebase/analytics';
import { call } from './firebase';

type Params = Record<string, string | number | boolean | undefined>;

function log(name: string, params: Params = {}) {
  const clean: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    clean[k] = typeof v === 'string' ? v.slice(0, 100) : typeof v === 'boolean' ? (v ? 1 : 0) : v;
  }
  try {
    void Promise.resolve(logEvent(getAnalytics(), name, clean)).catch(() => undefined);
  } catch {
    /* ölçüm hatası uygulamayı etkilemez */
  }
}

// Kaynak sayaçları: art arda açılışları biriktirip tek çağrıda gönderir
type Kind = 'view' | 'click';
type Ev = { s: string; k: Kind } | { a: string; k: 'imp' | 'click' };
let queue: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
function count(sourceId: string | undefined, kind: Kind) {
  if (sourceId) push({ s: sourceId, k: kind });
}
/** Yerel reklam gösterim / tıklama sayacı */
export function trackAd(adId: string, kind: 'imp' | 'click') {
  push({ a: adId, k: kind });
  log(kind === 'click' ? 'house_ad_click' : 'house_ad_view', { ad_id: adId });
}
function push(e: Ev) {
  queue.push(e);
  if (timer) return;
  timer = setTimeout(() => {
    const batch = queue.slice(0, 50);
    queue = [];
    timer = null;
    call('countEvents', { events: batch }, 15_000).catch(() => undefined);
  }, 4000);
}

export const track = {
  articleOpen: (a: { id: string; source_id: string; category?: string | null }, from: string) => {
    log('article_open', { article_id: a.id, source_id: a.source_id, category: a.category ?? undefined, from });
    count(a.source_id, 'view');
  },
  sourceClick: (a: { id: string; source_id: string }) => {
    log('source_click', { article_id: a.id, source_id: a.source_id });
    count(a.source_id, 'click');
  },
  notificationOpen: (data?: Record<string, unknown>) =>
    log('notification_open', {
      kind: typeof data?.type === 'string' ? data.type : 'article',
      article_id: typeof data?.articleId === 'string' ? data.articleId : undefined,
    }),
  share: (a: { id: string; source_id: string }) => log('share', { content_type: 'article', item_id: a.id, source_id: a.source_id }),
  bookmark: (a: { id: string; source_id: string }, on: boolean) => log(on ? 'bookmark_add' : 'bookmark_remove', { article_id: a.id, source_id: a.source_id }),
  search: (term: string, results: number) => log('search', { search_term: term, results }),
  listen: (a: { id: string }) => log('listen', { article_id: a.id }),
  filter: (kind: 'ilce' | 'kategori' | 'sekme', value: string) => log('feed_filter', { kind, value }),
  paywallView: () => log('paywall_view'),
  purchaseStart: () => log('purchase_start'),
  tipSent: (photo: boolean) => log('tip_sent', { photo }),
  setting: (name: string, value: string | boolean) => log('setting_change', { name, value: String(value) }),
};
