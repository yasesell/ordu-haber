// Haber kategorisi tahmini.
// Kaynağın kendi kategori etiketi, başlık, özet ve bağlantı adresi puanlanır; en yüksek puanlı kategori kazanır.
// Kelimeler Türkçe harflerden arındırılıp (ç→c, ğ→g, ı→i…) kelime sınırıyla aranır: "kaza" artık "kazandı"yı,
// "lig" artık "sağlığı"nı yakalamaz.

export const CATEGORIES = ['Gündem', 'Asayiş', 'Spor', 'Ekonomi', 'Siyaset', 'Eğitim', 'Sağlık', 'Kültür-Sanat', 'Vefat'];

export const fold = (s) =>
  String(s ?? '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[âà]/g, 'a')
    .replace(/[îì]/g, 'i')
    .replace(/[ûù]/g, 'u')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Her kalıp kelime başında aranır; sonundaki ek serbesttir, yalnızca (?!…) ile yasaklanan devamlar dışlanır.
const RULES = {
  Asayiş: [
    'polis', 'jandarma', 'kaza(?!n|nc)', 'cinayet', 'yangin', 'adliye', 'mahkeme', 'tutuklan', 'gozalti', 'supheli',
    'operasyon', 'uyusturucu', 'bica[kg]', 'silahl', 'darp', 'hirsiz', 'dolandiric', 'kacakcil', 'firari', 'cezaevi',
    'olu bulundu', 'kayip', 'kayb(?!et)', 'arama kurtarma', 'afad', 'sel(?!am|f|im|ef|ec|en|cuk)', 'heyelan', 'deprem', 'yaralandi',
    'devrildi', 'carpisti', 'sarampol', 'asayis', 'cansiz beden', 'olu olarak', 'intihar', 'bogul',
  ],
  Spor: [
    '[a-z]*spor(?!t)', 'futbol', 'basketbol', 'voleybol', 'hentbol', 'mac(?!er|ar)', 'gol(?!ge|ko|cuk|et|un|u\\b)',
    'lig\\b', 'ligi', 'liginde', 'ligde', 'super lig', 'antrenman', 'teknik direktor', 'transfer', 'sampiyon',
    'deplasman', 'puan durumu', 'hakem', 'kulu[pb] baskan', 'atlet', 'gures', 'milli takim', 'turnuva',
  ],
  Ekonomi: [
    'ekonomi', 'findik', 'esnaf', 'ticaret', 'tarim', 'borsa', 'altin\\b', 'altin fiyat', 'gram altin', 'ceyrek', 'cumhuriyet altin', 'dolar', 'euro', 'zam\\b', 'zamli',
    'zammi', 'fiyat', 'ihracat', 'ithalat', 'kredi', 'maas', 'emekli', 'asgari ucret', 'enflasyon', 'vergi', 'sanayi',
    'yatirim', 'is dunyas', 'kooperatif', 'ziraat', 'ciftci', 'hasat', 'ihale', 'istihdam', 'kamu personeli',
  ],
  Siyaset: [
    'siyaset', 'politika', 'secim', 'milletvekili', 'chp', 'ak parti', 'akp', 'mhp', 'iyi parti', 'saadet', 'dem parti',
    'yeniden refah', 'zafer partisi', 'bbp', 'deva', 'gelecek partisi', 'meclis', 'tbmm', 'genel baskan', 'il baskani',
    'ilce baskani', 'kongre', 'delege', 'aday', 'muhalefet', 'iktidar', 'cumhurbaskan',
  ],
  Eğitim: [
    'egitim', 'okul', 'ogrenci', 'ogretmen', 'universite', 'lise', 'meb\\b', 'sinav', 'karne', 'yks', 'lgs', 'kpss',
    'akademi', 'rektor', 'mezun', 'burs',
  ],
  Sağlık: [
    'sagli[kg]', 'hastane', 'doktor', 'hekim', 'ameliyat', 'asi\\b', 'asilama', 'hasta(?!l)', 'hastali[kg]', 'tedavi',
    'ambulans', 'acil servis', 'eczane', 'kanser', 'grip', 'virus', 'salgin', 'diyaliz', 'organ bagis',
  ],
  'Kültür-Sanat': [
    'kultur', 'sanat', 'festival', 'konser', 'sergi', 'tiyatro', 'etkinli[kg]', 'turizm', 'yayla', 'muze', 'kita[pb]',
    'sinema', 'film', 'muzi[kg]', 'sanatci', 'sair', 'gelene[kg]', 'sempozyum', 'calistay', 'magazin', 'yasam',
  ],
  Vefat: [
    'vefat', 'taziye', 'son yolculuguna', 'topraga verildi', 'cenaze', 'bas sagligi', 'hayatini kaybetti', 'olum ilan',
    'rahmetli', 'defnedildi',
  ],
};

const COMPILED = Object.fromEntries(Object.entries(RULES).map(([k, list]) => [k, list.map((p) => new RegExp(`\\b${p}`))]));

// Kaynağın kendi etiketlerinden doğrudan eşleme (ör. "Spor", "3. Sayfa", "Yaşam")
const LABELS = [
  [/^(asayis|3 sayfa|ucuncu sayfa|polis adliye|olay)/, 'Asayiş'],
  [/^spor/, 'Spor'],
  [/^(ekonomi|is dunyasi|tarim|findik)/, 'Ekonomi'],
  [/^(siyaset|politika)/, 'Siyaset'],
  [/^egitim/, 'Eğitim'],
  [/^saglik/, 'Sağlık'],
  [/^(kultur|sanat|magazin|yasam|turizm)/, 'Kültür-Sanat'],
  [/^(vefat|taziye|olum)/, 'Vefat'],
];

const count = (text, res) => res.reduce((n, re) => n + (re.test(text) ? 1 : 0), 0);

/**
 * @param {{ labels?: string[], title?: string, summary?: string, link?: string }} a
 * @returns {string} kategori
 */
export function classify(a) {
  return pick(scores(a));
}

/** Kategori puanları (test ve inceleme için) */
export function scores({ labels = [], title = '', summary = '', link = '' }) {
  const score = Object.fromEntries(Object.keys(RULES).map((k) => [k, 0]));
  for (const raw of labels) {
    const l = fold(raw);
    // Kaynağın etiketi güçlü ama mutlak değil: başlık ve özetteki açık ipuçları onu geçebilir
    for (const [re, cat] of LABELS) if (re.test(l)) score[cat] += 3;
  }
  const t = fold(title);
  const s = fold(summary);
  let path = '';
  try {
    path = fold(decodeURIComponent(new URL(link).pathname));
  } catch {
    /* bağlantı yoksa yalnızca metin */
  }
  for (const [cat, res] of Object.entries(COMPILED)) {
    score[cat] += 3 * count(t, res) + count(s, res) + 0.5 * count(path, res);
  }
  // Kazada ölüm Asayiş'tir, vefat değil
  if (score.Vefat && score.Asayiş >= 3) score.Vefat = 0;
  return score;
}

function pick(score) {
  // Başlıkta ölüm haberi varsa kişinin mesleği (öğretmen, doktor) kategoriyi belirlemez
  if (score.Vefat >= 3) return 'Vefat';
  let best = 'Gündem';
  let top = 1.5; // zayıf tek bir ipucu (yalnızca özette/adreste geçen kelime) kategori belirlemeye yetmez
  for (const cat of Object.keys(RULES)) {
    if (score[cat] > top) {
      top = score[cat];
      best = cat;
    }
  }
  return best;
}

// İhale, satış ve kurum ilanları: haber değil, akışta gizlenir (yönetici panelden gösterebilir)
const AD_RE = /\b(ihale ilani|hizmet alim isi|mal alim isi|yapim isi ihale|satis ilani|icra|kiraya verilecek|kiralama hizmet|ilan olunur|duyuru ilani|resmi ilan|basin ilan|ilan no)\b/;
export const isNotice = (title) => AD_RE.test(fold(title));
