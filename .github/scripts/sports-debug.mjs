// TFF ayrıştırıcısını canlı sayfalarda dener (salt okunur)
import { LEAGUES, parseGroups, parseStandings } from '../../functions/sports.js';
const get = async (u) => new TextDecoder('windows-1254').decode(await (await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' } })).arrayBuffer());
for (const lg of LEAGUES) {
  const html = await get(`https://www.tff.org/Default.aspx?pageID=${lg.pageId}`);
  const groups = parseGroups(html, lg.pageId);
  console.log(lg.name, 'gruplar:', JSON.stringify(groups));
  const rows = parseStandings(html);
  console.log('  varsayılan sayfa satır:', rows.length, rows.slice(0, 3).map((r) => `${r.pos}.${r.team} O${r.o} P${r.p}`).join(' / '), 'ordu:', rows.filter((r) => r.ordu).map((r) => r.team).join(','));
  for (const g of groups) {
    const h = await get(`https://www.tff.org/Default.aspx?pageID=${lg.pageId}&grupID=${g.id}`);
    const r = parseStandings(h);
    console.log(`  grup ${g.name}: satır ${r.length}, ordu: ${r.filter((x) => x.ordu).map((x) => `${x.pos}.${x.team}`).join(',')}`);
  }
}
