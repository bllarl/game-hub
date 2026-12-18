import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';
import {
  buildDefaultGameConfig,
  buildDefaultGlobalConfig,
  buildGameConfigSnapshot,
  DEFAULT_COMING_SOON_MSG,
  mergeGlobalConfig,
  resolveGameParams,
  resolveGameRuntimeConfig,
  type AvatarConfig,
  type CategoryConfig,
  type GameConfigOverride,
  type GameConfigSnapshot,
  type GameModeOverride,
  type GameParamValues,
  type GameRuntimeConfig,
  type GameStatus,
  type GlobalAppConfig,
  type ReactionConfig,
  type SetupOptionOverride,
} from './configSchema';
import type { GamePlugin } from './types';
import { GAME_REGISTRY } from '../games/registry';

export interface ResolvedGamePlugin extends GamePlugin {
  status: GameStatus;
  maintenanceMessage: string;
  comingSoonMessage: string;
  icon: string;
  tagLabel: string;
  sortOrder: number;
  modes: Record<string, GameModeOverride>;
  setupOptions: Record<string, SetupOptionOverride>;
  params: GameParamValues;
}

export interface AppConfigContextValue {
  config: GlobalAppConfig;
  loaded: boolean;
  hasRemoteDoc: boolean;
  resolvedGames: ResolvedGamePlugin[];
  allCategories: CategoryConfig[];
  visibleCategories: CategoryConfig[];
  activeAvatars: AvatarConfig[];
  defaultAvatarEmoji: string;
  activeReactions: ReactionConfig[];
  allReactionsByCode: Map<string, ReactionConfig>;
  getGameConfig: (gameId: string) => GameConfigOverride;
  getGameParams: (gameId: string) => GameParamValues;
  getResolvedGame: (gameId: string) => ResolvedGamePlugin | undefined;
  buildGameSnapshot: (gameId: string, selectedModeId?: string) => GameConfigSnapshot;
  getNewestGameIds: (gamesList?: ResolvedGamePlugin[]) => Set<string>;
  getMarathonGames: () => ResolvedGamePlugin[];
}

const DEFAULT_CONFIG = buildDefaultGlobalConfig();

function buildResolvedGames(config: GlobalAppConfig): ResolvedGamePlugin[] {
  return GAME_REGISTRY.map((plugin) => {
    const override = config.games[plugin.id] || buildDefaultGameConfig(plugin.id);
    return {
      ...plugin,
      name: override.name,
      description: override.description,
      howToPlay: override.howToPlay,
      category: override.category,
      pace: override.pace,
      marathonEligible: override.marathonEligible,
      supportsDropIn: override.supportsDropIn,
      addedOrder: override.addedOrder,
      minPlayers: override.minPlayers,
      maxPlayers: override.maxPlayers,
      status: override.status,
      maintenanceMessage: override.maintenanceMessage,
      comingSoonMessage: override.comingSoonMessage?.trim() || DEFAULT_COMING_SOON_MSG,
      icon: override.icon,
      tagLabel: override.tagLabel,
      sortOrder: override.sortOrder,
      modes: override.modes,
      setupOptions: override.setupOptions,
      params: override.params,
    };
  }).sort((a, b) => a.sortOrder - b.sortOrder || a.addedOrder - b.addedOrder);
}

