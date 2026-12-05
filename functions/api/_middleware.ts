interface MiddlewareEnv {
  FIREBASE_PROJECT_ID?: string;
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

interface FirebaseJwtPayload {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  auth_time?: number;
}

const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 35;

interface RateBucket {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucket>();

interface JwksCache {
  keys: Map<string, CryptoKey>;
  expiresAt: number;
}

let jwksCache: JwksCache | null = null;

function jsonError(error: string, status: number, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') +
    '='.repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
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

function isAllowedOrigin(request: Request): boolean {
  const secFetchSite = request.headers.get('Sec-Fetch-Site');
  if (secFetchSite && secFetchSite === 'cross-site') {
    return false;
  }

  const origin = request.headers.get('Origin');
  if (!origin) return true;

  try {
    const reqUrl = new URL(request.url);
    const originUrl = new URL(origin);
    if (originUrl.origin === reqUrl.origin) return true;

    const host = originUrl.hostname.toLowerCase();
    if (
      host === 'game-hub.bllarl.com.tr' ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.pages.dev')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function checkSoftRateLimit(request: Request): { ok: boolean; retryAfterSec: number } {
  const now = Date.now();
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';

  // Bellek büyümesini sınırlı tut
  if (rateBuckets.size > 400) {
    for (const [key, bucket] of rateBuckets.entries()) {
      if (bucket.resetAt <= now) {
        rateBuckets.delete(key);
      }
    }
  }

  const existing = rateBuckets.get(ip);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { ok: true, retryAfterSec: 0 };
  }

  existing.count += 1;
  if (existing.count > RATE_MAX_REQUESTS) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { ok: false, retryAfterSec };
  }

  return { ok: true, retryAfterSec: 0 };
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

async function verifyFirebaseIdToken(
  token: string,
  expectedProjectId?: string
): Promise<{ uid: string } | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeJwtPart<JwtHeader>(encodedHeader);
  const payload = decodeJwtPart<FirebaseJwtPayload>(encodedPayload);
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
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    return null;
  }
  if (typeof payload.aud !== 'string' || payload.aud.length === 0) {
    return null;
  }
  if (expectedProjectId && payload.aud !== expectedProjectId) {
    return null;
  }
  if (payload.iss !== `https://securetoken.google.com/${payload.aud}`) {
    return null;
  }

  let keys = await fetchGoogleJwks(false);
  let verifyKey = keys.get(header.kid);
  if (!verifyKey) {
    // Anahtar rotasyonu olmuş olabilir; bir kez tazele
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
  return { uid: payload.sub };
}

export const onRequest: PagesFunction<MiddlewareEnv> = async (context) => {
  const { request, env } = context;

  // GET /api/time gibi hafif salt-okunur uç noktalar herkese açık kalır
  if (request.method === 'GET' || request.method === 'HEAD') {
    return context.next();
  }

  if (request.method === 'OPTIONS') {
    if (!isAllowedOrigin(request)) {
      return jsonError('Erişim izni yok.', 403);
    }
    return new Response(null, { status: 204 });
  }

  // 1. Origin / Sec-Fetch-Site kontrolü
  if (!isAllowedOrigin(request)) {
    return jsonError('Bu kaynaktan istek gönderilemez.', 403);
  }

  // 2. Hafif IP tabanlı hız sınırı (Cloudflare WAF kuralına ek ücretsiz katman)
  const rate = checkSoftRateLimit(request);
  if (!rate.ok) {
    return jsonError(
      'Çok sık istek gönderildi, birkaç saniye bekleyip tekrar dene.',
      429,
      { 'Retry-After': String(rate.retryAfterSec) }
    );
  }

  // 3. Firebase Anonymous Auth ID Token (RS256 / WebCrypto) doğrulaması
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonError('Oturum doğrulanamadı. Sayfayı yenileyip tekrar dene.', 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return jsonError('Oturum doğrulanamadı. Sayfayı yenileyip tekrar dene.', 401);
  }

  try {
    const verified = await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID?.trim() || undefined);
    if (!verified) {
      return jsonError('Oturum süresi doldu veya geçersiz. Tekrar dene.', 401);
    }
    context.data.uid = verified.uid;
  } catch (err) {
    console.error('Auth middleware error:', err);
    return jsonError('Oturum doğrulama servisi şu an yanıt vermiyor.', 503);
  }

  return context.next();
};
