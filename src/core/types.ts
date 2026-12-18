import type { ComponentType } from 'react';

export type RoomStatus = 'LOBBY' | 'PLAYING' | 'SCORING' | 'FINISHED';
export type PlayerPresenceStatus = 'ready' | 'tea' | 'phone';
export type GameCategory = 'party' | 'deduction' | 'duel' | 'coop';
export type GamePace = 'quick' | 'scenario';
export type GameResultMode = 'ranked' | 'faction' | 'coop';
export type GameStatus = 'active' | 'coming_soon' | 'maintenance' | 'hidden';

export interface GameOutcome {
  outcomeType: GameResultMode;
  winnerUids: string[];
  scores?: Record<string, number>;
  summaryLabel?: string;
}

export type AuthProviderKind = 'google' | 'password';
export type FriendJoinPolicy = 'direct' | 'ask';
export type FriendshipStatus = 'pending' | 'accepted' | 'blocked';
export type RoomInviteStatus = 'pending' | 'accepted' | 'declined' | 'expired';
export type JoinRequestStatus = 'pending' | 'approved' | 'declined';

export interface UserPrivacySettings {
  allowFriendRequests: boolean;
  allowRoomInvites: boolean;
  showOnlineStatus: boolean;
  friendJoinPolicy: FriendJoinPolicy;
}

export interface UserPresenceState {
  roomCode: string | null;
  gameId: string | null;
  phase: 'lobby' | 'playing' | null;
  friendsOnly?: boolean;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  tag: string;
  fullTag: string;
  fullTagLower: string;
  avatarId: string;
  providers: AuthProviderKind[];
  emailVerified: boolean;
  createdAt: number;
  lastSeenAt: number;
  privacy: UserPrivacySettings;
  presence?: UserPresenceState;
}

