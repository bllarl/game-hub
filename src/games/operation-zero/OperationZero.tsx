import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, runTransaction } from 'firebase/firestore';
import { syncedNow } from '../../core/clock';
import { getBoolParam } from '../../core/configSchema';
import { GamePodium } from '../../core/components/GameUI';
import {
  LockedOptionBadge,
  ModeMaintenanceBanner,
  SetupModeSelector,
} from '../../core/components/GameSetupHelpers';
import { db } from '../../core/firebase';
import { sound } from '../../core/sound';
import type { GameComponentProps, GameOutcome, Room } from '../../core/types';
import { useAppConfig, useGameRuntimeConfig } from '../../core/useAppConfig';
import { usePrivateSecret } from '../../core/usePrivateSecret';
import { ExpertManualView } from './ExpertManualView';
import {
  MODULE_META,
  calculateTeamResult,
  createRandomSeed,
  distributeExpertManuals,
  generateMissionPackage,
  sliceManualForExpert,
} from './generator';
import {
  ButtonModule,
  CipherModule,
  KeypadModule,
  SignalModule,
  WiresModule,
} from './modules';
import type {
  FinalModuleReview,
  FullDynamicManual,
  ModuleType,
  OperationDifficulty,
  OperationModuleData,
  OperationSecretPayload,
  OperationZeroState,
  PublicModuleStatus,
} from './types';

const DIFFICULTY_OPTIONS: Array<{
  id: OperationDifficulty;
  label: string;
  desc: string;
}> = [
  { id: 'easy', label: 'Kolay', desc: '4 kablo • Rahat başlangıç' },
  { id: 'medium', label: 'Orta', desc: '4–5 kablo • Dengeli gerilim' },
  { id: 'hard', label: 'Zor', desc: '5–6 kablo • Yüksek tempo' },
];

const MODULE_COUNT_OPTIONS: Array<3 | 4 | 5> = [3, 4, 5];
const TIME_OPTIONS = [180, 240, 300];
const STRIKE_OPTIONS: Array<2 | 3> = [2, 3];
const PLAYER_STALE_MS = 18_000;
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const TX_TIMEOUT_MS = 10_000;

type PendingServerAction =
  | {
      kind: 'solve';
      matchId: string;
      modId: string;
      isFinalMove: boolean;
      techModules: OperationModuleData[];
    }
  | {
      kind: 'strike';
      matchId: string;
      modId: string;
      reason: string;
      isFinalMove: boolean;
      techModules: OperationModuleData[];
    }
  | {
      kind: 'finish';
      matchId: string;
      teamWon: boolean;
      failReason?: 'time' | 'strikes' | 'abandoned';
      techModules?: OperationModuleData[];
    };

function nextRoomExpiryIso(): string {
  return new Date(Date.now() + ROOM_TTL_MS).toISOString();
}

function withTxTimeout<T>(promise: Promise<T>, timeoutMs = TX_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('TX_TIMEOUT'));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatOpTimeLabel(sec: number): string {
  if (sec % 60 === 0) return `${Math.round(sec / 60)} dk`;
  return `${sec} sn`;
}

function normalizeDifficulty(raw: unknown): OperationDifficulty {
  if (raw === 'easy' || raw === 'hard') return raw;
  return 'medium';
}

