import { useEffect, useRef, useState } from 'react';
import { AnimatedScoreBadge, GamePodium } from '../../core/components/GameUI';
import { getMuted, setMuted, sound } from '../../core/sound';
import { getNumParam, getStrParam } from '../../core/configSchema';
import { useAppConfig, useGameParams } from '../../core/useAppConfig';
import type { GameComponentProps } from '../../core/types';

type ThemeId = 'distinct' | 'animals' | 'food' | 'space';

interface MemoryCard {
  id: number;
  icon: string;
  matchedBy: string | null;
}

interface MemoryState {
  phase: 'setup' | 'playing' | 'tie_ready' | 'finished';
  setupGridMode?: 'preset' | 'custom';
  setupCustomRows?: string;
  setupCustomCols?: string;
  rows: number;
  cols: number;
  baseRows?: number;
  baseCols?: number;
  themeId: ThemeId;
  cards: MemoryCard[];
  flippedIndices: number[];
  isLocked: boolean;
  turnOrder: string[];
  turnIndex: number;
  turnCount: number;
  turnStartedAt: number;
  streak: number;
  scores: Record<string, number>;
  pairsFound: Record<string, number>;
  lastEvent: string;
  lastEventTone: 'good' | 'bad' | 'neutral';
  tiedPlayerIds: string[];
  tieBreakerRound: number;
}

const TURN_DURATION = 15;
const MISMATCH_DELAY_MS = 1250;

const PRESET_GRIDS = [
  { label: '4 × 4', sub: '16 kart', rows: 4, cols: 4 },
  { label: '4 × 5', sub: '20 kart', rows: 4, cols: 5 },
  { label: '6 × 6', sub: '36 kart', rows: 6, cols: 6 },
];

const THEMES: Record<ThemeId, { label: string; badge: string; icons: string[] }> = {
  distinct: {
    label: '🎯 Süper Belirgin',
    badge: 'Önerilen',
    icons: [
      '🍎', '🍌', '🍇', '🍕', '🍩', '🦁', '🐙', '🦋',
      '🐸', '🦉', '🚀', '🎸', '⚽', '👑', '💎', '🔥',
      '🌵', '🎈', '🎁', '⏰', '🧲', '🔑', '⚓', '☂️',
      '🚗', '✈️', '🚲', '🌈', '⛄', '👻', '🤖', '🧩',
    ],
  },
  animals: {
    label: '🐾 Hayvanlar',
    badge: 'Canlı',
    icons: [
      '🦁', '🐼', '🦊', '🐙', '🦋', '🐸', '🦉', '🐢',
      '🦄', '🐬', '🐧', '🐝', '🦀', '🦒', '🐘', '🦩',
      '🦖', '🦚', '🐞', '🦈', '🐨', '🦔', '🦘', '🦜',
    ],
  },
  food: {
    label: '🍕 Yiyecekler',
    badge: 'Lezzetli',
    icons: [
      '🍕', '🍔', '🌮', '🍩', '🍉', '🥑', '🧁', '🍣',
      '🥨', '🍓', '🍍', '🥐', '🧀', '🍿', '🌶️', '🥕',
      '🍒', '🥝', '🥞', '🍦', '🍪', '🥟', '🍋', '🥥',
    ],
  },
  space: {
    label: '🚀 Uzay & Macera',
    badge: 'Bilim',
    icons: [
      '🚀', '🪐', '👾', '🤖', '🛸', '⚡', '🔭', '💎',
      '🧭', '⚓', '🗺️', '🌋', '🧲', '🔋', '💡', '🛰️',
      '☄️', '🌙', '☀️', '🌈', '🧬', '🛡️', '⚔️', '🏆',
    ],
  },
};

const DEFAULT_STATE: MemoryState = {
  phase: 'setup',
  setupGridMode: 'preset',
  setupCustomRows: '4',
  setupCustomCols: '6',
  rows: 4,
  cols: 4,
  themeId: 'distinct',
  cards: [],
  flippedIndices: [],
  isLocked: false,
  turnOrder: [],
  turnIndex: 0,
  turnCount: 0,
  turnStartedAt: 0,
  streak: 0,
  scores: {},
  pairsFound: {},
  lastEvent: '',
  lastEventTone: 'neutral',
  tiedPlayerIds: [],
  tieBreakerRound: 0,
};

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildDeck(rows: number, cols: number, themeId: ThemeId): MemoryCard[] {
  const pairCount = (rows * cols) / 2;
  const primary = [...THEMES[themeId].icons];
  const fallback = THEMES.distinct.icons.filter((icon) => !primary.includes(icon));
  const pool = [...primary, ...fallback];

  const chosen = shuffleArray(pool).slice(0, pairCount);
  const doubled = shuffleArray([...chosen, ...chosen]);

  return doubled.map((icon, idx) => ({
    id: idx,
    icon,
    matchedBy: null,
  }));
}

