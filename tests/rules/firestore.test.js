// Firestore güvenlik kuralları testleri. Firebase emülatöründe çalışır:
//   npx firebase-tools emulators:exec --only firestore --project demo-orduhaber "npm --prefix tests/rules test"
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-orduhaber',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'articles/visible1'), { title: 'Görünür', visible: true });
    await setDoc(doc(db, 'articles/hidden1'), { title: 'Gizli', visible: false });
    await setDoc(doc(db, 'sources/aktif'), { name: 'Aktif', active: true });
    await setDoc(doc(db, 'sources/pasif'), { name: 'Pasif', active: false });
    await setDoc(doc(db, 'admins/yonetici'), { email: 'y@ornek.com', role: 'admin' });
    await setDoc(doc(db, 'users/ali/bookmarks/visible1'), { article: { id: 'visible1' }, createdAt: new Date() });
    await setDoc(doc(db, 'config/notify'), { autoEnabled: true });
    await setDoc(doc(db, 'auditLog/x'), { action: 'source.add' });
    await setDoc(doc(db, 'services/today'), { kesintiler: [] });
    await setDoc(doc(db, 'tips/t1'), { uid: 'ali', title: 'İhbar', status: 'pending' });
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const user = (uid) => env.authenticatedContext(uid).firestore();

test('herkes görünür haberi okur, gizliyi okuyamaz', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'articles/visible1')));
  await assertFails(getDoc(doc(anon(), 'articles/hidden1')));
  await assertFails(getDoc(doc(user('ali'), 'articles/hidden1')));
});

test('yönetici gizli haberi okur ama uygulamadan yazamaz', async () => {
  await assertSucceeds(getDoc(doc(user('yonetici'), 'articles/hidden1')));
  await assertFails(updateDoc(doc(user('yonetici'), 'articles/visible1'), { title: 'x' }));
  await assertFails(setDoc(doc(anon(), 'articles/yeni'), { title: 'x', visible: true }));
});

test('kaynaklar: aktif olan herkese açık, değişiklik yalnızca sunucudan', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'sources/aktif')));
  await assertFails(getDoc(doc(anon(), 'sources/pasif')));
  await assertSucceeds(getDoc(doc(user('yonetici'), 'sources/pasif')));
  await assertFails(updateDoc(doc(user('yonetici'), 'sources/aktif'), { active: false }));
  await assertFails(deleteDoc(doc(user('yonetici'), 'sources/aktif')));
});

test('kaydedilenler yalnızca sahibine açık', async () => {
  await assertSucceeds(getDoc(doc(user('ali'), 'users/ali/bookmarks/visible1')));
  await assertFails(getDoc(doc(user('veli'), 'users/ali/bookmarks/visible1')));
  await assertSucceeds(setDoc(doc(user('ali'), 'users/ali/bookmarks/b2'), { article: { id: 'b2' }, createdAt: new Date() }));
  await assertFails(setDoc(doc(user('ali'), 'users/ali/bookmarks/b3'), { article: { id: 'b3' }, createdAt: new Date(), fazla: 1 }));
  await assertFails(setDoc(doc(user('veli'), 'users/ali/bookmarks/b4'), { article: { id: 'b4' }, createdAt: new Date() }));
});

test('yönetici listesi ve sunucu koleksiyonları kapalı', async () => {
  await assertFails(getDoc(doc(user('ali'), 'admins/yonetici')));
  await assertSucceeds(getDoc(doc(user('yonetici'), 'admins/yonetici')));
  await assertFails(setDoc(doc(user('ali'), 'admins/ali'), { role: 'admin' }));
  await assertFails(getDoc(doc(user('yonetici'), 'config/notify')));
  await assertFails(getDoc(doc(user('yonetici'), 'auditLog/x')));
});

test('bugün kartları herkese açık, yazma kapalı', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'services/today')));
  await assertFails(setDoc(doc(user('yonetici'), 'services/today'), { kesintiler: [] }));
});

test('okur ihbarları uygulamadan okunamaz ve yazılamaz (yalnızca sunucu)', async () => {
  await assertFails(getDoc(doc(user('ali'), 'tips/t1')));
  await assertFails(getDoc(doc(user('yonetici'), 'tips/t1')));
  await assertFails(setDoc(doc(user('ali'), 'tips/t2'), { uid: 'ali', title: 'x' }));
});
