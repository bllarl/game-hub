import type {
  AnnouncementConfig,
  AnnouncementType,
  GameCategory,
  GamePace,
  GameStatus,
  MatchSummaryTone,
} from './types';
import type { ReactionSoundEffect } from './sound';

export type { AnnouncementConfig, AnnouncementType, GameStatus };

export type ToggleStatus = 'active' | 'hidden';
export type ConfigParamGroup = 'timing' | 'scoring' | 'rules';
export type GameModeKind = 'mode' | 'module' | 'difficulty';
export type SetupOptionValue = number | string | boolean;

export interface ConfigParamOption {
  value: string | number;
  label: string;
}

export interface ConfigParamDef {
  key: string;
  label: string;
  description: string;
  group: ConfigParamGroup;
  type: 'number' | 'boolean' | 'select' | 'text';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: ConfigParamOption[];
  defaultValue: number | boolean | string;
}

export interface GameModeSchemaDef {
  id: string;
  label: string;
  description: string;
  icon: string;
  defaultStatus: GameStatus;
  defaultIsDefault?: boolean;
  defaultMinPlayers: number;
  defaultMaxPlayers: number;
  badge?: string;
  kind?: GameModeKind;
}

export interface GameModeOverride {
  status: GameStatus;
  maintenanceMessage?: string;
  comingSoonMessage?: string;
  isDefault?: boolean;
  minPlayers?: number;
  maxPlayers?: number;
}

export interface ResolvedGameMode {
  id: string;
  label: string;
  description: string;
  icon: string;
  badge?: string;
  kind: GameModeKind;
  status: GameStatus;
  maintenanceMessage: string;
  comingSoonMessage: string;
  isDefault: boolean;
  minPlayers: number;
  maxPlayers: number;
  isPlayable: boolean;
  isDraftPreview: boolean;
}

export interface SetupOptionChoiceMeta {
  value: SetupOptionValue;
  label: string;
  shortDesc?: string;
}

export interface SetupOptionSchemaDef {
  key: string;
  label: string;
  description: string;
  valueType: 'number' | 'string' | 'boolean';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  catalog?: SetupOptionChoiceMeta[];
  allowCustomNumericChips?: boolean;
  defaultOptions: SetupOptionValue[];
  defaultValue: SetupOptionValue;
  defaultAllowHostOverride: boolean;
  legacyParamKey?: string;
}

export interface SetupOptionOverride {
  options: SetupOptionValue[];
  defaultValue: SetupOptionValue;
  allowHostOverride: boolean;
}

export interface ResolvedSetupOption<T extends SetupOptionValue = SetupOptionValue> {
  key: string;
  label: string;
  description: string;
  valueType: 'number' | 'string' | 'boolean';
  unit?: string;
  min?: number;
  max?: number;
  options: T[];
  defaultValue: T;
  allowHostOverride: boolean;
  resolve: (candidate: unknown) => T;
  getLabel: (val: T) => string;
}

export interface FeatureFlagsConfig {
  voiceChatEnabled: boolean;
  gameIdeasEnabled: boolean;
  marathonEnabled: boolean;
  matchSummaryEnabled: boolean;
  shareCardEnabled: boolean;
  reactionsEnabled: boolean;
  lobbyPresenceEnabled: boolean;
}

export interface RoomSettingsConfig {
  maxPlayersPerRoom: number;
  hostTimeoutSec: number;
  newBadgeCount: number;
  marathonPresets: number[];
  matchSummaryTone: MatchSummaryTone;
}

export interface CategoryConfig {
  id: GameCategory;
  label: string;
  icon: string;
  sortOrder: number;
  visible: boolean;
}

export interface AvatarConfig {
  id: string;
  emoji: string;
  label: string;
  status: ToggleStatus;
  isDefault?: boolean;
  sortOrder: number;
}

export interface ReactionConfig {
  id: string;
  /** Oda reaksiyon yükünde taşınan kod (örn. '😂', ':hat:', ':monkey:', ':custom_1:') */
  code: string;
  label: string;
  icon: string;
  assetPath?: string;
  /** Admin panelinden tarayıcıda sıkıştırılarak eklenen özel görsel (<= 45 KB data URL) */
  imageDataUrl?: string;
  status: ToggleStatus;
  sound?: ReactionSoundEffect;
  sortOrder: number;
}

export type GameParamValues = Record<string, number | boolean | string>;

export interface GameConfigOverride {
  status: GameStatus;
  maintenanceMessage: string;
  comingSoonMessage?: string;
  name: string;
  description: string;
  icon: string;
  tagLabel: string;
  category: GameCategory;
  sortOrder: number;
  addedOrder: number;
  minPlayers: number;
  maxPlayers: number;
  pace: GamePace;
  marathonEligible: boolean;
  supportsDropIn: boolean;
  howToPlay: string[];
  modes: Record<string, GameModeOverride>;
  setupOptions: Record<string, SetupOptionOverride>;
  params: GameParamValues;
}

export interface GameConfigSnapshot {
  gameId: string;
  capturedAt: number;
  schemaVersion?: number;
  selectedModeId?: string;
  params: GameParamValues;
  modes?: Record<string, GameModeOverride>;
  setupOptions?: Record<string, SetupOptionOverride>;
}

export interface GlobalAppConfig {
  schemaVersion: number;
  announcement: AnnouncementConfig;
  features: FeatureFlagsConfig;
  room: RoomSettingsConfig;
  categories: Record<GameCategory, CategoryConfig>;
  avatars: AvatarConfig[];
  reactions: ReactionConfig[];
  games: Record<string, GameConfigOverride>;
  updatedAt?: number;
  updatedBy?: string;
}

export interface GameRuntimeConfig {
  gameId: string;
  isFromSnapshot: boolean;
  params: GameParamValues;
  /** Oyun alt modları (kind !== 'module') */
  allModes: ResolvedGameMode[];
  visibleModes: ResolvedGameMode[];
  activeModes: ResolvedGameMode[];
  defaultModeId: string | null;
  hasPlayableMode: boolean;
  maintenanceBannerMessage: string;
  /** Cihaz/alt bileşen modülleri (örn. operation-zero 5 modül) */
  allModules: ResolvedGameMode[];
  visibleModules: ResolvedGameMode[];
  activeModules: ResolvedGameMode[];
  /** Kurulum seçenek havuzları ve host kilidi */
  setupOptions: Record<string, ResolvedSetupOption>;
  getOption: <T extends SetupOptionValue = SetupOptionValue>(
    key: string
  ) => ResolvedSetupOption<T> | undefined;
  resolveMode: (candidate: unknown) => string | null;
  isModeSelectable: (modeId: string) => boolean;
}

export const CONFIG_SCHEMA_VERSION = 2;

export const CONFIG_PARAM_GROUPS: Array<{
  id: ConfigParamGroup;
  icon: string;
  label: string;
}> = [
  { id: 'timing', icon: '⏱️', label: 'Süreler' },
  { id: 'scoring', icon: '🏆', label: 'Puanlama' },
  { id: 'rules', icon: '⚙️', label: 'Oyun Kuralları' },
];

export const DEFAULT_MODE_MAINTENANCE_MSG = 'Bu mod şu an bakımda, kısa süre içinde açılacak.';
export const DEFAULT_COMING_SOON_MSG = 'Çok yakında yayında!';
export const DEFAULT_MODE_COMING_SOON_MSG = 'Çok yakında yayında!';

export const DEFAULT_ANNOUNCEMENT: AnnouncementConfig = {
  enabled: false,
  text: '',
  type: 'info',
  dismissible: true,
  musicEnabled: false,
  musicYoutubeUrl: '',
  musicHeading: '',
  musicTitle: '',
  musicTrackTitle: '',
  musicAutoTitle: '',
};

export const DEFAULT_FEATURES: FeatureFlagsConfig = {
  voiceChatEnabled: true,
  gameIdeasEnabled: true,
  marathonEnabled: true,
  matchSummaryEnabled: true,
  shareCardEnabled: true,
  reactionsEnabled: true,
  lobbyPresenceEnabled: true,
};

export const DEFAULT_ROOM_CONFIG: RoomSettingsConfig = {
  maxPlayersPerRoom: 12,
  hostTimeoutSec: 18,
  newBadgeCount: 2,
  marathonPresets: [3, 5],
  matchSummaryTone: 'mixed',
};

export const DEFAULT_CATEGORIES: Record<GameCategory, CategoryConfig> = {
  party: {
    id: 'party',
    label: 'Parti & Bilgi',
    icon: '🎉',
    sortOrder: 1,
    visible: true,
  },
  deduction: {
    id: 'deduction',
    label: 'Sosyal Çıkarım',
    icon: '🕵️',
    sortOrder: 2,
    visible: true,
  },
  duel: {
    id: 'duel',
    label: 'Zekâ & Düello',
    icon: '🧠',
    sortOrder: 3,
    visible: true,
  },
  coop: {
    id: 'coop',
    label: 'İş Birliği & Senaryo',
    icon: '🤝',
    sortOrder: 4,
    visible: true,
  },
};

export const REACTION_SOUND_OPTIONS: Array<{
  id: ReactionSoundEffect;
  label: string;
}> = [
  { id: 'default', label: '🫧 Varsayılan Balon' },
  { id: 'monkey', label: '🐵 Neşeli Maymun' },
  { id: 'swoosh', label: '💨 Hava Geçişi' },
  { id: 'correct', label: '✨ Alkış / Zil' },
  { id: 'confetti', label: '🎉 Konfeti' },
  { id: 'boom', label: '💥 Patlama' },
  { id: 'none', label: '🔇 Sessiz' },
];

export const DEFAULT_AVATARS: AvatarConfig[] = [
  { id: 'fox', emoji: '🦊', label: 'Tilki', status: 'active', isDefault: true, sortOrder: 1 },
  { id: 'panda', emoji: '🐼', label: 'Panda', status: 'active', sortOrder: 2 },
  { id: 'lion', emoji: '🦁', label: 'Aslan', status: 'active', sortOrder: 3 },
  { id: 'pixel', emoji: '👾', label: 'Piksel', status: 'active', sortOrder: 4 },
  { id: 'robot', emoji: '🤖', label: 'Robot', status: 'active', sortOrder: 5 },
  { id: 'wizard', emoji: '🧙‍♂️', label: 'Büyücü', status: 'active', sortOrder: 6 },
  { id: 'unicorn', emoji: '🦄', label: 'Tek Boynuz', status: 'active', sortOrder: 7 },
  { id: 'monkey', emoji: '🐵', label: 'Maymun', status: 'active', sortOrder: 8 },
  { id: 'dino', emoji: '🦖', label: 'Dinozor', status: 'active', sortOrder: 9 },
  { id: 'frog', emoji: '🐸', label: 'Kurbağa', status: 'active', sortOrder: 10 },
  { id: 'owl', emoji: '🦉', label: 'Baykuş', status: 'active', sortOrder: 11 },
  { id: 'cat', emoji: '🐱', label: 'Kedi', status: 'active', sortOrder: 12 },
  { id: 'dog', emoji: '🐶', label: 'Köpek', status: 'active', sortOrder: 13 },
  { id: 'alien', emoji: '👽', label: 'Uzaylı', status: 'active', sortOrder: 14 },
  { id: 'cool', emoji: '😎', label: 'Havalı', status: 'active', sortOrder: 15 },
  { id: 'octopus', emoji: '🐙', label: 'Ahtapot', status: 'hidden', sortOrder: 16 },
];

export const DEFAULT_REACTIONS: ReactionConfig[] = [
  { id: 'laugh', code: '😂', label: 'Kahkaha', icon: '😂', status: 'active', sound: 'default', sortOrder: 1 },
  { id: 'fire', code: '🔥', label: 'Alev', icon: '🔥', status: 'active', sound: 'default', sortOrder: 2 },
  { id: 'shock', code: '😱', label: 'Şok', icon: '😱', status: 'active', sound: 'default', sortOrder: 3 },
  { id: 'clap', code: '👏', label: 'Alkış', icon: '👏', status: 'active', sound: 'correct', sortOrder: 4 },
  { id: 'skull', code: '💀', label: 'Kuru Kafa', icon: '💀', status: 'active', sound: 'boom', sortOrder: 5 },
  {
    id: 'hat',
    code: ':hat:',
    label: 'Şapka',
    icon: '🤠',
    assetPath: '/reactions/hat.png',
    status: 'active',
    sound: 'swoosh',
    sortOrder: 6,
  },
  {
    id: 'monkey',
    code: ':monkey:',
    label: 'Maymun',
    icon: '🐵',
    assetPath: '/reactions/monkey.png',
    status: 'active',
    sound: 'monkey',
    sortOrder: 7,
  },
];

const VALID_REACTION_SOUNDS = new Set<ReactionSoundEffect>([
  'default',
  'monkey',
  'confetti',
  'swoosh',
  'boom',
  'correct',
  'none',
]);

export const MAX_AVATARS_COUNT = 60;
export const MAX_REACTIONS_COUNT = 40;
export const MAX_REACTION_IMAGE_DATA_URL_CHARS = 45 * 1024;

export function getReactionImageSrc(
  reaction?: Pick<ReactionConfig, 'assetPath' | 'imageDataUrl'> | null
): string | undefined {
  if (!reaction) return undefined;
  if (
    typeof reaction.imageDataUrl === 'string' &&
    reaction.imageDataUrl.startsWith('data:image/')
  ) {
    return reaction.imageDataUrl;
  }
  if (typeof reaction.assetPath === 'string' && reaction.assetPath.trim()) {
    return reaction.assetPath.trim();
  }
  return undefined;
}

export function getDefaultAvatars(): AvatarConfig[] {
  return DEFAULT_AVATARS.map((a) => ({ ...a }));
}

export function getDefaultReactions(): ReactionConfig[] {
  return DEFAULT_REACTIONS.map((r) => ({ ...r }));
}

