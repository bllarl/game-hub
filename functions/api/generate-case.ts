interface GenerateCaseEnv {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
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

interface GenerateCaseRequestBody {
  theme?: unknown;
  difficulty?: unknown;
  customNotes?: unknown;
}

const ROOT_ADMIN_EMAIL = 'bllarl54@gmail.com';
const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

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
  if (
    payload.email_verified !== true ||
    typeof payload.email !== 'string' ||
    !payload.email.trim()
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

  const values = docData?.fields?.emails?.arrayValue?.values || [];
  const normalizedTarget = email.trim().toLowerCase();
  return values.some(
    (entry) =>
      typeof entry.stringValue === 'string' &&
      entry.stringValue.trim().toLowerCase() === normalizedTarget
  );
}

function extractValidJson(raw?: string): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    JSON.parse(cleaned);
    return cleaned;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const slice = cleaned.slice(start, end + 1);
      try {
        JSON.parse(slice);
        return slice;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function slugifyId(raw: string): string {
  const trMap: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  const ascii = raw
    .split('')
    .map((ch) => trMap[ch] || ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const suffix = Date.now().toString(36).slice(-4);
  return `vaka-${ascii || 'ozel'}-${suffix}`;
}

export async function onRequestPost(context: {
  request: Request;
  env: GenerateCaseEnv;
}): Promise<Response> {
  try {
    // 1. Admin Firebase Bearer Token doğrulaması (yetkisiz her istek 403)
    const authHeader = context.request.headers.get('Authorization') || '';
    const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!tokenMatch || !tokenMatch[1]?.trim()) {
      return jsonResponse({ error: 'Yetkisiz istek: Admin oturumu gerekli.' }, 403);
    }

    const idToken = tokenMatch[1].trim();
    const expectedProjectId =
      context.env.FIREBASE_PROJECT_ID || context.env.VITE_FIREBASE_PROJECT_ID || undefined;

    const verified = await verifyAdminFirebaseToken(idToken, expectedProjectId);
    if (!verified) {
      return jsonResponse({ error: 'Geçersiz veya süresi dolmuş yönetici oturumu.' }, 403);
    }

    const isRoot = verified.email === ROOT_ADMIN_EMAIL;
    const isListedAdmin = isRoot
      ? true
      : await isEmailInFirestoreAdmins(verified.email, verified.projectId, idToken);

    if (!isListedAdmin) {
      return jsonResponse({ error: 'Bu işlem için yönetici yetkisi gerekli.' }, 403);
    }

    // 2. Groq API anahtarı kontrolü
    const apiKey = context.env.GROQ_API_KEY;
    if (!apiKey) {
      return jsonResponse({ error: 'GROQ_API_KEY tanımlı değil.' }, 500);
    }

    const body = (await context.request.json().catch(() => null)) as GenerateCaseRequestBody | null;
    const theme =
      typeof body?.theme === 'string' && body.theme.trim()
        ? body.theme.trim().slice(0, 120)
        : 'İstanbul’da Gizemli Akşam Yemeği';
    const difficulty =
      body?.difficulty === 'easy' || body?.difficulty === 'hard' ? body.difficulty : 'medium';
    const customNotes =
      typeof body?.customNotes === 'string' ? body.customNotes.trim().slice(0, 400) : '';

    const difficultyGuide =
      difficulty === 'easy'
        ? 'Kolay seviye: Çelişki net ve saat/kayıt karşılaştırmasıyla rahat yakalanabilir olsun; 1 yumuşak yanıltıcı ipucu bulunsun.'
        : difficulty === 'hard'
        ? 'Zor seviye: Çelişki en az 3 klasördeki ince detayların (zaman damgası, fiziksel iz, dijital kayıt) birleşimiyle çözülsün; 2 güçlü yanıltıcı ipucu (red herring) bulunsun.'
        : 'Orta seviye: Çelişki en az 2 farklı klasördeki veriler yan yana gelince kesinleşsin; 1–2 ikna edici yanıltıcı ipucu bulunsun.';

    const systemPrompt = `Sen "Vaka 404" asimetrik co-op dedektiflik oyunu için mantık hatasız, yüksek kaliteli Türkçe gizem vakaları tasarlayan baş senaristsin.

KRİTİK TASARIM KURALLARI:
1. Tam 4 şüpheli (id: "s1", "s2", "s3", "s4") ve tam 4 delil klasörü (id: "f1", "f2", "f3", "f4") üret.
2. Her klasörde 4 veya 5 adet KISA (1-2 cümlelik, en fazla 220 karakterlik) net delil kartı olmalı. Uzun paragraflar YASAK!
3. ÇAPRAZ ÇELİŞKİ ZORUNLULUĞU: Gerçek faili kesin ele veren çelişki, TEK BİR klasörden çözülememeli; en az 2 farklı klasördeki delil kartları ekipçe konuşularak yan yana getirildiğinde %100 kesinleşmeli!
4. En az 1 ikna edici yanıltıcı (red herring) ipucu ekle — başka bir şüpheliyi ilk bakışta şüpheli göster ama delillerle aklansın.
5. "hints" dizisi TAM 2 elemanlı olsun: 1. ipucu hafif yönlendirici, 2. ipucu çelişkinin olduğu iki klasöre doğrudan işaret etsin.
6. "questions" alanında:
   - "culpritId": "s1"|"s2"|"s3"|"s4"
   - "evidenceOptions": tam 4 seçenek ({ "id": "e1".."e4", "label": "..." }), "correctEvidenceId" bunlardan biri.
   - "motiveOptions": tam 4 seçenek ({ "id": "m1".."m4", "label": "..." }), "correctMotiveId" bunlardan biri.
7. "resolutionStory": "keyContradiction" (2-3 cümle) + "steps" (4 kısa kronolojik madde).
8. İç içe dizi (array içinde array) ve undefined KULLANMA. Tüm metinler doğal, akıcı Türkçe olsun.

SADECE aşağıdaki JSON şemasını döndür:
{
  "id": "vaka-kisa-slug",
  "title": "Vaka Başlığı",
  "subtitle": "Tek cümlelik vurucu alt başlık",
  "difficulty": "${difficulty}",
  "estimatedMinutes": ${difficulty === 'easy' ? 7 : difficulty === 'hard' ? 12 : 9},
  "themeTag": "Kısa Tema Etiketi",
  "summary": "3-4 cümlelik olay özeti.",
  "suspects": [
    { "id": "s1", "name": "Ad Soyad", "role": "Rol", "avatarEmoji": "🎭", "shortBio": "Tek cümle kısa profil." }
  ],
  "folders": [
    {
      "id": "f1",
      "title": "Klasör Adı",
      "icon": "📹",
      "clues": [
        { "id": "f1_c1", "timeTag": "21:15", "subjectTag": "Konu", "text": "Kısa net delil cümlesi." }
      ]
    }
  ],
  "hints": ["1. hafif yönlendirici ipucu", "2. çelişkiye doğrudan işaret eden ipucu"],
  "questions": {
    "culpritId": "s2",
    "evidenceOptions": [
      { "id": "e1", "label": "..." },
      { "id": "e2", "label": "..." },
      { "id": "e3", "label": "..." },
      { "id": "e4", "label": "..." }
    ],
    "correctEvidenceId": "e2",
    "motiveOptions": [
      { "id": "m1", "label": "..." },
      { "id": "m2", "label": "..." },
      { "id": "m3", "label": "..." },
      { "id": "m4", "label": "..." }
    ],
    "correctMotiveId": "m3"
  },
  "resolutionStory": {
    "keyContradiction": "İki klasördeki hangi delillerin nasıl çeliştiği.",
    "steps": ["Adım 1", "Adım 2", "Adım 3", "Adım 4"]
  }
}`;

    const userPrompt = `Tema / Mekân: ${theme}
Zorluk: ${difficulty} (${difficultyGuide})${
      customNotes ? `\nÖzel Notlar / İstenen Detaylar: ${customNotes}` : ''
    }

Lütfen tüm ID tutarlılıklarını (culpritId, correctEvidenceId, correctMotiveId, unique clue id'leri) kontrol ederek eksiksiz JSON üret.`;

    const model = context.env.GROQ_MODEL || 'openai/gpt-oss-120b';

    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.65,
        reasoning_effort: 'low',
        max_completion_tokens: 4200,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(35_000),
    });

    const rawBody = await groqRes.text();
    if (!groqRes.ok) {
      return jsonResponse(
        { error: `Vaka üretici yanıt vermedi (HTTP ${groqRes.status}).` },
        502
      );
    }

    let groqData: {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { failed_generation?: string };
    } = {};
    try {
      groqData = JSON.parse(rawBody) as typeof groqData;
    } catch {
      groqData = {};
    }

    const validJson =
      extractValidJson(groqData.choices?.[0]?.message?.content) ||
      extractValidJson(groqData.error?.failed_generation);

    if (!validJson) {
      return jsonResponse({ error: 'Üretilen vaka JSON olarak çözümlenemedi.' }, 502);
    }

    const draft = JSON.parse(validJson) as Record<string, unknown>;

    // Temel sunucu tarafı yapı kontrolü ve güvenli kimlik/meta doldurma
    const titleStr = typeof draft.title === 'string' && draft.title.trim() ? draft.title.trim() : theme;
    const normalizedDraft: Record<string, unknown> = {
      ...draft,
      id: slugifyId(typeof draft.id === 'string' && draft.id.trim() ? draft.id : titleStr),
      difficulty,
      status: 'active',
      isBuiltIn: false,
      createdAt: Date.now(),
    };

    const hasBasicStructure =
      Array.isArray(normalizedDraft.suspects) &&
      normalizedDraft.suspects.length === 4 &&
      Array.isArray(normalizedDraft.folders) &&
      normalizedDraft.folders.length === 4 &&
      Array.isArray(normalizedDraft.hints) &&
      normalizedDraft.hints.length === 2 &&
      Boolean(normalizedDraft.questions && typeof normalizedDraft.questions === 'object') &&
      Boolean(normalizedDraft.resolutionStory && typeof normalizedDraft.resolutionStory === 'object');

    return jsonResponse(
      {
        caseDraft: normalizedDraft,
        model,
        basicStructureOk: hasBasicStructure,
      },
      200
    );
  } catch {
    return jsonResponse({ error: 'Vaka taslağı üretilirken sunucu hatası oluştu.' }, 500);
  }
}
