import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  type DocumentReference,
  getDoc,
  getDocFromServer,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  syncedNow,
  syncServerClock,
  toLocalTimestamps,
  toServerTimestamps,
  toServerTimestampValue,
} from './clock';
import type { GameConfigSnapshot } from './configSchema';
import { auth, db, ensureAuth } from './firebase';
import {
  computeMarathonLegScores,
  getMarathonChampions,
  mergeMarathonTotals,
  pickRandomMarathonQueue,
} from './marathon';
import {
  buildPairId,
  canEnterFriendsOnlyRoom,
} from './socialRules';
import type {
  FriendshipStatus,
  GameOutcome,
  GamePlugin,
  MarathonLegResult,
  MarathonLength,
  MarathonState,
  MatchSummaryState,
  Player,
  PlayerPresenceStatus,
  ReactionEvent,
  RefereePersona,
  Room,
  RoomStatus,
  RoomSyncMeta,
} from './types';

export interface UseRoomOptions {
  maxPlayersPerRoom?: number;
  hostTimeoutSec?: number;
  buildGameSnapshot?: (gameId: string) => GameConfigSnapshot;
  marathonEligibleGames?: GamePlugin[];
  canStartGame?: (gameId: string) => boolean;
}

const STORAGE_ROOM_KEY = 'gamehub_active_room';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL_MS = 24 * 60 * 60 * 1000; // 1 gün
const HEARTBEAT_INTERVAL_MS = 7000; // 7 saniyede bir canlılık sinyali
const HOST_TIMEOUT_MS = 18000; // 18 saniye sinyal yoksa otomatik host devri
export const MAX_ROOM_PLAYERS = 12;

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        clean[k] = stripUndefinedDeep(v);
      }
    });
    return clean as T;
  }
  return value;
}

function buildPresenceResetUpdates(
  playersMap: Record<string, Player> | undefined
): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  Object.keys(playersMap || {}).forEach((playerId) => {
    updates[`players.${playerId}.presenceStatus`] = 'ready';
  });
  return updates;
}

function buildSpectatorPromotionUpdates(
  playersMap: Record<string, Player> | undefined,
  spectatorsMap: Record<string, Player> | undefined,
  now: number,
  excludePlayerUid?: string,
  resetPresence = false,
  maxRoomPlayers = MAX_ROOM_PLAYERS
): Record<string, unknown> {
  const specs = Object.values(spectatorsMap || {}).sort(
    (a, b) => (a.joinedAt || 0) - (b.joinedAt || 0)
  );
  if (specs.length === 0) return {};

  const activeCount = Object.keys(playersMap || {}).filter((id) => id !== excludePlayerUid).length;
  const availableSlots = Math.max(0, maxRoomPlayers - activeCount);
  if (availableSlots === 0) return {};

  const updates: Record<string, unknown> = {};
  specs.slice(0, availableSlots).forEach((spec) => {
    updates[`players.${spec.uid}`] = {
      ...spec,
      wantsToJoin: false,
      presenceStatus: resetPresence ? 'ready' : spec.presenceStatus || 'ready',
      lastSeen: now,
    };
    updates[`spectators.${spec.uid}`] = deleteField();
  });
  return updates;
}

function buildRoomHygieneCleanup(room: Room): Record<string, unknown> {
  const activeMemberIds = new Set<string>([
    ...Object.keys(room.players || {}),
    ...Object.keys(room.spectators || {}),
  ]);
  const activeVoiceIds = new Set<string>(
    Object.keys(room.voicePeers || {}).filter((id) => activeMemberIds.has(id))
  );
  const cleanup: Record<string, unknown> = {};

  Object.keys(room.reactions || {}).forEach((senderKey) => {
    if (!activeMemberIds.has(senderKey)) {
      cleanup[`reactions.${senderKey}`] = deleteField();
    }
  });

  Object.keys(room.voiceSignals || {}).forEach((pairKey) => {
    const parts = pairKey.split('_');
    const isStalePair =
      parts.length !== 2 ||
      !activeMemberIds.has(parts[0]) ||
      !activeMemberIds.has(parts[1]) ||
      !activeVoiceIds.has(parts[0]) ||
      !activeVoiceIds.has(parts[1]);
    if (isStalePair) {
      cleanup[`voiceSignals.${pairKey}`] = deleteField();
    }
  });

  return cleanup;
}

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function nextRoomExpiryDate(): string {
  return new Date(Date.now() + ROOM_TTL_MS).toISOString();
}

function normalizePlayerName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
}

function pickNextHostCandidate(
  playersMap: Record<string, Player>,
  excludeUid: string,
  nowMs: number,
  hostTimeoutMs = HOST_TIMEOUT_MS
): Player | null {
  const others = Object.values(playersMap || {}).filter((p) => p && p.uid !== excludeUid);
  if (others.length === 0) return null;

  const activeOthers = others.filter(
    (p) => typeof p.lastSeen === 'number' && nowMs - p.lastSeen <= hostTimeoutMs
  );
  const pool = activeOthers.length > 0 ? activeOthers : others;

  pool.sort(
    (a, b) => (a.joinedAt || 0) - (b.joinedAt || 0) || a.uid.localeCompare(b.uid)
  );
  return pool[0] || null;
}

async function cleanupExpiredRooms(): Promise<void> {
  try {
    const nowIso = new Date().toISOString();
    const cutoffMs = Date.now() - ROOM_TTL_MS;
    const roomsCol = collection(db, 'rooms');

    const [expiredByDateSnap, legacyExpiredSnap] = await Promise.all([
      getDocs(query(roomsCol, where('expiresAt', '<', nowIso), limit(20))),
      getDocs(query(roomsCol, where('createdAt', '<', cutoffMs), limit(20))),
    ]);

    const refsToDelete = new Map<string, DocumentReference>();

    expiredByDateSnap.forEach((docSnap) => {
      refsToDelete.set(docSnap.id, docSnap.ref);
    });

    legacyExpiredSnap.forEach((docSnap) => {
      const data = docSnap.data() as Partial<Room>;
      if (typeof data.expiresAt === 'string' && data.expiresAt >= nowIso) {
        return;
      }
      refsToDelete.set(docSnap.id, docSnap.ref);
    });

    if (refsToDelete.size === 0) return;

    const batch = writeBatch(db);
    refsToDelete.forEach((ref) => batch.delete(ref));
    await batch.commit();
  } catch (err) {
    console.warn('cleanupExpiredRooms skipped:', err);
  }
}

export function getRoomCodeFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('room')?.trim().toUpperCase();
  return code && code.length === 4 ? code : null;
}

export function isInviteLinkFromUrl(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.get('invite') === '1';
}

export function getAddFriendTagFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('add')?.trim();
  return raw ? raw : null;
}

export function getSocialTabFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('social')?.trim();
  return raw ? raw : null;
}

export function clearUrlQueryParams(keys: string[]) {
  const url = new URL(window.location.href);
  let changed = false;
  keys.forEach((k) => {
    if (url.searchParams.has(k)) {
      url.searchParams.delete(k);
      changed = true;
    }
  });
  if (changed) {
    window.history.replaceState({}, '', url.pathname + url.search);
  }
}

function setRoomCodeInUrl(code: string | null) {
  const url = new URL(window.location.href);
  if (code) {
    url.searchParams.set('room', code);
    url.searchParams.delete('invite');
    sessionStorage.setItem(STORAGE_ROOM_KEY, code);
  } else {
    url.searchParams.delete('room');
    url.searchParams.delete('invite');
    sessionStorage.removeItem(STORAGE_ROOM_KEY);
  }
  window.history.replaceState({}, '', url.pathname + url.search);
}

