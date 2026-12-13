import { test } from 'node:test';
import assert from 'node:assert/strict';
import { districtsIn, locality } from '../locality.js';

test('ilçe adları ekleriyle bulunur', () => {
  assert.deepEqual(districtsIn('Ünye’de Oto Galericiler Sitesi için hedef Haziran 2027'), ['unye']);
  assert.deepEqual(districtsIn('Fatsa Belediyespor Karabük’ten eli boş döndü'), ['fatsa']);
  assert.deepEqual(districtsIn('Ordu’da Korkutan Yangın! Kabadüz’de Bir Ev Alevlere Teslim Oldu'), ['kabaduz']);
  assert.deepEqual(districtsIn('Gölköy ve Korgan’da kar yağışı'), ['golkoy', 'korgan']);
});

test('Perşembe gün adı ilçe sayılmaz', () => {
  assert.deepEqual(districtsIn('Toplantı 18 Aralık Perşembe günü yapılacak'), []);
  assert.deepEqual(districtsIn('Bu Perşembe meclis toplanıyor'), []);
  assert.deepEqual(districtsIn('Perşembe’de balıkçı barınağı yenileniyor'), ['persembe']);
  assert.deepEqual(districtsIn('Perşembe Belediyesi 18 Aralık Perşembe günü konser veriyor'), ['persembe']);
});

test('İstanbul Kabataş ve İzmir Altınordu karışmaz', () => {
  assert.deepEqual(districtsIn('İstanbul Kabataş’ta vapur seferleri iptal'), []);
  assert.deepEqual(districtsIn('Altınordu FK İzmir’de kazandı'), []);
  assert.deepEqual(districtsIn('Altınordu Yeni Yıl Pazarı Kapılarını Açtı'), ['altinordu']);
});

test('kaynağın ilçesi, metinde ilçe yoksa kullanılır', () => {
  assert.deepEqual(locality({ title: 'Terziler odasından tepki var', sourceDistrict: 'unye' }).ilceler, ['unye']);
  assert.deepEqual(locality({ title: 'Fatsa’da kar mesaisi', sourceDistrict: 'unye' }).ilceler, ['fatsa']);
});

test('yerel ve ulusal ayrımı', () => {
  assert.equal(locality({ title: 'Balıkesir’de yağış faciası: Kerpiç ev çöktü' }).yerel, false);
  assert.equal(locality({ title: 'Trendyol Süper Lig: Fenerbahçe 1 - Trabzonspor 1' }).yerel, false);
  assert.equal(locality({ title: 'Rize’de patlamanın meydana geldiği kereste fabrikası görüntülendi' }).yerel, false);
  assert.equal(locality({ title: 'Ordu-Giresun Havalimanı’ndan Almanya’ya direkt uçuş' }).yerel, true);
  assert.equal(locality({ title: '52 Orduspor İnegöl’de kazandı' }).yerel, true);
  assert.equal(locality({ title: 'Kamu personeli olmak isteyenlere müjde: 7 bin alım' }).yerel, true, 'emin değilsek yerel');
  assert.equal(locality({ title: 'Erdoğan: Ortak bir gelecek inşa ediyoruz', labels: ['Türkiye'] }).yerel, false);
  assert.equal(locality({ title: 'Samsun’da Balkan Türkleri buluştu', summary: 'Ordulu hemşehriler de katıldı' }).yerel, true);
  assert.equal(locality({ title: 'Başkan Güler Ankara’da', sourceDistrict: 'fatsa' }).yerel, true, 'ilçe kaynağında yöneticinin Ankara ziyareti');
  assert.equal(locality({ title: 'Ankara’da büyük miting yapıldı' }).yerel, false);
});
