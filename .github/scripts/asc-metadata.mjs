// App Store Connect: sürüm numarasını ayarlar ve Türkçe mağaza sayfasına iPhone ekran görüntülerini yükler.
// Kullanım: node asc-metadata.mjs <versionString> <png...>
// Ortam: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, APP_ID
import { createHash, createPrivateKey, sign } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH, APP_ID = '6848783060' } = process.env;
const API = 'https://api.appstoreconnect.apple.com/v1';
const b64u = (x) => Buffer.from(x).toString('base64url');
function token() {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }));
  const p = b64u(JSON.stringify({ iss: ASC_ISSUER_ID, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' }));
  const s = sign('sha256', Buffer.from(`${h}.${p}`), { key: createPrivateKey(readFileSync(ASC_KEY_PATH)), dsaEncoding: 'ieee-p1363' });
  return `${h}.${p}.${b64u(s)}`;
}
async function api(method, path, data) {
  const r = await fetch(path.startsWith('http') ? path : API + path, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: data ? JSON.stringify({ data }) : undefined,
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status}: ${t.slice(0, 800)}`);
  return t ? JSON.parse(t) : {};
}

const [versionString, ...files] = process.argv.slice(2);
const versions = await api('GET', `/apps/${APP_ID}/appStoreVersions?filter[platform]=IOS&limit=5`);
const editable = versions.data.find((v) => ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED'].includes(v.attributes.appStoreState ?? v.attributes.appVersionState));
if (!editable) throw new Error('Düzenlenebilir sürüm yok: ' + JSON.stringify(versions.data.map((v) => v.attributes)));
if (versionString && editable.attributes.versionString !== versionString) {
  await api('PATCH', `/appStoreVersions/${editable.id}`, { type: 'appStoreVersions', id: editable.id, attributes: { versionString } });
  console.log(`SONUC Sürüm numarası ${editable.attributes.versionString} → ${versionString}`);
}
if (!files.length) process.exit(0);

const locs = await api('GET', `/appStoreVersions/${editable.id}/appStoreVersionLocalizations`);
const loc = locs.data.find((l) => l.attributes.locale.startsWith('tr')) ?? locs.data[0];
const sets = await api('GET', `/appStoreVersionLocalizations/${loc.id}/appScreenshotSets`);
const TYPE = process.env.DISPLAY_TYPE || 'APP_IPHONE_67';
let set = sets.data.find((x) => x.attributes.screenshotDisplayType === TYPE);
if (set) {
  // Önceki görüntüleri temizle (yeniden çalıştırılabilsin)
  const old = await api('GET', `/appScreenshotSets/${set.id}/appScreenshots`);
  for (const o of old.data) await api('DELETE', `/appScreenshots/${o.id}`);
} else {
  set = (
    await api('POST', '/appScreenshotSets', {
      type: 'appScreenshotSets',
      attributes: { screenshotDisplayType: TYPE },
      relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: loc.id } } },
    })
  ).data;
}
for (const f of files) {
  const buf = readFileSync(f);
  const shot = (
    await api('POST', '/appScreenshots', {
      type: 'appScreenshots',
      attributes: { fileName: basename(f), fileSize: statSync(f).size },
      relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: set.id } } },
    })
  ).data;
  for (const op of shot.attributes.uploadOperations) {
    const headers = Object.fromEntries((op.requestHeaders ?? []).map((h) => [h.name, h.value]));
    const r = await fetch(op.url, { method: op.method, headers, body: buf.subarray(op.offset, op.offset + op.length) });
    if (!r.ok) throw new Error(`Yükleme parçası başarısız ${r.status}`);
  }
  await api('PATCH', `/appScreenshots/${shot.id}`, {
    type: 'appScreenshots',
    id: shot.id,
    attributes: { uploaded: true, sourceFileChecksum: createHash('md5').update(buf).digest('hex') },
  });
  console.log(`SONUC Yüklendi: ${basename(f)}`);
}
