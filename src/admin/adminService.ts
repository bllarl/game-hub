import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { toLocalTimestamps } from '../core/clock';
import {
  buildDefaultGlobalConfig,
  CONFIG_SCHEMA_VERSION,
  mergeGlobalConfig,
  type GlobalAppConfig,
} from '../core/configSchema';
import { db } from '../core/firebase';
import type { Room } from '../core/types';

export type GameIdeaStatus = 'new' | 'reviewed' | 'planned' | 'archived';

export interface AdminGameIdea {
  id: string;
  senderName: string;
  senderUid: string;
  roomCode: string;
  summary?: {
    title?: string;
    tagline?: string;
    concept?: string;
    howToPlay?: string[];
    playersAndDuration?: string;
    aiFeasibility?: string;
  };
  transcript?: Array<{ role: string; content: string }>;
  status: GameIdeaStatus;
  adminNote?: string;
  createdAt: number;
  createdAtIso?: string;
  updatedAt?: number;
  updatedBy?: string;
}

export interface LiveRoomSummary {
  roomCode: string;
  hostId: string;
  hostName: string;
  gameId: string;
  status: Room['status'];
  playerCount: number;
  spectatorCount: number;
  createdAt: number;
  lastActivityAt: number;
  expiresAt?: string;
  memberUids: string[];
  isMarathon: boolean;
}

export interface RoomDetailSnapshot {
  room: Room | null;
  exists: boolean;
  loading: boolean;
  secrets: Record<string, Record<string, unknown>>;
  secretsError: string | null;
  lastSyncedAt: number;
}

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

export async function saveGlobalConfig(
  config: GlobalAppConfig,
  adminEmail: string
): Promise<void> {
  const normalized = mergeGlobalConfig(config);
  const payload = stripUndefinedDeep({
    schemaVersion: CONFIG_SCHEMA_VERSION,
    announcement: normalized.announcement,
    features: normalized.features,
    room: normalized.room,
    categories: normalized.categories,
    games: normalized.games,
    updatedAt: Date.now(),
    updatedBy: adminEmail.trim().toLowerCase().slice(0, 120),
  });
  await setDoc(doc(db, 'config', 'global'), payload);
}

export async function resetGlobalConfigToDefaults(adminEmail: string): Promise<GlobalAppConfig> {
  const defaults = buildDefaultGlobalConfig();
  await saveGlobalConfig(defaults, adminEmail);
  return defaults;
}

