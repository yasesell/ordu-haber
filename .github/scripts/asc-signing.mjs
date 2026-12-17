// App Store dağıtım imzası: App Store Connect API ile geçici bir dağıtım sertifikası ve App Store
// hazırlama profili oluşturur ("create"), iş bitince ikisini de siler ("cleanup").
// Kullanım:
//   node asc-signing.mjs create <csr.pem> <outDir>   → outDir/dist.cer, outDir/profile.mobileprovision, outDir/ids.json
//   node asc-signing.mjs cleanup <outDir>
// Ortam: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, BUNDLE_ID
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, BUNDLE_ID = 'com.orduhaber.app' } = process.env;
const API = 'https://api.appstoreconnect.apple.com/v1';
const b64u = (x) => Buffer.from(x).toString('base64url');

function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }));
  const body = b64u(JSON.stringify({ iss: ASC_ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' }));
  const sig = sign('sha256', Buffer.from(`${head}.${body}`), { key: createPrivateKey(readFileSync(ASC_KEY_PATH)), dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64u(sig)}`;
}

async function api(method, path, data) {
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: data ? JSON.stringify({ data }) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status}: ${text.slice(0, 600)}`);
  return text ? JSON.parse(text) : {};
}

const [cmd, a, b] = process.argv.slice(2);
if (cmd === 'create') {
  const csr = readFileSync(a, 'utf8').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const cert = await api('POST', '/certificates', { type: 'certificates', attributes: { certificateType: 'DISTRIBUTION', csrContent: csr } });
  writeFileSync(join(b, 'dist.cer'), Buffer.from(cert.data.attributes.certificateContent, 'base64'));
  const bundles = await api('GET', `/bundleIds?filter[identifier]=${encodeURIComponent(BUNDLE_ID)}&filter[platform]=IOS`);
  const bundle = bundles.data.find((x) => x.attributes.identifier === BUNDLE_ID);
  if (!bundle) throw new Error(`Paket kimliği bulunamadı: ${BUNDLE_ID}`);
  const name = `Ordu Haber App Store ${Date.now()}`;
  const profile = await api('POST', '/profiles', {
    type: 'profiles',
    attributes: { name, profileType: 'IOS_APP_STORE' },
    relationships: {
      bundleId: { data: { type: 'bundleIds', id: bundle.id } },
      certificates: { data: [{ type: 'certificates', id: cert.data.id }] },
    },
  });
  writeFileSync(join(b, 'profile.mobileprovision'), Buffer.from(profile.data.attributes.profileContent, 'base64'));
  const ids = { certId: cert.data.id, profileId: profile.data.id, profileName: name, profileUuid: profile.data.attributes.uuid };
  writeFileSync(join(b, 'ids.json'), JSON.stringify(ids));
  console.log(`Sertifika ${ids.certId}, profil ${ids.profileUuid} oluşturuldu`);
} else if (cmd === 'cleanup') {
  let ids;
  try {
    ids = JSON.parse(readFileSync(join(a, 'ids.json'), 'utf8'));
  } catch {
    console.log('Silinecek imza yok');
    process.exit(0);
  }
  for (const [path, id] of [['/profiles/', ids.profileId], ['/certificates/', ids.certId]]) {
    try {
      await api('DELETE', path + id);
      console.log(`Silindi: ${path}${id}`);
    } catch (e) {
      console.log(`Silinemedi: ${e.message}`);
    }
  }
} else {
  console.error('Kullanım: create <csr> <outDir> | cleanup <outDir>');
  process.exit(2);
}
