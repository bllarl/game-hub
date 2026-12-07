interface SendPushEnv {
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
}

interface JwkEntry extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface FirebaseAdminJwtPayload {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
}

interface PushSubscriptionInput {
  id: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

interface SendPushRequestBody {
  title?: unknown;
  body?: unknown;
  url?: unknown;
  tag?: unknown;
  subscriptions?: unknown;
}

interface PushSendErrorItem {
  id: string;
  status: number;
  message: string;
}

const ROOT_ADMIN_EMAIL = 'bllarl54@gmail.com';
const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MAX_SUBSCRIPTIONS_PER_REQUEST = 500;
const BATCH_CONCURRENCY = 10;
const AES128GCM_RECORD_SIZE = 4096;

interface JwksCache {
  keys: Map<string, CryptoKey>;
  expiresAt: number;
}

let jwksCache: JwksCache | null = null;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const clean = input.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  const binary = atob(padded);
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function concatUint8Arrays(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const totalLen = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const buf = new ArrayBuffer(totalLen);
  const out = new Uint8Array(buf);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

function decodeJwtPart<T>(segment: string): T | null {
  try {
    const bytes = base64UrlToUint8Array(segment);
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const parsed = Number(match[1]);
  if (!Number.isFinite(parsed)) return 3600;
  return Math.max(300, Math.min(21_600, parsed));
}

async function fetchGoogleJwks(forceRefresh = false): Promise<Map<string, CryptoKey>> {
  const now = Date.now();
  if (!forceRefresh && jwksCache && jwksCache.expiresAt > now) {
    return jwksCache.keys;
  }

  const res = await fetch(GOOGLE_JWKS_URL, {
    cf: { cacheEverything: true, cacheTtl: 3600 },
  } as RequestInit);

  if (!res.ok) {
    if (jwksCache) return jwksCache.keys;
    throw new Error(`JWKS fetch failed (${res.status})`);
  }

  const body = (await res.json()) as { keys?: JwkEntry[] };
  const keyMap = new Map<string, CryptoKey>();

  for (const jwk of body.keys || []) {
    if (!jwk.kid || jwk.kty !== 'RSA') continue;
    try {
      const cryptoKey = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      keyMap.set(jwk.kid, cryptoKey);
    } catch {
      // Geçersiz tekil anahtarı atla
    }
  }

  const ttlSec = parseMaxAgeSeconds(res.headers.get('Cache-Control'));
  jwksCache = {
    keys: keyMap,
    expiresAt: now + ttlSec * 1000,
  };

  return keyMap;
}

async function verifyAdminFirebaseToken(
  token: string,
  expectedProjectId?: string
): Promise<{ uid: string; email: string; projectId: string } | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeJwtPart<JwtHeader>(encodedHeader);
  const payload = decodeJwtPart<FirebaseAdminJwtPayload>(encodedPayload);
  if (!header || !payload) return null;

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 60) {
    return null;
  }
  if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) {
    return null;
  }
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) {
    return null;
  }
  if (typeof payload.aud !== 'string' || !payload.aud) {
    return null;
  }
  if (expectedProjectId && payload.aud !== expectedProjectId) {
    return null;
  }
  if (payload.iss !== `https://securetoken.google.com/${payload.aud}`) {
    return null;
  }
  if (payload.email_verified !== true || typeof payload.email !== 'string' || !payload.email.trim()) {
    return null;
  }

  let keys = await fetchGoogleJwks(false);
  let verifyKey = keys.get(header.kid);
  if (!verifyKey) {
    keys = await fetchGoogleJwks(true);
    verifyKey = keys.get(header.kid);
  }
  if (!verifyKey) return null;

  const signingInput = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
  const signature = base64UrlToUint8Array(encodedSignature);

  const isValid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    verifyKey,
    signature,
    signingInput
  );
  if (!isValid) return null;

  return {
    uid: payload.sub,
    email: payload.email.trim().toLowerCase(),
    projectId: payload.aud,
  };
}

