// Haberin hangi Ordu ilçesiyle ilgili olduğu ve yerel mi ulusal mı olduğu.
// Testleri: test/locality.test.js
import { fold } from './category.js';

/** Ordu'nun 19 ilçesi: kısa ad (bildirim konusu ve veritabanı değeri) → görünen ad */
export const DISTRICTS = {
  altinordu: 'Altınordu',
  akkus: 'Akkuş',
  aybasti: 'Aybastı',
  camas: 'Çamaş',
  catalpinar: 'Çatalpınar',
  caybasi: 'Çaybaşı',
  fatsa: 'Fatsa',
  golkoy: 'Gölköy',
  gulyali: 'Gülyalı',
  gurgentepe: 'Gürgentepe',
  ikizce: 'İkizce',
  kabaduz: 'Kabadüz',
  kabatas: 'Kabataş',
  korgan: 'Korgan',
  kumru: 'Kumru',
  mesudiye: 'Mesudiye',
  persembe: 'Perşembe',
  ulubey: 'Ulubey',
  unye: 'Ünye',
};

const MONTHS = 'ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik';
// Gün adı olarak "Perşembe" (Thursday) ilçe sayılmaz
const PERSEMBE_DAY = new RegExp(`(\\b(${MONTHS}) persembe|\\b(bu|her|gelecek|onumuzdeki|gecen|ilk|son) persembe|persembe (gunu|aksami|sabahi|gecesi|ogle|saat|ile|ve cuma|cuma))`);

const DISTRICT_RE = Object.fromEntries(Object.keys(DISTRICTS).map((k) => [k, new RegExp(`\\b${k}\\b`)]));

/** Metinde geçen ilçeler (kısa adlarıyla) */
export function districtsIn(text) {
  const t = fold(text);
  const out = [];
  for (const [k, re] of Object.entries(DISTRICT_RE)) {
    if (!re.test(t)) continue;
    if (k === 'persembe' && PERSEMBE_DAY.test(t) && !/\bpersembe (ilce|belediye|kaymakam|limani|yason|caka)/.test(t)) continue;
    if (k === 'kabatas' && /\bistanbul\b|\bbesiktas\b|tramvay|vapur/.test(t)) continue;
    if (k === 'altinordu' && /\bizmir\b|altinordu fk|altinordu futbol/.test(t)) continue;
    out.push(k);
  }
  return out;
}

// Ordu dışındaki iller (haberde yalnızca bunlar geçiyor ve Ordu izi yoksa haber ulusaldır)
const OTHER_PROVINCES = [
  'adana', 'adiyaman', 'afyon', 'agri', 'aksaray', 'amasya', 'ankara', 'antalya', 'ardahan', 'artvin', 'aydin', 'balikesir',
  'bartin', 'batman', 'bayburt', 'bilecik', 'bingol', 'bitlis', 'bolu', 'burdur', 'bursa', 'canakkale', 'cankiri', 'corum',
  'denizli', 'diyarbakir', 'duzce', 'edirne', 'elazig', 'erzincan', 'erzurum', 'eskisehir', 'gaziantep', 'giresun',
  'gumushane', 'hakkari', 'hatay', 'igdir', 'isparta', 'istanbul', 'izmir', 'kahramanmaras', 'karabuk', 'karaman', 'kars',
  'kastamonu', 'kayseri', 'kilis', 'kirikkale', 'kirklareli', 'kirsehir', 'kocaeli', 'konya', 'kutahya', 'malatya', 'manisa',
  'mardin', 'mersin', 'mugla', 'mus', 'nevsehir', 'nigde', 'osmaniye', 'rize', 'sakarya', 'samsun', 'siirt', 'sinop',
  'sivas', 'sanliurfa', 'sirnak', 'tekirdag', 'tokat', 'trabzon', 'tunceli', 'usak', 'van', 'yalova', 'yozgat', 'zonguldak',
  'gazze', 'israil', 'ukrayna', 'rusya', 'abd', 'almanya', 'suriye', 'iran',
];
const OTHER_RE = new RegExp(`\\b(${OTHER_PROVINCES.join('|')})`);
// Ulusal gündem işaretleri: büyük kulüpler ve ulusal ligler (Ordu takımları hariç)
const NATIONAL_RE = /\b(super lig|trendyol|fenerbahce|galatasaray|besiktas|trabzonspor|milli takim|nba|sampiyonlar ligi|uefa)\b/;
const NATIONAL_LABELS = /^(turkiye|dunya|ulusal|yurt|dis haber|politika turkiye)/;
// Ordu izleri: il adı, ilçeler, Ordu'ya özgü yer ve kurumlar
const ORDU_RE = /\b(ordu|orduspor|52 orduspor|ordulu|boztepe|ordu giresun|ogu\b|ordu universitesi|altinordu|persembe yaylasi|cambasi|yason|caka|akkus)/;

/**
 * @returns {{ ilceler: string[], yerel: boolean }}
 *   ilceler: haberle ilgili ilçeler (metinde geçen; yoksa kaynağın ilçesi)
 *   yerel: Ordu ile ilgili mi (ulusal ise false; emin değilsek true — yerel haber kaybolmasın)
 */
export function locality({ title = '', summary = '', labels = [], sourceDistrict = null }) {
  const text = `${title} ${summary}`;
  const found = districtsIn(text);
  const ilceler = found.length ? found : sourceDistrict ? [sourceDistrict] : [];
  const t = fold(text);
  const ordu = found.length > 0 || ORDU_RE.test(t);
  if (ordu) return { ilceler, yerel: true };
  const lab = labels.map(fold).some((l) => NATIONAL_LABELS.test(l));
  const ft = fold(title);
  // İlçe kaynağında "Ankara'da" çoğunlukla yerel yöneticinin ziyaretidir; tek başına ulusal saymaya yetmez
  const otherPlace = sourceDistrict ? new RegExp(OTHER_RE.source.replace('ankara|', '')).test(ft) : OTHER_RE.test(ft);
  const other = otherPlace || NATIONAL_RE.test(ft);
  return { ilceler, yerel: !(lab || other) };
}
