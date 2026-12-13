import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, fold } from '../category.js';

const t = (title, extra = {}) => classify({ title, ...extra });

test('Türkçe harfler sadeleşir', () => {
  assert.equal(fold('Sağlığı İçin Çalışıyor, Ünye’de'), 'sagligi icin calisiyor unye de');
});

test('canlı veride yanlış sınıflanan başlıklar', () => {
  assert.equal(t("52 Orduspor İnegöl'de Kazandı! Liderliğini Sürdürdü"), 'Spor');
  assert.equal(t('Şükrü Bodur Kazandıkları Maç Sonrası İsyan Etti'), 'Spor');
  assert.equal(t('Uluslararası öğrencilere ikamet izni kolaylığı: Başvurular mobilden yapılacak'), 'Eğitim');
  assert.notEqual(t('HEKİMSEN’de sürpriz istifa! Adil Kurban sessizliğini bozdu'), 'Spor');
});

test('kelime sınırı: ekler doğru yakalanır', () => {
  assert.equal(t('Fatsa’da trafik kazası: 2 yaralı'), 'Asayiş');
  assert.equal(t('Kaymakamlığı ziyaret etti'), 'Gündem');
  assert.equal(t('Altınordu Belediyesi yeni yıl pazarı açtı'), 'Gündem');
  assert.equal(t('Gram, çeyrek ve Cumhuriyet altını ne kadar?'), 'Ekonomi');
});

test('kategoriler', () => {
  assert.equal(t('Fındık Fiyatı 13 Aralık 2026 Pazar'), 'Ekonomi');
  assert.equal(t('Ordu’da Kar Tatili! 2 İlçede Okullar 1 Gün Tatil Edildi'), 'Eğitim');
  assert.equal(t('Özgür Özel’den açıklama: seçim için tarih verdi'), 'Siyaset');
  assert.equal(t('Ordu’da Korkutan Yangın! Kabadüz’de Bir Ev Alevlere Teslim Oldu'), 'Asayiş');
  assert.equal(t('ÖĞRETMEN EMRAH AKYİĞİT HAYATINI KAYBETTİ'), 'Vefat');
  assert.equal(t('Gölköy’de feci kaza: sürücü hayatını kaybetti'), 'Asayiş');
  assert.equal(t('Ünye’de Rotary kulübünden dayanışma gecesi etkinliği'), 'Kültür-Sanat');
  assert.equal(t('Devlet hastanesine yeni doktor ataması'), 'Sağlık');
});

test('kaynağın kendi etiketi güçlü ipucudur', () => {
  assert.equal(classify({ labels: ['Spor'], title: 'Orduspor 1967’de futbolcular antrenmana çıkmıyor' }), 'Spor');
  assert.equal(classify({ labels: ['3. Sayfa'], title: 'Şüpheli yakalandı' }), 'Asayiş');
});

test('ipucu yoksa Gündem', () => {
  assert.equal(t('Başkan ziyaretleri sürdürüyor'), 'Gündem');
});

test('ünsüz yumuşaması (k→ğ, p→b)', () => {
  assert.equal(t('İl Sağlığı Müdürlüğü uyardı'), 'Sağlık');
  assert.equal(t('Kayıp kişi ölü bulundu'), 'Asayiş');
  assert.equal(t('Ünye’de kitabı tanıtıldı, imza günü yapıldı'), 'Kültür-Sanat');
});

test('kaynak etiketi metindeki açık ipucunu ezmez', () => {
  assert.equal(
    classify({ labels: ['Ekonomi'], title: 'Volkan Şahin’den Acı Haber! Aracının Altında Cansız Bedeni Bulundu', summary: 'AFAD ve jandarma ekiplerinin yürüttüğü arama çalışmaları sonucunda' }),
    'Asayiş',
  );
});

test('ihale ve resmi ilanlar haber sayılmaz', async () => {
  const { isNotice } = await import('../category.js');
  assert.equal(isNotice('İŞ MAKİNESİ NAKİL KAMYONU (SIRTLAMA) KİRALAMA HİZMET ALIM İŞİ'), true);
  assert.equal(isNotice('Yedaş Bayram ilanı'), false);
  assert.equal(isNotice('Belediye yeni ihale yöntemini anlattı'), false);
});

test('"altında" altın değildir', () => {
  assert.notEqual(t('Aracının altında kaldı'), 'Ekonomi');
  assert.equal(t('Gram altın 3 bin lirayı aştı'), 'Ekonomi');
});
