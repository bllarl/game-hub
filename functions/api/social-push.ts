interface SocialPushEnv {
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

interface FirebaseUserJwtPayload {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
  firebase?: {
    sign_in_provider?: string;
  };
}

type SocialPushType = 'friend_request' | 'room_invite' | 'join_request';

interface SocialPushRequestBody {
  type?: unknown;
  targetUid?: unknown;
  senderName?: unknown;
  senderFullTag?: unknown;
  roomCode?: unknown;
  gameName?: unknown;
}

interface TargetSubscription {
  id: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const AES128GCM_RECORD_SIZE = 4096;
const ROOM_INVITE_COOLDOWN_MS = 45_000;
const MAX_TARGET_DEVICES = 20;

interface JwksCache {
  keys: Map<string, CryptoKey>;
  expiresAt: number;
}

let jwksCache: JwksCache | null = null;
const inviteRateLimitMap = new Map<string, number>();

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

/**
 * Kayıtlı ve e-postası doğrulanmış normal oyuncu Firebase Bearer Token'ını doğrular.
 * Yönetici yetkisi gerektirmez; anonim veya doğrulanmamış e-posta hesaplarını reddeder.
 */
async function verifyRegisteredFirebaseToken(
  token: string,
  expectedProjectId?: string
): Promise<{ uid: string; projectId: string } | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeJwtPart<JwtHeader>(encodedHeader);
  const payload = decodeJwtPart<FirebaseUserJwtPayload>(encodedPayload);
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
  if (
    payload.email_verified !== true ||
    !payload.firebase?.sign_in_provider ||
    payload.firebase.sign_in_provider === 'anonymous'
  ) {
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
    projectId: payload.aud,
  };
}

// =========================================================================
// Firestore REST Yardımcıları (Gizlilik, Engel, Oda Sahibi ve Abonelik Sorgusu)
// =========================================================================

interface FirestoreDocResponse {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

interface FirestoreValue {
  stringValue?: string;
  booleanValue?: boolean;
  mapValue?: {
    fields?: Record<string, FirestoreValue>;
  };
}

function firestoreDocBase(projectId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents`;
}

async function fetchFirestoreDocument(
  projectId: string,
  docPath: string,
  idToken: string
): Promise<FirestoreDocResponse | null> {
  const url = `${firestoreDocBase(projectId)}/${docPath}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  return (await res.json().catch(() => null)) as FirestoreDocResponse | null;
}

async function fetchTargetPushSubscriptions(
  projectId: string,
  targetUid: string,
  idToken: string
): Promise<TargetSubscription[]> {
  const url = `${firestoreDocBase(projectId)}:runQuery`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'push_subscriptions' }],
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: 'uid' },
                  op: 'EQUAL',
                  value: { stringValue: targetUid },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: 'isRegistered' },
                  op: 'EQUAL',
                  value: { booleanValue: true },
                },
              },
            ],
          },
        },
        limit: MAX_TARGET_DEVICES,
      },
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) return [];
  const rows = (await res.json().catch(() => null)) as Array<{
    document?: FirestoreDocResponse;
  }> | null;
  if (!Array.isArray(rows)) return [];

  const list: TargetSubscription[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const doc = row?.document;
    if (!doc?.name || !doc.fields) continue;
    const id = doc.name.split('/').pop()?.trim() || '';
    const endpoint = doc.fields.endpoint?.stringValue?.trim() || '';
    const keysFields = doc.fields.keys?.mapValue?.fields;
    const p256dh = keysFields?.p256dh?.stringValue?.trim() || '';
    const auth = keysFields?.auth?.stringValue?.trim() || '';

    if (!id || !endpoint || !p256dh || !auth || seen.has(id)) continue;
    try {
      const parsed = new URL(endpoint);
      if (parsed.protocol !== 'https:') continue;
    } catch {
      continue;
    }

    seen.add(id);
    list.push({ id, endpoint, keys: { p256dh, auth } });
  }

  return list;
}