function buildContextValue(
  config: GlobalAppConfig,
  loaded: boolean,
  hasRemoteDoc: boolean
): AppConfigContextValue {
  const resolvedGames = buildResolvedGames(config);
  const allCategories = Object.values(config.categories).sort(
    (a, b) => a.sortOrder - b.sortOrder
  );
  const visibleCategories = allCategories.filter((c) => c.visible);
  const activeAvatars = [...config.avatars]
    .filter((a) => a.status === 'active')
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const defaultAvatarEmoji =
    activeAvatars.find((a) => a.isDefault)?.emoji || activeAvatars[0]?.emoji || '🦊';
  const activeReactions = [...config.reactions]
    .filter((r) => r.status === 'active')
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const allReactionsByCode = new Map<string, ReactionConfig>();
  config.reactions.forEach((r) => {
    allReactionsByCode.set(r.code, r);
    allReactionsByCode.set(r.id, r);
  });

  return {
    config,
    loaded,
    hasRemoteDoc,
    resolvedGames,
    allCategories,
    visibleCategories,
    activeAvatars,
    defaultAvatarEmoji,
    activeReactions,
    allReactionsByCode,
    getGameConfig: (gameId: string) =>
      config.games[gameId] || buildDefaultGameConfig(gameId),
    getGameParams: (gameId: string) =>
      (config.games[gameId] || buildDefaultGameConfig(gameId)).params,
    getResolvedGame: (gameId: string) =>
      resolvedGames.find((g) => g.id === gameId),
    buildGameSnapshot: (gameId: string, selectedModeId?: string) => {
      const gameCfg = config.games[gameId] || buildDefaultGameConfig(gameId);
      return buildGameConfigSnapshot(gameId, gameCfg, selectedModeId);
    },
    getNewestGameIds: (gamesList?: ResolvedGamePlugin[]) => {
      const count = Math.max(0, config.room.newBadgeCount);
      if (count === 0) return new Set<string>();
      const source = (gamesList || resolvedGames).filter((g) => g.status === 'active');
      return new Set(
        [...source]
          .sort((a, b) => b.addedOrder - a.addedOrder)
          .slice(0, count)
          .map((g) => g.id)
      );
    },
    getMarathonGames: () =>
      resolvedGames.filter((g) => g.status === 'active' && g.marathonEligible !== false),
  };
}

const AppConfigContext = createContext<AppConfigContextValue>(
  buildContextValue(DEFAULT_CONFIG, false, false)
);

export function AppConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<GlobalAppConfig>(() => buildDefaultGlobalConfig());
  const [loaded, setLoaded] = useState(false);
  const [hasRemoteDoc, setHasRemoteDoc] = useState(false);

  useEffect(() => {
    const ref = doc(db, 'config', 'global');
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setConfig(mergeGlobalConfig(snap.data()));
          setHasRemoteDoc(true);
        } else {
          setConfig(buildDefaultGlobalConfig());
          setHasRemoteDoc(false);
        }
        setLoaded(true);
      },
      () => {
        setConfig((prev) => prev || buildDefaultGlobalConfig());
        setLoaded(true);
      }
    );

    return () => unsubscribe();
  }, []);

  const value = useMemo(
    () => buildContextValue(config, loaded, hasRemoteDoc),
    [config, loaded, hasRemoteDoc]
  );

  return (
    <AppConfigContext.Provider value={value}>{children}</AppConfigContext.Provider>
  );
}

export function useAppConfig(): AppConfigContextValue {
  return useContext(AppConfigContext);
}

/**
 * Mini oyun bileşenleri için Config Engine v2 çalışma zamanı hook'u:
 * - Kurulum fazında canlı global konfigürasyonu okur.
 * - Maç başladığında (phase !== 'setup') dondurulmuş gameState.configSnapshot'ı okur.
 * - Alt modlar (activeModes, visibleModes, defaultModeId), cihaz modülleri,
 *   seçenek havuzları + host kilidi (setupOptions) ve iç mekanik parametrelerini (params) döner.
 */
export function useGameRuntimeConfig(
  gameId: string,
  gameState?: Record<string, unknown> | null,
  options?: { showDraftModes?: boolean }
): GameRuntimeConfig {
  const { getGameConfig } = useAppConfig();
  const liveGameConfig = getGameConfig(gameId);
  const showDraftModes = Boolean(options?.showDraftModes);

  return useMemo(
    () =>
      resolveGameRuntimeConfig(gameId, gameState, liveGameConfig, {
        showDraftModes,
      }),
    [gameId, gameState, liveGameConfig, showDraftModes]
  );
}

/**
 * Geriye uyumlu yardımcı: Önce maç başındaki configSnapshot.params,
 * yoksa canlı global ayar, yoksa şema varsayılanını döner.
 */
export function useGameParams(
  gameId: string,
  gameState?: Record<string, unknown> | null
): GameParamValues {
  const { getGameParams } = useAppConfig();
  const liveParams = getGameParams(gameId);
  return useMemo(
    () => resolveGameParams(gameId, gameState, liveParams),
    [gameId, gameState, liveParams]
  );
}
