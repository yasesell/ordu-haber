import test from 'node:test';
import assert from 'node:assert/strict';
import { keywords, queryKey, words } from '../search.js';

test('Türkçe karakterler katlanır, kısa ve bağlaç kelimeler atlanır', () => {
  assert.deepEqual(words('Ünye ve Fatsa’da Su Kesintisi'), ['unye', 'fatsa', 'kesintisi']);
});

test('ekli kelime kökünün önekiyle bulunur', () => {
  const kw = keywords('Altınordu Belediyesi yeni otobüs aldı', null);
  assert.ok(kw.includes(queryKey('belediye')));
  assert.ok(kw.includes(queryKey('otobüsler')));
  assert.ok(kw.includes(queryKey('ALTINORDU')));
});

test('sorgu anahtarı en uzun kelimeden alınır', () => {
  assert.equal(queryKey('su kesintisi ünye'), 'kesin');
  assert.equal(queryKey('ve'), null);
});

test('anahtar sayısı sınırlı', () => {
  const long = Array.from({ length: 200 }, (_, i) => `kelime${i}abc`).join(' ');
  assert.ok(keywords(long, long).length <= 300);
});
