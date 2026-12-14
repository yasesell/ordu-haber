import test from 'node:test';
import assert from 'node:assert/strict';
import { activeAds, pickBulletin, safeAdUrl } from '../digest.js';

const a = (id, sourceId, publishedAt, extra = {}) => ({ id, sourceId, publishedAt, ...extra });

test('bülten: manşet ve son dakika önce, sonra kaynaklar sırayla', () => {
  const list = [a('1', 'x', 10), a('2', 'x', 9), a('3', 'x', 8), a('4', 'y', 7), a('5', 'z', 6, { notified: true }), a('6', 'y', 5, { pinned: true })];
  assert.deepEqual(pickBulletin(list, 5).map((r) => r.id), ['6', '5', '1', '4', '2']);
});

test('bülten: az haberde hepsi', () => {
  assert.equal(pickBulletin([a('1', 'x', 1)], 5).length, 1);
});

test('reklam: tarih ve durum süzülür', () => {
  const ads = [
    { id: 'a', active: true, start: '2026-12-01', end: '2026-12-31', imageUrl: 'i', url: 'https://x.com' },
    { id: 'b', active: false, imageUrl: 'i', url: 'https://x.com' },
    { id: 'c', active: true, start: '2027-01-01', imageUrl: 'i', url: 'https://x.com' },
    { id: 'd', active: true, end: '2026-12-10', text: 't', url: 'https://x.com' },
  ];
  assert.deepEqual(activeAds(ads, '2026-12-14').map((x) => x.id), ['a']);
});

test('reklam bağlantısı güvenli', () => {
  assert.equal(safeAdUrl('http://x.com'), null);
  assert.equal(safeAdUrl('javascript:alert(1)'), null);
  assert.equal(safeAdUrl('tel:+90 452 123 45 67'), 'tel:+904521234567');
  assert.equal(safeAdUrl('https://wa.me/905551112233'), 'https://wa.me/905551112233');
});

test('bülten: ilçe adı geçen haberler öne', () => {
  const list = [a('1', 'x', 10, { local: false }), a('2', 'y', 9, { local: true }), a('3', 'z', 8, { local: true })];
  assert.deepEqual(pickBulletin(list, 2).map((r) => r.id), ['2', '3']);
});