export function sanitizeAvatars(raw: unknown): AvatarConfig[] {
  const defaults = getDefaultAvatars();
  // Yalnızca Firestore dokümanında avatars alanı hiç yoksa varsayılan listeyi kullan
  if (!Array.isArray(raw)) {
    return defaults;
  }

  const defaultById = new Map(defaults.map((d) => [d.id, d]));
  const seenIds = new Set<string>();
  const parsed: AvatarConfig[] = [];

  for (let i = 0; i < raw.length && parsed.length < MAX_AVATARS_COUNT; i++) {
    const rec = asRecord(raw[i]);
    const rawId = typeof rec.id === 'string' ? rec.id.trim().slice(0, 48) : '';
    if (!rawId || seenIds.has(rawId)) continue;

    const def = defaultById.get(rawId);
    const emoji =
      typeof rec.emoji === 'string' && rec.emoji.trim()
        ? rec.emoji.trim().slice(0, 12)
        : def?.emoji || '';
    if (!emoji) continue;

    seenIds.add(rawId);
    const label =
      typeof rec.label === 'string' && rec.label.trim()
        ? rec.label.trim().slice(0, 32)
        : def?.label || emoji;
    const status: ToggleStatus =
      rec.status === 'active' || rec.status === 'hidden'
        ? rec.status
        : def?.status || 'active';

    const entry: AvatarConfig = {
      id: rawId,
      emoji,
      label,
      status,
      sortOrder: clampInt(rec.sortOrder, parsed.length + 1, 1, 999),
    };
    if (rec.isDefault === true) entry.isDefault = true;
    parsed.push(entry);
  }

  if (parsed.length === 0) {
    return defaults;
  }

  // En az 1 aktif avatar güvencesi
  if (!parsed.some((a) => a.status === 'active')) {
    parsed[0].status = 'active';
  }

  // Tekil ve aktif varsayılan avatar güvencesi
  let defaultFound = false;
  parsed.forEach((a) => {
    if (a.isDefault) {
      if (a.status !== 'active' || defaultFound) {
        delete a.isDefault;
      } else {
        defaultFound = true;
      }
    }
  });
  if (!defaultFound) {
    const firstActive = parsed.find((a) => a.status === 'active') || parsed[0];
    firstActive.isDefault = true;
  }

  return parsed.sort((a, b) => a.sortOrder - b.sortOrder);
}

export function sanitizeReactions(raw: unknown): ReactionConfig[] {
  const defaults = getDefaultReactions();
  // Yalnızca Firestore dokümanında reactions alanı hiç yoksa varsayılan listeyi kullan
  if (!Array.isArray(raw)) {
    return defaults;
  }

  const defaultById = new Map(defaults.map((d) => [d.id, d]));
  const seenIds = new Set<string>();
  const parsed: ReactionConfig[] = [];

  for (let i = 0; i < raw.length && parsed.length < MAX_REACTIONS_COUNT; i++) {
    const rec = asRecord(raw[i]);
    const rawId = typeof rec.id === 'string' ? rec.id.trim().slice(0, 48) : '';
    if (!rawId || seenIds.has(rawId)) continue;

    const def = defaultById.get(rawId);
    const rawImageDataUrl =
      typeof rec.imageDataUrl === 'string' &&
      rec.imageDataUrl.startsWith('data:image/') &&
      rec.imageDataUrl.length <= MAX_REACTION_IMAGE_DATA_URL_CHARS
        ? rec.imageDataUrl
        : undefined;

    const rawAssetPath =
      typeof rec.assetPath === 'string' &&
      rec.assetPath.trim().startsWith('/') &&
      rec.assetPath.trim().length <= 200
        ? rec.assetPath.trim()
        : undefined;

    const rawIcon =
      typeof rec.icon === 'string' && rec.icon.trim()
        ? rec.icon.trim().slice(0, 12)
        : def?.icon || '';

    const rawCode =
      typeof rec.code === 'string' && rec.code.trim()
        ? rec.code.trim().slice(0, 64)
        : def?.code || rawIcon || `:${rawId}:`;

    const fallbackAssetPath =
      !rawImageDataUrl && !rawAssetPath && def?.assetPath && rawCode === def.code
        ? def.assetPath
        : undefined;

    const effectiveAssetPath = rawAssetPath || fallbackAssetPath;
    const effectiveIcon =
      rawIcon || (effectiveAssetPath || rawImageDataUrl ? '🖼️' : rawCode.slice(0, 12));

    if (!rawCode && !effectiveIcon && !rawImageDataUrl && !effectiveAssetPath) {
      continue;
    }

    seenIds.add(rawId);
    const status: ToggleStatus =
      rec.status === 'active' || rec.status === 'hidden'
        ? rec.status
        : def?.status || 'active';
    const rawSound = typeof rec.sound === 'string' ? (rec.sound as ReactionSoundEffect) : undefined;
    const sound: ReactionSoundEffect =
      rawSound && VALID_REACTION_SOUNDS.has(rawSound) ? rawSound : def?.sound || 'default';

    const entry: ReactionConfig = {
      id: rawId,
      code: rawCode,
      label:
        typeof rec.label === 'string' && rec.label.trim()
          ? rec.label.trim().slice(0, 32)
          : def?.label || effectiveIcon,
      icon: effectiveIcon,
      status,
      sound,
      sortOrder: clampInt(rec.sortOrder, parsed.length + 1, 1, 999),
    };

    if (rawImageDataUrl) {
      entry.imageDataUrl = rawImageDataUrl;
    } else if (effectiveAssetPath) {
      entry.assetPath = effectiveAssetPath;
    }

    parsed.push(entry);
  }

  if (parsed.length === 0) {
    return defaults;
  }

  // En az 1 aktif reaksiyon güvencesi
  if (!parsed.some((r) => r.status === 'active')) {
    parsed[0].status = 'active';
  }

  return parsed.sort((a, b) => a.sortOrder - b.sortOrder);
}

export function resolveActiveAvatar(avatars: AvatarConfig[], rawSaved: string | null): string {
  const active = avatars.filter((a) => a.status === 'active');
  const defaultAvatar =
    active.find((a) => a.isDefault)?.emoji || active[0]?.emoji || '🦊';
  if (!rawSaved) return defaultAvatar;
  if (active.some((a) => a.emoji === rawSaved)) return rawSaved;
  // Eski ahtapot avatarı gizliyse otomatik Maymun avatarına geçir
  if (rawSaved === '🐙') {
    const monkey = active.find((a) => a.id === 'monkey' || a.emoji === '🐵');
    if (monkey) return monkey.emoji;
  }
  return defaultAvatar;
}

// =========================================================================
// KATMAN 1: ALT MOD & VARYANT ŞEMALARI (10/10 OYUN)
// =========================================================================

export const GAME_MODE_SCHEMAS: Record<string, GameModeSchemaDef[]> = {
  'everything-quiz': [
    {
      id: 'classic',
      label: 'Klasik Yarışma',
      description: 'Kendi konunu yaz veya Ortaya Karışık seçerek 4 şıklı yarış.',
      icon: '🎯',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      kind: 'mode',
    },
  ],
  'closest-guess': [
    {
      id: 'classic',
      label: 'Klasik Tahmin',
      description: 'Cevabı sayı olan sorularda en yakın tahmini yapan puanı kapar.',
      icon: '📏',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      kind: 'mode',
    },
  ],
  'true-or-bluff': [
    {
      id: 'classic',
      label: 'Klasik Sezgi',
      description: 'Kulağa tuhaf gelen iddiaların gerçek mi blöf mü olduğunu çöz.',
      icon: '🎭',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      kind: 'mode',
    },
  ],
  'isim-sehir': [
    {
      id: 'classic',
      label: 'Klasik İsim Şehir',
      description: 'Standart tempo ile açık kategorileri doldurup özgün kelimelerle puan topla.',
      icon: '📝',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      badge: 'Klasik',
      kind: 'mode',
    },
    {
      id: 'blitz',
      label: 'Hızlı Tur (Blitz)',
      description: 'Kısa yazma süresi ve hızlı erken bitiş geri sayımıyla yüksek tempolu kelime yarışı.',
      icon: '⚡',
      defaultStatus: 'active',
      defaultIsDefault: false,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      badge: 'Hızlı',
      kind: 'mode',
    },
  ],
  'hot-cold': [
    {
      id: 'grid',
      label: 'Mayın Tarlası Modu',
      description: 'Seçilen aralıkta kutular açılır, sırayla kutu seçilir; bombaya basan patlar!',
      icon: '💣',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      badge: 'Izgara',
      kind: 'mode',
    },
    {
      id: 'range',
      label: 'Aralık Modu',
      description: 'Sırayla sayı söyleyip aralığı daraltın; gizli mayın sayısını söyleyen patlar!',
      icon: '🎯',
      defaultStatus: 'active',
      defaultIsDefault: false,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      badge: 'Klasik',
      kind: 'mode',
    },
  ],
  'memory-match': [
    {
      id: 'classic',
      label: 'Klasik Hafıza',
      description: 'Sırayla iki kart aç, eşleşeni buldukça seri bonusuyla devam et.',
      icon: '🃏',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      badge: 'Klasik',
      kind: 'mode',
    },
    {
      id: 'speed',
      label: 'Hızlı Hafıza',
      description: 'Daha kısa hamle süresi ve hızlı kapanan kartlarla refleks odaklı hafıza yarışı.',
      icon: '⚡',
      defaultStatus: 'active',
      defaultIsDefault: false,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      badge: 'Hızlı',
      kind: 'mode',
    },
  ],
  'box-duel': [
    {
      id: 'classic',
      label: 'Klasik Kutu Düellosu',
      description: 'Kutunu gizlice gör, kalkan veya takasla stratejik hamle yap.',
      icon: '👀',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 3,
      defaultMaxPlayers: 12,
      badge: 'Klasik',
      kind: 'mode',
    },
    {
      id: 'chaos',
      label: 'Kaos Modu',
      description: 'Masada ekstra bomba dolaşır — blöf, kalkan ve zorla takas çok daha tehlikeli!',
      icon: '💥',
      defaultStatus: 'active',
      defaultIsDefault: false,
      defaultMinPlayers: 3,
      defaultMaxPlayers: 12,
      badge: 'Yüksek Risk',
      kind: 'mode',
    },
  ],
  'flag-quiz': [
    {
      id: 'easy',
      label: 'Kolay',
      description: 'Tanıdık ve popüler dünya bayrakları gelir.',
      icon: '🌱',
      defaultStatus: 'active',
      defaultIsDefault: false,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      kind: 'difficulty',
    },
    {
      id: 'medium',
      label: 'Orta',
      description: 'Klasik ve orta seviye bayraklar karışık gelir; arada kafa karıştıran şıklar çıkar.',
      icon: '⚡',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      kind: 'difficulty',
    },
    {
      id: 'hard',
      label: 'Zor',
      description: 'Nadir bayraklar ve birbirine ikiz kadar benzeyen bayrak çeldiricileri masaya düşer!',
      icon: '🔥',
      defaultStatus: 'active',
      defaultIsDefault: false,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      kind: 'difficulty',
    },
  ],
  'code-breaker': [
    {
      id: 'race',
      label: 'Ortak Kasa Yarışı',
      description:
        'Herkes ortak süre boyunca aynı gizli şifreyi kırmaya çalışır — hızlı ve az denemede kıran zirveye çıkar.',
      icon: '🏁',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      badge: '2–12 Kişi',
      kind: 'mode',
    },
    {
      id: 'duel',
      label: 'Şifre Kur & Çöz',
      description: 'İki oyuncu sırayla birbirine gizli şifre kurup kırmaya çalışır.',
      icon: '⚔️',
      defaultStatus: 'active',
      defaultIsDefault: false,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 2,
      badge: '2 Kişi',
      kind: 'mode',
    },
  ],
  'operation-zero': [
    {
      id: 'standard',
      label: 'Standart Operasyon',
      description: '1 Teknisyen cihazın başında, diğerleri gizli kılavuz sayfalarında ekipçe kilitleri çözer.',
      icon: '💣',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 6,
      kind: 'mode',
    },
    {
      id: 'wires',
      label: 'Kablo Devresi',
      description: 'Dinamik renk ve seri no koşullarıyla doğru kabloyu kesme modülü.',
      icon: '🔌',
      defaultStatus: 'active',
      defaultMinPlayers: 2,
      defaultMaxPlayers: 6,
      kind: 'module',
    },
    {
      id: 'keypad',
      label: 'Sembol Tuş Takımı',
      description: '5 sütunlu dinamik sembol tablosunda doğru sırayı tuşlama modülü.',
      icon: '🔣',
      defaultStatus: 'active',
      defaultMinPlayers: 2,
      defaultMaxPlayers: 6,
      kind: 'module',
    },
    {
      id: 'button',
      label: 'Güvenlik Butonu',
      description: 'Pil, gösterge ve LED şerit rengine göre tek tık veya basılı tutma modülü.',
      icon: '🔴',
      defaultStatus: 'active',
      defaultMinPlayers: 2,
      defaultMaxPlayers: 6,
      kind: 'module',
    },
    {
      id: 'cipher',
      label: 'Şifre Çarkı',
      description: '3 harfli dönen kadranlardan geçerli taktik kodu bulma modülü.',
      icon: '🔐',
      defaultStatus: 'active',
      defaultMinPlayers: 2,
      defaultMaxPlayers: 6,
      kind: 'module',
    },
    {
      id: 'signal',
      label: 'Sinyal Frekansı',
      description: 'Kısa-uzun sinyal desenini eşleşen MHz frekansına ayarlama modülü.',
      icon: '📡',
      defaultStatus: 'active',
      defaultMinPlayers: 2,
      defaultMaxPlayers: 6,
      kind: 'module',
    },
  ],
  'football-pair': [
    {
      id: 'criteria-pair',
      label: 'Kriter Çifti',
      description: 'Kulüp+Kulüp, Kulüp+Ülke veya 2 Futbolcu→Ortak Kulüp sorularında benzersiz cevap avı.',
      icon: '🎯',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 12,
      kind: 'mode',
    },
    {
      id: 'grid-duel',
      label: '3×3 Futbol Izgarası',
      description: '1v1 veya 2 takım halinde 3×3 futbol matrisinde 3’lü seri yapma düellosu (Ani Ölüm Uzatmalı).',
      icon: '⚔️',
      badge: '2–8 Kişi',
      defaultStatus: 'active',
      defaultMinPlayers: 2,
      defaultMaxPlayers: 8,
      kind: 'mode',
    },
  ],
  'vaka-404': [
    {
      id: 'coop-investigation',
      label: 'Ekip Soruşturması',
      description:
        'Asimetrik delil klasörleri, ortak ipucu panosu ve %100 zorunlu uzlaşma finaliyle co-op dedektiflik.',
      icon: '🔍',
      badge: '2–6 Kişi',
      defaultStatus: 'active',
      defaultIsDefault: true,
      defaultMinPlayers: 2,
      defaultMaxPlayers: 6,
      kind: 'mode',
    },
  ],
};

