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
  mergeGlobalConfig,
  resolveGameParams,
  type CategoryConfig,
  type GameConfigOverride,
  type GameConfigSnapshot,
  type GameParamValues,
  type GameStatus,
  type GlobalAppConfig,
} from './configSchema';
import type { GamePlugin } from './types';
import { GAME_REGISTRY } from '../games/registry';

export interface ResolvedGamePlugin extends GamePlugin {
  status: GameStatus;
  maintenanceMessage: string;
  icon: string;
  tagLabel: string;
  sortOrder: number;
  params: GameParamValues;
}

export interface AppConfigContextValue {
  config: GlobalAppConfig;
  loaded: boolean;
  hasRemoteDoc: boolean;
  resolvedGames: ResolvedGamePlugin[];
  allCategories: CategoryConfig[];
  visibleCategories: CategoryConfig[];
  getGameConfig: (gameId: string) => GameConfigOverride;
  getGameParams: (gameId: string) => GameParamValues;
  getResolvedGame: (gameId: string) => ResolvedGamePlugin | undefined;
  buildGameSnapshot: (gameId: string) => GameConfigSnapshot;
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
      icon: override.icon,
      tagLabel: override.tagLabel,
      sortOrder: override.sortOrder,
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

  return {
    config,
    loaded,
    hasRemoteDoc,
    resolvedGames,
    allCategories,
    visibleCategories,
    getGameConfig: (gameId: string) =>
      config.games[gameId] || buildDefaultGameConfig(gameId),
    getGameParams: (gameId: string) =>
      (config.games[gameId] || buildDefaultGameConfig(gameId)).params,
    getResolvedGame: (gameId: string) =>
      resolvedGames.find((g) => g.id === gameId),
    buildGameSnapshot: (gameId: string) => ({
      gameId,
      capturedAt: Date.now(),
      params: { ...(config.games[gameId] || buildDefaultGameConfig(gameId)).params },
    }),
    getNewestGameIds: (gamesList?: ResolvedGamePlugin[]) => {
      const count = Math.max(0, config.room.newBadgeCount);
      if (count === 0) return new Set<string>();
      const source = (gamesList || resolvedGames).filter((g) => g.status !== 'hidden');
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
 * Mini oyun bileşenleri için tek satırlık yardımcı:
 * Önce maç başındaki configSnapshot.params, yoksa canlı global ayar, yoksa şema varsayılanını döner.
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
