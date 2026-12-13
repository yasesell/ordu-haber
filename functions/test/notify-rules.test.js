import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inQuiet, istParts, matchRule } from '../notify-rules.js';

const S = { keywords: ['son dakika', 'flaş', 'acı haber', 'acil'], categories: [], sources: [], quietStart: 23, quietEnd: 7 };

test('sessiz saat gece yarısını aşar', () => {
  assert.equal(inQuiet(23, S), true);
  assert.equal(inQuiet(2, S), true);
  assert.equal(inQuiet(6, S), true);
  assert.equal(inQuiet(7, S), false);
  assert.equal(inQuiet(15, S), false);
  assert.equal(inQuiet(13, { quietStart: 12, quietEnd: 14 }), true);
  assert.equal(inQuiet(3, { quietStart: 0, quietEnd: 0 }), false);
});

test('İstanbul saati (UTC+3)', () => {
  assert.deepEqual(istParts(new Date('2026-12-13T21:30:00Z')), { day: '2026-12-14', hour: 0 });
  assert.deepEqual(istParts(new Date('2026-12-13T09:05:00Z')), { day: '2026-12-13', hour: 12 });
});

test('anahtar kelime: harf ve büyük/küçük farkı gözetmez', () => {
  assert.equal(matchRule({ title: 'SON DAKİKA: Ünye’de deprem' }, S), '"son dakika"');
  assert.equal(matchRule({ title: 'Flas gelişme! Belediye başkanı istifa etti' }, S), '"flaş"');
  assert.equal(matchRule({ title: 'Acil kan aranıyor' }, S), '"acil"');
});

test('kelime ortasında eşleşmez', () => {
  assert.equal(matchRule({ title: 'Kaçakçılık operasyonu' }, { ...S, keywords: ['acil'] }), null);
  assert.equal(matchRule({ title: 'Saygılı ve özenli' }, { ...S, keywords: ['son'] }), null);
});

test('kategori ve kaynak süzgeci', () => {
  assert.equal(matchRule({ title: 'Maç sonucu', category: 'Spor' }, { ...S, categories: ['Spor'] }), 'Spor');
  assert.equal(matchRule({ title: 'Son dakika', sourceId: 'orducu' }, { ...S, sources: ['ordugazete'] }), null);
  assert.equal(matchRule({ title: 'Son dakika', sourceId: 'ordugazete' }, { ...S, sources: ['ordugazete'] }), '"son dakika"');
});
