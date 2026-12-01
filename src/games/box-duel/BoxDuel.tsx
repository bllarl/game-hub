import { useEffect, useRef, useState } from 'react';
import { getMuted, setMuted, sound } from '../../core/sound';
import type { GameComponentProps } from '../../core/types';

type BoxType = 'jackpot' | 'gold' | 'coin' | 'bomb' | 'empty';
type ActionType = 'shield' | 'swap' | 'peace';

interface PlayerBox {
  type: BoxType;
  icon: string;
  label: string;
  points: number;
}

interface PlayerAction {
  type: ActionType;
  targetUid?: string;
}

interface RoundLog {
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

interface BoxDuelState {
  phase: 'setup' | 'action' | 'reveal' | 'finished';
  totalRounds: number;
  currentRound: number;
  phaseStartedAt: number;
  boxes: Record<string, PlayerBox>;
  actions: Record<string, PlayerAction>;
  shieldsLeft: Record<string, number>;
  scores: Record<string, number>;
  roundLogs: RoundLog[];
  tiedPlayerIds: string[];
}

const ACTION_DURATION = 20;
const INITIAL_SHIELDS = 2;

const DEFAULT_STATE: BoxDuelState = {
  phase: 'setup',
  totalRounds: 5,
  currentRound: 1,
  phaseStartedAt: 0,
  boxes: {},
  actions: {},
  shieldsLeft: {},
  scores: {},
  roundLogs: [],
  tiedPlayerIds: [],
};

const BOX_POOL: PlayerBox[] = [
  { type: 'jackpot', icon: '💎', label: '+200 Elmas', points: 200 },
  { type: 'gold', icon: '🪙', label: '+100 Altın', points: 100 },
  { type: 'coin', icon: '✨', label: '+50 Gümüş', points: 50 },
  { type: 'bomb', icon: '💣', label: '-100 Bomba', points: -100 },
  { type: 'empty', icon: '💨', label: '0 Boş Kutu', points: 0 },
];

function dealBoxes(playerUids: string[]): Record<string, PlayerBox> {
  const deck: PlayerBox[] = [];
  // Her turda en az 1 Elmas ve 1 Bomba garanti olsun
  deck.push(BOX_POOL[0], BOX_POOL[3]);
  while (deck.length < playerUids.length) {
    deck.push(BOX_POOL[Math.floor(Math.random() * BOX_POOL.length)]);
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const result: Record<string, PlayerBox> = {};
  playerUids.forEach((id, idx) => {
    result[id] = deck[idx];
  });
  return result;
}

export function BoxDuel({
  room,
  uid,
  isHost,
  updateGameState,
  patchGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const [selectedRounds, setSelectedRounds] = useState<number>(5);
  const [swapMode, setSwapMode] = useState<boolean>(false);
  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(ACTION_DURATION);

  const rawState = room.gameState as Partial<BoxDuelState> | undefined;
  const state: BoxDuelState = rawState?.phase
    ? { ...DEFAULT_STATE, ...(rawState as BoxDuelState) }
    : DEFAULT_STATE;

  const players = Object.values(room.players || {}) as Array<{ uid: string; name: string }>;
  const isTieBreaker = (state.tiedPlayerIds?.length || 0) > 0;
  const activePlayers = isTieBreaker
    ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
    : players;
  const amIActive = activePlayers.some((p) => p.uid === uid);

  const myBox = state.boxes?.[uid];
  const myAction = state.actions?.[uid];
  const myShields = state.shieldsLeft?.[uid] ?? INITIAL_SHIELDS;
  const selectedTargetName =
    myAction?.type === 'swap' && myAction.targetUid
      ? activePlayers.find((p) => p.uid === myAction.targetUid)?.name
      : null;

  const allActed =
    activePlayers.length > 0 &&
    activePlayers.every((p) => state.actions?.[p.uid] !== undefined);

  const prevPhaseRef = useRef<string>(state.phase);
  const lastTickSecRef = useRef<number>(ACTION_DURATION);
  const autoResolveKeyRef = useRef<string>('');

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  useEffect(() => {
    setSwapMode(false);
  }, [state.currentRound, state.phase]);

  // --- ZAMANLAYICI ---
  useEffect(() => {
    if (state.phase !== 'action' || !state.phaseStartedAt) {
      setTimeLeft(ACTION_DURATION);
      return;
    }

    lastTickSecRef.current = ACTION_DURATION;
    const roundKey = `round-${state.currentRound}`;

    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - state.phaseStartedAt) / 1000);
      const remaining = Math.max(0, ACTION_DURATION - elapsed);
      setTimeLeft(remaining);

      if (remaining !== lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        if (remaining > 0 && remaining <= 5 && amIActive) {
          sound.urgentTick();
        }
      }

      if (remaining === 0 && isHost && autoResolveKeyRef.current !== roundKey) {
        autoResolveKeyRef.current = roundKey;
        handleResolveRound();
      }
    }, 250);

    return () => clearInterval(interval);
  }, [state.phase, state.phaseStartedAt, state.currentRound, isHost, amIActive, state.actions]);

  // --- SES EFEKTLERİ ---
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'reveal' && state.phase === 'reveal') {
      const finalBox = state.boxes?.[uid];
      if (finalBox && finalBox.points >= 0) {
        sound.correct();
      } else if (finalBox) {
        sound.wrong();
      }
    }

    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase]);

  // 1. Host: Oyunu Başlat
  async function handleStartGame(overrideRounds?: number) {
    if (!isHost) return;
    const rounds = overrideRounds ?? selectedRounds;
    const uids = players.map((p) => p.uid);

    const initialScores: Record<string, number> = {};
    const initialShields: Record<string, number> = {};
    uids.forEach((id) => {
      initialScores[id] = 0;
      initialShields[id] = INITIAL_SHIELDS;
    });

    autoResolveKeyRef.current = '';

    await updateGameState({
      phase: 'action',
      totalRounds: rounds,
      currentRound: 1,
      phaseStartedAt: Date.now(),
      boxes: dealBoxes(uids),
      actions: {},
      shieldsLeft: initialShields,
      scores: initialScores,
      roundLogs: [],
      tiedPlayerIds: [],
    });
  }

  // 2. Oyuncu: Kısmi Güncelleme ile Aksiyon Seçer
  async function handleChooseAction(action: PlayerAction) {
    if (state.phase !== 'action' || !amIActive) return;
    if (action.type === 'shield' && myShields <= 0) return;

    sound.select();
    setSwapMode(false);
    await patchGameState(`actions.${uid}`, action);
  }

  // 3. Host: Tüm Gizli Hamleleri Çözer
  async function handleResolveRound() {
    if (!isHost || state.phase !== 'action') return;

    const currentBoxes: Record<string, PlayerBox> = { ...state.boxes };
    const nextShields: Record<string, number> = { ...state.shieldsLeft };
    const nextScores: Record<string, number> = { ...state.scores };
    const logs: RoundLog[] = [];
    const touchedPlayers = new Set<string>();
    const processedMutualPairs = new Set<string>();

    const getName = (id: string) => players.find((p) => p.uid === id)?.name || 'Oyuncu';

    // 1) Kalkanları işaretle ve hakkını düş
    const shieldedSet = new Set<string>();
    activePlayers.forEach((p) => {
      const act = state.actions?.[p.uid];
      if (act?.type === 'shield' && (nextShields[p.uid] || 0) > 0) {
        shieldedSet.add(p.uid);
        nextShields[p.uid] = nextShields[p.uid] - 1;
        logs.push({
          text: `🛡️ ${p.name} kalkanını açtı! (Kalan: ${nextShields[p.uid]})`,
          tone: 'neutral',
        });
      }
    });

    // 2) Zorla Takas hamlelerini uygula (karşılıklı takas çakışması engelli)
    activePlayers.forEach((p) => {
      const act = state.actions?.[p.uid];
      if (act?.type !== 'swap' || !act.targetUid) return;

      const targetId = act.targetUid;
      if (shieldedSet.has(targetId)) {
        logs.push({
          text: `🚫 ${p.name}, ${getName(targetId)}'in kutusunu çalmaya çalıştı ama KALKANA çarptı!`,
          tone: 'bad',
        });
        return;
      }

      const targetAct = state.actions?.[targetId];
      const isMutual = targetAct?.type === 'swap' && targetAct.targetUid === p.uid;
      if (isMutual) {
        const pairKey = [p.uid, targetId].sort().join('--');
        if (processedMutualPairs.has(pairKey)) return;
        processedMutualPairs.add(pairKey);
      }

      const temp = currentBoxes[p.uid];
      currentBoxes[p.uid] = currentBoxes[targetId];
      currentBoxes[targetId] = temp;
      touchedPlayers.add(p.uid);
      touchedPlayers.add(targetId);

      logs.push({
        text: isMutual
          ? `🔄 ${p.name} ve ${getName(targetId)} aynı anda birbirine takas attı — kutular yer değiştirdi!`
          : `🥷 ${p.name}, ${getName(targetId)} ile kutularını ZORLA değiştirdi!`,
        tone: 'neutral',
      });
    });

    // 3) Kutu puanları ve Barışçıl Cesaret Bonusu
    activePlayers.forEach((p) => {
      const box = currentBoxes[p.uid];
      const act = state.actions?.[p.uid] || { type: 'peace' };
      let delta = box ? box.points : 0;

      if (act.type === 'peace' && !touchedPlayers.has(p.uid)) {
        delta += 50;
        logs.push({
          text: `🤝 ${p.name} barışçıl kaldı ve kimse dokunmadığı için +50 cesaret bonusu aldı!`,
          tone: 'good',
        });
      }

      nextScores[p.uid] = Math.max(0, (nextScores[p.uid] || 0) + delta);
    });

    await updateGameState({
      ...state,
      phase: 'reveal',
      boxes: currentBoxes,
      shieldsLeft: nextShields,
      scores: nextScores,
      roundLogs: logs,
    });
  }

  // 4. Host: Sonraki Tur, Uzatma veya Bitiş
  async function handleNextRound() {
    if (!isHost) return;

    if (state.currentRound >= state.totalRounds) {
      const maxScore = Math.max(...activePlayers.map((p) => state.scores?.[p.uid] || 0));
      const leaders = activePlayers.filter((p) => (state.scores?.[p.uid] || 0) === maxScore);

      if (leaders.length > 1) {
        sound.tieBreaker();
        const leaderIds = leaders.map((l) => l.uid);
        autoResolveKeyRef.current = '';

        await updateGameState({
          ...state,
          phase: 'action',
          currentRound: state.currentRound + 1,
          phaseStartedAt: Date.now(),
          boxes: dealBoxes(leaderIds),
          actions: {},
          roundLogs: [],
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

    autoResolveKeyRef.current = '';

    await updateGameState({
      ...state,
      phase: 'action',
      currentRound: state.currentRound + 1,
      phaseStartedAt: Date.now(),
      boxes: dealBoxes(players.map((p) => p.uid)),
      actions: {},
      roundLogs: [],
      tiedPlayerIds: [],
    });
  }

  const sortedPlayers = [...players].sort(
    (a, b) => (state.scores?.[b.uid] || 0) - (state.scores?.[a.uid] || 0)
  );

  const TopStatusBar = (
    <div className="flex items-center justify-between pb-3.5 mb-5 border-b border-zinc-200 dark:border-zinc-800/90">
      <div className="flex items-center gap-2.5">
        <span className="px-3 py-1 rounded-full bg-violet-100 dark:bg-violet-500/20 border border-violet-300 dark:border-violet-400/35 text-violet-900 dark:text-violet-200 font-extrabold text-sm">
          {state.scores?.[uid] || 0} pts
        </span>
        <span className="px-3 py-1 rounded-full bg-sky-100 dark:bg-sky-500/20 border border-sky-300 dark:border-sky-400/35 text-sky-900 dark:text-sky-200 font-extrabold text-xs">
          🛡️ {myShields} Kalkan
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
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-400">
              Blöf, İhanet & Sınırlı Kalkan
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
              👀 Kutuna Bak & Kitle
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
              Herkes kendi kutusunun içini gizlice görür. Elinde bomba varsa birine kitle, elmas varsa kalkanını yakıp yakmamaya karar ver! Oyun boyu sadece 2 kalkanın var.
            </p>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Tur Sayısı
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {[4, 5, 7].map((rnd) => (
                  <button
                    key={rnd}
                    type="button"
                    onClick={() => {
                      setSelectedRounds(rnd);
                      sound.select();
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-sm border transition bento-press ${
                      selectedRounds === rnd
                        ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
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
              className="w-full py-3.5 rounded-full bg-violet-600 hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-400 font-extrabold text-white shadow-[0_4px_0_#4c1d95] bento-press transition"
            >
              Kutuları Dağıt ve Başla →
            </button>
          </div>
        ) : (
          <div className="py-10 text-center space-y-2.5 bg-zinc-100 dark:bg-[#27272a]/50 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <div className="text-3xl animate-bounce">👀</div>
            <p className="text-zinc-800 dark:text-zinc-300 font-semibold">
              Oda kurucusu tur sayısını seçiyor...
            </p>
          </div>
        )}
      </div>
    );
  }

  // --- EKRAN 2: GİZLİ KUTU & HAMLE SEÇİMİ ---
  if (state.phase === 'action') {
    const progressPct = (timeLeft / ACTION_DURATION) * 100;
    const otherPlayers = activePlayers.filter((p) => p.uid !== uid);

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
            <span className="px-3 py-1 rounded-full bg-violet-100 dark:bg-violet-500/15 text-violet-900 dark:text-violet-300 font-bold text-xs">
              {isTieBreaker
                ? 'Uzatma Turu • Gizli Hamle'
                : `Tur ${state.currentRound} / ${state.totalRounds} • Gizli Hamle`}
            </span>
            <span
              className={`font-mono font-extrabold text-xs px-3 py-1 rounded-full ${
                timeLeft <= 5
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
                timeLeft <= 5 ? 'bg-rose-500' : 'bg-gradient-to-r from-violet-600 to-fuchsia-500'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {amIActive && myBox ? (
          <>
            {/* SADECE SENİN GÖRDÜĞÜN KUTU */}
            <div
              className={`p-6 rounded-3xl border text-center space-y-1.5 ${
                myBox.type === 'bomb'
                  ? 'bg-rose-100 dark:bg-rose-500/15 border-rose-400/70'
                  : myBox.type === 'jackpot'
                  ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-400/70'
                  : 'bg-zinc-100 dark:bg-[#27272a]/80 border-zinc-300 dark:border-zinc-700'
              }`}
            >
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                🔒 Senin Kutun (Sadece Sen Görüyorsun)
              </div>
              <div className="text-4xl">{myBox.icon}</div>
              <div className="text-2xl font-black text-zinc-900 dark:text-white">{myBox.label}</div>
            </div>

            {/* 3 ANA AKSİYON */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                onClick={() => handleChooseAction({ type: 'shield' })}
                disabled={myShields <= 0}
                className={`p-4 rounded-2xl border text-left space-y-1 bento-press transition disabled:opacity-40 disabled:cursor-not-allowed ${
                  myAction?.type === 'shield'
                    ? 'bg-sky-100 dark:bg-sky-500/25 border-sky-600 dark:border-sky-400 ring-2 ring-sky-500/30'
                    : 'bg-white dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 hover:border-sky-500'
                }`}
              >
                <div className="font-black text-zinc-900 dark:text-white text-sm">
                  🛡️ Kalkan ({myShields})
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Kutunu koru, takas saldırılarını blokla.
                </p>
              </button>

              <button
                onClick={() => setSwapMode(true)}
                className={`p-4 rounded-2xl border text-left space-y-1 bento-press transition ${
                  myAction?.type === 'swap' || swapMode
                    ? 'bg-rose-100 dark:bg-rose-500/25 border-rose-600 dark:border-rose-400 ring-2 ring-rose-500/30'
                    : 'bg-white dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 hover:border-rose-500'
                }`}
              >
                <div className="font-black text-zinc-900 dark:text-white text-sm">
                  🥷 Zorla Takas
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {selectedTargetName ? (
                    <span className="font-extrabold text-rose-700 dark:text-rose-300">
                      Hedef: {selectedTargetName} ✓
                    </span>
                  ) : (
                    'Hedef seç ve kutunu ona kitle!'
                  )}
                </p>
              </button>

              <button
                onClick={() => handleChooseAction({ type: 'peace' })}
                className={`p-4 rounded-2xl border text-left space-y-1 bento-press transition ${
                  myAction?.type === 'peace'
                    ? 'bg-emerald-100 dark:bg-emerald-500/25 border-emerald-600 dark:border-emerald-400 ring-2 ring-emerald-500/30'
                    : 'bg-white dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 hover:border-emerald-500'
                }`}
              >
                <div className="font-black text-zinc-900 dark:text-white text-sm">
                  🤝 Barışçıl Kal
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Dokunulmazsan +50 cesaret bonusu!
                </p>
              </button>
            </div>

            {/* ZORLA TAKAS HEDEF SEÇİMİ */}
            {swapMode && (
              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-300 dark:border-rose-500/40 space-y-2.5 animate-fade-in-up">
                <div className="text-xs font-extrabold uppercase tracking-wider text-rose-800 dark:text-rose-300">
                  Kimin kutusunu zorla alacaksın? (Kalan kalkanlarına dikkat et!)
                </div>
                <div className="flex flex-wrap gap-2">
                  {otherPlayers.map((p) => {
                    const pShields = state.shieldsLeft?.[p.uid] ?? 0;
                    const isSelected = myAction?.type === 'swap' && myAction.targetUid === p.uid;
                    return (
                      <button
                        key={p.uid}
                        onClick={() => handleChooseAction({ type: 'swap', targetUid: p.uid })}
                        className={`px-4 py-2 rounded-full border text-xs font-extrabold flex items-center gap-2 bento-press transition ${
                          isSelected
                            ? 'bg-rose-600 text-white border-rose-700'
                            : 'bg-white dark:bg-[#27272a] text-zinc-900 dark:text-white border-zinc-300 dark:border-zinc-700 hover:border-rose-500'
                        }`}
                      >
                        <span>{p.name}</span>
                        <span className="opacity-75">🛡️{pShields}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="py-8 text-center space-y-2 bg-zinc-100 dark:bg-[#27272a]/50 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <div className="text-3xl">🍿</div>
            <p className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
              Uzatma turunu izliyorsun — liderler hamlelerini seçiyor...
            </p>
          </div>
        )}

        {/* KİMLER HAMLE YAPTI + HOST ÇÖZME BUTONU */}
        <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800/90 space-y-3">
          <div className="flex flex-wrap gap-2">
            {activePlayers.map((p) => {
              const done = state.actions?.[p.uid] !== undefined;
              const pShields = state.shieldsLeft?.[p.uid] ?? 0;
              return (
                <span
                  key={p.uid}
                  className={`text-xs font-bold px-3 py-1 rounded-full border transition ${
                    done
                      ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-400 text-emerald-800 dark:text-emerald-300'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-400'
                  }`}
                >
                  {done ? '✓' : '⏳'} {p.name} (🛡️{pShields})
                </span>
              );
            })}
          </div>

          <div className="flex justify-end">
            {isHost && (
              <button
                onClick={handleResolveRound}
                disabled={!allActed}
                className="px-6 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-extrabold text-sm shadow-[0_4px_0_#9a3412] bento-press transition"
              >
                {allActed ? 'Hamleleri Çöz! 💥' : 'Herkesin Hamlesi Bekleniyor...'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- EKRAN 3: TUR SONUCU & İHANET GÜNLÜĞÜ ---
  if (state.phase === 'reveal') {
    return (
      <div className="space-y-5 animate-pop-in">
        {TopStatusBar}

        <div className="text-center space-y-1">
          <div className="text-4xl">💥</div>
          <h3 className="text-xl font-black text-zinc-900 dark:text-white">
            {isTieBreaker ? 'Uzatma Turu Çözüldü!' : `Tur ${state.currentRound} Çözüldü!`}
          </h3>
        </div>

        {/* OLAY GÜNLÜĞÜ */}
        {state.roundLogs && state.roundLogs.length > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Neler Oldu?
            </div>
            {state.roundLogs.map((log, i) => (
              <div
                key={i}
                className={`p-3 rounded-2xl border text-xs font-bold ${
                  log.tone === 'good'
                    ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-900 dark:text-emerald-200'
                    : log.tone === 'bad'
                    ? 'bg-rose-100 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/40 text-rose-900 dark:text-rose-200'
                    : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                }`}
              >
                {log.text}
              </div>
            ))}
          </div>
        )}

        {/* KİMDE NE KALDI */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {activePlayers.map((p) => {
            const box = state.boxes?.[p.uid];
            return (
              <div
                key={p.uid}
                className="p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#27272a]/80 border border-zinc-200 dark:border-zinc-700 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">{box?.icon || '📦'}</span>
                  <div>
                    <div className="font-extrabold text-zinc-900 dark:text-white text-sm">
                      {p.name}
                    </div>
                    <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                      Elinde Kalan: {box?.label}
                    </div>
                  </div>
                </div>
                <span className="font-extrabold text-violet-700 dark:text-violet-300 text-sm">
                  {state.scores?.[p.uid] || 0} pts
                </span>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end">
          {isHost ? (
            <button
              onClick={handleNextRound}
              className="px-6 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-sm shadow-[0_4px_0_#4c1d95] bento-press transition"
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
          👀 Kutuna Bak & Kitle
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
            <span className="font-extrabold text-violet-700 dark:text-violet-300">
              {state.scores?.[p.uid] || 0} puan
            </span>
          </div>
        ))}
      </div>

      {isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() => handleStartGame(state.totalRounds)}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition"
          >
            Tekrar Oyna
          </button>
          <button
            onClick={() => updateGameState(DEFAULT_STATE as unknown as Record<string, unknown>)}
            className="py-3 px-4 rounded-full bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-xs shadow-[0_4px_0_#4c1d95] bento-press transition"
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