// =========================================================================
// KATMAN 2: HOST KURULUM SEÇENEK HAVUZLARI & HOST KİLİDİ (10/10 OYUN)
// =========================================================================

const DIFFICULTY_CATALOG: SetupOptionChoiceMeta[] = [
  { value: 'easy', label: '🌱 Kolay' },
  { value: 'medium', label: '⚡ Orta' },
  { value: 'hard', label: '🔥 Zor' },
];

const TOPIC_MODE_CATALOG: SetupOptionChoiceMeta[] = [
  { value: 'custom', label: '✍️ Konu Yaz' },
  { value: 'mixed', label: '🎲 Ortaya Karışık' },
];

export const GAME_SETUP_OPTION_SCHEMAS: Record<string, SetupOptionSchemaDef[]> = {
  'everything-quiz': [
    {
      key: 'topicMode',
      label: 'Konu Seçim Tipi',
      description: 'Hostun özel konu yazıp yazamayacağı veya Ortaya Karışık seçebileceği havuz.',
      valueType: 'string',
      catalog: TOPIC_MODE_CATALOG,
      defaultOptions: ['custom', 'mixed'],
      defaultValue: 'custom',
      defaultAllowHostOverride: true,
    },
    {
      key: 'difficulty',
      label: 'Zorluk Seçenekleri',
      description: 'Kurulum ekranında seçilebilecek zorluk seviyeleri.',
      valueType: 'string',
      catalog: DIFFICULTY_CATALOG,
      defaultOptions: ['easy', 'medium', 'hard'],
      defaultValue: 'medium',
      defaultAllowHostOverride: true,
    },
    {
      key: 'questionCount',
      label: 'Soru Sayısı Seçenekleri',
      description: 'Hosta sunulan soru adedi butonları.',
      valueType: 'number',
      min: 3,
      max: 25,
      step: 1,
      unit: 'soru',
      allowCustomNumericChips: true,
      defaultOptions: [5, 10, 15, 20],
      defaultValue: 10,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultQuestionCount',
    },
    {
      key: 'questionDurationSec',
      label: 'Soru Süresi Seçenekleri',
      description: 'Her soru için kurulumda seçilebilecek süre seçenekleri.',
      valueType: 'number',
      min: 8,
      max: 60,
      step: 1,
      unit: 'sn',
      allowCustomNumericChips: true,
      defaultOptions: [15, 20, 30],
      defaultValue: 20,
      defaultAllowHostOverride: true,
      legacyParamKey: 'questionDurationSec',
    },
  ],
  'closest-guess': [
    {
      key: 'topicMode',
      label: 'Konu Seçim Tipi',
      description: 'Hostun özel konu yazıp yazamayacağı veya Ortaya Karışık seçebileceği havuz.',
      valueType: 'string',
      catalog: TOPIC_MODE_CATALOG,
      defaultOptions: ['custom', 'mixed'],
      defaultValue: 'custom',
      defaultAllowHostOverride: true,
    },
    {
      key: 'difficulty',
      label: 'Zorluk Seçenekleri',
      description: 'Kurulum ekranında seçilebilecek zorluk seviyeleri.',
      valueType: 'string',
      catalog: DIFFICULTY_CATALOG,
      defaultOptions: ['easy', 'medium', 'hard'],
      defaultValue: 'medium',
      defaultAllowHostOverride: true,
    },
    {
      key: 'questionCount',
      label: 'Tur Sayısı Seçenekleri',
      description: 'Hosta sunulan sayısal tahmin soru sayısı seçenekleri.',
      valueType: 'number',
      min: 3,
      max: 25,
      step: 1,
      unit: 'tur',
      allowCustomNumericChips: true,
      defaultOptions: [5, 10, 15, 20],
      defaultValue: 10,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultQuestionCount',
    },
    {
      key: 'questionDurationSec',
      label: 'Tahmin Süresi Seçenekleri',
      description: 'Her tur için kurulumda seçilebilecek tahmin süreleri.',
      valueType: 'number',
      min: 8,
      max: 60,
      step: 1,
      unit: 'sn',
      allowCustomNumericChips: true,
      defaultOptions: [15, 20, 30],
      defaultValue: 20,
      defaultAllowHostOverride: true,
      legacyParamKey: 'questionDurationSec',
    },
  ],
  'true-or-bluff': [
    {
      key: 'topicMode',
      label: 'Konu Seçim Tipi',
      description: 'Hostun özel konu yazıp yazamayacağı veya Ortaya Karışık seçebileceği havuz.',
      valueType: 'string',
      catalog: TOPIC_MODE_CATALOG,
      defaultOptions: ['custom', 'mixed'],
      defaultValue: 'custom',
      defaultAllowHostOverride: true,
    },
    {
      key: 'difficulty',
      label: 'Zorluk Seçenekleri',
      description: 'Kurulum ekranında seçilebilecek zorluk seviyeleri.',
      valueType: 'string',
      catalog: DIFFICULTY_CATALOG,
      defaultOptions: ['easy', 'medium', 'hard'],
      defaultValue: 'medium',
      defaultAllowHostOverride: true,
    },
    {
      key: 'questionCount',
      label: 'Tur Sayısı Seçenekleri',
      description: 'Hosta sunulan ifade/tur sayısı butonları.',
      valueType: 'number',
      min: 3,
      max: 25,
      step: 1,
      unit: 'tur',
      allowCustomNumericChips: true,
      defaultOptions: [5, 10, 15, 20],
      defaultValue: 10,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultQuestionCount',
    },
    {
      key: 'questionDurationSec',
      label: 'Karar Süresi Seçenekleri',
      description: 'Her iddia için kurulumda seçilebilecek karar süreleri.',
      valueType: 'number',
      min: 6,
      max: 45,
      step: 1,
      unit: 'sn',
      allowCustomNumericChips: true,
      defaultOptions: [10, 15, 20, 30],
      defaultValue: 15,
      defaultAllowHostOverride: true,
      legacyParamKey: 'questionDurationSec',
    },
  ],
  'isim-sehir': [
    {
      key: 'totalRounds',
      label: 'Tur Sayısı Seçenekleri',
      description: 'Kurulumda hosta sunulan tur sayısı havuzu.',
      valueType: 'number',
      min: 1,
      max: 28,
      step: 1,
      unit: 'tur',
      allowCustomNumericChips: true,
      defaultOptions: [3, 5, 10, 15],
      defaultValue: 5,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultRounds',
    },
    {
      key: 'roundDuration',
      label: 'Yazma Süresi Seçenekleri',
      description: 'Klasik modda hostun seçebileceği yazma süreleri.',
      valueType: 'number',
      min: 20,
      max: 120,
      step: 5,
      unit: 'sn',
      allowCustomNumericChips: true,
      defaultOptions: [45, 60, 90],
      defaultValue: 60,
      defaultAllowHostOverride: true,
      legacyParamKey: 'writingDurationSec',
    },
  ],
  'hot-cold': [
    {
      key: 'gridSize',
      label: 'Izgara Boyutu Seçenekleri',
      description: 'Mayın Tarlası modunda seçilebilecek toplam kutu sayıları.',
      valueType: 'number',
      min: 9,
      max: 64,
      step: 1,
      unit: 'kutu',
      catalog: [
        { value: 16, label: '4×4 (16 Kutu)' },
        { value: 25, label: '5×5 (25 Kutu)' },
        { value: 36, label: '6×6 (36 Kutu)' },
        { value: 49, label: '7×7 (49 Kutu)' },
        { value: 64, label: '8×8 (64 Kutu)' },
      ],
      allowCustomNumericChips: true,
      defaultOptions: [16, 25, 36, 49],
      defaultValue: 25,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultGridSize',
    },
    {
      key: 'rangeMax',
      label: 'Sayı Aralığı Üst Sınır Seçenekleri',
      description: 'Aralık modunda hostun seçebileceği üst sınırlar.',
      valueType: 'number',
      min: 20,
      max: 5000,
      step: 10,
      allowCustomNumericChips: true,
      defaultOptions: [100, 200, 500],
      defaultValue: 100,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultMaxRange',
    },
    {
      key: 'mineCount',
      label: 'Gizli Mayın Sayısı Seçenekleri',
      description: 'Mayın Tarlası modunda seçilebilecek gizli mayın sayıları.',
      valueType: 'number',
      min: 1,
      max: 15,
      step: 1,
      unit: 'mayın',
      allowCustomNumericChips: true,
      defaultOptions: [1, 2, 3, 5],
      defaultValue: 2,
      defaultAllowHostOverride: true,
    },
    {
      key: 'showHints',
      label: 'Komşu İpuçları (0-1-2)',
      description: 'Açılan kutunun etrafındaki mayın sayısını gösterme ayarı.',
      valueType: 'boolean',
      catalog: [
        { value: true, label: '🧭 Açık' },
        { value: false, label: '🚫 Kapalı' },
      ],
      defaultOptions: [true, false],
      defaultValue: true,
      defaultAllowHostOverride: true,
    },
    {
      key: 'totalRounds',
      label: 'Tur Sayısı Seçenekleri',
      description: 'Kurulumda hosta sunulan tur adedi havuzu.',
      valueType: 'number',
      min: 1,
      max: 15,
      step: 1,
      unit: 'tur',
      allowCustomNumericChips: true,
      defaultOptions: [3, 5, 7],
      defaultValue: 5,
      defaultAllowHostOverride: true,
    },
  ],
  'memory-match': [
    {
      key: 'gridSize',
      label: 'Izgara Boyutu Seçenekleri',
      description: 'Kurulumda seçilebilecek kart masası boyutları.',
      valueType: 'string',
      catalog: [
        { value: '4x4', label: '4 × 4 (16 Kart)' },
        { value: '4x5', label: '4 × 5 (20 Kart)' },
        { value: '4x6', label: '4 × 6 (24 Kart)' },
        { value: '6x6', label: '6 × 6 (36 Kart)' },
      ],
      defaultOptions: ['4x4', '4x5', '6x6'],
      defaultValue: '4x4',
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultGridSize',
    },
    {
      key: 'themeId',
      label: 'Kart Teması Seçenekleri',
      description: 'Hostun seçebileceği kart simge paketleri.',
      valueType: 'string',
      catalog: [
        { value: 'distinct', label: '🎯 Süper Belirgin' },
        { value: 'animals', label: '🐾 Hayvanlar' },
        { value: 'food', label: '🍕 Yiyecekler' },
        { value: 'space', label: '🚀 Uzay & Macera' },
      ],
      defaultOptions: ['distinct', 'animals', 'food', 'space'],
      defaultValue: 'distinct',
      defaultAllowHostOverride: true,
    },
  ],
  'box-duel': [
    {
      key: 'totalRounds',
      label: 'Tur Sayısı Seçenekleri',
      description: 'Kurulumda seçilebilecek toplam tur sayıları.',
      valueType: 'number',
      min: 2,
      max: 12,
      step: 1,
      unit: 'tur',
      allowCustomNumericChips: true,
      defaultOptions: [4, 5, 7],
      defaultValue: 5,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultRounds',
    },
    {
      key: 'bombCount',
      label: 'Garantili Bomba Sayısı Seçenekleri',
      description: 'Her turda masaya dağıtılan garantili bomba sayısı seçenekleri.',
      valueType: 'number',
      min: 1,
      max: 5,
      step: 1,
      unit: 'bomba',
      allowCustomNumericChips: true,
      defaultOptions: [1, 2, 3],
      defaultValue: 1,
      defaultAllowHostOverride: true,
    },
  ],
  'flag-quiz': [
    {
      key: 'questionCount',
      label: 'Bayrak Sayısı Seçenekleri',
      description: 'Kurulumda seçilebilecek bayrak adedi butonları.',
      valueType: 'number',
      min: 5,
      max: 30,
      step: 1,
      unit: 'bayrak',
      allowCustomNumericChips: true,
      defaultOptions: [10, 15, 20],
      defaultValue: 10,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultQuestionCount',
    },
    {
      key: 'questionDurationSec',
      label: 'Bayrak Süresi Seçenekleri',
      description: 'Her ülke bayrağı için kurulumda seçilebilecek süreler.',
      valueType: 'number',
      min: 8,
      max: 45,
      step: 1,
      unit: 'sn',
      allowCustomNumericChips: true,
      defaultOptions: [15, 20, 30],
      defaultValue: 20,
      defaultAllowHostOverride: true,
      legacyParamKey: 'questionDurationSec',
    },
  ],
  'code-breaker': [
    {
      key: 'codeLength',
      label: 'Hane Uzunluğu Seçenekleri',
      description: 'Gizli şifrenin kaç haneli olabileceğini belirler.',
      valueType: 'number',
      min: 4,
      max: 5,
      step: 1,
      unit: 'hane',
      catalog: [
        { value: 4, label: '4 Hane' },
        { value: 5, label: '5 Hane' },
      ],
      defaultOptions: [4, 5],
      defaultValue: 4,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultCodeLength',
    },
    {
      key: 'maxAttempts',
      label: 'Tahmin Hakkı Seçenekleri',
      description: 'Oyunculara tanınan toplam tahmin hakkı seçenekleri.',
      valueType: 'number',
      min: 6,
      max: 15,
      step: 1,
      unit: 'hak',
      catalog: [
        { value: 8, label: '8 Hak' },
        { value: 10, label: '10 Hak' },
        { value: 12, label: '12 Hak' },
      ],
      allowCustomNumericChips: true,
      defaultOptions: [8, 10, 12],
      defaultValue: 8,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultMaxAttempts',
    },
    {
      key: 'roundDurationSec',
      label: 'Tur Süresi Seçenekleri',
      description: 'Ortak kasa veya düello çözme süresi seçenekleri.',
      valueType: 'number',
      min: 60,
      max: 420,
      step: 30,
      unit: 'sn',
      catalog: [
        { value: 120, label: '2 dk (120 sn)' },
        { value: 180, label: '3 dk (180 sn)' },
        { value: 240, label: '4 dk (240 sn)' },
        { value: 300, label: '5 dk (300 sn)' },
      ],
      allowCustomNumericChips: true,
      defaultOptions: [120, 180, 240],
      defaultValue: 180,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultRoundDurationSec',
    },
    {
      key: 'allowRepeats',
      label: 'Tekrarlı Renk İzni',
      description: 'Aynı renk/şeklin şifrede birden fazla kez bulunma seçeneği.',
      valueType: 'boolean',
      catalog: [
        { value: false, label: 'Kapalı' },
        { value: true, label: 'Açık' },
      ],
      defaultOptions: [false, true],
      defaultValue: false,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultAllowRepeats',
    },
  ],
  'operation-zero': [
    {
      key: 'difficulty',
      label: 'Zorluk Seçenekleri',
      description: 'Kablo sayısı ve modül karışımını belirleyen zorluk havuzu.',
      valueType: 'string',
      catalog: DIFFICULTY_CATALOG,
      defaultOptions: ['easy', 'medium', 'hard'],
      defaultValue: 'medium',
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultDifficulty',
    },
    {
      key: 'moduleCount',
      label: 'Modül Sayısı Seçenekleri',
      description: 'Cihaz üzerinde kaç kilit modülü oluşturulabileceğini belirler.',
      valueType: 'number',
      min: 1,
      max: 5,
      step: 1,
      unit: 'modül',
      catalog: [
        { value: 3, label: '3 Modül' },
        { value: 4, label: '4 Modül' },
        { value: 5, label: '5 Modül' },
      ],
      allowCustomNumericChips: true,
      defaultOptions: [3, 4, 5],
      defaultValue: 4,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultModuleCount',
    },
    {
      key: 'timeLimitSec',
      label: 'Görev Süresi Seçenekleri',
      description: 'Ekibin cihazı çözmesi için verilen süre havuzu.',
      valueType: 'number',
      min: 90,
      max: 600,
      step: 30,
      unit: 'sn',
      catalog: [
        { value: 180, label: '3 dk (180 sn)' },
        { value: 240, label: '4 dk (240 sn)' },
        { value: 300, label: '5 dk (300 sn)' },
        { value: 360, label: '6 dk (360 sn)' },
      ],
      allowCustomNumericChips: true,
      defaultOptions: [180, 240, 300],
      defaultValue: 240,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultTimeSec',
    },
    {
      key: 'maxStrikes',
      label: 'Hata Hakkı (Strike) Seçenekleri',
      description: 'Cihaz patlamadan önce izin verilen yanlış hamle sayısı seçenekleri.',
      valueType: 'number',
      min: 1,
      max: 5,
      step: 1,
      unit: 'hata',
      catalog: [
        { value: 1, label: '1 Hata' },
        { value: 2, label: '2 Hata' },
        { value: 3, label: '3 Hata' },
      ],
      allowCustomNumericChips: true,
      defaultOptions: [2, 3],
      defaultValue: 3,
      defaultAllowHostOverride: true,
      legacyParamKey: 'defaultMaxStrikes',
    },
  ],
  'football-pair': [
    {
      key: 'leagueScope',
      label: 'Lig Kapsamı Seçenekleri',
      description: 'Soruların hangi lig havuzundan üretileceğini belirler.',
      valueType: 'string',
      catalog: [
        { value: 'super-lig', label: '🇹🇷 Süper Lig Ağırlıklı' },
        { value: 'top-5', label: '🌍 5 Büyük Lig' },
        { value: 'mixed', label: '⚡ Karışık' },
      ],
      defaultOptions: ['super-lig', 'top-5', 'mixed'],
      defaultValue: 'mixed',
      defaultAllowHostOverride: true,
    },
    {
      key: 'era',
      label: 'Dönem Seçenekleri',
      description: 'Yalnızca güncel/aktif futbolcular veya efsaneler dahil havuz seçimi.',
      valueType: 'string',
      catalog: [
        { value: 'active', label: '⚡ Sadece Güncel / Aktif' },
        { value: 'all', label: '🏆 Efsaneler Dahil' },
      ],
      defaultOptions: ['active', 'all'],
      defaultValue: 'all',
      defaultAllowHostOverride: true,
    },
    {
      key: 'difficulty',
      label: 'Zorluk Seçenekleri',
      description: 'Cevap yoğunluğu ve popülerlik eşiğini belirler.',
      valueType: 'string',
      catalog: DIFFICULTY_CATALOG,
      defaultOptions: ['easy', 'medium', 'hard'],
      defaultValue: 'medium',
      defaultAllowHostOverride: true,
    },
    {
      key: 'totalRounds',
      label: 'Kriter Çifti Tur Sayısı',
      description: 'Kriter Çifti modunda oynanacak tur sayısı seçenekleri.',
      valueType: 'number',
      min: 3,
      max: 20,
      step: 1,
      unit: 'tur',
      catalog: [
        { value: 5, label: '5 Tur' },
        { value: 8, label: '8 Tur' },
        { value: 10, label: '10 Tur' },
        { value: 15, label: '15 Tur' },
      ],
      allowCustomNumericChips: true,
      defaultOptions: [5, 8, 10, 15],
      defaultValue: 8,
      defaultAllowHostOverride: true,
    },
    {
      key: 'turnDurationSec',
      label: 'Kriter Çifti Tur Süresi',
      description: 'Kriter Çifti modunda her tur için verilen düşünme süresi.',
      valueType: 'number',
      min: 10,
      max: 90,
      step: 5,
      unit: 'sn',
      catalog: [
        { value: 20, label: '20 sn' },
        { value: 30, label: '30 sn' },
        { value: 45, label: '45 sn' },
      ],
      allowCustomNumericChips: true,
      defaultOptions: [20, 30, 45],
      defaultValue: 30,
      defaultAllowHostOverride: true,
    },
    {
      key: 'gridTurnDurationSec',
      label: '3×3 Hamle Süresi',
      description: '3×3 Futbol Izgarası modunda her hamle için tanınan süre.',
      valueType: 'number',
      min: 10,
      max: 90,
      step: 5,
      unit: 'sn',
      catalog: [
        { value: 20, label: '20 sn' },
        { value: 30, label: '30 sn' },
        { value: 45, label: '45 sn' },
      ],
      allowCustomNumericChips: true,
      defaultOptions: [20, 30, 45],
      defaultValue: 30,
      defaultAllowHostOverride: true,
    },
  ],
  'vaka-404': [
    {
      key: 'difficultyFilter',
      label: 'Zorluk Filtresi Seçenekleri',
      description: 'Kurulum ekranında seçilebilecek vaka zorluk havuzu.',
      valueType: 'string',
      catalog: [
        { value: 'all', label: '🎲 Tümü' },
        { value: 'easy', label: '🌱 Kolay' },
        { value: 'medium', label: '⚡ Orta' },
        { value: 'hard', label: '🔥 Zor' },
      ],
      defaultOptions: ['all', 'easy', 'medium', 'hard'],
      defaultValue: 'all',
      defaultAllowHostOverride: true,
    },
    {
      key: 'timeLimitSec',
      label: 'Soruşturma Süresi Seçenekleri',
      description: 'Ekibin vakayı çözmesi ve %100 uzlaşmaya varması için verilen süre havuzu.',
      valueType: 'number',
      min: 180,
      max: 1800,
      step: 60,
      unit: 'sn',
      catalog: [
        { value: 360, label: '6 dk (360 sn)' },
        { value: 600, label: '10 dk (600 sn)' },
        { value: 900, label: '15 dk (900 sn)' },
      ],
      allowCustomNumericChips: true,
      defaultOptions: [360, 600, 900],
      defaultValue: 600,
      defaultAllowHostOverride: true,
    },
    {
      key: 'maxHints',
      label: 'İpucu Hakkı Seçenekleri',
      description: 'Soruşturma boyunca açılabilecek kademeli ipucu sayısı seçenekleri.',
      valueType: 'number',
      min: 0,
      max: 2,
      step: 1,
      unit: 'ipucu',
      catalog: [
        { value: 0, label: 'İpucu Yok (0)' },
        { value: 1, label: '1 İpucu' },
        { value: 2, label: '2 İpucu' },
      ],
      allowCustomNumericChips: false,
      defaultOptions: [0, 1, 2],
      defaultValue: 2,
      defaultAllowHostOverride: true,
    },
  ],
};

