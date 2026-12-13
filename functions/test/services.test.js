import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractPrices, isHazelnutPrice, mergeServices, outageKind } from '../services.js';

test('fındık fiyatı haberi tanınır', () => {
  assert.equal(isHazelnutPrice('Fındık Fiyatı 13 Aralık 2026 Pazar'), true);
  assert.equal(isHazelnutPrice("İşte Ordu'da 13 Ekim Pazar Fındık Fiyatı!"), true);
  assert.equal(isHazelnutPrice('Fındık bahçesinde yangın'), false);
});

test('özetten fiyat çıkar', () => {
  assert.deepEqual(extractPrices('Ordu Ticaret Borsası’nda Levant kalite fındık 245 TL, Giresun kalite 260,50 TL’den işlem gördü.'), [
    { label: 'Levant kalite fındık', tl: 245 },
    { label: 'Giresun kalite', tl: 260.5 },
  ]);
  assert.deepEqual(extractPrices('Fiyatlar henüz açıklanmadı'), []);
});

test('kesinti türü', () => {
  assert.equal(outageKind('Ordu Su Kesintisi 11 Aralık: OSKİ 4 İlçeyi Duyurdu'), 'su');
  assert.equal(outageKind('Ünye’de yarın elektrikler kesilecek'), 'elektrik');
  assert.equal(outageKind('Elektrik zammı açıklandı'), null);
  assert.equal(outageKind('Ünye’de su arıtma tesisi açıldı'), null);
});

test('bugün belgesi: en yeni fındık fiyatı ve son 7 günün kesintileri', () => {
  const now = Date.parse('2026-12-14T09:00:00Z');
  const cur = { findik: { id: 'eski', title: 'Fındık Fiyatı 12 Aralık', at: now - 86_400_000 }, kesintiler: [{ id: 'cok-eski', title: 'Su kesintisi', kind: 'su', at: now - 9 * 86_400_000 }] };
  const r = mergeServices(cur, [
    { id: 'f13', title: 'Fındık Fiyatı 13 Aralık 2026 Pazar', summary: 'Giresun kalite 260 TL', sourceId: 'ordugazete', publishedAt: now - 3_600_000 },
    { id: 's1', title: 'Ünye’de yarın sular kesilecek', sourceId: 'unyenet', ilceler: ['unye'], publishedAt: now - 7_200_000 },
    { id: 'x', title: 'Belediye meclisi toplandı', sourceId: 'orducu', publishedAt: now },
  ], now);
  assert.equal(r.findik.id, 'f13');
  assert.deepEqual(r.findik.prices, [{ label: 'Giresun kalite', tl: 260 }]);
  assert.deepEqual(r.kesintiler.map((k) => k.id), ['s1']);
  assert.equal(mergeServices(r, [], now), null, 'değişiklik yoksa yazma');
});