export interface FriendshipDoc {
  id: string;
  users: [string, string];
  status: FriendshipStatus;
  requesterUid: string;
  blockedBy?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface RoomInviteDoc {
  id: string;
  fromUid: string;
  fromName: string;
  fromFullTag: string;
  fromAvatar: string;
  toUid: string;
  roomCode: string;
  gameId: string;
  status: RoomInviteStatus;
  createdAt: number;
  expiresAt: number;
}

export interface JoinRequestDoc {
  uid: string;
  displayName: string;
  fullTag: string;
  avatarId: string;
  hostUid: string;
  roomCode: string;
  status: JoinRequestStatus;
  createdAt: number;
  expiresAt: number;
}

export interface UserPrivateSync {
  theme: 'dark' | 'light';
  soundEnabled: boolean;
  preferredAvatarId: string;
  vaka404PlayedIds: string[];
  updatedAt: number;
}

export interface Player {
  uid: string;
  name: string;
  avatar?: string;
  isRegistered?: boolean;
  fullTag?: string;
  score: number;
  trophies?: number;
  winStreak?: number;
  isReady: boolean;
  presenceStatus?: PlayerPresenceStatus;
  wantsToJoin?: boolean;
  joinedAt?: number;
  lastSeen?: number;
}

export interface ReactionEvent {
  id: string;
  emoji: string;
  senderUid: string;
  senderName: string;
  senderAvatar: string;
  createdAt: number;
}

export interface VoicePeerState {
  uid: string;
  joinedAt: number;
  muted: boolean;
}

export interface VoiceSignalPayload {
  sessionId: string;
  offer?: { type: RTCSdpType; sdp: string };
  answer?: { type: RTCSdpType; sdp: string };
  offerCandidates?: string[];
  answerCandidates?: string[];
  updatedAt: number;
}

export type MarathonLength = 3 | 5;
export type MarathonStatus = 'SETUP' | 'ACTIVE' | 'FINISHED';
export type RefereePersona = 'standard' | 'savage' | 'absurd';
export type MatchSummaryTone = RefereePersona | 'mixed';
export type AnnouncementType = 'info' | 'warning' | 'event';

export interface AnnouncementConfig {
  enabled: boolean;
  text: string;
  type: AnnouncementType;
  dismissible: boolean;
  musicEnabled: boolean;
  musicYoutubeUrl: string;
  /** Müzik kartının üst satırındaki başlık (örn. "Gecenin Parçası") */
  musicHeading: string;
  /** Geriye uyumluluk alanı; musicHeading yoksa üst başlık fallback olarak okunur */
  musicTitle: string;
  /** Oynatıcının yanında gösterilecek şarkı / video ismi (opsiyonel elle geçersiz kılma) */
  musicTrackTitle: string;
  /** YouTube'dan otomatik çekilen video başlığı */
  musicAutoTitle?: string;
}

export interface PlayerMiniTitle {
  uid: string;
  title: string;
  emoji: string;
  reason: string;
}

export interface MatchSummaryState {
  matchKey: string;
  status: 'loading' | 'ready' | 'error';
  persona: RefereePersona;
  commentary: string;
  titles: PlayerMiniTitle[];
  generatedAt: number;
  isFallback?: boolean;
}

export interface MarathonLegPlayerScore {
  uid: string;
  name: string;
  avatar: string;
  rawScore: number;
  rank: number;
  rankPoints: number;
  normalizedPoints: number;
  totalPoints: number;
}

export interface MarathonLegResult {
  legIndex: number;
  gameId: string;
  gameName: string;
  completedAt: number;
  winnerUids: string[];
  entries: MarathonLegPlayerScore[];
}

export interface MarathonPlayerTotal {
  uid: string;
  name: string;
  avatar: string;
  totalPoints: number;
  winsCount: number;
  totalRawScore: number;
  gamesPlayed: number;
  lastLegPoints: number;
  previousRank: number;
  currentRank: number;
}

export interface MarathonState {
  id: string;
  status: MarathonStatus;
  length: MarathonLength;
  queue: string[];
  currentIndex: number;
  results: MarathonLegResult[];
  totals: Record<string, MarathonPlayerTotal>;
  championUids: string[];
  startedAt: number;
  finishedAt: number;
  matchSummary?: MatchSummaryState;
}

export interface Room {
  roomCode: string;
  hostId: string;
  hostUid?: string;
  friendsOnly?: boolean;
  invitedUids?: string[];
  gameId: string;
  status: RoomStatus;
  createdAt: number;
  expiresAt?: string;
  refereePersona?: RefereePersona;
  players: Record<string, Player>;
  spectators?: Record<string, Player>;
  reactions?: Record<string, ReactionEvent>;
  voicePeers?: Record<string, VoicePeerState>;
  voiceSignals?: Record<string, VoiceSignalPayload>;
  marathon?: MarathonState;
  gameState: Record<string, unknown>;
}

export interface GamePlugin {
  id: string;
  name: string;
  description: string;
  howToPlay?: string[];
  category: GameCategory;
  pace?: GamePace;
  marathonEligible?: boolean;
  resultMode?: GameResultMode;
  supportsDropIn?: boolean;
  defaultStatus?: GameStatus;
  disabled?: boolean;
  addedOrder: number;
  minPlayers: number;
  maxPlayers: number;
  component: ComponentType<GameComponentProps>;
}

export interface RoomSyncMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export interface GameComponentProps {
  room: Room;
  uid: string;
  isHost: boolean;
  showDraftModes?: boolean;
  roomSyncMeta?: RoomSyncMeta;
  updateGameState: (newState: Record<string, unknown>) => Promise<void>;
  patchGameState: (path: string, value: unknown) => Promise<void>;
  updateRoomStatus: (status: RoomStatus) => Promise<void>;
  writePlayerSecrets?: (
    secretsByUid: Record<string, Record<string, unknown>>
  ) => Promise<void>;
  writePlayerSecret?: (
    targetUid: string,
    payload: Record<string, unknown>
  ) => Promise<void>;
  clearPlayerSecrets?: (targetUids?: string[]) => Promise<void>;
  promoteWaitingSpectators?: () => Promise<string[]>;
}