// =========================================================================
// KATMAN 3: İÇ MEKANİK & PUANLAMA PARAMETRELERİ (10/10 OYUN)
// =========================================================================

export const GAME_PARAM_SCHEMAS: Record<string, ConfigParamDef[]> = {
  'everything-quiz': [
    {
      key: 'questionDurationSec',
      label: 'Yedek Soru Süresi',
      description: 'Kurulumda süre belirtilmezse kullanılan varsayılan cevaplama süresi.',
      group: 'timing',
      type: 'number',
      min: 8,
      max: 60,
      step: 1,
      unit: 'sn',
      defaultValue: 20,
    },
    {
      key: 'revealDurationSec',
      label: 'Otomatik Açıklama Süresi',
      description: '0 iken kurucu elle geçer; >0 ise bu süre sonunda sonraki soruya geçer.',
      group: 'timing',
      type: 'number',
      min: 0,
      max: 20,
      step: 1,
      unit: 'sn',
      defaultValue: 0,
    },
    {
      key: 'baseCorrectPoints',
      label: 'Doğru Cevap Taban Puanı',
      description: 'Doğru şıkkı bilen her oyuncuya eklenen puan.',
      group: 'scoring',
      type: 'number',
      min: 10,
      max: 500,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'speedBonusMax',
      label: 'Maksimum Hız Bonusu',
      description: '0 iken kapalıdır; açıldığında hızlı doğru cevaplara ek puan verir.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 100,
      step: 5,
      unit: 'puan',
      defaultValue: 0,
    },
  ],
  'closest-guess': [
    {
      key: 'questionDurationSec',
      label: 'Yedek Tahmin Süresi',
      description: 'Kurulumda süre belirtilmezse kullanılan varsayılan tahmin süresi.',
      group: 'timing',
      type: 'number',
      min: 8,
      max: 60,
      step: 1,
      unit: 'sn',
      defaultValue: 20,
    },
    {
      key: 'revealDurationSec',
      label: 'Otomatik Açıklama Süresi',
      description: '0 iken kurucu elle geçer; >0 ise süre sonunda sonraki tura geçer.',
      group: 'timing',
      type: 'number',
      min: 0,
      max: 20,
      step: 1,
      unit: 'sn',
      defaultValue: 0,
    },
    {
      key: 'winnerPoints',
      label: 'Kazanan Puanı',
      description: 'En yakın tahmini yapan (veya eşitlikte en hızlı) oyuncunun puanı.',
      group: 'scoring',
      type: 'number',
      min: 5,
      max: 200,
      step: 5,
      unit: 'puan',
      defaultValue: 10,
    },
    {
      key: 'tiePoints',
      label: 'Eşitlik Puanı',
      description: 'Aynı uzaklıkta tahmin yapan diğer oyuncuların aldığı puan.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 150,
      step: 1,
      unit: 'puan',
      defaultValue: 7,
    },
    {
      key: 'exactHitPoints',
      label: 'Tam İsabet Puanı',
      description: 'Sayıyı birebir tutturan en hızlı oyuncunun puanı.',
      group: 'scoring',
      type: 'number',
      min: 10,
      max: 300,
      step: 5,
      unit: 'puan',
      defaultValue: 20,
    },
  ],
  'true-or-bluff': [
    {
      key: 'questionDurationSec',
      label: 'Yedek Karar Süresi',
      description: 'Kurulumda süre belirtilmezse kullanılan varsayılan karar süresi.',
      group: 'timing',
      type: 'number',
      min: 6,
      max: 45,
      step: 1,
      unit: 'sn',
      defaultValue: 15,
    },
    {
      key: 'revealDurationSec',
      label: 'Otomatik Açıklama Süresi',
      description: '0 iken kurucu elle geçer; >0 ise süre sonunda sonraki tura geçer.',
      group: 'timing',
      type: 'number',
      min: 0,
      max: 20,
      step: 1,
      unit: 'sn',
      defaultValue: 0,
    },
    {
      key: 'baseCorrectPoints',
      label: 'Doğru Sezgi Puanı',
      description: 'Doğru tahminde bulunan oyunculara verilen taban puan.',
      group: 'scoring',
      type: 'number',
      min: 10,
      max: 500,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'speedBonusMax',
      label: 'Maksimum Hız Bonusu',
      description: '0 iken kapalıdır; açıldığında hızlı doğru kararlara ek puan verir.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 100,
      step: 5,
      unit: 'puan',
      defaultValue: 0,
    },
    {
      key: 'wrongAnswerPenalty',
      label: 'Yanlış Tahmin Cezası',
      description: 'Yanlış seçen oyuncudan düşülen puan (0 = ceza yok; puan 0 altına düşmez).',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 200,
      step: 10,
      unit: 'puan',
      defaultValue: 0,
    },
  ],
  'isim-sehir': [
    {
      key: 'hurryCountdownSec',
      label: 'Erken Bitiş Geri Sayımı',
      description: 'Bir oyuncu tüm açık alanları doldurup bitirdiğinde kalan sürenin ineceği değer.',
      group: 'timing',
      type: 'number',
      min: 5,
      max: 25,
      step: 1,
      unit: 'sn',
      defaultValue: 10,
    },
    {
      key: 'blitzDurationSec',
      label: 'Hızlı Tur (Blitz) Süresi',
      description: 'Hızlı Tur modunda kullanılan sabit yazma süresi.',
      group: 'timing',
      type: 'number',
      min: 15,
      max: 60,
      step: 5,
      unit: 'sn',
      defaultValue: 30,
    },
    {
      key: 'appealVoteDurationSec',
      label: 'İtiraz Oylama Süresi',
      description: '0 iken çoğunlukla kapanır; >0 ise bu süre sonunda açık itirazlar sonuçlanır.',
      group: 'timing',
      type: 'number',
      min: 0,
      max: 60,
      step: 5,
      unit: 'sn',
      defaultValue: 0,
    },
    {
      key: 'uniqueWordPoints',
      label: 'Tekil Kelime Puanı',
      description: 'Yalnızca bir oyuncunun yazdığı geçerli cevabın puanı.',
      group: 'scoring',
      type: 'number',
      min: 5,
      max: 50,
      step: 5,
      unit: 'puan',
      defaultValue: 10,
    },
    {
      key: 'duplicateWordPoints',
      label: 'Pişti Kelime Puanı',
      description: 'İki veya daha fazla oyuncunun aynı yazdığı geçerli cevabın puanı.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 25,
      step: 1,
      unit: 'puan',
      defaultValue: 5,
    },
    {
      key: 'emptyWordPenalty',
      label: 'Boş / Geçersiz Cevap Cezası',
      description: 'Boş bırakılan veya geçersiz sayılan her alan için düşülen puan (0 = ceza yok).',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 10,
      step: 1,
      unit: 'puan',
      defaultValue: 0,
    },
    {
      key: 'catIsim',
      label: '🧑 İsim Kategorisi',
      description: 'İsim kategorisinin oyunda açık olup olmayacağı.',
      group: 'rules',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'catSehir',
      label: '🏙️ Şehir Kategorisi',
      description: 'Şehir kategorisinin oyunda açık olup olmayacağı.',
      group: 'rules',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'catHayvan',
      label: '🐾 Hayvan Kategorisi',
      description: 'Hayvan kategorisinin oyunda açık olup olmayacağı.',
      group: 'rules',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'catBitki',
      label: '🌿 Bitki Kategorisi',
      description: 'Bitki kategorisinin oyunda açık olup olmayacağı.',
      group: 'rules',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'catEsya',
      label: '🪑 Eşya Kategorisi',
      description: 'Eşya kategorisinin oyunda açık olup olmayacağı.',
      group: 'rules',
      type: 'boolean',
      defaultValue: true,
    },
    {
      key: 'catUnlu',
      label: '⭐ Ünlü Kategorisi',
      description: 'Ünlü kategorisinin oyunda açık olup olmayacağı.',
      group: 'rules',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  'flag-quiz': [
    {
      key: 'questionDurationSec',
      label: 'Yedek Bayrak Süresi',
      description: 'Kurulumda süre belirtilmezse kullanılan varsayılan bayrak süresi.',
      group: 'timing',
      type: 'number',
      min: 8,
      max: 45,
      step: 1,
      unit: 'sn',
      defaultValue: 20,
    },
    {
      key: 'revealDurationSec',
      label: 'Otomatik Açıklama Süresi',
      description: '0 iken kurucu elle geçer; >0 ise süre sonunda sonraki bayrağa geçer.',
      group: 'timing',
      type: 'number',
      min: 0,
      max: 20,
      step: 1,
      unit: 'sn',
      defaultValue: 0,
    },
    {
      key: 'baseCorrectPoints',
      label: 'Doğru Cevap Puanı',
      description: 'Doğru ülkeyi bilen oyuncunun taban puanı.',
      group: 'scoring',
      type: 'number',
      min: 5,
      max: 100,
      step: 5,
      unit: 'puan',
      defaultValue: 10,
    },
    {
      key: 'speedBonusMax',
      label: 'Maksimum Hız Bonusu',
      description: 'Hızlı doğru cevaba verilebilecek en yüksek ek puan.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 20,
      step: 1,
      unit: 'puan',
      defaultValue: 3,
    },
  ],
  'hot-cold': [
    {
      key: 'turnDurationSec',
      label: 'Hamle Süresi',
      description: 'Sırası gelen oyuncunun hamle yapması gereken süre.',
      group: 'timing',
      type: 'number',
      min: 5,
      max: 30,
      step: 1,
      unit: 'sn',
      defaultValue: 12,
    },
    {
      key: 'survivalPoints',
      label: 'Hayatta Kalma Puanı',
      description: 'Biri patladığında hayatta kalan diğer her oyuncuya eklenen puan.',
      group: 'scoring',
      type: 'number',
      min: 20,
      max: 500,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'boomPenalty',
      label: 'Patlama Puan Cezası',
      description: 'Mayına basan veya süresi dolan oyuncudan düşülen puan (0 = düşmez).',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 200,
      step: 10,
      unit: 'puan',
      defaultValue: 0,
    },
    {
      key: 'defaultMinRange',
      label: 'Aralık Modu Alt Sınırı',
      description: 'Aralık modunda sayı tahmininin başlangıç alt sınırı.',
      group: 'rules',
      type: 'number',
      min: 1,
      max: 50,
      step: 1,
      defaultValue: 1,
    },
    {
      key: 'reverseCardCount',
      label: '🔄 Yön Değiştir Kart Hakkı',
      description: 'Her oyuncunun maç boyu sahip olduğu Yön Değiştir kart sayısı.',
      group: 'rules',
      type: 'number',
      min: 0,
      max: 3,
      step: 1,
      unit: 'adet',
      defaultValue: 1,
    },
    {
      key: 'skipCardCount',
      label: '⏭️ Pas Geç Kart Hakkı',
      description: 'Her oyuncunun maç boyu sahip olduğu Pas Geç kart sayısı.',
      group: 'rules',
      type: 'number',
      min: 0,
      max: 3,
      step: 1,
      unit: 'adet',
      defaultValue: 1,
    },
  ],
  'memory-match': [
    {
      key: 'turnDurationSec',
      label: 'Hamle Süresi',
      description: 'Sırası gelen oyuncunun kart açması gereken süre.',
      group: 'timing',
      type: 'number',
      min: 6,
      max: 40,
      step: 1,
      unit: 'sn',
      defaultValue: 15,
    },
    {
      key: 'mismatchDelayMs',
      label: 'Kart Kapanma Gecikmesi',
      description: 'Eşleşmeyen iki kartın geri kapanmadan önce açık kalma süresi.',
      group: 'timing',
      type: 'number',
      min: 500,
      max: 3000,
      step: 50,
      unit: 'ms',
      defaultValue: 1250,
    },
    {
      key: 'matchPoints',
      label: 'Eşleşme Taban Puanı',
      description: 'Doğru eşleştirilen her çift için verilen taban puan.',
      group: 'scoring',
      type: 'number',
      min: 20,
      max: 500,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'streakBonus',
      label: 'Seri (Combo) Bonusu',
      description: 'Üst üste yapılan her ekstra eşleşmede artan kombo puanı.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 200,
      step: 10,
      unit: 'puan',
      defaultValue: 50,
    },
  ],
  'box-duel': [
    {
      key: 'actionDurationSec',
      label: 'Aksiyon Süresi',
      description: 'Her turda Kalkan / Takas / Barışçıl hamlesini seçme süresi.',
      group: 'timing',
      type: 'number',
      min: 8,
      max: 45,
      step: 1,
      unit: 'sn',
      defaultValue: 20,
    },
    {
      key: 'peaceBonus',
      label: 'Barışçıl Kal Bonusu',
      description: 'Barışçıl seçip takasa uğramayan oyuncuya verilen cesaret bonusu.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 200,
      step: 10,
      unit: 'puan',
      defaultValue: 50,
    },
    {
      key: 'bombPenalty',
      label: 'Bomba Hasarı / Cezası',
      description: 'Tur sonunda elinde bomba kalan oyuncunun puan kaybı.',
      group: 'scoring',
      type: 'number',
      min: 20,
      max: 300,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'initialShields',
      label: 'Başlangıç Kalkanı',
      description: 'Maç başında her oyuncuya verilen kalkan hakkı.',
      group: 'rules',
      type: 'number',
      min: 0,
      max: 5,
      step: 1,
      unit: 'adet',
      defaultValue: 2,
    },
    {
      key: 'tieExtraShields',
      label: 'Uzatma Ek Kalkanı',
      description: 'Uzatma turuna kalkanı bitmiş giren liderlere tanımlanan kalkan sayısı.',
      group: 'rules',
      type: 'number',
      min: 0,
      max: 3,
      step: 1,
      unit: 'adet',
      defaultValue: 1,
    },
  ],
  'code-breaker': [
    {
      key: 'duelSettingDurationSec',
      label: 'Düello Şifre Kurma Süresi',
      description: '2 kişilik Şifre Kur & Çöz modunda şifre belirleme süresi.',
      group: 'timing',
      type: 'number',
      min: 30,
      max: 120,
      step: 5,
      unit: 'sn',
      defaultValue: 60,
    },
    {
      key: 'crackBasePoints',
      label: 'Kırma Taban Puanı',
      description: 'Gizli şifreyi başarıyla kıran her oyuncuya verilen taban puan.',
      group: 'scoring',
      type: 'number',
      min: 100,
      max: 1000,
      step: 50,
      unit: 'puan',
      defaultValue: 500,
    },
    {
      key: 'remainingAttemptBonus',
      label: 'Kalan Hak Bonusu',
      description: 'Şifreyi kırdıktan sonra artan her tahmin hakkı başına ek puan.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 150,
      step: 10,
      unit: 'puan',
      defaultValue: 50,
    },
    {
      key: 'speedBonusMax',
      label: 'Maksimum Hız Bonusu',
      description: 'Kalan sürenin toplam süreye oranına göre verilen tavan hız bonusu.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 500,
      step: 25,
      unit: 'puan',
      defaultValue: 300,
    },
    {
      key: 'firstCrackBonus',
      label: 'İlk Kıran Liderlik Bonusu',
      description: 'Ortak kasa yarışında şifreyi ilk kıran oyuncuya verilen ekstra bonus.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 200,
      step: 10,
      unit: 'puan',
      defaultValue: 50,
    },
    {
      key: 'exactMatchPoints',
      label: 'Yakın Tahmin: Tam İsabet',
      description: 'Şifreyi kıramayanlarda en iyi denemedeki her tam isabet puanı.',
      group: 'scoring',
      type: 'number',
      min: 10,
      max: 150,
      step: 5,
      unit: 'puan',
      defaultValue: 70,
    },
    {
      key: 'colorMatchPoints',
      label: 'Yakın Tahmin: Renk İsabeti',
      description: 'Şifreyi kıramayanlarda en iyi denemedeki her doğru renk (yanlış yer) puanı.',
      group: 'scoring',
      type: 'number',
      min: 5,
      max: 75,
      step: 5,
      unit: 'puan',
      defaultValue: 25,
    },
  ],
  'operation-zero': [
    {
      key: 'allowRolePick',
      label: 'Teknisyen Elle Seçilebilsin',
      description: 'Kapalıysa teknisyen her maçta otomatik rastgele atanır.',
      group: 'rules',
      type: 'boolean',
      defaultValue: true,
    },
  ],
  'football-pair': [
    {
      key: 'revealDurationSec',
      label: 'Açıklama Bekleme Süresi',
      description: 'Kriter Çifti tur sonucu açıklandıktan sonra otomatik geçiş süresi.',
      group: 'timing',
      type: 'number',
      min: 3,
      max: 15,
      step: 1,
      unit: 'sn',
      defaultValue: 6,
    },
    {
      key: 'overtimeDurationSec',
      label: 'Ani Ölüm Uzatma Süresi',
      description: '3×3 Futbol Izgarası eşitliğinde açılan Ani Ölüm turunun süresi.',
      group: 'timing',
      type: 'number',
      min: 12,
      max: 60,
      step: 5,
      unit: 'sn',
      defaultValue: 25,
    },
    {
      key: 'baseCorrectPoints',
      label: 'Doğru Cevap Taban Puanı',
      description: 'Kriter Çifti modunda geçerli cevap veren her oyuncuya verilen taban puan.',
      group: 'scoring',
      type: 'number',
      min: 20,
      max: 300,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'uniqueBonusPoints',
      label: 'Benzersiz Cevap Bonusu',
      description: 'Kimsenin seçmediği geçerli bir futbolcu veya kulüp bulan oyuncuya ek puan.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 200,
      step: 10,
      unit: 'puan',
      defaultValue: 50,
    },
    {
      key: 'speedBonusMax',
      label: 'Maksimum Hız Bonusu',
      description: 'Kriter Çifti modunda en hızlı doğru cevaba verilen tavan hız bonusu.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 150,
      step: 5,
      unit: 'puan',
      defaultValue: 40,
    },
    {
      key: 'maxConsecutiveMisses',
      label: '3×3 Art Arda Hata / Pas Limiti',
      description: '3×3 ızgarada üst üste bu kadar yanlış/pas olursa maç mevcut hücrelere göre biter.',
      group: 'rules',
      type: 'number',
      min: 2,
      max: 14,
      step: 1,
      unit: 'tur',
      defaultValue: 6,
    },
  ],
  'vaka-404': [
    {
      key: 'culpritPoints',
      label: 'Fail Doğru Puanı',
      description: '1. soruda (Fail Kim?) %100 uzlaşma ile doğru tahmine verilen puan.',
      group: 'scoring',
      type: 'number',
      min: 100,
      max: 1000,
      step: 50,
      unit: 'puan',
      defaultValue: 500,
    },
    {
      key: 'evidencePoints',
      label: 'Kesin Delil Puanı',
      description: '2. soruda (Ele Veren Kesin Delil) doğru uzlaşmaya verilen puan.',
      group: 'scoring',
      type: 'number',
      min: 50,
      max: 500,
      step: 25,
      unit: 'puan',
      defaultValue: 250,
    },
    {
      key: 'motivePoints',
      label: 'Motivasyon Puanı',
      description: '3. soruda (Motivasyon) doğru uzlaşmaya verilen puan.',
      group: 'scoring',
      type: 'number',
      min: 50,
      max: 500,
      step: 25,
      unit: 'puan',
      defaultValue: 250,
    },
    {
      key: 'timeBonusMax',
      label: 'Maksimum Kalan Süre Bonusu',
      description: 'Vaka çözüldüğünde kalan süre oranına göre eklenen tavan puan.',
      group: 'scoring',
      type: 'number',
      min: 0,
      max: 500,
      step: 25,
      unit: 'puan',
      defaultValue: 200,
    },
    {
      key: 'hintPenalty',
      label: 'İpucu Cezası',
      description: 'Soruşturma sırasında açılan her kademeli ipucu için düşülen puan.',
      group: 'rules',
      type: 'number',
      min: 0,
      max: 400,
      step: 25,
      unit: 'puan',
      defaultValue: 150,
    },
  ],
};

// =========================================================================
// VARSAYILANLAR & SANİTİZASYON YARDIMCILARI
// =========================================================================

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function getDefaultParamsForGame(gameId: string): GameParamValues {
  const defs = GAME_PARAM_SCHEMAS[gameId] || [];
  const result: GameParamValues = {};
  defs.forEach((def) => {
    result[def.key] = def.defaultValue;
  });
  return result;
}

export function sanitizeParamsForGame(
  gameId: string,
  rawParams?: Record<string, unknown>
): GameParamValues {
  const defs = GAME_PARAM_SCHEMAS[gameId] || [];
  const result: GameParamValues = {};

  defs.forEach((def) => {
    const rawVal = rawParams?.[def.key];
    if (rawVal === undefined || rawVal === null) {
      result[def.key] = def.defaultValue;
      return;
    }

    if (def.type === 'number') {
      const parsed = Number(rawVal);
      if (!Number.isFinite(parsed)) {
        result[def.key] = def.defaultValue;
        return;
      }
      let clamped = parsed;
      if (typeof def.min === 'number') clamped = Math.max(def.min, clamped);
      if (typeof def.max === 'number') clamped = Math.min(def.max, clamped);
      result[def.key] = clamped;
      return;
    }

    if (def.type === 'boolean') {
      result[def.key] = Boolean(rawVal);
      return;
    }

    if (def.type === 'select') {
      const matched = def.options?.find((opt) => String(opt.value) === String(rawVal));
      result[def.key] = matched ? matched.value : def.defaultValue;
      return;
    }

    result[def.key] = String(rawVal).slice(0, 160);
  });

  return result;
}

export function getDefaultModesForGame(gameId: string): Record<string, GameModeOverride> {
  const defs = GAME_MODE_SCHEMAS[gameId] || [];
  const result: Record<string, GameModeOverride> = {};
  defs.forEach((def) => {
    const entry: GameModeOverride = {
      status: def.defaultStatus,
      minPlayers: def.defaultMinPlayers,
      maxPlayers: def.defaultMaxPlayers,
    };
    if (def.defaultIsDefault) {
      entry.isDefault = true;
    }
    result[def.id] = entry;
  });
  return result;
}

export function sanitizeModesForGame(
  gameId: string,
  rawModes?: Record<string, unknown>,
  legacyRawParams?: Record<string, unknown>
): Record<string, GameModeOverride> {
  const defs = GAME_MODE_SCHEMAS[gameId] || [];
  const src = asRecord(rawModes);
  const result: Record<string, GameModeOverride> = {};

  // Eski flag-quiz.params.defaultDifficulty değerini v1'den v2'ye sorunsuz taşı
  const legacyDefaultModeId =
    gameId === 'flag-quiz' &&
    typeof legacyRawParams?.defaultDifficulty === 'string' &&
    ['easy', 'medium', 'hard'].includes(legacyRawParams.defaultDifficulty)
      ? legacyRawParams.defaultDifficulty
      : null;

  const hasExplicitDefault = defs.some((def) => {
    const rawM = asRecord(src[def.id]);
    return (def.kind || 'mode') !== 'module' && rawM.isDefault === true;
  });

  defs.forEach((def) => {
    const rawM = asRecord(src[def.id]);
    const status: GameStatus =
      rawM.status === 'active' ||
      rawM.status === 'coming_soon' ||
      rawM.status === 'hidden' ||
      rawM.status === 'maintenance'
        ? rawM.status
        : def.defaultStatus;
    const minPlayers = clampInt(rawM.minPlayers, def.defaultMinPlayers, 2, 20);
    const maxPlayers = clampInt(rawM.maxPlayers, def.defaultMaxPlayers, minPlayers, 20);
    const entry: GameModeOverride = {
      status,
      minPlayers,
      maxPlayers,
    };
    if (typeof rawM.maintenanceMessage === 'string' && rawM.maintenanceMessage.trim()) {
      entry.maintenanceMessage = rawM.maintenanceMessage.trim().slice(0, 200);
    }
    if (typeof rawM.comingSoonMessage === 'string' && rawM.comingSoonMessage.trim()) {
      entry.comingSoonMessage = rawM.comingSoonMessage.trim().slice(0, 200);
    }
    if ((def.kind || 'mode') !== 'module') {
      if (hasExplicitDefault) {
        if (rawM.isDefault === true) entry.isDefault = true;
      } else if (legacyDefaultModeId) {
        if (def.id === legacyDefaultModeId) entry.isDefault = true;
      } else if (def.defaultIsDefault) {
        entry.isDefault = true;
      }
    }
    result[def.id] = entry;
  });

  // Seçilebilir modlarda (kind !== 'module') birden fazla isDefault varsa ilkini tut
  let defaultSeen = false;
  defs.forEach((def) => {
    if ((def.kind || 'mode') === 'module') return;
    if (result[def.id]?.isDefault) {
      if (defaultSeen) {
        delete result[def.id].isDefault;
      } else {
        defaultSeen = true;
      }
    }
  });

  return result;
}

function coerceOptionValue(
  def: SetupOptionSchemaDef,
  raw: unknown
): SetupOptionValue | null {
  if (raw === undefined || raw === null) return null;

  if (def.valueType === 'boolean') {
    if (typeof raw === 'boolean') return raw;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return null;
  }

  if (def.valueType === 'number') {
    const num = Number(raw);
    if (!Number.isFinite(num)) return null;
    const rounded = Math.round(num);
    if (typeof def.min === 'number' && rounded < def.min) return null;
    if (typeof def.max === 'number' && rounded > def.max) return null;
    if (def.catalog && !def.allowCustomNumericChips) {
      const matched = def.catalog.find((c) => Number(c.value) === rounded);
      return matched ? Number(matched.value) : null;
    }
    return rounded;
  }

  // string
  const str = String(raw).trim();
  if (!str) return null;
  if (def.catalog && def.catalog.length > 0) {
    const matched = def.catalog.find((c) => String(c.value) === str);
    return matched ? String(matched.value) : null;
  }
  return str.slice(0, 60);
}

function isSameOptionValue(a: SetupOptionValue, b: SetupOptionValue): boolean {
  return typeof a === typeof b && a === b;
}

export function getDefaultSetupOptionsForGame(
  gameId: string
): Record<string, SetupOptionOverride> {
  const defs = GAME_SETUP_OPTION_SCHEMAS[gameId] || [];
  const result: Record<string, SetupOptionOverride> = {};
  defs.forEach((def) => {
    result[def.key] = {
      options: [...def.defaultOptions],
      defaultValue: def.defaultValue,
      allowHostOverride: def.defaultAllowHostOverride,
    };
  });
  return result;
}

export function sanitizeSetupOptionsForGame(
  gameId: string,
  rawSetupOptions?: Record<string, unknown>,
  legacyRawParams?: Record<string, unknown>
): Record<string, SetupOptionOverride> {
  const defs = GAME_SETUP_OPTION_SCHEMAS[gameId] || [];
  const src = asRecord(rawSetupOptions);
  const result: Record<string, SetupOptionOverride> = {};

  defs.forEach((def) => {
    const rawOpt = asRecord(src[def.key]);
    const hasRawOpt = Object.keys(rawOpt).length > 0;

    let options: SetupOptionValue[] = [];
    if (Array.isArray(rawOpt.options)) {
      const seen = new Set<string>();
      rawOpt.options.forEach((item) => {
        const coerced = coerceOptionValue(def, item);
        if (coerced !== null) {
          const sig = `${typeof coerced}:${String(coerced)}`;
          if (!seen.has(sig)) {
            seen.add(sig);
            options.push(coerced);
          }
        }
      });
    }

    if (options.length === 0) {
      options = [...def.defaultOptions];
    }

    // Sayısal havuzları düzenli gösterim için küçükten büyüğe sırala
    if (def.valueType === 'number') {
      options = [...(options as number[])].sort((a, b) => a - b);
    }

    // Varsayılan değeri oku (yoksa eski v1 params'tan devral)
    let rawDefault: unknown = rawOpt.defaultValue;
    if (!hasRawOpt && rawDefault === undefined && def.legacyParamKey && legacyRawParams) {
      rawDefault = legacyRawParams[def.legacyParamKey];
    }

    let defaultValue = coerceOptionValue(def, rawDefault);

    // Eski v1 paramı geçerli bir sayı ama varsayılan havuzda yoksa havuza ekle
    if (
      !hasRawOpt &&
      defaultValue !== null &&
      def.valueType === 'number' &&
      def.allowCustomNumericChips &&
      !options.some((o) => isSameOptionValue(o, defaultValue!))
    ) {
      options = [...(options as number[]), defaultValue as number].sort((a, b) => a - b);
    }

    // Varsayılan değer mutlaka aktif seçenek havuzu içinde yer almalı
    if (defaultValue === null || !options.some((o) => isSameOptionValue(o, defaultValue!))) {
      const fallbackMatch = options.find((o) => isSameOptionValue(o, def.defaultValue));
      defaultValue = fallbackMatch !== undefined ? fallbackMatch : options[0];
    }

    const allowHostOverride =
      typeof rawOpt.allowHostOverride === 'boolean'
        ? rawOpt.allowHostOverride
        : def.defaultAllowHostOverride;

    result[def.key] = {
      options,
      defaultValue,
      allowHostOverride,
    };
  });

  return result;
}

export const DEFAULT_GAMES_META: Record<
  string,
  Omit<GameConfigOverride, 'params' | 'modes' | 'setupOptions'>
> = {
  'everything-quiz': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🎯 Konu Sende',
    description:
      'Aklındaki konuyu yaz, 4 şıklı bilgi yarışması saniyeler içinde masaya gelsin.',
    icon: '🎯',
    tagLabel: 'Bilgi Yarışması',
    category: 'party',
    sortOrder: 1,
    addedOrder: 1,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Oda kurucusu konuyu ve soru sayısını seçer — isterseniz ortaya karışık da oynayabilirsiniz.',
      'Her soru için 20 saniyen var; süre bitmeden şıkkını değiştirebilirsin.',
      'Doğru cevap +100 puan getirir; zirvede eşitlik olursa uzatma turları açılır.',
    ],
  },
  'closest-guess': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '📏 Tam İsabet',
    description:
      'Cevabı sayı olan sorularda en yakın tahmini yapan puanı kapar; eşitlikte hızlı olan kazanır.',
    icon: '📏',
    tagLabel: 'Sayısal Tahmin',
    category: 'party',
    sortOrder: 2,
    addedOrder: 2,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Her turda cevabı net bir sayı olan şaşırtıcı bir soru ekrana gelir.',
      'Doğru cevaba en yakın tahmini yapan puanı kapar; aynı farkta daha hızlı gönderen öne geçer.',
      'Sayıyı birebir tutturan oyuncu ekstra tam isabet bonusu alır.',
    ],
  },
  'true-or-bluff': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🎭 Gerçek mi, Blöf mü?',
    description:
      'Kulağa tuhaf gelen bilgilerin hangisi gerçekten yaşanmış, hangisi ustaca bir blöf? Sezgine güven!',
    icon: '🎭',
    tagLabel: 'Sezgi & Blöf',
    category: 'party',
    sortOrder: 3,
    addedOrder: 3,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Her turda masaya kulağa şaşırtıcı gelen bir iddia bırakılır.',
      '15 saniye içinde bunun gerçek bir bilgi mi yoksa inandırıcı bir blöf mü olduğuna karar ver.',
      'Doğru sezgi +100 puan kazandırır.',
    ],
  },
  'hot-cold': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '💣 Mayına Bastın!',
    description:
      'Mayın Tarlası ızgarasında veya daralan sayı aralığında mayına basmadan sıranı sav; Yön Değiştir ve Pas Geç kartlarını akıllıca kullan!',
    icon: '💣',
    tagLabel: 'Sabotaj',
    category: 'duel',
    sortOrder: 4,
    addedOrder: 4,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: false,
    howToPlay: [
      'Mayın Tarlası modunda kapalı kutuları açıp komşu mayın ipuçlarını oku; Aralık modunda gizli mayın sayısına basmadan tahmin yap.',
      'Her hamle için 12 saniyen var; mayına basan veya süresi dolan patlar, hayatta kalan diğer herkes +100 puan alır.',
      'Oyun boyu 1 kez 🔄 Yön Değiştir ve 1 kez ⏭️ Pas Geç kartıyla sırayı rakiplerine itebilirsin.',
    ],
  },
  'box-duel': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '👀 Kutuna Bak & Kitle',
    description:
      'Kutunu gizlice gör, elinde bomba varsa rakibine kitle, elmas varsa kalkanını koru!',
    icon: '👀',
    tagLabel: 'Blöf & Strateji',
    category: 'deduction',
    sortOrder: 5,
    addedOrder: 5,
    minPlayers: 3,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: false,
    howToPlay: [
      'Her turda herkes kendi kutusunun içini (Elmas +200, Altın +100, Gümüş +50, Boş 0 veya Bomba -100) gizlice görür.',
      'Aynı anda 3 hamleden birini seçersin: 🛡️ Kalkan, 🥷 Zorla Takas veya 🤝 Barışçıl Kal (+50 bonus).',
      'Oyun boyu sadece 2 Kalkan hakkın var; kalkanı bitmiş rakipleri takip et!',
    ],
  },
  'memory-match': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🃏 Eşini Bul!',
    description:
      'Kapalı kartların yerini aklında tut, çiftleri yakala ve seri bonusuyla farkı aç!',
    icon: '🃏',
    tagLabel: 'Hafıza',
    category: 'duel',
    sortOrder: 6,
    addedOrder: 6,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: false,
    howToPlay: [
      'Sırası gelen oyuncu 15 saniye içinde iki kapalı kart açar; eşleşmezse kartlar kapanır ve sıra geçer.',
      'Eşleşen çifti bulursan puanı kapar ve bir hamle hakkı daha kazanırsın; üst üste bulmak 🔥 seri bonusu verir.',
      'Masa bittiğinde 1. sırada eşitlik varsa liderler arasında 3×4 uzatma masası açılır.',
    ],
  },
  'isim-sehir': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '📝 İsim Şehir',
    description:
      'Çarktan çıkan harfle 6 kategoriyi en hızlı sen doldur; hakem kontrol etsin, itirazda masa karar versin!',
    icon: '📝',
    tagLabel: 'Kelime Yarışı',
    category: 'party',
    sortOrder: 7,
    addedOrder: 7,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Her turda çarktan Ğ hariç bir Türkçe harf gelir ve herkes aynı anda 6 alanı doldurur.',
      '6 alanı doğru harfle ilk bitiren kalan süreyi 10 saniyeye çeker; süre dolunca hakem cevapları kontrol eder.',
      'Benzersiz doğru cevap +10, başka biriyle aynı cevap +5 puan kazandırır; karara katılmazsan oylama açabilirsin.',
    ],
  },
  'flag-quiz': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🏁 Bayrak Bilmece',
    description:
      '190+ ülke bayrağı arasından doğru ülkeyi en hızlı sen bil; hız bonusunu kap, ikiz bayrak tuzaklarına düşme!',
    icon: '🏁',
    tagLabel: 'Bayrak Yarışı',
    category: 'party',
    sortOrder: 8,
    addedOrder: 8,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Oda kurucusu bayrak sayısını (10, 15 veya 20) ve zorluğu (Kolay, Orta, Zor) seçer.',
      'Her bayrak için 20 saniyen var; doğru cevap +10 puan, hızlı bilmek +1 ile +3 arası hız bonusu getirir.',
      'Zor modda birbirine çok benzeyen ikiz bayraklar çeldirici olur; zirvede eşitlik çıkarsa uzatma bayrağı açılır.',
    ],
  },
  'code-breaker': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🔐 Şifre Avcısı',
    description:
      'Gizli renk ve şekil şifresini ipuçlarından en az hamlede çöz — ister ortak kasada yarış, ister 2 kişilik şifre düellosuna çık!',
    icon: '🔐',
    tagLabel: 'Mantık & Şifre',
    category: 'duel',
    sortOrder: 9,
    addedOrder: 9,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: false,
    howToPlay: [
      'Ortak Kasa Yarışı modunda herkes aynı gizli şifreyi ortak süre boyunca çözmeye çalışır — biri kırsa bile diğerleri süre bitene dek devam eder!',
      'Her tahmin sonrası 🎯 Tam İsabet (doğru sembol + doğru yer) ve 🔄 Yeri Farklı (doğru sembol + yanlış yer) ipucu verilir.',
      'Şifreyi kıranlar taban puan + kalan tahmin hakkı + hız bonusu (ilk kırana ekstra liderlik bonusu) kapar; kıramayanlar en yakın tahminleriyle kısmi puan alır.',
    ],
  },
  'operation-zero': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '💣 Operasyon: Sıfır',
    description:
      'Biri cihazın başında, diğerleri teknik kılavuzda! Süre dolmadan konuşarak tüm kilit modüllerini ekipçe etkisiz hale getirin.',
    icon: '💣',
    tagLabel: 'Asimetrik Co-op',
    category: 'coop',
    sortOrder: 10,
    addedOrder: 10,
    minPlayers: 2,
    maxPlayers: 6,
    pace: 'scenario',
    marathonEligible: false,
    supportsDropIn: false,
    howToPlay: [
      'Odadan 1 kişi Teknisyen olur ve cihazın ekranını (kablolar, semboller, seri no, piller) görür; kılavuzu göremez.',
      'Diğer oyuncular Uzman olur ve Teknik Çözüm Kılavuzu ile Teknisyene adım adım yol gösterir; cihazı göremezler.',
      'Süre dolmadan ve hata hakkı bitmeden tüm modülleri yeşil kilide çevirirseniz tüm ekip birlikte kazanır!',
    ],
  },
  'football-pair': {
    status: 'active',
    maintenanceMessage:
      '⚽ Futbolcu Çifti şu an bakım ve test aşamasında, çok yakında açılıyor!',
    name: '⚽ Futbolcu Çifti',
    description:
      'İki kulübü veya kulüp + ülkeyi birleştiren gerçek futbolcuyu bul; ister Kriter Çifti ile yarış, ister 3×3 Futbol Izgarası’nda taktik düelloya çık!',
    icon: '⚽',
    tagLabel: 'Futbol Düellosu',
    category: 'duel',
    sortOrder: 11,
    addedOrder: 11,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Kriter Çifti modunda ekrandaki iki kulüp, kulüp+ülke veya 2 futbolcunun ortak kulübü için gizlice seçim yap; kimsenin seçmediği doğru cevap ekstra benzersizlik bonusu verir.',
      '3×3 Futbol Izgarası modunda 1v1 veya 2 takım halinde 9 hücreden yatay, dikey ya da çapraz 3’lü yapmaya çalış; her futbolcu maçta sadece 1 kez kullanılabilir.',
      'Tüm cevaplar resmi A Takım maç kayıtlarıyla anında doğrulanır; 3×3’te eşitlik olursa Ani Ölüm Uzatması kazananı belirler.',
    ],
  },
  'vaka-404': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🔎 Vaka 404',
    description:
      'Delil klasörleri ekibe gizlice bölünür! Konuşarak çelişkileri yakalayın, ortak panoya sabitleyin ve final raporunda %100 uzlaşma sağlayın.',
    icon: '🔎',
    tagLabel: 'Dedektiflik Co-op',
    category: 'coop',
    sortOrder: 12,
    addedOrder: 12,
    minPlayers: 2,
    maxPlayers: 6,
    pace: 'scenario',
    marathonEligible: false,
    supportsDropIn: false,
    howToPlay: [
      '4 delil klasörü ekipteki oyunculara gizlice paylaştırılır — her oyuncu yalnızca kendi dosyalarını okuyabilir.',
      'Önemli bulduğun delilleri 📌 Ortak Pano’ya sabitle, çelişen kayıtları işaretle ve sesli konuşarak faili daralt.',
      'Final raporunda Fail, Kesin Delil ve Motivasyon sorularında tüm aktif oyuncular %100 aynı şıkta uzlaşmadan rapor teslim edilemez!',
    ],
  },
};

