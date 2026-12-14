import test from 'node:test';
import assert from 'node:assert/strict';
import { kickoffMs, parseWeekMatches, parseWeekNo } from '../sports.js';

const row = (n, d, t, home, mac, skor, away) =>
  `<tr align="left"> <td class="altGriCizgi" style="width:170px;"> <b> <span id="x_kupaMaclari_ctl0${n}_lblTarih">${d}</span>&nbsp;<span id="x_kupaMaclari_ctl0${n}_lbSaat">${t}</span> </b> </td> <td class="altGriCizgi" align="right"> <a id="x_kupaMaclari_ctl0${n}_lblTakim1" href="Default.aspx?pageID=28&amp;kulupID=1">${home}</a> </td> <td class="altGriCizgi" align="center" style="white-space:nowrap;"> <a id="x_kupaMaclari_ctl0${n}_lblSkor" href="Default.aspx?pageID=29&amp;macId=${mac}" style="font-weight:bold;">${skor}</a> </td> <td class="altGriCizgi" align="left"> <a id="x_kupaMaclari_ctl0${n}_lblTakim2" href="Default.aspx?pageID=28&amp;kulupID=2">${away}</a> </td></tr>`;

const html = `<a id="x_kupaMaclari_ctl01_maclarBaslik">Kırmızı (16.hafta)</a>` +
  row(1, '12.12.2026', '13:00', 'FETHİYESPOR', '318600', '0-3', '52 ORDUSPOR FK') +
  row(2, '20.12.2026', '14:30', '52 ORDUSPOR FK', '318700', '', 'MKE ANKARAGÜCÜ') +
  row(3, '12.12.2026', '13:00', 'SOMASPOR', '318524', '0-3', 'MENEMEN FUTBOL KULÜBÜ');

test('haftanın maçları okunur; Ordu takımları işaretlenir', () => {
  const ms = parseWeekMatches(html);
  assert.equal(ms.length, 3);
  assert.deepEqual(ms[0], { id: '318600', date: '2026-12-12', time: '13:00', home: 'FETHİYESPOR', away: '52 ORDUSPOR FK', score: [0, 3], ordu: true });
  assert.equal(ms[1].score, null);
  assert.equal(ms[1].ordu, true);
  assert.equal(ms[2].ordu, false);
});

test('hafta numarası ve başlama anı', () => {
  assert.equal(parseWeekNo(html), 16);
  assert.equal(new Date(kickoffMs({ date: '2026-12-20', time: '14:30' })).toISOString(), '2026-12-20T11:30:00.000Z');
});
