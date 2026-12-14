// Yerel (esnaf) reklamları: yönetim panelinden girilir, sunucu yayındakileri "services/reklam" belgesine yazar.
import { doc, getDoc } from '@react-native-firebase/firestore';
import { db } from './firebase';

export type HouseAd = {
  id: string;
  advertiser: string;
  title: string;
  text: string;
  url: string;
  imageUrl: string | null;
  ilceler: string[];
  placement: 'akis' | 'haber' | 'ikisi';
  weight: number;
};

let cache: { at: number; ads: HouseAd[] } | null = null;
let pending: Promise<HouseAd[]> | null = null;

export function loadHouseAds(): Promise<HouseAd[]> {
  if (cache && Date.now() - cache.at < 15 * 60_000) return Promise.resolve(cache.ads);
  pending ??= getDoc(doc(db(), 'services', 'reklam'))
    .then((d) => {
      const ads = ((d.data()?.ads ?? []) as HouseAd[]).filter((a) => a && a.id && a.url);
      cache = { at: Date.now(), ads };
      return ads;
    })
    .catch(() => cache?.ads ?? [])
    .finally(() => {
      pending = null;
    });
  return pending;
}

/**
 * Bir yer için reklam seçer: ilçe hedeflemesi uyan (ya da hedeflemesiz) reklamlar arasından ağırlığa göre,
 * `slot` numarasıyla sabit (liste kaydırınca reklam değişmesin).
 */
export function pickHouseAd(ads: HouseAd[], where: 'akis' | 'haber', ilce: string | null, slot: number): HouseAd | null {
  const fit = ads.filter((a) => (a.placement === 'ikisi' || a.placement === where) && (!a.ilceler.length || (ilce && a.ilceler.includes(ilce))));
  if (!fit.length) return null;
  const total = fit.reduce((s, a) => s + a.weight, 0);
  let x = ((slot * 7919) % 1000) / 1000 * total;
  for (const a of fit) {
    x -= a.weight;
    if (x < 0) return a;
  }
  return fit[fit.length - 1];
}
