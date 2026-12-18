import type {
  FriendJoinPolicy,
  FriendshipStatus,
  UserPresenceState,
  UserProfile,
} from './types';
import {
  buildHandleKey,
  formatFullTag,
  normalizeTag,
  normalizeUsername,
  validateTag,
  validateUsername,
} from './userHandles';

export const INVITE_COOLDOWN_MS = 45_000;
export const ROOM_INVITE_TTL_MS = 10 * 60 * 1000;
export const JOIN_REQUEST_TTL_MS = 3 * 60 * 1000;
export const ONLINE_THRESHOLD_MS = 150_000; // 2.5 dakika

/** İki UID için her zaman deterministik doküman ID'si üretir (çift istek ve yarış durumunu engeller). */
export function buildPairId(uidA: string, uidB: string): string {
  const a = String(uidA || '').trim();
  const b = String(uidB || '').trim();
  return [a, b].sort().join('_');
}

export interface ParsedAddFriendTag {
  username: string;
  tag: string;
  fullTag: string;
  handleKey: string;
}

/**
 * `bilal#5454`, `bilal-5454` veya `bilal_5454` biçimindeki girişleri ayrıştırır.
 */
export function parseAddFriendTag(raw: string): ParsedAddFriendTag | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  let rawUser = '';
  let rawTag = '';

  if (trimmed.includes('#')) {
    const idx = trimmed.lastIndexOf('#');
    rawUser = trimmed.slice(0, idx);
    rawTag = trimmed.slice(idx + 1);
  } else if (trimmed.includes('-')) {
    const idx = trimmed.lastIndexOf('-');
    rawUser = trimmed.slice(0, idx);
    rawTag = trimmed.slice(idx + 1);
  } else if (trimmed.includes('_')) {
    const idx = trimmed.lastIndexOf('_');
    rawUser = trimmed.slice(0, idx);
    rawTag = trimmed.slice(idx + 1);
  } else {
    return null;
  }

  const normalizedUser = normalizeUsername(rawUser);
  const normalizedTag = normalizeTag(rawTag);
  const uCheck = validateUsername(normalizedUser);
  const tCheck = validateTag(normalizedTag);
  if (!uCheck.valid || !tCheck.valid) return null;

  return {
    username: uCheck.normalized,
    tag: tCheck.normalized,
    fullTag: formatFullTag(uCheck.normalized, tCheck.normalized),
    handleKey: buildHandleKey(uCheck.normalized, tCheck.normalized),
  };
}

/** Paylaşılabilir arkadaş ekleme linki: `https://.../?add=isim-5454` */
export function buildShareableFriendLink(origin: string, fullTag: string): string {
  const parsed = parseAddFriendTag(fullTag);
  if (!parsed) return origin;
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/?add=${encodeURIComponent(`${parsed.username}-${parsed.tag}`)}`;
}

/** Aynı gönderen -> alıcı -> oda davetinde kalan 45 sn bekleme süresini ms cinsinden döndürür. */
export function getInviteCooldownRemainingMs(
  lastSentAt: number | undefined,
  now = Date.now()
): number {
  if (typeof lastSentAt !== 'number' || !Number.isFinite(lastSentAt)) return 0;
  return Math.max(0, INVITE_COOLDOWN_MS - (now - lastSentAt));
}

export function canSendRoomInvite(
  lastSentAt: number | undefined,
  now = Date.now()
): boolean {
  return getInviteCooldownRemainingMs(lastSentAt, now) === 0;
}

export function normalizeFriendJoinPolicy(value: unknown): FriendJoinPolicy {
  return value === 'direct' ? 'direct' : 'ask';
}

export function isUserOnline(
  user: Pick<UserProfile, 'lastSeenAt' | 'privacy'>,
  now = Date.now()
): boolean {
  if (user.privacy?.showOnlineStatus === false) return false;
  if (typeof user.lastSeenAt !== 'number' || !Number.isFinite(user.lastSeenAt)) {
    return false;
  }
  return now - user.lastSeenAt <= ONLINE_THRESHOLD_MS;
}

export interface FormattedPresence {
  isOnline: boolean;
  isHidden: boolean;
  inLobby: boolean;
  inGame: boolean;
  roomCode: string | null;
  label: string;
  dot: 'online' | 'game' | 'offline';
  sortRank: number;
}

function formatOfflineAgo(lastSeenAt: number, now: number): string {
  if (!Number.isFinite(lastSeenAt) || lastSeenAt <= 0) return 'Çevrimdışı';
  const diffMin = Math.max(1, Math.floor((now - lastSeenAt) / 60_000));
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} saat önce`;
  return 'Çevrimdışı';
}

/**
 * Arkadaş listesinde gösterilecek durum etiketini ve sıralama önceliğini hesaplar.
 * `showOnlineStatus === false` ise oda bilgisi ve son görülme gizlenir.
 */
