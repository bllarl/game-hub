import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatedScoreBadge, GamePodium } from '../../core/components/GameUI';
import { getMuted, setMuted, sound } from '../../core/sound';
import { getNumParam } from '../../core/configSchema';
import { useAppConfig, useGameRuntimeConfig } from '../../core/useAppConfig';
import {
  LockedOptionBadge,
  ModeMaintenanceBanner,
  SetupModeSelector,
} from '../../core/components/GameSetupHelpers';
import type { GameComponentProps } from '../../core/types';
import { usePrivateSecret } from '../../core/usePrivateSecret';

type CodeBreakerMode = 'race' | 'duel';

interface PegDef {
  id: number;
  name: string;
  shortLabel: string;
  emoji: string;
  shape: string;
  tokenClass: string;
  ringClass: string;
}

const CODE_PEGS: PegDef[] = [
  {
    id: 0,
    name: 'Kırmızı Daire',
    shortLabel: 'Daire',
    emoji: '🔴',
    shape: '●',
    tokenClass: 'bg-rose-500 border-rose-700 text-white shadow-[0_3px_0_#9f1239]',
    ringClass: 'ring-rose-400/60',
  },
  {
    id: 1,
    name: 'Mavi Kare',
    shortLabel: 'Kare',
    emoji: '🔵',
    shape: '■',
    tokenClass: 'bg-sky-500 border-sky-700 text-white shadow-[0_3px_0_#0369a1]',
    ringClass: 'ring-sky-400/60',
  },
  {
    id: 2,
    name: 'Yeşil Üçgen',
    shortLabel: 'Üçgen',
    emoji: '🟢',
    shape: '▲',
    tokenClass: 'bg-emerald-500 border-emerald-700 text-zinc-950 shadow-[0_3px_0_#047857]',
    ringClass: 'ring-emerald-400/60',
  },
  {
    id: 3,
    name: 'Sarı Yıldız',
    shortLabel: 'Yıldız',
    emoji: '🟡',
    shape: '★',
    tokenClass: 'bg-amber-400 border-amber-600 text-zinc-950 shadow-[0_3px_0_#b45309]',
    ringClass: 'ring-amber-300/70',
  },
  {
    id: 4,
    name: 'Mor Elmas',
    shortLabel: 'Elmas',
    emoji: '🟣',
    shape: '◆',
    tokenClass: 'bg-violet-500 border-violet-700 text-white shadow-[0_3px_0_#5b21b6]',
    ringClass: 'ring-violet-400/60',
  },
  {
    id: 5,
    name: 'Turuncu Altıgen',
    shortLabel: 'Altıgen',
    emoji: '🟠',
    shape: '⬡',
    tokenClass: 'bg-orange-500 border-orange-700 text-zinc-950 shadow-[0_3px_0_#c2410c]',
    ringClass: 'ring-orange-400/60',
  },
];

const DEFAULT_ROUND_DURATION_SEC = 180;
const DUEL_SETTING_DURATION_SEC = 60;

function normalizeRoundDurationSec(raw: unknown, fallback = DEFAULT_ROUND_DURATION_SEC): number {
  const n = Math.round(Number(raw));
  if (Number.isFinite(n) && n >= 60 && n <= 420) return n;
  return fallback;
}

function formatDurationChip(sec: number): string {
  return sec % 60 === 0 ? `${sec / 60} dk` : `${sec} sn`;
}

function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

interface PlayerCodeProgress {
  attemptsCount: number;
  bestExact: number;
  bestMisplaced: number;
  status: 'playing' | 'cracked' | 'failed';
  finishedAt: number;
  elapsedSec?: number;
}

interface DuelTurnSummary {
  turnIndex: number;
  setterUid: string;
  solverUid: string;
  cracked: boolean;
  attemptsCount: number;
  bestExact: number;
  bestMisplaced: number;
  elapsedSec: number;
  revealedCode: number[];
}

interface CodeBreakerSecret {
  roundId: string;
  targetCode: number[];
  mode: CodeBreakerMode;
  setterUid?: string;
}

interface LocalAttempt {
  guess: number[];
  exact: number;
  misplaced: number;
}

interface ScoreBreakdown {
  base: number;
  remainingBonus: number;
  speedBonus: number;
  firstCrackBonus: number;
  partialBonus: number;
  total: number;
  cracked: boolean;
  attemptsCount: number;
  elapsedSec: number;
  bestExact: number;
  bestMisplaced: number;
}

interface CodeBreakerState {
  phase: 'setup' | 'setting' | 'playing' | 'turn_reveal' | 'finished';
  mode: CodeBreakerMode;
  codeLength: 4 | 5;
  allowRepeats: boolean;
  maxAttempts: number;
  roundDurationSec: number;
  roundId: string;
  roundStartedAt: number;
  roundEndsAt: number;
  duelOrder: string[];
  duelTurn: number;
  progress: Record<string, PlayerCodeProgress>;
  turnSummaries: DuelTurnSummary[];
  revealedCode: number[];
  scores: Record<string, number>;
  scoreBreakdowns: Record<string, ScoreBreakdown>;
  winnerUid?: string;
  firstCrackerUid?: string;
  finishReason?: string;
  briefingPassed?: boolean;
}

const DEFAULT_STATE: CodeBreakerState = {
  phase: 'setup',
  mode: 'race',
  codeLength: 4,
  allowRepeats: false,
  maxAttempts: 8,
  roundDurationSec: DEFAULT_ROUND_DURATION_SEC,
  roundId: '',
  roundStartedAt: 0,
  roundEndsAt: 0,
  duelOrder: [],
  duelTurn: 0,
  progress: {},
  turnSummaries: [],
  revealedCode: [],
  scores: {},
  scoreBreakdowns: {},
  winnerUid: '',
  firstCrackerUid: '',
  finishReason: '',
};

function generateSecretCode(codeLength: number, allowRepeats: boolean): number[] {
  const pool = CODE_PEGS.map((p) => p.id);
  const code: number[] = [];

  if (allowRepeats) {
    for (let i = 0; i < codeLength; i++) {
      code.push(pool[Math.floor(Math.random() * pool.length)]);
    }
    return code;
  }

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, codeLength);
}

function evaluateGuess(
  secret: number[],
  guess: number[]
): { exact: number; misplaced: number } {
  let exact = 0;
  const secretRest: number[] = [];
  const guessRest: number[] = [];

  for (let i = 0; i < secret.length; i++) {
    if (guess[i] === secret[i]) {
      exact += 1;
    } else {
      secretRest.push(secret[i]);
      guessRest.push(guess[i]);
    }
  }

  const counts = new Map<number, number>();
  secretRest.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));

  let misplaced = 0;
  guessRest.forEach((v) => {
    const avail = counts.get(v) || 0;
    if (avail > 0) {
      misplaced += 1;
      counts.set(v, avail - 1);
    }
  });

  return { exact, misplaced };
}

function getHitQualityScore(exact: number, misplaced: number): number {
  return exact * 3 + misplaced;
}

function isBetterHit(
  exactA: number,
  misplacedA: number,
  exactB: number,
  misplacedB: number
): boolean {
  const scoreA = getHitQualityScore(exactA, misplacedA);
  const scoreB = getHitQualityScore(exactB, misplacedB);
  if (scoreA !== scoreB) return scoreA > scoreB;
  if (exactA !== exactB) return exactA > exactB;
  return misplacedA > misplacedB;
}

interface CrackScoreConfig {
  crackBasePoints: number;
  remainingAttemptBonus: number;
  speedBonusMax: number;
  firstCrackBonus: number;
  exactMatchPoints: number;
  colorMatchPoints: number;
}

const DEFAULT_SCORE_CFG: CrackScoreConfig = {
  crackBasePoints: 500,
  remainingAttemptBonus: 50,
  speedBonusMax: 300,
  firstCrackBonus: 50,
  exactMatchPoints: 70,
  colorMatchPoints: 25,
};

function computeCrackBreakdown(params: {
  maxAttempts: number;
  attemptsCount: number;
  elapsedSec: number;
  totalDurationSec: number;
  isFirstCracker: boolean;
  codeLength: number;
  cfg?: CrackScoreConfig;
}): ScoreBreakdown {
  const cfg = params.cfg || DEFAULT_SCORE_CFG;
  const base = cfg.crackBasePoints;
  const remainingAttempts = Math.max(0, params.maxAttempts - params.attemptsCount);
  const remainingBonus = remainingAttempts * cfg.remainingAttemptBonus;
  const safeTotal = Math.max(1, params.totalDurationSec);
  const clampedElapsed = Math.max(0, Math.min(safeTotal, Math.round(params.elapsedSec)));
  const remainingSec = Math.max(0, safeTotal - clampedElapsed);
  const speedBonus =
    cfg.speedBonusMax <= 0
      ? 0
      : Math.round((remainingSec / safeTotal) * cfg.speedBonusMax);
  const firstCrackBonus = params.isFirstCracker ? cfg.firstCrackBonus : 0;

  return {
    base,
    remainingBonus,
    speedBonus,
    firstCrackBonus,
    partialBonus: 0,
    total: base + remainingBonus + speedBonus + firstCrackBonus,
    cracked: true,
    attemptsCount: params.attemptsCount,
    elapsedSec: clampedElapsed,
    bestExact: params.codeLength,
    bestMisplaced: 0,
  };
}

function computePartialBreakdown(params: {
  attemptsCount: number;
  bestExact: number;
  bestMisplaced: number;
  cfg?: CrackScoreConfig;
}): ScoreBreakdown {
  const cfg = params.cfg || DEFAULT_SCORE_CFG;
  if (params.attemptsCount <= 0) {
    return {
      base: 0,
      remainingBonus: 0,
      speedBonus: 0,
      firstCrackBonus: 0,
      partialBonus: 0,
      total: 0,
      cracked: false,
      attemptsCount: 0,
      elapsedSec: 0,
      bestExact: 0,
      bestMisplaced: 0,
    };
  }
  const rawPartial =
    params.bestExact * cfg.exactMatchPoints +
    params.bestMisplaced * cfg.colorMatchPoints;
  const partialCap = Math.max(0, cfg.crackBasePoints - 50);
  const partialBonus = Math.min(rawPartial, partialCap);

  return {
    base: 0,
    remainingBonus: 0,
    speedBonus: 0,
    firstCrackBonus: 0,
    partialBonus,
    total: partialBonus,
    cracked: false,
    attemptsCount: params.attemptsCount,
    elapsedSec: 0,
    bestExact: params.bestExact,
    bestMisplaced: params.bestMisplaced,
  };
}

function getStorageKey(roomCode: string, roundId: string, uid: string): string {
  return `gamehub_cb_${roomCode}_${roundId}_${uid}`;
}