export function buildDefaultGameConfig(gameId: string): GameConfigOverride {
  const base = DEFAULT_GAMES_META[gameId];
  if (!base) {
    return {
      status: 'active',
      maintenanceMessage: 'Bu oyun kısa süreli bakımda.',
      name: gameId,
      description: '',
      icon: '🎮',
      tagLabel: 'Parti Oyunu',
      category: 'party',
      sortOrder: 99,
      addedOrder: 1,
      minPlayers: 2,
      maxPlayers: 12,
      pace: 'quick',
      marathonEligible: true,
      supportsDropIn: false,
      howToPlay: [],
      modes: getDefaultModesForGame(gameId),
      setupOptions: getDefaultSetupOptionsForGame(gameId),
      params: getDefaultParamsForGame(gameId),
    };
  }
  return {
    ...base,
    howToPlay: [...base.howToPlay],
    modes: getDefaultModesForGame(gameId),
    setupOptions: getDefaultSetupOptionsForGame(gameId),
    params: getDefaultParamsForGame(gameId),
  };
}

export function buildDefaultGlobalConfig(): GlobalAppConfig {
  const games: Record<string, GameConfigOverride> = {};
  Object.keys(DEFAULT_GAMES_META).forEach((id) => {
    games[id] = buildDefaultGameConfig(id);
  });

  const categories: Record<GameCategory, CategoryConfig> = {
    party: { ...DEFAULT_CATEGORIES.party },
    deduction: { ...DEFAULT_CATEGORIES.deduction },
    duel: { ...DEFAULT_CATEGORIES.duel },
    coop: { ...DEFAULT_CATEGORIES.coop },
  };

  return {
    schemaVersion: CONFIG_SCHEMA_VERSION,
    announcement: { ...DEFAULT_ANNOUNCEMENT },
    features: { ...DEFAULT_FEATURES },
    room: {
      ...DEFAULT_ROOM_CONFIG,
      marathonPresets: [...DEFAULT_ROOM_CONFIG.marathonPresets],
    },
    categories,
    avatars: getDefaultAvatars(),
    reactions: getDefaultReactions(),
    games,
  };
}

