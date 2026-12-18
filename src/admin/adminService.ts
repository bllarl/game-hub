import {
  addDoc,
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
import { db, getApiAuthHeaders } from '../core/firebase';
import type {
  FeedbackContextData,
  FeedbackLocation,
  FeedbackPlatform,
  FeedbackStatus,
  FeedbackType,
  IdeaChatMessage,
} from '../core/feedback';
import type { PushPlatform, PushSubscriptionDoc } from '../core/pushNotifications';
import type { AuthProviderKind, Room, UserProfile } from '../core/types';
import {
  EMPTY_FOOTBALL_PATCHES,
  invalidateFootballDbCache,
  sanitizeFootballPatches,
} from '../games/football-pair/footballDb';
import type { FootballPatchDoc } from '../games/football-pair/types';
import { invalidateVakaCaseCache, mergeVakaCases } from '../games/vaka-404/caseStore';
import type { VakaCase, VakaDifficulty } from '../games/vaka-404/types';
import { validateVakaCase } from '../games/vaka-404/validator';

export type FeedbackSourceCollection = 'feedback_reports' | 'game_ideas';

export interface AdminIdeaSummary {
  title?: string;
  tagline?: string;
  concept?: string;
  howToPlay?: string[];
  playersAndDuration?: string;
  aiFeasibility?: string;
}

export interface AdminFeedbackItem {
  id: string;
  sourceCollection: FeedbackSourceCollection;
  type: FeedbackType;
  gameId: string;
  title: string;
  description: string;
  screenshotDataUrl?: string;
  context?: FeedbackContextData;
  senderName: string;
  senderUid: string;
  roomCode: string;
  status: FeedbackStatus;
  adminNote: string;
  createdAt: number;
  createdAtIso?: string;
  updatedAt?: number;
  updatedBy?: string;
  ideaSummary?: AdminIdeaSummary;
  transcript?: IdeaChatMessage[];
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
    avatars: normalized.avatars,
    reactions: normalized.reactions,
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

function normalizeFeedbackStatus(raw: unknown): FeedbackStatus {
  if (raw === 'in_progress' || raw === 'reviewed' || raw === 'planned') {
    return 'in_progress';
  }
  if (raw === 'resolved') return 'resolved';
  if (raw === 'archived') return 'archived';
  return 'new';
}

function normalizeFeedbackType(raw: unknown): FeedbackType {
  if (raw === 'bug' || raw === 'feature' || raw === 'idea') return raw;
  return 'idea';
}

function normalizeFeedbackPlatform(raw: unknown): FeedbackPlatform {
  if (raw === 'android' || raw === 'ios' || raw === 'desktop') return raw;
  return 'desktop';
}

function normalizeFeedbackLocation(raw: unknown): FeedbackLocation {
  if (raw === 'home' || raw === 'lobby' || raw === 'playing' || raw === 'finished') {
    return raw;
  }
  return 'lobby';
}

function parseFeedbackContext(raw: unknown): FeedbackContextData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  return {
    appVersion: typeof obj.appVersion === 'string' ? obj.appVersion : '',
    screen: typeof obj.screen === 'string' ? obj.screen : '',
    platform: normalizeFeedbackPlatform(obj.platform),
    isStandalonePwa: Boolean(obj.isStandalonePwa),
    location: normalizeFeedbackLocation(obj.location),
    roomCode: typeof obj.roomCode === 'string' && obj.roomCode ? obj.roomCode : undefined,
    activeGameId:
      typeof obj.activeGameId === 'string' && obj.activeGameId
        ? obj.activeGameId
        : undefined,
    gamePhase: typeof obj.gamePhase === 'string' && obj.gamePhase ? obj.gamePhase : undefined,
    playerRole: typeof obj.playerRole === 'string' ? obj.playerRole : '',
    senderUid: typeof obj.senderUid === 'string' ? obj.senderUid : '',
    senderName: typeof obj.senderName === 'string' ? obj.senderName : '',
  };
}

function parseIdeaSummary(raw: unknown): AdminIdeaSummary | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = raw as Record<string, unknown>;
  const howToPlay = Array.isArray(s.howToPlay)
    ? s.howToPlay.filter(
        (step): step is string => typeof step === 'string' && Boolean(step.trim())
      )
    : undefined;
  const result: AdminIdeaSummary = {
    title: typeof s.title === 'string' && s.title.trim() ? s.title.trim() : undefined,
    tagline:
      typeof s.tagline === 'string' && s.tagline.trim() ? s.tagline.trim() : undefined,
    concept:
      typeof s.concept === 'string' && s.concept.trim() ? s.concept.trim() : undefined,
    howToPlay: howToPlay && howToPlay.length > 0 ? howToPlay : undefined,
    playersAndDuration:
      typeof s.playersAndDuration === 'string' && s.playersAndDuration.trim()
        ? s.playersAndDuration.trim()
        : undefined,
    aiFeasibility:
      typeof s.aiFeasibility === 'string' && s.aiFeasibility.trim()
        ? s.aiFeasibility.trim()
        : undefined,
  };
  if (
    !result.title &&
    !result.tagline &&
    !result.concept &&
    !result.howToPlay &&
    !result.playersAndDuration &&
    !result.aiFeasibility
  ) {
    return undefined;
  }
  return result;
}

