// Web sürümü ortak parçalar: Firebase bağlantısı, yardımcılar, sabitler
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore/lite';
import config from './firebase-config.json';

export const app = initializeApp(config);
export const db = getFirestore(app, 'haber');

export const CATEGORIES = ['Gündem', 'Asayiş', 'Spor', 'Ekonomi', 'Siyaset', 'Eğitim', 'Sağlık', 'Kültür-Sanat', 'Vefat'];
export const DISTRICTS = {
  altinordu: 'Altınordu', akkus: 'Akkuş', aybasti: 'Aybastı', camas: 'Çamaş', catalpinar: 'Çatalpınar', caybasi: 'Çaybaşı',
  fatsa: 'Fatsa', golkoy: 'Gölköy', gulyali: 'Gülyalı', gurgentepe: 'Gürgentepe', ikizce: 'İkizce', kabaduz: 'Kabadüz',
  kabatas: 'Kabataş', korgan: 'Korgan', kumru: 'Kumru', mesudiye: 'Mesudiye', persembe: 'Perşembe', ulubey: 'Ulubey', unye: 'Ünye',
};
export const DISTRICT_LIST = Object.entries(DISTRICTS)
  .map(([id, name]) => ({ id, name }))
  .sort((a, b) => a.name.localeCompare(b.name, 'tr'));

/** HTML'e güvenle yazmak için kaçış */
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const fold = (s) =>
  String(s ?? '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i');

const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export function timeAgo(d) {
  const t = d instanceof Date ? d : d?.toDate ? d.toDate() : new Date(d);
  const s = Math.max(0, (Date.now() - t.getTime()) / 1000);
  if (s < 60) return 'az önce';
  if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} sa önce`;
  if (s < 172800) return 'dün';
  if (s < 604800) return `${Math.floor(s / 86400)} gün önce`;
  return `${t.getDate()} ${MONTHS[t.getMonth()]}`;
}

export const $ = (sel, root = document) => root.querySelector(sel);

/** Firebase hatasını okunur Türkçe metne çevirir */
export function errText(e) {
  const m = String(e?.message ?? e);
  if (/permission|yetki/i.test(m)) return m.replace(/^.*?:\s*/, '') || 'Bu işlem için yetkin yok.';
  if (/network|offline|unavailable/i.test(m)) return 'İnternet bağlantını kontrol et.';
  if (/popup-closed|cancelled/i.test(m)) return '';
  return m.replace(/^Firebase:\s*/, '');
}
