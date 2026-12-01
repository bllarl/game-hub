import { useEffect, useRef, useState } from 'react';
import { getMuted, setMuted, sound } from '../../core/sound';
import type { GameComponentProps } from '../../core/types';

interface GuessRecord {
  uid: string;
  name: string;
  value: number | null; // null => süre doldu (pas)
  direction?: 'up' | 'down' | 'exact';
  tempLabel?: string;
  tempColor?: string;
}

interface HotColdState {
  phase: 'setup' | 'playing' | 'round_over' | 'finished';
  maxRange: number;
  totalRounds: number;
  currentRound: number;
  target: number;
  minBound: number;
  maxBound: number;
  turnOrder: string[];
  turnIndex: number;
  turnCount: number;
  turnStartedAt: number;
  history: GuessRecord[];
  roundWinnerId: string | null;
  scores: Record<string, number>;
  tiedPlayerIds: string[];
}

const TURN_DURATION = 12; // saniye

const DEFAULT_STATE: HotColdState = {
  phase: 'setup',
  maxRange: 500,
  totalRounds: 5,
  currentRound: 1,
  target: 0,
  minBound: 1,
  maxBound: 500,
  turnOrder: [],
  turnIndex: 0,
  turnCount: 0,
  turnStartedAt: 0,
  history: [],
  roundWinnerId: null,
  scores: {},
  tiedPlayerIds: [],
};