async function isEmailInFirestoreAdmins(
  email: string,
  projectId: string,
  idToken: string
): Promise<boolean> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/config/admins`;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    return false;
  }

  const docData = (await res.json().catch(() => null)) as {
    fields?: {
      emails?: {
        arrayValue?: {
          values?: Array<{ stringValue?: string }>;
        };
      };
    };
  } | null;

  const values = docData?.fields?.emails?.arrayValue?.values;
  if (!Array.isArray(values)) return false;

  const normalized = email.trim().toLowerCase();
  return values.some(
    (entry) =>
      typeof entry?.stringValue === 'string' &&
      entry.stringValue.trim().toLowerCase() === normalized
  );
}

// =========================================================================
// RFC 8292 — Saf Web Crypto ES256 VAPID JWT İmzalama
// =========================================================================

async function importVapidSigningKey(
  vapidPublicKeyB64: string,
  vapidPrivateKeyB64: string
): Promise<{ signingKey: CryptoKey; publicKeyB64: string }> {
  const pubBytes = base64UrlToUint8Array(vapidPublicKeyB64);
  const privBytes = base64UrlToUint8Array(vapidPrivateKeyB64);

  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('VAPID_PUBLIC_KEY geçersiz (65 bayt sıkıştırılmamış P-256 anahtarı bekleniyor).');
  }
  if (privBytes.length !== 32) {
    throw new Error('VAPID_PRIVATE_KEY geçersiz (32 bayt ham P-256 özel anahtarı bekleniyor).');
  }

  const x = uint8ArrayToBase64Url(pubBytes.subarray(1, 33));
  const y = uint8ArrayToBase64Url(pubBytes.subarray(33, 65));
  const d = uint8ArrayToBase64Url(privBytes);

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d,
      ext: false,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  return {
    signingKey,
    publicKeyB64: uint8ArrayToBase64Url(pubBytes),
  };
}

async function createVapidAuthorizationHeader(
  endpoint: string,
  subject: string,
  signingKey: CryptoKey,
  publicKeyB64: string
): Promise<string> {
  const endpointUrl = new URL(endpoint);
  const aud = endpointUrl.origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;

  const encoder = new TextEncoder();
  const headerB64 = uint8ArrayToBase64Url(
    encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  );
  const payloadB64 = uint8ArrayToBase64Url(
    encoder.encode(JSON.stringify({ aud, exp, sub: subject }))
  );
  const unsignedToken = `${headerB64}.${payloadB64}`;

  const rawSignature = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      signingKey,
      encoder.encode(unsignedToken)
    )
  );

  const jwt = `${unsignedToken}.${uint8ArrayToBase64Url(rawSignature)}`;
  return `vapid t=${jwt}, k=${publicKeyB64}`;
}

// =========================================================================
// RFC 8291 + RFC 8188 — Saf Web Crypto `aes128gcm` Payload Şifreleme
// =========================================================================

async function encryptWebPushPayload(
  plaintext: Uint8Array,
  p256dhB64: string,
  authB64: string
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublicBytes = base64UrlToUint8Array(p256dhB64);
  const authSecretBytes = base64UrlToUint8Array(authB64);

  if (uaPublicBytes.length !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Geçersiz p256dh istemci anahtarı.');
  }
  if (authSecretBytes.length !== 16) {
    throw new Error('Geçersiz auth istemci sırrı.');
  }

  // 1. Geçici sunucu ECDH P-256 anahtar çifti
  const asKeyPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair;

  const asPublicRaw = (await crypto.subtle.exportKey(
    'raw',
    asKeyPair.publicKey
  )) as ArrayBuffer;
  const asPublicBytes = new Uint8Array(asPublicRaw);

  // 2. İstemci açık anahtarı ile ECDH ortak sırrı türet
  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey } as unknown as SubtleCryptoDeriveKeyAlgorithm,
      asKeyPair.privateKey,
      256
    )
  );

  // 3. RFC 8291 Bölüm 3.3: IKM = HKDF(salt=auth_secret, IKM=ecdh_secret, info="WebPush: info\0" || ua_pub || as_pub, L=32)
  const encoder = new TextEncoder();
  const keyInfo = concatUint8Arrays(
    encoder.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes
  );

  const ecdhHkdfKey = await crypto.subtle.importKey(
    'raw',
    ecdhSecret,
    'HKDF',
    false,
    ['deriveBits']
  );

  const ikm = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: authSecretBytes,
        info: keyInfo,
      },
      ecdhHkdfKey,
      256
    )
  );

  // 4. Rastgele 16 bayt salt + CEK (16 bayt) + Nonce (12 bayt)
  const salt = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(salt);

  const ikmHkdfKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, [
    'deriveBits',
  ]);

  const cekBytes = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: encoder.encode('Content-Encoding: aes128gcm\0'),
      },
      ikmHkdfKey,
      128
    )
  );

  const nonceBytes = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: encoder.encode('Content-Encoding: nonce\0'),
      },
      ikmHkdfKey,
      96
    )
  );

  // 5. Tek kayıtlık düz metin + son kayıt ayıracı (0x02)
  const paddedRecord = concatUint8Arrays(plaintext, new Uint8Array([0x02]));

  const aesKey = await crypto.subtle.importKey(
    'raw',
    cekBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt']
  );

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: nonceBytes,
        tagLength: 128,
      },
      aesKey,
      paddedRecord
    )
  );

  // 6. RFC 8188 üstbilgi: salt (16) || rs (4 BE) || idlen (1) || as_public (65)
  const headerBuf = new ArrayBuffer(16 + 4 + 1 + asPublicBytes.length);
  const headerView = new DataView(headerBuf);
  const headerBytes = new Uint8Array(headerBuf);
  headerBytes.set(salt, 0);
  headerView.setUint32(16, AES128GCM_RECORD_SIZE, false);
  headerBytes[20] = asPublicBytes.length;
  headerBytes.set(asPublicBytes, 21);

  return concatUint8Arrays(headerBytes, ciphertext);
}

function sanitizeSubscriptions(raw: unknown): PushSubscriptionInput[] {
  if (!Array.isArray(raw)) return [];
  const valid: PushSubscriptionInput[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 128) : '';
    const endpoint = typeof obj.endpoint === 'string' ? obj.endpoint.trim() : '';
    const keys =
      obj.keys && typeof obj.keys === 'object'
        ? (obj.keys as Record<string, unknown>)
        : null;
    const p256dh = typeof keys?.p256dh === 'string' ? keys.p256dh.trim() : '';
    const auth = typeof keys?.auth === 'string' ? keys.auth.trim() : '';

    if (!id || !endpoint || !p256dh || !auth || seen.has(id)) continue;
    try {
      const parsedUrl = new URL(endpoint);
      if (parsedUrl.protocol !== 'https:') continue;
    } catch {
      continue;
    }

    seen.add(id);
    valid.push({ id, endpoint, keys: { p256dh, auth } });
    if (valid.length >= MAX_SUBSCRIPTIONS_PER_REQUEST) break;
  }

  return valid;
}

function sanitizeTargetUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim().slice(0, 300);
  if (!trimmed) return '/';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^[A-Za-z0-9]{4}$/.test(trimmed)) {
    return `/?room=${trimmed.toUpperCase()}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
    }
  } catch {
    // Geçersiz URL ise ana sayfaya dön
  }
  return '/';
}

