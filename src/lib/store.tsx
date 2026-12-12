import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import type { Article } from './news';
import { dark, light, type Colors } from './theme';

export type ThemeMode = 'system' | 'light' | 'dark';

type Persisted = {
  theme: ThemeMode;
  textScale: number;
  bookmarks: Article[];
  hidden: string[];
  read: string[];
};

const KEY = 'ordu-haber:v1';
const DEFAULTS: Persisted = { theme: 'system', textScale: 1, bookmarks: [], hidden: [], read: [] };

type Ctx = Persisted & {
  ready: boolean;
  colors: Colors;
  isDark: boolean;
  setTheme: (t: ThemeMode) => void;
  setTextScale: (n: number) => void;
  isBookmarked: (id: string) => boolean;
  toggleBookmark: (a: Article) => void;
  isRead: (id: string) => boolean;
  markRead: (id: string) => void;
  clearRead: () => void;
  toggleSource: (id: string) => void;
};

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme();
  const [state, setState] = useState<Persisted>(DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setState({ ...DEFAULTS, ...(JSON.parse(raw) as Partial<Persisted>) });
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (ready) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => undefined);
  }, [state, ready]);

  const update = useCallback((fn: (s: Persisted) => Persisted) => setState(fn), []);

  const value = useMemo<Ctx>(() => {
    const isDark = state.theme === 'dark' || (state.theme === 'system' && scheme === 'dark');
    const readSet = new Set(state.read);
    const bmSet = new Set(state.bookmarks.map((b) => b.id));
    return {
      ...state,
      ready,
      isDark,
      colors: isDark ? dark : light,
      setTheme: (theme) => update((s) => ({ ...s, theme })),
      setTextScale: (textScale) => update((s) => ({ ...s, textScale: Math.min(1.4, Math.max(0.85, textScale)) })),
      isBookmarked: (id) => bmSet.has(id),
      toggleBookmark: (a) =>
        update((s) => ({
          ...s,
          bookmarks: s.bookmarks.some((b) => b.id === a.id)
            ? s.bookmarks.filter((b) => b.id !== a.id)
            : [a, ...s.bookmarks].slice(0, 300),
        })),
      isRead: (id) => readSet.has(id),
      markRead: (id) => update((s) => (s.read.includes(id) ? s : { ...s, read: [id, ...s.read].slice(0, 600) })),
      clearRead: () => update((s) => ({ ...s, read: [] })),
      toggleSource: (id) =>
        update((s) => ({ ...s, hidden: s.hidden.includes(id) ? s.hidden.filter((h) => h !== id) : [...s.hidden, id] })),
    };
  }, [state, ready, scheme, update]);

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp(): Ctx {
  const v = useContext(AppCtx);
  if (!v) throw new Error('AppProvider eksik');
  return v;
}
