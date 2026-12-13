import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText } from './firebase';
import { fetchArticlesPage, fetchPinned, fetchSources, refreshFeeds, type Article, type Source } from './news';

let sourceCache: Source[] | null = null;

/** Kaynak listesi (uygulama boyunca bir kez indirilir, yenile ile güncellenir) */
export function useSources() {
  const [sources, setSources] = useState<Source[]>(sourceCache ?? []);
  const reload = useCallback(async () => {
    try {
      sourceCache = await fetchSources();
      setSources(sourceCache);
    } catch {
      /* akış hatası ayrıca gösterilir */
    }
  }, []);
  useEffect(() => {
    if (!sourceCache) reload();
  }, [reload]);
  const map = Object.fromEntries(sources.map((s) => [s.id, s]));
  return { sources, map, reload };
}

/** Sayfalı haber akışı: ilk yükleme, aşağı çekip yenileme, sonsuz kaydırma */
export function useFeed(opts: { category?: string; sourceId?: string; hidden?: string[]; enabled?: boolean; withPinned?: boolean; ilce?: string | null }) {
  const [items, setItems] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify([opts.category, opts.sourceId, opts.hidden, opts.withPinned, opts.ilce]);
  const reqId = useRef(0);
  const enabled = opts.enabled !== false;

  const load = useCallback(async () => {
    const id = ++reqId.current;
    try {
      const [{ rows, done: end }, pinned] = await Promise.all([
        fetchArticlesPage({ category: opts.category, sourceId: opts.sourceId, hidden: opts.hidden, ilce: opts.ilce }),
        opts.withPinned ? fetchPinned() : Promise.resolve(null),
      ]);
      if (id !== reqId.current) return;
      // Sabitlenen haber en başa (manşet) gelir
      setItems(pinned && !opts.hidden?.includes(pinned.source_id) ? [pinned, ...rows.filter((r) => r.id !== pinned.id)] : rows);
      setDone(end);
      setError(null);
    } catch (e) {
      if (id === reqId.current) setError(errorText(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!enabled) return;
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load, enabled]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load(); // veritabanındaki son hali hemen göster
    setRefreshing(false);
    // Sunucu kaynakları zaten 15 dakikada bir okuyor; arada gelen varsa sessizce eklenir
    refreshFeeds(30_000).then(load, () => undefined);
  }, [load]);

  const loadMore = useCallback(async () => {
    if (loadingMore || done || loading || !items.length) return;
    setLoadingMore(true);
    try {
      const { rows, done: end } = await fetchArticlesPage({
        category: opts.category,
        sourceId: opts.sourceId,
        hidden: opts.hidden,
        ilce: opts.ilce,
        afterId: items[items.length - 1].id,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...rows.filter((r) => !seen.has(r.id))];
      });
      setDone(end);
    } catch {
      /* bir sonraki kaydırmada tekrar dener */
    } finally {
      setLoadingMore(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingMore, done, loading, items, key]);

  return { items, loading, refreshing, loadingMore, error, refresh, loadMore, reload: load };
}