function loadLocalAttempts(roomCode: string, roundId: string, uid: string): LocalAttempt[] {
  if (!roundId) return [];
  try {
    const raw = sessionStorage.getItem(getStorageKey(roomCode, roundId, uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as LocalAttempt[]) : [];
  } catch {
    return [];
  }
}

function saveLocalAttempts(
  roomCode: string,
  roundId: string,
  uid: string,
  attempts: LocalAttempt[]
) {
  if (!roundId) return;
  try {
    sessionStorage.setItem(getStorageKey(roomCode, roundId, uid), JSON.stringify(attempts));
  } catch {
    // sessionStorage kullanılamıyorsa sessizce atla
  }
}

function PegBadge({
  pegId,
  size = 'md',
}: {
  pegId: number;
  size?: 'sm' | 'md' | 'lg';
}) {
  const peg = CODE_PEGS[pegId] || CODE_PEGS[0];
  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-sm rounded-xl'
      : size === 'lg'
      ? 'w-12 h-12 sm:w-14 sm:h-14 text-xl sm:text-2xl rounded-2xl'
      : 'w-10 h-10 sm:w-11 sm:h-11 text-lg rounded-xl';

  return (
    <span
      title={peg.name}
      aria-label={peg.name}
      className={`inline-flex items-center justify-center border-2 font-black select-none shrink-0 ${dims} ${peg.tokenClass}`}
    >
      {peg.shape}
    </span>
  );
}

export function CodeBreaker({
  room,
  uid,
  isHost,
  updateGameState,
  patchGameState,
  updateRoomStatus,
  writePlayerSecrets,
  writePlayerSecret,
  clearPlayerSecrets,
  showDraftModes,
}: GameComponentProps) {
  const { buildGameSnapshot } = useAppConfig();
  const runtimeConfig = useGameRuntimeConfig('code-breaker', room.gameState, {
    showDraftModes,
  });
  const gameParams = runtimeConfig.params;
  const codeLengthOpt = runtimeConfig.getOption<number>('codeLength');
  const maxAttemptsOpt = runtimeConfig.getOption<number>('maxAttempts');
  const roundDurationOpt = runtimeConfig.getOption<number>('roundDurationSec');
  const allowRepeatsOpt = runtimeConfig.getOption<boolean>('allowRepeats');

  const codeLengthOptions = codeLengthOpt?.options || [4, 5];
  const maxAttemptsOptions = maxAttemptsOpt?.options || [8, 10, 12];
  const roundDurationOptions = roundDurationOpt?.options || [120, 180, 240];
  const allowRepeatsOptions = allowRepeatsOpt?.options || [false, true];
  const canEditCodeLength = codeLengthOpt?.allowHostOverride !== false;
  const canEditMaxAttempts = maxAttemptsOpt?.allowHostOverride !== false;
  const canEditRoundDuration = roundDurationOpt?.allowHostOverride !== false;
  const canEditAllowRepeats = allowRepeatsOpt?.allowHostOverride !== false;

  const defaultCodeLength: 4 | 5 = codeLengthOpt?.defaultValue === 5 ? 5 : 4;
  const defaultMaxAttempts = Math.max(
    6,
    Math.min(15, Math.round(Number(maxAttemptsOpt?.defaultValue ?? 8)))
  );
  const defaultRoundDurationSec = normalizeRoundDurationSec(
    roundDurationOpt?.defaultValue,
    DEFAULT_ROUND_DURATION_SEC
  );
  const defaultAllowRepeats = Boolean(allowRepeatsOpt?.defaultValue ?? false);
  const duelSettingDurationSec = getNumParam(
    gameParams,
    'duelSettingDurationSec',
    DUEL_SETTING_DURATION_SEC
  );
  const crackScoreCfg: CrackScoreConfig = {
    crackBasePoints: getNumParam(gameParams, 'crackBasePoints', 500),
    remainingAttemptBonus: getNumParam(gameParams, 'remainingAttemptBonus', 50),
    speedBonusMax: getNumParam(gameParams, 'speedBonusMax', 300),
    firstCrackBonus: getNumParam(gameParams, 'firstCrackBonus', 50),
    exactMatchPoints: getNumParam(gameParams, 'exactMatchPoints', 70),
    colorMatchPoints: getNumParam(gameParams, 'colorMatchPoints', 25),
  };

  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [draft, setDraft] = useState<number[]>([]);
  const [attempts, setAttempts] = useState<LocalAttempt[]>([]);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(defaultRoundDurationSec);
  const [actionError, setActionError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [confirmEarlyFinish, setConfirmEarlyFinish] = useState<boolean>(false);

  const rawState = room.gameState as Partial<CodeBreakerState> | undefined;
  const state: CodeBreakerState = rawState?.phase
    ? {
        ...DEFAULT_STATE,
        ...(rawState as CodeBreakerState),
        roundDurationSec: normalizeRoundDurationSec(
          rawState.roundDurationSec,
          defaultRoundDurationSec
        ),
      }
    : {
        ...DEFAULT_STATE,
        codeLength: defaultCodeLength,
        allowRepeats: defaultAllowRepeats,
        maxAttempts: defaultMaxAttempts,
        roundDurationSec: defaultRoundDurationSec,
        ...(rawState || {}),
      };

  const isSetupPhase = state.phase === 'setup';
  const rawMode: CodeBreakerMode = state.mode === 'duel' ? 'duel' : 'race';
  const mode: CodeBreakerMode = isSetupPhase
    ? runtimeConfig.isModeSelectable(rawMode)
      ? rawMode
      : runtimeConfig.defaultModeId === 'duel'
      ? 'duel'
      : 'race'
    : rawMode;
  const codeLength: 4 | 5 = isSetupPhase
    ? (codeLengthOpt ? codeLengthOpt.resolve(state.codeLength) : defaultCodeLength) === 5
      ? 5
      : 4
    : state.codeLength === 5
    ? 5
    : 4;
  const allowRepeats = isSetupPhase
    ? Boolean(allowRepeatsOpt ? allowRepeatsOpt.resolve(state.allowRepeats) : defaultAllowRepeats)
    : Boolean(state.allowRepeats);
  const maxAttempts = isSetupPhase
    ? Math.max(
        6,
        Math.min(
          15,
          Math.round(
            Number(maxAttemptsOpt ? maxAttemptsOpt.resolve(state.maxAttempts) : state.maxAttempts) ||
              defaultMaxAttempts
          )
        )
      )
    : Math.max(6, Math.min(15, Math.round(Number(state.maxAttempts) || defaultMaxAttempts)));
  const roundDurationSec = isSetupPhase
    ? normalizeRoundDurationSec(
        roundDurationOpt ? roundDurationOpt.resolve(state.roundDurationSec) : state.roundDurationSec,
        defaultRoundDurationSec
      )
    : normalizeRoundDurationSec(state.roundDurationSec, defaultRoundDurationSec);

  const players = useMemo(() => Object.values(room.players || {}), [room.players]);
  const isActivePlayer = Boolean(room.players?.[uid]);
  const isMarathonActive = room.marathon?.status === 'ACTIVE';

  const { secret, loading: secretLoading } = usePrivateSecret<CodeBreakerSecret>(
    room.roomCode,
    uid
  );

  const hasValidSecret = Boolean(
    secret &&
      secret.roundId === state.roundId &&
      Array.isArray(secret.targetCode) &&
      secret.targetCode.length === codeLength
  );

  const duelSetterUid =
    mode === 'duel' ? state.duelOrder?.[state.duelTurn] || '' : '';
  const duelSolverUid =
    mode === 'duel' ? state.duelOrder?.[1 - state.duelTurn] || '' : '';
  const isDuelSetter = mode === 'duel' && isActivePlayer && uid === duelSetterUid;
  const isDuelSolver = mode === 'duel' && isActivePlayer && uid === duelSolverUid;
  const duelMissingPlayer =
    mode === 'duel' &&
    (state.phase === 'setting' || state.phase === 'playing' || state.phase === 'turn_reveal') &&
    state.duelOrder.length === 2 &&
    (!room.players?.[duelSetterUid] || !room.players?.[duelSolverUid]);

  const myProgress = state.progress?.[uid];
  const isMyRaceDone =
    mode === 'race' &&
    Boolean(myProgress && (myProgress.status === 'cracked' || myProgress.status === 'failed'));

  const busyRef = useRef<boolean>(false);
  const attemptsListRef = useRef<HTMLDivElement | null>(null);
  const autoFinishRef = useRef<string>('');
  const cleanedSecretRoundRef = useRef<string>('');
  const timeoutHandledRef = useRef<string>('');
  const lastTickSecRef = useRef<number>(defaultRoundDurationSec);
  const prevPhaseRef = useRef<string>(state.phase);
  const hostLastSecretRef = useRef<{ roundId: string; targetCode: number[] } | null>(null);
  const setterSecretRef = useRef<{ roundId: string; targetCode: number[] } | null>(null);
  const stateRef = useRef<CodeBreakerState>(state);
  const playersRef = useRef(players);
  const secretRef = useRef<CodeBreakerSecret | null>(secret);

  stateRef.current = state;
  playersRef.current = players;
  secretRef.current = secret;

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  // Yeni tur/faz başladığında yerel taslak ve deneme geçmişini senkronize et
  useEffect(() => {
    setDraft([]);
    setActionError('');
    setSubmitting(false);
    setConfirmEarlyFinish(false);
    busyRef.current = false;

    if (state.phase === 'playing' && state.roundId) {
      setAttempts(loadLocalAttempts(room.roomCode, state.roundId, uid));
    } else if (state.phase === 'setup' || state.phase === 'setting') {
      setAttempts([]);
    }
  }, [state.phase, state.roundId, room.roomCode, uid]);

  // Yeni tahmin eklendiğinde veya sayfaya geri bağlanıldığında tahmin geçmişini otomatik en alta kaydır
  useEffect(() => {
    if (state.phase !== 'playing' || attempts.length === 0) return;
    const rafId = requestAnimationFrame(() => {
      const container = attemptsListRef.current;
      if (!container) return;
      container.scrollTo({
        top: container.scrollHeight,
        behavior: 'smooth',
      });
    });
    return () => cancelAnimationFrame(rafId);
  }, [attempts.length, state.phase, state.roundId]);

  // Canlı geri sayım + geçen süre sayacı ve süre dolumu yönetimi
  const activePhaseDuration =
    state.phase === 'setting' && mode === 'duel'
      ? duelSettingDurationSec
      : roundDurationSec;

  useEffect(() => {
    const isTimedPhase =
      (state.phase === 'playing' || (state.phase === 'setting' && mode === 'duel')) &&
      state.roundEndsAt > 0;

    if (!isTimedPhase) {
      setElapsedSec(0);
      setTimeLeft(activePhaseDuration);
      return;
    }

    lastTickSecRef.current = activePhaseDuration;

    const tick = () => {
      const now = Date.now();
      const elapsed = state.roundStartedAt
        ? Math.max(0, Math.floor((now - state.roundStartedAt) / 1000))
        : 0;
      setElapsedSec(elapsed);

      const remaining = Math.min(
        activePhaseDuration,
        Math.max(0, Math.ceil((state.roundEndsAt - now) / 1000))
      );
      setTimeLeft(remaining);

      if (remaining !== lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        if (remaining > 0 && remaining <= 5) {
          sound.urgentTick();
        }
      }

      if (remaining <= 0 && !duelMissingPlayer) {
        const timeoutKey = `${state.phase}:${state.roundId}:${state.duelTurn}`;
        if (state.phase === 'playing' && mode === 'race') {
          if (isHost && autoFinishRef.current !== state.roundId) {
            autoFinishRef.current = state.roundId;
            void handleFinishRace(true);
          }
        } else if (state.phase === 'setting' && mode === 'duel') {
          if (isHost && timeoutHandledRef.current !== timeoutKey) {
            timeoutHandledRef.current = timeoutKey;
            void handleAutoLockDuelSecretOnTimeout();
          }
        } else if (state.phase === 'playing' && mode === 'duel') {
          const canSolverFinish = isDuelSolver && hasValidSecret;
          const canHostFallbackFinish = isHost && now >= state.roundEndsAt + 2000;
          if ((canSolverFinish || canHostFallbackFinish) && timeoutHandledRef.current !== timeoutKey) {
            timeoutHandledRef.current = timeoutKey;
            void handleFinishDuelTurnOnTimeout();
          }
        }
      }
    };

    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [
    state.phase,
    state.roundStartedAt,
    state.roundEndsAt,
    state.roundId,
    state.duelTurn,
    mode,
    activePhaseDuration,
    isHost,
    isDuelSolver,
    hasValidSecret,
    duelMissingPlayer,
  ]);

  // Faz sonu ses efekti ve host gizli kasa temizliği (misafir şifreyi kırıp bitirse bile)
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;
    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
    if (
      isHost &&
      state.phase === 'finished' &&
      state.roundId &&
      cleanedSecretRoundRef.current !== state.roundId &&
      clearPlayerSecrets
    ) {
      cleanedSecretRoundRef.current = state.roundId;
      void clearPlayerSecrets();
    }
  }, [state.phase, state.roundId, isHost, clearPlayerSecrets]);

  // Ortak Kasa Yarışı: Yalnızca TÜM aktif oyuncular bitirdiğinde (veya süre dolduğunda) sonuçlara geçilir;
  // erken kıran diğer oyuncuların oyununu kesmez!
  const raceCrackedCount = useMemo(() => {
    if (state.phase !== 'playing' || mode !== 'race') return 0;
    return players.filter((p) => state.progress?.[p.uid]?.status === 'cracked').length;
  }, [state.phase, mode, players, state.progress]);

  const raceFinishedCount = useMemo(() => {
    if (state.phase !== 'playing' || mode !== 'race') return 0;
    return players.filter((p) => {
      const prog = state.progress?.[p.uid];
      return prog && (prog.status === 'cracked' || prog.status === 'failed');
    }).length;
  }, [state.phase, mode, players, state.progress]);

  const allRacePlayersFinished = useMemo(() => {
    if (state.phase !== 'playing' || mode !== 'race' || players.length === 0) return false;
    return raceFinishedCount === players.length;
  }, [state.phase, mode, players.length, raceFinishedCount]);

  useEffect(() => {
    if (!isHost || !allRacePlayersFinished || !state.roundId) return;
    if (autoFinishRef.current === state.roundId) return;

    const timer = setTimeout(() => {
      if (autoFinishRef.current === state.roundId) return;
      autoFinishRef.current = state.roundId;
      void handleFinishRace(true);
    }, 450);

    return () => clearTimeout(timer);
  }, [isHost, allRacePlayersFinished, state.roundId]);

  function addPegToDraft(pegId: number) {
    setDraft((prev) => {
      if (prev.length >= codeLength) return prev;
      if (!allowRepeats && prev.includes(pegId)) return prev;
      sound.select();
      return [...prev, pegId];
    });
  }

  function removePegAt(index: number) {
    sound.tick();
    setDraft((prev) => prev.filter((_, i) => i !== index));
  }

  function backspaceDraft() {
    if (draft.length === 0) return;
    sound.tick();
    setDraft((prev) => prev.slice(0, -1));
  }

  function clearDraft() {
    if (draft.length === 0) return;
    sound.tick();
    setDraft([]);
  }

  function buildDuelFinalScores(
    summaries: DuelTurnSummary[],
    activePlayers: typeof players,
    targetMaxAttempts: number,
    targetDurationSec: number,
    targetCodeLen: number
  ): { finalScores: Record<string, number>; breakdowns: Record<string, ScoreBreakdown> } {
    const finalScores: Record<string, number> = {};
    const breakdowns: Record<string, ScoreBreakdown> = {};

    activePlayers.forEach((p) => {
      finalScores[p.uid] = 0;
      breakdowns[p.uid] = computePartialBreakdown({
        attemptsCount: 0,
        bestExact: 0,
        bestMisplaced: 0,
        cfg: crackScoreCfg,
      });
    });

    summaries.forEach((s) => {
      const bd = s.cracked
        ? computeCrackBreakdown({
            maxAttempts: targetMaxAttempts,
            attemptsCount: s.attemptsCount,
            elapsedSec: s.elapsedSec,
            totalDurationSec: targetDurationSec,
            isFirstCracker: false,
            codeLength: targetCodeLen,
            cfg: crackScoreCfg,
          })
        : computePartialBreakdown({
            attemptsCount: s.attemptsCount,
            bestExact: s.bestExact,
            bestMisplaced: s.bestMisplaced,
            cfg: crackScoreCfg,
          });
      finalScores[s.solverUid] = bd.total;
      breakdowns[s.solverUid] = bd;
    });

    return { finalScores, breakdowns };
  }

  async function handleStartGame(overrides?: {
    mode?: CodeBreakerMode;
    codeLength?: 4 | 5;
    allowRepeats?: boolean;
    maxAttempts?: number;
    roundDurationSec?: number;
  }) {
    if (!isHost || busyRef.current) return;
    if (!runtimeConfig.hasPlayableMode) {
      setActionError(runtimeConfig.maintenanceBannerMessage || 'Bu oyun şu an bakımda.');
      return;
    }
    const activePlayers = playersRef.current;
    const requestedMode = overrides?.mode ?? mode;
    const chosenMode: CodeBreakerMode = runtimeConfig.isModeSelectable(requestedMode)
      ? requestedMode
      : runtimeConfig.defaultModeId === 'duel'
      ? 'duel'
      : 'race';
    const chosenLength: 4 | 5 =
      (codeLengthOpt
        ? codeLengthOpt.resolve(overrides?.codeLength ?? codeLength)
        : overrides?.codeLength ?? codeLength) === 5
        ? 5
        : 4;
    const chosenRepeats = Boolean(
      allowRepeatsOpt
        ? allowRepeatsOpt.resolve(overrides?.allowRepeats ?? allowRepeats)
        : overrides?.allowRepeats ?? allowRepeats
    );
    const chosenMaxAttempts = Math.max(
      6,
      Math.min(
        15,
        Math.round(
          Number(
            maxAttemptsOpt
              ? maxAttemptsOpt.resolve(overrides?.maxAttempts ?? maxAttempts)
              : overrides?.maxAttempts ?? maxAttempts
          ) || defaultMaxAttempts
        )
      )
    );
    const chosenDurationSec = normalizeRoundDurationSec(
      roundDurationOpt
        ? roundDurationOpt.resolve(overrides?.roundDurationSec ?? roundDurationSec)
        : overrides?.roundDurationSec ?? roundDurationSec,
      defaultRoundDurationSec
    );

    if (chosenMode === 'duel' && activePlayers.length !== 2) {
      setActionError(
        'Şifre Kur & Çöz düellosu tam 2 oyuncuyla oynanır. Daha kalabalık gruplar için Ortak Kasa Yarışı seç!'
      );
      return;
    }

    busyRef.current = true;
    setActionError('');
    setConfirmEarlyFinish(false);

    try {
      const now = Date.now();
      const roundId = `cb_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const initialScores: Record<string, number> = {};
      const initialProgress: Record<string, PlayerCodeProgress> = {};

      activePlayers.forEach((p) => {
        initialScores[p.uid] = 0;
        initialProgress[p.uid] = {
          attemptsCount: 0,
          bestExact: 0,
          bestMisplaced: 0,
          status: 'playing',
          finishedAt: 0,
        };
      });

      autoFinishRef.current = '';
      timeoutHandledRef.current = '';
      setterSecretRef.current = null;
      sound.swoosh();

      if (chosenMode === 'race') {
        const targetCode = generateSecretCode(chosenLength, chosenRepeats);
        hostLastSecretRef.current = { roundId, targetCode };

        const secretsByUid: Record<string, Record<string, unknown>> = {};
        activePlayers.forEach((p) => {
          secretsByUid[p.uid] = {
            roundId,
            targetCode,
            mode: 'race',
          };
        });

        if (writePlayerSecrets) {
          await writePlayerSecrets(secretsByUid);
        }

        await updateGameState({
          phase: 'playing',
          mode: 'race',
          codeLength: chosenLength,
          allowRepeats: chosenRepeats,
          maxAttempts: chosenMaxAttempts,
          roundDurationSec: chosenDurationSec,
          roundId,
          roundStartedAt: now,
          roundEndsAt: now + chosenDurationSec * 1000,
          duelOrder: [],
          duelTurn: 0,
          progress: initialProgress,
          turnSummaries: [],
          revealedCode: [],
          scores: initialScores,
          scoreBreakdowns: {},
          winnerUid: '',
          firstCrackerUid: '',
          finishReason: '',
          briefingPassed: true,
          configSnapshot: buildGameSnapshot('code-breaker', 'race'),
        });
      } else {
        const duelOrder = [...activePlayers]
          .sort((a, b) => {
            if (a.uid === room.hostId) return -1;
            if (b.uid === room.hostId) return 1;
            return (a.joinedAt || 0) - (b.joinedAt || 0);
          })
          .slice(0, 2)
          .map((p) => p.uid);

        if (clearPlayerSecrets) {
          await clearPlayerSecrets(duelOrder);
        }

        await updateGameState({
          phase: 'setting',
          mode: 'duel',
          codeLength: chosenLength,
          allowRepeats: chosenRepeats,
          maxAttempts: chosenMaxAttempts,
          roundDurationSec: chosenDurationSec,
          roundId,
          roundStartedAt: now,
          roundEndsAt: now + duelSettingDurationSec * 1000,
          duelOrder,
          duelTurn: 0,
          progress: {},
          turnSummaries: [],
          revealedCode: [],
          scores: initialScores,
          scoreBreakdowns: {},
          winnerUid: '',
          firstCrackerUid: '',
          finishReason: '',
          briefingPassed: true,
          configSnapshot: buildGameSnapshot('code-breaker', 'duel'),
        });
      }
    } catch (err) {
      console.error('CodeBreaker start failed:', err);
      setActionError('Oyun başlatılırken bir bağlantı sorunu oldu, tekrar dene.');
    } finally {
      busyRef.current = false;
    }
  }

  async function handleLockDuelSecret() {
    const latest = stateRef.current;
    if (
      latest.phase !== 'setting' ||
      latest.mode !== 'duel' ||
      !isDuelSetter ||
      !duelSolverUid ||
      draft.length !== codeLength ||
      submitting
    ) {
      return;
    }

    if (!allowRepeats && new Set(draft).size !== codeLength) {
      setActionError('Tekrarlı renk kapalı: her hanede farklı bir sembol seçmelisin.');
      return;
    }

    setSubmitting(true);
    setActionError('');

    try {
      const targetCode = [...draft];
      const now = Date.now();

      if (writePlayerSecret) {
        await writePlayerSecret(duelSolverUid, {
          roundId: latest.roundId,
          targetCode,
          mode: 'duel',
          setterUid: uid,
        });
      } else if (writePlayerSecrets && isHost) {
        await writePlayerSecrets({
          [duelSolverUid]: {
            roundId: latest.roundId,
            targetCode,
            mode: 'duel',
            setterUid: uid,
          },
        });
      }

      setterSecretRef.current = { roundId: latest.roundId, targetCode };
      sound.swoosh();
      setDraft([]);

      const solveDurSec = normalizeRoundDurationSec(
        latest.roundDurationSec,
        defaultRoundDurationSec
      );
      await updateGameState({
        ...latest,
        phase: 'playing',
        roundStartedAt: now,
        roundEndsAt: now + solveDurSec * 1000,
        progress: {
          [duelSolverUid]: {
            attemptsCount: 0,
            bestExact: 0,
            bestMisplaced: 0,
            status: 'playing',
            finishedAt: 0,
          },
        },
        revealedCode: [],
      });
    } catch (err) {
      console.error('Duel secret lock failed:', err);
      setActionError('Gizli şifre kaydedilemedi, tekrar dene.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAutoLockDuelSecretOnTimeout() {
    const latest = stateRef.current;
    if (!isHost || latest.phase !== 'setting' || latest.mode !== 'duel' || busyRef.current) {
      return;
    }
    const solverId = latest.duelOrder?.[1 - latest.duelTurn] || '';
    const setterId = latest.duelOrder?.[latest.duelTurn] || '';
    if (!solverId) return;

    busyRef.current = true;
    try {
      const targetLength = latest.codeLength === 5 ? 5 : 4;
      const targetCode = generateSecretCode(targetLength, Boolean(latest.allowRepeats));
      const now = Date.now();

      if (writePlayerSecret) {
        await writePlayerSecret(solverId, {
          roundId: latest.roundId,
          targetCode,
          mode: 'duel',
          setterUid: setterId || uid,
        });
      } else if (writePlayerSecrets) {
        await writePlayerSecrets({
          [solverId]: {
            roundId: latest.roundId,
            targetCode,
            mode: 'duel',
            setterUid: setterId || uid,
          },
        });
      }

      const solveDurSec = normalizeRoundDurationSec(
        latest.roundDurationSec,
        defaultRoundDurationSec
      );
      setterSecretRef.current = { roundId: latest.roundId, targetCode };
      await updateGameState({
        ...latest,
        phase: 'playing',
        roundStartedAt: now,
        roundEndsAt: now + solveDurSec * 1000,
        progress: {
          [solverId]: {
            attemptsCount: 0,
            bestExact: 0,
            bestMisplaced: 0,
            status: 'playing',
            finishedAt: 0,
          },
        },
        revealedCode: [],
      });
    } catch (err) {
      console.error('Auto lock duel secret failed:', err);
      timeoutHandledRef.current = '';
    } finally {
      busyRef.current = false;
    }
  }

  async function handleSubmitGuess() {
    const latest = stateRef.current;
    const latestSecret = secretRef.current;
    if (
      latest.phase !== 'playing' ||
      !latestSecret ||
      latestSecret.roundId !== latest.roundId ||
      !Array.isArray(latestSecret.targetCode) ||
      latestSecret.targetCode.length !== codeLength ||
      draft.length !== codeLength ||
      submitting
    ) {
      return;
    }

    if (!isActivePlayer) return;
    if (mode === 'race' && isMyRaceDone) return;
    if (mode === 'duel' && !isDuelSolver) return;

    if (!allowRepeats && new Set(draft).size !== codeLength) {
      setActionError('Tekrarlı renk kapalı: her hanede farklı bir sembol seçmelisin.');
      return;
    }

    setSubmitting(true);
    setActionError('');

    try {
      const guess = [...draft];
      const { exact, misplaced } = evaluateGuess(latestSecret.targetCode, guess);
      const nextAttempts: LocalAttempt[] = [...attempts, { guess, exact, misplaced }];
      const prevProg = latest.progress?.[uid];
      const attemptsCount = Math.max(nextAttempts.length, (prevProg?.attemptsCount || 0) + 1);

      let bestExact = prevProg?.bestExact || 0;
      let bestMisplaced = prevProg?.bestMisplaced || 0;
      nextAttempts.forEach((a) => {
        if (isBetterHit(a.exact, a.misplaced, bestExact, bestMisplaced)) {
          bestExact = a.exact;
          bestMisplaced = a.misplaced;
        }
      });

      const isCracked = exact === codeLength;
      const isFailed = !isCracked && attemptsCount >= maxAttempts;
      const nextStatus: PlayerCodeProgress['status'] = isCracked
        ? 'cracked'
        : isFailed
        ? 'failed'
        : 'playing';

      const now = Date.now();
      const activeDurSec = normalizeRoundDurationSec(
        latest.roundDurationSec,
        defaultRoundDurationSec
      );
      const roundElapsedSec = latest.roundStartedAt
        ? Math.max(0, Math.min(activeDurSec, Math.round((now - latest.roundStartedAt) / 1000)))
        : 0;
      const progressPayload: PlayerCodeProgress = {
        attemptsCount,
        bestExact,
        bestMisplaced,
        status: nextStatus,
        finishedAt: nextStatus === 'playing' ? 0 : now,
        ...(nextStatus === 'cracked' ? { elapsedSec: roundElapsedSec } : {}),
      };

      if (mode === 'race') {
        // Ortak Kasa Yarışı: Biri şifreyi kırsa bile oyun diğer oyuncular için kesilmez!
        // Yalnızca bu oyuncunun ilerlemesi atomik olarak yazılır; gizli şifre açığa çıkarılmaz.
        await patchGameState(`progress.${uid}`, progressPayload);
      } else {
        // Düello modu: Çözücü şifreyi kırdığında veya hakları bittiğinde tur sonuçlanır
        if (nextStatus === 'playing') {
          await patchGameState(`progress.${uid}`, progressPayload);
        } else {
          const summary: DuelTurnSummary = {
            turnIndex: latest.duelTurn,
            setterUid: duelSetterUid,
            solverUid: uid,
            cracked: isCracked,
            attemptsCount,
            bestExact,
            bestMisplaced,
            elapsedSec: roundElapsedSec,
            revealedCode: [...latestSecret.targetCode],
          };

          const updatedSummaries = [
            ...(latest.turnSummaries || []).filter((t) => t.turnIndex !== latest.duelTurn),
            summary,
          ].sort((a, b) => a.turnIndex - b.turnIndex);

          if (latest.duelTurn === 0) {
            await updateGameState({
              ...latest,
              phase: 'turn_reveal',
              progress: {
                ...latest.progress,
                [uid]: progressPayload,
              },
              turnSummaries: updatedSummaries,
              revealedCode: [...latestSecret.targetCode],
            });
          } else {
            const { finalScores, breakdowns } = buildDuelFinalScores(
              updatedSummaries,
              playersRef.current,
              maxAttempts,
              activeDurSec,
              codeLength
            );
            const sortedWinners = Object.entries(finalScores).sort((a, b) => b[1] - a[1]);
            const topWinnerUid =
              sortedWinners.length > 0 && sortedWinners[0][1] > 0 ? sortedWinners[0][0] : '';

            await updateGameState({
              ...latest,
              phase: 'finished',
              progress: {
                ...latest.progress,
                [uid]: progressPayload,
              },
              turnSummaries: updatedSummaries,
              revealedCode: [...latestSecret.targetCode],
              scores: finalScores,
              scoreBreakdowns: breakdowns,
              winnerUid: topWinnerUid,
              finishReason: isCracked ? 'cracked' : 'all_failed',
            });
          }
        }
      }

      // Firestore senkronu başarılı olduktan sonra yerel geçmişi ve sesi uygula
      setAttempts(nextAttempts);
      saveLocalAttempts(room.roomCode, latest.roundId, uid, nextAttempts);
      setDraft([]);

      if (isCracked) {
        sound.correct(2);
      } else if (isFailed) {
        sound.wrong();
      } else if (exact > 0) {
        sound.correct(0);
      } else {
        sound.select();
      }
    } catch (err) {
      console.error('Submit guess failed:', err);
      setActionError('Tahmin gönderilemedi, tekrar dene.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFinishDuelTurnOnTimeout() {
    const latest = stateRef.current;
    if (latest.phase !== 'playing' || latest.mode !== 'duel' || busyRef.current) return;
    busyRef.current = true;

    try {
      const setterId = latest.duelOrder?.[latest.duelTurn] || '';
      const solverId = latest.duelOrder?.[1 - latest.duelTurn] || '';
      if (!solverId) return;

      const latestSecret = secretRef.current;
      const solverSecretCode =
        latestSecret && latestSecret.roundId === latest.roundId && Array.isArray(latestSecret.targetCode)
          ? [...latestSecret.targetCode]
          : setterSecretRef.current?.roundId === latest.roundId
          ? [...setterSecretRef.current.targetCode]
          : [];

      const solverProg = latest.progress?.[solverId];
      const now = Date.now();
      const solveDurSec = normalizeRoundDurationSec(
        latest.roundDurationSec,
        defaultRoundDurationSec
      );
      const roundElapsedSec = latest.roundStartedAt
        ? Math.max(0, Math.min(solveDurSec, Math.round((now - latest.roundStartedAt) / 1000)))
        : solveDurSec;

      const finalProgress: PlayerCodeProgress = {
        attemptsCount: solverProg?.attemptsCount || 0,
        bestExact: solverProg?.bestExact || 0,
        bestMisplaced: solverProg?.bestMisplaced || 0,
        status: 'failed',
        finishedAt: now,
      };

      const summary: DuelTurnSummary = {
        turnIndex: latest.duelTurn,
        setterUid: setterId,
        solverUid: solverId,
        cracked: false,
        attemptsCount: finalProgress.attemptsCount,
        bestExact: finalProgress.bestExact,
        bestMisplaced: finalProgress.bestMisplaced,
        elapsedSec: roundElapsedSec,
        revealedCode: solverSecretCode,
      };

      const updatedSummaries = [
        ...(latest.turnSummaries || []).filter((t) => t.turnIndex !== latest.duelTurn),
        summary,
      ].sort((a, b) => a.turnIndex - b.turnIndex);

      if (latest.duelTurn === 0) {
        await updateGameState({
          ...latest,
          phase: 'turn_reveal',
          progress: {
            ...latest.progress,
            [solverId]: finalProgress,
          },
          turnSummaries: updatedSummaries,
          revealedCode: solverSecretCode,
        });
      } else {
        const targetMaxAttempts = Math.max(
          6,
          Math.min(15, Math.round(Number(latest.maxAttempts) || defaultMaxAttempts))
        );
        const targetLen = latest.codeLength === 5 ? 5 : 4;
        const { finalScores, breakdowns } = buildDuelFinalScores(
          updatedSummaries,
          playersRef.current,
          targetMaxAttempts,
          solveDurSec,
          targetLen
        );
        const sortedWinners = Object.entries(finalScores).sort((a, b) => b[1] - a[1]);
        const topWinnerUid =
          sortedWinners.length > 0 && sortedWinners[0][1] > 0 ? sortedWinners[0][0] : '';

        await updateGameState({
          ...latest,
          phase: 'finished',
          progress: {
            ...latest.progress,
            [solverId]: finalProgress,
          },
          turnSummaries: updatedSummaries,
          revealedCode: solverSecretCode,
          scores: finalScores,
          scoreBreakdowns: breakdowns,
          winnerUid: topWinnerUid,
          finishReason: 'timeout',
        });
        if (isHost && clearPlayerSecrets) {
          void clearPlayerSecrets();
        }
      }
    } catch (err) {
      console.error('Finish duel turn on timeout failed:', err);
      timeoutHandledRef.current = '';
    } finally {
      busyRef.current = false;
    }
  }

  async function handleAbortDisconnectedDuel() {
    const latest = stateRef.current;
    if (!isHost || latest.mode !== 'duel' || busyRef.current) return;
    busyRef.current = true;
    try {
      const targetMaxAttempts = Math.max(
        6,
        Math.min(15, Math.round(Number(latest.maxAttempts) || defaultMaxAttempts))
      );
      const targetLen = latest.codeLength === 5 ? 5 : 4;
      const solveDurSec = normalizeRoundDurationSec(
        latest.roundDurationSec,
        defaultRoundDurationSec
      );
      const { finalScores, breakdowns } = buildDuelFinalScores(
        latest.turnSummaries || [],
        playersRef.current,
        targetMaxAttempts,
        solveDurSec,
        targetLen
      );
      await updateGameState({
        ...latest,
        phase: 'finished',
        scores: finalScores,
        scoreBreakdowns: breakdowns,
      });
      if (clearPlayerSecrets) {
        void clearPlayerSecrets();
      }
    } catch (err) {
      console.error('Abort disconnected duel failed:', err);
    } finally {
      busyRef.current = false;
    }
  }

  async function handleStartSecondDuelTurn() {
    const latest = stateRef.current;
    if (!isHost || latest.phase !== 'turn_reveal' || latest.mode !== 'duel' || busyRef.current) {
      return;
    }
    busyRef.current = true;
    setActionError('');

    try {
      const now = Date.now();
      const nextRoundId = `cb_${now}_${Math.random().toString(36).slice(2, 7)}`;
      if (clearPlayerSecrets) {
        await clearPlayerSecrets(latest.duelOrder);
      }
      timeoutHandledRef.current = '';
      setterSecretRef.current = null;
      sound.swoosh();

      await updateGameState({
        ...latest,
        phase: 'setting',
        duelTurn: 1,
        roundId: nextRoundId,
        roundStartedAt: now,
        roundEndsAt: now + duelSettingDurationSec * 1000,
        progress: {},
        revealedCode: [],
      });
    } catch (err) {
      console.error('Start second duel turn failed:', err);
      setActionError('İkinci tura geçilemedi, tekrar dene.');
    } finally {
      busyRef.current = false;
    }
  }

  async function handleFinishRace(force = false, reasonOverride?: 'timeout' | 'host_ended') {
    const latest = stateRef.current;
    const activePlayers = playersRef.current;
    const latestSecret = secretRef.current;
    if (!isHost || latest.phase !== 'playing' || latest.mode !== 'race' || busyRef.current) {
      return;
    }

    const allDone =
      activePlayers.length > 0 &&
      activePlayers.every((p) => {
        const prog = latest.progress?.[p.uid];
        return prog && (prog.status === 'cracked' || prog.status === 'failed');
      });
    if (!force && !allDone) return;

    busyRef.current = true;
    autoFinishRef.current = latest.roundId;
    setConfirmEarlyFinish(false);

    try {
      const targetLen = latest.codeLength === 5 ? 5 : 4;
      const targetMaxAttempts = Math.max(
        6,
        Math.min(15, Math.round(Number(latest.maxAttempts) || defaultMaxAttempts))
      );
      const totalDurationSec = normalizeRoundDurationSec(
        latest.roundDurationSec,
        defaultRoundDurationSec
      );
      const revealedCode =
        latestSecret &&
        latestSecret.roundId === latest.roundId &&
        Array.isArray(latestSecret.targetCode) &&
        latestSecret.targetCode.length === targetLen
          ? [...latestSecret.targetCode]
          : hostLastSecretRef.current?.roundId === latest.roundId
          ? [...hostLastSecretRef.current.targetCode]
          : [];

      const crackers = activePlayers
        .filter((p) => latest.progress?.[p.uid]?.status === 'cracked')
        .sort((a, b) => {
          const progA = latest.progress?.[a.uid];
          const progB = latest.progress?.[b.uid];
          const timeDiff = (progA?.finishedAt || 0) - (progB?.finishedAt || 0);
          if (timeDiff !== 0) return timeDiff;
          return (progA?.attemptsCount || 99) - (progB?.attemptsCount || 99);
        });
      const firstCrackerUid = crackers[0]?.uid || '';

      const finalScores: Record<string, number> = {};
      const breakdowns: Record<string, ScoreBreakdown> = {};

      activePlayers.forEach((p) => {
        const prog = latest.progress?.[p.uid];
        if (!prog || prog.attemptsCount === 0) {
          const emptyBd = computePartialBreakdown({
            attemptsCount: 0,
            bestExact: 0,
            bestMisplaced: 0,
            cfg: crackScoreCfg,
          });
          finalScores[p.uid] = 0;
          breakdowns[p.uid] = emptyBd;
          return;
        }

        if (prog.status === 'cracked') {
          const sec =
            typeof prog.elapsedSec === 'number' && Number.isFinite(prog.elapsedSec)
              ? prog.elapsedSec
              : latest.roundStartedAt
              ? Math.max(
                  0,
                  Math.min(
                    totalDurationSec,
                    Math.round(((prog.finishedAt || Date.now()) - latest.roundStartedAt) / 1000)
                  )
                )
              : 0;
          const bd = computeCrackBreakdown({
            maxAttempts: targetMaxAttempts,
            attemptsCount: prog.attemptsCount,
            elapsedSec: sec,
            totalDurationSec,
            isFirstCracker: p.uid === firstCrackerUid,
            codeLength: targetLen,
            cfg: crackScoreCfg,
          });
          finalScores[p.uid] = bd.total;
          breakdowns[p.uid] = bd;
        } else {
          // Şifreyi kıramayanlar en yakın tahminiyle kısmi puan alır (üst sınır kırma taban puanının altında)
          const bd = computePartialBreakdown({
            attemptsCount: prog.attemptsCount,
            bestExact: prog.bestExact,
            bestMisplaced: prog.bestMisplaced,
            cfg: crackScoreCfg,
          });
          finalScores[p.uid] = bd.total;
          breakdowns[p.uid] = bd;
        }
      });

      const sortedByScore = Object.entries(finalScores).sort((a, b) => b[1] - a[1]);
      const topWinnerUid =
        sortedByScore.length > 0 && sortedByScore[0][1] > 0 ? sortedByScore[0][0] : '';

      const resolvedFinishReason = reasonOverride
        ? reasonOverride
        : allDone
        ? crackers.length > 0
          ? 'all_finished'
          : 'all_failed'
        : 'timeout';

      await updateGameState({
        ...latest,
        phase: 'finished',
        revealedCode,
        scores: finalScores,
        scoreBreakdowns: breakdowns,
        winnerUid: topWinnerUid,
        firstCrackerUid,
        finishReason: resolvedFinishReason,
      });

      if (clearPlayerSecrets) {
        void clearPlayerSecrets();
      }
    } catch (err) {
      console.error('Finish race failed:', err);
      autoFinishRef.current = '';
      busyRef.current = false;
    }
  }

  const TopStatusBar = (
    <div className="flex items-center justify-between pb-3.5 mb-5 border-b border-zinc-200 dark:border-zinc-800/90">
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
          Puanın
        </span>
        <AnimatedScoreBadge score={state.scores?.[uid] || 0} accent="indigo" />
      </div>
      <button
        type="button"
        onClick={toggleMute}
        className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200 transition cursor-pointer"
      >
        {muted ? '🔇 Ses Kapalı' : '🔊 Ses Açık'}
      </button>
    </div>
  );

  // --- 1. CANLI KURULUM EKRANI (SETUP) ---
  if (state.phase === 'setup') {
    const duelDisabled = players.length !== 2;

    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center gap-2">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-400">
              Mantık & Kasa Kırma
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
              🔐 Şifre Avcısı
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!isHost && (
              <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-violet-500/15 text-violet-800 dark:text-violet-300 border border-violet-400/35">
                👀 Canlı İzleme
              </span>
            )}
            <button
              type="button"
              onClick={toggleMute}
              className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              {muted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>

        <p className="text-zinc-700 dark:text-zinc-300 text-sm font-medium leading-relaxed">
          Gizli renk & şekil kombinasyonunu ipuçlarından çöz! Her tahmin sonrası{' '}
          <b>🎯 Tam İsabet</b> (doğru renk & yer) ve <b>🔄 Yeri Farklı</b> (doğru renk, yanlış yer)
          sayısını görürsün.
        </p>

        {actionError && (
          <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold animate-shake">
            {actionError}
          </div>
        )}

        {!runtimeConfig.hasPlayableMode && (
          <ModeMaintenanceBanner message={runtimeConfig.maintenanceBannerMessage} />
        )}

        {/* OYUN MODU */}
        {runtimeConfig.visibleModes.length > 0 && (
          <div className="space-y-2">
            <SetupModeSelector
              modes={runtimeConfig.visibleModes}
              selectedModeId={mode}
              isHost={isHost}
              accent="violet"
              onSelect={(nextModeId) => {
                setActionError('');
                sound.select();
                void patchGameState('mode', nextModeId);
              }}
            />
            {mode === 'duel' && duelDisabled && (
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 px-1">
                ⚠️ Şifre Kur & Çöz modu tam 2 oyuncuyla oynanır (odada şu an {players.length} kişi var).
              </p>
            )}
          </div>
        )}

        {/* KOD UZUNLUĞU / TEKRARLI RENK / TAHMİN HAKKI / TUR SÜRESİ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Kod Uzunluğu
              </label>
              {!canEditCodeLength && <LockedOptionBadge />}
            </div>
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, codeLengthOptions.length))}, minmax(0, 1fr))`,
              }}
            >
              {codeLengthOptions.map((len) => {
                const locked = !canEditCodeLength;
                return (
                  <button
                    key={len}
                    type="button"
                    disabled={!isHost || locked}
                    onClick={() => {
                      if (!isHost || locked) return;
                      sound.select();
                      void patchGameState('codeLength', len);
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-xs border transition ${
                      isHost && !locked ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      codeLength === len
                        ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    } ${locked && codeLength !== len ? 'opacity-50' : ''}`}
                  >
                    {len} Hane
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Tekrarlı Renk
              </label>
              {!canEditAllowRepeats && <LockedOptionBadge />}
            </div>
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${Math.min(2, Math.max(1, allowRepeatsOptions.length))}, minmax(0, 1fr))`,
              }}
            >
              {allowRepeatsOptions.map((val) => {
                const locked = !canEditAllowRepeats;
                return (
                  <button
                    key={String(val)}
                    type="button"
                    disabled={!isHost || locked}
                    onClick={() => {
                      if (!isHost || locked) return;
                      sound.select();
                      void patchGameState('allowRepeats', val);
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-xs border transition ${
                      isHost && !locked ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      allowRepeats === val
                        ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    } ${locked && allowRepeats !== val ? 'opacity-50' : ''}`}
                  >
                    {val ? 'Açık' : 'Kapalı'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Tahmin Hakkı
              </label>
              {!canEditMaxAttempts && <LockedOptionBadge />}
            </div>
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, maxAttemptsOptions.length))}, minmax(0, 1fr))`,
              }}
            >
              {maxAttemptsOptions.map((cnt) => {
                const locked = !canEditMaxAttempts;
                return (
                  <button
                    key={cnt}
                    type="button"
                    disabled={!isHost || locked}
                    onClick={() => {
                      if (!isHost || locked) return;
                      sound.select();
                      void patchGameState('maxAttempts', cnt);
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-xs border transition ${
                      isHost && !locked ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      maxAttempts === cnt
                        ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    } ${locked && maxAttempts !== cnt ? 'opacity-50' : ''}`}
                  >
                    {cnt} Hak
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                ⏱️ Tur Süresi
              </label>
              {!canEditRoundDuration && <LockedOptionBadge />}
            </div>
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, roundDurationOptions.length))}, minmax(0, 1fr))`,
              }}
            >
              {roundDurationOptions.map((sec) => {
                const locked = !canEditRoundDuration;
                return (
                  <button
                    key={sec}
                    type="button"
                    disabled={!isHost || locked}
                    onClick={() => {
                      if (!isHost || locked) return;
                      sound.select();
                      void patchGameState('roundDurationSec', sec);
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-xs border transition ${
                      isHost && !locked ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      roundDurationSec === sec
                        ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    } ${locked && roundDurationSec !== sec ? 'opacity-50' : ''}`}
                  >
                    {formatDurationChip(sec)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RENK & ŞEKİL ÖNİZLEME */}
        <div className="p-3.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/70 space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            6 Sembol (Renk + Şekil Erişilebilir)
          </div>
          <div className="flex flex-wrap gap-2">
            {CODE_PEGS.map((p) => (
              <div
                key={p.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-800 dark:text-zinc-200"
              >
                <span className="text-sm">{p.emoji}</span>
                <span className="font-black">{p.shape}</span>
                <span>{p.shortLabel}</span>
              </div>
            ))}
          </div>
        </div>

        {isHost ? (
          <button
            type="button"
            disabled={
              !runtimeConfig.hasPlayableMode ||
              !runtimeConfig.isModeSelectable(mode) ||
              (mode === 'duel' && duelDisabled)
            }
            onClick={() => void handleStartGame()}
            className="w-full py-3.5 rounded-full bg-violet-600 hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-white shadow-[0_4px_0_#4c1d95] bento-press transition cursor-pointer"
          >
            Kasayı Kilitle ve Başla →
          </button>
        ) : (
          <div className="p-3.5 rounded-2xl bg-violet-500/10 border border-violet-400/35 text-center text-xs sm:text-sm font-bold text-violet-900 dark:text-violet-200 animate-pulse">
            👀 Oda kurucusu kasa ayarlarını seçiyor — birazdan başlıyor...
          </div>
        )}
      </div>
    );
  }

  // --- 2. DÜELLO ŞİFRE KURMA FAZI (SETTING) ---
  if (state.phase === 'setting' && mode === 'duel') {
    const setterPlayer = players.find((p) => p.uid === duelSetterUid);
    const solverPlayer = players.find((p) => p.uid === duelSolverUid);
    const settingProgressPct =
      state.roundEndsAt > 0 ? Math.min(100, Math.max(0, (timeLeft / activePhaseDuration) * 100)) : 100;

    return (
      <div className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-3 py-1 rounded-full bg-violet-100 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 font-bold text-xs">
                ⚔️ Düello Turu {state.duelTurn + 1} / 2
              </span>
              <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                {codeLength} Hane • {allowRepeats ? 'Tekrarlı Açık' : 'Tekrarsız'} • {maxAttempts} Hak
              </span>
            </div>
            {state.roundEndsAt > 0 && (
              <span
                className={`font-mono font-extrabold text-xs px-3 py-1 rounded-full border ${
                  timeLeft <= 10
                    ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-500/40 animate-pulse'
                    : 'bg-zinc-100 dark:bg-[#27272a] text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700'
                }`}
              >
                ⏱ {formatCountdown(timeLeft)}
              </span>
            )}
          </div>
          {state.roundEndsAt > 0 && (
            <div className="w-full h-2 bg-zinc-200 dark:bg-[#27272a] rounded-full overflow-hidden p-0.5">
              <div
                className={`h-full rounded-full transition-all duration-300 ease-linear ${
                  timeLeft <= 10
                    ? 'bg-rose-500'
                    : 'bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400'
                }`}
                style={{ width: `${settingProgressPct}%` }}
              />
            </div>
          )}
        </div>

        {duelMissingPlayer && (
          <div className="p-4 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-950 dark:text-amber-200 text-xs sm:text-sm font-bold flex flex-wrap items-center justify-between gap-3">
            <span>⚠️ Düellodaki oyunculardan biri odadan ayrıldı.</span>
            {isHost && (
              <button
                type="button"
                onClick={() => void handleAbortDisconnectedDuel()}
                className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_3px_0_#9a3412] bento-press transition cursor-pointer"
              >
                Maçı Sonuçlandır
              </button>
            )}
          </div>
        )}

        {actionError && (
          <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold animate-shake">
            {actionError}
          </div>
        )}

        {!isActivePlayer ? (
          <div className="p-7 rounded-3xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80 text-center space-y-2.5">
            <div className="text-3xl">🍿</div>
            <h3 className="text-base font-black text-zinc-900 dark:text-white">
              {setterPlayer ? `${setterPlayer.avatar || ''} ${setterPlayer.name}` : 'Kurucu'} gizli şifreyi hazırlıyor
            </h3>
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Seyirci olarak düellonun canlı gidişatını izliyorsun.
            </p>
          </div>
        ) : isDuelSetter ? (
          <div className="space-y-4">
            <div className="p-4 sm:p-5 rounded-3xl bg-violet-50 dark:bg-violet-500/10 border border-violet-300/80 dark:border-violet-400/35 text-center space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                Gizli Şifre Kurma Sırası Sende
              </div>
              <p className="text-sm font-bold text-zinc-800 dark:text-zinc-100">
                {solverPlayer ? `${solverPlayer.avatar || ''} ${solverPlayer.name}` : 'Rakibin'}{' '}
                için {codeLength} haneli zorlu bir şifre belirle!
              </p>
            </div>

            {/* SEÇİLEN HANELER */}
            <div className="p-4 rounded-3xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80 space-y-4">
              <div className="flex items-center justify-center gap-1.5 sm:gap-3">
                {Array.from({ length: codeLength }).map((_, idx) => {
                  const pegId = draft[idx];
                  const isFilled = pegId !== undefined;
                  const isNext = idx === draft.length;

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={!isFilled}
                      onClick={() => removePegAt(idx)}
                      className={`w-11 h-11 sm:w-14 sm:h-14 rounded-2xl border-2 flex items-center justify-center transition ${
                        isFilled
                          ? `${CODE_PEGS[pegId].tokenClass} cursor-pointer bento-press text-lg sm:text-2xl font-black`
                          : isNext
                          ? 'bg-white dark:bg-zinc-900 border-violet-500 border-dashed text-violet-600 dark:text-violet-300 animate-pulse font-black text-sm'
                          : 'bg-zinc-200/70 dark:bg-zinc-900/70 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 font-bold text-sm'
                      }`}
                    >
                      {isFilled ? CODE_PEGS[pegId].shape : idx + 1}
                    </button>
                  );
                })}
              </div>

              {/* 6 SEMBOL SEÇİCİ */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {CODE_PEGS.map((peg) => {
                  const alreadyUsed = !allowRepeats && draft.includes(peg.id);
                  const disabled = draft.length >= codeLength || alreadyUsed;
                  return (
                    <button
                      key={peg.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => addPegToDraft(peg.id)}
                      className={`p-2.5 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 transition bento-press cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${peg.tokenClass}`}
                    >
                      <span className="text-xl leading-none font-black">{peg.shape}</span>
                      <span className="text-[10px] font-extrabold leading-none">
                        {peg.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sound.select();
                      setDraft(generateSecretCode(codeLength, allowRepeats));
                    }}
                    className="px-3.5 py-2 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-extrabold transition cursor-pointer"
                  >
                    🎲 Rastgele
                  </button>
                  <button
                    type="button"
                    onClick={backspaceDraft}
                    disabled={draft.length === 0}
                    className="px-3 py-2 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-40 text-zinc-800 dark:text-zinc-200 text-xs font-extrabold transition cursor-pointer"
                  >
                    ⌫ Sil
                  </button>
                  <button
                    type="button"
                    onClick={clearDraft}
                    disabled={draft.length === 0}
                    className="px-3 py-2 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-40 text-zinc-800 dark:text-zinc-200 text-xs font-extrabold transition cursor-pointer"
                  >
                    Temizle
                  </button>
                </div>

                <button
                  type="button"
                  disabled={draft.length !== codeLength || submitting || duelMissingPlayer}
                  onClick={() => void handleLockDuelSecret()}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
                >
                  {submitting ? 'Kilitleniyor...' : '🔒 Şifreyi Kilitle ve Gönder'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-8 rounded-3xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80 text-center space-y-3">
            <div className="text-4xl animate-bounce">🔐</div>
            <h3 className="text-lg font-black text-zinc-900 dark:text-white">
              {setterPlayer ? `${setterPlayer.avatar || ''} ${setterPlayer.name}` : 'Rakibin'}{' '}
              gizli şifreyi kuruyor...
            </h3>
            <p className="text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-400">
              Şifre kilitlenir kilitlenmez kasa açılacak ve {maxAttempts} hakkınla çözmeye başlayacaksın!
            </p>
          </div>
        )}
      </div>
    );
  }

  // --- 3. AKTİF ÇÖZME EKRANI (PLAYING) ---
  if (state.phase === 'playing') {
    const canSubmitGuess = isActivePlayer && (mode === 'race' ? !isMyRaceDone : isDuelSolver);
    const solverPlayer =
      mode === 'duel' ? players.find((p) => p.uid === duelSolverUid) : undefined;
    const setterPlayer =
      mode === 'duel' ? players.find((p) => p.uid === duelSetterUid) : undefined;

    const usedAttemptsCount = Math.max(attempts.length, myProgress?.attemptsCount || 0);
    const remainingAttempts = Math.max(0, maxAttempts - usedAttemptsCount);
    const activePlayersToTrack =
      mode === 'duel' && solverPlayer ? [solverPlayer] : players;
    const playProgressPct =
      state.roundEndsAt > 0 ? Math.min(100, Math.max(0, (timeLeft / activePhaseDuration) * 100)) : 100;

    return (
      <div className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        {/* ÜST BİLGİ ŞERİDİ & GERİ SAYIM */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-3 py-1 rounded-full bg-violet-100 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 font-bold">
                {mode === 'race'
                  ? '🏁 Ortak Kasa Yarışı'
                  : `⚔️ Düello Turu ${state.duelTurn + 1} / 2`}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700 font-bold text-zinc-700 dark:text-zinc-300">
                {codeLength} Hane • {allowRepeats ? 'Tekrarlı' : 'Tekrarsız'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {canSubmitGuess && (
                <span className="font-mono font-extrabold px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/35">
                  Kalan Hak: {remainingAttempts}/{maxAttempts}
                </span>
              )}
              <span
                className={`font-mono font-extrabold px-3 py-1 rounded-full border ${
                  state.roundEndsAt > 0 && timeLeft <= 15
                    ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-500/40 animate-pulse'
                    : 'bg-zinc-100 dark:bg-[#27272a] text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700'
                }`}
              >
                ⏱ {state.roundEndsAt > 0 ? formatCountdown(timeLeft) : `${elapsedSec}s`}
              </span>
            </div>
          </div>

          {state.roundEndsAt > 0 && (
            <div className="w-full h-2 bg-zinc-200 dark:bg-[#27272a] rounded-full overflow-hidden p-0.5">
              <div
                className={`h-full rounded-full transition-all duration-300 ease-linear ${
                  timeLeft <= 15
                    ? 'bg-rose-500'
                    : 'bg-gradient-to-r from-violet-500 via-cyan-500 to-emerald-400'
                }`}
                style={{ width: `${playProgressPct}%` }}
              />
            </div>
          )}
        </div>

        {mode === 'race' && players.length < 2 && (
          <div className="p-4 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-950 dark:text-amber-200 text-xs sm:text-sm font-bold flex flex-wrap items-center justify-between gap-3">
            <span>⚠️ Odada yarışacak başka aktif rakip kalmadı.</span>
            {isHost && (
              <button
                type="button"
                onClick={() => void handleFinishRace(true)}
                className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_3px_0_#9a3412] bento-press transition cursor-pointer"
              >
                Maçı Sonuçlandır
              </button>
            )}
          </div>
        )}

        {duelMissingPlayer && (
          <div className="p-4 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-950 dark:text-amber-200 text-xs sm:text-sm font-bold flex flex-wrap items-center justify-between gap-3">
            <span>⚠️ Düellodaki oyunculardan biri odadan ayrıldı.</span>
            {isHost && (
              <button
                type="button"
                onClick={() => void handleAbortDisconnectedDuel()}
                className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_3px_0_#9a3412] bento-press transition cursor-pointer"
              >
                Maçı Sonuçlandır
              </button>
            )}
          </div>
        )}

        {actionError && (
          <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold animate-shake">
            {actionError}
          </div>
        )}

        {/* SEYİRCİ / DÜELLO KURUCUSU / AKTİF ÇÖZÜCÜ PANELİ */}
        {!isActivePlayer ? (
          <div className="p-6 rounded-3xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80 text-center space-y-2.5">
            <div className="text-3xl">🍿</div>
            <h3 className="text-base font-black text-zinc-900 dark:text-white">
              Kasa Kırma Yarışı Devam Ediyor!
            </h3>
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Seyirci olarak oyuncuların canlı ilerlemesini aşağıdan takip edebilirsin.
            </p>
          </div>
        ) : mode === 'duel' && isDuelSetter ? (
          <div className="p-6 rounded-3xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80 text-center space-y-3">
            <div className="text-3xl">👀</div>
            <h3 className="text-lg font-black text-zinc-900 dark:text-white">
              {solverPlayer ? `${solverPlayer.avatar || ''} ${solverPlayer.name}` : 'Rakibin'}{' '}
              şifreni çözmeye çalışıyor!
            </h3>
            {(() => {
              const prog = state.progress?.[duelSolverUid];
              return (
                <p className="text-sm font-bold text-violet-700 dark:text-violet-300">
                  {prog && prog.attemptsCount > 0
                    ? `${prog.attemptsCount}. denemede • En iyi: ${prog.bestExact} 🎯 ${prog.bestMisplaced} 🔄`
                    : 'İlk tahmini düşünüyor...'}
                </p>
              );
            })()}
          </div>
        ) : (
          /* AKTİF ÇÖZÜCÜ TAHTASI */
          <div className="space-y-4">
            {mode === 'duel' && setterPlayer && (
              <div className="text-center text-xs font-bold text-zinc-600 dark:text-zinc-400">
                🔐 {setterPlayer.avatar ? `${setterPlayer.avatar} ` : ''}
                {setterPlayer.name} tarafından kurulan şifreyi çözüyorsun!
              </div>
            )}

            {/* TAHMİN GEÇMİŞİ */}
            <div className="p-3.5 sm:p-4 rounded-3xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                <span>Tahmin Geçmişin</span>
                <span>🎯 Tam İsabet • 🔄 Yeri Farklı</span>
              </div>

              {attempts.length === 0 ? (
                <div className="py-5 text-center text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                  Henüz tahmin yapmadın — aşağıdan {codeLength} sembol seçip ilk denemeni gönder!
                </div>
              ) : (
                <div
                  ref={attemptsListRef}
                  className="space-y-2 max-h-[300px] overflow-y-auto pr-1"
                >
                  {attempts.map((row, rowIdx) => {
                    const isWinRow = row.exact === codeLength;
                    return (
                      <div
                        key={rowIdx}
                        className={`p-2.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 min-w-0 animate-fade-in-up ${
                          isWinRow
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-400 dark:border-emerald-500/50'
                            : 'bg-white dark:bg-zinc-900/90 border-zinc-200 dark:border-zinc-800'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                          <span className="w-6 text-center font-mono text-xs font-black text-zinc-500 dark:text-zinc-400 shrink-0">
                            #{rowIdx + 1}
                          </span>
                          <div className="flex items-center gap-1 sm:gap-1.5">
                            {row.guess.map((pegId, i) => (
                              <PegBadge key={i} pegId={pegId} size="sm" />
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 ml-auto shrink-0">
                          {isWinRow ? (
                            <span className="px-3 py-1 rounded-full bg-emerald-500 text-zinc-950 font-black text-xs">
                              🔓 ŞİFRE KIRILDI!
                            </span>
                          ) : row.exact === 0 && row.misplaced === 0 ? (
                            <span className="px-2.5 py-1 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold text-xs">
                              Hiç eşleşme yok
                            </span>
                          ) : (
                            <>
                              <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-300 dark:border-emerald-500/40 text-emerald-900 dark:text-emerald-200 font-mono font-black text-xs">
                                🎯 {row.exact}
                              </span>
                              <span className="px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 font-mono font-black text-xs">
                                🔄 {row.misplaced}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* KULLANICI DURUMU VEYA GİRİŞ PANELİ */}
            {isMyRaceDone ? (
              <div
                className={`p-5 rounded-3xl border-2 text-center space-y-2 animate-pop-in ${
                  myProgress?.status === 'cracked'
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-400 dark:border-emerald-500/50 text-emerald-950 dark:text-emerald-100'
                    : 'bg-amber-50 dark:bg-amber-500/12 border-amber-300 dark:border-amber-500/40 text-amber-950 dark:text-amber-100'
                }`}
              >
                <div className="text-3xl leading-none">
                  {myProgress?.status === 'cracked' ? '🎉' : '🔒'}
                </div>
                <div className="font-black text-base sm:text-lg">
                  {myProgress?.status === 'cracked'
                    ? '🎉 Şifreyi Kırdın! Diğerleri tahmin ediyor...'
                    : '🔒 Tahmin Hakkın Doldu — Diğerleri tahmin ediyor...'}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-extrabold">
                  {myProgress?.status === 'cracked' ? (
                    <>
                      <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 font-mono">
                        ✅ {myProgress.attemptsCount}/{maxAttempts} deneme
                      </span>
                      {typeof myProgress.elapsedSec === 'number' && (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 font-mono">
                          ⏱ {myProgress.elapsedSec} sn
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 font-mono">
                      🎯 En yakın tahminin: {myProgress?.bestExact || 0} tam, {myProgress?.bestMisplaced || 0} renk
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded-full bg-black/5 dark:bg-white/10 font-mono">
                    ⏳ Kalan Ortak Süre: {formatCountdown(timeLeft)}
                  </span>
                </div>
                <p className="text-xs font-semibold opacity-80">
                  {myProgress?.status === 'cracked'
                    ? 'Gizli şifre diğer oyuncular bitirene kadar gizli kalır — aşağıdan canlı ilerlemeyi izleyebilirsin!'
                    : 'Süre bittiğinde veya herkes tamamladığında en yakın tahmininle puanın hesaplanacak.'}
                </p>
              </div>
            ) : !hasValidSecret ? (
              <div className="p-5 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-200 dark:border-zinc-700 text-center text-xs font-bold text-zinc-600 dark:text-zinc-300 animate-pulse">
                {secretLoading
                  ? '🔐 Gizli kasa anahtarı güvenli kasadan yükleniyor...'
                  : '🔐 Gizli kasa hazırlanıyor...'}
              </div>
            ) : (
              <div className="p-3.5 sm:p-4 rounded-3xl bg-white dark:bg-[#1f1f23] border border-zinc-200 dark:border-zinc-700/80 space-y-4 shadow-sm">
                {/* AKTİF TAHMİN SLOTLARI */}
                <div className="flex items-center justify-center gap-1.5 sm:gap-3">
                  {Array.from({ length: codeLength }).map((_, idx) => {
                    const pegId = draft[idx];
                    const isFilled = pegId !== undefined;
                    const isNext = idx === draft.length;

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={!isFilled}
                        onClick={() => removePegAt(idx)}
                        className={`w-11 h-11 sm:w-14 sm:h-14 rounded-2xl border-2 flex items-center justify-center transition ${
                          isFilled
                            ? `${CODE_PEGS[pegId].tokenClass} cursor-pointer bento-press text-lg sm:text-2xl font-black`
                            : isNext
                            ? 'bg-violet-50 dark:bg-violet-500/10 border-violet-500 border-dashed text-violet-600 dark:text-violet-300 animate-pulse font-black text-sm'
                            : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 font-bold text-sm'
                        }`}
                      >
                        {isFilled ? CODE_PEGS[pegId].shape : idx + 1}
                      </button>
                    );
                  })}
                </div>

                {/* 6 RENK + ŞEKİL TUŞLARI */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {CODE_PEGS.map((peg) => {
                    const alreadyUsed = !allowRepeats && draft.includes(peg.id);
                    const disabled = draft.length >= codeLength || alreadyUsed;
                    return (
                      <button
                        key={peg.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => addPegToDraft(peg.id)}
                        className={`relative p-2.5 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 transition bento-press cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${peg.tokenClass}`}
                      >
                        <span className="text-xl leading-none font-black">{peg.shape}</span>
                        <span className="text-[10px] font-extrabold leading-none">
                          {peg.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={backspaceDraft}
                      disabled={draft.length === 0}
                      className="px-3.5 py-2 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-40 text-zinc-800 dark:text-zinc-200 text-xs font-extrabold border border-zinc-300 dark:border-zinc-700 transition cursor-pointer"
                    >
                      ⌫ Sil
                    </button>
                    <button
                      type="button"
                      onClick={clearDraft}
                      disabled={draft.length === 0}
                      className="px-3.5 py-2 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-40 text-zinc-800 dark:text-zinc-200 text-xs font-extrabold border border-zinc-300 dark:border-zinc-700 transition cursor-pointer"
                    >
                      Temizle
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={draft.length !== codeLength || submitting}
                    onClick={() => void handleSubmitGuess()}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-400 disabled:opacity-40 disabled:cursor-not-allowed text-white font-display font-extrabold text-sm shadow-[0_4px_0_#4c1d95] bento-press transition cursor-pointer"
                  >
                    {submitting ? 'Kontrol Ediliyor...' : '🔍 Tahmini Gönder'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* CANLI OYUNCU İLERLEMESİ (GİZLİ TAHMİNLER YOK, YALNIZCA ÖZET) */}
        <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800/90 space-y-3">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            Canlı Masa İlerlemesi
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {activePlayersToTrack.map((p) => {
              const prog = state.progress?.[p.uid];
              const isCracked = prog?.status === 'cracked';
              const isFailed = prog?.status === 'failed';

              const cardStyle = isCracked
                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-950 dark:text-emerald-100'
                : isFailed
                ? 'bg-rose-50 dark:bg-rose-500/12 border-rose-300 dark:border-rose-500/35 text-rose-900 dark:text-rose-200'
                : 'bg-zinc-100/80 dark:bg-[#27272a]/70 border-zinc-200 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200';

              const summaryText = isCracked
                ? `✅ Kırdı • ${prog.attemptsCount}/${maxAttempts}${
                    typeof prog.elapsedSec === 'number' ? ` (${prog.elapsedSec} sn)` : ''
                  }`
                : isFailed
                ? `🔒 Bitti (${prog.attemptsCount}/${maxAttempts}) • ${prog.bestExact} 🎯 ${prog.bestMisplaced} 🔄`
                : prog && prog.attemptsCount > 0
                ? `Deneme ${prog.attemptsCount}/${maxAttempts} • ${prog.bestExact} 🎯 ${prog.bestMisplaced} 🔄`
                : `Deneme 0/${maxAttempts}`;

              return (
                <div
                  key={p.uid}
                  className={`px-3 py-2.5 rounded-2xl border flex flex-wrap items-center justify-between gap-1.5 min-w-0 text-xs font-bold ${cardStyle}`}
                >
                  <span className="truncate min-w-0">
                    {p.avatar ? `${p.avatar} ` : ''}
                    {p.name}
                    {p.uid === uid ? ' (Sen)' : ''}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] font-extrabold">
                    {summaryText}
                  </span>
                </div>
              );
            })}
          </div>

          {isHost && mode === 'race' && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                {raceCrackedCount > 0
                  ? `✅ ${raceCrackedCount} kişi kırdı • ${raceFinishedCount}/${players.length} tamamlandı`
                  : `${raceFinishedCount}/${players.length} oyuncu tamamladı`}
              </span>

              {allRacePlayersFinished ? (
                <button
                  type="button"
                  onClick={() => void handleFinishRace(true)}
                  className="px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-[0_4px_0_#9a3412] font-display font-extrabold text-xs sm:text-sm bento-press transition cursor-pointer ring-2 ring-amber-400/50 animate-pop-in"
                >
                  ✨ Sonuçları Aç
                </button>
              ) : confirmEarlyFinish ? (
                <div className="flex items-center gap-2 animate-pop-in">
                  <button
                    type="button"
                    onClick={() => {
                      sound.select();
                      setConfirmEarlyFinish(false);
                    }}
                    className="px-3.5 py-2 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-extrabold text-xs transition cursor-pointer"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleFinishRace(true, 'host_ended')}
                    className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white shadow-[0_3px_0_#881337] font-display font-extrabold text-xs bento-press transition cursor-pointer"
                  >
                    ⏹️ Evet, Turu Bitir
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setConfirmEarlyFinish(true);
                  }}
                  className="px-4 py-2 rounded-full bg-zinc-200/90 dark:bg-zinc-800 hover:bg-amber-400/25 dark:hover:bg-amber-500/20 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 font-display font-extrabold text-xs transition cursor-pointer"
                >
                  ⏹️ Turu Şimdi Bitir
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- 4. DÜELLO 1. TUR SONUCU (TURN_REVEAL) ---
  if (state.phase === 'turn_reveal' && mode === 'duel') {
    const firstTurn = state.turnSummaries?.[0];
    const solverPlayer = players.find((p) => p.uid === firstTurn?.solverUid);
    const setterPlayer = players.find((p) => p.uid === firstTurn?.setterUid);

    return (
      <div className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        {duelMissingPlayer && (
          <div className="p-4 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-950 dark:text-amber-200 text-xs sm:text-sm font-bold flex flex-wrap items-center justify-between gap-3">
            <span>⚠️ Düellodaki oyunculardan biri odadan ayrıldı.</span>
            {isHost && (
              <button
                type="button"
                onClick={() => void handleAbortDisconnectedDuel()}
                className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_3px_0_#9a3412] bento-press transition cursor-pointer"
              >
                Maçı Sonuçlandır
              </button>
            )}
          </div>
        )}

        <div className="p-5 sm:p-6 rounded-3xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80 text-center space-y-4">
          <div className="inline-flex px-3 py-1 rounded-full bg-violet-100 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 font-bold text-xs">
            ⚔️ 1. Tur Tamamlandı
          </div>

          <h3 className="text-xl font-black text-zinc-900 dark:text-white">
            {firstTurn?.cracked
              ? `🔓 ${solverPlayer?.name || 'Çözücü'} şifreyi ${firstTurn.attemptsCount}. denemede kırdı!`
              : `🛡️ ${setterPlayer?.name || 'Kurucu'} kasasını başarıyla savundu!`}
          </h3>

          {state.revealedCode.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Gizli Şifre
              </div>
              <div className="flex items-center justify-center gap-2">
                {state.revealedCode.map((pegId, i) => (
                  <PegBadge key={i} pegId={pegId} size="lg" />
                ))}
              </div>
            </div>
          )}

          {firstTurn && (
            <p className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
              {firstTurn.cracked
                ? `Süre: ${firstTurn.elapsedSec} sn • Kalan Hak: ${Math.max(0, maxAttempts - firstTurn.attemptsCount)}`
                : `En iyi isabet: ${firstTurn.bestExact} 🎯 ${firstTurn.bestMisplaced} 🔄`}
            </p>
          )}
        </div>

        {isHost && !duelMissingPlayer ? (
          <button
            type="button"
            onClick={() => void handleStartSecondDuelTurn()}
            className="w-full py-3.5 rounded-full bg-violet-600 hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-400 text-white font-display font-extrabold text-sm shadow-[0_4px_0_#4c1d95] bento-press transition cursor-pointer"
          >
            🔄 Roller Değişsin — 2. Tura Geç →
          </button>
        ) : !duelMissingPlayer ? (
          <p className="text-center text-xs font-bold text-zinc-600 dark:text-zinc-400 animate-pulse">
            Oda kurucusunun 2. turu başlatması bekleniyor...
          </p>
        ) : null}
      </div>
    );
  }

  // --- 5. FİNAL PODYUMU (FINISHED) ---
  if (state.phase !== 'finished') {
    return null;
  }

  const nextReplayMode: CodeBreakerMode =
    mode === 'duel' && players.length !== 2 ? 'race' : mode;
  const finishWinnerPlayer = state.winnerUid
    ? players.find((p) => p.uid === state.winnerUid)
    : undefined;

  return (
    <div className="space-y-5">
      {actionError && (
        <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold animate-shake">
          {actionError}
        </div>
      )}

      {mode === 'race' && state.finishReason && (
        <div className="p-3.5 rounded-2xl bg-violet-100/90 dark:bg-violet-500/15 border border-violet-300 dark:border-violet-400/45 text-violet-950 dark:text-violet-100 text-center text-xs sm:text-sm font-extrabold animate-pop-in">
          {state.finishReason === 'timeout'
            ? '⏱️ Ortak süre doldu — tüm oyuncuların puanları hesaplandı!'
            : state.finishReason === 'host_ended'
            ? '⏹️ Oda kurucusu turu sonlandırdı — puanlar mevcut ilerlemeye göre hesaplandı!'
            : finishWinnerPlayer
            ? `🏆 Tüm oyuncular tamamladı! Zirvede ${
                finishWinnerPlayer.avatar ? `${finishWinnerPlayer.avatar} ` : ''
              }${finishWinnerPlayer.name} var!`
            : '🔓 Tur tamamlandı!'}
        </div>
      )}

      {state.revealedCode.length > 0 && (
        <div className="p-4 rounded-3xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80 text-center space-y-2.5 animate-fade-in-up">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            {mode === 'race' ? '🔓 Kasanın Gizli Şifresi' : '🔓 Son Turun Gizli Şifresi'}
          </div>
          <div className="flex items-center justify-center gap-2">
            {state.revealedCode.map((pegId, i) => (
              <PegBadge key={i} pegId={pegId} size="md" />
            ))}
          </div>
        </div>
      )}

      <GamePodium
        subtitle={`🔐 ${mode === 'race' ? 'Ortak Kasa Yarışı' : 'Şifre Kur & Çöz'} • ${codeLength} Hane • ${formatDurationChip(roundDurationSec)}`}
        players={players}
        scores={state.scores || {}}
        accent="indigo"
      />

      {/* PUAN DETAY ÖZETİ */}
      {Object.keys(state.scoreBreakdowns || {}).length > 0 && (
        <div className="p-4 rounded-2xl bg-zinc-100/90 dark:bg-[#09090b]/70 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            Puan Kırılımı & Performans Özeti
          </div>
          <div className="space-y-2">
            {[...players]
              .sort((a, b) => (state.scores?.[b.uid] || 0) - (state.scores?.[a.uid] || 0))
              .map((p) => {
                const bd = state.scoreBreakdowns?.[p.uid];
                if (!bd) return null;
                const prog = state.progress?.[p.uid];
                const isCracked = bd.cracked ?? bd.base > 0;
                const attemptsUsed = bd.attemptsCount ?? prog?.attemptsCount ?? 0;
                const solvedSec = bd.elapsedSec ?? prog?.elapsedSec ?? 0;
                const exactBest = bd.bestExact ?? prog?.bestExact ?? 0;
                const colorBest = bd.bestMisplaced ?? prog?.bestMisplaced ?? 0;
                const isFirst = Boolean(state.firstCrackerUid && state.firstCrackerUid === p.uid);

                return (
                  <div
                    key={p.uid}
                    className={`p-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                      isCracked
                        ? 'bg-emerald-50/80 dark:bg-emerald-500/10 border-emerald-300/80 dark:border-emerald-500/35'
                        : bd.partialBonus > 0
                        ? 'bg-white dark:bg-[#27272a]/90 border-zinc-200 dark:border-zinc-700'
                        : 'bg-white/70 dark:bg-[#1f1f24] border-zinc-200/80 dark:border-zinc-800 opacity-85'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-extrabold text-zinc-900 dark:text-white">
                        <span className="truncate">
                          {p.avatar ? `${p.avatar} ` : ''}
                          {p.name}
                          {p.uid === uid ? ' (Sen)' : ''}
                        </span>
                        {isFirst && mode === 'race' && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-400/25 border border-amber-400/60 text-amber-900 dark:text-amber-200 text-[10px] font-black">
                            🥇 İlk Kıran
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                        {isCracked
                          ? `✅ ${attemptsUsed}. deneme • ${solvedSec} sn`
                          : attemptsUsed > 0
                          ? `🎯 En yakın: ${exactBest} tam, ${colorBest} renk (${attemptsUsed} deneme)`
                          : '— Tahmin yapılmadı'}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 sm:justify-end font-mono text-[11px] font-extrabold shrink-0">
                      {isCracked ? (
                        <>
                          <span className="px-2 py-0.5 rounded-lg bg-white/90 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300">
                            {bd.base} taban
                          </span>
                          {bd.remainingBonus > 0 && (
                            <span className="px-2 py-0.5 rounded-lg bg-sky-500/15 text-sky-800 dark:text-sky-300">
                              +{bd.remainingBonus} hak
                            </span>
                          )}
                          {bd.speedBonus > 0 && (
                            <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300">
                              +{bd.speedBonus}⚡ hız
                            </span>
                          )}
                          {(bd.firstCrackBonus || 0) > 0 && (
                            <span className="px-2 py-0.5 rounded-lg bg-violet-500/15 text-violet-800 dark:text-violet-300">
                              +{bd.firstCrackBonus}🥇
                            </span>
                          )}
                          <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500 text-zinc-950 font-black">
                            = {bd.total} pt
                          </span>
                        </>
                      ) : bd.partialBonus > 0 ? (
                        <span className="px-2.5 py-0.5 rounded-lg bg-violet-500/15 border border-violet-400/40 text-violet-800 dark:text-violet-200 font-black">
                          Yakın tahmin: +{bd.partialBonus} pt
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                          0 pt
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {isMarathonActive ? (
        <p className="text-center text-xs font-bold text-amber-700 dark:text-amber-300 animate-pulse">
          🏆 Maraton puanları kaydediliyor...
        </p>
      ) : isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            type="button"
            onClick={() => void handleStartGame({ mode: nextReplayMode })}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
          >
            {nextReplayMode !== mode ? 'Ortak Kasa ile Tekrar' : 'Yeni Şifreyle Tekrar'}
          </button>
          <button
            type="button"
            onClick={() =>
              void updateGameState({
                ...DEFAULT_STATE,
                mode: nextReplayMode,
                codeLength,
                allowRepeats,
                maxAttempts,
                roundDurationSec,
                briefingPassed: true,
              } as unknown as Record<string, unknown>)
            }
            className="py-3 px-4 rounded-full bg-violet-600 hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-400 text-white font-display font-extrabold text-xs shadow-[0_4px_0_#4c1d95] bento-press transition cursor-pointer"
          >
            Ayarları Değiştir
          </button>
          <button
            type="button"
            onClick={() => void updateRoomStatus('LOBBY')}
            className="py-3 px-4 rounded-full bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-900 dark:text-white font-display font-extrabold text-xs shadow-[0_4px_0_#a1a1aa] dark:shadow-[0_4px_0_#27272a] bento-press transition cursor-pointer"
          >
            Lobiye Dön
          </button>
        </div>
      ) : (
        <p className="text-center text-xs text-zinc-600 dark:text-zinc-400">
          Oda kurucusunun yeni hamlesi bekleniyor...
        </p>
      )}
    </div>
  );
}