async function sendSinglePush(
  sub: PushSubscriptionInput,
  payloadBytes: Uint8Array,
  vapidSubject: string,
  signingKey: CryptoKey,
  publicKeyB64: string
): Promise<{ ok: boolean; status: number; expired: boolean; message?: string }> {
  try {
    const [authHeader, encryptedBody] = await Promise.all([
      createVapidAuthorizationHeader(sub.endpoint, vapidSubject, signingKey, publicKeyB64),
      encryptWebPushPayload(payloadBytes, sub.keys.p256dh, sub.keys.auth),
    ]);

    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: 'high',
      },
      body: encryptedBody,
      signal: AbortSignal.timeout(10000),
    });

    if (res.status >= 200 && res.status < 300) {
      return { ok: true, status: res.status, expired: false };
    }

    const errText = (await res.text().catch(() => '')).trim().slice(0, 180);
    const expired = res.status === 404 || res.status === 410;
    return {
      ok: false,
      status: res.status,
      expired,
      message: errText || `Push servisi HTTP ${res.status} döndü.`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gönderim sırasında ağ hatası oluştu.';
    return {
      ok: false,
      status: 0,
      expired: false,
      message: msg.slice(0, 180),
    };
  }
}

export const onRequestPost: PagesFunction<SendPushEnv> = async (context) => {
  const { request, env } = context;

  // 1. VAPID ortam değişkenleri kontrolü
  const vapidPublicKey = env.VAPID_PUBLIC_KEY?.trim() || '';
  const vapidPrivateKey = env.VAPID_PRIVATE_KEY?.trim() || '';
  const vapidSubject = env.VAPID_SUBJECT?.trim() || '';

  if (!vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    const missing: string[] = [];
    if (!vapidPublicKey) missing.push('VAPID_PUBLIC_KEY');
    if (!vapidPrivateKey) missing.push('VAPID_PRIVATE_KEY');
    if (!vapidSubject) missing.push('VAPID_SUBJECT');
    return jsonResponse(
      {
        error: `Sunucu bildirim yapılandırması eksik: ${missing.join(', ')} ortam değişkenlerini Cloudflare Pages ayarlarına ekleyin.`,
      },
      500
    );
  }

  // 2. Sunucu taraflı sıkı admin doğrulaması (Google JWKS + email_verified + root/config/admins)
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Yetkisiz istek: yönetici oturumu gerekli.' }, 403);
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return jsonResponse({ error: 'Yetkisiz istek: boş belirteç.' }, 403);
  }

  const expectedProjectId =
    env.FIREBASE_PROJECT_ID?.trim() || env.VITE_FIREBASE_PROJECT_ID?.trim() || undefined;

  let verifiedAdmin: { uid: string; email: string; projectId: string } | null = null;
  try {
    verifiedAdmin = await verifyAdminFirebaseToken(idToken, expectedProjectId);
  } catch (err) {
    console.error('Admin token verification error:', err);
    return jsonResponse({ error: 'Kimlik doğrulama servisine ulaşılamadı.' }, 503);
  }

  if (!verifiedAdmin) {
    return jsonResponse(
      { error: 'Bu işlem yalnızca doğrulanmış Google yönetici hesaplarına açıktır.' },
      403
    );
  }

  let authorized = verifiedAdmin.email === ROOT_ADMIN_EMAIL.toLowerCase();
  if (!authorized) {
    try {
      authorized = await isEmailInFirestoreAdmins(
        verifiedAdmin.email,
        verifiedAdmin.projectId,
        idToken
      );
    } catch (err) {
      console.error('Firestore admins check failed:', err);
      authorized = false;
    }
  }

  if (!authorized) {
    return jsonResponse({ error: 'Bu hesabın bildirim gönderme yetkisi bulunmuyor.' }, 403);
  }

  // 3. İstek gövdesi doğrulaması
  const rawBody = (await request.json().catch(() => null)) as SendPushRequestBody | null;
  if (!rawBody || typeof rawBody !== 'object') {
    return jsonResponse({ error: 'Geçersiz JSON istek gövdesi.' }, 400);
  }

  const title = typeof rawBody.title === 'string' ? rawBody.title.trim().slice(0, 120) : '';
  const bodyText = typeof rawBody.body === 'string' ? rawBody.body.trim().slice(0, 500) : '';
  const url = sanitizeTargetUrl(rawBody.url);
  const tag =
    typeof rawBody.tag === 'string' && rawBody.tag.trim()
      ? rawBody.tag.trim().slice(0, 80)
      : `gamehub-${Date.now()}`;

  if (!title || !bodyText) {
    return jsonResponse({ error: 'Başlık ve mesaj alanları zorunludur.' }, 400);
  }

  const subscriptions = sanitizeSubscriptions(rawBody.subscriptions);
  if (subscriptions.length === 0) {
    return jsonResponse(
      {
        sentCount: 0,
        failedCount: 0,
        expiredIds: [],
        errors: [],
      },
      200
    );
  }

  // 4. VAPID imzalama anahtarını içe aktar
  let signingKey: CryptoKey;
  let publicKeyB64: string;
  try {
    const imported = await importVapidSigningKey(vapidPublicKey, vapidPrivateKey);
    signingKey = imported.signingKey;
    publicKeyB64 = imported.publicKeyB64;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'VAPID anahtarları geçersiz.';
    return jsonResponse({ error: msg }, 500);
  }

  const payloadBytes = new TextEncoder().encode(
    JSON.stringify({
      title,
      body: bodyText,
      url,
      tag,
    })
  );

  // 5. Kontrollü paralel toplu gönderim
  let sentCount = 0;
  let failedCount = 0;
  const expiredIds: string[] = [];
  const errors: PushSendErrorItem[] = [];

  for (let i = 0; i < subscriptions.length; i += BATCH_CONCURRENCY) {
    const chunk = subscriptions.slice(i, i + BATCH_CONCURRENCY);
    const results = await Promise.all(
      chunk.map(async (sub) => ({
        id: sub.id,
        res: await sendSinglePush(sub, payloadBytes, vapidSubject, signingKey, publicKeyB64),
      }))
    );

    for (const item of results) {
      if (item.res.ok) {
        sentCount += 1;
      } else {
        failedCount += 1;
        if (item.res.expired) {
          expiredIds.push(item.id);
        }
        errors.push({
          id: item.id,
          status: item.res.status,
          message: item.res.message || 'Bilinmeyen hata',
        });
      }
    }
  }

  return jsonResponse({
    sentCount,
    failedCount,
    expiredIds,
    errors,
  });
};