async function deleteExpiredSubscription(
  projectId: string,
  subId: string,
  idToken: string
): Promise<boolean> {
  const url = `${firestoreDocBase(projectId)}/push_subscriptions/${encodeURIComponent(
    subId
  )}`;
  try {
    const res = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(6000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// =========================================================================
// RFC 8292 ES256 VAPID & RFC 8291 aes128gcm Saf Web Crypto Gönderimi
// =========================================================================

async function importVapidSigningKey(
  vapidPublicKeyB64: string,
  vapidPrivateKeyB64: string
): Promise<{ signingKey: CryptoKey; publicKeyB64: string }> {
  const pubBytes = base64UrlToUint8Array(vapidPublicKeyB64);
  const privBytes = base64UrlToUint8Array(vapidPrivateKeyB64);

  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('VAPID_PUBLIC_KEY geçersiz.');
  }
  if (privBytes.length !== 32) {
    throw new Error('VAPID_PRIVATE_KEY geçersiz.');
  }

  const x = uint8ArrayToBase64Url(pubBytes.subarray(1, 33));
  const y = uint8ArrayToBase64Url(pubBytes.subarray(33, 65));
  const d = uint8ArrayToBase64Url(privBytes);

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d, ext: false },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  return { signingKey, publicKeyB64: uint8ArrayToBase64Url(pubBytes) };
}

async function createVapidAuthorizationHeader(
  endpoint: string,
  subject: string,
  signingKey: CryptoKey,
  publicKeyB64: string
): Promise<string> {
  const aud = new URL(endpoint).origin;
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

  return `vapid t=${unsignedToken}.${uint8ArrayToBase64Url(rawSignature)}, k=${publicKeyB64}`;
}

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

  const asKeyPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair;

  const asPublicBytes = new Uint8Array(
    (await crypto.subtle.exportKey('raw', asKeyPair.publicKey)) as ArrayBuffer
  );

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
      { name: 'AES-GCM', iv: nonceBytes, tagLength: 128 },
      aesKey,
      paddedRecord
    )
  );

  const headerBuf = new ArrayBuffer(16 + 4 + 1 + asPublicBytes.length);
  const headerView = new DataView(headerBuf);
  const headerBytes = new Uint8Array(headerBuf);
  headerBytes.set(salt, 0);
  headerView.setUint32(16, AES128GCM_RECORD_SIZE, false);
  headerBytes[20] = asPublicBytes.length;
  headerBytes.set(asPublicBytes, 21);

  return concatUint8Arrays(headerBytes, ciphertext);
}

async function sendSinglePush(
  sub: TargetSubscription,
  payloadBytes: Uint8Array,
  vapidSubject: string,
  signingKey: CryptoKey,
  publicKeyB64: string
): Promise<{ ok: boolean; status: number; expired: boolean }> {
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
        TTL: '3600',
        Urgency: 'high',
      },
      body: encryptedBody,
      signal: AbortSignal.timeout(10_000),
    });

    if (res.status >= 200 && res.status < 300) {
      return { ok: true, status: res.status, expired: false };
    }
    return {
      ok: false,
      status: res.status,
      expired: res.status === 404 || res.status === 410,
    };
  } catch {
    return { ok: false, status: 0, expired: false };
  }
}

function pruneInviteRateLimits(now: number) {
  if (inviteRateLimitMap.size < 500) return;
  for (const [key, ts] of inviteRateLimitMap.entries()) {
    if (now - ts >= ROOM_INVITE_COOLDOWN_MS) {
      inviteRateLimitMap.delete(key);
    }
  }
}

