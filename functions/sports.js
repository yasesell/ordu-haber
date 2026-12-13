// Yerel spor: Ordu takımlarının TFF puan durumları (tff.org resmi puan cetvelleri). Testleri: test/sports.test.js

export const LEAGUES = [
  { id: 'lig2', name: 'Nesine 2. Lig', pageId: 976 },
  { id: 'lig3', name: 'Nesine 3. Lig', pageId: 971 },
];

// Ordu takımlarını tanıyan kalıp (TFF adları büyük harfle yazar)
const ORDU_TEAM = /ORDU|FATSA|ÜNYE|UNYE|PERŞEMBE|KORGAN|KUMRU|GÖLKÖY|AKKUŞ|AYBASTI|MESUDİYE|ULUBEY|GÜLYALI|KABADÜZ|ÇAMAŞ|İKİZCE|ÇAYBAŞI|GÜRGENTEPE|KABATAŞ|ÇATALPINAR/;
export const isOrduTeam = (name) => ORDU_TEAM.test(String(name).toLocaleUpperCase('tr-TR'));

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/\s+/g, ' ')
    .trim();

/** Puan cetveli satırları: "1.FATSA BELEDİYESPOR | 16 | 9 | 4 | 3 | 26 | 13 | 13 | 31" (O G B M A Y AV P) */
export function parseStandings(html) {
  const rows = [];
  for (const tr of html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = (tr.match(/<td[^>]*>[\s\S]*?<\/td>/gi) ?? []).map(decode);
    // Puan satırı tam 9 hücredir (takım + O G B M A Y AV P); "1. Devre | 1 | 2 | …" hafta satırları değil
    if (cells.length !== 9 || /devre/i.test(cells[0])) continue;
    const m = cells[0].match(/^(\d{1,2})\.\s*(.+)$/);
    const nums = cells.slice(1, 9).map((c) => Number(c));
    if (!m || nums.some((n) => !Number.isInteger(n))) continue;
    const [o, g, b, mg, a, y, av, p] = nums;
    rows.push({ pos: Number(m[1]), team: m[2], o, g, b, m: mg, a, y, av, p, ordu: isOrduTeam(m[2]) });
  }
  // Aynı tablo sayfada iki kez olabilir; sıraya göre tekilleştir
  const seen = new Set();
  return rows.filter((r) => (seen.has(r.pos) ? false : (seen.add(r.pos), true)));
}

/** Sayfadaki grup bağlantıları: [{ id, name }] */
export function parseGroups(html, pageId) {
  const out = new Map();
  const re = new RegExp(`pageID=${pageId}&(?:amp;)?grupID=(\\d+)[^"]*"[^>]*>([\\s\\S]{1,200}?)</a>`, 'gi');
  let m;
  while ((m = re.exec(html))) {
    const name = decode(m[2]);
    if (!out.has(m[1]) && name.length >= 2 && name.length <= 30) out.set(m[1], name);
  }
  return [...out].map(([id, name]) => ({ id, name }));
}

/** Takım adını kısaltır: "ORDUSPOR 1967 A.Ş." → "Orduspor 1967" */
export function prettyTeam(name) {
  let n = ` ${String(name).replace(/\s+/g, ' ').trim()} `;
  for (const suffix of ['A.Ş.', 'A.S.', 'FUTBOL SPOR KULÜBÜ', 'FUTBOL KULÜBÜ SK', 'FUTBOL KULÜBÜ', 'SPOR KULÜBÜ', 'SPOR FAALİYETLERİ', 'FUTBOL YATIRIMLARI', 'FUTBOL', 'SK']) {
    n = n.split(` ${suffix} `).join(' ');
  }
  return n
    .trim()
    .toLocaleLowerCase('tr-TR')
    .split(' ')
    .map((w) => (w === 'fk' ? 'FK' : w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1)))
    .join(' ');
}