export function mergeGlobalConfig(raw: unknown): GlobalAppConfig {
  const defaults = buildDefaultGlobalConfig();
  const src = asRecord(raw);

  // Announcement
  const rawAnn = asRecord(src.announcement);
  const annType =
    rawAnn.type === 'info' || rawAnn.type === 'warning' || rawAnn.type === 'event'
      ? rawAnn.type
      : defaults.announcement.type;
  const resolvedHeading =
    'musicHeading' in rawAnn && typeof rawAnn.musicHeading === 'string'
      ? rawAnn.musicHeading.trim().slice(0, 80)
      : typeof rawAnn.musicTitle === 'string'
      ? rawAnn.musicTitle.trim().slice(0, 80)
      : defaults.announcement.musicHeading;

  const announcement: AnnouncementConfig = {
    enabled:
      typeof rawAnn.enabled === 'boolean' ? rawAnn.enabled : defaults.announcement.enabled,
    text: typeof rawAnn.text === 'string' ? rawAnn.text.slice(0, 280) : defaults.announcement.text,
    type: annType,
    dismissible:
      typeof rawAnn.dismissible === 'boolean'
        ? rawAnn.dismissible
        : defaults.announcement.dismissible,
    musicEnabled:
      typeof rawAnn.musicEnabled === 'boolean'
        ? rawAnn.musicEnabled
        : defaults.announcement.musicEnabled,
    musicYoutubeUrl:
      typeof rawAnn.musicYoutubeUrl === 'string'
        ? rawAnn.musicYoutubeUrl.trim().slice(0, 300)
        : defaults.announcement.musicYoutubeUrl,
    musicHeading: resolvedHeading,
    musicTitle: resolvedHeading,
    musicTrackTitle:
      typeof rawAnn.musicTrackTitle === 'string'
        ? rawAnn.musicTrackTitle.trim().slice(0, 120)
        : defaults.announcement.musicTrackTitle,
    musicAutoTitle:
      typeof rawAnn.musicAutoTitle === 'string'
        ? rawAnn.musicAutoTitle.trim().slice(0, 120)
        : defaults.announcement.musicAutoTitle || '',
  };

  // Features
  const rawFeat = asRecord(src.features);
  const features: FeatureFlagsConfig = {
    voiceChatEnabled:
      typeof rawFeat.voiceChatEnabled === 'boolean'
        ? rawFeat.voiceChatEnabled
        : defaults.features.voiceChatEnabled,
    gameIdeasEnabled:
      typeof rawFeat.gameIdeasEnabled === 'boolean'
        ? rawFeat.gameIdeasEnabled
        : defaults.features.gameIdeasEnabled,
    marathonEnabled:
      typeof rawFeat.marathonEnabled === 'boolean'
        ? rawFeat.marathonEnabled
        : defaults.features.marathonEnabled,
    matchSummaryEnabled:
      typeof rawFeat.matchSummaryEnabled === 'boolean'
        ? rawFeat.matchSummaryEnabled
        : defaults.features.matchSummaryEnabled,
    shareCardEnabled:
      typeof rawFeat.shareCardEnabled === 'boolean'
        ? rawFeat.shareCardEnabled
        : defaults.features.shareCardEnabled,
    reactionsEnabled:
      typeof rawFeat.reactionsEnabled === 'boolean'
        ? rawFeat.reactionsEnabled
        : defaults.features.reactionsEnabled,
    lobbyPresenceEnabled:
      typeof rawFeat.lobbyPresenceEnabled === 'boolean'
        ? rawFeat.lobbyPresenceEnabled
        : defaults.features.lobbyPresenceEnabled,
  };

  // Room settings
  const rawRoom = asRecord(src.room);
  const rawPresets = Array.isArray(rawRoom.marathonPresets)
    ? Array.from(
        new Set(
          rawRoom.marathonPresets
            .map((v) => Math.round(Number(v)))
            .filter((n) => n === 3 || n === 5)
        )
      ).sort((a, b) => a - b)
    : [];
  const rawTone = rawRoom.matchSummaryTone ?? src.matchSummaryTone;
  const matchSummaryTone: MatchSummaryTone =
    rawTone === 'standard' ||
    rawTone === 'savage' ||
    rawTone === 'absurd' ||
    rawTone === 'mixed'
      ? rawTone
      : defaults.room.matchSummaryTone;

  const room: RoomSettingsConfig = {
    maxPlayersPerRoom: clampInt(
      rawRoom.maxPlayersPerRoom,
      defaults.room.maxPlayersPerRoom,
      4,
      20
    ),
    hostTimeoutSec: clampInt(rawRoom.hostTimeoutSec, defaults.room.hostTimeoutSec, 8, 60),
    newBadgeCount: clampInt(rawRoom.newBadgeCount, defaults.room.newBadgeCount, 0, 6),
    marathonPresets: rawPresets.length > 0 ? rawPresets : [...defaults.room.marathonPresets],
    matchSummaryTone,
  };

  // Categories
  const rawCats = asRecord(src.categories);
  const categories = { ...defaults.categories };
  (['party', 'deduction', 'duel', 'coop'] as GameCategory[]).forEach((catId) => {
    const rawCat = asRecord(rawCats[catId]);
    const defCat = defaults.categories[catId];
    categories[catId] = {
      id: catId,
      label:
        typeof rawCat.label === 'string' && rawCat.label.trim()
          ? rawCat.label.trim().slice(0, 40)
          : defCat.label,
      icon:
        typeof rawCat.icon === 'string' && rawCat.icon.trim()
          ? rawCat.icon.trim().slice(0, 8)
          : defCat.icon,
      sortOrder: clampInt(rawCat.sortOrder, defCat.sortOrder, 1, 20),
      visible: typeof rawCat.visible === 'boolean' ? rawCat.visible : defCat.visible,
    };
  });

  // Games (100% v1 -> v2 geriye uyumlu)
  const rawGames = asRecord(src.games);
  const games: Record<string, GameConfigOverride> = {};
  Object.keys(defaults.games).forEach((gameId) => {
    const defGame = defaults.games[gameId];
    const rawGame = asRecord(rawGames[gameId]);
    const rawParams = asRecord(rawGame.params);
    const status: GameStatus =
      rawGame.status === 'active' ||
      rawGame.status === 'coming_soon' ||
      rawGame.status === 'hidden' ||
      rawGame.status === 'maintenance'
        ? rawGame.status
        : defGame.status;
    const category: GameCategory =
      rawGame.category === 'party' ||
      rawGame.category === 'deduction' ||
      rawGame.category === 'duel' ||
      rawGame.category === 'coop'
        ? rawGame.category
        : defGame.category;
    const pace: GamePace =
      rawGame.pace === 'quick' || rawGame.pace === 'scenario' ? rawGame.pace : defGame.pace;
    const minPlayers = clampInt(rawGame.minPlayers, defGame.minPlayers, 2, 20);
    const maxPlayers = clampInt(rawGame.maxPlayers, defGame.maxPlayers, minPlayers, 20);
    const howToPlay = Array.isArray(rawGame.howToPlay)
      ? rawGame.howToPlay
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim().slice(0, 260))
      : [...defGame.howToPlay];

    const rawComingSoonMsg =
      typeof rawGame.comingSoonMessage === 'string' && rawGame.comingSoonMessage.trim()
        ? rawGame.comingSoonMessage.trim().slice(0, 200)
        : defGame.comingSoonMessage;

    games[gameId] = {
      status,
      maintenanceMessage:
        typeof rawGame.maintenanceMessage === 'string' && rawGame.maintenanceMessage.trim()
          ? rawGame.maintenanceMessage.trim().slice(0, 200)
          : defGame.maintenanceMessage,
      ...(rawComingSoonMsg ? { comingSoonMessage: rawComingSoonMsg } : {}),
      name:
        typeof rawGame.name === 'string' && rawGame.name.trim()
          ? rawGame.name.trim().slice(0, 60)
          : defGame.name,
      description:
        typeof rawGame.description === 'string' && rawGame.description.trim()
          ? rawGame.description.trim().slice(0, 240)
          : defGame.description,
      icon:
        typeof rawGame.icon === 'string' && rawGame.icon.trim()
          ? rawGame.icon.trim().slice(0, 8)
          : defGame.icon,
      tagLabel:
        typeof rawGame.tagLabel === 'string' && rawGame.tagLabel.trim()
          ? rawGame.tagLabel.trim().slice(0, 40)
          : defGame.tagLabel,
      category,
      sortOrder: clampInt(rawGame.sortOrder, defGame.sortOrder, 1, 99),
      addedOrder: clampInt(rawGame.addedOrder, defGame.addedOrder, 1, 999),
      minPlayers,
      maxPlayers,
      pace,
      marathonEligible:
        typeof rawGame.marathonEligible === 'boolean'
          ? rawGame.marathonEligible
          : defGame.marathonEligible,
      supportsDropIn:
        typeof rawGame.supportsDropIn === 'boolean'
          ? rawGame.supportsDropIn
          : defGame.supportsDropIn,
      howToPlay,
      modes: sanitizeModesForGame(gameId, asRecord(rawGame.modes), rawParams),
      setupOptions: sanitizeSetupOptionsForGame(gameId, asRecord(rawGame.setupOptions), rawParams),
      params: sanitizeParamsForGame(gameId, rawParams),
    };
  });

  const avatars = sanitizeAvatars(src.avatars);
  const reactions = sanitizeReactions(src.reactions);

  const merged: GlobalAppConfig = {
    schemaVersion: CONFIG_SCHEMA_VERSION,
    announcement,
    features,
    room,
    categories,
    avatars,
    reactions,
    games,
  };

  if (typeof src.updatedAt === 'number' && src.updatedAt > 0) {
    merged.updatedAt = src.updatedAt;
  }
  if (typeof src.updatedBy === 'string' && src.updatedBy.trim()) {
    merged.updatedBy = src.updatedBy.trim();
  }

  return merged;
}