export function MemoryMatch({
  room,
  uid,
  isHost,
  updateGameState,
  patchGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const { buildGameSnapshot } = useAppConfig();
  const gameParams = useGameParams('memory-match', room.gameState);
  const turnDuration = getNumParam(gameParams, 'turnDurationSec', TURN_DURATION);
  const mismatchDelayMs = getNumParam(gameParams, 'mismatchDelayMs', MISMATCH_DELAY_MS);
  const defaultGridSize = getStrParam(gameParams, 'defaultGridSize', '4x4');
  const matchPoints = getNumParam(gameParams, 'matchPoints', 100);
  const streakBonus = getNumParam(gameParams, 'streakBonus', 50);

  const [defRows, defCols] =
    defaultGridSize === '4x5' ? [4, 5] : defaultGridSize === '6x6' ? [6, 6] : [4, 4];

  const [localCustomRows, setLocalCustomRows] = useState<string>('4');
  const [localCustomCols, setLocalCustomCols] = useState<string>('6');
  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(turnDuration);

  const rawState = room.gameState as Partial<MemoryState> | undefined;
  const state: MemoryState = rawState?.phase
    ? { ...DEFAULT_STATE, ...(rawState as MemoryState) }
    : { ...DEFAULT_STATE, rows: defRows, cols: defCols, ...(rawState || {}) };

  const gridMode: 'preset' | 'custom' = state.setupGridMode || 'preset';
  const selectedRows: number = state.rows || defRows;
  const selectedCols: number = state.cols || defCols;
  const selectedTheme: ThemeId = state.themeId || 'distinct';
  const displayCustomRows = isHost ? localCustomRows : state.setupCustomRows || '4';
  const displayCustomCols = isHost ? localCustomCols : state.setupCustomCols || '6';

  const players = Object.values(room.players || {});
  const isTieBreaker = (state.tiedPlayerIds?.length || 0) > 0;
  const activePlayerUid = state.turnOrder?.[state.turnIndex];
  const activePlayer = players.find((p) => p.uid === activePlayerUid);
  const isMyTurn = state.phase === 'playing' && activePlayerUid === uid && !state.isLocked;

  const matchedCount = state.cards.filter((c) => c.matchedBy !== null).length / 2;
  const totalPairs = state.cards.length / 2;

  const clickLockRef = useRef<boolean>(false);
  const prevPhaseRef = useRef<string>(state.phase);
  const prevMatchedRef = useRef<number>(matchedCount);
  const prevLockedRef = useRef<boolean>(state.isLocked);
  const lastTickSecRef = useRef<number>(turnDuration);
  const autoTimeoutKeyRef = useRef<string>('');
  const stateRef = useRef<MemoryState>(state);
  stateRef.current = state;
  const isMarathonActive = room.marathon?.status === 'ACTIVE';

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  useEffect(() => {
    if (state.phase === 'setup') {
      setLocalCustomRows(state.setupCustomRows || '4');
      setLocalCustomCols(state.setupCustomCols || '6');
    }
  }, [state.phase, isHost]);

  useEffect(() => {
    if (!isHost || state.phase !== 'setup') return;
    if (localCustomRows === (state.setupCustomRows || '4')) return;
    const timer = setTimeout(() => {
      void patchGameState('setupCustomRows', localCustomRows);
    }, 250);
    return () => clearTimeout(timer);
  }, [isHost, state.phase, localCustomRows, state.setupCustomRows]);

  useEffect(() => {
    if (!isHost || state.phase !== 'setup') return;
    if (localCustomCols === (state.setupCustomCols || '6')) return;
    const timer = setTimeout(() => {
      void patchGameState('setupCustomCols', localCustomCols);
    }, 250);
    return () => clearTimeout(timer);
  }, [isHost, state.phase, localCustomCols, state.setupCustomCols]);

  useEffect(() => {
    clickLockRef.current = false;
  }, [state.flippedIndices.length, state.turnCount, state.isLocked, state.phase]);

  // --- SES EFEKTLERİ (SERİ YÜKSELİŞİ DAHİL) ---
  useEffect(() => {
    if (state.phase === 'playing') {
      if (matchedCount > prevMatchedRef.current) {
        sound.correct(Math.max(0, (state.streak || 1) - 1));
      }
      if (!prevLockedRef.current && state.isLocked) {
        sound.wrong();
      }
    }
    prevMatchedRef.current = matchedCount;
    prevLockedRef.current = state.isLocked;
  }, [matchedCount, state.isLocked, state.phase, state.streak]);

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'tie_ready' && state.phase === 'tie_ready') {
      sound.tieBreaker();
    }
    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase]);

  // --- HOST: YANLIŞ EŞLEŞMEDE 1.25 SN SONRA KARTLARI KAPAT & SIRAYI GEÇİR ---
  useEffect(() => {
    if (!isHost || state.phase !== 'playing' || !state.isLocked) return;

    const timer = setTimeout(() => {
      const latest = stateRef.current;
      if (latest.phase !== 'playing' || !latest.isLocked) return;
      const len = latest.turnOrder.length || 1;
      const nextIdx = (latest.turnIndex + 1) % len;
      void updateGameState({
        ...latest,
        flippedIndices: [],
        isLocked: false,
        streak: 0,
        turnIndex: nextIdx,
        turnCount: latest.turnCount + 1,
        turnStartedAt: Date.now(),
      });
    }, mismatchDelayMs);

    return () => clearTimeout(timer);
  }, [isHost, state.phase, state.isLocked, state.turnCount, mismatchDelayMs]);

  // --- HOST: ODADAN ÇIKAN OYUNCUYU SIRADAN OTOMATİK DÜŞ (SIRASI OLMAYAN ÇIKSA BİLE) ---
  useEffect(() => {
    if (!isHost || state.phase !== 'playing' || !state.turnOrder.length) return;
    const connectedIds = new Set(players.map((p) => p.uid));
    const remainingOrder = state.turnOrder.filter((id) => connectedIds.has(id));
    if (remainingOrder.length === state.turnOrder.length) return;

    if (remainingOrder.length < 2) {
      void updateGameState({
        ...state,
        phase: 'finished',
        turnOrder: remainingOrder,
        flippedIndices: [],
        isLocked: false,
        streak: 0,
        lastEvent: 'Rakip odadan ayrıldığı için oyun sonlandırıldı.',
        lastEventTone: 'neutral',
      });
      return;
    }

    const activeStillConnected = Boolean(activePlayerUid && connectedIds.has(activePlayerUid));
    if (activeStillConnected) {
      void updateGameState({
        ...state,
        turnOrder: remainingOrder,
        turnIndex: Math.max(0, remainingOrder.indexOf(activePlayerUid)),
        lastEvent: 'Bir oyuncu odadan ayrıldı, oyun kalanlarla devam ediyor.',
        lastEventTone: 'neutral',
      });
      return;
    }

    void updateGameState({
      ...state,
      turnOrder: remainingOrder,
      turnIndex: state.turnIndex % remainingOrder.length,
      flippedIndices: [],
      isLocked: false,
      streak: 0,
      turnCount: state.turnCount + 1,
      turnStartedAt: Date.now(),
      lastEvent: 'Bir oyuncu odadan ayrıldı, sıra otomatik geçti.',
      lastEventTone: 'neutral',
    });
  }, [isHost, state.phase, activePlayerUid, players.length, state.turnOrder.length, isTieBreaker]);

  // --- HAMLE SÜRESİ SAYACI ---
  useEffect(() => {
    if (state.phase !== 'playing' || !state.turnStartedAt || state.isLocked) {
      if (state.phase !== 'playing') setTimeLeft(turnDuration);
      return;
    }

    lastTickSecRef.current = turnDuration;
    const turnKey = `${state.tieBreakerRound}-${state.turnCount}-${state.turnStartedAt}`;

    const tick = () => {
      const elapsedMs = Date.now() - state.turnStartedAt;
      const elapsed = Math.floor(elapsedMs / 1000);
      const remaining = Math.min(turnDuration, Math.max(0, turnDuration - elapsed));
      setTimeLeft(remaining);

      if (remaining !== lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        if (remaining > 0 && remaining <= 4 && isMyTurn) {
          sound.urgentTick();
        }
      }

      // 650ms tolerans: son milisaniyedeki misafir kart eşleştirmesiyle çakışmayı önler
      if (
        elapsedMs >= turnDuration * 1000 + 650 &&
        isHost &&
        autoTimeoutKeyRef.current !== turnKey
      ) {
        const latest = stateRef.current;
        if (latest.phase !== 'playing' || latest.isLocked || latest.turnCount !== state.turnCount) {
          return;
        }
        autoTimeoutKeyRef.current = turnKey;
        const len = latest.turnOrder.length || 1;
        const timedOutName = activePlayer?.name || 'Oyuncu';
        void updateGameState({
          ...latest,
          flippedIndices: [],
          isLocked: false,
          streak: 0,
          turnIndex: (latest.turnIndex + 1) % len,
          turnCount: latest.turnCount + 1,
          turnStartedAt: Date.now(),
          lastEvent: `⏱ ${timedOutName} süreyi kaçırdı, sıra geçti!`,
          lastEventTone: 'bad',
        });
      }
    };

    tick();
    const interval = setInterval(tick, 250);

    return () => clearInterval(interval);
  }, [
    state.phase,
    state.turnStartedAt,
    state.turnCount,
    state.tieBreakerRound,
    state.isLocked,
    isHost,
    isMyTurn,
    activePlayer?.name,
  ]);

  const parsedCustomRows = parseInt(displayCustomRows, 10);
  const parsedCustomCols = parseInt(displayCustomCols, 10);
  const activeRows = gridMode === 'custom' ? parsedCustomRows : selectedRows;
  const activeCols = gridMode === 'custom' ? parsedCustomCols : selectedCols;
  const totalCustomCards =
    !Number.isNaN(activeRows) && !Number.isNaN(activeCols) ? activeRows * activeCols : 0;

  let customError = '';
  if (gridMode === 'custom') {
    if (Number.isNaN(parsedCustomRows) || Number.isNaN(parsedCustomCols)) {
      customError = 'Satır ve sütun için geçerli sayılar yaz.';
    } else if (
      parsedCustomRows < 2 ||
      parsedCustomRows > 8 ||
      parsedCustomCols < 2 ||
      parsedCustomCols > 8
    ) {
      customError = 'Satır ve sütun 2 ile 8 arasında olmalı.';
    } else if ((parsedCustomRows * parsedCustomCols) % 2 !== 0) {
      customError = `Toplam kart sayısı (${parsedCustomRows * parsedCustomCols}) çift olmalı! (Örn: 4×5 veya 4×6)`;
    }
  }

  async function handleStartGame(
    overrideRows?: number,
    overrideCols?: number,
    overrideTheme?: ThemeId
  ) {
    if (!isHost) return;
    if (overrideRows === undefined && customError) return;

    const rows = overrideRows ?? activeRows;
    const cols = overrideCols ?? activeCols;
    const theme = overrideTheme ?? selectedTheme;

    const order = shuffleArray(players.map((p) => p.uid));
    const initialScores: Record<string, number> = {};
    const initialPairs: Record<string, number> = {};
    players.forEach((p) => {
      initialScores[p.uid] = 0;
      initialPairs[p.uid] = 0;
    });

    autoTimeoutKeyRef.current = '';

    await updateGameState({
      phase: 'playing',
      setupGridMode: gridMode,
      setupCustomRows: localCustomRows,
      setupCustomCols: localCustomCols,
      rows,
      cols,
      baseRows: rows,
      baseCols: cols,
      themeId: theme,
      cards: buildDeck(rows, cols, theme),
      flippedIndices: [],
      isLocked: false,
      turnOrder: order,
      turnIndex: 0,
      turnCount: 0,
      turnStartedAt: Date.now(),
      streak: 0,
      scores: initialScores,
      pairsFound: initialPairs,
      lastEvent: `${rows}×${cols} masa kuruldu — ilk kartı aç!`,
      lastEventTone: 'neutral',
      tiedPlayerIds: [],
      tieBreakerRound: 0,
      configSnapshot: buildGameSnapshot('memory-match'),
    });
  }

  async function handleStartTieBreaker() {
    if (!isHost) return;
    const liveIds = new Set(players.map((p) => p.uid));
    const liveTiedIds = (state.tiedPlayerIds || []).filter((id) => liveIds.has(id));

    if (liveTiedIds.length < 2) {
      await updateGameState({
        ...state,
        phase: 'finished',
        tiedPlayerIds: liveTiedIds,
      });
      return;
    }

    autoTimeoutKeyRef.current = '';

    await updateGameState({
      ...state,
      phase: 'playing',
      baseRows: state.baseRows || state.rows,
      baseCols: state.baseCols || state.cols,
      rows: 3,
      cols: 4,
      cards: buildDeck(3, 4, state.themeId),
      flippedIndices: [],
      isLocked: false,
      turnOrder: shuffleArray(liveTiedIds),
      turnIndex: 0,
      turnCount: 0,
      turnStartedAt: Date.now(),
      streak: 0,
      tiedPlayerIds: liveTiedIds,
      lastEvent: '🔥 3×4 Uzatma Masası başladı! Liderlik için oyna.',
      lastEventTone: 'neutral',
      tieBreakerRound: (state.tieBreakerRound || 0) + 1,
    });
  }

  async function handleCardClick(cardIndex: number) {
    if (!isMyTurn || clickLockRef.current) return;
    const card = state.cards[cardIndex];
    if (!card || card.matchedBy !== null) return;
    if (state.flippedIndices.includes(cardIndex)) return;
    if (state.flippedIndices.length >= 2) return;

    clickLockRef.current = true;
    try {
      if (state.flippedIndices.length === 0) {
        sound.flip();
        await updateGameState({
          ...state,
          flippedIndices: [cardIndex],
        });
        return;
      }

      const firstIndex = state.flippedIndices[0];
      const firstCard = state.cards[firstIndex];
      if (!firstCard) {
        clickLockRef.current = false;
        return;
      }
      const myName = players.find((p) => p.uid === uid)?.name || 'Oyuncu';

      if (firstCard.icon === card.icon) {
        const nextStreak = (state.streak || 0) + 1;
        const gained = matchPoints + (nextStreak - 1) * streakBonus;

        const nextCards = state.cards.map((c, idx) =>
          idx === firstIndex || idx === cardIndex ? { ...c, matchedBy: uid } : c
        );

        const nextScores = {
          ...state.scores,
          [uid]: (state.scores?.[uid] || 0) + gained,
        };
        const nextPairs = {
          ...state.pairsFound,
          [uid]: (state.pairsFound?.[uid] || 0) + 1,
        };

        const allMatched = nextCards.every((c) => c.matchedBy !== null);

        if (allMatched) {
          const contenders = isTieBreaker
            ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
            : players;
          const maxScore =
            contenders.length > 0
              ? Math.max(...contenders.map((p) => nextScores[p.uid] || 0))
              : 0;
          const leaders = contenders.filter((p) => (nextScores[p.uid] || 0) === maxScore);

          if (leaders.length > 1) {
            await updateGameState({
              ...state,
              phase: 'tie_ready',
              cards: nextCards,
              flippedIndices: [],
              isLocked: false,
              streak: 0,
              scores: nextScores,
              pairsFound: nextPairs,
              tiedPlayerIds: leaders.map((l) => l.uid),
              lastEvent: `🔥 Eşitlik! ${leaders.map((l) => l.name).join(' ve ')} 3×4 uzatmaya gidiyor!`,
              lastEventTone: 'neutral',
            });
            return;
          }

          await updateGameState({
            ...state,
            phase: 'finished',
            cards: nextCards,
            flippedIndices: [],
            isLocked: false,
            streak: 0,
            scores: nextScores,
            pairsFound: nextPairs,
            lastEvent: `🏆 ${myName} son çifti buldu ve oyun bitti!`,
            lastEventTone: 'good',
          });
          return;
        }

        const streakLabel = nextStreak > 1 ? ` (${nextStreak}x Seri! +${gained})` : ` (+${gained})`;

        await updateGameState({
          ...state,
          cards: nextCards,
          flippedIndices: [],
          isLocked: false,
          streak: nextStreak,
          scores: nextScores,
          pairsFound: nextPairs,
          turnCount: state.turnCount + 1,
          turnStartedAt: Date.now(),
          lastEvent: `✨ ${myName} ${card.icon} çiftini buldu${streakLabel} — tekrar oynuyor!`,
          lastEventTone: 'good',
        });
        return;
      }

      await updateGameState({
        ...state,
        flippedIndices: [firstIndex, cardIndex],
        isLocked: true,
        lastEvent: `${myName} eşleştiremedi (${firstCard.icon} ≠ ${card.icon}) — sıra geçiyor...`,
        lastEventTone: 'bad',
      });
    } catch {
      clickLockRef.current = false;
    }
  }

  const sortedPlayers = [...players].sort(
    (a, b) => (state.scores?.[b.uid] || 0) - (state.scores?.[a.uid] || 0)
  );

  const TopStatusBar = (
    <div className="flex items-center justify-between pb-3.5 mb-5 border-b border-zinc-200 dark:border-zinc-800/90">
      <div className="flex items-center gap-2">
        <AnimatedScoreBadge score={state.scores?.[uid] || 0} accent="teal" />
        <span className="px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 font-bold text-xs">
          🃏 {matchedCount} / {totalPairs} Çift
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
    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-teal-700 dark:text-teal-400">
              Hafıza & Seri Bonusu
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
              🃏 Eşini Bul!
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!isHost && (
              <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-teal-500/15 text-teal-800 dark:text-teal-300 border border-teal-400/35">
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
          <p className="text-zinc-700 dark:text-zinc-300 text-sm font-medium">
            Sırayla iki kart aç; eşleşen çifti bulursan puanı kapar ve <b>bir hamle daha</b> kazanırsın! Üst üste eşleştirmeler ekstra seri bonusu verir. Eşitlikte <b>3×4 uzatma</b> açılır.
          </p>

          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              Masa Boyutu
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {PRESET_GRIDS.map((g) => {
                const active =
                  gridMode === 'preset' && selectedRows === g.rows && selectedCols === g.cols;
                return (
                  <button
                    key={g.label}
                    type="button"
                    disabled={!isHost}
                    onClick={() => {
                      if (!isHost) return;
                      sound.select();
                      void patchGameState('setupGridMode', 'preset');
                      void patchGameState('rows', g.rows);
                      void patchGameState('cols', g.cols);
                    }}
                    className={`py-2.5 px-3 rounded-2xl border text-center transition ${
                      isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      active
                        ? 'bg-teal-600 dark:bg-teal-500 border-teal-700 dark:border-teal-400 text-white shadow-[0_3px_0_#115e59]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    <div className="font-black text-sm">{g.label}</div>
                    <div
                      className={`text-[11px] font-bold ${
                        active ? 'text-teal-100' : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {g.sub}
                    </div>
                  </button>
                );
              })}

              <button
                type="button"
                disabled={!isHost}
                onClick={() => {
                  if (!isHost) return;
                  sound.select();
                  void patchGameState('setupGridMode', 'custom');
                }}
                className={`py-2.5 px-3 rounded-2xl border text-center transition ${
                  isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                } ${
                  gridMode === 'custom'
                    ? 'bg-teal-600 dark:bg-teal-500 border-teal-700 dark:border-teal-400 text-white shadow-[0_3px_0_#115e59]'
                    : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                }`}
              >
                <div className="font-black text-sm">✏️ Özel</div>
                <div
                  className={`text-[11px] font-bold ${
                    gridMode === 'custom' ? 'text-teal-100' : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Kendin yaz
                </div>
              </button>
            </div>

            {gridMode === 'custom' && (
              <div className="p-4 rounded-2xl bg-zinc-100 dark:bg-[#27272a]/70 border border-zinc-300 dark:border-zinc-700 space-y-2.5 animate-fade-in-up">
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      Satır (2–8)
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={8}
                      readOnly={!isHost}
                      value={displayCustomRows}
                      onChange={(e) => {
                        if (isHost) setLocalCustomRows(e.target.value);
                      }}
                      className={`w-full p-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-center font-mono font-black text-zinc-900 dark:text-white focus:outline-none ${
                        isHost ? 'focus:border-teal-500' : 'cursor-default'
                      }`}
                    />
                  </div>
                  <span className="font-black text-zinc-500 pt-5">×</span>
                  <div className="flex-1">
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      Sütun (2–8)
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={8}
                      readOnly={!isHost}
                      value={displayCustomCols}
                      onChange={(e) => {
                        if (isHost) setLocalCustomCols(e.target.value);
                      }}
                      className={`w-full p-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-center font-mono font-black text-zinc-900 dark:text-white focus:outline-none ${
                        isHost ? 'focus:border-teal-500' : 'cursor-default'
                      }`}
                    />
                  </div>
                </div>
                {customError ? (
                  <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                    ⚠️ {customError}
                  </p>
                ) : (
                  <p className="text-xs font-bold text-teal-700 dark:text-teal-300">
                    ✓ {activeRows} × {activeCols} = {totalCustomCards} kart ({totalCustomCards / 2} çift)
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              Kart Görselleri
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {(Object.keys(THEMES) as ThemeId[]).map((key) => {
                const t = THEMES[key];
                const active = selectedTheme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!isHost}
                    onClick={() => {
                      if (!isHost) return;
                      sound.select();
                      void patchGameState('themeId', key);
                    }}
                    className={`p-3 rounded-2xl border text-left space-y-1 transition ${
                      isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      active
                        ? 'bg-teal-50 dark:bg-teal-500/20 border-teal-600 dark:border-teal-400 ring-2 ring-teal-500/25'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-extrabold text-xs text-zinc-900 dark:text-white">
                        {t.label}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                        {t.badge}
                      </span>
                    </div>
                    <div className="text-base tracking-widest opacity-90">
                      {t.icons.slice(0, 6).join(' ')}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {isHost ? (
            <button
              onClick={() => handleStartGame()}
              disabled={Boolean(customError)}
              className="w-full py-3.5 rounded-full bg-teal-600 hover:bg-teal-500 dark:bg-teal-500 dark:hover:bg-teal-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-white shadow-[0_4px_0_#115e59] bento-press transition cursor-pointer"
            >
              Kartları Diz ve Başla →
            </button>
          ) : (
            <div className="p-3.5 rounded-2xl bg-teal-500/10 border border-teal-400/35 text-center text-xs sm:text-sm font-bold text-teal-900 dark:text-teal-200 animate-pulse">
              👀 Host ayarları seçiyor — birazdan başlıyor...
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 2: AKTİF OYUN MASASI ---
  if (state.phase === 'playing') {
    const progressPct = (timeLeft / Math.max(1, turnDuration)) * 100;
    const iconSizeClass =
      state.cols <= 4
        ? 'text-3xl sm:text-4xl'
        : state.cols <= 6
        ? 'text-xl sm:text-3xl'
        : 'text-lg sm:text-2xl';
    const gridGapClass = state.cols >= 7 ? 'gap-1.5' : 'gap-2 sm:gap-2.5';

    return (
      <div className="space-y-4 animate-fade-in-up">
        {TopStatusBar}

        {isTieBreaker && (
          <div className="p-3 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-bold animate-pop-in">
            🔥 3×4 UZATMA TURU #{state.tieBreakerRound}! Sadece eşit puandaki liderler yarışıyor.
          </div>
        )}

        <div className="space-y-2">
          <div className="flex justify-between items-center gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1 rounded-full border ${
                  isMyTurn
                    ? 'bg-teal-600 text-white border-teal-700'
                    : 'bg-zinc-100 dark:bg-[#27272a] text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700'
                }`}
              >
                {isMyTurn
                  ? '⚡ Sıra Sende!'
                  : state.isLocked
                  ? '👀 Kartlar Kontrol Ediliyor...'
                  : `⏳ Sıra: ${activePlayer?.name || '...'}`}
              </span>
              {state.streak > 0 && (
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-500/40 animate-pop-in">
                  🔥 {state.streak}x Seri
                </span>
              )}
            </div>

            <span
              className={`font-mono font-extrabold text-xs px-3 py-1 rounded-full ${
                timeLeft <= 4 && !state.isLocked
                  ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-400 animate-pulse'
                  : 'bg-zinc-100 dark:bg-[#27272a] text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700'
              }`}
            >
              ⏱ {timeLeft}s
            </span>
          </div>

          <div className="w-full h-2 bg-zinc-200 dark:bg-[#27272a] rounded-full overflow-hidden p-0.5">
            <div
              className={`h-full rounded-full transition-all duration-300 ease-linear ${
                timeLeft <= 4 ? 'bg-rose-500' : 'bg-gradient-to-r from-teal-500 to-cyan-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {state.lastEvent && (
          <div
            className={`px-3.5 py-2 rounded-2xl border text-xs font-bold ${
              state.lastEventTone === 'good'
                ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-900 dark:text-emerald-200'
                : state.lastEventTone === 'bad'
                ? 'bg-rose-100 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/40 text-rose-900 dark:text-rose-200'
                : 'bg-zinc-100 dark:bg-[#27272a]/70 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
            }`}
          >
            {state.lastEvent}
          </div>
        )}

        <div
          className={`grid ${gridGapClass} mx-auto max-w-2xl`}
          style={{ gridTemplateColumns: `repeat(${state.cols}, minmax(0, 1fr))` }}
        >
          {state.cards.map((card, idx) => {
            const isFlipped = state.flippedIndices.includes(idx);
            const isMatched = card.matchedBy !== null;
            const isRevealed = isFlipped || isMatched;
            const isMismatchHighlight = isFlipped && state.isLocked;
            const finderName = isMatched
              ? players.find((p) => p.uid === card.matchedBy)?.name
              : null;

            return (
              <button
                key={card.id}
                type="button"
                onClick={() => handleCardClick(idx)}
                disabled={!isMyTurn || isRevealed}
                className={`relative aspect-square rounded-2xl border-2 flex items-center justify-center select-none transition-all duration-200 ${
                  isMatched
                    ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-400/60 dark:border-emerald-500/40 opacity-85 scale-[0.97]'
                    : isMismatchHighlight
                    ? 'bg-rose-50 dark:bg-rose-500/20 border-rose-500 ring-2 ring-rose-500/30 animate-shake'
                    : isFlipped
                    ? 'bg-white dark:bg-zinc-900 border-teal-500 ring-2 ring-teal-500/30 scale-105 shadow-md'
                    : isMyTurn
                    ? 'bg-gradient-to-br from-teal-600 to-cyan-700 dark:from-teal-700 dark:to-cyan-900 border-teal-500/60 hover:scale-[1.03] hover:brightness-110 active:scale-95 cursor-pointer shadow-[0_3px_0_#115e59]'
                    : 'bg-gradient-to-br from-zinc-300 to-zinc-400 dark:from-zinc-700 dark:to-zinc-800 border-zinc-400/70 dark:border-zinc-600/70 cursor-not-allowed opacity-85'
                }`}
              >
                {isRevealed ? (
                  <>
                    <span className={`${iconSizeClass} leading-none animate-pop-in`}>
                      {card.icon}
                    </span>
                    {finderName && (
                      <span
                        title={finderName}
                        className="absolute bottom-1 right-1 text-[9px] font-black px-1.5 py-0.5 rounded-full bg-emerald-600 text-white leading-none max-w-[85%] truncate"
                      >
                        {finderName.slice(0, 3)}
                      </span>
                    )}
                  </>
                ) : (
                  <span
                    className={`font-black ${
                      state.cols >= 7 ? 'text-xs' : 'text-lg'
                    } ${isMyTurn ? 'text-white/80' : 'text-zinc-700/70 dark:text-white/65'}`}
                  >
                    ✦
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800/90 flex flex-wrap gap-2">
          {sortedPlayers.map((p) => {
            const isCurrent = p.uid === activePlayerUid;
            return (
              <div
                key={p.uid}
                className={`px-3 py-1.5 rounded-full border text-xs flex items-center gap-2 transition ${
                  isCurrent
                    ? 'bg-teal-100 dark:bg-teal-500/20 border-teal-500 text-teal-950 dark:text-teal-200 font-extrabold'
                    : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300 font-bold'
                }`}
              >
                <span>
                  {isCurrent ? '▶ ' : ''}
                  {p.avatar ? `${p.avatar} ` : ''}
                  {p.name}
                </span>
                <span className="font-mono font-black text-teal-700 dark:text-teal-300">
                  {state.scores?.[p.uid] || 0}
                </span>
                <span className="text-[10px] opacity-70">
                  ({state.pairsFound?.[p.uid] || 0} çift)
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // --- EKRAN 3: EŞİTLİK — 3×4 UZATMA HAZIRLIĞI ---
  if (state.phase === 'tie_ready') {
    const tiedPlayers = players.filter((p) => state.tiedPlayerIds.includes(p.uid));

    return (
      <div className="space-y-5 text-center animate-pop-in">
        {TopStatusBar}

        <div className="p-6 rounded-3xl bg-amber-100 dark:bg-amber-500/15 border border-amber-400/70 space-y-2">
          <div className="text-5xl">🔥</div>
          <h3 className="text-2xl font-black text-zinc-900 dark:text-white">
            Liderlikte Eşitlik!
          </h3>
          <p className="text-sm font-bold text-amber-950 dark:text-amber-200">
            {tiedPlayers.map((p) => p.name).join(' ve ')} aynı puanda bitirdi. Kazananı belirlemek için <b>3×4 (12 kart)</b> uzatma masası açılıyor!
          </p>
        </div>

        <div className="space-y-2 text-left">
          {sortedPlayers.map((p, idx) => (
            <div
              key={p.uid}
              className="flex justify-between items-center p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700"
            >
              <span className="font-bold text-zinc-900 dark:text-white">
                #{idx + 1} {p.avatar ? `${p.avatar} ` : ''}
                {p.name}
              </span>
              <span className="font-mono font-extrabold text-teal-700 dark:text-teal-300">
                {state.scores?.[p.uid] || 0} puan ({state.pairsFound?.[p.uid] || 0} çift)
              </span>
            </div>
          ))}
        </div>

        {isHost ? (
          <button
            onClick={handleStartTieBreaker}
            className="w-full py-3.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#9a3412] bento-press transition cursor-pointer"
          >
            3×4 Uzatma Turunu Başlat 🔥
          </button>
        ) : (
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Oda kurucusunun 3×4 uzatma masasını başlatması bekleniyor...
          </p>
        )}
      </div>
    );
  }

  // --- EKRAN 4: OYUN SONU PODYUMU ---
  const displayRows = state.baseRows || state.rows;
  const displayCols = state.baseCols || state.cols;
  return (
    <div className="space-y-6">
      <GamePodium
        subtitle={`🃏 Eşini Bul! (${displayRows}×${displayCols})`}
        players={players}
        scores={state.scores || {}}
        accent="teal"
      />

      <div className="flex flex-wrap justify-center gap-2">
        {sortedPlayers.map((p) => (
          <span
            key={p.uid}
            className="px-3 py-1 rounded-full bg-zinc-100 dark:bg-[#27272a] border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-300"
          >
            {p.avatar ? `${p.avatar} ` : ''}
            {p.name}: <span className="font-mono text-teal-700 dark:text-teal-300">{state.pairsFound?.[p.uid] || 0} çift</span>
          </span>
        ))}
      </div>

      {isMarathonActive ? (
        <p className="text-center text-xs font-bold text-amber-700 dark:text-amber-300 animate-pulse">
          🏆 Maraton puanları kaydediliyor...
        </p>
      ) : isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() => handleStartGame(displayRows, displayCols, state.themeId)}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
          >
            Tekrar Oyna
          </button>
          <button
            onClick={() => updateGameState(DEFAULT_STATE as unknown as Record<string, unknown>)}
            className="py-3 px-4 rounded-full bg-teal-600 hover:bg-teal-500 text-white font-display font-extrabold text-xs shadow-[0_4px_0_#115e59] bento-press transition cursor-pointer"
          >
            Boyut / Tema Değiştir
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