export function subscribeLiveRooms(
  onUpdate: (rooms: LiveRoomSummary[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'rooms'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const items: LiveRoomSummary[] = snap.docs
        .map((docSnap) => {
          const data = docSnap.data() as Partial<Room>;
          const players = Object.values(data.players || {});
          const spectators = Object.values(data.spectators || {});
          const allMembers = [...players, ...spectators];
          const lastSeenMax = allMembers.reduce(
            (acc, m) => Math.max(acc, typeof m?.lastSeen === 'number' ? m.lastSeen : 0),
            typeof data.createdAt === 'number' ? data.createdAt : 0
          );
          const hostName =
            (data.hostId && data.players?.[data.hostId]?.name) ||
            players[0]?.name ||
            'Bilinmiyor';
          return {
            roomCode: data.roomCode || docSnap.id,
            hostId: data.hostId || '',
            hostName,
            gameId: data.gameId || '',
            status: data.status || 'LOBBY',
            playerCount: players.length,
            spectatorCount: spectators.length,
            createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
            lastActivityAt: lastSeenMax,
            expiresAt: data.expiresAt,
            memberUids: allMembers.map((m) => m.uid).filter(Boolean),
            isMarathon: Boolean(data.marathon && data.marathon.status === 'ACTIVE'),
          };
        })
        .sort((a, b) => b.lastActivityAt - a.lastActivityAt);
      onUpdate(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function deleteRoomByCodeAsAdmin(
  roomCode: string,
  memberUids: string[] = []
): Promise<void> {
  if (memberUids.length > 0) {
    try {
      const batch = writeBatch(db);
      memberUids.forEach((memberUid) => {
        if (!memberUid) return;
        batch.delete(doc(db, 'rooms', roomCode, 'secrets', memberUid));
      });
      await batch.commit();
    } catch {
      // Secrets alt dokümanları yoksa sessizce geç
    }
  }
  await deleteDoc(doc(db, 'rooms', roomCode));
}

export async function deleteRoomAsAdmin(room: LiveRoomSummary): Promise<void> {
  await deleteRoomByCodeAsAdmin(room.roomCode, room.memberUids);
}

export async function resetRoomToLobbyAsAdmin(
  roomCode: string,
  memberUids: string[] = []
): Promise<void> {
  if (memberUids.length > 0) {
    try {
      const batch = writeBatch(db);
      memberUids.forEach((memberUid) => {
        if (!memberUid) return;
        batch.delete(doc(db, 'rooms', roomCode, 'secrets', memberUid));
      });
      await batch.commit();
    } catch {
      // Secrets alt dokümanları yoksa sessizce geç
    }
  }
  await updateDoc(doc(db, 'rooms', roomCode), {
    status: 'LOBBY',
    gameId: '',
    gameState: {},
    marathon: deleteField(),
  });
}

export function subscribeToRoomDetail(
  roomCode: string,
  onUpdate: (detail: RoomDetailSnapshot) => void,
  onError?: (err: Error) => void
): () => void {
  let latestRoom: Room | null = null;
  let roomExists = true;
  let roomLoading = true;
  let latestSecrets: Record<string, Record<string, unknown>> = {};
  let secretsError: string | null = null;

  const emit = () => {
    onUpdate({
      room: latestRoom,
      exists: roomExists,
      loading: roomLoading,
      secrets: latestSecrets,
      secretsError,
      lastSyncedAt: Date.now(),
    });
  };

  const unsubRoom = onSnapshot(
    doc(db, 'rooms', roomCode),
    (snap) => {
      roomLoading = false;
      if (!snap.exists()) {
        roomExists = false;
        latestRoom = null;
        emit();
        return;
      }
      roomExists = true;
      const raw = snap.data() as Room;
      latestRoom = {
        ...raw,
        gameState: toLocalTimestamps(raw.gameState || {}),
      };
      emit();
    },
    (err) => {
      roomLoading = false;
      onError?.(err);
    }
  );

  const unsubSecrets = onSnapshot(
    collection(db, 'rooms', roomCode, 'secrets'),
    (snap) => {
      const map: Record<string, Record<string, unknown>> = {};
      snap.forEach((docSnap) => {
        map[docSnap.id] = docSnap.data() as Record<string, unknown>;
      });
      latestSecrets = map;
      secretsError = null;
      emit();
    },
    () => {
      secretsError = 'Gizli kasa okunamadı (Firestore kurallarının güncel olduğundan emin olun).';
      emit();
    }
  );

  return () => {
    unsubRoom();
    unsubSecrets();
  };
}

export async function cleanupStaleRoomsAsAdmin(
  rooms: LiveRoomSummary[],
  staleThresholdMs = 2 * 60 * 60 * 1000
): Promise<number> {
  const now = Date.now();
  const stale = rooms.filter((r) => {
    const expired = Boolean(r.expiresAt && new Date(r.expiresAt).getTime() < now);
    const inactive = r.lastActivityAt > 0 && now - r.lastActivityAt > staleThresholdMs;
    const empty = r.playerCount === 0 && r.spectatorCount === 0;
    return expired || inactive || empty;
  });

  let deleted = 0;
  for (const room of stale) {
    try {
      await deleteRoomAsAdmin(room);
      deleted += 1;
    } catch {
      // Devam et
    }
  }
  return deleted;
}

export function subscribeGameIdeas(
  onUpdate: (ideas: AdminGameIdea[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'game_ideas'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items: AdminGameIdea[] = snap.docs
        .map((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          const rawStatus = data.status;
          const status: GameIdeaStatus =
            rawStatus === 'reviewed' ||
            rawStatus === 'planned' ||
            rawStatus === 'archived'
              ? rawStatus
              : 'new';
          return {
            id: docSnap.id,
            senderName: typeof data.senderName === 'string' ? data.senderName : 'Anonim',
            senderUid: typeof data.senderUid === 'string' ? data.senderUid : '',
            roomCode: typeof data.roomCode === 'string' ? data.roomCode : '',
            summary:
              data.summary && typeof data.summary === 'object'
                ? (data.summary as AdminGameIdea['summary'])
                : undefined,
            transcript: Array.isArray(data.transcript)
              ? (data.transcript as AdminGameIdea['transcript'])
              : undefined,
            status,
            adminNote: typeof data.adminNote === 'string' ? data.adminNote : '',
            createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
            createdAtIso: typeof data.createdAtIso === 'string' ? data.createdAtIso : undefined,
            updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
            updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function updateGameIdeaAsAdmin(
  ideaId: string,
  updates: { status: GameIdeaStatus; adminNote: string },
  adminEmail: string
): Promise<void> {
  await updateDoc(doc(db, 'game_ideas', ideaId), {
    status: updates.status,
    adminNote: updates.adminNote.trim().slice(0, 2000),
    updatedAt: Date.now(),
    updatedBy: adminEmail.trim().toLowerCase().slice(0, 120),
  });
}

export async function deleteGameIdeaAsAdmin(ideaId: string): Promise<void> {
  await deleteDoc(doc(db, 'game_ideas', ideaId));
}

export function subscribeAdminsList(
  onUpdate: (emails: string[]) => void,
  onError?: (err: Error) => void
): () => void {
  return onSnapshot(
    doc(db, 'config', 'admins'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      const raw = snap.data()?.emails;
      const list = Array.isArray(raw)
        ? raw
            .filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
            .map((e) => e.trim().toLowerCase())
        : [];
      onUpdate(Array.from(new Set(list)));
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function saveAdminsList(emails: string[], rootEmail: string): Promise<void> {
  const cleaned = Array.from(
    new Set(
      emails
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.includes('@') && e.length <= 120)
    )
  ).slice(0, 50);

  await setDoc(doc(db, 'config', 'admins'), {
    emails: cleaned,
    updatedAt: Date.now(),
    updatedBy: rootEmail.trim().toLowerCase().slice(0, 120),
  });
}