export function formatPresenceBadge(
  user: {
    lastSeenAt: number;
    privacy?: Partial<UserProfile['privacy']>;
    presence?: UserPresenceState;
  },
  getGameName: (gameId: string) => string,
  now = Date.now()
): FormattedPresence {
  if (user.privacy?.showOnlineStatus === false) {
    return {
      isOnline: false,
      isHidden: true,
      inLobby: false,
      inGame: false,
      roomCode: null,
      label: 'Çevrimdışı',
      dot: 'offline',
      sortRank: 3,
    };
  }

  const online =
    typeof user.lastSeenAt === 'number' &&
    Number.isFinite(user.lastSeenAt) &&
    now - user.lastSeenAt <= ONLINE_THRESHOLD_MS;

  if (!online) {
    return {
      isOnline: false,
      isHidden: false,
      inLobby: false,
      inGame: false,
      roomCode: null,
      label: formatOfflineAgo(user.lastSeenAt, now),
      dot: 'offline',
      sortRank: 3,
    };
  }

  const presence = user.presence;
  if (presence?.roomCode && presence.phase) {
    const gameLabel = presence.gameId ? getGameName(presence.gameId) : 'Oda';
    if (presence.phase === 'lobby') {
      return {
        isOnline: true,
        isHidden: false,
        inLobby: true,
        inGame: false,
        roomCode: presence.roomCode,
        label: presence.gameId ? `${gameLabel} lobisinde` : `Lobide (${presence.roomCode})`,
        dot: 'game',
        sortRank: 0,
      };
    }
    return {
      isOnline: true,
      isHidden: false,
      inLobby: false,
      inGame: true,
      roomCode: presence.roomCode,
      label: presence.gameId ? `${gameLabel} oynuyor` : 'Oyunda',
      dot: 'game',
      sortRank: 1,
    };
  }

  return {
    isOnline: true,
    isHidden: false,
    inLobby: false,
    inGame: false,
    roomCode: null,
    label: 'Çevrimiçi',
    dot: 'online',
    sortRank: 2,
  };
}

export interface FriendsOnlyAccessInput {
  friendsOnly?: boolean;
  isRegistered: boolean;
  uid: string | null;
  hostUid: string | null;
  friendshipStatus: FriendshipStatus | null;
  invitedUids?: string[];
}

export interface AccessDecision {
  allowed: boolean;
  reason?: string;
}

/**
 * `🔒 Sadece Arkadaşlar` oda kilidi erişim matrisi:
 * - Kilit kapalıysa herkese açık.
 * - Misafir (`!isRegistered`) engellenir.
 * - Kayıtlı kullanıcı: (a) host ise, (b) host ile arkadaş (`accepted`) ise,
 *   (c) `invitedUids` içindeyse (davet edilmiş veya katılım isteği onaylanmış) girebilir.
 */
export function canEnterFriendsOnlyRoom(
  input: FriendsOnlyAccessInput
): AccessDecision {
  if (!input.friendsOnly) {
    return { allowed: true };
  }

  if (!input.isRegistered || !input.uid) {
    return {
      allowed: false,
      reason:
        '🔒 Bu oda yalnızca oda sahibinin arkadaşlarına açık. Katılmak için hesapla giriş yapmalısın.',
    };
  }

  if (input.hostUid && input.uid === input.hostUid) {
    return { allowed: true };
  }

  if (input.friendshipStatus === 'accepted') {
    return { allowed: true };
  }

  if (Array.isArray(input.invitedUids) && input.invitedUids.includes(input.uid)) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason:
      '🔒 Bu oda yalnızca oda sahibinin arkadaşlarına veya davet ettiği oyunculara açık.',
  };
}

export interface FriendRequestValidationInput {
  requesterUid: string;
  targetUid: string;
  targetAllowFriendRequests?: boolean;
  existingFriendship?: {
    status: FriendshipStatus;
    requesterUid?: string;
    blockedBy?: string | null;
  } | null;
}

export function canSendFriendRequest(
  input: FriendRequestValidationInput
): AccessDecision {
  if (!input.requesterUid || !input.targetUid) {
    return { allowed: false, reason: 'Geçersiz kullanıcı bilgisi.' };
  }
  if (input.requesterUid === input.targetUid) {
    return { allowed: false, reason: 'Kendine arkadaşlık isteği gönderemezsin.' };
  }

  if (input.existingFriendship) {
    const { status, requesterUid, blockedBy } = input.existingFriendship;
    if (status === 'blocked') {
      if (blockedBy === input.requesterUid) {
        return {
          allowed: false,
          reason:
            'Bu kullanıcıyı engellemişsin. İstek göndermek için önce engeli kaldır.',
        };
      }
      return {
        allowed: false,
        reason: 'Bu kullanıcıya şu an arkadaşlık isteği gönderilemiyor.',
      };
    }
    if (status === 'accepted') {
      return { allowed: false, reason: 'Bu oyuncuyla zaten arkadaşsınız.' };
    }
    if (status === 'pending') {
      if (requesterUid === input.requesterUid) {
        return {
          allowed: false,
          reason: 'Bu oyuncuya zaten bekleyen bir arkadaşlık isteğin var.',
        };
      }
      return {
        allowed: false,
        reason:
          'Bu oyuncu sana zaten arkadaşlık isteği göndermiş! İstekler sekmesinden kabul edebilirsin.',
      };
    }
  }

  if (input.targetAllowFriendRequests === false) {
    return {
      allowed: false,
      reason: 'Bu oyuncu şu an yeni arkadaşlık isteklerini kapatmış.',
    };
  }

  return { allowed: true };
}
