import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakingCondition, catTopic } from '../topics.js';

test('kategori konusu adı', () => {
  assert.equal(catTopic('Kültür-Sanat'), 'sd-kat-kultur-sanat');
  assert.equal(catTopic('Asayiş'), 'sd-kat-asayis');
});

test('son dakika koşulu ilçe ve kategoriye göre', () => {
  assert.equal(breakingCondition({ ilceler: ['unye'], category: 'Asayiş' }), "('sd-tum' in topics || 'sd-ilce-unye' in topics) && 'sd-kat-asayis' in topics");
  assert.equal(breakingCondition({ category: 'Spor' }), "('sd-tum' in topics) && 'sd-kat-spor' in topics");
});

test('en fazla 5 konu', () => {
  const c = breakingCondition({ ilceler: ['a', 'b', 'c', 'd', 'e'], category: 'Spor' });
  assert.equal((c.match(/in topics/g) ?? []).length, 5);
});