function getTemperature(diff: number, maxRange: number): { label: string; color: string } {
  const ratio = diff / maxRange;
  if (diff <= 3 || ratio <= 0.02) {
    return {
      label: '🔥 Yanıyorsun!',
      color: 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-500/40',
    };
  }
  if (ratio <= 0.07) {
    return {
      label: '♨️ Çok Sıcak',
      color: 'bg-orange-100 dark:bg-orange-500/20 text-orange-800 dark:text-orange-300 border-orange-300 dark:border-orange-500/40',
    };
  }
  if (ratio <= 0.16) {
    return {
      label: '☀️ Sıcak',
      color: 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-500/40',
    };
  }
  if (ratio <= 0.32) {
    return {
      label: '🌤️ Ilık',
      color: 'bg-yellow-100 dark:bg-yellow-500/15 text-yellow-900 dark:text-yellow-200 border-yellow-300 dark:border-yellow-500/30',
    };
  }
  if (ratio <= 0.55) {
    return {
      label: '❄️ Soğuk',
      color: 'bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-300 border-sky-300 dark:border-sky-500/40',
    };
  }
  return {
    label: '🧊 Buz Gibi',
    color: 'bg-cyan-100 dark:bg-cyan-500/20 text-cyan-800 dark:text-cyan-300 border-cyan-300 dark:border-cyan-500/40',
  };
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function HotCold({
  room,
  uid,
  isHost,
  updateGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const [selectedRange, setSelectedRange] = useState<number>(500);
  const [selectedRounds, setSelectedRounds] = useState<number>(5);
  const [guessInput, setGuessInput] = useState<string>('');
  const [inputError, setInputError] = useState<string>('');
  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(TURN_DURATION);

  const rawState = room.gameState as Partial<HotColdState> | undefined;
  const state: HotColdState = rawState?.phase ? (rawState as HotColdState) : DEFAULT_STATE;

  const players = Object.values(room.players || {}) as Array<{ uid: string; name: string }>;
  const activePlayerUid = state.turnOrder?.[state.turnIndex];
  const activePlayer = players.find((p) => p.uid === activePlayerUid);
  const isMyTurn = state.phase === 'playing' && activePlayerUid === uid;
  const isTieBreaker = (state.tiedPlayerIds?.length || 0) > 0;

  const prevPhaseRef = useRef<string>(state.phase);
  const lastTickSecRef = useRef<number>(TURN_DURATION);
  const autoSkipKeyRef = useRef<string>('');

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  useEffect(() => {
    setGuessInput('');
    setInputError('');
  }, [state.turnCount, state.currentRound, state.phase]);

  // --- HAMLE SAYACI & OTOMATİK PAS ---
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

      if (remaining === 0 && isHost && autoSkipKeyRef.current !== turnKey) {
        autoSkipKeyRef.current = turnKey;
        handleTimeoutSkip();
      }
    }, 250);

    return () => clearInterval(interval);
  }, [state.phase, state.turnStartedAt, state.currentRound, state.turnCount, isHost, isMyTurn]);

  // --- FAZ SES EFEKTLERİ ---
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'round_over' && state.phase === 'round_over') {
      if (state.roundWinnerId === uid) {
        sound.correct();
      } else {
        sound.select();
      }
    }

    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase]);

  // 1. Host: Oyunu Başlatır
  async function handleStartGame(overrideRange?: number, overrideRounds?: number) {
    if (!isHost) return;
    const range = overrideRange ?? selectedRange;
    const rounds = overrideRounds ?? selectedRounds;

    const order = players.map((p) => p.uid);
    const initialScores: Record<string, number> = {};
    players.forEach((p) => {
      initialScores[p.uid] = 0;
    });

    autoSkipKeyRef.current = '';

    await updateGameState({
      phase: 'playing',
      maxRange: range,
      totalRounds: rounds,
      currentRound: 1,
      target: randomInt(1, range),
      minBound: 1,
      maxBound: range,
      turnOrder: order,
      turnIndex: 0,
      turnCount: 0,
      turnStartedAt: Date.now(),
      history: [],
      roundWinnerId: null,
      scores: initialScores,
      tiedPlayerIds: [],
    });
  }

  // 2. Host: Süre dolunca sırayı geçirir
  async function handleTimeoutSkip() {
    if (!isHost || state.phase !== 'playing' || !state.turnOrder.length) return;
    const timedOutUid = state.turnOrder[state.turnIndex];
    const timedOutName = players.find((p) => p.uid === timedOutUid)?.name || 'Oyuncu';

    const nextIndex = (state.turnIndex + 1) % state.turnOrder.length;
    const nextHistory: GuessRecord[] = [
      {
        uid: timedOutUid,
        name: timedOutName,
        value: null,
      },
      ...(state.history || []),
    ].slice(0, 12);

    await updateGameState({
      ...state,
      turnIndex: nextIndex,
      turnCount: state.turnCount + 1,
      turnStartedAt: Date.now(),
      history: nextHistory,
    });
  }

  // 3. Aktif Oyuncu: Tahmin Gönderir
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
    const myName = players.find((p) => p.uid === uid)?.name || 'Oyuncu';

    // TAM İSABET!
    if (val === state.target) {
      sound.correct();
      const updatedScores = {
        ...state.scores,
        [uid]: (state.scores?.[uid] || 0) + 100,
      };
      const winRecord: GuessRecord = {
        uid,
        name: myName,
        value: val,
        direction: 'exact',
        tempLabel: '🎯 TAM İSABET!',
        tempColor:
          'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-400',
      };

      await updateGameState({
        ...state,
        phase: 'round_over',
        roundWinnerId: uid,
        scores: updatedScores,
        history: [winRecord, ...(state.history || [])].slice(0, 12),
      });
      return;
    }

    // YÖN VE SICAKLIK HESAPLA + ARALIĞI DARALT
    sound.select();
    const diff = Math.abs(val - state.target);
    const temp = getTemperature(diff, state.maxRange);
    const isBelow = val < state.target;

    const nextMin = isBelow ? Math.max(state.minBound, val + 1) : state.minBound;
    const nextMax = !isBelow ? Math.min(state.maxBound, val - 1) : state.maxBound;
    const nextTurnIndex = (state.turnIndex + 1) % state.turnOrder.length;

    const record: GuessRecord = {
      uid,
      name: myName,
      value: val,
      direction: isBelow ? 'up' : 'down',
      tempLabel: temp.label,
      tempColor: temp.color,
    };

    await updateGameState({
      ...state,
      minBound: nextMin,
      maxBound: nextMax,
      turnIndex: nextTurnIndex,
      turnCount: state.turnCount + 1,
      turnStartedAt: Date.now(),
      history: [record, ...(state.history || [])].slice(0, 12),
    });
  }

  // 4. Host: Sonraki Tur veya Uzatma / Bitiş Kontrolü
  async function handleNextRound() {
    if (!isHost) return;

    const isLastPlannedRound = state.currentRound >= state.totalRounds;

    if (isLastPlannedRound) {
      const checkList = isTieBreaker
        ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
        : players;

      const maxScore = Math.max(...checkList.map((p) => state.scores?.[p.uid] || 0));
      const leaders = checkList.filter((p) => (state.scores?.[p.uid] || 0) === maxScore);

      if (leaders.length > 1) {
        sound.tieBreaker();
        const leaderIds = leaders.map((l) => l.uid);
        autoSkipKeyRef.current = '';

        await updateGameState({
          ...state,
          phase: 'playing',
          currentRound: state.currentRound + 1,
          target: randomInt(1, state.maxRange),
          minBound: 1,
          maxBound: state.maxRange,
          turnOrder: leaderIds,
          turnIndex: 0,
          turnCount: 0,
          turnStartedAt: Date.now(),
          history: [],
          roundWinnerId: null,
          tiedPlayerIds: leaderIds,
        });
        return;
      }

      await updateGameState({
        ...state,
        phase: 'finished',
      });
      return;
    }

    // Normal sonraki tur (başlayan oyuncuyu her tur kaydır ki adil olsun)
    const baseOrder = players.map((p) => p.uid);
    const shift = state.currentRound % baseOrder.length;
    const rotatedOrder = [...baseOrder.slice(shift), ...baseOrder.slice(0, shift)];
    autoSkipKeyRef.current = '';

    await updateGameState({
      ...state,
      phase: 'playing',
      currentRound: state.currentRound + 1,
      target: randomInt(1, state.maxRange),
      minBound: 1,
      maxBound: state.maxRange,
      turnOrder: rotatedOrder,
      turnIndex: 0,
      turnCount: 0,
      turnStartedAt: Date.now(),
      history: [],
      roundWinnerId: null,
      tiedPlayerIds: [],
    });
  }

  const sortedPlayers = [...players].sort(
    (a, b) => (state.scores?.[b.uid] || 0) - (state.scores?.[a.uid] || 0)
  );

  const TopStatusBar = (
    <div className="flex items-center justify-between pb-3.5 mb-5 border-b border-zinc-200 dark:border-zinc-800/90">
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
          Puanın
        </span>
        <span className="px-3 py-1 rounded-full bg-sky-100 dark:bg-sky-500/20 border border-sky-300 dark:border-sky-400/35 text-sky-900 dark:text-sky-200 font-extrabold text-sm">
          {state.scores?.[uid] || 0} pts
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
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-400">
              Stratejik Daralan Aralık
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">🌡️ Sıcak / Soğuk</h2>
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
              Sistem gizli bir sayı tutar. Sırayla tahmin girersiniz; her hamlede aralık daralır. Rakibine pas vermeden hedefi vuran +100 puanı kapar!
            </p>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Sayı Aralığı
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {[100, 500, 1000].map((rng) => (
                  <button
                    key={rng}
                    type="button"
                    onClick={() => {
                      setSelectedRange(rng);
                      sound.select();
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-sm border transition bento-press ${
                      selectedRange === rng
                        ? 'bg-sky-500 border-sky-600 dark:border-sky-400 text-zinc-950 shadow-[0_3px_0_#0369a1]'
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
                        ? 'bg-sky-500 border-sky-600 dark:border-sky-400 text-zinc-950 shadow-[0_3px_0_#0369a1]'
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
              className="w-full py-3.5 rounded-full bg-sky-500 hover:bg-sky-400 font-extrabold text-zinc-950 shadow-[0_4px_0_#0369a1] bento-press transition"
            >
              Oyunu Başlat →
            </button>
          </div>
        ) : (
          <div className="py-10 text-center space-y-2.5 bg-zinc-100 dark:bg-[#27272a]/50 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <div className="text-3xl animate-bounce">⏳</div>
            <p className="text-zinc-800 dark:text-zinc-300 font-semibold">
              Oda kurucusu aralığı ve tur sayısını seçiyor...
            </p>
          </div>
        )}
      </div>
    );
  }

  // --- EKRAN 2: AKTİF OYUN ---
  if (state.phase === 'playing') {
    const progressPct = (timeLeft / TURN_DURATION) * 100;

    return (
      <div className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        {isTieBreaker && (
          <div className="p-3.5 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 text-sm font-bold animate-pop-in">
            🔥 UZATMA TURU! Sadece eşit puandaki liderler yarışıyor.
          </div>
        )}

        {/* TUR & SIRA BİLGİSİ */}
        <div className="space-y-2.5">
          <div className="flex justify-between items-center text-sm">
            <span className="px-3 py-1 rounded-full bg-sky-100 dark:bg-sky-500/15 text-sky-900 dark:text-sky-300 font-bold text-xs">
              {isTieBreaker ? 'Uzatma Turu' : `Tur ${state.currentRound} / ${state.totalRounds}`}
            </span>
            <span
              className={`font-mono font-extrabold text-xs px-3 py-1 rounded-full ${
                timeLeft <= 4
                  ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40 animate-pulse'
                  : 'bg-zinc-100 dark:bg-[#27272a] text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700'
              }`}
            >
              ⏱ {timeLeft}s
            </span>
          </div>

          <div className="w-full h-2.5 bg-zinc-200 dark:bg-[#27272a] rounded-full overflow-hidden p-0.5">
            <div
              className={`h-full rounded-full transition-all duration-300 ease-linear ${
                timeLeft <= 4 ? 'bg-rose-500' : 'bg-gradient-to-r from-sky-500 to-cyan-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* DARALAN ARALIK KARTI */}
        <div className="p-6 rounded-3xl bg-zinc-100 dark:bg-[#27272a]/80 border border-zinc-200 dark:border-zinc-700/80 text-center space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            Geçerli Aralık
          </div>
          <div className="text-4xl font-black font-mono text-zinc-900 dark:text-white tracking-tight">
            {state.minBound} <span className="text-sky-600 dark:text-sky-400">—</span> {state.maxBound}
          </div>
          <div className="pt-1">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3.5 py-1 rounded-full border ${
                isMyTurn
                  ? 'bg-sky-500 text-zinc-950 border-sky-600'
                  : 'bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700'
              }`}
            >
              {isMyTurn ? '🎯 Sıra Sende!' : `⏳ Sıra: ${activePlayer?.name || '...'}`}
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
                  ? `${state.minBound} - ${state.maxBound} arası bir sayı...`
                  : `${activePlayer?.name || 'Oyuncu'} tahmin yapıyor...`
              }
              className="flex-1 p-4 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700/80 text-zinc-900 dark:text-white text-lg font-mono font-extrabold placeholder-zinc-500 focus:outline-none focus:border-sky-600 dark:focus:border-sky-400 disabled:opacity-45"
            />
            <button
              type="submit"
              disabled={!isMyTurn || guessInput.trim() === ''}
              className="px-6 py-4 rounded-full bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-zinc-950 font-extrabold shadow-[0_4px_0_#0369a1] bento-press transition"
            >
              Gönder
            </button>
          </div>
          {inputError && (
            <p className="text-xs font-bold text-rose-600 dark:text-rose-400 px-1">{inputError}</p>
          )}
        </form>

        {/* SON TAHMİNLER AKIŞI */}
        <div className="space-y-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            Son Hamleler
          </div>
          {state.history && state.history.length > 0 ? (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {state.history.map((item, idx) => (
                <div
                  key={`${item.uid}-${idx}`}
                  className="flex justify-between items-center p-3 rounded-2xl bg-zinc-100 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/70 text-sm animate-fade-in-up"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-zinc-900 dark:text-white">{item.name}</span>
                    {item.value !== null ? (
                      <span className="font-mono font-black text-sky-700 dark:text-sky-300 text-base">
                        {item.value}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-zinc-500 italic">
                        ⏱ Süre doldu (Pas)
                      </span>
                    )}
                  </div>

                  {item.value !== null && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-zinc-700 dark:text-zinc-300">
                        {item.direction === 'up' ? 'Yukarı ↑' : 'Aşağı ↓'}
                      </span>
                      <span
                        className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${item.tempColor}`}
                      >
                        {item.tempLabel}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-zinc-100/70 dark:bg-[#27272a]/40 border border-zinc-200 dark:border-zinc-800 text-center text-xs font-medium text-zinc-500">
              İlk tahmini bekliyoruz...
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 3: TUR SONU ---
  if (state.phase === 'round_over') {
    const winner = players.find((p) => p.uid === state.roundWinnerId);

    return (
      <div className="space-y-5 animate-pop-in">
        {TopStatusBar}

        <div className="p-6 rounded-3xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-400/60 text-center space-y-2">
          <div className="text-4xl">🎯</div>
          <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
            Gizli Sayı Bulundu!
          </div>
          <div className="text-4xl font-black font-mono text-zinc-900 dark:text-white">
            {state.target}
          </div>
          <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
            🏆 <span className="text-emerald-800 dark:text-emerald-300">{winner?.name}</span> tam
            isabetle +100 puanı kaptı!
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
                <span className="font-extrabold text-sky-700 dark:text-sky-300">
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
              className="px-6 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-zinc-950 font-extrabold text-sm shadow-[0_4px_0_#0369a1] bento-press transition"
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
          Aralık: 1 – {state.maxRange}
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
            <span className="font-extrabold text-sky-700 dark:text-sky-300">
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
            className="py-3 px-4 rounded-full bg-sky-500 hover:bg-sky-400 text-zinc-950 font-extrabold text-xs shadow-[0_4px_0_#0369a1] bento-press transition"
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