function parseIdeaTranscript(raw: unknown): IdeaChatMessage[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const list = raw
    .filter(
      (m): m is { role: 'user' | 'assistant'; content: string } =>
        Boolean(m) &&
        typeof m === 'object' &&
        ((m as { role?: unknown }).role === 'user' ||
          (m as { role?: unknown }).role === 'assistant') &&
        typeof (m as { content?: unknown }).content === 'string' &&
        Boolean((m as { content: string }).content.trim())
    )
    .map((m) => ({ role: m.role, content: m.content.trim() }));
  return list.length > 0 ? list : undefined;
}

export function subscribeFeedbackItems(
  onUpdate: (items: AdminFeedbackItem[]) => void,
  onError?: (err: Error) => void
): () => void {
  let reports: AdminFeedbackItem[] = [];
  let legacyIdeas: AdminFeedbackItem[] = [];

  const emitMerged = () => {
    const merged = [...reports, ...legacyIdeas].sort(
      (a, b) => b.createdAt - a.createdAt
    );
    onUpdate(merged);
  };

  const reportsQuery = query(collection(db, 'feedback_reports'), limit(150));
  const unsubReports = onSnapshot(
    reportsQuery,
    (snap) => {
      reports = snap.docs.map((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        const ctx = parseFeedbackContext(data.context);
        const ideaSummary = parseIdeaSummary(data.ideaSummary);
        const transcript = parseIdeaTranscript(data.transcript);
        return {
          id: docSnap.id,
          sourceCollection: 'feedback_reports',
          type: normalizeFeedbackType(data.type),
          gameId:
            typeof data.gameId === 'string' && data.gameId.trim()
              ? data.gameId.trim()
              : 'general',
          title:
            typeof data.title === 'string' && data.title.trim()
              ? data.title.trim()
              : ideaSummary?.title || 'Başlıksız Bildirim',
          description:
            typeof data.description === 'string' && data.description.trim()
              ? data.description
              : ideaSummary?.concept || ideaSummary?.tagline || '',
          screenshotDataUrl:
            typeof data.screenshotDataUrl === 'string' &&
            data.screenshotDataUrl.startsWith('data:image/')
              ? data.screenshotDataUrl
              : undefined,
          context: ctx,
          senderName:
            typeof data.senderName === 'string' && data.senderName.trim()
              ? data.senderName.trim()
              : ctx?.senderName || 'Anonim',
          senderUid:
            typeof data.senderUid === 'string'
              ? data.senderUid
              : ctx?.senderUid || '',
          roomCode: ctx?.roomCode || '',
          status: normalizeFeedbackStatus(data.status),
          adminNote: typeof data.adminNote === 'string' ? data.adminNote : '',
          createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
          createdAtIso:
            typeof data.createdAtIso === 'string' ? data.createdAtIso : undefined,
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
          updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
          ideaSummary,
          transcript,
        };
      });
      emitMerged();
    },
    (err) => {
      onError?.(err);
    }
  );

  const legacyQuery = query(collection(db, 'game_ideas'), limit(100));
  const unsubLegacy = onSnapshot(
    legacyQuery,
    (snap) => {
      legacyIdeas = snap.docs.map((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        const ideaSummary = parseIdeaSummary(data.summary);
        const transcript = parseIdeaTranscript(data.transcript);
        const firstUserMsg = transcript?.find((m) => m.role === 'user')?.content;

        const roomCode = typeof data.roomCode === 'string' ? data.roomCode : '';
        return {
          id: docSnap.id,
          sourceCollection: 'game_ideas',
          type: 'idea',
          gameId: 'general',
          title: ideaSummary?.title || 'Başlıksız Oyun Fikri',
          description:
            ideaSummary?.concept || ideaSummary?.tagline || firstUserMsg || '',
          senderName:
            typeof data.senderName === 'string' && data.senderName.trim()
              ? data.senderName.trim()
              : 'Anonim',
          senderUid: typeof data.senderUid === 'string' ? data.senderUid : '',
          roomCode,
          status: normalizeFeedbackStatus(data.status),
          adminNote: typeof data.adminNote === 'string' ? data.adminNote : '',
          createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
          createdAtIso:
            typeof data.createdAtIso === 'string' ? data.createdAtIso : undefined,
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
          updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
          ideaSummary,
          transcript,
        };
      });
      emitMerged();
    },
    (err) => {
      onError?.(err);
    }
  );

  return () => {
    unsubReports();
    unsubLegacy();
  };
}