export function useRoom(options?: UseRoomOptions) {
  const [uid, setUid] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [roomSyncMeta, setRoomSyncMeta] = useState<RoomSyncMeta>({
    fromCache: false,
    hasPendingWrites: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [hostMigrationNotice, setHostMigrationNotice] = useState<string | null>(null);

  const leavingRef = useRef<boolean>(false);
  const confirmedMemberRef = useRef<boolean>(false);
  const roomRefLatest = useRef<Room | null>(null);
  const prevHostRef = useRef<{ roomCode: string; hostId: string } | null>(null);
  const migrationInFlightRef = useRef<boolean>(false);
  const optionsRef = useRef<UseRoomOptions | undefined>(options);
  optionsRef.current = options;

  const getMaxPlayers = () =>
    Math.min(20, Math.max(4, optionsRef.current?.maxPlayersPerRoom ?? MAX_ROOM_PLAYERS));
  const getHostTimeoutMs = () =>
    Math.min(60000, Math.max(8000, (optionsRef.current?.hostTimeoutSec ?? 18) * 1000));
  const buildSnapshotState = (gameId: string): Record<string, unknown> => {
    const snap = optionsRef.current?.buildGameSnapshot?.(gameId);
    return snap ? { configSnapshot: snap } : {};
  };

  roomRefLatest.current = room;

  // 0. Uygulama açılışında sunucu saatini senkronize et
  useEffect(() => {
    syncServerClock();
  }, []);

  // 1. Oturum takibi (aktif Google oturumu korunur, yoksa anonim oturum açılır)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUid(user.uid);
      } else {
        ensureAuth().catch((err) => {
          console.error('Auth error:', err);
          setError('Sunucuya bağlanılamadı. Lütfen sayfayı yenile.');
        });
      }
    });
    return () => unsubscribe();
  }, []);

  // 2. Sayfa yenilenince URL veya sessionStorage üzerinden odaya otomatik geri bağlan
  useEffect(() => {
    if (!uid || roomCode) return;

    const savedCode = getRoomCodeFromUrl() || sessionStorage.getItem(STORAGE_ROOM_KEY);
    if (!savedCode) return;

    let cancelled = false;

    async function tryReconnect(code: string) {
      try {
        await syncServerClock();
        const snap = await getDoc(doc(db, 'rooms', code));
        if (cancelled) return;

        if (!snap.exists()) {
          setRoomCodeInUrl(null);
          return;
        }

        const data = snap.data() as Room;
        const isInRoom = Boolean(
          uid && (data.players?.[uid] || data.spectators?.[uid])
        );
        if (isInRoom) {
          setRoomCodeInUrl(code);
          setRoomCode(code);
        }
      } catch {
        // Sessizce giriş ekranında kal
      }
    }

    tryReconnect(savedCode);

    return () => {
      cancelled = true;
    };
  }, [uid, roomCode]);

  // 3. Aktif odayı gerçek zamanlı dinle (kick kontrolü + önbellek koruması + saat düzeltmesi)
  useEffect(() => {
    if (!roomCode) {
      confirmedMemberRef.current = false;
      prevHostRef.current = null;
      setHostMigrationNotice(null);
      setRoom(null);
      setRoomSyncMeta({ fromCache: false, hasPendingWrites: false });
      return;
    }

    confirmedMemberRef.current = false;
    const roomDocRef = doc(db, 'rooms', roomCode);

    const unsubscribe = onSnapshot(
      roomDocRef,
      { includeMetadataChanges: true },
      (snap) => {
        if (leavingRef.current) return;

        setRoomSyncMeta({
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        });

        if (!snap.exists()) {
          if (snap.metadata.fromCache && !confirmedMemberRef.current) return;
          confirmedMemberRef.current = false;
          setRoom(null);
          setRoomCode(null);
          setRoomCodeInUrl(null);
          return;
        }

        const raw = snap.data() as Room;
        const isMember = Boolean(
          uid && (raw.players?.[uid] || raw.spectators?.[uid])
        );

        if (!isMember) {
          if (!confirmedMemberRef.current && snap.metadata.fromCache) {
            return;
          }

          const wasKicked = confirmedMemberRef.current;
          confirmedMemberRef.current = false;
          setRoom(null);
          setRoomCode(null);
          setRoomCodeInUrl(null);
          if (wasKicked) {
            setError('Oda kurucusu tarafından odadan çıkarıldın.');
          }
          return;
        }

        confirmedMemberRef.current = true;

        // Otomatik host devri gerçekleştiyse odadaki oyunculara bildir
        const prevHost = prevHostRef.current;
        if (
          prevHost &&
          prevHost.roomCode === raw.roomCode &&
          prevHost.hostId !== raw.hostId &&
          raw.players?.[prevHost.hostId]
        ) {
          const oldHostName = raw.players[prevHost.hostId]?.name || 'Önceki kurucu';
          const newHostName = raw.players?.[raw.hostId]?.name || 'Yeni kurucu';
          if (raw.hostId === uid) {
            setHostMigrationNotice(
              `👑 ${oldHostName} bağlantısı koptuğu için oda kuruculuğu sana devredildi!`
            );
          } else {
            setHostMigrationNotice(
              `👑 ${oldHostName} bağlantısı koptuğu için oda kuruculuğu ${newHostName} kişisine devredildi.`
            );
          }
        }
        prevHostRef.current = { roomCode: raw.roomCode, hostId: raw.hostId };

        const normalizedRoom: Room = {
          ...raw,
          gameState: toLocalTimestamps(raw.gameState || {}),
        };
        setRoom(normalizedRoom);
      },
      (err) => {
        console.error('Room snapshot error:', err);
        setError('Oda bağlantısı koptu.');
      }
    );

    return () => unsubscribe();
  }, [roomCode, uid]);

  // 3B. Canlılık Sinyali (Heartbeat) — Bağlı olunduğu sürece lastSeen güncellenir
  useEffect(() => {
    if (!roomCode || !uid) return;

    const sendHeartbeat = async () => {
      if (leavingRef.current || !confirmedMemberRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const currentRoom = roomRefLatest.current;
      if (!currentRoom || currentRoom.roomCode !== roomCode) return;

      const bucket = currentRoom.players?.[uid]
        ? 'players'
        : currentRoom.spectators?.[uid]
        ? 'spectators'
        : null;
      if (!bucket) return;

      try {
        await updateDoc(doc(db, 'rooms', roomCode), {
          [`${bucket}.${uid}.lastSeen`]: syncedNow(),
        });
      } catch {
        // Ağ geçici kesilirse bir sonraki periyotta tekrar dener
      }
    };

    const initialTimer = setTimeout(() => {
      void sendHeartbeat();
    }, 1000);

    const interval = setInterval(() => {
      void sendHeartbeat();
    }, HEARTBEAT_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void sendHeartbeat();
      }
    };

    const handleOnlineReconnect = async () => {
      if (leavingRef.current) return;
      void syncServerClock();
      void sendHeartbeat();
      try {
        const freshSnap = await getDocFromServer(doc(db, 'rooms', roomCode));
        if (leavingRef.current) return;
        if (!freshSnap.exists()) return;
        const freshRaw = freshSnap.data() as Room;
        const stillMember = Boolean(
          freshRaw.players?.[uid] || freshRaw.spectators?.[uid]
        );
        if (stillMember) {
          setRoomSyncMeta({ fromCache: false, hasPendingWrites: false });
          setRoom({
            ...freshRaw,
            gameState: toLocalTimestamps(freshRaw.gameState || {}),
          });
        }
      } catch {
        // onSnapshot yeniden bağlandığında güncel sunucu durumunu aktarır
      }
    };

    window.addEventListener('focus', handleVisibility);
    window.addEventListener('online', handleOnlineReconnect);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
      window.removeEventListener('focus', handleVisibility);
      window.removeEventListener('online', handleOnlineReconnect);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [roomCode, uid]);

  // 3C. Otomatik Host Devri Denetleyicisi — Kurucu 18sn çevrimdışı kalırsa yetkiyi devral
  useEffect(() => {
    if (!roomCode || !uid) return;

    const checkAndMigrateHost = async () => {
      if (leavingRef.current || migrationInFlightRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const currentRoom = roomRefLatest.current;
      if (!currentRoom || currentRoom.roomCode !== roomCode) return;
      if (currentRoom.hostId === uid) return;

      // Sadece aktif oyuncular host olabilir
      if (!currentRoom.players?.[uid]) return;

      const now = syncedNow();
      const hostTimeoutMs = getHostTimeoutMs();
      const hostPlayer = currentRoom.players?.[currentRoom.hostId];
      const hostMissing = !hostPlayer;
      const hostTimedOut =
        Boolean(hostPlayer) &&
        typeof hostPlayer.lastSeen === 'number' &&
        now - hostPlayer.lastSeen > hostTimeoutMs;

      if (!hostMissing && !hostTimedOut) return;

      const nextHost = pickNextHostCandidate(
        currentRoom.players,
        currentRoom.hostId,
        now,
        hostTimeoutMs
      );
      if (!nextHost) return;

      // Öncelik 1. adayda; eğer 1. aday da 4sn içinde devralmazsa 2. aday devreye girer
      const staleDuration = hostPlayer?.lastSeen ? now - hostPlayer.lastSeen : hostTimeoutMs + 5000;
      const isPrimaryCandidate = nextHost.uid === uid;
      if (!isPrimaryCandidate && staleDuration < hostTimeoutMs + 4000) return;

      migrationInFlightRef.current = true;
      try {
        const roomDocRef = doc(db, 'rooms', roomCode);
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomDocRef);
          if (!snap.exists()) return;

          const latest = snap.data() as Room;
          if (latest.hostId === uid) return;
          if (!latest.players?.[uid]) return;

          const txNow = syncedNow();
          const latestHost = latest.players?.[latest.hostId];
          const stillMissing = !latestHost;
          const stillTimedOut =
            Boolean(latestHost) &&
            typeof latestHost.lastSeen === 'number' &&
            txNow - latestHost.lastSeen > hostTimeoutMs;

          if (!stillMissing && !stillTimedOut) return;

          const chosenHost = pickNextHostCandidate(
            latest.players,
            latest.hostId,
            txNow,
            hostTimeoutMs
          );
          const targetHostId = chosenHost ? chosenHost.uid : uid;

          const targetHostPlayer = latest.players?.[targetHostId];
          const migrationUpdates: Record<string, unknown> = {
            hostId: targetHostId,
            hostUid: targetHostId,
            [`players.${uid}.lastSeen`]: txNow,
            expiresAt: nextRoomExpiryDate(),
          };
          if (latest.friendsOnly && !targetHostPlayer?.isRegistered) {
            migrationUpdates.friendsOnly = false;
          }
          tx.update(roomDocRef, migrationUpdates);
        });
      } catch (err) {
        console.warn('Auto host migration skipped:', err);
      } finally {
        migrationInFlightRef.current = false;
      }
    };

    const interval = setInterval(() => {
      void checkAndMigrateHost();
    }, 3000);

    return () => clearInterval(interval);
  }, [roomCode, uid]);

  // Bildirimi 7 saniye sonra otomatik kapat
  useEffect(() => {
    if (!hostMigrationNotice) return;
    const timer = setTimeout(() => setHostMigrationNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [hostMigrationNotice]);

  // 4. Yeni oda kur (arka planda 1 günden eski odaları da temizler)
  async function createRoom(
    playerName: string,
    avatar = '🦊',
    identity?: { isRegistered?: boolean; fullTag?: string; friendsOnly?: boolean }
  ) {
    const trimmed = playerName.trim().replace(/\s+/g, ' ');
    if (!uid || !trimmed) return;

    leavingRef.current = false;
    setLoading(true);
    setError(null);

    void cleanupExpiredRooms();

    try {
      await syncServerClock();

      let code = generateRoomCode();
      let roomDocRef = doc(db, 'rooms', code);
      let existing = await getDoc(roomDocRef);

      let attempts = 0;
      while (existing.exists() && attempts < 5) {
        code = generateRoomCode();
        roomDocRef = doc(db, 'rooms', code);
        existing = await getDoc(roomDocRef);
        attempts++;
      }

      const now = syncedNow();
      const isReg = Boolean(identity?.isRegistered);
      const cleanFullTag =
        isReg && typeof identity?.fullTag === 'string' && identity.fullTag.trim()
          ? identity.fullTag.trim().slice(0, 24)
          : undefined;
      const hostPlayer: Player = {
        uid,
        name: trimmed,
        avatar,
        isRegistered: isReg,
        ...(cleanFullTag ? { fullTag: cleanFullTag } : {}),
        score: 0,
        trophies: 0,
        winStreak: 0,
        isReady: false,
        presenceStatus: 'ready',
        joinedAt: now,
        lastSeen: now,
      };
      const newRoom: Room = {
        roomCode: code,
        hostId: uid,
        hostUid: uid,
        friendsOnly: isReg ? Boolean(identity?.friendsOnly) : false,
        invitedUids: [],
        status: 'LOBBY',
        gameId: '',
        refereePersona: 'standard',
        players: {
          [uid]: hostPlayer,
        },
        spectators: {},
        reactions: {},
        gameState: {},
        createdAt: now,
        expiresAt: nextRoomExpiryDate(),
      };

      await setDoc(roomDocRef, newRoom);
      setRoomCodeInUrl(code);
      setRoomCode(code);
    } catch (err) {
      console.error('createRoom error:', err);
      setError('Oda oluşturulamadı. Tekrar dene.');
    } finally {
      setLoading(false);
    }
  }

  // 5. Mevcut odaya katıl (Aynı isim kontrolü + Sadece Arkadaşlar kilidi + oyun oynanıyorsa otomatik Seyirci Modu)
  async function joinRoom(
    codeInput: string,
    playerName: string,
    avatar = '🦊',
    identity?: { isRegistered?: boolean; fullTag?: string }
  ): Promise<boolean> {
    const trimmedName = playerName.trim().replace(/\s+/g, ' ');
    const normalizedCode = codeInput.trim().toUpperCase();
    if (!uid || !trimmedName || normalizedCode.length !== 4) return false;

    leavingRef.current = false;
    setLoading(true);
    setError(null);

    try {
      await syncServerClock();

      const roomDocRef = doc(db, 'rooms', normalizedCode);
      const targetNormName = normalizePlayerName(trimmedName);

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomDocRef);

        if (!snap.exists()) {
          throw new Error('ROOM_NOT_FOUND');
        }

        const data = snap.data() as Room;
        const isReg = Boolean(identity?.isRegistered);
        const alreadyOccupant = Boolean(data.players?.[uid] || data.spectators?.[uid]);

        // 🔒 Sadece Arkadaşlar oda kilidi denetimi
        if (data.friendsOnly && !alreadyOccupant) {
          const roomHostUid = data.hostUid || data.hostId || null;
          let friendshipStatus: FriendshipStatus | null = null;
          if (
            isReg &&
            roomHostUid &&
            roomHostUid !== uid &&
            !(Array.isArray(data.invitedUids) && data.invitedUids.includes(uid))
          ) {
            const pairSnap = await tx.get(
              doc(db, 'friendships', buildPairId(uid, roomHostUid))
            );
            if (pairSnap.exists()) {
              const st = pairSnap.data()?.status;
              if (st === 'accepted' || st === 'pending' || st === 'blocked') {
                friendshipStatus = st;
              }
            }
          }

          const access = canEnterFriendsOnlyRoom({
            friendsOnly: true,
            isRegistered: isReg,
            uid,
            hostUid: roomHostUid,
            friendshipStatus,
            invitedUids: data.invitedUids,
          });
          if (!access.allowed) {
            throw new Error(`FRIENDS_ONLY:${access.reason || 'Bu oda yalnızca arkadaşlara açık.'}`);
          }
        }

        const allOccupants = [
          ...Object.values(data.players || {}),
          ...Object.values(data.spectators || {}),
        ];

        const hasDuplicateName = allOccupants.some(
          (p) => p.uid !== uid && normalizePlayerName(p.name || '') === targetNormName
        );

        if (hasDuplicateName) {
          throw new Error('NAME_TAKEN');
        }

        const now = syncedNow();
        const maxPlayers = getMaxPlayers();
        const hostTimeoutMs = getHostTimeoutMs();
        const existingPlayer = data.players?.[uid];
        const existingSpectator = data.spectators?.[uid];
        const activePlayerCount = Object.keys(data.players || {}).length;
        const isRoomFull = activePlayerCount >= maxPlayers && !existingPlayer;
        const joinAsSpectator = (data.status === 'PLAYING' || isRoomFull) && !existingPlayer;
        const targetBucket = joinAsSpectator ? 'spectators' : 'players';
        const cleanFullTag =
          isReg && typeof identity?.fullTag === 'string' && identity.fullTag.trim()
            ? identity.fullTag.trim().slice(0, 24)
            : undefined;
        const playerObj: Player = {
          uid,
          name: trimmedName,
          avatar,
          isRegistered: isReg,
          ...(cleanFullTag ? { fullTag: cleanFullTag } : {}),
          score: existingPlayer?.score || 0,
          trophies: existingPlayer?.trophies || 0,
          winStreak: existingPlayer?.winStreak || 0,
          isReady: false,
          presenceStatus: existingPlayer?.presenceStatus || existingSpectator?.presenceStatus || 'ready',
          wantsToJoin: joinAsSpectator ? Boolean(existingSpectator?.wantsToJoin) : false,
          joinedAt: existingPlayer?.joinedAt || existingSpectator?.joinedAt || now,
          lastSeen: now,
        };

        const updates: Record<string, unknown> = {
          [`${targetBucket}.${uid}`]: playerObj,
          expiresAt: nextRoomExpiryDate(),
        };

        if (!joinAsSpectator && existingSpectator) {
          updates[`spectators.${uid}`] = deleteField();
        }

        // Eğer odadaki mevcut host zaten uzun süredir kopuksa yeni katılan aktif oyuncu host olsun
        const currentHost = data.players?.[data.hostId];
        if (
          !joinAsSpectator &&
          (!currentHost ||
            (typeof currentHost.lastSeen === 'number' &&
              now - currentHost.lastSeen > hostTimeoutMs))
        ) {
          updates.hostId = uid;
          updates.hostUid = uid;
          if (data.friendsOnly && !isReg) {
            updates.friendsOnly = false;
          }
        }

        tx.update(roomDocRef, updates);
      });

      setRoomCodeInUrl(normalizedCode);
      setRoomCode(normalizedCode);
      return true;
    } catch (err) {
      const msg = (err as Error).message || '';
      if (msg === 'ROOM_NOT_FOUND') {
        setError('Bu kodla bir oda bulunamadı.');
        return false;
      }
      if (msg === 'NAME_TAKEN') {
        setError(`"${trimmedName}" ismi bu odada zaten kullanılıyor. Lütfen farklı bir isim yaz.`);
        return false;
      }
      if (msg.startsWith('FRIENDS_ONLY:')) {
        setError(msg.slice('FRIENDS_ONLY:'.length));
        return false;
      }
      console.error('joinRoom error:', err);
      setError('Odaya katılınamadı. Kodu kontrol et.');
      return false;
    } finally {
      setLoading(false);
    }
  }

  // 6. Odadan çık (Host çıkarsa liderliği aktif oyuncuya devret, oda tamamen boşalırsa sil)
  async function leaveRoom() {
    leavingRef.current = true;
    confirmedMemberRef.current = false;

    if (!room || !uid) {
      setRoom(null);
      setRoomCode(null);
      setRoomCodeInUrl(null);
      leavingRef.current = false;
      return;
    }

    const currentCode = room.roomCode;
    const roomDocRef = doc(db, 'rooms', currentCode);
    const isSpectator = Boolean(room.spectators?.[uid] && !room.players?.[uid]);
    const remainingPlayerIds = Object.keys(room.players || {}).filter((id) => id !== uid);
    const remainingSpectatorIds = Object.keys(room.spectators || {}).filter((id) => id !== uid);

    setRoom(null);
    setRoomCode(null);
    setRoomCodeInUrl(null);
    setError(null);

    try {
      if (remainingPlayerIds.length === 0 && remainingSpectatorIds.length === 0) {
        await deleteDoc(roomDocRef);
        return;
      }

      const signalCleanup: Record<string, unknown> = {};
      Object.keys(room.voiceSignals || {}).forEach((pairKey) => {
        if (pairKey.startsWith(`${uid}_`) || pairKey.endsWith(`_${uid}`)) {
          signalCleanup[`voiceSignals.${pairKey}`] = deleteField();
        }
      });

      if (isSpectator) {
        await updateDoc(roomDocRef, {
          [`spectators.${uid}`]: deleteField(),
          [`voicePeers.${uid}`]: deleteField(),
          ...signalCleanup,
        });
        return;
      }

      const updates: Record<string, unknown> = {
        [`players.${uid}`]: deleteField(),
        [`voicePeers.${uid}`]: deleteField(),
        ...signalCleanup,
      };

      if (room.hostId === uid) {
        const now = syncedNow();
        if (remainingPlayerIds.length > 0) {
          const nextHost = pickNextHostCandidate(room.players || {}, uid, now);
          const nextHostId = nextHost ? nextHost.uid : remainingPlayerIds[0];
          updates.hostId = nextHostId;
          updates.hostUid = nextHostId;
          if (room.friendsOnly && !room.players?.[nextHostId]?.isRegistered) {
            updates.friendsOnly = false;
          }
          if (room.status === 'LOBBY' && remainingSpectatorIds.length > 0) {
            Object.assign(
              updates,
              buildSpectatorPromotionUpdates(
                room.players,
                room.spectators,
                now,
                uid,
                false,
                getMaxPlayers()
              )
            );
          }
        } else if (remainingSpectatorIds.length > 0) {
          const promotedId = remainingSpectatorIds[0];
          updates[`players.${promotedId}`] = {
            ...room.spectators?.[promotedId],
            lastSeen: now,
          };
          updates[`spectators.${promotedId}`] = deleteField();
          updates.hostId = promotedId;
          updates.hostUid = promotedId;
          if (room.friendsOnly && !room.spectators?.[promotedId]?.isRegistered) {
            updates.friendsOnly = false;
          }
          updates.status = 'LOBBY';
          updates.gameState = {};
          updates.marathon = deleteField();
        }
      } else if (room.status === 'LOBBY' && remainingSpectatorIds.length > 0) {
        Object.assign(
          updates,
          buildSpectatorPromotionUpdates(
            room.players,
            room.spectators,
            syncedNow(),
            uid,
            false,
            getMaxPlayers()
          )
        );
      }

      await updateDoc(roomDocRef, updates);
    } catch (err) {
      console.error('leaveRoom error:', err);
    } finally {
      leavingRef.current = false;
    }
  }

  // 7. Host: AFK / istenmeyen oyuncuyu veya seyirciyi odadan çıkar
  async function kickPlayer(targetUid: string) {
    if (!room || !uid || room.hostId !== uid || targetUid === uid) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    const updates: Record<string, unknown> = {
      [`voicePeers.${targetUid}`]: deleteField(),
    };

    Object.keys(room.voiceSignals || {}).forEach((pairKey) => {
      if (pairKey.startsWith(`${targetUid}_`) || pairKey.endsWith(`_${targetUid}`)) {
        updates[`voiceSignals.${pairKey}`] = deleteField();
      }
    });

    if (room.players?.[targetUid]) {
      updates[`players.${targetUid}`] = deleteField();
      if (room.status === 'LOBBY') {
        Object.assign(
          updates,
          buildSpectatorPromotionUpdates(
            room.players,
            room.spectators,
            syncedNow(),
            targetUid,
            false,
            getMaxPlayers()
          )
        );
      }
    }
    if (room.spectators?.[targetUid]) {
      updates[`spectators.${targetUid}`] = deleteField();
    }

    await updateDoc(roomDocRef, updates);
  }

  // 8. Anlık tepki emojisi gönder
  async function sendReaction(emoji: string) {
    if (!room || !uid) return;
    const me = room.players?.[uid] || room.spectators?.[uid];
    if (!me) return;

    const reaction: ReactionEvent = {
      id: `${uid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      emoji,
      senderUid: uid,
      senderName: me.name,
      senderAvatar: me.avatar || '🎮',
      createdAt: Date.now(),
    };

    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      [`reactions.${uid}`]: reaction,
    });
  }

  // 8B. Lobi durum rozeti (Hazır / Çayda / Telefonda)
  async function setPresenceStatus(status: PlayerPresenceStatus) {
    if (!room || !uid) return;
    const bucket = room.players?.[uid]
      ? 'players'
      : room.spectators?.[uid]
      ? 'spectators'
      : null;
    if (!bucket) return;

    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      [`${bucket}.${uid}.presenceStatus`]: status,
      [`${bucket}.${uid}.lastSeen`]: syncedNow(),
    });
  }

  // 8B-1. Odadaki oyuncunun avatarını güvenli fallback ile senkronize et (ör. avatar silindiğinde)
  async function syncPlayerAvatar(nextAvatar: string) {
    if (!room || !uid || !nextAvatar.trim()) return;
    const bucket = room.players?.[uid]
      ? 'players'
      : room.spectators?.[uid]
      ? 'spectators'
      : null;
    if (!bucket) return;
    const currentAvatar =
      bucket === 'players' ? room.players?.[uid]?.avatar : room.spectators?.[uid]?.avatar;
    if (currentAvatar === nextAvatar) return;

    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      [`${bucket}.${uid}.avatar`]: nextAvatar.trim().slice(0, 12),
    });
  }

  // 8B-1b. Profil düzenlemesi sonrası odadaki oyuncu kimliğini canlı güncelle
  async function syncPlayerIdentity(updates: {
    name?: string;
    avatar?: string;
    isRegistered?: boolean;
    fullTag?: string | null;
  }) {
    if (!room || !uid) return;
    const bucket = room.players?.[uid]
      ? 'players'
      : room.spectators?.[uid]
      ? 'spectators'
      : null;
    if (!bucket) return;

    const payload: Record<string, unknown> = {};
    if (typeof updates.name === 'string' && updates.name.trim()) {
      payload[`${bucket}.${uid}.name`] = updates.name.trim().slice(0, 20);
    }
    if (typeof updates.avatar === 'string' && updates.avatar.trim()) {
      payload[`${bucket}.${uid}.avatar`] = updates.avatar.trim().slice(0, 12);
    }
    if (typeof updates.isRegistered === 'boolean') {
      payload[`${bucket}.${uid}.isRegistered`] = updates.isRegistered;
    }
    if (updates.fullTag === null) {
      payload[`${bucket}.${uid}.fullTag`] = deleteField();
    } else if (typeof updates.fullTag === 'string' && updates.fullTag.trim()) {
      payload[`${bucket}.${uid}.fullTag`] = updates.fullTag.trim().slice(0, 24);
    }

    if (Object.keys(payload).length === 0) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, payload);
  }

  // 8B-2. Seyirci sonradan katılım (Drop-in) talebi aç/kapat
  async function setWantsToJoin(wants: boolean) {
    if (!room || !uid) return;
    if (!room.spectators?.[uid] || room.players?.[uid]) return;

    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      [`spectators.${uid}.wantsToJoin`]: wants,
      [`spectators.${uid}.lastSeen`]: syncedNow(),
    });
  }

  // 8B-3. Tur geçişinde "Sonraki Tura Katıl" diyen seyircileri aktif oyuncuya terfi ettir
  async function promoteWaitingSpectators(): Promise<string[]> {
    if (!room || !uid || room.hostId !== uid) return [];
    const currentWaiting = Object.values(room.spectators || {}).filter((s) =>
      Boolean(s.wantsToJoin)
    );
    if (currentWaiting.length === 0) return [];

    const roomDocRef = doc(db, 'rooms', room.roomCode);
    const promotedUids: string[] = [];

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomDocRef);
      if (!snap.exists()) return;

      const latest = snap.data() as Room;
      if (latest.hostId !== uid || latest.status !== 'PLAYING') return;

      const waitingSpecs = Object.values(latest.spectators || {})
        .filter((s) => Boolean(s.wantsToJoin) && !latest.players?.[s.uid])
        .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));

      if (waitingSpecs.length === 0) return;

      const activeCount = Object.keys(latest.players || {}).length;
      const availableSlots = Math.max(0, getMaxPlayers() - activeCount);
      if (availableSlots === 0) return;

      const now = syncedNow();
      const updates: Record<string, unknown> = {
        expiresAt: nextRoomExpiryDate(),
      };

      waitingSpecs.slice(0, availableSlots).forEach((spec) => {
        updates[`players.${spec.uid}`] = {
          ...spec,
          wantsToJoin: false,
          presenceStatus: 'ready',
          lastSeen: now,
        };
        updates[`spectators.${spec.uid}`] = deleteField();
        promotedUids.push(spec.uid);
      });

      if (promotedUids.length > 0) {
        tx.update(roomDocRef, updates);
      }
    });

    return promotedUids;
  }

  // 8C. Gizli Oyuncu Kasası (`rooms/{roomCode}/secrets/{uid}`) — Host veya Şifre Avcısı düello kurucusu yazar
  async function writePlayerSecrets(
    secretsByUid: Record<string, Record<string, unknown>>
  ) {
    if (!room || !uid || room.hostId !== uid) return;
    const entries = Object.entries(secretsByUid);
    if (entries.length === 0) return;

    const now = syncedNow();
    const batch = writeBatch(db);
    entries.forEach(([targetUid, payload]) => {
      if (!targetUid) return;
      const secretRef = doc(db, 'rooms', room.roomCode, 'secrets', targetUid);
      batch.set(secretRef, {
        ...stripUndefinedDeep(payload),
        updatedAt: now,
      });
    });
    await batch.commit();
  }

  async function writePlayerSecret(
    targetUid: string,
    payload: Record<string, unknown>
  ) {
    if (!room || !uid || !targetUid) return;
    const isDuelOpponentWrite =
      room.status === 'PLAYING' &&
      room.gameId === 'code-breaker' &&
      Boolean(room.players?.[uid]) &&
      Boolean(room.players?.[targetUid]) &&
      targetUid !== uid;
    if (room.hostId !== uid && !isDuelOpponentWrite) return;

    const secretRef = doc(db, 'rooms', room.roomCode, 'secrets', targetUid);
    await setDoc(secretRef, {
      ...stripUndefinedDeep(payload),
      updatedAt: syncedNow(),
    });
  }

  async function clearPlayerSecrets(targetUids?: string[]) {
    if (!room || !uid || room.hostId !== uid) return;
    const knownUids = new Set<string>([
      ...(targetUids || []),
      ...Object.keys(room.players || {}),
      ...Object.keys(room.spectators || {}),
    ]);
    if (knownUids.size === 0) return;

    try {
      const batch = writeBatch(db);
      knownUids.forEach((memberUid) => {
        if (!memberUid) return;
        batch.delete(doc(db, 'rooms', room.roomCode, 'secrets', memberUid));
      });
      await batch.commit();
    } catch (err) {
      console.warn('clearPlayerSecrets skipped:', err);
    }
  }

  // 9. Oyun sonu kupa & galibiyet serisi ödüllendirme (idempotent transaction; ranked / faction / coop uyumlu)
  async function awardGameTrophies(winnerUids: string[], outcome?: GameOutcome) {
    if (!room || !uid || room.hostId !== uid) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomDocRef);
      if (!snap.exists()) return;

      const latest = snap.data() as Room;
      if (latest.hostId !== uid) return;
      if (latest.status !== 'PLAYING') return;

      const latestGs = (latest.gameState || {}) as { trophyAwarded?: boolean };
      if (latestGs.trophyAwarded) return;

      const resolvedWinners = Array.isArray(outcome?.winnerUids)
        ? outcome.winnerUids
        : winnerUids;
      const activePlayersMap = latest.players || {};
      const winnerSet = new Set(
        resolvedWinners.filter((id) => Boolean(activePlayersMap[id]))
      );

      const updates: Record<string, unknown> = {
        'gameState.trophyAwarded': true,
      };

      Object.keys(activePlayersMap).forEach((playerId) => {
        if (winnerSet.has(playerId)) {
          updates[`players.${playerId}.trophies`] = increment(1);
          updates[`players.${playerId}.winStreak`] = increment(1);
        } else {
          updates[`players.${playerId}.winStreak`] = 0;
        }
      });

      tx.update(roomDocRef, updates);
    });
  }

  // 10. Oyun seç ve bilgilendirme/hazır ekranına geç (aktif maç parametrelerini configSnapshot olarak dondur)
  async function startGame(gameId: string) {
    if (!room) return;
    if (optionsRef.current?.canStartGame && !optionsRef.current.canStartGame(gameId)) {
      return;
    }
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    const updates: Record<string, unknown> = {
      gameId,
      status: 'PLAYING',
      gameState: buildSnapshotState(gameId),
      expiresAt: nextRoomExpiryDate(),
      ...buildRoomHygieneCleanup(room),
      ...buildPresenceResetUpdates(room.players),
      ...buildSpectatorPromotionUpdates(
        room.players,
        room.spectators,
        syncedNow(),
        undefined,
        true,
        getMaxPlayers()
      ),
    };

    await updateDoc(roomDocRef, updates);
    if (uid && room.hostId === uid) {
      await clearPlayerSecrets();
    }
  }

  // 11. Tüm gameState nesnesini güncelle (mevcut configSnapshot otomatik korunur)
  async function updateGameState(newState: Record<string, unknown>) {
    if (!room) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    const existingSnapshot = roomRefLatest.current?.gameState?.configSnapshot;
    const mergedState =
      newState.configSnapshot === undefined && existingSnapshot !== undefined
        ? { ...newState, configSnapshot: existingSnapshot }
        : newState;
    await updateDoc(roomDocRef, {
      gameState: toServerTimestamps(stripUndefinedDeep(mergedState)),
    });
  }

  // 12. Kısmi alt alan güncellemesi
  async function patchGameState(path: string, value: unknown) {
    if (!room) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      [`gameState.${path}`]: toServerTimestampValue(path, value),
    });
  }

  // 13. Oda durumunu değiştir
  async function updateRoomStatus(status: RoomStatus) {
    if (!room) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    const payload: Record<string, unknown> = {
      status,
      expiresAt: nextRoomExpiryDate(),
    };

    if (status === 'LOBBY') {
      payload.gameState = {};
      payload.marathon = deleteField();
      Object.assign(payload, buildRoomHygieneCleanup(room));
      Object.assign(
        payload,
        buildSpectatorPromotionUpdates(
          room.players,
          room.spectators,
          syncedNow(),
          undefined,
          false,
          getMaxPlayers()
        )
      );
    }

    await updateDoc(roomDocRef, payload);
    if (status === 'LOBBY' && uid && room.hostId === uid) {
      await clearPlayerSecrets();
    }
  }

  // 14. Parti Maratonu: Lobide canlı kurulum panelini aç (3 veya 5 oyunluk benzersiz seri)
  async function openMarathonSetup(length: MarathonLength = 3) {
    if (!room || !uid || room.hostId !== uid) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    const totalPlayerCount = Math.min(
      getMaxPlayers(),
      Object.keys(room.players || {}).length + Object.keys(room.spectators || {}).length
    );
    const queue = pickRandomMarathonQueue(
      length,
      totalPlayerCount,
      optionsRef.current?.marathonEligibleGames
    );

    const draft: MarathonState = {
      id: `mar-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      status: 'SETUP',
      length,
      queue,
      currentIndex: 0,
      results: [],
      totals: {},
      championUids: [],
      startedAt: 0,
      finishedAt: 0,
    };

    const payload: Record<string, unknown> = {
      status: 'LOBBY',
      gameId: '',
      gameState: {},
      marathon: draft,
      expiresAt: nextRoomExpiryDate(),
      ...buildSpectatorPromotionUpdates(
        room.players,
        room.spectators,
        syncedNow(),
        undefined,
        false,
        getMaxPlayers()
      ),
    };

    await updateDoc(roomDocRef, payload);
  }

  // 15. Parti Maratonu: Host kurulum taslağını canlı güncelle (misafirler salt-okunur izler)
  async function updateMarathonDraft(length: MarathonLength, queue: string[]) {
    if (!room || !uid || room.hostId !== uid) return;
    if (room.marathon?.status !== 'SETUP') return;

    const eligibleSet = optionsRef.current?.marathonEligibleGames
      ? new Set(optionsRef.current.marathonEligibleGames.map((g) => g.id))
      : null;
    const uniqueQueue = Array.from(new Set(queue))
      .filter((id) => (!eligibleSet || eligibleSet.has(id)))
      .slice(0, length);
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      'marathon.length': length,
      'marathon.queue': uniqueQueue,
      expiresAt: nextRoomExpiryDate(),
    });
  }

  // 16. Parti Maratonu: Kurulumu iptal et ve normal lobiye dön
  async function cancelMarathonSetup() {
    if (!room || !uid || room.hostId !== uid) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      marathon: deleteField(),
      expiresAt: nextRoomExpiryDate(),
    });
  }

  // 17. Parti Maratonu: Seriyi ilk oyunla başlat (bekleyen seyircileri oyunculara terfi ettir)
  async function startMarathon() {
    if (!room || !uid || room.hostId !== uid) return;
    const m = room.marathon;
    if (!m || m.status !== 'SETUP') return;
    const eligibleSet = optionsRef.current?.marathonEligibleGames
      ? new Set(optionsRef.current.marathonEligibleGames.map((g) => g.id))
      : null;
    const uniqueQueue = Array.from(new Set(m.queue || []))
      .filter((id) => (!eligibleSet || eligibleSet.has(id)))
      .slice(0, m.length);
    if (uniqueQueue.length !== m.length) return;
    if (
      optionsRef.current?.canStartGame &&
      uniqueQueue.some((id) => !optionsRef.current!.canStartGame!(id))
    ) {
      return;
    }

    const roomDocRef = doc(db, 'rooms', room.roomCode);
    const nextMarathon: MarathonState = {
      ...m,
      status: 'ACTIVE',
      queue: uniqueQueue,
      currentIndex: 0,
      results: [],
      totals: {},
      championUids: [],
      startedAt: Date.now(),
      finishedAt: 0,
    };

    const updates: Record<string, unknown> = {
      status: 'PLAYING',
      gameId: uniqueQueue[0],
      gameState: buildSnapshotState(uniqueQueue[0]),
      marathon: nextMarathon,
      expiresAt: nextRoomExpiryDate(),
      ...buildPresenceResetUpdates(room.players),
      ...buildSpectatorPromotionUpdates(
        room.players,
        room.spectators,
        syncedNow(),
        undefined,
        true,
        getMaxPlayers()
      ),
    };

    await updateDoc(roomDocRef, updates);
    await clearPlayerSecrets();
  }

  // 18. Parti Maratonu: Oyun sonu skorunu atomik Firestore transaction ile kaydet
  // Otomatik host devrine ve çift tetiklenmeye %100 dayanıklıdır.
  // Ara oyunlarda kupa dağıtılmaz; yalnızca maraton finalinde şampiyona +2 🏆 ve +1 winStreak verilir.
  async function recordMarathonGameResult(
    legIndex: number,
    gameId: string,
    gameName: string,
    rawScores: Record<string, number>
  ) {
    if (!room || !uid || room.hostId !== uid) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomDocRef);
      if (!snap.exists()) return;

      const latest = snap.data() as Room;
      if (latest.hostId !== uid) return;
      if (latest.status !== 'PLAYING') return;

      const m = latest.marathon;
      if (!m || m.status !== 'ACTIVE') return;
      if (m.currentIndex !== legIndex) return;

      const latestPhase = (latest.gameState as { phase?: string } | undefined)?.phase;
      if (latestPhase !== 'finished') return;

      const existingResults = Array.isArray(m.results) ? m.results : [];
      if (existingResults.some((r) => r.legIndex === legIndex)) return;

      const activePlayersMap = latest.players || {};
      const activePlayersList = Object.values(activePlayersMap);
      const { entries, winnerUids } = computeMarathonLegScores(activePlayersList, rawScores);

      const now = Date.now();
      const legResult: MarathonLegResult = {
        legIndex,
        gameId,
        gameName,
        completedAt: now,
        winnerUids,
        entries,
      };

      const nextResults = [...existingResults, legResult];
      const nextTotals = mergeMarathonTotals(m.totals || {}, legResult, activePlayersMap);
      const isFinalLeg = legIndex + 1 >= (m.queue || []).length;

      const updates: Record<string, unknown> = {
        gameState: {},
        expiresAt: nextRoomExpiryDate(),
      };

      // Bekleyen seyircileri yer varsa (maks. 12) bir sonraki oyun / podyum için aktif oyunculara terfi ettir
      Object.assign(
        updates,
        buildSpectatorPromotionUpdates(
          latest.players,
          latest.spectators,
          syncedNow(),
          undefined,
          false,
          getMaxPlayers()
        )
      );

      if (isFinalLeg) {
        const champions = getMarathonChampions(nextTotals);
        const finishedMarathon: MarathonState = {
          ...m,
          status: 'FINISHED',
          results: nextResults,
          totals: nextTotals,
          championUids: champions,
          finishedAt: now,
        };

        updates.status = 'FINISHED';
        updates.marathon = finishedMarathon;

        if (champions.length > 0) {
          const champSet = new Set(champions);
          Object.keys(activePlayersMap).forEach((playerId) => {
            if (champSet.has(playerId)) {
              updates[`players.${playerId}.trophies`] = increment(2);
              updates[`players.${playerId}.winStreak`] = increment(1);
            } else {
              updates[`players.${playerId}.winStreak`] = 0;
            }
          });
        }
      } else {
        const nextMarathon: MarathonState = {
          ...m,
          status: 'ACTIVE',
          results: nextResults,
          totals: nextTotals,
          championUids: [],
          finishedAt: 0,
        };
        updates.status = 'SCORING';
        updates.marathon = nextMarathon;
      }

      tx.update(roomDocRef, updates);
    });
  }

  // 19. Parti Maratonu: Ara tablodan sıradaki oyuna geç
  async function advanceMarathonNextGame() {
    if (!room || !uid || room.hostId !== uid) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomDocRef);
      if (!snap.exists()) return;

      const latest = snap.data() as Room;
      if (latest.hostId !== uid) return;
      if (latest.status !== 'SCORING') return;

      const m = latest.marathon;
      if (!m || m.status !== 'ACTIVE') return;

      const nextIndex = m.currentIndex + 1;
      const now = Date.now();
      const updates: Record<string, unknown> = {
        expiresAt: nextRoomExpiryDate(),
      };

      Object.assign(
        updates,
        buildSpectatorPromotionUpdates(
          latest.players,
          latest.spectators,
          syncedNow(),
          undefined,
          false,
          getMaxPlayers()
        )
      );

      if (nextIndex >= (m.queue || []).length) {
        const champions = getMarathonChampions(m.totals || {});
        updates.status = 'FINISHED';
        updates.gameState = {};
        updates.marathon = {
          ...m,
          status: 'FINISHED',
          championUids: champions,
          finishedAt: now,
        };

        if (champions.length > 0) {
          const champSet = new Set(champions);
          Object.keys(latest.players || {}).forEach((playerId) => {
            if (champSet.has(playerId)) {
              updates[`players.${playerId}.trophies`] = increment(2);
              updates[`players.${playerId}.winStreak`] = increment(1);
            } else {
              updates[`players.${playerId}.winStreak`] = 0;
            }
          });
        }
      } else {
        const nextGameId = m.queue[nextIndex];
        updates.status = 'PLAYING';
        updates.gameId = nextGameId;
        updates.gameState = buildSnapshotState(nextGameId);
        updates['marathon.currentIndex'] = nextIndex;
      }

      tx.update(roomDocRef, updates);
    });
  }

  // 20. Parti Maratonu: Ara tabloda sıradaki oyunu başka bir benzersiz oyunla değiştir
  async function swapUpcomingMarathonGame(newGameId: string) {
    if (!room || !uid || room.hostId !== uid) return;
    const m = room.marathon;
    if (!m || m.status !== 'ACTIVE' || room.status !== 'SCORING') return;

    const upcomingIndex = m.currentIndex + 1;
    if (upcomingIndex >= m.queue.length) return;
    if (m.queue.includes(newGameId)) return;
    if (optionsRef.current?.canStartGame && !optionsRef.current.canStartGame(newGameId)) {
      return;
    }

    const nextQueue = [...m.queue];
    nextQueue[upcomingIndex] = newGameId;

    await updateDoc(doc(db, 'rooms', room.roomCode), {
      'marathon.queue': nextQueue,
      expiresAt: nextRoomExpiryDate(),
    });
  }

  // 21. Parti Maratonu: Aktif oyunu (PLAYING) veya sıradaki oyunu (SCORING) atla
  async function skipMarathonGame() {
    if (!room || !uid || room.hostId !== uid) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomDocRef);
      if (!snap.exists()) return;

      const latest = snap.data() as Room;
      if (latest.hostId !== uid) return;
      const m = latest.marathon;
      if (!m || m.status !== 'ACTIVE') return;

      const now = Date.now();
      const targetIndex = latest.status === 'SCORING' ? m.currentIndex + 1 : m.currentIndex;
      if (targetIndex < 0 || targetIndex >= m.queue.length) return;

      const nextQueue = m.queue.filter((_, idx) => idx !== targetIndex);
      const existingResults = Array.isArray(m.results) ? m.results : [];
      const hasAnyNext =
        latest.status === 'SCORING'
          ? m.currentIndex + 1 < nextQueue.length
          : m.currentIndex < nextQueue.length;

      const updates: Record<string, unknown> = {
        expiresAt: nextRoomExpiryDate(),
      };

      Object.assign(
        updates,
        buildSpectatorPromotionUpdates(
          latest.players,
          latest.spectators,
          syncedNow(),
          undefined,
          false,
          getMaxPlayers()
        )
      );

      if (!hasAnyNext) {
        if (existingResults.length > 0) {
          const champions = getMarathonChampions(m.totals || {});
          updates.status = 'FINISHED';
          updates.gameState = {};
          updates.marathon = {
            ...m,
            queue: nextQueue,
            status: 'FINISHED',
            championUids: champions,
            finishedAt: now,
          };
          if (champions.length > 0) {
            const champSet = new Set(champions);
            Object.keys(latest.players || {}).forEach((playerId) => {
              if (champSet.has(playerId)) {
                updates[`players.${playerId}.trophies`] = increment(2);
                updates[`players.${playerId}.winStreak`] = increment(1);
              } else {
                updates[`players.${playerId}.winStreak`] = 0;
              }
            });
          }
        } else {
          updates.status = 'LOBBY';
          updates.gameId = '';
          updates.gameState = {};
          updates.marathon = deleteField();
        }
      } else if (latest.status === 'SCORING') {
        updates['marathon.queue'] = nextQueue;
      } else {
        const nextGameId = nextQueue[m.currentIndex];
        updates.status = 'PLAYING';
        updates.gameId = nextGameId;
        updates.gameState = buildSnapshotState(nextGameId);
        updates['marathon.queue'] = nextQueue;
      }

      tx.update(roomDocRef, updates);
    });
  }

  // 22. Parti Maratonu: Maratonu erken bitir (en az 1 oyun oynandıysa podyuma git, yoksa lobiye dön)
  async function finishMarathonEarly() {
    if (!room || !uid || room.hostId !== uid) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomDocRef);
      if (!snap.exists()) return;

      const latest = snap.data() as Room;
      if (latest.hostId !== uid) return;
      const m = latest.marathon;
      if (!m || m.status !== 'ACTIVE') return;

      const now = Date.now();
      const existingResults = Array.isArray(m.results) ? m.results : [];
      const updates: Record<string, unknown> = {
        gameState: {},
        expiresAt: nextRoomExpiryDate(),
      };

      Object.assign(
        updates,
        buildSpectatorPromotionUpdates(
          latest.players,
          latest.spectators,
          syncedNow(),
          undefined,
          false,
          getMaxPlayers()
        )
      );

      if (existingResults.length > 0) {
        const champions = getMarathonChampions(m.totals || {});
        updates.status = 'FINISHED';
        updates.marathon = {
          ...m,
          status: 'FINISHED',
          championUids: champions,
          finishedAt: now,
        };
        if (champions.length > 0) {
          const champSet = new Set(champions);
          Object.keys(latest.players || {}).forEach((playerId) => {
            if (champSet.has(playerId)) {
              updates[`players.${playerId}.trophies`] = increment(2);
              updates[`players.${playerId}.winStreak`] = increment(1);
            } else {
              updates[`players.${playerId}.winStreak`] = 0;
            }
          });
        }
      } else {
        updates.status = 'LOBBY';
        updates.gameId = '';
        updates.marathon = deleteField();
      }

      tx.update(roomDocRef, updates);
    });
  }

  // 23. AI Hakem Karakteri: Host odanın hakem karakterini canlı değiştirir
  async function setRefereePersona(persona: RefereePersona) {
    if (!room || !uid || room.hostId !== uid) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      refereePersona: persona,
      expiresAt: nextRoomExpiryDate(),
    });
  }

  // 24. Parti Maratonu: Final podyumu için AI maç özetini kaydet (undefined bırakmadan)
  async function setMarathonMatchSummary(summary: MatchSummaryState) {
    if (!room || !uid || room.hostId !== uid) return;
    if (!room.marathon || room.marathon.status !== 'FINISHED') return;
    const cleanSummary: MatchSummaryState = {
      matchKey: summary.matchKey,
      status: summary.status,
      persona: summary.persona,
      commentary: summary.commentary,
      titles: summary.titles,
      generatedAt: summary.generatedAt,
      ...(typeof summary.isFallback === 'boolean'
        ? { isFallback: summary.isFallback }
        : {}),
    };
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      'marathon.matchSummary': cleanSummary,
      expiresAt: nextRoomExpiryDate(),
    });
  }

  // 25. Host (kayıtlı): Sadece Arkadaşlar oda kilidini aç/kapat
  async function setRoomFriendsOnly(enabled: boolean) {
    if (!room || !uid || room.hostId !== uid) return;
    if (!room.players?.[uid]?.isRegistered) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      friendsOnly: Boolean(enabled),
      hostUid: uid,
      expiresAt: nextRoomExpiryDate(),
    });
  }

  // 26. Oda davet listesine kullanıcı ekle (`invitedUids`)
  async function addInvitedUid(targetUid: string) {
    if (!room || !uid || !targetUid) return;
    const roomDocRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomDocRef, {
      invitedUids: arrayUnion(targetUid),
      expiresAt: nextRoomExpiryDate(),
    });
  }

  return {
    room,
    roomSyncMeta,
    uid,
    error,
    loading,
    hostMigrationNotice,
    clearHostMigrationNotice: () => setHostMigrationNotice(null),
    createRoom,
    joinRoom,
    leaveRoom,
    kickPlayer,
    sendReaction,
    setPresenceStatus,
    syncPlayerAvatar,
    syncPlayerIdentity,
    setWantsToJoin,
    promoteWaitingSpectators,
    writePlayerSecrets,
    writePlayerSecret,
    clearPlayerSecrets,
    awardGameTrophies,
    startGame,
    updateGameState,
    patchGameState,
    updateRoomStatus,
    openMarathonSetup,
    updateMarathonDraft,
    cancelMarathonSetup,
    startMarathon,
    recordMarathonGameResult,
    advanceMarathonNextGame,
    swapUpcomingMarathonGame,
    skipMarathonGame,
    finishMarathonEarly,
    setRefereePersona,
    setMarathonMatchSummary,
    setRoomFriendsOnly,
    addInvitedUid,
  };
}