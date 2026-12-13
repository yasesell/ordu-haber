/** Ordu'nun 19 ilçesi. Anahtarlar sunucudaki `ilceler` alanı ve bildirim konularıyla aynıdır (functions/locality.js). */
export const DISTRICTS: Record<string, string> = {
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

/** Alfabetik (Türkçe) sıralı liste */
export const DISTRICT_LIST = Object.entries(DISTRICTS)
  .map(([id, name]) => ({ id, name }))
  .sort((a, b) => a.name.localeCompare(b.name, 'tr'));

/** İlçe merkezlerinin koordinatları (hava durumu ve namaz vakitleri için) */
export const DISTRICT_COORDS: Record<string, [number, number]> = {
  altinordu: [40.9839, 37.8764],
  akkus: [40.7925, 36.9739],
  aybasti: [40.6867, 37.3994],
  camas: [40.9014, 37.5289],
  catalpinar: [40.8792, 37.4517],
  caybasi: [41.0183, 37.1081],
  fatsa: [41.0306, 37.5014],
  golkoy: [40.6878, 37.6214],
  gulyali: [40.9653, 38.0619],
  gurgentepe: [40.7939, 37.6058],
  ikizce: [41.0547, 37.0778],
  kabaduz: [40.8569, 37.8889],
  kabatas: [40.7461, 37.4458],
  korgan: [40.8231, 37.3439],
  kumru: [40.8742, 37.2633],
  mesudiye: [40.4625, 37.7708],
  persembe: [41.0656, 37.7714],
  ulubey: [40.8697, 37.7556],
  unye: [41.1272, 37.2878],
};
