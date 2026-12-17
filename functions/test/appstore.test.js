import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { X509Certificate, createPrivateKey, sign } from 'node:crypto';
import { subscriptionState, verifyJws } from '../appstore.js';

// Test sertifikaları: openssl ile her çalıştırmada üretilen kök → ara → yaprak zinciri (Apple'ın uzantı OID'leriyle)
const dir = mkdtempSync(join(tmpdir(), 'appstore-'));
const ext = `[ca_ext]
basicConstraints=critical,CA:TRUE
keyUsage=critical,keyCertSign,cRLSign
[int_ext]
basicConstraints=critical,CA:TRUE,pathlen:0
keyUsage=critical,keyCertSign,cRLSign
1.2.840.113635.100.6.2.1=ASN1:NULL
[leaf_ext]
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature
1.2.840.113635.100.6.11.1=ASN1:NULL
`;
writeFileSync(join(dir, 'ext.cnf'), ext);
const ossl = (...a) => execFileSync('openssl', a, { cwd: dir, stdio: 'pipe' });
for (const n of ['root', 'int', 'leaf', 'other']) ossl('ecparam', '-name', 'prime256v1', '-genkey', '-noout', '-out', `${n}.key`);
for (const [n, cn] of [['root', 'Test Root'], ['other', 'Other Root']]) {
  ossl('req', '-new', '-x509', '-key', `${n}.key`, '-subj', `/CN=${cn}`, '-days', '3650', '-config', 'ext.cnf', '-extensions', 'ca_ext', '-out', `${n}.pem`);
}
ossl('req', '-new', '-key', 'int.key', '-subj', '/CN=Test Int', '-config', 'ext.cnf', '-out', 'int.csr');
ossl('x509', '-req', '-in', 'int.csr', '-CA', 'root.pem', '-CAkey', 'root.key', '-CAcreateserial', '-days', '3650', '-extfile', 'ext.cnf', '-extensions', 'int_ext', '-out', 'int.pem');
ossl('req', '-new', '-key', 'leaf.key', '-subj', '/CN=Test Leaf', '-config', 'ext.cnf', '-out', 'leaf.csr');
ossl('x509', '-req', '-in', 'leaf.csr', '-CA', 'int.pem', '-CAkey', 'int.key', '-CAcreateserial', '-days', '3650', '-extfile', 'ext.cnf', '-extensions', 'leaf_ext', '-out', 'leaf.pem');
const files = Object.fromEntries(['root.pem', 'other.pem', 'int.pem', 'leaf.pem', 'leaf.key'].map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
rmSync(dir, { recursive: true, force: true });
const read = (f) => files[f];
const der = (pem) => new X509Certificate(pem).raw.toString('base64');
const root = new X509Certificate(read('root.pem'));
const other = new X509Certificate(read('other.pem'));
const leafKey = createPrivateKey(read('leaf.key'));
const b64u = (b) => Buffer.from(b).toString('base64url');

function makeJws(payload, x5c = [der(read('leaf.pem')), der(read('int.pem')), der(read('root.pem'))]) {
  const h = b64u(JSON.stringify({ alg: 'ES256', x5c }));
  const p = b64u(JSON.stringify(payload));
  const sig = sign('sha256', Buffer.from(`${h}.${p}`), { key: leafKey, dsaEncoding: 'ieee-p1363' });
  return `${h}.${p}.${b64u(sig)}`;
}

const tx = { bundleId: 'com.orduhaber.app', productId: 'reklamsiz_yillik', expiresDate: Date.now() + 86_400_000, originalTransactionId: '2000001', environment: 'Sandbox' };
const opts = { bundleId: 'com.orduhaber.app', productIds: ['reklamsiz_aylik', 'reklamsiz_yillik'] };

test('geçerli zincir ve imza doğrulanır', () => {
  const out = verifyJws(makeJws(tx), root);
  assert.equal(out.productId, 'reklamsiz_yillik');
  const st = subscriptionState(out, opts);
  assert.equal(st.active, true);
  assert.equal(st.originalId, '2000001');
});

test('içerik değiştirilirse imza tutmaz', () => {
  const [h, , s] = makeJws(tx).split('.');
  const forged = `${h}.${b64u(JSON.stringify({ ...tx, expiresDate: Date.now() + 9e12 }))}.${s}`;
  assert.throws(() => verifyJws(forged, root), /İmza/);
});

test('başka bir köke bağlı zincir reddedilir', () => {
  assert.throws(() => verifyJws(makeJws(tx), other), /Apple köküne/);
});

test('zincirsiz ya da kısa başlık reddedilir', () => {
  assert.throws(() => verifyJws(makeJws(tx, [der(read('leaf.pem'))]), root), /başlığı/);
  assert.throws(() => verifyJws('abc', root), /biçimi/);
});

test('süresi dolmuş, iade edilmiş ya da başka uygulamanın işlemi etkin sayılmaz', () => {
  assert.equal(subscriptionState({ ...tx, expiresDate: Date.now() - 1000 }, opts).active, false);
  assert.equal(subscriptionState({ ...tx, revocationDate: Date.now() }, opts).active, false);
  assert.throws(() => subscriptionState({ ...tx, bundleId: 'com.baska.app' }, opts), /Paket/);
  assert.throws(() => subscriptionState({ ...tx, productId: 'baska' }, opts), /Ürün/);
});