export function OperationZero({
  room,
  uid,
  isHost,
  showDraftModes,
  roomSyncMeta,
  updateGameState,
  patchGameState,
  updateRoomStatus,
  writePlayerSecrets,
  clearPlayerSecrets,
}: GameComponentProps) {
  const { config: appConfig, buildGameSnapshot } = useAppConfig();
  const runtime = useGameRuntimeConfig('operation-zero', room.gameState, { showDraftModes });
  const gameParams = runtime.params;
  const difficultyOpt = runtime.getOption<OperationDifficulty>('difficulty');
  const moduleCountOpt = runtime.getOption<number>('moduleCount');
  const timeLimitOpt = runtime.getOption<number>('timeLimitSec');
  const maxStrikesOpt = runtime.getOption<number>('maxStrikes');

  const defaultTimeSec = timeLimitOpt?.defaultValue ?? 240;
  const defaultModuleCount = moduleCountOpt?.defaultValue ?? 4;
  const defaultMaxStrikes = maxStrikesOpt?.defaultValue ?? 3;
  const defaultDifficulty = normalizeDifficulty(difficultyOpt?.defaultValue ?? 'medium');
  const allowRolePick = getBoolParam(gameParams, 'allowRolePick', true);

  const activeModeId = runtime.resolveMode((room.gameState as OperationZeroState | undefined)?.modeId);
  const activeModuleTypes = useMemo<ModuleType[]>(
    () => runtime.activeModules.map((m) => m.id as ModuleType),
    [runtime.activeModules]
  );

  const gs = (room.gameState || {}) as OperationZeroState;
  const players = useMemo(() => Object.values(room.players || {}), [room.players]);
  const isSpectator = Boolean(room.spectators?.[uid] && !room.players?.[uid]);
  const isMarathonActive = Boolean(room.marathon && room.marathon.status === 'ACTIVE');
  const voiceActiveCount = Object.keys(room.voicePeers || {}).length;

  const { secret, loading: secretLoading } = usePrivateSecret<OperationSecretPayload>(
    room.roomCode,
    uid
  );

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [takingOver, setTakingOver] = useState(false);
  const [redistributing, setRedistributing] = useState(false);
  const [actionLocked, setActionLocked] = useState(false);
  const [savingFinish, setSavingFinish] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingServerAction | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [isBrowserOffline, setIsBrowserOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine === false : false
  );
  const [strikeAlert, setStrikeAlert] = useState(false);

  const stateRef = useRef<OperationZeroState>(gs);
  const playersRef = useRef(players);
  const secretRef = useRef(secret);
  const finishingRef = useRef(false);
  const actionInFlightRef = useRef(false);
  const pendingActionRef = useRef<PendingServerAction | null>(null);
  const autoRetryCountRef = useRef(0);
  const clearedMatchRef = useRef('');
  const prevPhaseRef = useRef<string | undefined>(gs.phase);
  const lastUrgentSecRef = useRef<number>(-1);
  const prevStrikesRef = useRef<number>(gs.strikes || 0);
  const prevSolvedCountRef = useRef<number>(
    (gs.moduleStates || []).filter((m) => m.solved).length
  );
  /**
   * Yalnızca maçı başlatan host'un RAM'inde tutulur (secrets'a veya storage'a yazılmaz).
   * Uzman düşerse cihazı sıfırlamadan sahipsiz kılavuz dilimlerini kalan uzmanlara aktarmak için kullanılır.
   */
  const hostManualCacheRef = useRef<{ matchId: string; manual: FullDynamicManual } | null>(null);

  useEffect(() => {
    stateRef.current = gs;
  }, [gs]);

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  useEffect(() => {
    secretRef.current = secret;
  }, [secret]);

  useEffect(() => {
    pendingActionRef.current = pendingAction;
  }, [pendingAction]);

  // Tarayıcı çevrimdışı / yeniden çevrimiçi takibi
  useEffect(() => {
    const handleOffline = () => setIsBrowserOffline(true);
    const handleOnline = () => {
      autoRetryCountRef.current = 0;
      setIsBrowserOffline(false);
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  // Kurulum fazını yalnızca ilk açılışta (phase yokken) host başlatır
  useEffect(() => {
    if (!isHost || gs.phase) return;
    void updateGameState({
      phase: 'setup',
      briefingPassed: true,
      difficulty: defaultDifficulty,
      moduleCount: defaultModuleCount,
      timeLimitSec: defaultTimeSec,
      maxStrikes: defaultMaxStrikes,
      selectedTechnician: 'random',
    });
  }, [
    isHost,
    gs.phase,
    defaultDifficulty,
    defaultModuleCount,
    defaultTimeSec,
    defaultMaxStrikes,
  ]);

  // Oyun içi 250ms hassas saat (useRoom toLocalTimestamps ile gs.roundEndsAt yerel Date.now() bazlıdır)
  useEffect(() => {
    finishingRef.current = false;
    actionInFlightRef.current = false;
    setActionLocked(false);
    setSavingFinish(false);
    setPendingAction(null);
    setCommitError(null);
    autoRetryCountRef.current = 0;
    lastUrgentSecRef.current = -1;

    if (gs.phase !== 'playing') {
      return;
    }
    setNowMs(Date.now());
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => clearInterval(interval);
  }, [gs.phase, gs.matchId]);

  // Sunucu onaylı bitiş sesi (yalnızca Firestore sunucu faz geçişinde çalar; yerel iyimser sıçrama yok)
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = gs.phase;
    if (
      prev !== 'finished' &&
      gs.phase === 'finished' &&
      !roomSyncMeta?.hasPendingWrites
    ) {
      if (gs.teamWon) {
        sound.win();
      } else {
        sound.boom();
      }
    }
  }, [gs.phase, gs.teamWon, roomSyncMeta?.hasPendingWrites]);

  const remainingSec = useMemo(() => {
    if (gs.phase !== 'playing' || !gs.roundEndsAt) return gs.timeLimitSec || defaultTimeSec;
    return Math.max(0, Math.ceil((gs.roundEndsAt - nowMs) / 1000));
  }, [gs.phase, gs.roundEndsAt, gs.timeLimitSec, defaultTimeSec, nowMs]);

  const formattedTimer = formatClock(remainingSec);

  // Son 30 saniyede tempo/uyarı sesi
  useEffect(() => {
    if (gs.phase !== 'playing') return;
    if (remainingSec <= 30 && remainingSec > 0 && lastUrgentSecRef.current !== remainingSec) {
      lastUrgentSecRef.current = remainingSec;
      if (remainingSec <= 10) {
        sound.urgentTick();
      } else {
        sound.tick();
      }
    }
  }, [gs.phase, remainingSec]);

  // Hata & çözüm ses/görsel geri bildirimleri
  useEffect(() => {
    if (gs.phase !== 'playing') {
      prevStrikesRef.current = gs.strikes || 0;
      prevSolvedCountRef.current = (gs.moduleStates || []).filter((m) => m.solved).length;
      return;
    }

    const currentStrikes = gs.strikes || 0;
    const currentSolved = (gs.moduleStates || []).filter((m) => m.solved).length;

    if (currentStrikes > prevStrikesRef.current) {
      setStrikeAlert(true);
      if (uid !== gs.technicianUid) {
        sound.wrong();
      }
      const t = setTimeout(() => setStrikeAlert(false), 750);
      prevStrikesRef.current = currentStrikes;
      return () => clearTimeout(t);
    }
    prevStrikesRef.current = currentStrikes;

    if (currentSolved > prevSolvedCountRef.current) {
      sound.correct(currentSolved - 1);
    }
    prevSolvedCountRef.current = currentSolved;
  }, [gs.phase, gs.strikes, gs.moduleStates, gs.technicianUid, uid]);

  // Oyun bitiminde gizli kasayı temizle (Rule 3)
  useEffect(() => {
    if (!isHost || gs.phase !== 'finished' || !gs.matchId) return;
    if (clearedMatchRef.current === gs.matchId) return;
    clearedMatchRef.current = gs.matchId;
    hostManualCacheRef.current = null;
    if (clearPlayerSecrets) {
      void clearPlayerSecrets();
    }
  }, [isHost, gs.phase, gs.matchId, clearPlayerSecrets]);

  const buildFinalModulesReview = useCallback(
    (
      moduleStates: PublicModuleStatus[],
      techModules?: OperationModuleData[]
    ): FinalModuleReview[] => {
      const byId = new Map((techModules || []).map((m) => [m.id, m]));
      return moduleStates.map((st) => {
        const full = byId.get(st.id);
        return {
          id: st.id,
          type: st.type,
          title: st.title,
          icon: st.icon,
          solved: st.solved,
          solutionText: full?.solutionText || 'Çözüm verisi kaydedilmedi.',
        };
      });
    },
    []
  );

  const buildFinishUpdatesForTransaction = useCallback(
    (params: {
      latestRoom: Room;
      latestGs: OperationZeroState;
      serverNow: number;
      teamWon: boolean;
      failReason?: 'time' | 'strikes' | 'abandoned';
      moduleStates: PublicModuleStatus[];
      strikes: number;
      techModules?: OperationModuleData[];
    }): Record<string, unknown> => {
      const timeLimit = params.latestGs.timeLimitSec || 240;
      const remSec = params.teamWon
        ? Math.max(
            0,
            Math.ceil(((params.latestGs.roundEndsAt || params.serverNow) - params.serverNow) / 1000)
          )
        : 0;
      const solvedCount = params.moduleStates.filter((m) => m.solved).length;
      const { grade, gradeLabel, teamScore } = calculateTeamResult({
        teamWon: params.teamWon,
        remainingSec: remSec,
        timeLimitSec: timeLimit,
        strikes: params.strikes,
        solvedCount,
      });

      const activePlayers = Object.values(params.latestRoom.players || {});
      const scores: Record<string, number> = {};
      activePlayers.forEach((p) => {
        scores[p.uid] = teamScore;
      });

      const summaryLabel = params.teamWon
        ? `Derece ${grade} • ${formatClock(remSec)} kala ${params.strikes} hatayla çözüldü!`
        : params.failReason === 'strikes'
        ? `Hata hakkı doldu • ${solvedCount}/${params.moduleStates.length} modül çözüldü`
        : params.failReason === 'abandoned'
        ? `Operasyon sonlandırıldı • ${solvedCount}/${params.moduleStates.length} modül çözüldü`
        : `Süre doldu • ${solvedCount}/${params.moduleStates.length} modül çözüldü`;

      const outcome: GameOutcome = {
        outcomeType: 'coop',
        winnerUids: params.teamWon ? activePlayers.map((p) => p.uid) : [],
        scores,
        summaryLabel,
      };

      const finalModules = buildFinalModulesReview(
        params.moduleStates,
        params.techModules
      );

      const updates: Record<string, unknown> = {
        'gameState.phase': 'finished',
        'gameState.moduleStates': params.moduleStates,
        'gameState.strikes': params.strikes,
        'gameState.finishedAt': params.serverNow,
        'gameState.teamWon': params.teamWon,
        'gameState.remainingSecAtFinish': remSec,
        'gameState.teamGrade': grade,
        'gameState.teamGradeLabel': gradeLabel,
        'gameState.teamScore': teamScore,
        'gameState.finalModules': finalModules,
        'gameState.scores': scores,
        'gameState.outcome': outcome,
        'gameState.lastEvent': {
          id: params.serverNow,
          kind: params.teamWon ? 'solve' : 'strike',
          text: params.teamWon
            ? '🎉 Tüm modüller kilitlendi! Operasyon başarılı!'
            : params.failReason === 'strikes'
            ? '💥 Hata hakkı doldu! Cihaz patladı.'
            : params.failReason === 'abandoned'
            ? '⏹️ Operasyon sonlandırıldı.'
            : '⏱️ Süre doldu! Cihaz patladı.',
        },
        expiresAt: nextRoomExpiryIso(),
      };

      if (params.failReason) {
        updates['gameState.failReason'] = params.failReason;
      }

      return updates;
    },
    [buildFinalModulesReview]
  );

  // Atomik Firestore Transaction ile oyun bitişini sunucuya yaz (yerel iyimser sıçrama yapmaz, paralel yazımları ezmez)
  const commitFinish = useCallback(
    async (params: {
      teamWon: boolean;
      failReason?: 'time' | 'strikes' | 'abandoned';
      techModules?: OperationModuleData[];
    }) => {
      if (finishingRef.current) return;
      const cur = stateRef.current;
      if (cur.phase !== 'playing' || !cur.matchId) return;
      const expectedMatchId = cur.matchId;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setPendingAction({
          kind: 'finish',
          matchId: expectedMatchId,
          teamWon: params.teamWon,
          failReason: params.failReason,
          techModules: params.techModules,
        });
        setCommitError(
          'İnternet bağlantısı yok — sonuç sunucuya iletilemedi. Bağlantı dönünce otomatik gönderilecek.'
        );
        return;
      }

      finishingRef.current = true;
      setSavingFinish(true);
      setCommitError(null);

      try {
        const roomDocRef = doc(db, 'rooms', room.roomCode);
        await withTxTimeout(
          runTransaction(db, async (tx) => {
            const snap = await tx.get(roomDocRef);
            if (!snap.exists()) return;

            const latest = snap.data() as Room;
            if (latest.status !== 'PLAYING' || latest.gameId !== 'operation-zero') return;
            if (!latest.players?.[uid]) return;

            const latestGs = (latest.gameState || {}) as OperationZeroState;
            if (latestGs.phase !== 'playing' || latestGs.matchId !== expectedMatchId) return;

            const serverModules = Array.isArray(latestGs.moduleStates)
              ? latestGs.moduleStates
              : [];
            const serverStrikes = Number(latestGs.strikes || 0);
            const serverNow = syncedNow();

            const updates = buildFinishUpdatesForTransaction({
              latestRoom: latest,
              latestGs,
              serverNow,
              teamWon: params.teamWon,
              failReason: params.failReason,
              moduleStates: serverModules,
              strikes: serverStrikes,
              techModules: params.techModules,
            });

            tx.update(roomDocRef, updates);
          })
        );

        setPendingAction(null);
        setCommitError(null);
      } catch (err) {
        console.error('OperationZero finish transaction failed:', err);
        finishingRef.current = false;
        setPendingAction({
          kind: 'finish',
          matchId: expectedMatchId,
          teamWon: params.teamWon,
          failReason: params.failReason,
          techModules: params.techModules,
        });
        setCommitError(
          'Sonuç sunucuya kaydedilemedi (ağ zaman aşımı veya bağlantı kopması). Tekrar göndermek için dokun.'
        );
      } finally {
        setSavingFinish(false);
      }
    },
    [room.roomCode, uid, buildFinishUpdatesForTransaction]
  );

  // Süre bitimi denetleyicisi: Önce Teknisyen (gerçek çözümlerle) kapatır, düşmüşse 1.2sn sonra Host kapatır
  useEffect(() => {
    if (gs.phase !== 'playing' || !gs.roundEndsAt) return;
    if (remainingSec > 0) return;

    const isTech = uid === gs.technicianUid && secretRef.current?.role === 'technician';
    const techModules =
      secretRef.current?.role === 'technician' ? secretRef.current.modules : undefined;

    if (isTech) {
      void commitFinish({
        teamWon: false,
        failReason: 'time',
        techModules,
      });
      return;
    }

    if (isHost) {
      const fallbackTimer = setTimeout(() => {
        if (stateRef.current.phase !== 'playing') return;
        void commitFinish({
          teamWon: false,
          failReason: 'time',
        });
      }, 1200);
      return () => clearTimeout(fallbackTimer);
    }
  }, [gs.phase, gs.roundEndsAt, gs.technicianUid, remainingSec, uid, isHost, commitFinish]);

  // Host Sunucu-Doğrusu Koruyucusu: Herhangi bir nedenle tüm modüller çözülmüş veya hata dolmuş ama phase='playing' kalmışsa anında tek tip bitiş uygula
  useEffect(() => {
    if (!isHost || gs.phase !== 'playing' || !gs.matchId) return;
    if (roomSyncMeta?.hasPendingWrites) return;
    const mods = gs.moduleStates || [];
    const allSolvedOnServer = mods.length > 0 && mods.every((m) => m.solved);
    const maxStrikesReached = (gs.strikes || 0) >= (gs.maxStrikes || 3);
    if (!allSolvedOnServer && !maxStrikesReached) return;

    const techModules =
      secretRef.current?.role === 'technician' && secretRef.current.matchId === gs.matchId
        ? secretRef.current.modules
        : undefined;

    const timer = setTimeout(() => {
      const latest = stateRef.current;
      if (latest.phase !== 'playing' || latest.matchId !== gs.matchId) return;
      if (allSolvedOnServer) {
        void commitFinish({ teamWon: true, techModules });
      } else if (maxStrikesReached) {
        void commitFinish({ teamWon: false, failReason: 'strikes', techModules });
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [
    isHost,
    gs.phase,
    gs.matchId,
    gs.moduleStates,
    gs.strikes,
    gs.maxStrikes,
    roomSyncMeta?.hasPendingWrites,
    commitFinish,
  ]);

  // Çevrimiçi oyuncu kontrol yardımcısı (players.*.lastSeen sunucu epoch ms'dir -> syncedNow() ile kıyasla)
  const isPlayerConnected = useCallback(
    (playerUid: string): boolean => {
      const p = room.players?.[playerUid];
      if (!p) return false;
      if (p.uid === uid) return true;
      return typeof p.lastSeen !== 'number' || syncedNow() - p.lastSeen <= PLAYER_STALE_MS;
    },
    [room.players, uid, nowMs]
  );

  // Teknisyen bağlantı / ayrılma tespiti
  const technicianPlayer = gs.technicianUid ? room.players?.[gs.technicianUid] : undefined;
  const technicianDisconnected = useMemo(() => {
    if (gs.phase !== 'playing' || !gs.technicianUid) return false;
    return !isPlayerConnected(gs.technicianUid);
  }, [gs.phase, gs.technicianUid, isPlayerConnected]);

  // Uzman ayrılma / sahipsiz kılavuz tespiti (Soft-Lock Engeli)
  const connectedExpertUids = useMemo(() => {
    if (gs.phase !== 'playing') return [] as string[];
    return players
      .map((p) => p.uid)
      .filter((id) => id !== gs.technicianUid && isPlayerConnected(id));
  }, [gs.phase, players, gs.technicianUid, isPlayerConnected]);

  const orphanedUnsolvedTypes = useMemo<ModuleType[]>(() => {
    if (gs.phase !== 'playing') return [];
    const assignments = gs.expertAssignments || {};
    const moduleStates = gs.moduleStates || [];
    const coveredByConnected = new Set<ModuleType>();

    connectedExpertUids.forEach((exUid) => {
      (assignments[exUid] || []).forEach((t) => coveredByConnected.add(t));
    });

    const orphaned: ModuleType[] = [];
    moduleStates.forEach((m) => {
      if (!m.solved && !coveredByConnected.has(m.type) && !orphaned.includes(m.type)) {
        orphaned.push(m.type);
      }
    });
    return orphaned;
  }, [gs.phase, gs.expertAssignments, gs.moduleStates, connectedExpertUids]);

  // Host: Sahipsiz kalan uzman kılavuzlarını kalan aktif uzmanlara yeniden dağıt
  const executeOrphanRedistribution = useCallback(async () => {
    if (!isHost || !writePlayerSecrets || redistributing) return;
    const cur = stateRef.current;
    if (cur.phase !== 'playing' || !cur.matchId) return;

    const activeExperts = playersRef.current
      .map((p) => p.uid)
      .filter((id) => id !== cur.technicianUid && isPlayerConnected(id));
    if (activeExperts.length === 0) return;

    const curModules = cur.moduleStates || [];
    const typesOrder = curModules.map((m) => m.type) as ModuleType[];
    if (typesOrder.length === 0) return;

    setRedistributing(true);
    try {
      const cached =
        hostManualCacheRef.current?.matchId === cur.matchId
          ? hostManualCacheRef.current.manual
          : null;

      if (cached) {
        // Cihazı sıfırlamadan aynı dinamik kılavuzu kalan uzmanlara sıkı izolasyonla yeniden böl
        const nextAssignments = distributeExpertManuals(
          activeExperts,
          typesOrder,
          createRandomSeed()
        );
        const secretsByUid: Record<string, Record<string, unknown>> = {};
        activeExperts.forEach((exUid) => {
          const assigned = nextAssignments[exUid] || [];
          secretsByUid[exUid] = {
            role: 'expert',
            gameId: 'operation-zero',
            matchId: cur.matchId,
            manualRevision: cached.revision,
            assignedModuleTypes: assigned,
            manual: sliceManualForExpert(cached, assigned),
          };
        });
        await writePlayerSecrets(secretsByUid);
        const roomDocRef = doc(db, 'rooms', room.roomCode);
        await withTxTimeout(
          runTransaction(db, async (tx) => {
            const snap = await tx.get(roomDocRef);
            if (!snap.exists()) return;
            const latest = snap.data() as Room;
            const latestGs = (latest.gameState || {}) as OperationZeroState;
            if (latestGs.phase !== 'playing' || latestGs.matchId !== cur.matchId) return;
            tx.update(roomDocRef, {
              'gameState.expertAssignments': nextAssignments,
              'gameState.lastEvent': {
                id: syncedNow(),
                kind: 'takeover',
                text: `📋 Sahipsiz kılavuz sayfaları kalan uzmanlara aktarıldı (${cached.revision}).`,
              },
              expiresAt: nextRoomExpiryIso(),
            });
          })
        );
      } else {
        // Host yenilendi/devrolduysa: çözülmüş modülleri, süreyi ve hataları koruyarak taze revizyon üret
        const pkg = generateMissionPackage({
          moduleCount: (cur.moduleCount || 4) as 3 | 4 | 5,
          difficulty: cur.difficulty || 'medium',
          seed: createRandomSeed(),
          forcedTypes: typesOrder,
        });
        hostManualCacheRef.current = { matchId: cur.matchId, manual: pkg.manual };

        const alignedModules: OperationModuleData[] = pkg.modules.map((mod, idx) => ({
          ...mod,
          id: curModules[idx]?.id || mod.id,
        }));
        const nextAssignments = distributeExpertManuals(
          activeExperts,
          typesOrder,
          pkg.seed
        );

        const secretsByUid: Record<string, Record<string, unknown>> = {};
        if (cur.technicianUid) {
          secretsByUid[cur.technicianUid] = {
            role: 'technician',
            gameId: 'operation-zero',
            matchId: cur.matchId,
            manualRevision: pkg.manual.revision,
            device: pkg.device,
            modules: alignedModules,
          };
        }
        activeExperts.forEach((exUid) => {
          const assigned = nextAssignments[exUid] || [];
          secretsByUid[exUid] = {
            role: 'expert',
            gameId: 'operation-zero',
            matchId: cur.matchId,
            manualRevision: pkg.manual.revision,
            assignedModuleTypes: assigned,
            manual: sliceManualForExpert(pkg.manual, assigned),
          };
        });

        await writePlayerSecrets(secretsByUid);
        const roomDocRef = doc(db, 'rooms', room.roomCode);
        await withTxTimeout(
          runTransaction(db, async (tx) => {
            const snap = await tx.get(roomDocRef);
            if (!snap.exists()) return;
            const latest = snap.data() as Room;
            const latestGs = (latest.gameState || {}) as OperationZeroState;
            if (latestGs.phase !== 'playing' || latestGs.matchId !== cur.matchId) return;
            tx.update(roomDocRef, {
              'gameState.manualRevision': pkg.manual.revision,
              'gameState.expertAssignments': nextAssignments,
              'gameState.lastEvent': {
                id: syncedNow(),
                kind: 'takeover',
                text: `📋 Sahipsiz kılavuzlar dağıtıldı ve Kılavuz Rev. ${pkg.manual.revision} devreye alındı!`,
              },
              expiresAt: nextRoomExpiryIso(),
            });
          })
        );
      }
    } catch (err) {
      console.error('Orphan manual redistribution failed:', err);
    } finally {
      setRedistributing(false);
    }
  }, [isHost, writePlayerSecrets, redistributing, isPlayerConnected, room.roomCode]);

  // Sahipsiz kılavuz algılandığında Host otomatik dağıtımı 2.2sn sonra tetikler (soft-lock önlemi)
  useEffect(() => {
    if (!isHost || gs.phase !== 'playing') return;
    if (orphanedUnsolvedTypes.length === 0 || connectedExpertUids.length === 0) return;
    if (technicianDisconnected || redistributing) return;

    const timer = setTimeout(() => {
      void executeOrphanRedistribution();
    }, 2200);
    return () => clearTimeout(timer);
  }, [
    isHost,
    gs.phase,
    orphanedUnsolvedTypes.length,
    connectedExpertUids.length,
    technicianDisconnected,
    redistributing,
    executeOrphanRedistribution,
  ]);

  // Host: yeni teknisyene cihaz devretme (çözülmüş modüller, süre ve hatalar korunur)
  const executeDeviceTakeover = useCallback(
    async (newTechUid: string) => {
      if (!isHost || !writePlayerSecrets || takingOver) return;
      const cur = stateRef.current;
      if (cur.phase !== 'playing' || !cur.matchId) return;
      const activePlayers = playersRef.current;
      if (!activePlayers.some((p) => p.uid === newTechUid)) return;

      setTakingOver(true);
      try {
        const curModules = cur.moduleStates || [];
        const typesOrder = curModules.map((m) => m.type) as ModuleType[];
        const cachedManual =
          hostManualCacheRef.current?.matchId === cur.matchId
            ? hostManualCacheRef.current.manual
            : undefined;

        const pkg = generateMissionPackage({
          moduleCount: (cur.moduleCount || 4) as 3 | 4 | 5,
          difficulty: cur.difficulty || 'medium',
          seed: createRandomSeed(),
          forcedTypes: typesOrder,
          existingManual: cachedManual,
        });
        hostManualCacheRef.current = { matchId: cur.matchId, manual: pkg.manual };

        const alignedModules: OperationModuleData[] = pkg.modules.map((mod, idx) => ({
          ...mod,
          id: curModules[idx]?.id || mod.id,
        }));

        const expertUids = activePlayers
          .map((p) => p.uid)
          .filter((id) => id !== newTechUid && isPlayerConnected(id));
        const fallbackExperts =
          expertUids.length > 0
            ? expertUids
            : activePlayers.map((p) => p.uid).filter((id) => id !== newTechUid);
        const nextAssignments = distributeExpertManuals(
          fallbackExperts,
          typesOrder,
          pkg.seed
        );

        const secretsByUid: Record<string, Record<string, unknown>> = {
          [newTechUid]: {
            role: 'technician',
            gameId: 'operation-zero',
            matchId: cur.matchId,
            manualRevision: pkg.manual.revision,
            device: pkg.device,
            modules: alignedModules,
          },
        };
        fallbackExperts.forEach((exUid) => {
          const assigned = nextAssignments[exUid] || [];
          secretsByUid[exUid] = {
            role: 'expert',
            gameId: 'operation-zero',
            matchId: cur.matchId,
            manualRevision: pkg.manual.revision,
            assignedModuleTypes: assigned,
            manual: sliceManualForExpert(pkg.manual, assigned),
          };
        });

        await writePlayerSecrets(secretsByUid);

        const newTechName =
          activePlayers.find((p) => p.uid === newTechUid)?.name || 'Yeni Teknisyen';
        const roomDocRef = doc(db, 'rooms', room.roomCode);
        await withTxTimeout(
          runTransaction(db, async (tx) => {
            const snap = await tx.get(roomDocRef);
            if (!snap.exists()) return;
            const latest = snap.data() as Room;
            const latestGs = (latest.gameState || {}) as OperationZeroState;
            if (latestGs.phase !== 'playing' || latestGs.matchId !== cur.matchId) return;
            tx.update(roomDocRef, {
              'gameState.technicianUid': newTechUid,
              'gameState.manualRevision': pkg.manual.revision,
              'gameState.expertAssignments': nextAssignments,
              'gameState.takeoverRequestUid': '',
              'gameState.lastEvent': {
                id: syncedNow(),
                kind: 'takeover',
                text: `🔧 ${newTechName} cihazı devraldı! Çözülmemiş modüller güncellendi (Rev. ${pkg.manual.revision}).`,
              },
              expiresAt: nextRoomExpiryIso(),
            });
          })
        );
      } catch (err) {
        console.error('Device takeover failed:', err);
      } finally {
        setTakingOver(false);
      }
    },
    [isHost, writePlayerSecrets, takingOver, isPlayerConnected, room.roomCode]
  );

  // Host olmayan bir uzman "Cihazı Devral" istediğinde Host otomatik uygular
  useEffect(() => {
    if (!isHost || gs.phase !== 'playing') return;
    if (!gs.takeoverRequestUid) return;
    if (!technicianDisconnected) return;
    if (gs.takeoverRequestUid === gs.technicianUid) return;
    void executeDeviceTakeover(gs.takeoverRequestUid);
  }, [
    isHost,
    gs.phase,
    gs.takeoverRequestUid,
    gs.technicianUid,
    technicianDisconnected,
    executeDeviceTakeover,
  ]);

  // --- KURULUMDAN VEYA TEKRAR OYNADAN MAÇ BAŞLAT ---
  async function handleStartMission() {
    if (!isHost || starting) return;
    if (!runtime.hasPlayableMode || activeModuleTypes.length === 0) {
      setStartError(runtime.maintenanceBannerMessage || 'Operasyon şu an bakımda.');
      return;
    }
    if (players.length < 2) {
      setStartError('Operasyonu başlatmak için odada en az 2 aktif oyuncu olmalı.');
      return;
    }
    if (!writePlayerSecrets) {
      setStartError('Gizli görev kasası bağlantısı hazır değil, sayfayı yenileyip tekrar dene.');
      return;
    }

    setStarting(true);
    setStartError(null);
    finishingRef.current = false;
    actionInFlightRef.current = false;
    setActionLocked(false);
    sound.swoosh();

    try {
      const difficulty = difficultyOpt
        ? difficultyOpt.resolve(gs.difficulty)
        : normalizeDifficulty(gs.difficulty ?? defaultDifficulty);
      const requestedModuleCount = moduleCountOpt
        ? moduleCountOpt.resolve(gs.moduleCount)
        : gs.moduleCount ?? defaultModuleCount;
      const moduleCount = Math.max(1, Math.min(requestedModuleCount, activeModuleTypes.length));
      const timeLimitSec = timeLimitOpt
        ? timeLimitOpt.resolve(gs.timeLimitSec)
        : typeof gs.timeLimitSec === 'number' && gs.timeLimitSec >= 90
        ? gs.timeLimitSec
        : defaultTimeSec;
      const maxStrikes = maxStrikesOpt
        ? maxStrikesOpt.resolve(gs.maxStrikes)
        : gs.maxStrikes ?? defaultMaxStrikes;

      let chosenTechUid = '';
      if (
        allowRolePick &&
        gs.selectedTechnician &&
        gs.selectedTechnician !== 'random' &&
        players.some((p) => p.uid === gs.selectedTechnician)
      ) {
        chosenTechUid = gs.selectedTechnician;
      } else {
        chosenTechUid = players[Math.floor(Math.random() * players.length)].uid;
      }

      // Her yeni maçta benzersiz tohumla yalnızca aktif cihaz modüllerinden taze dinamik kılavuz + cihaz + çözümler
      const pkg = generateMissionPackage({
        moduleCount,
        difficulty,
        seed: createRandomSeed(),
        allowedTypes: activeModuleTypes,
      });

      const activeTypes = pkg.modules.map((m) => m.type);
      const expertUids = players
        .map((p) => p.uid)
        .filter((id) => id !== chosenTechUid);
      const assignments = distributeExpertManuals(expertUids, activeTypes, pkg.seed);

      const now = Date.now();
      const matchId = `opz-${now}-${Math.random().toString(36).slice(2, 6)}`;
      hostManualCacheRef.current = { matchId, manual: pkg.manual };

      const secretsByUid: Record<string, Record<string, unknown>> = {
        [chosenTechUid]: {
          role: 'technician',
          gameId: 'operation-zero',
          matchId,
          manualRevision: pkg.manual.revision,
          device: pkg.device,
          modules: pkg.modules,
        },
      };

      expertUids.forEach((exUid) => {
        const assigned = assignments[exUid] || [];
        secretsByUid[exUid] = {
          role: 'expert',
          gameId: 'operation-zero',
          matchId,
          manualRevision: pkg.manual.revision,
          assignedModuleTypes: assigned,
          manual: sliceManualForExpert(pkg.manual, assigned),
        };
      });

      await writePlayerSecrets(secretsByUid);

      const moduleStates: PublicModuleStatus[] = pkg.modules.map((m) => ({
        id: m.id,
        type: m.type,
        title: m.title,
        icon: m.icon,
        solved: false,
        strikes: 0,
      }));

      // Temiz yeni gameState: önceki maçın outcome/scores/trophyAwarded/matchSummary alanları tamamen sıfırlanır
      await updateGameState({
        phase: 'playing',
        modeId: activeModeId || 'standard',
        briefingPassed: true,
        matchId,
        manualRevision: pkg.manual.revision,
        difficulty,
        moduleCount: pkg.modules.length,
        timeLimitSec,
        maxStrikes,
        selectedTechnician: gs.selectedTechnician || 'random',
        technicianUid: chosenTechUid,
        expertAssignments: assignments,
        takeoverRequestUid: '',
        moduleStates,
        strikes: 0,
        startedAt: now,
        roundEndsAt: now + timeLimitSec * 1000,
        lastEvent: {
          id: now,
          kind: 'info',
          text: `Operasyon başladı (Kılavuz Rev. ${pkg.manual.revision})! İletişime geçin.`,
        },
        configSnapshot: buildGameSnapshot('operation-zero', activeModeId || 'standard'),
      });
    } catch (err: unknown) {
      console.error('OperationZero start failed:', err);
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setStartError(
        `Operasyon başlatılamadı; bağlantını kontrol edip tekrar dene.${detail}`
      );
      sound.wrong();
    } finally {
      setStarting(false);
    }
  }

  // --- TEKNİSYEN MODÜL ÇÖZÜM & HATA İŞLEYİCİLERİ (Atomik Firestore Transaction + Sunucu Onay Korumalı) ---
  const executeModuleSolveTx = useCallback(
    async (
      modId: string,
      expectedMatchId: string,
      techModules: OperationModuleData[],
      isFinalMoveHint: boolean
    ) => {
      if (actionInFlightRef.current || finishingRef.current) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setPendingAction({
          kind: 'solve',
          matchId: expectedMatchId,
          modId,
          isFinalMove: isFinalMoveHint,
          techModules,
        });
        setCommitError(
          isFinalMoveHint
            ? 'İnternet bağlantısı yok — zafer sonucu henüz sunucuya kaydedilemedi. Bağlantı dönünce otomatik gönderilecek.'
            : 'İnternet bağlantısı yok — modül çözümü sunucuya iletilemedi. Bağlantı dönünce tekrar dene.'
        );
        return;
      }

      actionInFlightRef.current = true;
      setActionLocked(true);
      if (isFinalMoveHint) {
        setSavingFinish(true);
      }
      setCommitError(null);

      try {
        const roomDocRef = doc(db, 'rooms', room.roomCode);
        const txOutcome = await withTxTimeout(
          runTransaction(db, async (tx) => {
            const snap = await tx.get(roomDocRef);
            if (!snap.exists()) return { status: 'stale' as const, solvedCount: 0 };

            const latest = snap.data() as Room;
            if (latest.status !== 'PLAYING' || latest.gameId !== 'operation-zero') {
              return { status: 'stale' as const, solvedCount: 0 };
            }
            if (!latest.players?.[uid]) {
              return { status: 'stale' as const, solvedCount: 0 };
            }

            const latestGs = (latest.gameState || {}) as OperationZeroState;
            if (
              latestGs.phase !== 'playing' ||
              latestGs.matchId !== expectedMatchId ||
              latestGs.technicianUid !== uid
            ) {
              return { status: 'stale' as const, solvedCount: 0 };
            }

            const serverList = Array.isArray(latestGs.moduleStates)
              ? latestGs.moduleStates
              : [];
            const targetIdx = serverList.findIndex((m) => m.id === modId);
            if (targetIdx === -1) return { status: 'stale' as const, solvedCount: 0 };

            const serverNow = syncedNow();
            const nextModules = serverList.map((m, idx) =>
              idx === targetIdx && !m.solved ? { ...m, solved: true, solvedAt: serverNow } : m
            );
            const solvedCount = nextModules.filter((m) => m.solved).length;
            const allSolved = nextModules.length > 0 && nextModules.every((m) => m.solved);

            if (allSolved) {
              const updates = buildFinishUpdatesForTransaction({
                latestRoom: latest,
                latestGs,
                serverNow,
                teamWon: true,
                moduleStates: nextModules,
                strikes: Number(latestGs.strikes || 0),
                techModules,
              });
              tx.update(roomDocRef, updates);
              return { status: 'finished' as const, solvedCount };
            }

            tx.update(roomDocRef, {
              'gameState.moduleStates': nextModules,
              'gameState.lastEvent': {
                id: serverNow,
                kind: 'solve',
                text: `✅ ${serverList[targetIdx].icon} ${serverList[targetIdx].title} çözüldü! (${solvedCount}/${nextModules.length})`,
              },
              expiresAt: nextRoomExpiryIso(),
            });
            return { status: 'solved' as const, solvedCount };
          })
        );

        setPendingAction(null);
        setCommitError(null);
        if (txOutcome.status === 'solved') {
          sound.correct(Math.max(0, txOutcome.solvedCount - 1));
        }
      } catch (err) {
        console.error('OperationZero module solve transaction failed:', err);
        setPendingAction({
          kind: 'solve',
          matchId: expectedMatchId,
          modId,
          isFinalMove: isFinalMoveHint,
          techModules,
        });
        setCommitError(
          isFinalMoveHint
            ? 'Sonuç sunucuya kaydedilemedi — diğer oyuncular hâlâ oynuyor olabilir. Tekrar göndermek için dokun.'
            : 'Modül çözümü sunucuya iletilemedi — bağlantını kontrol edip tekrar gönder.'
        );
      } finally {
        actionInFlightRef.current = false;
        setActionLocked(false);
        setSavingFinish(false);
      }
    },
    [room.roomCode, uid, buildFinishUpdatesForTransaction]
  );

  const handleModuleSolve = useCallback(
    async (modId: string) => {
      const cur = stateRef.current;
      const curSecret = secretRef.current;
      if (cur.phase !== 'playing' || !cur.matchId || cur.technicianUid !== uid) return;
      if (!curSecret || curSecret.role !== 'technician') return;
      if (curSecret.matchId !== cur.matchId) return;

      const list = cur.moduleStates || [];
      const targetIdx = list.findIndex((m) => m.id === modId);
      if (targetIdx === -1 || list[targetIdx].solved) return;

      const remainingUnsolved = list.filter((m) => !m.solved).length;
      const isFinalMove = remainingUnsolved <= 1;

      await executeModuleSolveTx(modId, cur.matchId, curSecret.modules, isFinalMove);
    },
    [uid, executeModuleSolveTx]
  );

  const executeModuleStrikeTx = useCallback(
    async (
      modId: string,
      reason: string,
      expectedMatchId: string,
      techModules: OperationModuleData[],
      isFinalMoveHint: boolean
    ) => {
      if (actionInFlightRef.current || finishingRef.current) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setPendingAction({
          kind: 'strike',
          matchId: expectedMatchId,
          modId,
          reason,
          isFinalMove: isFinalMoveHint,
          techModules,
        });
        setCommitError(
          'İnternet bağlantısı yok — hata kaydı sunucuya iletilemedi. Bağlantı dönünce tekrar gönderilecek.'
        );
        return;
      }

      actionInFlightRef.current = true;
      setActionLocked(true);
      if (isFinalMoveHint) {
        setSavingFinish(true);
      }
      setCommitError(null);

      try {
        const roomDocRef = doc(db, 'rooms', room.roomCode);
        await withTxTimeout(
          runTransaction(db, async (tx) => {
            const snap = await tx.get(roomDocRef);
            if (!snap.exists()) return;

            const latest = snap.data() as Room;
            if (latest.status !== 'PLAYING' || latest.gameId !== 'operation-zero') return;
            if (!latest.players?.[uid]) return;

            const latestGs = (latest.gameState || {}) as OperationZeroState;
            if (
              latestGs.phase !== 'playing' ||
              latestGs.matchId !== expectedMatchId ||
              latestGs.technicianUid !== uid
            ) {
              return;
            }

            const serverList = Array.isArray(latestGs.moduleStates)
              ? latestGs.moduleStates
              : [];
            const targetIdx = serverList.findIndex((m) => m.id === modId);
            if (targetIdx === -1 || serverList[targetIdx].solved) return;

            const serverNow = syncedNow();
            const nextStrikes = Number(latestGs.strikes || 0) + 1;
            const maxStrikes = Number(latestGs.maxStrikes || 3);
            const nextModules = serverList.map((m, idx) =>
              idx === targetIdx ? { ...m, strikes: (m.strikes || 0) + 1 } : m
            );

            if (nextStrikes >= maxStrikes) {
              const updates = buildFinishUpdatesForTransaction({
                latestRoom: latest,
                latestGs,
                serverNow,
                teamWon: false,
                failReason: 'strikes',
                moduleStates: nextModules,
                strikes: nextStrikes,
                techModules,
              });
              tx.update(roomDocRef, updates);
              return;
            }

            tx.update(roomDocRef, {
              'gameState.moduleStates': nextModules,
              'gameState.strikes': nextStrikes,
              'gameState.lastEvent': {
                id: serverNow,
                kind: 'strike',
                text: `⚠️ HATA (${nextStrikes}/${maxStrikes}): ${reason}`,
              },
              expiresAt: nextRoomExpiryIso(),
            });
          })
        );

        setPendingAction(null);
        setCommitError(null);
      } catch (err) {
        console.error('OperationZero module strike transaction failed:', err);
        setPendingAction({
          kind: 'strike',
          matchId: expectedMatchId,
          modId,
          reason,
          isFinalMove: isFinalMoveHint,
          techModules,
        });
        setCommitError(
          'Hata kaydı sunucuya iletilemedi — bağlantını kontrol edip tekrar gönder.'
        );
      } finally {
        actionInFlightRef.current = false;
        setActionLocked(false);
        setSavingFinish(false);
      }
    },
    [room.roomCode, uid, buildFinishUpdatesForTransaction]
  );

  const handleModuleStrike = useCallback(
    async (modId: string, reason: string) => {
      const cur = stateRef.current;
      const curSecret = secretRef.current;
      if (cur.phase !== 'playing' || !cur.matchId || cur.technicianUid !== uid) return;
      if (!curSecret || curSecret.role !== 'technician') return;
      if (curSecret.matchId !== cur.matchId) return;

      const list = cur.moduleStates || [];
      const targetIdx = list.findIndex((m) => m.id === modId);
      if (targetIdx === -1 || list[targetIdx].solved) return;

      setStrikeAlert(true);
      setTimeout(() => setStrikeAlert(false), 750);

      const maxStrikes = cur.maxStrikes || 3;
      const isFinalMove = (cur.strikes || 0) + 1 >= maxStrikes;

      await executeModuleStrikeTx(
        modId,
        reason,
        cur.matchId,
        curSecret.modules,
        isFinalMove
      );
    },
    [uid, executeModuleStrikeTx]
  );

  const retryPendingAction = useCallback(async () => {
    const pending = pendingActionRef.current;
    if (!pending) return;
    const cur = stateRef.current;
    if (cur.phase !== 'playing' || cur.matchId !== pending.matchId) {
      setPendingAction(null);
      setCommitError(null);
      return;
    }

    if (pending.kind === 'solve') {
      await executeModuleSolveTx(
        pending.modId,
        pending.matchId,
        pending.techModules,
        pending.isFinalMove
      );
    } else if (pending.kind === 'strike') {
      await executeModuleStrikeTx(
        pending.modId,
        pending.reason,
        pending.matchId,
        pending.techModules,
        pending.isFinalMove
      );
    } else if (pending.kind === 'finish') {
      await commitFinish({
        teamWon: pending.teamWon,
        failReason: pending.failReason,
        techModules: pending.techModules,
      });
    }
  }, [executeModuleSolveTx, executeModuleStrikeTx, commitFinish]);

  // Bağlantı geri geldiğinde bekleyen hamle / zafer kaydını en fazla 2 kez otomatik tekrar gönder (sonrasında manuel buton aktif)
  useEffect(() => {
    if (isBrowserOffline || !pendingAction) return;
    if (gs.phase !== 'playing' || gs.matchId !== pendingAction.matchId) {
      setPendingAction(null);
      setCommitError(null);
      autoRetryCountRef.current = 0;
      return;
    }
    if (autoRetryCountRef.current >= 2) return;
    const delayMs = autoRetryCountRef.current === 0 ? 1500 : 3000;
    const timer = setTimeout(() => {
      autoRetryCountRef.current += 1;
      void retryPendingAction();
    }, delayMs);
    return () => clearTimeout(timer);
  }, [isBrowserOffline, pendingAction, gs.phase, gs.matchId, retryPendingAction]);

  async function handleBackToSetup() {
    if (!isHost || starting) return;
    sound.select();
    setStartError(null);
    finishingRef.current = false;
    actionInFlightRef.current = false;
    setActionLocked(false);
    hostManualCacheRef.current = null;
    try {
      if (clearPlayerSecrets) {
        await clearPlayerSecrets();
      }
      await updateGameState({
        phase: 'setup',
        briefingPassed: true,
        difficulty: gs.difficulty || defaultDifficulty,
        moduleCount: gs.moduleCount || defaultModuleCount,
        timeLimitSec: gs.timeLimitSec || defaultTimeSec,
        maxStrikes: gs.maxStrikes || defaultMaxStrikes,
        selectedTechnician: gs.selectedTechnician || 'random',
      });
    } catch (err) {
      console.error('OperationZero back to setup failed:', err);
      setStartError('Kurulum ekranına dönülürken bir hata oluştu, tekrar dene.');
    }
  }

  // =========================================================================
  // 1. KURULUM EKRANI (Canlı Kurulum Standardı: Misafirler salt-okunur görür)
  // =========================================================================
  if (!gs.phase || gs.phase === 'setup') {
    const activeDifficulty = difficultyOpt
      ? difficultyOpt.resolve(gs.difficulty)
      : normalizeDifficulty(gs.difficulty ?? defaultDifficulty);
    const activeModCount = moduleCountOpt
      ? moduleCountOpt.resolve(gs.moduleCount)
      : gs.moduleCount ?? defaultModuleCount;
    const activeTime = timeLimitOpt
      ? timeLimitOpt.resolve(gs.timeLimitSec)
      : typeof gs.timeLimitSec === 'number'
      ? gs.timeLimitSec
      : defaultTimeSec;
    const activeMaxStrikes = maxStrikesOpt
      ? maxStrikesOpt.resolve(gs.maxStrikes)
      : gs.maxStrikes ?? defaultMaxStrikes;
    const activeTechPick = allowRolePick ? gs.selectedTechnician || 'random' : 'random';
    const diffEditable = isHost && (difficultyOpt?.allowHostOverride ?? true);
    const modCountEditable = isHost && (moduleCountOpt?.allowHostOverride ?? true);
    const timeEditable = isHost && (timeLimitOpt?.allowHostOverride ?? true);
    const strikeEditable = isHost && (maxStrikesOpt?.allowHostOverride ?? true);
    const availableDiffs = DIFFICULTY_OPTIONS.filter((opt) =>
      (difficultyOpt?.options ?? ['easy', 'medium', 'hard']).includes(opt.id)
    );
    const availableModCounts = moduleCountOpt?.options ?? [...MODULE_COUNT_OPTIONS];
    const availableTimes = timeLimitOpt?.options ?? [...TIME_OPTIONS];
    const availableStrikes = maxStrikesOpt?.options ?? [...STRIKE_OPTIONS];
    const expertsPlanned = Math.max(1, players.length - 1);
    const isModuleCountClamped =
      activeModuleTypes.length > 0 && activeModCount > activeModuleTypes.length;
    const hasRestrictedModules = runtime.allModules.some((m) => m.status !== 'active');

    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="game-surface rounded-3xl border border-zinc-200/90 dark:border-zinc-800/90 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-400/35 text-[11px] font-extrabold uppercase tracking-wider">
                🤝 İş Birliği • Dinamik Kılavuz
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-zinc-900 dark:text-white">
                💣 Operasyon: Sıfır
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
                1 Teknisyen cihazın başında, diğerleri yalnızca kendilerine atanan gizli kılavuz
                sayfalarında! Her maçta kılavuz kuralları sıfırdan yenilenir.
              </p>
            </div>
            {!isHost && (
              <span className="px-3 py-1 rounded-full bg-indigo-500/12 border border-indigo-400/35 text-indigo-700 dark:text-indigo-200 text-xs font-extrabold">
                👀 Kurulumu Canlı İzliyorsun
              </span>
            )}
          </div>

          {!runtime.hasPlayableMode && (
            <ModeMaintenanceBanner message={runtime.maintenanceBannerMessage} />
          )}

          {runtime.visibleModes.length > 0 && (
            <SetupModeSelector
              modes={runtime.visibleModes}
              selectedModeId={activeModeId}
              isHost={isHost}
              accent="rose"
              onSelect={(id) => {
                sound.select();
                void patchGameState('modeId', id);
              }}
            />
          )}

          {/* AKTİF CİHAZ MODÜLLERİ ÖZETİ (Modüllerden biri bakımda/gizliyse göster) */}
          {hasRestrictedModules && runtime.visibleModules.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                🔌 Cihaz Modül Havuzu ({activeModuleTypes.length}/{runtime.allModules.length} aktif)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {runtime.visibleModules.map((mod) => {
                  const isMaint = mod.status === 'maintenance';
                  const isComingSoon = mod.status === 'coming_soon';
                  return (
                    <span
                      key={mod.id}
                      title={
                        isMaint
                          ? mod.maintenanceMessage
                          : isComingSoon
                          ? mod.comingSoonMessage
                          : mod.description
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                        isMaint
                          ? 'bg-amber-500/12 border-amber-400/50 text-amber-800 dark:text-amber-200'
                          : isComingSoon
                          ? 'bg-violet-500/12 border-violet-400/50 text-violet-800 dark:text-violet-200'
                          : mod.isDraftPreview
                          ? 'bg-indigo-500/12 border-indigo-400/50 text-indigo-700 dark:text-indigo-300'
                          : 'bg-emerald-500/12 border-emerald-400/40 text-emerald-800 dark:text-emerald-200'
                      }`}
                    >
                      <span>{mod.icon}</span>
                      <span>{mod.label}</span>
                      {isMaint && <span className="text-[10px]">• Bakımda</span>}
                      {isComingSoon && <span className="text-[10px]">• 🚀 Yakında</span>}
                      {mod.isDraftPreview && !isComingSoon && (
                        <span className="text-[10px]">• 👁️ Taslak</span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* SESLİ SOHBET HATIRLATMASI */}
          {appConfig.features.voiceChatEnabled && voiceActiveCount < players.length && (
            <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-500/12 border border-indigo-300/70 dark:border-indigo-400/35 text-xs font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
              <span className="text-base shrink-0">🎧</span>
              <span>
                Bu oyun iletişimle kazanılır — üst menüden <b>Sesli Sohbeti</b> açmanız önerilir!
              </span>
            </div>
          )}

          {/* TEKNİSYEN SEÇİMİ */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                🔧 Teknisyen (Cihazın Başındaki)
              </label>
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                {expertsPlanned > 1
                  ? `${expertsPlanned} Uzman arasında kılavuz sayfaları bölüştürülür`
                  : '1 Uzman tüm aktif modül kılavuzlarını görür'}
              </span>
            </div>

            {allowRolePick ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => {
                    sound.select();
                    void patchGameState('selectedTechnician', 'random');
                  }}
                  className={`px-3.5 py-2 rounded-2xl text-xs font-extrabold border transition ${
                    activeTechPick === 'random'
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-zinc-100/90 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                  } ${isHost ? 'cursor-pointer hover:border-indigo-400' : 'cursor-default'}`}
                >
                  🎲 Rastgele
                </button>
                {players.map((p) => {
                  const selected = activeTechPick === p.uid;
                  return (
                    <button
                      key={p.uid}
                      type="button"
                      disabled={!isHost}
                      onClick={() => {
                        sound.select();
                        void patchGameState('selectedTechnician', p.uid);
                      }}
                      className={`px-3.5 py-2 rounded-2xl text-xs font-extrabold border transition flex items-center gap-1.5 ${
                        selected
                          ? 'bg-amber-500 text-zinc-950 border-amber-500 shadow-sm'
                          : 'bg-zinc-100/90 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                      } ${isHost ? 'cursor-pointer hover:border-amber-400' : 'cursor-default'}`}
                    >
                      <span>{p.avatar || '🎮'}</span>
                      <span>{p.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-indigo-500/12 border border-indigo-400/40 text-xs font-extrabold text-indigo-800 dark:text-indigo-200">
                <span>🎲</span>
                <span>Teknisyen oyun başında otomatik rastgele seçilir</span>
                <LockedOptionBadge />
              </div>
            )}
          </div>

          {/* ZORLUK */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                ⚡ Zorluk Seviyesi
              </label>
              {!(difficultyOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
            </div>
            <div className="flex flex-wrap gap-2">
              {availableDiffs.map((opt) => {
                const selected = activeDifficulty === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!diffEditable}
                    onClick={() => {
                      if (!diffEditable) return;
                      sound.select();
                      void patchGameState('difficulty', opt.id);
                    }}
                    className={`flex-1 min-w-[100px] p-3 rounded-2xl border text-left transition ${
                      selected
                        ? 'bg-indigo-600/15 dark:bg-indigo-500/20 border-indigo-500 ring-2 ring-indigo-500/25'
                        : 'bg-zinc-50 dark:bg-zinc-900/70 border-zinc-200 dark:border-zinc-800'
                    } ${diffEditable ? 'cursor-pointer hover:border-indigo-400' : 'cursor-default'}`}
                  >
                    <div className="text-xs sm:text-sm font-black text-zinc-900 dark:text-white">
                      {opt.label}
                    </div>
                    <div className="text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* MODÜL SAYISI, SÜRE VE HATA HAKKI */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1">
                <label className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  🧩 Modül Sayısı
                </label>
                {!(moduleCountOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {availableModCounts.map((count) => {
                  const selected = activeModCount === count;
                  const exceedsActive =
                    activeModuleTypes.length > 0 && count > activeModuleTypes.length;
                  return (
                    <button
                      key={count}
                      type="button"
                      disabled={!modCountEditable || exceedsActive}
                      onClick={() => {
                        if (!modCountEditable || exceedsActive) return;
                        sound.select();
                        void patchGameState('moduleCount', count);
                      }}
                      className={`flex-1 min-w-[44px] py-2.5 px-2 rounded-xl border font-mono text-sm font-black transition ${
                        exceedsActive
                          ? 'opacity-40 bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-400 cursor-not-allowed'
                          : selected
                          ? 'bg-emerald-500 text-zinc-950 border-emerald-500 shadow-xs'
                          : 'bg-zinc-50 dark:bg-zinc-900/70 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                      } ${modCountEditable && !exceedsActive ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      {count}
                    </button>
                  );
                })}
              </div>
              {isModuleCountClamped && (
                <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                  ⚠️ Şu an {activeModuleTypes.length} modül aktif olduğu için görev{' '}
                  {activeModuleTypes.length} modülle başlayacak.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1">
                <label className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  ⏱️ Süre
                </label>
                {!(timeLimitOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {availableTimes.map((sec) => {
                  const selected = activeTime === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      disabled={!timeEditable}
                      onClick={() => {
                        if (!timeEditable) return;
                        sound.select();
                        void patchGameState('timeLimitSec', sec);
                      }}
                      className={`flex-1 min-w-[54px] py-2.5 px-2 rounded-xl border font-mono text-xs sm:text-sm font-black transition ${
                        selected
                          ? 'bg-amber-500 text-zinc-950 border-amber-500 shadow-xs'
                          : 'bg-zinc-50 dark:bg-zinc-900/70 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                      } ${timeEditable ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      {formatOpTimeLabel(sec)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-1">
                <label className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  ❌ Hata Hakkı
                </label>
                {!(maxStrikesOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {availableStrikes.map((st) => {
                  const selected = activeMaxStrikes === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={!strikeEditable}
                      onClick={() => {
                        if (!strikeEditable) return;
                        sound.select();
                        void patchGameState('maxStrikes', st);
                      }}
                      className={`flex-1 min-w-[58px] py-2.5 px-2 rounded-xl border font-mono text-sm font-black transition ${
                        selected
                          ? 'bg-rose-500 text-white border-rose-500 shadow-xs'
                          : 'bg-zinc-50 dark:bg-zinc-900/70 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                      } ${strikeEditable ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      {st} Hak
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {players.length < 2 && (
            <div className="p-3 rounded-2xl bg-amber-500/12 border border-amber-400/45 text-xs font-bold text-amber-900 dark:text-amber-200">
              ⚠️ Operasyon: Sıfır en az 2 oyuncuyla oynanır (1 Teknisyen + en az 1 Uzman).
            </div>
          )}

          {startError && (
            <div className="p-3.5 rounded-2xl bg-rose-500/12 border border-rose-400/50 text-xs font-bold text-rose-800 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2 animate-shake">
              <span className="min-w-0 flex-1">❌ {startError}</span>
              {isHost && (
                <button
                  type="button"
                  disabled={starting}
                  onClick={() => void handleStartMission()}
                  className="px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold cursor-pointer shrink-0"
                >
                  🔄 Tekrar Dene
                </button>
              )}
            </div>
          )}

          {starting && (
            <div className="p-3.5 rounded-2xl bg-indigo-500/12 border border-indigo-400/40 text-xs font-bold text-indigo-800 dark:text-indigo-200 flex items-center justify-center gap-2 animate-pulse">
              <span>⚙️</span>
              <span>Cihaz ve kılavuzlar hazırlanıyor...</span>
            </div>
          )}

          {isHost ? (
            <button
              type="button"
              disabled={starting || players.length < 2 || !runtime.hasPlayableMode}
              onClick={() => void handleStartMission()}
              className="w-full py-3.5 px-6 rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white font-display font-extrabold text-base tracking-wide shadow-[0_4px_0_#881337] bento-press transition cursor-pointer"
            >
              {starting ? '⏳ Cihaz ve kılavuzlar hazırlanıyor...' : '💣 Operasyonu Başlat'}
            </button>
          ) : (
            <div className="p-3.5 rounded-2xl bg-zinc-100/90 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 text-center text-xs font-bold text-zinc-600 dark:text-zinc-300">
              ⏳ Oda kurucusu operasyonu başlatmak üzere...
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. AKTİF OPERASYON EKRANI (`phase === 'playing'`)
  // =========================================================================
  if (gs.phase === 'playing') {
    const moduleStates = gs.moduleStates || [];
    const solvedCount = moduleStates.filter((m) => m.solved).length;
    const totalModules = moduleStates.length || gs.moduleCount || 4;
    const strikes = gs.strikes || 0;
    const maxStrikes = gs.maxStrikes || 3;
    const isUrgent = remainingSec <= 30;
    const isCritical = remainingSec <= 10;
    const isMyRoleTechnician =
      secret?.role === 'technician' && secret.matchId === gs.matchId;
    const isMyRoleExpert =
      secret?.role === 'expert' && secret.matchId === gs.matchId;
    const expertsCount = Math.max(1, players.length - 1);

    const techDisplayName = technicianPlayer
      ? `${technicianPlayer.avatar || '🔧'} ${technicianPlayer.name}`
      : 'Ayrıldı';

    return (
      <div
        className={`space-y-4 animate-fade-in-up ${
          strikeAlert ? 'animate-shake' : ''
        }`}
      >
        {/* ORTAK TAKTİK ÜST HUD (Herkes görür: Geri Sayım + Hata Işıkları + İlerleme) */}
        <div
          className={`rounded-3xl border p-4 sm:p-5 shadow-lg transition-colors ${
            strikeAlert
              ? 'bg-rose-500/20 border-rose-500'
              : isCritical
              ? 'bg-rose-950/90 border-rose-500/80 text-white'
              : 'bg-zinc-950 dark:bg-[#111116] border-zinc-800 text-white'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`px-4 py-2 rounded-2xl border-2 font-mono text-2xl sm:text-3xl font-black tracking-widest shadow-inner ${
                  isCritical
                    ? 'bg-rose-600/30 border-rose-400 text-rose-200 animate-pulse'
                    : isUrgent
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-300'
                    : 'bg-black/60 border-zinc-700 text-emerald-400'
                }`}
              >
                {formattedTimer}
              </div>

              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-zinc-400">
                  <span>
                    {isMyRoleTechnician
                      ? '🔧 Teknisyen (Cihaz Sende)'
                      : isMyRoleExpert
                      ? '📘 Uzman (Özel Kılavuz)'
                      : '🍿 Seyirci'}
                  </span>
                  {gs.manualRevision && (
                    <span className="px-1.5 py-0.2 rounded bg-white/10 text-amber-300 font-mono text-[10px]">
                      Rev. {gs.manualRevision}
                    </span>
                  )}
                </div>
                <div className="text-xs font-bold text-zinc-200">
                  Çözülen:{' '}
                  <span className="font-mono text-emerald-400 font-black">
                    {solvedCount}/{totalModules}
                  </span>{' '}
                  modül
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-400">
                Hata:
              </span>
              <div className="flex items-center gap-1.5">
                {Array.from({ length: maxStrikes }).map((_, idx) => {
                  const lit = idx < strikes;
                  return (
                    <span
                      key={idx}
                      aria-label={lit ? 'Hata ışığı yanıyor' : 'Hata hakkı boş'}
                      className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center text-xs font-black transition ${
                        lit
                          ? 'bg-rose-600 border-rose-300 text-white shadow-[0_0_14px_rgba(244,63,94,0.9)]'
                          : 'bg-zinc-900 border-zinc-700 text-zinc-600'
                      }`}
                    >
                      ✕
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-3 h-2 rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
              style={{ width: `${(solvedCount / Math.max(1, totalModules)) * 100}%` }}
            />
          </div>

          {gs.lastEvent?.text && (
            <div
              className={`mt-2.5 text-xs font-bold px-3 py-1.5 rounded-xl border ${
                gs.lastEvent.kind === 'strike'
                  ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                  : gs.lastEvent.kind === 'solve'
                  ? 'bg-emerald-500/18 border-emerald-500/45 text-emerald-200'
                  : gs.lastEvent.kind === 'takeover'
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-white/5 border-white/10 text-zinc-300'
              }`}
            >
              {gs.lastEvent.text}
            </div>
          )}
        </div>

        {/* TEKNİSYEN DÜŞTÜ / AYRILDI — CİHAZI DEVRAL KURTARMA BANDI */}
        {technicianDisconnected && !isSpectator && (
          <div className="p-4 rounded-2xl bg-amber-100/95 dark:bg-amber-500/18 border-2 border-amber-500/70 text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3 animate-pop-in">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="text-sm font-black">⚠️ Teknisyen bağlantısı koptu!</div>
              <p className="text-xs font-medium opacity-90">
                Operasyon kilitlenmesin: cihazı tek tıkla devralıp kalan modüllerden devam edebilirsin.
              </p>
            </div>
            <button
              type="button"
              disabled={takingOver}
              onClick={() => {
                sound.select();
                if (isHost) {
                  void executeDeviceTakeover(uid);
                } else {
                  void patchGameState('takeoverRequestUid', uid);
                }
              }}
              className="px-4 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-display font-extrabold text-xs shadow-[0_3px_0_#92400e] bento-press transition cursor-pointer shrink-0"
            >
              {takingOver
                ? 'Devralınıyor...'
                : gs.takeoverRequestUid === uid
                ? '⏳ Devralma işleniyor...'
                : '🔧 Cihazı Devral'}
            </button>
          </div>
        )}

        {/* UZMAN AYRILDI / SAHİPSİZ KILAVUZ KURTARMA BANDI */}
        {!technicianDisconnected &&
          orphanedUnsolvedTypes.length > 0 &&
          connectedExpertUids.length > 0 &&
          !isSpectator && (
            <div className="p-4 rounded-2xl bg-amber-100/95 dark:bg-amber-500/18 border-2 border-amber-500/70 text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3 animate-pop-in">
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="text-sm font-black">
                  ⚠️ Bir uzman ayrıldı — sahipsiz kalan kılavuzlar var!
                </div>
                <p className="text-xs font-medium opacity-90">
                  Sahipsiz modüller:{' '}
                  <b>
                    {orphanedUnsolvedTypes
                      .map((t) => `${MODULE_META[t].icon} ${MODULE_META[t].title}`)
                      .join(', ')}
                  </b>
                  . Kalan uzmanlara otomatik aktarılıyor.
                </p>
              </div>
              {isHost && (
                <button
                  type="button"
                  disabled={redistributing}
                  onClick={() => {
                    sound.select();
                    void executeOrphanRedistribution();
                  }}
                  className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-display font-extrabold text-xs shadow-[0_3px_0_#92400e] bento-press transition cursor-pointer shrink-0"
                >
                  {redistributing ? 'Dağıtılıyor...' : '📋 Sahipsiz Kılavuzları Dağıt'}
                </button>
              )}
            </div>
          )}

        {/* BAĞLANTI / SUNUCU SENKRONİZASYON DURUMU & YENİDEN DENEME BANDI */}
        {(isBrowserOffline || roomSyncMeta?.fromCache) && (
          <div className="p-3.5 rounded-2xl bg-amber-100/95 dark:bg-amber-500/18 border-2 border-amber-500/70 text-amber-950 dark:text-amber-100 text-xs font-extrabold flex items-center gap-2 animate-pulse">
            <span className="text-base shrink-0">📡</span>
            <span>
              Bağlantı kesildi veya önbellekten okunuyor — yeniden bağlanınca oda sunucuyla otomatik senkronize olacak.
            </span>
          </div>
        )}

        {savingFinish && (
          <div className="p-4 rounded-2xl bg-indigo-100/95 dark:bg-indigo-500/20 border-2 border-indigo-400/70 text-indigo-950 dark:text-indigo-100 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2.5 animate-pulse">
            <span className="text-lg">⏳</span>
            <span>Sonuç sunucuya kaydediliyor... Tüm oyuncular aynı anda sonuç ekranına geçecek.</span>
          </div>
        )}

        {commitError && pendingAction && !savingFinish && (
          <div className="p-4 rounded-2xl bg-rose-100/95 dark:bg-rose-500/20 border-2 border-rose-500/70 text-rose-950 dark:text-rose-100 flex flex-wrap items-center justify-between gap-3 animate-shake">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="text-xs sm:text-sm font-black">⚠️ Sunucu Onayı Bekleniyor</div>
              <p className="text-xs font-semibold opacity-95">{commitError}</p>
            </div>
            <button
              type="button"
              disabled={actionLocked || savingFinish}
              onClick={() => {
                sound.select();
                autoRetryCountRef.current = 0;
                void retryPendingAction();
              }}
              className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-display font-extrabold text-xs shadow-[0_3px_0_#881337] bento-press transition cursor-pointer shrink-0"
            >
              🔄 Tekrar Gönder
            </button>
          </div>
        )}

        {/* TEK OYUNCU KALDIYSA KURTARMA UYARISI */}
        {players.length < 2 && isHost && (
          <div className="p-3.5 rounded-2xl bg-rose-100/95 dark:bg-rose-500/15 border border-rose-400/50 text-rose-900 dark:text-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span>Odada yalnızca 1 oyuncu kaldı — istersen operasyonu sonlandırabilirsin.</span>
            <button
              type="button"
              onClick={() =>
                void commitFinish({
                  teamWon: false,
                  failReason: 'abandoned',
                  techModules: secret?.role === 'technician' ? secret.modules : undefined,
                })
              }
              className="px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-extrabold cursor-pointer shrink-0"
            >
              Operasyonu Bitir
            </button>
          </div>
        )}

        {/* ROL EKRANI YÜKLENİYOR VEYA SENKRONİZE EDİLİYOR */}
        {!isSpectator &&
          (secretLoading || !secret || secret.matchId !== gs.matchId) && (
            <div className="p-10 rounded-3xl game-surface border border-zinc-200 dark:border-zinc-800 text-center space-y-2">
              <div className="text-3xl animate-pulse">🔐</div>
              <div className="text-sm font-bold text-zinc-600 dark:text-zinc-300">
                Gizli rol ve dinamik kılavuz senkronize ediliyor...
              </div>
            </div>
          )}

        {/* A) TEKNİSYEN EKRANI — CİHAZ VE ETKİLEŞİMLİ MODÜLLER */}
        {!isSpectator && isMyRoleTechnician && secret.role === 'technician' && (
          <div className="space-y-4">
            <div className="p-4 rounded-3xl bg-white/95 dark:bg-[#16161d]/95 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  🧰 Cihaz Gövde Etiketleri (Uzmanlara Soruldukça Oku)
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/40 text-[10px] font-extrabold">
                  Kılavuz Uzmanlarda
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center">
                  <div className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400">
                    Seri No
                  </div>
                  <div className="font-mono text-sm sm:text-base font-black text-zinc-900 dark:text-white tracking-wider mt-0.5">
                    {secret.device.serial}
                  </div>
                </div>

                <div className="p-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center">
                  <div className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400">
                    Pil Sayısı
                  </div>
                  <div className="font-mono text-sm sm:text-base font-black text-zinc-900 dark:text-white mt-0.5">
                    🔋 {secret.device.batteries} Adet
                  </div>
                </div>

                <div className="p-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center">
                  <div className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400">
                    Gösterge
                  </div>
                  <div className="inline-flex items-center justify-center gap-1.5 font-mono text-sm sm:text-base font-black text-zinc-900 dark:text-white mt-0.5">
                    <span
                      title={secret.device.indicator.lit ? 'Işık Yanıyor' : 'Işık Kapalı'}
                      className={`w-2.5 h-2.5 rounded-full ${
                        secret.device.indicator.lit
                          ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.95)]'
                          : 'bg-zinc-400 dark:bg-zinc-700'
                      }`}
                    />
                    <span>{secret.device.indicator.label}</span>
                  </div>
                  <div className="text-[9px] font-bold text-zinc-500 dark:text-zinc-400">
                    {secret.device.indicator.lit ? 'Işık Yanıyor' : 'Işık Sönük'}
                  </div>
                </div>
              </div>
            </div>

            {/* ETKİLEŞİMLİ MODÜL IZGARASI */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {secret.modules.map((mod) => {
                const pubState = moduleStates.find((m) => m.id === mod.id);
                const solved = Boolean(pubState?.solved);
                const widgetKey = `${gs.matchId || 'm'}-${secret.manualRevision || 'r'}-${mod.id}`;

                return (
                  <div
                    key={widgetKey}
                    className={`rounded-3xl border-2 p-4 space-y-3 transition shadow-sm ${
                      solved
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-500/60'
                        : 'bg-white/95 dark:bg-[#16161d]/95 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200/80 dark:border-zinc-800">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-lg shrink-0">{mod.icon}</span>
                        <h3 className="text-sm font-black text-zinc-900 dark:text-white truncate">
                          {mod.title}
                        </h3>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border shrink-0 ${
                          solved
                            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/50'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400/45'
                        }`}
                      >
                        {solved ? '✓ Çözüldü' : '● Aktif'}
                      </span>
                    </div>

                    {mod.type === 'wires' && (
                      <WiresModule
                        module={mod}
                        solved={solved}
                        disabled={actionLocked || savingFinish || Boolean(pendingAction)}
                        onSolve={() => void handleModuleSolve(mod.id)}
                        onStrike={(reason) => void handleModuleStrike(mod.id, reason)}
                      />
                    )}
                    {mod.type === 'keypad' && (
                      <KeypadModule
                        module={mod}
                        solved={solved}
                        disabled={actionLocked || savingFinish || Boolean(pendingAction)}
                        onSolve={() => void handleModuleSolve(mod.id)}
                        onStrike={(reason) => void handleModuleStrike(mod.id, reason)}
                      />
                    )}
                    {mod.type === 'button' && (
                      <ButtonModule
                        module={mod}
                        solved={solved}
                        disabled={actionLocked || savingFinish || Boolean(pendingAction)}
                        formattedTimer={formattedTimer}
                        onSolve={() => void handleModuleSolve(mod.id)}
                        onStrike={(reason) => void handleModuleStrike(mod.id, reason)}
                      />
                    )}
                    {mod.type === 'cipher' && (
                      <CipherModule
                        module={mod}
                        solved={solved}
                        disabled={actionLocked || savingFinish || Boolean(pendingAction)}
                        onSolve={() => void handleModuleSolve(mod.id)}
                        onStrike={(reason) => void handleModuleStrike(mod.id, reason)}
                      />
                    )}
                    {mod.type === 'signal' && (
                      <SignalModule
                        module={mod}
                        solved={solved}
                        disabled={actionLocked || savingFinish || Boolean(pendingAction)}
                        onSolve={() => void handleModuleSolve(mod.id)}
                        onStrike={(reason) => void handleModuleStrike(mod.id, reason)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* B) UZMAN EKRANI — SIKI İZOLASYONLU DİNAMİK KILAVUZ (Yalnızca Atanan Sayfalar) */}
        {!isSpectator && isMyRoleExpert && secret.role === 'expert' && (
          <div className="space-y-3">
            <div className="px-4 py-3 rounded-2xl bg-white/90 dark:bg-[#16161d]/90 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-zinc-700 dark:text-zinc-300">
                🔧 Cihaz Başındaki Teknisyen:{' '}
                <b className="text-zinc-900 dark:text-white">{techDisplayName}</b>
              </span>
              <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                {solvedCount} / {totalModules} Modül Çözüldü
              </span>
            </div>

            <ExpertManualView
              key={`${gs.matchId || 'm'}-${secret.manualRevision || 'r'}`}
              manual={secret.manual}
              assignedModuleTypes={secret.assignedModuleTypes || []}
              activeModuleTypes={moduleStates.map((m) => m.type)}
              expertAssignments={gs.expertAssignments || {}}
              playersByUid={room.players || {}}
              currentUid={uid}
              totalExpertsCount={expertsCount}
            />
          </div>
        )}

        {/* C) SEYİRCİ GÖRÜNÜMÜ */}
        {isSpectator && (
          <div className="p-6 rounded-3xl game-surface border border-zinc-200 dark:border-zinc-800 text-center space-y-2">
            <div className="text-3xl">🍿</div>
            <h3 className="text-base font-black text-zinc-900 dark:text-white">
              Operasyon Canlı Devam Ediyor
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Teknisyen ({techDisplayName}) cihazı çözüyor, uzmanlar kılavuzdan destek veriyor.
              Şu ana kadar <b>{solvedCount}/{totalModules}</b> modül etkisiz hale getirildi!
            </p>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 3. SONUÇ EKRANI (`phase === 'finished'` — Yalnızca Sunucu Onayı Sonrası Gösterilir)
  // =========================================================================
  if (roomSyncMeta?.hasPendingWrites) {
    return (
      <div className="p-8 sm:p-10 rounded-3xl game-surface border border-indigo-400/50 text-center space-y-3 animate-fade-in-up">
        <div className="text-4xl animate-pulse">⏳</div>
        <h2 className="text-lg sm:text-xl font-black text-zinc-900 dark:text-white">
          Sonuç sunucuya kaydediliyor...
        </h2>
        <p className="text-xs sm:text-sm font-semibold text-zinc-600 dark:text-zinc-400">
          Oda doğrulaması tamamlandığında herkes aynı anda sonuç ekranına geçecek.
        </p>
      </div>
    );
  }

  const teamWon = Boolean(gs.teamWon);
  const finalModules = gs.finalModules || [];
  const grade = gs.teamGrade || (teamWon ? 'A' : 'F');
  const gradeColorClass =
    grade === 'S'
      ? 'from-amber-300 via-yellow-400 to-orange-500 text-zinc-950 border-amber-300'
      : grade === 'A'
      ? 'from-emerald-400 to-teal-500 text-zinc-950 border-emerald-300'
      : grade === 'B'
      ? 'from-sky-400 to-indigo-500 text-white border-sky-300'
      : grade === 'C'
      ? 'from-violet-400 to-fuchsia-500 text-white border-violet-300'
      : 'from-rose-600 to-red-700 text-white border-rose-400';

  return (
    <div className="space-y-5 animate-fade-in-up">
      <div
        className={`rounded-3xl border-2 p-5 sm:p-6 space-y-4 ${
          teamWon
            ? 'bg-gradient-to-br from-emerald-500/12 via-white/95 to-amber-500/10 dark:from-emerald-950/40 dark:via-[#141418] dark:to-amber-950/30 border-emerald-500/50'
            : 'bg-gradient-to-br from-rose-500/12 via-white/95 to-zinc-100/90 dark:from-rose-950/40 dark:via-[#141418] dark:to-zinc-900 border-rose-500/50'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider ${
                  teamWon
                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                }`}
              >
                {teamWon ? '🎉 Görev Tamamlandı' : '💥 Cihaz Patladı'}
              </span>
              {gs.manualRevision && (
                <span className="px-2 py-0.5 rounded-full bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-mono text-[10px] font-bold">
                  Kılavuz Rev. {gs.manualRevision}
                </span>
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-zinc-900 dark:text-white">
              {teamWon ? '🎉 Operasyon Başarılı!' : '💥 Operasyon Başarısız!'}
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-zinc-600 dark:text-zinc-300">
              {gs.teamGradeLabel ||
                (teamWon
                  ? 'Ekip cihazı başarıyla çözdü!'
                  : 'Bir sonraki denemede hesap kapanır!')}
            </p>
          </div>

          <div
            className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 bg-gradient-to-br flex flex-col items-center justify-center shadow-lg shrink-0 ${gradeColorClass}`}
          >
            <span className="text-[10px] font-extrabold uppercase opacity-80">Derece</span>
            <span className="text-3xl sm:text-4xl font-black font-mono leading-none">
              {grade}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="p-2.5 rounded-2xl bg-white/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800">
            <div className="text-[10px] font-bold uppercase text-zinc-500">Kalan Süre</div>
            <div className="font-mono text-sm sm:text-base font-black text-zinc-900 dark:text-white mt-0.5">
              {formatClock(gs.remainingSecAtFinish || 0)}
            </div>
          </div>
          <div className="p-2.5 rounded-2xl bg-white/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800">
            <div className="text-[10px] font-bold uppercase text-zinc-500">Hata</div>
            <div className="font-mono text-sm sm:text-base font-black text-zinc-900 dark:text-white mt-0.5">
              {gs.strikes || 0} / {gs.maxStrikes || 3}
            </div>
          </div>
          <div className="p-2.5 rounded-2xl bg-white/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800">
            <div className="text-[10px] font-bold uppercase text-zinc-500">Ekip Puanı</div>
            <div className="font-mono text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
              {gs.teamScore || 0}
            </div>
          </div>
        </div>

        {finalModules.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              🔍 Modül Çözüm Dökümü (Rev. {gs.manualRevision || '—'})
            </div>
            <div className="space-y-1.5">
              {finalModules.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs ${
                    m.solved
                      ? 'bg-emerald-500/10 border-emerald-500/35'
                      : 'bg-rose-500/10 border-rose-500/40'
                  }`}
                >
                  <div className="flex items-center gap-2 font-black text-zinc-900 dark:text-white shrink-0">
                    <span>{m.icon}</span>
                    <span>{m.title}</span>
                    <span
                      className={`px-2 py-0.2 rounded-full text-[10px] font-extrabold ${
                        m.solved
                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {m.solved ? '✓ Çözüldü' : '✕ Kaldı'}
                    </span>
                  </div>
                  <div className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 sm:text-right">
                    {m.solutionText}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="game-surface rounded-3xl border border-zinc-200/90 dark:border-zinc-800/90 p-5 sm:p-6 space-y-5">
        <GamePodium
          title={teamWon ? 'Operasyon Başarılı!' : 'Operasyon Başarısız!'}
          subtitle={
            gs.outcome?.summaryLabel ||
            (teamWon
              ? 'Tüm modüller başarıyla etkisiz hale getirildi!'
              : 'Cihaz bu sefer galip geldi.')
          }
          players={players}
          scores={gs.scores || {}}
          outcome={gs.outcome}
          accent={teamWon ? 'emerald' : 'rose'}
          unitLabel="puan"
        />

        {!isMarathonActive && isHost && (
          <div className="space-y-2.5 pt-2">
            {startError && (
              <div className="p-3 rounded-2xl bg-rose-500/12 border border-rose-400/50 text-xs font-bold text-rose-800 dark:text-rose-200">
                ❌ {startError}
              </div>
            )}
            {starting && (
              <div className="p-3 rounded-2xl bg-indigo-500/12 border border-indigo-400/40 text-xs font-bold text-indigo-800 dark:text-indigo-200 text-center animate-pulse">
                ⚙️ Yeni cihaz ve kılavuzlar hazırlanıyor...
              </div>
            )}
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={starting || players.length < 2}
                onClick={() => void handleStartMission()}
                className="flex-1 min-w-[160px] py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
              >
                {starting
                  ? '⏳ Hazırlanıyor...'
                  : '🔄 Yeni Operasyon (Yeni Kılavuz)'}
              </button>
              <button
                type="button"
                disabled={starting}
                onClick={() => void handleBackToSetup()}
                className="py-3 px-4 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-45 text-zinc-900 dark:text-white font-display font-extrabold text-sm transition cursor-pointer"
              >
                ⚙️ Ayarları Değiştir
              </button>
              <button
                type="button"
                disabled={starting}
                onClick={() => {
                  sound.swoosh();
                  void updateRoomStatus('LOBBY');
                }}
                className="py-3 px-4 rounded-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white font-display font-extrabold text-sm transition cursor-pointer"
              >
                ← Lobiye Dön
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