// =========================================================================
// SNAPSHOT & CANLI ÇALIŞMA ZAMANI ÇÖZÜMLEYİCİSİ (Config Engine v2)
// =========================================================================

function cloneModesMap(
  modes: Record<string, GameModeOverride>
): Record<string, GameModeOverride> {
  const out: Record<string, GameModeOverride> = {};
  Object.entries(modes).forEach(([k, v]) => {
    const clean: GameModeOverride = {
      status: v.status,
      ...(typeof v.minPlayers === 'number' ? { minPlayers: v.minPlayers } : {}),
      ...(typeof v.maxPlayers === 'number' ? { maxPlayers: v.maxPlayers } : {}),
      ...(v.isDefault ? { isDefault: true } : {}),
      ...(v.maintenanceMessage ? { maintenanceMessage: v.maintenanceMessage } : {}),
    };
    out[k] = clean;
  });
  return out;
}

function cloneSetupOptionsMap(
  setupOptions: Record<string, SetupOptionOverride>
): Record<string, SetupOptionOverride> {
  const out: Record<string, SetupOptionOverride> = {};
  Object.entries(setupOptions).forEach(([k, v]) => {
    out[k] = {
      options: [...v.options],
      defaultValue: v.defaultValue,
      allowHostOverride: v.allowHostOverride,
    };
  });
  return out;
}