export async function updateFeedbackItemAsAdmin(
  item: Pick<AdminFeedbackItem, 'id' | 'sourceCollection'>,
  updates: { status: FeedbackStatus; adminNote: string },
  adminEmail: string
): Promise<void> {
  await updateDoc(doc(db, item.sourceCollection, item.id), {
    status: updates.status,
    adminNote: updates.adminNote.trim().slice(0, 2000),
    updatedAt: Date.now(),
    updatedBy: adminEmail.trim().toLowerCase().slice(0, 120),
  });
}

export async function deleteFeedbackItemAsAdmin(
  item: Pick<AdminFeedbackItem, 'id' | 'sourceCollection'>
): Promise<void> {
  await deleteDoc(doc(db, item.sourceCollection, item.id));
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

// ===============================================================
// Web Push Bildirim Merkezi (`push_subscriptions` & `push_logs`)
// ===============================================================

export type PushTargetMode = 'all' | 'selected' | 'test';

export interface AdminPushLog {
  id: string;
  title: string;
  body: string;
  url: string;
  tag: string;
  targetMode: PushTargetMode;
  targetCount: number;
  sentCount: number;
  failedCount: number;
  expiredCleanedCount: number;
  senderEmail: string;
  createdAt: number;
}

export interface SendPushBatchResponse {
  sentCount: number;
  failedCount: number;
  expiredIds: string[];
  errors: Array<{ id: string; status: number; message: string }>;
}

function normalizePushPlatform(raw: unknown): PushPlatform {
  if (raw === 'android' || raw === 'ios' || raw === 'desktop') return raw;
  return 'desktop';
}

export function subscribePushSubscriptions(
  onUpdate: (subs: PushSubscriptionDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'push_subscriptions'), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const items: PushSubscriptionDoc[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const keysObj =
            d.keys && typeof d.keys === 'object'
              ? (d.keys as Record<string, unknown>)
              : {};
          return {
            id: docSnap.id,
            uid: typeof d.uid === 'string' ? d.uid : null,
            isRegistered: Boolean(d.isRegistered),
            playerName: typeof d.playerName === 'string' ? d.playerName : '',
            endpoint: typeof d.endpoint === 'string' ? d.endpoint : '',
            keys: {
              p256dh: typeof keysObj.p256dh === 'string' ? keysObj.p256dh : '',
              auth: typeof keysObj.auth === 'string' ? keysObj.auth : '',
            },
            platform: normalizePushPlatform(d.platform),
            userAgentShort:
              typeof d.userAgentShort === 'string' ? d.userAgentShort : '',
            isAdminDevice: Boolean(d.isAdminDevice),
            createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0,
            updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
          };
        })
        .filter((s) => Boolean(s.endpoint && s.keys.p256dh && s.keys.auth))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      onUpdate(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function deletePushSubscriptionAsAdmin(subId: string): Promise<void> {
  await deleteDoc(doc(db, 'push_subscriptions', subId));
}

export async function deletePushSubscriptionsBatchAsAdmin(
  subIds: string[]
): Promise<number> {
  const uniqueIds = Array.from(new Set(subIds.filter(Boolean)));
  if (uniqueIds.length === 0) return 0;

  let deleted = 0;
  for (let i = 0; i < uniqueIds.length; i += 400) {
    const chunk = uniqueIds.slice(i, i + 400);
    const batch = writeBatch(db);
    chunk.forEach((id) => {
      batch.delete(doc(db, 'push_subscriptions', id));
    });
    await batch.commit();
    deleted += chunk.length;
  }
  return deleted;
}

export function subscribePushLogs(
  onUpdate: (logs: AdminPushLog[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'push_logs'), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const items: AdminPushLog[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const mode: PushTargetMode =
            d.targetMode === 'selected' || d.targetMode === 'test'
              ? d.targetMode
              : 'all';
          return {
            id: docSnap.id,
            title: typeof d.title === 'string' ? d.title : '',
            body: typeof d.body === 'string' ? d.body : '',
            url: typeof d.url === 'string' ? d.url : '/',
            tag: typeof d.tag === 'string' ? d.tag : '',
            targetMode: mode,
            targetCount: typeof d.targetCount === 'number' ? d.targetCount : 0,
            sentCount: typeof d.sentCount === 'number' ? d.sentCount : 0,
            failedCount: typeof d.failedCount === 'number' ? d.failedCount : 0,
            expiredCleanedCount:
              typeof d.expiredCleanedCount === 'number' ? d.expiredCleanedCount : 0,
            senderEmail: typeof d.senderEmail === 'string' ? d.senderEmail : '',
            createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0,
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

export async function logPushSendAsAdmin(entry: {
  title: string;
  body: string;
  url: string;
  tag: string;
  targetMode: PushTargetMode;
  targetCount: number;
  sentCount: number;
  failedCount: number;
  expiredCleanedCount: number;
  senderEmail: string;
}): Promise<void> {
  const payload = stripUndefinedDeep({
    title: entry.title.trim().slice(0, 120),
    body: entry.body.trim().slice(0, 500),
    url: (entry.url.trim() || '/').slice(0, 300),
    tag: (entry.tag.trim() || 'gamehub-push').slice(0, 80),
    targetMode: entry.targetMode,
    targetCount: Math.max(0, Math.min(5000, Math.round(entry.targetCount))),
    sentCount: Math.max(0, Math.min(5000, Math.round(entry.sentCount))),
    failedCount: Math.max(0, Math.min(5000, Math.round(entry.failedCount))),
    expiredCleanedCount: Math.max(
      0,
      Math.min(5000, Math.round(entry.expiredCleanedCount))
    ),
    senderEmail: entry.senderEmail.trim().toLowerCase().slice(0, 120) || 'admin',
    createdAt: Date.now(),
  });
  await addDoc(collection(db, 'push_logs'), payload);
}

export async function sendPushBatchAsAdmin(params: {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  subscriptions: PushSubscriptionDoc[];
}): Promise<SendPushBatchResponse> {
  const headers = await getApiAuthHeaders();
  const res = await fetch('/api/send-push', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: params.title,
      body: params.body,
      url: params.url || '/',
      tag: params.tag || `gamehub-${Date.now()}`,
      subscriptions: params.subscriptions.map((s) => ({
        id: s.id,
        endpoint: s.endpoint,
        keys: {
          p256dh: s.keys.p256dh,
          auth: s.keys.auth,
        },
      })),
    }),
  });

  const data = (await res.json().catch(() => null)) as
    | (Partial<SendPushBatchResponse> & { error?: string })
    | null;

  if (!res.ok) {
    throw new Error(
      data?.error || `Bildirim gönderilemedi (HTTP ${res.status}).`
    );
  }

  return {
    sentCount: typeof data?.sentCount === 'number' ? data.sentCount : 0,
    failedCount: typeof data?.failedCount === 'number' ? data.failedCount : 0,
    expiredIds: Array.isArray(data?.expiredIds)
      ? data.expiredIds.filter((id): id is string => typeof id === 'string')
      : [],
    errors: Array.isArray(data?.errors) ? data.errors : [],
  };
}

// =========================================================================
// FUTBOLCU ÇİFTİ — CANLI VERİTABANI YAMASI (`config/football_patches`)
// =========================================================================

export function subscribeFootballPatches(
  onUpdate: (patches: FootballPatchDoc) => void,
  onError?: (err: Error) => void
): () => void {
  const ref = doc(db, 'config', 'football_patches');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate({ ...EMPTY_FOOTBALL_PATCHES });
      } else {
        onUpdate(sanitizeFootballPatches(snap.data()));
      }
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function saveFootballPatches(
  patches: FootballPatchDoc,
  adminEmail: string
): Promise<void> {
  const sanitized = sanitizeFootballPatches(patches);
  const payload = stripUndefinedDeep({
    stintPatches: sanitized.stintPatches.slice(0, 500),
    playerUpdates: sanitized.playerUpdates,
    addedPlayers: sanitized.addedPlayers.slice(0, 300),
    updatedAt: Date.now(),
    updatedBy: adminEmail.trim().toLowerCase().slice(0, 120) || 'admin',
  });
  await setDoc(doc(db, 'config', 'football_patches'), payload);
  invalidateFootballDbCache();
}

// =========================================================================
// VAKA 404 — VAKA KÜTÜPHANESİ (`vaka_cases/{caseId}`) & AI TASLAK ÜRETİCİ
// =========================================================================

export function subscribeVakaCases(
  onUpdate: (cases: VakaCase[], remoteIds: Set<string>) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'vaka_cases'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const remote: VakaCase[] = [];
      const remoteIds = new Set<string>();
      snap.forEach((docSnap) => {
        const check = validateVakaCase({ id: docSnap.id, ...docSnap.data() });
        if (check.valid && check.normalized) {
          remote.push(check.normalized);
          remoteIds.add(check.normalized.id);
        }
      });
      onUpdate(mergeVakaCases(remote), remoteIds);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function saveVakaCaseAsAdmin(
  rawCase: unknown,
  adminEmail: string
): Promise<VakaCase> {
  const check = validateVakaCase(rawCase);
  if (!check.valid || !check.normalized) {
    throw new Error(check.errors[0] || 'Vaka şeması geçersiz.');
  }
  const normalized = check.normalized;
  const now = Date.now();
  const payload = stripUndefinedDeep({
    id: normalized.id,
    title: normalized.title,
    subtitle: normalized.subtitle,
    difficulty: normalized.difficulty,
    estimatedMinutes: normalized.estimatedMinutes,
    themeTag: normalized.themeTag,
    isBuiltIn: Boolean(normalized.isBuiltIn),
    status: normalized.status || 'active',
    summary: normalized.summary,
    suspects: normalized.suspects,
    folders: normalized.folders,
    hints: normalized.hints,
    questions: normalized.questions,
    resolutionStory: normalized.resolutionStory,
    createdAt: normalized.createdAt && normalized.createdAt > 0 ? normalized.createdAt : now,
    updatedAt: now,
    updatedBy: adminEmail.trim().toLowerCase().slice(0, 120) || 'admin',
  });
  await setDoc(doc(db, 'vaka_cases', normalized.id), payload);
  invalidateVakaCaseCache();
  return payload as VakaCase;
}

export async function deleteVakaCaseAsAdmin(caseId: string): Promise<void> {
  if (!caseId) return;
  await deleteDoc(doc(db, 'vaka_cases', caseId));
  invalidateVakaCaseCache();
}

export async function generateVakaCaseDraftAsAdmin(params: {
  theme: string;
  difficulty: VakaDifficulty;
  customNotes?: string;
}): Promise<{ caseDraft: Record<string, unknown>; model?: string; basicStructureOk?: boolean }> {
  const headers = await getApiAuthHeaders();
  const res = await fetch('/api/generate-case', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      theme: params.theme,
      difficulty: params.difficulty,
      customNotes: params.customNotes || '',
    }),
  });

  const data = (await res.json().catch(() => null)) as
    | {
        caseDraft?: Record<string, unknown>;
        model?: string;
        basicStructureOk?: boolean;
        error?: string;
      }
    | null;

  if (!res.ok || !data?.caseDraft) {
    throw new Error(data?.error || `Vaka taslağı üretilemedi (HTTP ${res.status}).`);
  }

  return {
    caseDraft: data.caseDraft,
    model: data.model,
    basicStructureOk: data.basicStructureOk,
  };
}

// ===============================================================
// Kayıtlı Kullanıcı Listesi (`users/{uid}`) — Yalnızca Admin Paneli
// ===============================================================

export function subscribeRegisteredUsers(
  onUpdate: (users: UserProfile[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, 'users'), limit(400));
  return onSnapshot(
    q,
    (snap) => {
      const items: UserProfile[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data() as Record<string, unknown>;
          const username = typeof d.username === 'string' ? d.username.trim() : '';
          const tag = typeof d.tag === 'string' ? d.tag.trim() : '';
          const fullTag =
            typeof d.fullTag === 'string' && d.fullTag.trim()
              ? d.fullTag.trim()
              : username && tag
              ? `${username}#${tag}`
              : docSnap.id.slice(0, 8);
          const providers = Array.isArray(d.providers)
            ? d.providers.filter(
                (p): p is AuthProviderKind => p === 'google' || p === 'password'
              )
            : [];
          const privacyRaw =
            d.privacy && typeof d.privacy === 'object'
              ? (d.privacy as Record<string, unknown>)
              : {};
          return {
            uid: docSnap.id,
            displayName:
              typeof d.displayName === 'string' && d.displayName.trim()
                ? d.displayName.trim()
                : username || 'Oyuncu',
            username,
            tag,
            fullTag,
            fullTagLower:
              typeof d.fullTagLower === 'string' && d.fullTagLower.trim()
                ? d.fullTagLower.trim().toLowerCase()
                : fullTag.toLowerCase(),
            avatarId:
              typeof d.avatarId === 'string' && d.avatarId.trim()
                ? d.avatarId.trim()
                : '🦊',
            providers,
            emailVerified: d.emailVerified === true,
            createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0,
            lastSeenAt: typeof d.lastSeenAt === 'number' ? d.lastSeenAt : 0,
            privacy: {
              allowFriendRequests: privacyRaw.allowFriendRequests !== false,
              allowRoomInvites: privacyRaw.allowRoomInvites !== false,
              showOnlineStatus: privacyRaw.showOnlineStatus !== false,
              friendJoinPolicy:
                privacyRaw.friendJoinPolicy === 'direct' ? ('direct' as const) : ('ask' as const),
            },
          };
        })
        .sort((a, b) => (b.lastSeenAt || b.createdAt) - (a.lastSeenAt || a.createdAt));

      onUpdate(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}
