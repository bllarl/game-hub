import { useEffect, useRef, useState } from 'react';
import { AnimatedScoreBadge, GamePodium } from '../../core/components/GameUI';
import { getMuted, setMuted, sound } from '../../core/sound';
import { getNumParam } from '../../core/configSchema';
import { useAppConfig, useGameParams } from '../../core/useAppConfig';
import type { GameComponentProps } from '../../core/types';

type MineMode = 'range' | 'grid';

interface MoveRecord {
  uid: string;
  name: string;
  type: 'guess' | 'cell' | 'reverse' | 'skip' | 'boom' | 'timeout';
  value?: number;
  direction?: 'up' | 'down';
  adjacent?: number;
}

interface OpenedCell {
  uid: string;
  adjacent: number;
}

interface PowerUps {
  reverse: number;
  skip: number;
}

interface MineState {
  phase: 'setup' | 'playing' | 'round_over' | 'finished';
  mode: MineMode;
  maxRange: number;
  setupCustomRange?: string;
  totalRounds: number;
  currentRound: number;
  // Aralık Modu
  mine: number;
  minBound: number;
  maxBound: number;
  // Mayın Tarlası Modu
  mineCount: number;
  showHints: boolean;
  gridCols: number;
  mineCells: number[];
  openedCells: Record<string, OpenedCell>;
  // Ortak
  turnOrder: string[];
  turnIndex: number;
  turnDirection: 1 | -1;
  turnCount: number;
  turnStartedAt: number;
  history: MoveRecord[];
  explodedUid: string | null;
  explodedReason: 'mine' | 'timeout' | 'cleared' | null;
  explodedCell: number | null;
  powerUps: Record<string, PowerUps>;
  scores: Record<string, number>;
  tiedPlayerIds: string[];
}

const TURN_DURATION = 12;
const RANGE_PRESETS = [100, 200, 500];
const GRID_PRESETS = [16, 25, 36, 49];
const MINE_COUNTS = [1, 2, 3, 5];

const DEFAULT_STATE: MineState = {
  phase: 'setup',
  mode: 'grid',
  maxRange: 25,
  setupCustomRange: '',
  totalRounds: 5,
  currentRound: 1,
  mine: 0,
  minBound: 1,
  maxBound: 25,
  mineCount: 2,
  showHints: true,
  gridCols: 5,
  mineCells: [],
  openedCells: {},
  turnOrder: [],
  turnIndex: 0,
  turnDirection: 1,
  turnCount: 0,
  turnStartedAt: 0,
  history: [],
  explodedUid: null,
  explodedReason: null,
  explodedCell: null,
  powerUps: {},
  scores: {},
  tiedPlayerIds: [],
};

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function getNextIndex(current: number, dir: 1 | -1, length: number): number {
  return (current + dir + length) % length;
}

function getGridCols(total: number): number {
  if (total <= 16) return 4;
  if (total <= 25) return 5;
  if (total <= 36) return 6;
  if (total <= 49) return 7;
  return 8;
}

function pickRandomMines(total: number, count: number): number[] {
  const safeCount = Math.max(1, Math.min(count, total - 2));
  const pool = Array.from({ length: total }, (_, i) => i + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, safeCount).sort((a, b) => a - b);
}

function countAdjacentMines(
  cell: number,
  total: number,
  cols: number,
  mineSet: Set<number>
): number {
  const idx = cell - 1;
  const row = Math.floor(idx / cols);
  const col = idx % cols;
  let count = 0;

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = row + dr;
      const nc = col + dc;
      if (nr < 0 || nc < 0 || nc >= cols) continue;
      const neighbor = nr * cols + nc + 1;
      if (neighbor >= 1 && neighbor <= total && mineSet.has(neighbor)) {
        count++;
      }
    }
  }
  return count;
}

function getHintColor(adjacent: number): string {
  if (adjacent === 1) return 'text-sky-600 dark:text-sky-400';
  if (adjacent === 2) return 'text-emerald-600 dark:text-emerald-400';
  if (adjacent === 3) return 'text-rose-600 dark:text-rose-400';
  if (adjacent >= 4) return 'text-purple-600 dark:text-purple-400';
  return 'text-zinc-400 dark:text-zinc-500';
}

function buildRoundBoard(
  mode: MineMode,
  maxRange: number,
  mineCount: number,
  minRange = 1
) {
  if (mode === 'grid') {
    const safeMines = Math.max(1, Math.min(mineCount, maxRange - 2));
    return {
      mine: 0,
      minBound: 1,
      maxBound: maxRange,
      mineCount: safeMines,
      gridCols: getGridCols(maxRange),
      mineCells: pickRandomMines(maxRange, safeMines),
      openedCells: {} as Record<string, OpenedCell>,
    };
  }

  const safeMin = Math.max(1, Math.min(minRange, maxRange - 2));
  return {
    mine: randomInt(safeMin, maxRange),
    minBound: safeMin,
    maxBound: maxRange,
    mineCount: 1,
    gridCols: getGridCols(maxRange),
    mineCells: [] as number[],
    openedCells: {} as Record<string, OpenedCell>,
  };
}