export function buildGameConfigSnapshot(
  gameId: string,
  gameConfig: GameConfigOverride,
  selectedModeId?: string
): GameConfigSnapshot {
  const safeParams = sanitizeParamsForGame(gameId, gameConfig.params);
  const safeModes = sanitizeModesForGame(gameId, gameConfig.modes);
  const safeSetup = sanitizeSetupOptionsForGame(gameId, gameConfig.setupOptions);
  const snapshot: GameConfigSnapshot = {
    gameId,
    capturedAt: Date.now(),
    schemaVersion: CONFIG_SCHEMA_VERSION,
    params: { ...safeParams },
    modes: cloneModesMap(safeModes),
    setupOptions: cloneSetupOptionsMap(safeSetup),
  };
  if (selectedModeId) {
    snapshot.selectedModeId = selectedModeId;
  }
  return snapshot;
}

/**
 * Aktif maç koruması: Önce gameState.configSnapshot?.params okunur (maç başlamışsa),
 * yoksa canlı global ayar (liveParams), o da yoksa şema varsayılanı döner.
 */
export function resolveGameParams(
  gameId: string,
  gameState?: Record<string, unknown> | null,
  liveParams?: GameParamValues | null
): GameParamValues {
  const gs = asRecord(gameState);
  const phase = typeof gs.phase === 'string' ? gs.phase : '';
  const isStartedMatch = Boolean(phase && phase !== 'setup');
  const snapshot = asRecord(gs.configSnapshot);
  const snapshotParams = asRecord(snapshot.params);
  const hasSnapshot = Object.keys(snapshotParams).length > 0;
  const source = isStartedMatch && hasSnapshot ? snapshotParams : liveParams || snapshotParams;
  return sanitizeParamsForGame(gameId, source);
}

export function resolveSetupOptionValue<T extends SetupOptionValue>(
  option: Pick<ResolvedSetupOption<T>, 'options' | 'defaultValue' | 'allowHostOverride'>,
  candidate: unknown
): T {
  if (!option.allowHostOverride) {
    return option.defaultValue;
  }
  if (candidate === undefined || candidate === null || candidate === '') {
    return option.defaultValue;
  }
  const matched = option.options.find((opt) => {
    if (typeof opt === 'number') {
      const n = Number(candidate);
      return Number.isFinite(n) && Math.round(n) === opt;
    }
    if (typeof opt === 'boolean') {
      if (typeof candidate === 'boolean') return candidate === opt;
      if (candidate === 'true') return opt === true;
      if (candidate === 'false') return opt === false;
      return false;
    }
    return String(candidate) === String(opt);
  });
  return matched !== undefined ? matched : option.defaultValue;
}

export function resolveGameRuntimeConfig(
  gameId: string,
  gameState?: Record<string, unknown> | null,
  liveGameConfig?: GameConfigOverride | null,
  options?: { showDraftModes?: boolean }
): GameRuntimeConfig {
  const showDraftModes = Boolean(options?.showDraftModes);
  const fallbackConfig = buildDefaultGameConfig(gameId);
  const live = liveGameConfig || fallbackConfig;
  const gs = asRecord(gameState);
  const phase = typeof gs.phase === 'string' ? gs.phase : '';
  const isStartedMatch = Boolean(phase && phase !== 'setup');
  const snapshot = asRecord(gs.configSnapshot);

  const snapshotParams = asRecord(snapshot.params);
  const snapshotModes = asRecord(snapshot.modes);
  const snapshotSetup = asRecord(snapshot.setupOptions);

  const useSnapshot =
    isStartedMatch &&
    (Object.keys(snapshotParams).length > 0 ||
      Object.keys(snapshotModes).length > 0 ||
      Object.keys(snapshotSetup).length > 0);

  const effectiveParams = sanitizeParamsForGame(
    gameId,
    useSnapshot && Object.keys(snapshotParams).length > 0 ? snapshotParams : live.params
  );

  const effectiveModesRaw =
    useSnapshot && Object.keys(snapshotModes).length > 0
      ? sanitizeModesForGame(gameId, snapshotModes, snapshotParams)
      : sanitizeModesForGame(gameId, live.modes, live.params);

  const effectiveSetupRaw =
    useSnapshot && Object.keys(snapshotSetup).length > 0
      ? sanitizeSetupOptionsForGame(gameId, snapshotSetup, snapshotParams)
      : sanitizeSetupOptionsForGame(gameId, live.setupOptions, live.params);

  // Alt modları ve modülleri çözümle
  const modeDefs = GAME_MODE_SCHEMAS[gameId] || [];
  const resolvedEntries: ResolvedGameMode[] = modeDefs.map((def) => {
    const ov = effectiveModesRaw[def.id] || {
      status: def.defaultStatus,
      minPlayers: def.defaultMinPlayers,
      maxPlayers: def.defaultMaxPlayers,
    };
    return {
      id: def.id,
      label: def.label,
      description: def.description,
      icon: def.icon,
      badge: def.badge,
      kind: def.kind || 'mode',
      status: ov.status,
      maintenanceMessage: ov.maintenanceMessage || DEFAULT_MODE_MAINTENANCE_MSG,
      comingSoonMessage: ov.comingSoonMessage || DEFAULT_MODE_COMING_SOON_MSG,
      isDefault: Boolean(ov.isDefault),
      minPlayers: ov.minPlayers ?? def.defaultMinPlayers,
      maxPlayers: ov.maxPlayers ?? def.defaultMaxPlayers,
      isPlayable:
        ov.status === 'active' ||
        (showDraftModes && (ov.status === 'hidden' || ov.status === 'coming_soon')),
      isDraftPreview: (ov.status === 'hidden' || ov.status === 'coming_soon') && showDraftModes,
    };
  });

  const allModes = resolvedEntries.filter((m) => m.kind !== 'module');
  const allModules = resolvedEntries.filter((m) => m.kind === 'module');

  const filterVisible = (list: ResolvedGameMode[]) =>
    list.filter((m) => m.status !== 'hidden' || showDraftModes);
  const filterPlayable = (list: ResolvedGameMode[]) =>
    list.filter((m) => m.isPlayable);

  const visibleModes = filterVisible(allModes);
  const activeModes = allModes.filter((m) => m.status === 'active');
  const playableModes = filterPlayable(allModes);

  const visibleModules = filterVisible(allModules);
  const activeModules = allModules.filter((m) => m.status === 'active');

  const explicitDefault = playableModes.find((m) => m.isDefault);
  const defaultModeId = explicitDefault
    ? explicitDefault.id
    : playableModes[0]?.id ?? null;

  const hasPlayableMode =
    playableModes.length > 0 && (allModules.length === 0 || activeModules.length > 0);

  let maintenanceBannerMessage = '';
  if (playableModes.length === 0) {
    const comingSoon = allModes.find((m) => m.status === 'coming_soon');
    const maint = allModes.find((m) => m.status === 'maintenance');
    maintenanceBannerMessage =
      maint?.maintenanceMessage ||
      comingSoon?.comingSoonMessage ||
      'Bu oyunun tüm modları şu an bakımda veya kapalı. Kısa süre sonra tekrar dene.';
  } else if (allModules.length > 0 && activeModules.length === 0) {
    const comingSoonMod = allModules.find((m) => m.status === 'coming_soon');
    const maintMod = allModules.find((m) => m.status === 'maintenance');
    maintenanceBannerMessage =
      maintMod?.maintenanceMessage ||
      comingSoonMod?.comingSoonMessage ||
      'Cihaz modüllerinin tamamı şu an bakımda. En az 1 modül aktif olduğunda görev başlatılabilir.';
  }

  // Kurulum seçenek havuzlarını çözümle
  const setupDefs = GAME_SETUP_OPTION_SCHEMAS[gameId] || [];
  const setupOptions: Record<string, ResolvedSetupOption> = {};
  setupDefs.forEach((def) => {
    const ov = effectiveSetupRaw[def.key] || {
      options: [...def.defaultOptions],
      defaultValue: def.defaultValue,
      allowHostOverride: def.defaultAllowHostOverride,
    };
    const resolvedOpt: ResolvedSetupOption = {
      key: def.key,
      label: def.label,
      description: def.description,
      valueType: def.valueType,
      unit: def.unit,
      min: def.min,
      max: def.max,
      options: [...ov.options],
      defaultValue: ov.defaultValue,
      allowHostOverride: ov.allowHostOverride,
      resolve: (candidate: unknown) => resolveSetupOptionValue(ov, candidate),
      getLabel: (val: SetupOptionValue) => {
        const catMatch = def.catalog?.find((c) => isSameOptionValue(c.value, val));
        if (catMatch) return catMatch.label;
        if (typeof val === 'boolean') return val ? 'Açık' : 'Kapalı';
        return def.unit ? `${val} ${def.unit}` : String(val);
      },
    };
    setupOptions[def.key] = resolvedOpt;
  });

  const playableModeIds = new Set(playableModes.map((m) => m.id));

  return {
    gameId,
    isFromSnapshot: useSnapshot,
    params: effectiveParams,
    allModes,
    visibleModes,
    activeModes,
    defaultModeId,
    hasPlayableMode,
    maintenanceBannerMessage,
    allModules,
    visibleModules,
    activeModules,
    setupOptions,
    getOption: <T extends SetupOptionValue = SetupOptionValue>(key: string) =>
      setupOptions[key] as unknown as ResolvedSetupOption<T> | undefined,
    resolveMode: (candidate: unknown) => {
      if (typeof candidate === 'string' && playableModeIds.has(candidate)) {
        return candidate;
      }
      return defaultModeId;
    },
    isModeSelectable: (modeId: string) => playableModeIds.has(modeId),
  };
}

export function getNumParam(
  params: GameParamValues,
  key: string,
  fallback: number
): number {
  const v = Number(params[key]);
  return Number.isFinite(v) ? v : fallback;
}

export function getBoolParam(
  params: GameParamValues,
  key: string,
  fallback: boolean
): boolean {
  return typeof params[key] === 'boolean' ? params[key] : fallback;
}

export function getStrParam(
  params: GameParamValues,
  key: string,
  fallback: string
): string {
  return typeof params[key] === 'string' && params[key] ? params[key] : fallback;
}