export const onRequestPost: PagesFunction<SocialPushEnv> = async (context) => {
  const { request, env } = context;

  const vapidPublicKey = env.VAPID_PUBLIC_KEY?.trim() || '';
  const vapidPrivateKey = env.VAPID_PRIVATE_KEY?.trim() || '';
  const vapidSubject = env.VAPID_SUBJECT?.trim() || '';
  if (!vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    return jsonResponse({ sentCount: 0, skipped: true, reason: 'vapid_unconfigured' }, 200);
  }

  // 1. Kayıtlı & doğrulanmış oyuncu oturumunu doğrula (admin gerekmez)
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Yetkisiz istek.' }, 401);
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return jsonResponse({ error: 'Boş oturum belirteci.' }, 401);
  }

  const expectedProjectId =
    env.FIREBASE_PROJECT_ID?.trim() || env.VITE_FIREBASE_PROJECT_ID?.trim() || undefined;

  let sender: { uid: string; projectId: string } | null = null;
  try {
    sender = await verifyRegisteredFirebaseToken(idToken, expectedProjectId);
  } catch {
    return jsonResponse({ error: 'Kimlik doğrulama servisine ulaşılamadı.' }, 503);
  }

  if (!sender) {
    return jsonResponse(
      { error: 'Bu işlem yalnızca e-postası doğrulanmış kayıtlı hesaplara açıktır.' },
      403
    );
  }

  // 2. İstek gövdesini doğrula
  const body = (await request.json().catch(() => null)) as SocialPushRequestBody | null;
  if (!body || typeof body !== 'object') {
    return jsonResponse({ error: 'Geçersiz istek gövdesi.' }, 400);
  }

  const type = body.type;
  if (type !== 'friend_request' && type !== 'room_invite' && type !== 'join_request') {
    return jsonResponse({ error: 'Geçersiz sosyal bildirim türü.' }, 400);
  }

  const targetUid = typeof body.targetUid === 'string' ? body.targetUid.trim().slice(0, 128) : '';
  const senderName =
    typeof body.senderName === 'string' && body.senderName.trim()
      ? body.senderName.trim().slice(0, 40)
      : 'Bir oyuncu';
  const senderFullTag =
    typeof body.senderFullTag === 'string' ? body.senderFullTag.trim().slice(0, 32) : '';
  const roomCode =
    typeof body.roomCode === 'string' ? body.roomCode.trim().toUpperCase().slice(0, 8) : '';
  const gameName =
    typeof body.gameName === 'string' ? body.gameName.trim().slice(0, 48) : '';

  if (!targetUid || targetUid === sender.uid) {
    return jsonResponse({ error: 'Geçersiz hedef kullanıcı.' }, 400);
  }
  if ((type === 'room_invite' || type === 'join_request') && !/^[A-Z0-9]{4}$/.test(roomCode)) {
    return jsonResponse({ error: 'Geçersiz oda kodu.' }, 400);
  }

  // 3. Oda daveti için 45 sn spam koruması (gönderen -> alıcı -> oda)
  const now = Date.now();
  if (type === 'room_invite') {
    pruneInviteRateLimits(now);
    const rateKey = `${sender.uid}:${targetUid}:${roomCode}`;
    const lastSentAt = inviteRateLimitMap.get(rateKey);
    if (typeof lastSentAt === 'number' && now - lastSentAt < ROOM_INVITE_COOLDOWN_MS) {
      return jsonResponse({ sentCount: 0, skipped: true, reason: 'cooldown' }, 200);
    }
    inviteRateLimitMap.set(rateKey, now);
  }

  // 4. Hedef gizlilik ayarları, engel durumu ve host doğrulaması
  const pairId = [sender.uid, targetUid].sort().join('_');
  const [targetUserDoc, friendshipDoc, roomDoc] = await Promise.all([
    fetchFirestoreDocument(
      sender.projectId,
      `users/${encodeURIComponent(targetUid)}`,
      idToken
    ),
    fetchFirestoreDocument(
      sender.projectId,
      `friendships/${encodeURIComponent(pairId)}`,
      idToken
    ),
    type === 'join_request'
      ? fetchFirestoreDocument(
          sender.projectId,
          `rooms/${encodeURIComponent(roomCode)}`,
          idToken
        )
      : Promise.resolve(null),
  ]);

  if (friendshipDoc?.fields?.status?.stringValue === 'blocked') {
    return jsonResponse({ sentCount: 0, skipped: true, reason: 'blocked' }, 200);
  }

  const targetPrivacy = targetUserDoc?.fields?.privacy?.mapValue?.fields;
  if (type === 'friend_request' && targetPrivacy?.allowFriendRequests?.booleanValue === false) {
    return jsonResponse({ sentCount: 0, skipped: true, reason: 'privacy_disabled' }, 200);
  }
  if (type === 'room_invite' && targetPrivacy?.allowRoomInvites?.booleanValue === false) {
    return jsonResponse({ sentCount: 0, skipped: true, reason: 'privacy_disabled' }, 200);
  }
  if (type === 'join_request') {
    const hostId = roomDoc?.fields?.hostId?.stringValue || '';
    const hostUid = roomDoc?.fields?.hostUid?.stringValue || '';
    if (!roomDoc || (hostId !== targetUid && hostUid !== targetUid)) {
      return jsonResponse({ sentCount: 0, skipped: true, reason: 'not_host' }, 200);
    }
  }

  // 5. Hedefin push aboneliklerini çek
  const subscriptions = await fetchTargetPushSubscriptions(
    sender.projectId,
    targetUid,
    idToken
  );
  if (subscriptions.length === 0) {
    return jsonResponse({ sentCount: 0, expiredCleaned: 0 }, 200);
  }

  // 6. Bildirim metnini ve yönlendirme URL'sini oluştur
  let title = '🎮 Game Hub';
  let bodyText = 'Yeni bir bildirimin var.';
  let url = '/';
  let tag = `gamehub-social-${type}`;

  if (type === 'friend_request') {
    title = '👥 Yeni Arkadaşlık İsteği';
    bodyText = senderFullTag
      ? `${senderName} (${senderFullTag}) seni arkadaş eklemek istiyor.`
      : `${senderName} seni arkadaş eklemek istiyor.`;
    url = '/?social=requests';
    tag = `social-friend-${sender.uid}`;
  } else if (type === 'room_invite') {
    title = '🎮 Oda Daveti';
    bodyText = gameName
      ? `${senderName} seni ${roomCode} odasına (${gameName}) davet etti!`
      : `${senderName} seni ${roomCode} odasına davet etti!`;
    url = `/?room=${roomCode}&invite=1`;
    tag = `social-invite-${roomCode}`;
  } else if (type === 'join_request') {
    title = '🚪 Odaya Katılım İsteği';
    bodyText = `${senderName} ${roomCode} odana katılmak istiyor.`;
    url = `/?room=${roomCode}`;
    tag = `social-join-${roomCode}-${sender.uid}`;
  }

  // 7. VAPID + aes128gcm gönderimi ve ölü (404/410) abonelik temizliği
  let signingKey: CryptoKey;
  let publicKeyB64: string;
  try {
    const imported = await importVapidSigningKey(vapidPublicKey, vapidPrivateKey);
    signingKey = imported.signingKey;
    publicKeyB64 = imported.publicKeyB64;
  } catch {
    return jsonResponse({ sentCount: 0, skipped: true, reason: 'vapid_invalid' }, 200);
  }

  const payloadBytes = new TextEncoder().encode(
    JSON.stringify({ title, body: bodyText, url, tag })
  );

  const results = await Promise.all(
    subscriptions.map(async (sub) => ({
      id: sub.id,
      res: await sendSinglePush(sub, payloadBytes, vapidSubject, signingKey, publicKeyB64),
    }))
  );

  let sentCount = 0;
  const expiredIds: string[] = [];

  for (const item of results) {
    if (item.res.ok) {
      sentCount += 1;
    } else if (item.res.expired) {
      expiredIds.push(item.id);
    }
  }

  let expiredCleaned = 0;
  if (expiredIds.length > 0) {
    const cleanupResults = await Promise.all(
      expiredIds.map((id) => deleteExpiredSubscription(sender!.projectId, id, idToken))
    );
    expiredCleaned = cleanupResults.filter(Boolean).length;
  }

  return jsonResponse({
    sentCount,
    expiredIds,
    expiredCleaned,
  });
};
