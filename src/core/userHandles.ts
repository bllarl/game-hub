export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 16;
export const USERNAME_REGEX = /^[a-z0-9_]{3,16}$/;
export const TAG_REGEX = /^[0-9]{4}$/;

export const RESERVED_USERNAMES = new Set<string>([
  'admin',
  'administrator',
  'system',
  'sistem',
  'gamehub',
  'game_hub',
  'moderator',
  'mod',
  'root',
  'support',
  'destek',
  'yonetici',
  'staff',
  'official',
]);

const TR_CHAR_MAP: Record<string, string> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  İ: 'i',
  I: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
  Ç: 'c',
  Ğ: 'g',
  Ö: 'o',
  Ş: 's',
  Ü: 'u',
};

/**
 * Türkçe karakterleri ASCII'ye çevirir, küçük harfe indirir ve yalnızca [a-z0-9_] bırakır.
 */
export function normalizeUsername(raw: string): string {
  if (typeof raw !== 'string') return '';
  const mapped = raw
    .trim()
    .split('')
    .map((ch) => TR_CHAR_MAP[ch] ?? ch)
    .join('')
    .toLowerCase();

  return mapped
    .replace(/[\s.-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, USERNAME_MAX_LENGTH);
}

/**
 * Kullanıcının görünen adı veya e-postasından geçerli, yasaklı olmayan bir başlangıç kullanıcı adı üretir.
 */
export function suggestBaseUsername(nameOrEmail?: string | null): string {
  const raw = (nameOrEmail || '').trim();
  const baseSource = raw.includes('@') ? raw.split('@')[0] : raw;
  const candidate = normalizeUsername(baseSource);
  if (
    candidate.length >= USERNAME_MIN_LENGTH &&
    USERNAME_REGEX.test(candidate) &&
    !RESERVED_USERNAMES.has(candidate)
  ) {
    return candidate;
  }
  if (candidate.length > 0 && candidate.length < USERNAME_MIN_LENGTH) {
    const padded = `${candidate}_oyuncu`.slice(0, USERNAME_MAX_LENGTH);
    if (USERNAME_REGEX.test(padded) && !RESERVED_USERNAMES.has(padded)) {
      return padded;
    }
  }
  return 'oyuncu';
}

export function validateUsername(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeUsername(raw);
  if (normalized.length < USERNAME_MIN_LENGTH) {
    return {
      valid: false,
      normalized,
      error: `Kullanıcı adı en az ${USERNAME_MIN_LENGTH} karakter olmalı (a-z, 0-9, _).`,
    };
  }
  if (normalized.length > USERNAME_MAX_LENGTH || !USERNAME_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: `Kullanıcı adı 3–${USERNAME_MAX_LENGTH} karakter ve yalnızca küçük harf, rakam veya alt çizgi olabilir.`,
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Bu kullanıcı adı sistem tarafından ayrılmış, lütfen başka bir ad seç.',
    };
  }
  return { valid: true, normalized };
}

export function normalizeTag(raw: string): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^0-9]/g, '').slice(0, 4);
}

export function validateTag(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = normalizeTag(raw);
  if (!TAG_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Etiket kodu tam 4 rakamdan (0000–9999) oluşmalıdır.',
    };
  }
  return { valid: true, normalized };
}

export function generateRandomTag(): string {
  const num = Math.floor(Math.random() * 10000);
  return String(num).padStart(4, '0');
}

export function buildHandleKey(username: string, tag: string): string {
  return `${normalizeUsername(username)}_${normalizeTag(tag)}`;
}

export function formatFullTag(username: string, tag: string): string {
  return `${normalizeUsername(username)}#${normalizeTag(tag)}`;
}

export function parseFullTag(
  fullTag: string
): { username: string; tag: string } | null {
  if (typeof fullTag !== 'string') return null;
  const parts = fullTag.trim().split('#');
  if (parts.length !== 2) return null;
  const u = validateUsername(parts[0]);
  const t = validateTag(parts[1]);
  if (!u.valid || !t.valid) return null;
  return { username: u.normalized, tag: t.normalized };
}
