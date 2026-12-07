import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatedScoreBadge, GamePodium } from '../../core/components/GameUI';
import { getMuted, setMuted, sound } from '../../core/sound';
import { getBoolParam, getNumParam } from '../../core/configSchema';
import { useAppConfig, useGameParams } from '../../core/useAppConfig';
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

const RACE_DURATION_SEC = 180;
const DUEL_SETTING_DURATION_SEC = 60;
const DUEL_SOLVE_DURATION_SEC = 150;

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
  partialBonus: number;
  total: number;
}

interface CodeBreakerState {
  phase: 'setup' | 'setting' | 'playing' | 'turn_reveal' | 'finished';
  mode: CodeBreakerMode;
  codeLength: 4 | 5;
  allowRepeats: boolean;
  maxAttempts: 8 | 10;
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
  finishReason?: string;
  briefingPassed?: boolean;
}

const DEFAULT_STATE: CodeBreakerState = {
  phase: 'setup',
  mode: 'race',
  codeLength: 4,
  allowRepeats: false,
  maxAttempts: 8,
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

function isBetterHit(
  exactA: number,
  misplacedA: number,
  exactB: number,
  misplacedB: number
): boolean {
  if (exactA !== exactB) return exactA > exactB;
  return misplacedA > misplacedB;
}

interface CrackScoreConfig {
  crackBasePoints: number;
  remainingAttemptBonus: number;
  speedBonusMax: number;
}

function computeCrackBreakdown(
  maxAttempts: number,
  attemptsCount: number,
  elapsedSec: number,
  cfg: CrackScoreConfig = {
    crackBasePoints: 100,
    remainingAttemptBonus: 15,
    speedBonusMax: 25,
  }
): ScoreBreakdown {
  const base = cfg.crackBasePoints;
  const remainingAttempts = Math.max(0, maxAttempts - attemptsCount);
  const remainingBonus = remainingAttempts * cfg.remainingAttemptBonus;
  const speedBonus =
    cfg.speedBonusMax <= 0
      ? 0
      : Math.max(1, Math.min(cfg.speedBonusMax, Math.round(cfg.speedBonusMax - elapsedSec / 5)));
  return {
    base,
    remainingBonus,
    speedBonus,
    partialBonus: 0,
    total: base + remainingBonus + speedBonus,
  };
}

function computePartialBreakdown(bestExact: number, bestMisplaced: number): ScoreBreakdown {
  const partialBonus = Math.min(85, bestExact * 20 + bestMisplaced * 8);
  return {
    base: 0,
    remainingBonus: 0,
    speedBonus: 0,
    partialBonus,
    total: partialBonus,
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
}: GameComponentProps) {
  const { buildGameSnapshot } = useAppConfig();
  const gameParams = useGameParams('code-breaker', room.gameState);
  const defaultCodeLength: 4 | 5 =
    getNumParam(gameParams, 'defaultCodeLength', 4) === 5 ? 5 : 4;
  const defaultMaxAttempts: 8 | 10 =
    getNumParam(gameParams, 'defaultMaxAttempts', 8) === 10 ? 10 : 8;
  const defaultAllowRepeats = getBoolParam(gameParams, 'defaultAllowRepeats', false);
  const crackScoreCfg: CrackScoreConfig = {
    crackBasePoints: getNumParam(gameParams, 'crackBasePoints', 100),
    remainingAttemptBonus: getNumParam(gameParams, 'remainingAttemptBonus', 15),
    speedBonusMax: getNumParam(gameParams, 'speedBonusMax', 25),
  };

  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [draft, setDraft] = useState<number[]>([]);
  const [attempts, setAttempts] = useState<LocalAttempt[]>([]);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(RACE_DURATION_SEC);
  const [actionError, setActionError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const rawState = room.gameState as Partial<CodeBreakerState> | undefined;
  const state: CodeBreakerState = rawState?.phase
    ? { ...DEFAULT_STATE, ...(rawState as CodeBreakerState) }
    : {
        ...DEFAULT_STATE,
        codeLength: defaultCodeLength,
        allowRepeats: defaultAllowRepeats,
        maxAttempts: defaultMaxAttempts,
        ...(rawState || {}),
      };

  const mode: CodeBreakerMode = state.mode === 'duel' ? 'duel' : 'race';
  const codeLength: 4 | 5 = state.codeLength === 5 ? 5 : 4;
  const allowRepeats = Boolean(state.allowRepeats);
  const maxAttempts: 8 | 10 = state.maxAttempts === 10 ? 10 : 8;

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
  const autoFinishRef = useRef<string>('');
  const cleanedSecretRoundRef = useRef<string>('');
  const timeoutHandledRef = useRef<string>('');
  const lastTickSecRef = useRef<number>(RACE_DURATION_SEC);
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
    busyRef.current = false;

    if (state.phase === 'playing' && state.roundId) {
      setAttempts(loadLocalAttempts(room.roomCode, state.roundId, uid));
    } else if (state.phase === 'setup' || state.phase === 'setting') {
      setAttempts([]);
    }
  }, [state.phase, state.roundId, room.roomCode, uid]);

  // Canlı geri sayım + geçen süre sayacı ve süre dolumu yönetimi
  const activePhaseDuration =
    state.phase === 'setting' && mode === 'duel'
      ? DUEL_SETTING_DURATION_SEC
      : mode === 'duel'
      ? DUEL_SOLVE_DURATION_SEC
      : RACE_DURATION_SEC;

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

  // Ortak Kasa Yarışı: İlk kıran veya tüm aktif oyuncular bitirdiğinde anında final
  const anyRacePlayerCracked = useMemo(() => {
    if (state.phase !== 'playing' || mode !== 'race') return false;
    return players.some((p) => state.progress?.[p.uid]?.status === 'cracked');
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
    if (!isHost || (!anyRacePlayerCracked && !allRacePlayersFinished) || !state.roundId) return;
    if (autoFinishRef.current === state.roundId) return;

    const delayMs = anyRacePlayerCracked ? 50 : 350;
    const timer = setTimeout(() => {
      if (autoFinishRef.current === state.roundId) return;
      autoFinishRef.current = state.roundId;
      void handleFinishRace(true);
    }, delayMs);

    return () => clearTimeout(timer);
  }, [isHost, anyRacePlayerCracked, allRacePlayersFinished, state.roundId]);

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
    targetMaxAttempts: number
  ): { finalScores: Record<string, number>; breakdowns: Record<string, ScoreBreakdown> } {
    const anyCracked = summaries.some((s) => s.cracked);
    const finalScores: Record<string, number> = {};
    const breakdowns: Record<string, ScoreBreakdown> = {};

    activePlayers.forEach((p) => {
      finalScores[p.uid] = 0;
    });

    summaries.forEach((s) => {
      const bd = s.cracked
        ? computeCrackBreakdown(targetMaxAttempts, s.attemptsCount, s.elapsedSec, crackScoreCfg)
        : !anyCracked && s.attemptsCount > 0
        ? computePartialBreakdown(s.bestExact, s.bestMisplaced)
        : {
            base: 0,
            remainingBonus: 0,
            speedBonus: 0,
            partialBonus: 0,
            total: 0,
          };
      finalScores[s.solverUid] = bd.total;
      breakdowns[s.solverUid] = bd;
    });

    return { finalScores, breakdowns };
  }

  async function handleStartGame(overrides?: {
    mode?: CodeBreakerMode;
    codeLength?: 4 | 5;
    allowRepeats?: boolean;
    maxAttempts?: 8 | 10;
  }) {
    if (!isHost || busyRef.current) return;
    const activePlayers = playersRef.current;
    const chosenMode = overrides?.mode ?? mode;
    const chosenLength = overrides?.codeLength ?? codeLength;
    const chosenRepeats = overrides?.allowRepeats ?? allowRepeats;
    const chosenMaxAttempts = overrides?.maxAttempts ?? maxAttempts;

    if (chosenMode === 'duel' && activePlayers.length !== 2) {
      setActionError(
        'Şifre Kur & Çöz düellosu tam 2 oyuncuyla oynanır. Daha kalabalık gruplar için Ortak Kasa Yarışı seç!'
      );
      return;
    }

    busyRef.current = true;
    setActionError('');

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
          roundId,
          roundStartedAt: now,
          roundEndsAt: now + RACE_DURATION_SEC * 1000,
          duelOrder: [],
          duelTurn: 0,
          progress: initialProgress,
          turnSummaries: [],
          revealedCode: [],
          scores: initialScores,
          scoreBreakdowns: {},
          winnerUid: '',
          finishReason: '',
          briefingPassed: true,
          configSnapshot: buildGameSnapshot('code-breaker'),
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
          roundId,
          roundStartedAt: now,
          roundEndsAt: now + DUEL_SETTING_DURATION_SEC * 1000,
          duelOrder,
          duelTurn: 0,
          progress: {},
          turnSummaries: [],
          revealedCode: [],
          scores: initialScores,
          scoreBreakdowns: {},
          winnerUid: '',
          finishReason: '',
          briefingPassed: true,
          configSnapshot: buildGameSnapshot('code-breaker'),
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

      await updateGameState({
        ...latest,
        phase: 'playing',
        roundStartedAt: now,
        roundEndsAt: now + DUEL_SOLVE_DURATION_SEC * 1000,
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

      setterSecretRef.current = { roundId: latest.roundId, targetCode };
      await updateGameState({
        ...latest,
        phase: 'playing',
        roundStartedAt: now,
        roundEndsAt: now + DUEL_SOLVE_DURATION_SEC * 1000,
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
      const roundElapsedSec = latest.roundStartedAt
        ? Math.max(0, Math.round((now - latest.roundStartedAt) / 1000))
        : 0;
      const progressPayload: PlayerCodeProgress = {
        attemptsCount,
        bestExact,
        bestMisplaced,
        status: nextStatus,
        finishedAt: nextStatus === 'playing' ? 0 : now,
      };

      if (mode === 'race') {
        if (isCracked) {
          // Ortak Kasa Yarışı: İlk kıran anında oyunu bitirir ve tek kazanan ilan edilir!
          const activePlayers = playersRef.current;
          const winnerBreakdown = computeCrackBreakdown(
            maxAttempts,
            attemptsCount,
            roundElapsedSec,
            crackScoreCfg
          );
          const finalScores: Record<string, number> = {};
          const breakdowns: Record<string, ScoreBreakdown> = {};

          activePlayers.forEach((p) => {
            if (p.uid === uid) {
              finalScores[p.uid] = winnerBreakdown.total;
              breakdowns[p.uid] = winnerBreakdown;
            } else {
              finalScores[p.uid] = 0;
              breakdowns[p.uid] = {
                base: 0,
                remainingBonus: 0,
                speedBonus: 0,
                partialBonus: 0,
                total: 0,
              };
            }
          });

          await updateGameState({
            ...latest,
            phase: 'finished',
            progress: {
              ...latest.progress,
              [uid]: progressPayload,
            },
            revealedCode: [...latestSecret.targetCode],
            scores: finalScores,
            scoreBreakdowns: breakdowns,
            winnerUid: uid,
            finishReason: 'cracked',
          });
        } else {
          await patchGameState(`progress.${uid}`, progressPayload);
        }
      } else {
        // Düello 2. turunda matematiksel olarak 1. tur kazananı geçilemiyorsa gereksiz devam etme
        const firstTurn = (latest.turnSummaries || []).find((t) => t.turnIndex === 0);
        let mathematicallyLostTurn2 = false;
        if (
          latest.duelTurn === 1 &&
          nextStatus === 'playing' &&
          firstTurn?.cracked
        ) {
          const firstTurnScore = computeCrackBreakdown(
            maxAttempts,
            firstTurn.attemptsCount,
            firstTurn.elapsedSec,
            crackScoreCfg
          ).total;
          const maxFutureTurn2Score = computeCrackBreakdown(
            maxAttempts,
            attemptsCount + 1,
            roundElapsedSec,
            crackScoreCfg
          ).total;
          if (maxFutureTurn2Score < firstTurnScore) {
            mathematicallyLostTurn2 = true;
          }
        }

        // Düello modu: Tur bittiyse (veya 2. turda galip matematiksel kesinleştiyse) anında sonuçlandır
        if (nextStatus === 'playing' && !mathematicallyLostTurn2) {
          await patchGameState(`progress.${uid}`, progressPayload);
        } else {
          const finalTurnProgress: PlayerCodeProgress = mathematicallyLostTurn2
            ? { ...progressPayload, status: 'failed', finishedAt: now }
            : progressPayload;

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
                [uid]: finalTurnProgress,
              },
              turnSummaries: updatedSummaries,
              revealedCode: [...latestSecret.targetCode],
            });
          } else {
            const { finalScores, breakdowns } = buildDuelFinalScores(
              updatedSummaries,
              playersRef.current,
              maxAttempts
            );
            const sortedWinners = Object.entries(finalScores).sort((a, b) => b[1] - a[1]);
            const topWinnerUid =
              sortedWinners.length > 0 && sortedWinners[0][1] > 0 ? sortedWinners[0][0] : '';

            await updateGameState({
              ...latest,
              phase: 'finished',
              progress: {
                ...latest.progress,
                [uid]: finalTurnProgress,
              },
              turnSummaries: updatedSummaries,
              revealedCode: [...latestSecret.targetCode],
              scores: finalScores,
              scoreBreakdowns: breakdowns,
              winnerUid: mathematicallyLostTurn2 ? firstTurn?.solverUid || topWinnerUid : topWinnerUid,
              finishReason: mathematicallyLostTurn2
                ? 'mathematically_decided'
                : isCracked
                ? 'cracked'
                : 'all_failed',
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
      const roundElapsedSec = latest.roundStartedAt
        ? Math.max(0, Math.round((now - latest.roundStartedAt) / 1000))
        : DUEL_SOLVE_DURATION_SEC;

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
        const targetMaxAttempts = latest.maxAttempts === 10 ? 10 : 8;
        const { finalScores, breakdowns } = buildDuelFinalScores(
          updatedSummaries,
          playersRef.current,
          targetMaxAttempts
        );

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
      const targetMaxAttempts = latest.maxAttempts === 10 ? 10 : 8;
      const { finalScores, breakdowns } = buildDuelFinalScores(
        latest.turnSummaries || [],
        playersRef.current,
        targetMaxAttempts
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
        roundEndsAt: now + DUEL_SETTING_DURATION_SEC * 1000,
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

  async function handleFinishRace(force = false) {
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
    const anyCrackedAlready = activePlayers.some(
      (p) => latest.progress?.[p.uid]?.status === 'cracked'
    );
    if (!force && !allDone && !anyCrackedAlready) return;

    busyRef.current = true;
    autoFinishRef.current = latest.roundId;

    try {
      const targetLen = latest.codeLength === 5 ? 5 : 4;
      const targetMaxAttempts = latest.maxAttempts === 10 ? 10 : 8;
      const revealedCode =
        latestSecret &&
        latestSecret.roundId === latest.roundId &&
        Array.isArray(latestSecret.targetCode) &&
        latestSecret.targetCode.length === targetLen
          ? [...latestSecret.targetCode]
          : hostLastSecretRef.current?.roundId === latest.roundId
          ? [...hostLastSecretRef.current.targetCode]
          : [];

      const anyCracked = activePlayers.some(
        (p) => latest.progress?.[p.uid]?.status === 'cracked'
      );
      const finalScores: Record<string, number> = {};
      const breakdowns: Record<string, ScoreBreakdown> = {};

      activePlayers.forEach((p) => {
        const prog = latest.progress?.[p.uid];
        if (!prog || prog.attemptsCount === 0) {
          finalScores[p.uid] = 0;
          breakdowns[p.uid] = {
            base: 0,
            remainingBonus: 0,
            speedBonus: 0,
            partialBonus: 0,
            total: 0,
          };
          return;
        }

        if (prog.status === 'cracked') {
          const endTs = prog.finishedAt > 0 ? prog.finishedAt : Date.now();
          const sec = latest.roundStartedAt
            ? Math.max(0, Math.round((endTs - latest.roundStartedAt) / 1000))
            : 0;
          const bd = computeCrackBreakdown(
            targetMaxAttempts,
            prog.attemptsCount,
            sec,
            crackScoreCfg
          );
          finalScores[p.uid] = bd.total;
          breakdowns[p.uid] = bd;
        } else if (!anyCracked) {
          const bd = computePartialBreakdown(prog.bestExact, prog.bestMisplaced);
          finalScores[p.uid] = bd.total;
          breakdowns[p.uid] = bd;
        } else {
          finalScores[p.uid] = 0;
          breakdowns[p.uid] = {
            base: 0,
            remainingBonus: 0,
            speedBonus: 0,
            partialBonus: 0,
            total: 0,
          };
        }
      });

      const firstCracker = activePlayers
        .filter((p) => latest.progress?.[p.uid]?.status === 'cracked')
        .sort(
          (a, b) =>
            (latest.progress?.[a.uid]?.finishedAt || 0) -
            (latest.progress?.[b.uid]?.finishedAt || 0)
        )[0];

      await updateGameState({
        ...latest,
        phase: 'finished',
        revealedCode,
        scores: finalScores,
        scoreBreakdowns: breakdowns,
        winnerUid: firstCracker?.uid || '',
        finishReason: firstCracker ? 'cracked' : allDone ? 'all_failed' : 'timeout',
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

        {/* OYUN MODU */}
        <div className="space-y-2">
          <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
            Oyun Modu
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!isHost}
              onClick={() => {
                if (!isHost) return;
                setActionError('');
                sound.select();
                void patchGameState('mode', 'race');
              }}
              className={`p-3.5 rounded-2xl border text-left transition ${
                isHost ? 'bento-press cursor-pointer' : 'cursor-default'
              } ${
                mode === 'race'
                  ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
                  : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200'
              }`}
            >
              <div className="font-extrabold text-sm">🏁 Ortak Kasa Yarışı</div>
              <div
                className={`text-[11px] mt-1 font-medium ${
                  mode === 'race' ? 'text-violet-100' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Herkes aynı gizli şifreyi kırmaya yarışır — ilk kıran oyunu anında kazanır (2–12 kişi).
              </div>
            </button>

            <button
              type="button"
              disabled={!isHost}
              onClick={() => {
                if (!isHost) return;
                setActionError('');
                sound.select();
                void patchGameState('mode', 'duel');
              }}
              className={`p-3.5 rounded-2xl border text-left transition ${
                isHost ? 'bento-press cursor-pointer' : 'cursor-default'
              } ${
                mode === 'duel'
                  ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
                  : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-sm">⚔️ Şifre Kur & Çöz</span>
                <span
                  className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                    mode === 'duel'
                      ? 'bg-white/20 text-white'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  2 Kişi
                </span>
              </div>
              <div
                className={`text-[11px] mt-1 font-medium ${
                  mode === 'duel' ? 'text-violet-100' : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                İki oyuncu sırayla birbirine gizli şifre kurup kırmaya çalışır.
              </div>
            </button>
          </div>
          {mode === 'duel' && duelDisabled && (
            <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 px-1">
              ⚠️ Şifre Kur & Çöz modu tam 2 oyuncuyla oynanır (odada şu an {players.length} kişi var).
            </p>
          )}
        </div>

        {/* KOD UZUNLUĞU / TEKRARLI RENK / TAHMİN HAKKI */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              Kod Uzunluğu
            </label>
            <div className="grid grid-cols-2 gap-2">
              {([4, 5] as const).map((len) => (
                <button
                  key={len}
                  type="button"
                  disabled={!isHost}
                  onClick={() => {
                    if (!isHost) return;
                    sound.select();
                    void patchGameState('codeLength', len);
                  }}
                  className={`py-2.5 rounded-full font-extrabold text-xs border transition ${
                    isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    codeLength === len
                      ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  {len} Hane
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              Tekrarlı Renk
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { val: false, label: 'Kapalı' },
                { val: true, label: 'Açık' },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  disabled={!isHost}
                  onClick={() => {
                    if (!isHost) return;
                    sound.select();
                    void patchGameState('allowRepeats', opt.val);
                  }}
                  className={`py-2.5 rounded-full font-extrabold text-xs border transition ${
                    isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    allowRepeats === opt.val
                      ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              Tahmin Hakkı
            </label>
            <div className="grid grid-cols-2 gap-2">
              {([8, 10] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  disabled={!isHost}
                  onClick={() => {
                    if (!isHost) return;
                    sound.select();
                    void patchGameState('maxAttempts', cnt);
                  }}
                  className={`py-2.5 rounded-full font-extrabold text-xs border transition ${
                    isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    maxAttempts === cnt
                      ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  {cnt} Hak
                </button>
              ))}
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
            disabled={mode === 'duel' && duelDisabled}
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
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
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
                className={`p-4 rounded-2xl border text-center space-y-1 animate-pop-in ${
                  myProgress?.status === 'cracked'
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-400 dark:border-emerald-500/45 text-emerald-950 dark:text-emerald-100'
                    : 'bg-rose-50 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/40 text-rose-900 dark:text-rose-200'
                }`}
              >
                <div className="font-black text-base">
                  {myProgress?.status === 'cracked'
                    ? `🔓 Harika! Kasayı ${myProgress.attemptsCount}. denemede kırdın!`
                    : `🔒 ${maxAttempts} tahmin hakkın doldu — en iyi isabetin ${myProgress?.bestExact || 0} 🎯 ${myProgress?.bestMisplaced || 0} 🔄`}
                </div>
                <p className="text-xs font-semibold opacity-85">
                  Diğer oyuncuların bitirmesi bekleniyor...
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
                ? `🔓 ${prog.attemptsCount}. denemede kırdı!`
                : isFailed
                ? `🔒 Bitti • ${prog.bestExact} 🎯 ${prog.bestMisplaced} 🔄`
                : prog && prog.attemptsCount > 0
                ? `${prog.attemptsCount}. deneme • ${prog.bestExact} 🎯 ${prog.bestMisplaced} 🔄`
                : 'İlk tahmini hazırlıyor...';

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
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!allRacePlayersFinished}
                onClick={() => void handleFinishRace()}
                className={`px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-[0_4px_0_#9a3412] font-display font-extrabold text-xs sm:text-sm bento-press transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  allRacePlayersFinished ? 'ring-2 ring-amber-400/50 animate-pop-in' : ''
                }`}
              >
                {allRacePlayersFinished
                  ? '✨ Kasayı Aç ve Yarışı Bitir'
                  : `Oyuncular şifreyi çözmeye devam ediyor (${raceFinishedCount}/${players.length} bitti)...`}
              </button>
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

      {state.finishReason === 'cracked' && finishWinnerPlayer && mode === 'race' && (
        <div className="p-3.5 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-400/70 text-emerald-950 dark:text-emerald-100 text-center text-xs sm:text-sm font-extrabold animate-pop-in">
          🔓 {finishWinnerPlayer.avatar ? `${finishWinnerPlayer.avatar} ` : ''}
          {finishWinnerPlayer.name} gizli şifreyi ilk kıran oldu ve yarışı anında kazandı!
        </div>
      )}

      {state.finishReason === 'mathematically_decided' && finishWinnerPlayer && mode === 'duel' && (
        <div className="p-3.5 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-400/70 text-amber-950 dark:text-amber-100 text-center text-xs sm:text-sm font-extrabold animate-pop-in">
          🏆 {finishWinnerPlayer.avatar ? `${finishWinnerPlayer.avatar} ` : ''}
          {finishWinnerPlayer.name} geçilemeyecek puana ulaştığı için düello erken sonuçlandı!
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
        subtitle={`🔐 ${mode === 'race' ? 'Ortak Kasa Yarışı' : 'Şifre Kur & Çöz'} • ${codeLength} Hane`}
        players={players}
        scores={state.scores || {}}
        accent="indigo"
      />

      {/* PUAN DETAY ÖZETİ */}
      {Object.keys(state.scoreBreakdowns || {}).length > 0 && (
        <div className="p-4 rounded-2xl bg-zinc-100/90 dark:bg-[#09090b]/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            Puan Kırılımı
          </div>
          <div className="flex flex-wrap gap-2">
            {players.map((p) => {
              const bd = state.scoreBreakdowns?.[p.uid];
              if (!bd) return null;
              return (
                <div
                  key={p.uid}
                  className="px-3 py-1.5 rounded-full bg-white dark:bg-[#27272a] border border-zinc-200 dark:border-zinc-700 text-xs font-bold flex items-center gap-1.5 text-zinc-800 dark:text-zinc-200"
                >
                  <span>
                    {p.avatar ? `${p.avatar} ` : ''}
                    {p.name}:
                  </span>
                  <span className="font-mono text-violet-700 dark:text-violet-300">
                    {bd.base > 0
                      ? `${bd.base} + ${bd.remainingBonus} hak + ${bd.speedBonus}⚡ = ${bd.total}`
                      : bd.partialBonus > 0
                      ? `Yakın isabet +${bd.partialBonus}`
                      : '0 puan'}
                  </span>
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