export function HotCold({
  room,
  uid,
  isHost,
  updateGameState,
  patchGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const { buildGameSnapshot } = useAppConfig();
  const gameParams = useGameParams('hot-cold', room.gameState);
  const turnDuration = getNumParam(gameParams, 'turnDurationSec', TURN_DURATION);
  const defaultMinRange = getNumParam(gameParams, 'defaultMinRange', 1);
  const defaultMaxRange = getNumParam(gameParams, 'defaultMaxRange', 100);
  const defaultGridSize = getNumParam(gameParams, 'defaultGridSize', 25);
  const survivalPoints = getNumParam(gameParams, 'survivalPoints', 100);
  const boomPenalty = getNumParam(gameParams, 'boomPenalty', 0);

  const [localCustomRange, setLocalCustomRange] = useState<string>('');
  const [guessInput, setGuessInput] = useState<string>('');
  const [inputError, setInputError] = useState<string>('');
  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(turnDuration);

  const rawState = room.gameState as Partial<MineState> | undefined;
  const state: MineState = rawState?.phase
    ? { ...DEFAULT_STATE, ...(rawState as MineState) }
    : {
        ...DEFAULT_STATE,
        maxRange: defaultGridSize,
        minBound: defaultMinRange,
        maxBound: defaultGridSize,
        gridCols: getGridCols(defaultGridSize),
        ...(rawState || {}),
      };

  const selectedMode: MineMode = state.mode || 'grid';
  const selectedRange: number =
    state.maxRange || (selectedMode === 'grid' ? defaultGridSize : defaultMaxRange);
  const selectedMineCount: number = state.mineCount ?? 2;
  const showHints: boolean = state.showHints ?? true;
  const selectedRounds: number = state.totalRounds || 5;
  const displayCustomRange = isHost ? localCustomRange : state.setupCustomRange || '';

  const players = Object.values(room.players || {});
  const playersMap = room.players || {};
  const activePlayerUid = state.turnOrder?.[state.turnIndex];
  const activePlayer = players.find((p) => p.uid === activePlayerUid);
  const isMyTurn = state.phase === 'playing' && activePlayerUid === uid;
  const isTieBreaker = (state.tiedPlayerIds?.length || 0) > 0;
  const myPowers = state.powerUps?.[uid] || { reverse: 0, skip: 0 };

  const prevPhaseRef = useRef<string>(state.phase);
  const lastTickSecRef = useRef<number>(turnDuration);
  const autoBoomKeyRef = useRef<string>('');
  const actionLockRef = useRef<boolean>(false);
  const stateRef = useRef<MineState>(state);
  const playersRef = useRef(players);
  stateRef.current = state;
  playersRef.current = players;
  const isMarathonActive = room.marathon?.status === 'ACTIVE';

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  useEffect(() => {
    if (state.phase === 'setup') {
      setLocalCustomRange(state.setupCustomRange || '');
    }
  }, [state.phase, isHost]);

  useEffect(() => {
    if (!isHost || state.phase !== 'setup') return;
    if (localCustomRange === (state.setupCustomRange || '')) return;
    const timer = setTimeout(() => {
      void patchGameState('setupCustomRange', localCustomRange);
    }, 250);
    return () => clearTimeout(timer);
  }, [isHost, state.phase, localCustomRange, state.setupCustomRange]);

  function handleModeSwitch(nextMode: MineMode) {
    if (!isHost) return;
    sound.select();
    setLocalCustomRange('');
    const nextRange = nextMode === 'grid' ? defaultGridSize : defaultMaxRange;
    void updateGameState({
      ...state,
      mode: nextMode,
      maxRange: nextRange,
      setupCustomRange: '',
    });
  }

  useEffect(() => {
    setGuessInput('');
    setInputError('');
    actionLockRef.current = false;
  }, [state.turnCount, state.currentRound, state.phase]);

  // --- ODADAN ÇIKAN OYUNCUYU SIRADAN OTOMATİK DÜŞ (SIRASI OLMAYAN ÇIKSA BİLE) ---
  useEffect(() => {
    if (!isHost || state.phase !== 'playing' || !state.turnOrder.length) return;
    const connectedIds = new Set(players.map((p) => p.uid));
    const remainingOrder = state.turnOrder.filter((id) => connectedIds.has(id));
    if (remainingOrder.length === state.turnOrder.length) return;

    if (remainingOrder.length < 2) {
      // Kalan tek oyuncu varsa oyunu/turu kilitlemeden temiz sonlandır
      const updatedScores = { ...state.scores };
      if (remainingOrder.length === 1) {
        updatedScores[remainingOrder[0]] =
          (updatedScores[remainingOrder[0]] || 0) + survivalPoints;
      }
      void updateGameState({
        ...state,
        phase: 'finished',
        turnOrder: remainingOrder,
        scores: updatedScores,
      });
      return;
    }

    const activeStillConnected = Boolean(activePlayerUid && connectedIds.has(activePlayerUid));
    const nextIndex = activeStillConnected
      ? Math.max(0, remainingOrder.indexOf(activePlayerUid))
      : state.turnDirection === -1
      ? (state.turnIndex - 1 + remainingOrder.length) % remainingOrder.length
      : state.turnIndex % remainingOrder.length;

    void updateGameState({
      ...state,
      turnOrder: remainingOrder,
      turnIndex: nextIndex,
      turnStartedAt: activeStillConnected ? state.turnStartedAt : Date.now(),
    });
  }, [isHost, state.phase, activePlayerUid, players.length, state.turnOrder.length]);

  // --- HAMLE SAYACI (SÜRE DOLARSA MAYIN PATLAR) ---
  useEffect(() => {
    if (state.phase !== 'playing' || !state.turnStartedAt) {
      setTimeLeft(turnDuration);
      return;
    }

    lastTickSecRef.current = turnDuration;
    const turnKey = `${state.currentRound}-${state.turnCount}-${state.turnStartedAt}`;

    const tick = () => {
      const elapsed = Math.floor((Date.now() - state.turnStartedAt) / 1000);
      const remaining = Math.min(turnDuration, Math.max(0, turnDuration - elapsed));
      setTimeLeft(remaining);

      if (remaining !== lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        if (remaining > 0 && remaining <= 4 && isMyTurn) {
          sound.urgentTick();
        }
      }

      if (remaining === 0 && isHost && activePlayerUid && autoBoomKeyRef.current !== turnKey) {
        autoBoomKeyRef.current = turnKey;
        handleExplode(activePlayerUid, 'timeout').catch(() => {
          autoBoomKeyRef.current = '';
        });
      }
    };

    tick();
    const interval = setInterval(tick, 250);

    return () => clearInterval(interval);
  }, [
    state.phase,
    state.turnStartedAt,
    state.currentRound,
    state.turnCount,
    isHost,
    isMyTurn,
    activePlayerUid,
  ]);

  // --- FAZ SES EFEKTLERİ ---
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'round_over' && state.phase === 'round_over') {
      if (state.explodedUid === uid) {
        sound.boom();
      } else {
        sound.correct();
      }
    }

    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase]);

  async function handleStartGame(
    overrideMode?: MineMode,
    overrideRange?: number,
    overrideRounds?: number,
    overrideMines?: number,
    overrideHints?: boolean
  ) {
    if (!isHost) return;
    sound.swoosh();

    const mode = overrideMode ?? selectedMode;
    const parsedCustom = parseInt(localCustomRange.trim(), 10);
    const rawRange =
      overrideRange ??
      (!Number.isNaN(parsedCustom) && localCustomRange.trim() !== ''
        ? parsedCustom
        : selectedRange);

    const range =
      mode === 'grid'
        ? Math.min(64, Math.max(9, rawRange))
        : Math.min(5000, Math.max(10, rawRange));

    const rounds = overrideRounds ?? selectedRounds;
    const mineCnt = overrideMines ?? selectedMineCount;
    const hints = overrideHints ?? showHints;

    const order = players.map((p) => p.uid);
    const initialScores: Record<string, number> = {};
    const initialPowers: Record<string, PowerUps> = {};
    players.forEach((p) => {
      initialScores[p.uid] = 0;
      initialPowers[p.uid] = { reverse: 1, skip: 1 };
    });

    autoBoomKeyRef.current = '';
    const board = buildRoundBoard(mode, range, mineCnt, defaultMinRange);

    await updateGameState({
      phase: 'playing',
      mode,
      maxRange: range,
      setupCustomRange: localCustomRange,
      totalRounds: rounds,
      currentRound: 1,
      ...board,
      showHints: hints,
      turnOrder: order,
      turnIndex: 0,
      turnDirection: 1,
      turnCount: 0,
      turnStartedAt: Date.now(),
      history: [],
      explodedUid: null,
      explodedReason: null,
      explodedCell: null,
      powerUps: initialPowers,
      scores: initialScores,
      tiedPlayerIds: [],
      configSnapshot: buildGameSnapshot('hot-cold'),
    });
  }

  async function handleExplode(
    victimUid: string,
    reason: 'mine' | 'timeout',
    guessedOrCellVal?: number
  ) {
    const latestState = stateRef.current;
    const latestPlayers = playersRef.current;
    if (latestState.phase !== 'playing') return;
    const victimName = latestPlayers.find((p) => p.uid === victimUid)?.name || 'Oyuncu';

    const updatedScores = { ...latestState.scores };
    const activeIds = new Set(latestState.turnOrder);
    latestPlayers.forEach((p) => {
      if (p.uid !== victimUid && activeIds.has(p.uid)) {
        updatedScores[p.uid] = (updatedScores[p.uid] || 0) + survivalPoints;
      }
    });
    if (boomPenalty > 0 && activeIds.has(victimUid)) {
      updatedScores[victimUid] = Math.max(0, (updatedScores[victimUid] || 0) - boomPenalty);
    }

    const boomRecord: MoveRecord = {
      uid: victimUid,
      name: victimName,
      type: reason === 'timeout' ? 'timeout' : 'boom',
      ...(typeof guessedOrCellVal === 'number' ? { value: guessedOrCellVal } : {}),
    };

    await updateGameState({
      ...latestState,
      phase: 'round_over',
      explodedUid: victimUid,
      explodedReason: reason,
      explodedCell: guessedOrCellVal ?? null,
      scores: updatedScores,
      history: [boomRecord, ...(latestState.history || [])].slice(0, 12),
    });
  }

  // --- MAYIN TARLASI MODU: KUTU AÇMA ---
  async function handleOpenGridCell(cellNum: number) {
    if (!isMyTurn || state.mode !== 'grid' || actionLockRef.current) return;

    const openedCells = state.openedCells || {};
    if (openedCells[String(cellNum)]) return;

    actionLockRef.current = true;
    try {
      const mineCells = state.mineCells || [];
      const mineSet = new Set(mineCells);

      if (mineSet.has(cellNum)) {
        await handleExplode(uid, 'mine', cellNum);
        return;
      }

      sound.select();
      const myName = players.find((p) => p.uid === uid)?.name || 'Oyuncu';
      const adjacent = countAdjacentMines(cellNum, state.maxRange, state.gridCols, mineSet);
      const nextOpened: Record<string, OpenedCell> = {
        ...openedCells,
        [String(cellNum)]: { uid, adjacent },
      };

      const record: MoveRecord = {
        uid,
        name: myName,
        type: 'cell',
        value: cellNum,
        adjacent,
      };

      const totalSafe = state.maxRange - mineCells.length;
      const openedCount = Object.keys(nextOpened).length;

      if (openedCount >= totalSafe) {
        const updatedScores = { ...state.scores };
        const activeIds = new Set(state.turnOrder);
        players.forEach((p) => {
          if (activeIds.has(p.uid)) {
            updatedScores[p.uid] = (updatedScores[p.uid] || 0) + survivalPoints;
          }
        });

        await updateGameState({
          ...state,
          phase: 'round_over',
          openedCells: nextOpened,
          explodedUid: null,
          explodedReason: 'cleared',
          explodedCell: null,
          scores: updatedScores,
          history: [record, ...(state.history || [])].slice(0, 12),
        });
        return;
      }

      const nextIdx = getNextIndex(state.turnIndex, state.turnDirection, state.turnOrder.length);

      await updateGameState({
        ...state,
        openedCells: nextOpened,
        turnIndex: nextIdx,
        turnCount: state.turnCount + 1,
        turnStartedAt: Date.now(),
        history: [record, ...(state.history || [])].slice(0, 12),
      });
    } catch {
      actionLockRef.current = false;
    }
  }

  // --- ARALIK MODU: SAYI TAHMİNİ ---
  async function handleSubmitGuess(e: React.FormEvent) {
    e.preventDefault();
    if (!isMyTurn || state.mode !== 'range' || actionLockRef.current) return;

    const val = parseInt(guessInput.trim(), 10);
    if (Number.isNaN(val)) {
      setInputError('Geçerli bir tam sayı yaz.');
      return;
    }
    if (val < state.minBound || val > state.maxBound) {
      setInputError(`Sayı ${state.minBound} ile ${state.maxBound} arasında olmalı.`);
      return;
    }

    setInputError('');
    actionLockRef.current = true;
    try {
      if (val === state.mine) {
        await handleExplode(uid, 'mine', val);
        return;
      }

      sound.select();
      const myName = players.find((p) => p.uid === uid)?.name || 'Oyuncu';
      const isBelow = val < state.mine;
      const nextMin = isBelow ? Math.max(state.minBound, val + 1) : state.minBound;
      const nextMax = !isBelow ? Math.min(state.maxBound, val - 1) : state.maxBound;
      const nextIdx = getNextIndex(state.turnIndex, state.turnDirection, state.turnOrder.length);

      const record: MoveRecord = {
        uid,
        name: myName,
        type: 'guess',
        value: val,
        direction: isBelow ? 'up' : 'down',
      };

      await updateGameState({
        ...state,
        minBound: nextMin,
        maxBound: nextMax,
        turnIndex: nextIdx,
        turnCount: state.turnCount + 1,
        turnStartedAt: Date.now(),
        history: [record, ...(state.history || [])].slice(0, 12),
      });
    } catch {
      actionLockRef.current = false;
    }
  }

  async function handleUsePower(power: 'reverse' | 'skip') {
    if (!isMyTurn || actionLockRef.current) return;
    if (power === 'reverse' && myPowers.reverse <= 0) return;
    if (power === 'skip' && myPowers.skip <= 0) return;

    actionLockRef.current = true;
    try {
      sound.tieBreaker();
      const myName = players.find((p) => p.uid === uid)?.name || 'Oyuncu';

      const nextDir: 1 | -1 =
        power === 'reverse' ? (state.turnDirection === 1 ? -1 : 1) : state.turnDirection;
      const nextIdx = getNextIndex(state.turnIndex, nextDir, state.turnOrder.length);

      const updatedPowers: Record<string, PowerUps> = {
        ...state.powerUps,
        [uid]: {
          reverse: power === 'reverse' ? myPowers.reverse - 1 : myPowers.reverse,
          skip: power === 'skip' ? myPowers.skip - 1 : myPowers.skip,
        },
      };

      const record: MoveRecord = {
        uid,
        name: myName,
        type: power,
      };

      await updateGameState({
        ...state,
        turnDirection: nextDir,
        turnIndex: nextIdx,
        turnCount: state.turnCount + 1,
        turnStartedAt: Date.now(),
        powerUps: updatedPowers,
        history: [record, ...(state.history || [])].slice(0, 12),
      });
    } catch {
      actionLockRef.current = false;
    }
  }

  async function handleNextRound() {
    if (!isHost || state.phase !== 'round_over' || actionLockRef.current) return;
    actionLockRef.current = true;

    try {
      if (state.currentRound >= state.totalRounds || players.length < 2) {
        const checkList = isTieBreaker
          ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
          : players;
        const maxScore =
          checkList.length > 0
            ? Math.max(...checkList.map((p) => state.scores?.[p.uid] || 0))
            : 0;
        const leaders = checkList.filter((p) => (state.scores?.[p.uid] || 0) === maxScore);

        if (leaders.length > 1) {
          sound.tieBreaker();
          autoBoomKeyRef.current = '';
          const board = buildRoundBoard(
        state.mode,
        state.maxRange,
        state.mineCount,
        defaultMinRange
      );
          await updateGameState({
            ...state,
            phase: 'playing',
            currentRound: state.currentRound + 1,
            ...board,
            turnOrder: leaders.map((l) => l.uid),
            turnIndex: 0,
            turnDirection: 1,
            turnCount: 0,
            turnStartedAt: Date.now(),
            history: [],
            explodedUid: null,
            explodedReason: null,
            explodedCell: null,
            tiedPlayerIds: leaders.map((l) => l.uid),
          });
          return;
        }

        await updateGameState({
          ...state,
          phase: 'finished',
        });
        return;
      }

      const baseOrder = players.map((p) => p.uid);
      if (baseOrder.length === 0) return;
      const shift = state.currentRound % baseOrder.length;
      const rotatedOrder = [...baseOrder.slice(shift), ...baseOrder.slice(0, shift)];
      autoBoomKeyRef.current = '';
      const board = buildRoundBoard(
        state.mode,
        state.maxRange,
        state.mineCount,
        defaultMinRange
      );

      await updateGameState({
        ...state,
        phase: 'playing',
        currentRound: state.currentRound + 1,
        ...board,
        turnOrder: rotatedOrder,
        turnIndex: 0,
        turnDirection: 1,
        turnCount: 0,
        turnStartedAt: Date.now(),
        history: [],
        explodedUid: null,
        explodedReason: null,
        explodedCell: null,
        tiedPlayerIds: [],
      });
    } catch {
      actionLockRef.current = false;
    }
  }

  const sortedPlayers = [...players].sort(
    (a, b) => (state.scores?.[b.uid] || 0) - (state.scores?.[a.uid] || 0)
  );

  const TopStatusBar = (
    <div className="flex items-center justify-between gap-2 pb-3.5 mb-5 border-b border-zinc-200 dark:border-zinc-800/90">
      <div className="flex items-center gap-2">
        <AnimatedScoreBadge score={state.scores?.[uid] || 0} accent="rose" />
        <span className="px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 font-bold text-xs">
          🔄{myPowers.reverse} • ⏭️{myPowers.skip}
        </span>
      </div>
      <button
        onClick={toggleMute}
        className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200 transition cursor-pointer"
      >
        {muted ? '🔇 Ses Kapalı' : '🔊 Ses Açık'}
      </button>
    </div>
  );

  // --- EKRAN 1: KURULUM (CANLI İZLENEBİLİR) ---
  if (state.phase === 'setup') {
    const activePresets = selectedMode === 'grid' ? GRID_PRESETS : RANGE_PRESETS;

    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-400">
              Sabotaj & Gerilim
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
              💣 Mayına Bastın!
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!isHost && (
              <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-800 dark:text-rose-300 border border-rose-400/35">
                👀 Canlı İzleme
              </span>
            )}
            <button
              onClick={toggleMute}
              className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              {muted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>

        <div className="space-y-5">
          {/* MOD SEÇİCİ */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              Oyun Modu
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!isHost}
                onClick={() => handleModeSwitch('grid')}
                className={`text-left p-3.5 rounded-2xl border-2 transition ${
                  isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                } ${
                  selectedMode === 'grid'
                    ? 'bg-rose-500/12 dark:bg-rose-500/18 border-rose-500 shadow-sm'
                    : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-black text-sm text-zinc-900 dark:text-white">
                    💣 Mayın Tarlası Modu
                  </span>
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-600 text-white">
                    YENİ
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-300">
                  Seçilen aralıkta kutular açılır, sırayla kutu seçilir; bombaya basan patlar!
                </p>
              </button>

              <button
                type="button"
                disabled={!isHost}
                onClick={() => handleModeSwitch('range')}
                className={`text-left p-3.5 rounded-2xl border-2 transition ${
                  isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                } ${
                  selectedMode === 'range'
                    ? 'bg-rose-500/12 dark:bg-rose-500/18 border-rose-500 shadow-sm'
                    : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-black text-sm text-zinc-900 dark:text-white">
                    🎯 Aralık Modu
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300">
                    KLASİK
                  </span>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-300">
                  Sırayla sayı söyleyip aralığı daraltın; gizli mayın sayısını söyleyen patlar!
                </p>
              </button>
            </div>
          </div>

          {/* ARALIK / KUTU SAYISI */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              {selectedMode === 'grid' ? 'Kutu Aralığı (1 – N)' : 'Mayın Tarlası Aralığı'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {activePresets.map((rng) => {
                const active = displayCustomRange === '' && selectedRange === rng;
                return (
                  <button
                    key={rng}
                    type="button"
                    disabled={!isHost}
                    onClick={() => {
                      if (!isHost) return;
                      setLocalCustomRange('');
                      sound.select();
                      void patchGameState('maxRange', rng);
                      void patchGameState('setupCustomRange', '');
                    }}
                    className={`py-2.5 px-2 rounded-full font-extrabold text-xs sm:text-sm border transition ${
                      isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      active
                        ? 'bg-rose-600 dark:bg-rose-500 border-rose-700 dark:border-rose-400 text-white shadow-[0_3px_0_#881337]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    1 – {rng}
                  </button>
                );
              })}
              <input
                type="number"
                inputMode="numeric"
                readOnly={!isHost}
                min={selectedMode === 'grid' ? 9 : 10}
                max={selectedMode === 'grid' ? 64 : 5000}
                value={displayCustomRange}
                onChange={(e) => {
                  if (isHost) setLocalCustomRange(e.target.value);
                }}
                placeholder={selectedMode === 'grid' ? 'Özel (9-64)' : 'Özel'}
                className={`col-span-2 sm:col-span-1 min-w-0 py-2 px-3 rounded-full text-center font-mono font-extrabold text-xs bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-white focus:outline-none ${
                  isHost ? 'focus:border-rose-500' : 'cursor-default'
                }`}
              />
            </div>
          </div>

          {/* MAYIN TARLASI EK AYARLARI */}
          {selectedMode === 'grid' && (
            <div className="p-4 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80 space-y-3.5">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                  Gizli Mayın Sayısı
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {MINE_COUNTS.map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={!isHost}
                      onClick={() => {
                        if (!isHost) return;
                        sound.select();
                        void patchGameState('mineCount', cnt);
                      }}
                      className={`py-2 rounded-full font-extrabold text-xs border transition ${
                        isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                      } ${
                        selectedMineCount === cnt
                          ? 'bg-amber-500 border-amber-600 text-zinc-950'
                          : 'bg-white dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                      }`}
                    >
                      💣 {cnt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-700">
                <div>
                  <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
                    🧭 Komşu İpuçları (0-1-2)
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Açılan kutuda etrafındaki 8 komşuda kaç bomba olduğu yazar
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => {
                    if (!isHost) return;
                    sound.select();
                    void patchGameState('showHints', !showHints);
                  }}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-extrabold transition ${
                    isHost ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    showHints
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'bg-zinc-300 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {showHints ? 'Açık' : 'Kapalı'}
                </button>
              </div>
            </div>
          )}

          {/* TUR SAYISI */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              Tur Sayısı
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {[3, 5, 7].map((rnd) => (
                <button
                  key={rnd}
                  type="button"
                  disabled={!isHost}
                  onClick={() => {
                    if (!isHost) return;
                    sound.select();
                    void patchGameState('totalRounds', rnd);
                  }}
                  className={`py-2.5 rounded-full font-extrabold text-sm border transition ${
                    isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    selectedRounds === rnd
                      ? 'bg-rose-600 dark:bg-rose-500 border-rose-700 dark:border-rose-400 text-white shadow-[0_3px_0_#881337]'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  {rnd} Tur
                </button>
              ))}
            </div>
          </div>

          {isHost ? (
            <button
              onClick={() => handleStartGame()}
              className="w-full py-3.5 rounded-full bg-rose-600 hover:bg-rose-500 dark:bg-rose-500 dark:hover:bg-rose-400 font-display font-extrabold text-white shadow-[0_4px_0_#881337] bento-press transition cursor-pointer"
            >
              {selectedMode === 'grid' ? 'Mayın Tarlasını Kur ve Başla →' : 'Mayını Kur ve Başla →'}
            </button>
          ) : (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-400/35 text-center text-xs sm:text-sm font-bold text-rose-900 dark:text-rose-200 animate-pulse">
              👀 Host ayarları seçiyor — birazdan başlıyor...
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 2: AKTİF OYUN ---
  if (state.phase === 'playing') {
    const progressPct = (timeLeft / TURN_DURATION) * 100;
    const openedCells = state.openedCells || {};
    const openedCount = Object.keys(openedCells).length;
    const remainingSafe = state.maxRange - state.mineCount - openedCount;

    const isDangerZone =
      state.mode === 'grid'
        ? remainingSafe <= Math.max(2, players.length)
        : state.maxBound - state.minBound <= 5;
    const isLastChoice =
      state.mode === 'grid' ? remainingSafe <= 1 : state.minBound === state.maxBound;

    return (
      <div className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        {isTieBreaker && (
          <div className="p-3.5 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 text-sm font-bold animate-pop-in">
            🔥 UZATMA TURU! Sadece eşit puandaki liderler yarışıyor.
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex flex-wrap justify-between items-center gap-2 text-sm">
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-rose-100 dark:bg-rose-500/15 text-rose-900 dark:text-rose-300 font-bold text-xs">
                {isTieBreaker ? 'Uzatma Turu' : `Tur ${state.currentRound} / ${state.totalRounds}`}
              </span>
              <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                Yön: {state.turnDirection === 1 ? 'İleri ➔' : 'Geri ⬅'}
              </span>
            </div>
            <span
              className={`font-mono font-extrabold text-xs px-3 py-1 rounded-full ${
                timeLeft <= 4
                  ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-400 animate-pulse'
                  : 'bg-zinc-100 dark:bg-[#27272a] text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700'
              }`}
            >
              ⏱ {timeLeft}s
            </span>
          </div>

          <div className="w-full h-2.5 bg-zinc-200 dark:bg-[#27272a] rounded-full overflow-hidden p-0.5">
            <div
              className={`h-full rounded-full transition-all duration-300 ease-linear ${
                timeLeft <= 4 ? 'bg-rose-600' : 'bg-gradient-to-r from-rose-500 to-amber-500'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* SIRA & DURUM BANNERI */}
        <div
          className={`p-4 sm:p-5 rounded-3xl border text-center space-y-2 transition ${
            isDangerZone
              ? 'bg-rose-100 dark:bg-rose-500/15 border-rose-400'
              : 'bg-zinc-100 dark:bg-[#27272a]/80 border-zinc-200 dark:border-zinc-700/80'
          }`}
        >
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            {state.mode === 'grid'
              ? isLastChoice
                ? '💀 SON GÜVENLİ KUTU KALDI! DİKKAT ET!'
                : `💣 Sahada ${state.mineCount} Mayın Gizli • Kalan Güvenli Kutu: ${remainingSafe}`
              : isLastChoice
              ? '💀 TEK SAYI KALDI! KARTIN YOKSA PATLADIN!'
              : isDangerZone
              ? '🚨 TEHLİKE BÖLGESİ!'
              : 'Mayın Bu Aralıkta Gizli'}
          </div>

          {state.mode === 'range' && (
            <div className="text-4xl font-black font-mono text-zinc-900 dark:text-white tracking-tight">
              {state.minBound} <span className="text-rose-600 dark:text-rose-400">—</span>{' '}
              {state.maxBound}
            </div>
          )}

          <div>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3.5 py-1 rounded-full border ${
                isMyTurn
                  ? 'bg-rose-600 text-white border-rose-700 animate-pulse'
                  : 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700'
              }`}
            >
              {isMyTurn
                ? state.mode === 'grid'
                  ? '💣 Sıra Sende! Güvenli Bir Kutuya Bas'
                  : '💣 Sıra Sende! Basmadan Geç'
                : `⏳ Sıra: ${activePlayer?.avatar || '🎮'} ${activePlayer?.name || '...'}`}
            </span>
          </div>
        </div>

        {/* MOD 1: MAYIN TARLASI IZGARASI */}
        {state.mode === 'grid' ? (
          <div
            className="grid gap-1.5 sm:gap-2"
            style={{ gridTemplateColumns: `repeat(${state.gridCols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: state.maxRange }, (_, idx) => {
              const cellNum = idx + 1;
              const opened = openedCells[String(cellNum)];
              const opener = opened ? playersMap[opened.uid] : undefined;

              if (opened) {
                return (
                  <div
                    key={cellNum}
                    className="min-w-0 aspect-square rounded-xl bg-zinc-200/80 dark:bg-zinc-900/90 border border-zinc-300 dark:border-zinc-800 flex flex-col items-center justify-center select-none animate-pop-in"
                  >
                    {state.showHints ? (
                      <span
                        className={`text-sm sm:text-lg font-black leading-none ${getHintColor(
                          opened.adjacent
                        )}`}
                      >
                        {opened.adjacent === 0 ? '·' : opened.adjacent}
                      </span>
                    ) : (
                      <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 leading-none">
                        ✓
                      </span>
                    )}
                    <span className="text-[10px] leading-none mt-0.5 opacity-85">
                      {opener?.avatar || '✓'}
                    </span>
                  </div>
                );
              }

              return (
                <button
                  key={cellNum}
                  type="button"
                  disabled={!isMyTurn}
                  onClick={() => handleOpenGridCell(cellNum)}
                  className={`min-w-0 aspect-square rounded-xl border font-mono font-extrabold text-xs sm:text-sm flex items-center justify-center transition select-none ${
                    isMyTurn
                      ? 'bg-white dark:bg-[#27272a] hover:bg-rose-50 dark:hover:bg-rose-500/15 border-zinc-300 dark:border-zinc-700 hover:border-rose-500 text-zinc-900 dark:text-zinc-100 shadow-sm bento-press cursor-pointer'
                      : 'bg-zinc-100/90 dark:bg-[#222227] border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 cursor-not-allowed'
                  }`}
                >
                  {cellNum}
                </button>
              );
            })}
          </div>
        ) : (
          /* MOD 2: ARALIK MODU TAHMİN FORMU */
          <form onSubmit={handleSubmitGuess} className="space-y-2">
            <div className="flex items-stretch gap-2 w-full">
              <input
                type="number"
                inputMode="numeric"
                min={state.minBound}
                max={state.maxBound}
                value={guessInput}
                onChange={(e) => {
                  setGuessInput(e.target.value);
                  setInputError('');
                }}
                disabled={!isMyTurn}
                placeholder={
                  isMyTurn
                    ? `${state.minBound} - ${state.maxBound}`
                    : `${activePlayer?.name || 'Oyuncu'} bekliyor...`
                }
                className="min-w-0 flex-1 px-3.5 py-3.5 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700/80 text-zinc-900 dark:text-white text-base sm:text-lg font-mono font-extrabold placeholder-zinc-500 focus:outline-none focus:border-rose-600 dark:focus:border-rose-400 disabled:opacity-45"
              />
              <button
                type="submit"
                disabled={!isMyTurn || guessInput.trim() === ''}
                className="shrink-0 px-4 sm:px-6 py-3.5 rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-display font-extrabold text-sm shadow-[0_4px_0_#881337] bento-press transition cursor-pointer"
              >
                Gönder
              </button>
            </div>
            {inputError && (
              <p className="text-xs font-bold text-rose-600 dark:text-rose-400 px-1 animate-shake">
                {inputError}
              </p>
            )}
          </form>
        )}

        {/* GÜÇ KARTLARI */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handleUsePower('reverse')}
            disabled={!isMyTurn || myPowers.reverse <= 0}
            className="py-3 px-3 rounded-2xl bg-amber-100 dark:bg-amber-500/20 hover:bg-amber-200 dark:hover:bg-amber-500/30 border border-amber-400/70 text-amber-950 dark:text-amber-200 font-extrabold text-xs disabled:opacity-35 disabled:cursor-not-allowed bento-press transition cursor-pointer"
          >
            🔄 Yön Değiştir ({myPowers.reverse})
          </button>
          <button
            type="button"
            onClick={() => handleUsePower('skip')}
            disabled={!isMyTurn || myPowers.skip <= 0}
            className="py-3 px-3 rounded-2xl bg-sky-100 dark:bg-sky-500/20 hover:bg-sky-200 dark:hover:bg-sky-500/30 border border-sky-400/70 text-sky-950 dark:text-sky-200 font-extrabold text-xs disabled:opacity-35 disabled:cursor-not-allowed bento-press transition cursor-pointer"
          >
            ⏭️ Pas Geç ({myPowers.skip})
          </button>
        </div>

        {/* SON HAMLELER */}
        <div className="space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            Son Hamleler
          </div>
          {state.history && state.history.length > 0 ? (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {state.history.map((item, idx) => (
                <div
                  key={`${item.uid}-${idx}`}
                  className="flex justify-between items-center gap-2 p-3 rounded-2xl bg-zinc-100 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/70 text-xs sm:text-sm animate-fade-in-up"
                >
                  <span className="font-bold text-zinc-900 dark:text-white truncate">
                    {item.name}
                  </span>
                  {item.type === 'guess' && (
                    <span className="shrink-0 font-mono font-black text-emerald-700 dark:text-emerald-300">
                      {item.value} • Güvenli ✓ ({item.direction === 'up' ? 'Yukarı ↑' : 'Aşağı ↓'})
                    </span>
                  )}
                  {item.type === 'cell' && (
                    <span className="shrink-0 font-mono font-black text-emerald-700 dark:text-emerald-300">
                      Kutu #{item.value} • Temiz ✓
                      {state.showHints ? ` (${item.adjacent} mayın)` : ''}
                    </span>
                  )}
                  {item.type === 'reverse' && (
                    <span className="shrink-0 text-xs font-extrabold text-amber-800 dark:text-amber-300">
                      🔄 Yönü Ters Çevirdi!
                    </span>
                  )}
                  {item.type === 'skip' && (
                    <span className="shrink-0 text-xs font-extrabold text-sky-800 dark:text-sky-300">
                      ⏭️ Pas Geçti!
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-zinc-100/70 dark:bg-[#27272a]/40 border border-zinc-200 dark:border-zinc-800 text-center text-xs font-medium text-zinc-500 dark:text-zinc-400">
              İlk hamleyi bekliyoruz...
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 3: PATLAMA / TUR SONU ---
  if (state.phase === 'round_over') {
    const victim = players.find((p) => p.uid === state.explodedUid);
    const victimDisplayName =
      victim?.name || state.history?.[0]?.name || 'Oyuncu';
    const isCleared = state.explodedReason === 'cleared';
    const mineSet = new Set(state.mineCells || []);
    const openedCells = state.openedCells || {};

    return (
      <div className="space-y-5 animate-pop-in">
        {TopStatusBar}

        <div
          className={`p-6 rounded-3xl border text-center space-y-2 ${
            isCleared
              ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-400/70 animate-pop-in'
              : 'bg-rose-100 dark:bg-rose-500/15 border-rose-400/70 animate-shake'
          }`}
        >
          <div className="text-5xl">{isCleared ? '🎉' : '💥'}</div>
          <div
            className={`text-xs font-extrabold uppercase tracking-wider ${
              isCleared
                ? 'text-emerald-800 dark:text-emerald-300'
                : 'text-rose-800 dark:text-rose-300'
            }`}
          >
            {isCleared
              ? 'Tüm Güvenli Kutular Açıldı!'
              : state.explodedReason === 'timeout'
              ? 'Süre Bitti — Mayın Elinde Patladı!'
              : 'Mayına Bastı!'}
          </div>
          <div className="text-2xl sm:text-3xl font-black text-zinc-900 dark:text-white">
            {isCleared
              ? 'HERKES HAYATTA KALDI!'
              : `${victim?.avatar ? `${victim.avatar} ` : ''}${victimDisplayName} PATLADI!`}
          </div>
          <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
            {state.mode === 'grid' ? (
              <>
                Gizli Mayınlar:{' '}
                <span className="font-mono font-black text-rose-700 dark:text-rose-300">
                  {(state.mineCells || []).join(', ')}
                </span>{' '}
                — Hayatta kalanlara +100 puan!
              </>
            ) : (
              <>
                Gizli Mayın:{' '}
                <span className="font-mono font-black text-rose-700 dark:text-rose-300">
                  {state.mine}
                </span>{' '}
                — Hayatta kalan herkese +100 puan!
              </>
            )}
          </p>
        </div>

        {/* MAYIN TARLASI TUR SONU İFŞASI */}
        {state.mode === 'grid' && (
          <div
            className="grid gap-1 sm:gap-1.5"
            style={{ gridTemplateColumns: `repeat(${state.gridCols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: state.maxRange }, (_, idx) => {
              const cellNum = idx + 1;
              const isBoomCell = state.explodedCell === cellNum;
              const isMine = mineSet.has(cellNum);
              const opened = openedCells[String(cellNum)];

              if (isBoomCell) {
                return (
                  <div
                    key={cellNum}
                    className="min-w-0 aspect-square rounded-lg bg-rose-600 text-white flex flex-col items-center justify-center font-mono text-[10px] font-black"
                  >
                    <span>💥</span>
                    <span>{cellNum}</span>
                  </div>
                );
              }

              if (isMine) {
                return (
                  <div
                    key={cellNum}
                    className="min-w-0 aspect-square rounded-lg bg-amber-500/25 border border-amber-500/60 text-amber-900 dark:text-amber-200 flex flex-col items-center justify-center font-mono text-[10px] font-black"
                  >
                    <span>💣</span>
                    <span>{cellNum}</span>
                  </div>
                );
              }

              return (
                <div
                  key={cellNum}
                  className={`min-w-0 aspect-square rounded-lg border flex items-center justify-center font-mono text-[10px] font-bold ${
                    opened
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                      : 'bg-zinc-100/70 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {cellNum}
                </div>
              );
            })}
          </div>
        )}

        <div className="p-4 rounded-2xl bg-zinc-100 dark:bg-[#09090b]/70 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            Güncel Puan Durumu
          </div>
          <div className="flex flex-wrap gap-2">
            {sortedPlayers.map((p, i) => (
              <div
                key={p.uid}
                className="px-3.5 py-1.5 rounded-full bg-white dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700 text-xs flex items-center gap-2"
              >
                <span className="text-zinc-600 dark:text-zinc-400 font-bold">#{i + 1}</span>
                <span className="font-bold text-zinc-900 dark:text-white">
                  {p.avatar ? `${p.avatar} ` : ''}
                  {p.name}
                </span>
                <span className="font-mono font-extrabold text-rose-700 dark:text-rose-300">
                  {state.scores?.[p.uid] || 0}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          {isHost ? (
            <button
              onClick={handleNextRound}
              className="px-6 py-2.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-display font-extrabold text-sm shadow-[0_4px_0_#881337] bento-press transition cursor-pointer"
            >
              {state.currentRound >= state.totalRounds ? 'Sonuçları Kontrol Et →' : 'Sonraki Tur →'}
            </button>
          ) : (
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Oda kurucusunun sonraki turu başlatması bekleniyor...
            </p>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 4: OYUN SONU PODYUMU ---
  return (
    <div className="space-y-6">
      <GamePodium
        subtitle="💣 Mayına Bastın!"
        players={players}
        scores={state.scores || {}}
        accent="rose"
      />

      {isMarathonActive ? (
        <p className="text-center text-xs font-bold text-amber-700 dark:text-amber-300 animate-pulse">
          🏆 Maraton puanları kaydediliyor...
        </p>
      ) : isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() =>
              handleStartGame(
                state.mode,
                state.maxRange,
                state.totalRounds,
                state.mineCount,
                state.showHints
              )
            }
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
          >
            Tekrar Oyna
          </button>
          <button
            onClick={() => updateGameState(DEFAULT_STATE as unknown as Record<string, unknown>)}
            className="py-3 px-4 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-display font-extrabold text-xs shadow-[0_4px_0_#881337] bento-press transition cursor-pointer"
          >
            Ayarları Değiştir
          </button>
          <button
            onClick={() => updateRoomStatus('LOBBY')}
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