// Yalnızca panel: oturum ve sunucu fonksiyonları (okuyucu sayfası bunları yüklemez)
import { getAuth } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from './common.js';

export const auth = getAuth(app);
const fns = getFunctions(app, 'europe-west3');
export const call = async (name, data = {}) => (await httpsCallable(fns, name, { timeout: 120_000 })(data)).data;
