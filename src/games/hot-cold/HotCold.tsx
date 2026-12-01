import { useEffect, useRef, useState } from 'react';
import { getMuted, setMuted, sound } from '../../core/sound';
import type { GameComponentProps } from '../../core/types';

interface MoveRecord {
  uid: string;
  name: string;
  type: 'guess' | 'reverse' | 'skip' | 'boom' | 'timeout';
  value?: number;
  direction?: 'up' | 'down';
}

interface PowerUps {
  reverse: number;
  skip: number;
}

interface MineState {
  phase: 'setup' | 'playing' | 'round_over' | 'finished';
  maxRange: number;
  totalRounds: number;
  currentRound: number;
  mine: number;
  minBound: number;
  maxBound: number;
  turnOrder: string[];
  turnIndex: number;
  turnDirection: 1 | -1;
  turnCount: number;
  turnStartedAt: number;
  history: MoveRecord[];
  explodedUid: string | null;
  explodedReason: 'mine' | 'timeout' | null;
  powerUps: Record<string, PowerUps>;
  scores: Record<string, number>;
  tiedPlayerIds: string[];
}

const TURN_DURATION = 12;

const DEFAULT_STATE: MineState = {
  phase: 'setup',
  maxRange: 100,
  totalRounds: 5,
  currentRound: 1,
  mine: 0,
  minBound: 1,
  maxBound: 100,
  turnOrder: [],
  turnIndex: 0,
  turnDirection: 1,
  turnCount: 0,
  turnStartedAt: 0,
  history: [],
  explodedUid: null,
  explodedReason: null,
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

export function HotCold({
  room,
  uid,
  isHost,
  updateGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const [selectedRange, setSelectedRange] = useState<number>(100);
  const [selectedRounds, setSelectedRounds] = useState<number>(5);
  const [guessInput, setGuessInput] = useState<string>('');
  const [inputError, setInputError] = useState<string>('');
  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(TURN_DURATION);

  const rawState = room.gameState as Partial<MineState> | undefined;
  const state: MineState = rawState?.phase
    ? { ...DEFAULT_STATE, ...(rawState as MineState) }
    : DEFAULT_STATE;

  const players = Object.values(room.players || {}) as Array<{ uid: string; name: string }>;
  const activePlayerUid = state.turnOrder?.[state.turnIndex];
  const activePlayer = players.find((p) => p.uid === activePlayerUid);
  const isMyTurn = state.phase === 'playing' && activePlayerUid === uid;
  const isTieBreaker = (state.tiedPlayerIds?.length || 0) > 0;
  const myPowers = state.powerUps?.[uid] || { reverse: 0, skip: 0 };

  const prevPhaseRef = useRef<string>(state.phase);
  const lastTickSecRef = useRef<number>(TURN_DURATION);
  const autoBoomKeyRef = useRef<string>('');

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  useEffect(() => {
    setGuessInput('');
    setInputError('');
  }, [state.turnCount, state.currentRound, state.phase]);

  // --- ODADAN ÇIKAN OYUNCUYU SIRADAN OTOMATİK DÜŞ ---
  useEffect(() => {
    if (!isHost || state.phase !== 'playing' || !state.turnOrder.length) return;
    const connectedIds = new Set(players.map((p) => p.uid));
    if (activePlayerUid && !connectedIds.has(activePlayerUid)) {
      const remainingOrder = state.turnOrder.filter((id) => connectedIds.has(id));
      if (remainingOrder.length < 2) return;
      updateGameState({
        ...state,
        turnOrder: remainingOrder,
        turnIndex: state.turnIndex % remainingOrder.length,
        turnStartedAt: Date.now(),
      });
    }
  }, [isHost, state.phase, activePlayerUid, players.length]);

  // --- HAMLE SAYACI (SÜRE DOLARSA MAYIN PATLAR) ---
  useEffect(() => {
    if (state.phase !== 'playing' || !state.turnStartedAt) {
      setTimeLeft(TURN_DURATION);
      return;
    }

    lastTickSecRef.current = TURN_DURATION;
    const turnKey = `${state.currentRound}-${state.turnCount}`;

    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - state.turnStartedAt) / 1000);
      const remaining = Math.max(0, TURN_DURATION - elapsed);
      setTimeLeft(remaining);

      if (remaining !== lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        if (remaining > 0 && remaining <= 4 && isMyTurn) {
          sound.urgentTick();
        }
      }

      if (remaining === 0 && isHost && activePlayerUid && autoBoomKeyRef.current !== turnKey) {
        autoBoomKeyRef.current = turnKey;
        handleExplode(activePlayerUid, 'timeout');
      }
    }, 250);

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
        sound.wrong();
      } else {
        sound.correct();
      }
    }

    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase]);

  // 1. Host: Oyunu Başlat
  async function handleStartGame(overrideRange?: number, overrideRounds?: number) {
    if (!isHost) return;
    const range = overrideRange ?? selectedRange;
    const rounds = overrideRounds ?? selectedRounds;

    const order = players.map((p) => p.uid);
    const initialScores: Record<string, number> = {};
    const initialPowers: Record<string, PowerUps> = {};
    players.forEach((p) => {
      initialScores[p.uid] = 0;
      initialPowers[p.uid] = { reverse: 1, skip: 1 };
    });

    autoBoomKeyRef.current = '';

    await updateGameState({
      phase: 'playing',
      maxRange: range,
      totalRounds: rounds,
      currentRound: 1,
      mine: randomInt(1, range),
      minBound: 1,
      maxBound: range,
      turnOrder: order,
      turnIndex: 0,
      turnDirection: 1,
      turnCount: 0,
      turnStartedAt: Date.now(),
      history: [],
      explodedUid: null,
      explodedReason: null,
      powerUps: initialPowers,
      scores: initialScores,
      tiedPlayerIds: [],
    });
  }

  // Patlama yardımcısı (mayına basma veya süre bitimi)
  async function handleExplode(victimUid: string, reason: 'mine' | 'timeout', guessedVal?: number) {
    if (state.phase !== 'playing') return;
    const victimName = players.find((p) => p.uid === victimUid)?.name || 'Oyuncu';

    const updatedScores = { ...state.scores };
    const activeIds = new Set(state.turnOrder);
    players.forEach((p) => {
      if (p.uid !== victimUid && activeIds.has(p.uid)) {
        updatedScores[p.uid] = (updatedScores[p.uid] || 0) + 100;
      }
    });

    const boomRecord: MoveRecord = {
      uid: victimUid,
      name: victimName,
      type: reason === 'timeout' ? 'timeout' : 'boom',
      value: guessedVal,
    };

    await updateGameState({
      ...state,
      phase: 'round_over',
      explodedUid: victimUid,
      explodedReason: reason,
      scores: updatedScores,
      history: [boomRecord, ...(state.history || [])].slice(0, 12),
    });
  }

  // 2. Aktif Oyuncu: Sayı Tahmini Gönderir
  async function handleSubmitGuess(e: React.FormEvent) {
    e.preventDefault();
    if (!isMyTurn) return;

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

    // MAYINA BASTI!
    if (val === state.mine) {
      sound.wrong();
      await handleExplode(uid, 'mine', val);
      return;
    }

    // GÜVENLİ HAMLE — ARALIĞI DARALT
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
  }

  // 3. Aktif Oyuncu: Yön Değiştir veya Pas Geç
  async function handleUsePower(power: 'reverse' | 'skip') {
    if (!isMyTurn) return;
    if (power === 'reverse' && myPowers.reverse <= 0) return;
    if (power === 'skip' && myPowers.skip <= 0) return;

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
  }

  // 4. Host: Sonraki Tur, Uzatma veya Bitiş
  async function handleNextRound() {
    if (!isHost) return;

    if (state.currentRound >= state.totalRounds) {
      const checkList = isTieBreaker
        ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
        : players;
      const maxScore = Math.max(...checkList.map((p) => state.scores?.[p.uid] || 0));
      const leaders = checkList.filter((p) => (state.scores?.[p.uid] || 0) === maxScore);

      if (leaders.length > 1) {
        sound.tieBreaker();
        autoBoomKeyRef.current = '';
        await updateGameState({
          ...state,
          phase: 'playing',
          currentRound: state.currentRound + 1,
          mine: randomInt(1, state.maxRange),
          minBound: 1,
          maxBound: state.maxRange,
          turnOrder: leaders.map((l) => l.uid),
          turnIndex: 0,
          turnDirection: 1,
          turnCount: 0,
          turnStartedAt: Date.now(),
          history: [],
          explodedUid: null,
          explodedReason: null,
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
    const shift = state.currentRound % baseOrder.length;
    const rotatedOrder = [...baseOrder.slice(shift), ...baseOrder.slice(0, shift)];
    autoBoomKeyRef.current = '';

    await updateGameState({
      ...state,
      phase: 'playing',
      currentRound: state.currentRound + 1,
      mine: randomInt(1, state.maxRange),
      minBound: 1,
      maxBound: state.maxRange,
      turnOrder: rotatedOrder,
      turnIndex: 0,
      turnDirection: 1,
      turnCount: 0,
      turnStartedAt: Date.now(),
      history: [],
      explodedUid: null,
      explodedReason: null,
      tiedPlayerIds: [],
    });
  }

  const sortedPlayers = [...players].sort(
    (a, b) => (state.scores?.[b.uid] || 0) - (state.scores?.[a.uid] || 0)
  );

  const TopStatusBar = (
    <div className="flex items-center justify-between pb-3.5 mb-5 border-b border-zinc-200 dark:border-zinc-800/90">
      <div className="flex items-center gap-2">
        <span className="px-3 py-1 rounded-full bg-rose-100 dark:bg-rose-500/20 border border-rose-300 dark:border-rose-400/35 text-rose-900 dark:text-rose-200 font-extrabold text-sm">
          {state.scores?.[uid] || 0} pts
        </span>
        <span className="px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 font-bold text-xs">
          🔄{myPowers.reverse} • ⏭️{myPowers.skip}
        </span>
      </div>
      <button
        onClick={toggleMute}
        className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200 transition"
      >
        {muted ? '🔇 Ses Kapalı' : '🔊 Ses Açık'}
      </button>
    </div>
  );

  // --- EKRAN 1: KURULUM ---
  if (state.phase === 'setup') {
    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-400">
              Ters Daralan Aralık & Sabotaj
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
              💣 Mayına Bastın!
            </h2>
          </div>
          <button
            onClick={toggleMute}
            className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200"
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>

        {isHost ? (
          <div className="space-y-5">
            <p className="text-zinc-700 dark:text-zinc-300 text-sm font-medium">
              Gizli bir mayın sayısı var! Sırayla sayı söyleyip aralığı daraltın; mayına basan veya süresi biten patlar, hayatta kalan herkes +100 puan alır. Sıkıştığında <b>Yön Değiştir</b> veya <b>Pas Geç</b> kartını kullan!
            </p>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Mayın Tarlası Aralığı
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {[100, 200, 500].map((rng) => (
                  <button
                    key={rng}
                    type="button"
                    onClick={() => {
                      setSelectedRange(rng);
                      sound.select();
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-sm border transition bento-press ${
                      selectedRange === rng
                        ? 'bg-rose-600 dark:bg-rose-500 border-rose-700 dark:border-rose-400 text-white shadow-[0_3px_0_#881337]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300 hover:border-zinc-400'
                    }`}
                  >
                    1 – {rng}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Tur Sayısı
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {[3, 5, 7].map((rnd) => (
                  <button
                    key={rnd}
                    type="button"
                    onClick={() => {
                      setSelectedRounds(rnd);
                      sound.select();
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-sm border transition bento-press ${
                      selectedRounds === rnd
                        ? 'bg-rose-600 dark:bg-rose-500 border-rose-700 dark:border-rose-400 text-white shadow-[0_3px_0_#881337]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300 hover:border-zinc-400'
                    }`}
                  >
                    {rnd} Tur
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => handleStartGame()}
              className="w-full py-3.5 rounded-full bg-rose-600 hover:bg-rose-500 dark:bg-rose-500 dark:hover:bg-rose-400 font-extrabold text-white shadow-[0_4px_0_#881337] bento-press transition"
            >
              Mayını Kur ve Başla →
            </button>
          </div>
        ) : (
          <div className="py-10 text-center space-y-2.5 bg-zinc-100 dark:bg-[#27272a]/50 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <div className="text-3xl animate-bounce">💣</div>
            <p className="text-zinc-800 dark:text-zinc-300 font-semibold">
              Oda kurucusu mayın tarlasını hazırlıyor...
            </p>
          </div>
        )}
      </div>
    );
  }

  // --- EKRAN 2: AKTİF OYUN ---
  if (state.phase === 'playing') {
    const progressPct = (timeLeft / TURN_DURATION) * 100;
    const isDangerZone = state.maxBound - state.minBound <= 5;
    const isLastNumber = state.minBound === state.maxBound;

    return (
      <div className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        {isTieBreaker && (
          <div className="p-3.5 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 text-sm font-bold animate-pop-in">
            🔥 UZATMA TURU! Sadece eşit puandaki liderler yarışıyor.
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex justify-between items-center text-sm">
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

        {/* DARALAN TEHLİKE ARALIĞI */}
        <div
          className={`p-6 rounded-3xl border text-center space-y-2 transition ${
            isDangerZone
              ? 'bg-rose-100 dark:bg-rose-500/15 border-rose-400 animate-pulse'
              : 'bg-zinc-100 dark:bg-[#27272a]/80 border-zinc-200 dark:border-zinc-700/80'
          }`}
        >
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            {isLastNumber
              ? '💀 TEK SAYI KALDI! KARTIN YOKSA PATLADIN!'
              : isDangerZone
              ? '🚨 TEHLİKE BÖLGESİ!'
              : 'Mayın Bu Aralıkta Gizli'}
          </div>
          <div className="text-4xl font-black font-mono text-zinc-900 dark:text-white tracking-tight">
            {state.minBound} <span className="text-rose-600 dark:text-rose-400">—</span>{' '}
            {state.maxBound}
          </div>
          <div className="pt-1">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3.5 py-1 rounded-full border ${
                isMyTurn
                  ? 'bg-rose-600 text-white border-rose-700'
                  : 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700'
              }`}
            >
              {isMyTurn ? '💣 Sıra Sende! Basmadan Geç' : `⏳ Sıra: ${activePlayer?.name || '...'}`}
            </span>
          </div>
        </div>

        {/* TAHMİN FORMU */}
        <form onSubmit={handleSubmitGuess} className="space-y-2">
          <div className="flex gap-2.5">
            <input
              type="number"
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
                  ? `${state.minBound} - ${state.maxBound} arası sayı...`
                  : `${activePlayer?.name || 'Oyuncu'} hamle yapıyor...`
              }
              className="flex-1 p-4 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700/80 text-zinc-900 dark:text-white text-lg font-mono font-extrabold placeholder-zinc-500 focus:outline-none focus:border-rose-600 dark:focus:border-rose-400 disabled:opacity-45"
            />
            <button
              type="submit"
              disabled={!isMyTurn || guessInput.trim() === ''}
              className="px-6 py-4 rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-extrabold shadow-[0_4px_0_#881337] bento-press transition"
            >
              Söyle
            </button>
          </div>
          {inputError && (
            <p className="text-xs font-bold text-rose-600 dark:text-rose-400 px-1">{inputError}</p>
          )}
        </form>

        {/* SABOTAJ KARTLARI */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => handleUsePower('reverse')}
            disabled={!isMyTurn || myPowers.reverse <= 0}
            className="py-3 px-4 rounded-2xl bg-amber-100 dark:bg-amber-500/20 hover:bg-amber-200 dark:hover:bg-amber-500/30 border border-amber-400/70 text-amber-950 dark:text-amber-200 font-extrabold text-xs disabled:opacity-35 disabled:cursor-not-allowed bento-press transition"
          >
            🔄 Yön Değiştir ({myPowers.reverse})
          </button>
          <button
            type="button"
            onClick={() => handleUsePower('skip')}
            disabled={!isMyTurn || myPowers.skip <= 0}
            className="py-3 px-4 rounded-2xl bg-sky-100 dark:bg-sky-500/20 hover:bg-sky-200 dark:hover:bg-sky-500/30 border border-sky-400/70 text-sky-950 dark:text-sky-200 font-extrabold text-xs disabled:opacity-35 disabled:cursor-not-allowed bento-press transition"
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
                  className="flex justify-between items-center p-3 rounded-2xl bg-zinc-100 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/70 text-sm animate-fade-in-up"
                >
                  <span className="font-bold text-zinc-900 dark:text-white">{item.name}</span>
                  {item.type === 'guess' && (
                    <span className="font-mono font-black text-emerald-700 dark:text-emerald-300">
                      {item.value} • Güvenli ✓ ({item.direction === 'up' ? 'Yukarıda ↑' : 'Aşağıda ↓'})
                    </span>
                  )}
                  {item.type === 'reverse' && (
                    <span className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
                      🔄 Yönü Ters Çevirdi!
                    </span>
                  )}
                  {item.type === 'skip' && (
                    <span className="text-xs font-extrabold text-sky-800 dark:text-sky-300">
                      ⏭️ Pas Geçti!
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-zinc-100/70 dark:bg-[#27272a]/40 border border-zinc-200 dark:border-zinc-800 text-center text-xs font-medium text-zinc-500">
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

    return (
      <div className="space-y-5 animate-pop-in">
        {TopStatusBar}

        <div className="p-6 rounded-3xl bg-rose-100 dark:bg-rose-500/15 border border-rose-400/70 text-center space-y-2">
          <div className="text-5xl">💥</div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-rose-800 dark:text-rose-300">
            {state.explodedReason === 'timeout'
              ? 'Süre Bitti — Mayın Elinde Patladı!'
              : 'Mayına Bastı!'}
          </div>
          <div className="text-3xl font-black text-zinc-900 dark:text-white">
            {victim?.name} PATLADI!
          </div>
          <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
            Gizli Mayın:{' '}
            <span className="font-mono font-black text-rose-700 dark:text-rose-300">
              {state.mine}
            </span>{' '}
            • Hayatta kalan herkese +100 puan!
          </p>
        </div>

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
                <span className="font-bold text-zinc-900 dark:text-white">{p.name}</span>
                <span className="font-extrabold text-rose-700 dark:text-rose-300">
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
              className="px-6 py-2.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-sm shadow-[0_4px_0_#881337] bento-press transition"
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

  // --- EKRAN 4: OYUN SONU ---
  return (
    <div className="space-y-6 text-center animate-pop-in">
      <div className="space-y-1.5">
        <div className="text-5xl">🏆</div>
        <h2 className="text-2xl font-black text-zinc-900 dark:text-white">Oyun Bitti!</h2>
        <p className="text-zinc-600 dark:text-zinc-400 text-sm font-medium">
          💣 Mayına Bastın!
        </p>
      </div>

      <div className="space-y-2.5 text-left">
        {sortedPlayers.map((p, idx) => (
          <div
            key={p.uid}
            className={`flex justify-between items-center p-4 rounded-2xl border ${
              idx === 0
                ? 'bg-amber-100 dark:bg-amber-500/15 border-amber-400 dark:border-amber-400/40'
                : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700/80'
            }`}
          >
            <span className="font-bold text-zinc-900 dark:text-white">
              {idx === 0 ? '🥇 ' : idx === 1 ? '🥈 ' : idx === 2 ? '🥉 ' : `${idx + 1}. `}
              {p.name}
            </span>
            <span className="font-extrabold text-rose-700 dark:text-rose-300">
              {state.scores?.[p.uid] || 0} puan
            </span>
          </div>
        ))}
      </div>

      {isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() => handleStartGame(state.maxRange, state.totalRounds)}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition"
          >
            Tekrar Oyna
          </button>
          <button
            onClick={() => updateGameState(DEFAULT_STATE as unknown as Record<string, unknown>)}
            className="py-3 px-4 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs shadow-[0_4px_0_#881337] bento-press transition"
          >
            Ayarları Değiştir
          </button>
          <button
            onClick={() => updateRoomStatus('LOBBY')}
            className="py-3 px-4 rounded-full bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-900 dark:text-white font-extrabold text-xs shadow-[0_4px_0_#a1a1aa] dark:shadow-[0_4px_0_#27272a] bento-press transition"
          >
            Lobiye Dön
          </button>
        </div>
      ) : (
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Oda kurucusunun yeni hamlesi bekleniyor...
        </p>
      )}
    </div>
  );
}