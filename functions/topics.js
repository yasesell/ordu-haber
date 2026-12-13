// Bildirim konuları (FCM topics). Uygulamanın yeni sürümü bunlara abone olur; eski sürümler yalnızca "manset" konusundadır.
//   genel            bildirimleri açık olan herkes (yöneticinin elle gönderdikleri buraya gider)
//   sd-tum           tüm Ordu'nun son dakika haberlerini isteyenler
//   sd-ilce-<ilçe>   yalnızca seçtiği ilçelerin son dakikalarını isteyenler
//   sd-kat-<kategori> son dakikada bu kategoriyi isteyenler (varsayılan: hepsi)
import { fold } from './category.js';

export const LEGACY_TOPIC = 'manset';
export const GENERAL_TOPIC = 'genel';
export const catTopic = (c) => `sd-kat-${fold(c).replace(/ /g, '-')}`;

/** Bir son dakika haberinin gideceği koşul (FCM en fazla 5 konu kabul eder) */
export function breakingCondition({ ilceler = [], category = 'Gündem' }) {
  const places = ["'sd-tum' in topics", ...ilceler.slice(0, 3).map((i) => `'sd-ilce-${i}' in topics`)];
  return `(${places.join(' || ')}) && '${catTopic(category)}' in topics`;
}
