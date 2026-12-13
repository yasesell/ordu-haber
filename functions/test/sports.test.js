import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOrduTeam, parseGroups, parseStandings, prettyTeam } from '../sports.js';

const row = (pos, team, nums) =>
  `<tr><td class="x"><a href="/Default.aspx?pageID=28&kulupId=1">${pos}.${team}</a></td>${nums.map((n) => `<td>${n}</td>`).join('')}</tr>`;
const HTML = `<table>${row(1, 'FATSA BELEDİYESPOR', [16, 9, 4, 3, 26, 13, 13, 31])}${row(6, 'ORDUSPOR 1967 A.Ş.', [16, 6, 6, 4, 24, 20, 4, 24])}
<tr><td>1. Devre</td><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6</td><td>7</td><td>8</td></tr>
${row(7, 'PAZARSPOR', [16, 6, 5, 5, 20, 18, 2, 23])}</table>
<a href="Default.aspx?pageID=976&grupID=3541#grp"><span class="g">Beyaz</span></a><a href="Default.aspx?pageID=976&amp;grupID=3542#grp">Kırmızı</a>`;

test('puan cetveli satırları', () => {
  const r = parseStandings(HTML);
  assert.equal(r.length, 3);
  assert.deepEqual(r[0], { pos: 1, team: 'FATSA BELEDİYESPOR', o: 16, g: 9, b: 4, m: 3, a: 26, y: 13, av: 13, p: 31, ordu: true });
  assert.equal(r[2].ordu, false);
});

test('grup bağlantıları', () => {
  assert.deepEqual(parseGroups(HTML, 976), [
    { id: '3541', name: 'Beyaz' },
    { id: '3542', name: 'Kırmızı' },
  ]);
});

test('Ordu takımları ve kısa adlar', () => {
  assert.equal(isOrduTeam('52 ORDUSPOR FK'), true);
  assert.equal(isOrduTeam('ÜNYE 1957 SPOR'), true);
  assert.equal(isOrduTeam('SAKARYASPOR A.Ş.'), false);
  assert.equal(prettyTeam('ORDUSPOR 1967 A.Ş.'), 'Orduspor 1967');
  assert.equal(prettyTeam('52 ORDUSPOR FK'), '52 Orduspor FK');
  assert.equal(prettyTeam('ERZİNCAN FUTBOL YATIRIMLARI A.Ş.'), 'Erzincan');
});
