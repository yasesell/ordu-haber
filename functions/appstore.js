// App Store (StoreKit 2) satın alma doğrulaması.
// Uygulama, satın almanın Apple imzalı JWS kaydını (purchaseToken) gönderir. Kayıttaki sertifika zinciri
// Apple Root CA - G3'e kadar doğrulanır, imza zincirin ilk sertifikasıyla denetlenir; ardından paket,
// ürün ve bitiş tarihi okunur. Apple'a ayrı bir anahtarla bağlanmak gerekmez.
import { X509Certificate, verify as verifySig } from 'node:crypto';

export const APPLE_ROOT_URL = 'https://www.apple.com/certificateauthority/AppleRootCA-G3.cer';
// Apple'ın App Store imza sertifikalarında bulunan uzantılar
const LEAF_OID = '1.2.840.113635.100.6.11.1';
const INTERMEDIATE_OID = '1.2.840.113635.100.6.2.1';

const b64url = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const hasOid = (cert, oid) => cert.raw.includes(oidBytes(oid));

/** OID'nin DER kodlaması (sertifikanın ham baytlarında aramak için) */
function oidBytes(oid) {
  const parts = oid.split('.').map(Number);
  const out = [40 * parts[0] + parts[1]];
  for (const n of parts.slice(2)) {
    const stack = [n & 0x7f];
    let v = Math.floor(n / 128);
    while (v > 0) {
      stack.unshift((v & 0x7f) | 0x80);
      v = Math.floor(v / 128);
    }
    out.push(...stack);
  }
  return Buffer.from(out);
}

let rootCache = null;
/** Apple kök sertifikası (bir kez indirilir, bellekte tutulur) */
export async function appleRoot(fetchImpl = fetch) {
  if (rootCache) return rootCache;
  const r = await fetchImpl(APPLE_ROOT_URL);
  if (!r.ok) throw new Error(`Apple kök sertifikası alınamadı (${r.status})`);
  rootCache = new X509Certificate(Buffer.from(await r.arrayBuffer()));
  return rootCache;
}

/**
 * JWS'i doğrular ve içeriğini döndürür; geçersizse hata fırlatır.
 * @param {string} jws  StoreKit 2 jwsRepresentation
 * @param {X509Certificate} root  Apple Root CA - G3
 * @param {Date} now  sertifika geçerlilik denetimi için
 */
export function verifyJws(jws, root, now = new Date()) {
  const parts = String(jws).split('.');
  if (parts.length !== 3) throw new Error('JWS biçimi geçersiz');
  const header = JSON.parse(b64url(parts[0]).toString('utf8'));
  if (header.alg !== 'ES256' || !Array.isArray(header.x5c) || header.x5c.length < 3) throw new Error('JWS başlığı geçersiz');
  const [leaf, intermediate, top] = header.x5c.slice(0, 3).map((c) => new X509Certificate(Buffer.from(c, 'base64')));
  // Zincirin kökü Apple'ın kendi kök sertifikası olmalı
  if (top.fingerprint256 !== root.fingerprint256) throw new Error('Sertifika zinciri Apple köküne bağlı değil');
  if (!intermediate.verify(root.publicKey) || !leaf.verify(intermediate.publicKey)) throw new Error('Sertifika zinciri doğrulanamadı');
  if (!intermediate.ca || leaf.ca) throw new Error('Sertifika türleri beklenmiyor');
  if (!hasOid(leaf, LEAF_OID) || !hasOid(intermediate, INTERMEDIATE_OID)) throw new Error('Apple App Store sertifikası değil');
  for (const c of [leaf, intermediate]) {
    if (now < new Date(c.validFrom) || now > new Date(c.validTo)) throw new Error('Sertifika süresi geçersiz');
  }
  const ok = verifySig('sha256', Buffer.from(`${parts[0]}.${parts[1]}`), { key: leaf.publicKey, dsaEncoding: 'ieee-p1363' }, b64url(parts[2]));
  if (!ok) throw new Error('İmza doğrulanamadı');
  return JSON.parse(b64url(parts[1]).toString('utf8'));
}

/**
 * Doğrulanmış işlem kaydından abonelik durumunu çıkarır.
 * @returns {{ active: boolean, expiry: number|null, originalId: string|null, environment: string|null }}
 */
export function subscriptionState(tx, { bundleId, productIds, now = Date.now() }) {
  if (tx.bundleId !== bundleId) throw new Error('Paket kimliği eşleşmiyor');
  if (!productIds.includes(tx.productId)) throw new Error('Ürün kimliği eşleşmiyor');
  const expiry = typeof tx.expiresDate === 'number' ? tx.expiresDate : null;
  const revoked = !!tx.revocationDate;
  return {
    active: !revoked && !!expiry && expiry > now,
    expiry,
    originalId: tx.originalTransactionId ?? null,
    environment: tx.environment ?? null,
  };
}
