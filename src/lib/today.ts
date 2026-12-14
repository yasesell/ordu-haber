import { doc, getDoc } from '@react-native-firebase/firestore';
import { DISTRICT_COORDS } from './districts';
import { db } from './firebase';

/**
 * "Ordu'da bugün" verileri.
 *  - Hava durumu: Open-Meteo (ücretsiz, anahtarsız)
 *  - Namaz vakitleri: Aladhan, Diyanet hesaplama yöntemi (method=13)
 *  - Fındık fiyatı ve kesinti duyuruları: sunucunun yerel haberlerden derlediği services/today belgesi
 *  - Nöbetçi eczane: Ordu Eczacı Odası'nın resmi sayfası (uygulama içinde açılır)
 */

const ALTINORDU = DISTRICT_COORDS.altinordu;
const coordsOf = (ilce: string | null) => (ilce && DISTRICT_COORDS[ilce]) || ALTINORDU;

export type Weather = {
  now: number;
  code: number;
  days: { date: string; code: number; max: number; min: number; rain: number }[];
};

export type Prayer = { name: string; time: string }[];

export type Outage = { id: string; title: string; kind: 'su' | 'elektrik' | 'dogalgaz'; sourceId: string; ilceler: string[]; at: number };
export type Services = {
  findik: { id: string; title: string; sourceId: string; prices: { label: string; tl: number }[]; at: number } | null;
  kesintiler: Outage[];
};

export const PHARMACY_URL = 'https://ordueczaciodasi.org.tr/nobetci-eczane/';
export const OFFICIAL_OUTAGE_LINKS = [
  { label: 'OSKİ su kesintileri', url: 'https://www.oski.gov.tr/sukesintileri/' },
  { label: 'YEDAŞ planlı elektrik kesintileri', url: 'https://www.yedas.com/planli-kesinti' },
];

const memo = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await load();
  memo.set(key, { at: Date.now(), value });
  return value;
}

async function json<T>(url: string): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

export function fetchWeather(ilce: string | null): Promise<Weather> {
  const [lat, lon] = coordsOf(ilce);
  return cached(`hava:${lat},${lon}`, 30 * 60_000, async () => {
    const r = await json<{
      current: { temperature_2m: number; weather_code: number };
      daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: number[] };
    }>(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Europe%2FIstanbul&forecast_days=4`,
    );
    return {
      now: Math.round(r.current.temperature_2m),
      code: r.current.weather_code,
      days: r.daily.time.map((date, i) => ({
        date,
        code: r.daily.weather_code[i],
        max: Math.round(r.daily.temperature_2m_max[i]),
        min: Math.round(r.daily.temperature_2m_min[i]),
        rain: r.daily.precipitation_probability_max?.[i] ?? 0,
      })),
    };
  });
}

const PRAYER_NAMES: [string, string][] = [
  ['Fajr', 'İmsak'],
  ['Sunrise', 'Güneş'],
  ['Dhuhr', 'Öğle'],
  ['Asr', 'İkindi'],
  ['Maghrib', 'Akşam'],
  ['Isha', 'Yatsı'],
];

export function fetchPrayer(ilce: string | null): Promise<Prayer> {
  const [lat, lon] = coordsOf(ilce);
  const d = new Date();
  const day = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
  return cached(`namaz:${lat},${lon}:${day}`, 6 * 3_600_000, async () => {
    const r = await json<{ data: { timings: Record<string, string> } }>(
      `https://api.aladhan.com/v1/timings/${day}?latitude=${lat}&longitude=${lon}&method=13&timezonestring=Europe%2FIstanbul`,
    );
    return PRAYER_NAMES.map(([k, name]) => ({ name, time: (r.data.timings[k] ?? '').slice(0, 5) }));
  });
}

/** Sıradaki vakit (bugün kalan yoksa yarının imsakı yerine "Yatsı geçti") */
export function nextPrayer(p: Prayer, now = new Date()): { name: string; time: string; inMin: number } | null {
  const mins = now.getHours() * 60 + now.getMinutes();
  for (const x of p) {
    const [h, m] = x.time.split(':').map(Number);
    const at = h * 60 + m;
    if (at > mins) return { ...x, inMin: at - mins };
  }
  return null;
}

export function fetchServices(): Promise<Services> {
  return cached('services', 10 * 60_000, async () => {
    const d = await getDoc(doc(db(), 'services', 'today'));
    const x = (d.data() ?? {}) as Partial<Services>;
    return { findik: x.findik ?? null, kesintiler: x.kesintiler ?? [] };
  });
}

/** WMO hava kodu → simge ve Türkçe açıklama */
export function weatherInfo(code: number): { icon: 'sunny-outline' | 'partly-sunny-outline' | 'cloudy-outline' | 'rainy-outline' | 'snow-outline' | 'thunderstorm-outline' | 'cloud-outline'; text: string } {
  if (code === 0) return { icon: 'sunny-outline', text: 'Açık' };
  if (code <= 2) return { icon: 'partly-sunny-outline', text: 'Parçalı bulutlu' };
  if (code === 3) return { icon: 'cloudy-outline', text: 'Bulutlu' };
  if (code === 45 || code === 48) return { icon: 'cloud-outline', text: 'Sisli' };
  if (code >= 71 && code <= 77) return { icon: 'snow-outline', text: 'Kar yağışlı' };
  if (code === 85 || code === 86) return { icon: 'snow-outline', text: 'Kar sağanağı' };
  if (code >= 95) return { icon: 'thunderstorm-outline', text: 'Gök gürültülü' };
  if (code >= 51) return { icon: 'rainy-outline', text: code >= 80 ? 'Sağanak' : 'Yağmurlu' };
  return { icon: 'cloud-outline', text: 'Bulutlu' };
}

export type StandingRow = { pos: number; team: string; o: number; g: number; b: number; m: number; a: number; y: number; av: number; p: number; ordu: boolean };
export type League = { id: string; name: string; group: string; source: string; rows: StandingRow[] };
export type Match = { id: string; date: string; time: string | null; home: string; away: string; score: [number, number] | null; league: string; week: number | null };

/** Ordu takımlarının TFF puan durumları (sunucu 3 saatte bir tff.org'dan günceller) */
export function fetchSports(): Promise<{ leagues: League[]; matches: Match[]; updatedAt: string | null }> {
  return cached('spor', 10 * 60_000, async () => {
    const d = await getDoc(doc(db(), 'services', 'spor'));
    const x = (d.data() ?? {}) as { leagues?: League[]; matches?: Match[]; updatedAt?: { toDate?: () => Date } };
    return { leagues: x.leagues ?? [], matches: x.matches ?? [], updatedAt: x.updatedAt?.toDate?.().toISOString() ?? null };
  });
}
