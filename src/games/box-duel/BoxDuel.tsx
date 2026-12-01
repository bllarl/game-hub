import { useEffect, useRef, useState } from 'react';
import { getMuted, setMuted, sound } from '../../core/sound';
import type { GameComponentProps } from '../../core/types';

type BoxEffectType = 'jackpot' | 'gold' | 'coin' | 'steal' | 'double' | 'trap' | 'empty';

interface MysteryBox {
  id: number;
  type: BoxEffectType;
  icon: string;
  label: string;
  ownerUid: string | null;
}

interface TradeOffer {
  fromUid: string;
  toUid: string;
}

interface RoundSummaryItem {
  uid: string;
  name: string;
  boxId: number;
  icon: string;
  label: string;
  deltaText: string;
  positive: boolean;
}

interface BoxDuelState {
  phase: 'setup' | 'pick' | 'trade' | 'reveal' | 'finished';
  totalRounds: number;
  currentRound: number;
  phaseStartedAt: number;
  boxes: MysteryBox[];
  lockedPlayers: Record<string, boolean>;
  tradeOffer: TradeOffer | null;
  roundSummary: RoundSummaryItem[];
  scores: Record<string, number>;
}

const PICK_DURATION = 15;
const TRADE_DURATION = 15;

const DEFAULT_STATE: BoxDuelState = {
  phase: 'setup',
  totalRounds: 5,
  currentRound: 1,
  phaseStartedAt: 0,
  boxes: [],
  lockedPlayers: {},
  tradeOffer: null,
  roundSummary: [],
  scores: {},
};

const EFFECT_POOL: Array<{ type: BoxEffectType; icon: string; label: string }> = [
  { type: 'jackpot', icon: '💎', label: '+200 Puan' },
  { type: 'gold', icon: '🪙', label: '+100 Puan' },
  { type: 'coin', icon: '✨', label: '+50 Puan' },
  { type: 'steal', icon: '🥷', label: '75 Puan Çal' },
  { type: 'double', icon: '⚡', label: 'Bonus x2' },
  { type: 'trap', icon: '💣', label: '-50 Puan' },
  { type: 'empty', icon: '💨', label: 'Boş Kutu' },
];

function generateBoxes(playerCount: number): MysteryBox[] {
  const boxCount = Math.max(6, playerCount + 2);
  const picked: Array<{ type: BoxEffectType; icon: string; label: string }> = [];

  // Her turda en az 1 büyük ödül, 1 tuzak ve 1 hırsız olsun
  picked.push(EFFECT_POOL[0], EFFECT_POOL[3], EFFECT_POOL[5]);

  while (picked.length < boxCount) {
    const item = EFFECT_POOL[Math.floor(Math.random() * EFFECT_POOL.length)];
    picked.push(item);
  }

  // Fisher-Yates karıştırma
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [picked[i], picked[j]] = [picked[j], picked[i]];
  }

  return picked.map((item, index) => ({
    id: index + 1,
    type: item.type,
    icon: item.icon,
    label: item.label,
    ownerUid: null,
  }));
}

export function BoxDuel({
  room,
  uid,
  isHost,
  updateGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const [selectedRounds, setSelectedRounds] = useState<number>(5);
  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(PICK_DURATION);

  const rawState = room.gameState as Partial<BoxDuelState> | undefined;
  const state: BoxDuelState = rawState?.phase ? (rawState as BoxDuelState) : DEFAULT_STATE;

  const players = Object.values(room.players || {}) as Array<{ uid: string; name: string }>;
  const myBox = state.boxes?.find((b) => b.ownerUid === uid);
  const amILocked = Boolean(state.lockedPlayers?.[uid]);

  const allPicked =
    players.length > 0 && players.every((p) => state.boxes?.some((b) => b.ownerUid === p.uid));
  const allLocked =
    players.length > 0 && players.every((p) => Boolean(state.lockedPlayers?.[p.uid]));

  const prevPhaseRef = useRef<string>(state.phase);
  const lastTickSecRef = useRef<number>(PICK_DURATION);
  const autoAdvanceKeyRef = useRef<string>('');

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  // --- ZAMANLAYICI ---
  useEffect(() => {
    if ((state.phase !== 'pick' && state.phase !== 'trade') || !state.phaseStartedAt) {
      return;
    }

    const duration = state.phase === 'pick' ? PICK_DURATION : TRADE_DURATION;
    lastTickSecRef.current = duration;
    const phaseKey = `${state.currentRound}-${state.phase}`;

    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - state.phaseStartedAt) / 1000);
      const remaining = Math.max(0, duration - elapsed);
      setTimeLeft(remaining);

      if (remaining !== lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        if (remaining > 0 && remaining <= 4) {
          sound.urgentTick();
        }
      }

      if (remaining === 0 && isHost && autoAdvanceKeyRef.current !== phaseKey) {
        autoAdvanceKeyRef.current = phaseKey;
        if (state.phase === 'pick') {
          handleAdvanceToTrade();
        } else if (state.phase === 'trade') {
          handleRevealBoxes();
        }
      }
    }, 250);

    return () => clearInterval(interval);
  }, [state.phase, state.phaseStartedAt, state.currentRound, isHost, state.boxes, state.lockedPlayers]);

  // --- SES EFEKTLERİ ---
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'reveal' && state.phase === 'reveal') {
      const myResult = state.roundSummary?.find((s) => s.uid === uid);
      if (myResult?.positive) {
        sound.correct();
      } else {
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
    const initialScores: Record<string, number> = {};
    players.forEach((p) => {
      initialScores[p.uid] = 0;
    });

    autoAdvanceKeyRef.current = '';

    await updateGameState({
      phase: 'pick',
      totalRounds: rounds,
      currentRound: 1,
      phaseStartedAt: Date.now(),
      boxes: generateBoxes(players.length),
      lockedPlayers: {},
      tradeOffer: null,
      roundSummary: [],
      scores: initialScores,
    });
  }

  // 2. Oyuncu: Kapalı Kutu Seçer
  async function handlePickBox(boxId: number) {
    if (state.phase !== 'pick') return;
    const targetBox = state.boxes.find((b) => b.id === boxId);
    if (!targetBox || (targetBox.ownerUid && targetBox.ownerUid !== uid)) return;

    sound.select();

    const updatedBoxes = state.boxes.map((b) => {
      if (b.ownerUid === uid) return { ...b, ownerUid: null };
      if (b.id === boxId) return { ...b, ownerUid: uid };
      return b;
    });

    await updateGameState({
      ...state,
      boxes: updatedBoxes,
    });
  }

  // 3. Host: Takas Aşamasına Geç (Seçmeyenlere otomatik boş kutu ata)
  async function handleAdvanceToTrade() {
    if (!isHost || state.phase !== 'pick') return;

    const updatedBoxes = state.boxes.map((b) => ({ ...b }));
    players.forEach((p) => {
      const hasBox = updatedBoxes.some((b) => b.ownerUid === p.uid);
      if (!hasBox) {
        const freeBox = updatedBoxes.find((b) => b.ownerUid === null);
        if (freeBox) freeBox.ownerUid = p.uid;
      }
    });

    await updateGameState({
      ...state,
      phase: 'trade',
      phaseStartedAt: Date.now(),
      boxes: updatedBoxes,
      lockedPlayers: {},
      tradeOffer: null,
    });
  }

  // 4. Oyuncu: Kutusunu Kilitler
  async function handleLockBox() {
    if (state.phase !== 'trade' || amILocked) return;
    sound.select();

    const nextOffer =
      state.tradeOffer && (state.tradeOffer.fromUid === uid || state.tradeOffer.toUid === uid)
        ? null
        : state.tradeOffer;

    await updateGameState({
      ...state,
      lockedPlayers: {
        ...state.lockedPlayers,
        [uid]: true,
      },
      tradeOffer: nextOffer,
    });
  }

  // 5. Oyuncu: Rakibe Takas Teklif Eder
  async function handleOfferTrade(targetUid: string) {
    if (state.phase !== 'trade' || amILocked || state.lockedPlayers?.[targetUid]) return;
    sound.select();

    await updateGameState({
      ...state,
      tradeOffer: {
        fromUid: uid,
        toUid: targetUid,
      },
    });
  }

  // 6. Hedef Oyuncu: Takas Teklifini Kabul / Red Eder
  async function handleRespondTrade(accept: boolean) {
    if (state.phase !== 'trade' || !state.tradeOffer || state.tradeOffer.toUid !== uid) return;

    if (!accept) {
      sound.select();
      await updateGameState({
        ...state,
        tradeOffer: null,
      });
      return;
    }

    sound.tieBreaker();
    const { fromUid, toUid } = state.tradeOffer;
    const updatedBoxes = state.boxes.map((b) => {
      if (b.ownerUid === fromUid) return { ...b, ownerUid: toUid };
      if (b.ownerUid === toUid) return { ...b, ownerUid: fromUid };
      return b;
    });

    await updateGameState({
      ...state,
      boxes: updatedBoxes,
      tradeOffer: null,
    });
  }

  // 7. Host: Kutuları Açar ve Puanları Hesaplar
  async function handleRevealBoxes() {
    if (!isHost || state.phase !== 'trade') return;

    const updatedScores = { ...state.scores };
    const summary: RoundSummaryItem[] = [];

    // Önce direkt puan/tuzak/çarpan etkilerini uygula
    players.forEach((p) => {
      const box = state.boxes.find((b) => b.ownerUid === p.uid);
      if (!box) return;

      let deltaText = '0 puan';
      let positive = true;

      if (box.type === 'jackpot') {
        updatedScores[p.uid] = (updatedScores[p.uid] || 0) + 200;
        deltaText = '+200 puan';
      } else if (box.type === 'gold') {
        updatedScores[p.uid] = (updatedScores[p.uid] || 0) + 100;
        deltaText = '+100 puan';
      } else if (box.type === 'coin') {
        updatedScores[p.uid] = (updatedScores[p.uid] || 0) + 50;
        deltaText = '+50 puan';
      } else if (box.type === 'double') {
        const current = updatedScores[p.uid] || 0;
        const bonus = current > 0 ? Math.min(150, current) : 75;
        updatedScores[p.uid] = current + bonus;
        deltaText = `+${bonus} puan`;
      } else if (box.type === 'trap') {
        updatedScores[p.uid] = Math.max(0, (updatedScores[p.uid] || 0) - 50);
        deltaText = '-50 puan';
        positive = false;
      } else if (box.type === 'empty') {
        deltaText = '0 puan';
        positive = false;
      } else if (box.type === 'steal') {
        // Hırsız etkisi: en yüksek puanlı diğer oyuncudan 75 çal
        const others = players
          .filter((o) => o.uid !== p.uid)
          .sort((a, b) => (updatedScores[b.uid] || 0) - (updatedScores[a.uid] || 0));
        const victim = others[0];
        if (victim && (updatedScores[victim.uid] || 0) > 0) {
          const stolen = Math.min(75, updatedScores[victim.uid] || 0);
          updatedScores[victim.uid] = (updatedScores[victim.uid] || 0) - stolen;
          updatedScores[p.uid] = (updatedScores[p.uid] || 0) + stolen;
          deltaText = `${victim.name}'den +${stolen}`;
        } else {
          updatedScores[p.uid] = (updatedScores[p.uid] || 0) + 50;
          deltaText = '+50 (Kasa)';
        }
      }

      summary.push({
        uid: p.uid,
        name: p.name,
        boxId: box.id,
        icon: box.icon,
        label: box.label,
        deltaText,
        positive,
      });
    });

    await updateGameState({
      ...state,
      phase: 'reveal',
      tradeOffer: null,
      roundSummary: summary,
      scores: updatedScores,
    });
  }

  // 8. Host: Sonraki Tur veya Bitiş
  async function handleNextRound() {
    if (!isHost) return;

    if (state.currentRound >= state.totalRounds) {
      await updateGameState({
        ...state,
        phase: 'finished',
      });
      return;
    }

    autoAdvanceKeyRef.current = '';

    await updateGameState({
      ...state,
      phase: 'pick',
      currentRound: state.currentRound + 1,
      phaseStartedAt: Date.now(),
      boxes: generateBoxes(players.length),
      lockedPlayers: {},
      tradeOffer: null,
      roundSummary: [],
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
        <span className="px-3 py-1 rounded-full bg-violet-100 dark:bg-violet-500/20 border border-violet-300 dark:border-violet-400/35 text-violet-900 dark:text-violet-200 font-extrabold text-sm">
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
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-400">
              Şans & Pazarlık
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
              📦 Kutu Açma / Takas Düellosu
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
              Kapalı kutulardan birini seç, açılmadan önce rakibinle takas pazarlığı yap ya da kutunu kilitle. İçinden büyük ödül de çıkabilir, tuzak da!
            </p>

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
              Kutuları Diz ve Başla →
            </button>
          </div>
        ) : (
          <div className="py-10 text-center space-y-2.5 bg-zinc-100 dark:bg-[#27272a]/50 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <div className="text-3xl animate-bounce">📦</div>
            <p className="text-zinc-800 dark:text-zinc-300 font-semibold">
              Oda kurucusu tur sayısını seçiyor...
            </p>
          </div>
        )}
      </div>
    );
  }

  // --- EKRAN 2: KUTU SEÇİMİ ---
  if (state.phase === 'pick') {
    const progressPct = (timeLeft / PICK_DURATION) * 100;

    return (
      <div className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        <div className="space-y-2.5">
          <div className="flex justify-between items-center text-sm">
            <span className="px-3 py-1 rounded-full bg-violet-100 dark:bg-violet-500/15 text-violet-900 dark:text-violet-300 font-bold text-xs">
              Tur {state.currentRound} / {state.totalRounds} • Kutu Seçimi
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
                timeLeft <= 4 ? 'bg-rose-500' : 'bg-gradient-to-r from-violet-600 to-fuchsia-500'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
          Bir kapalı kutu seç. Herkes seçince takas pazarlığı başlayacak!
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {state.boxes.map((box) => {
            const owner = players.find((p) => p.uid === box.ownerUid);
            const isMine = box.ownerUid === uid;
            const isTakenByOther = Boolean(box.ownerUid && !isMine);

            return (
              <button
                key={box.id}
                onClick={() => handlePickBox(box.id)}
                disabled={isTakenByOther}
                className={`p-5 rounded-3xl border flex flex-col items-center justify-center gap-2 bento-press transition ${
                  isMine
                    ? 'bg-violet-100 dark:bg-violet-500/25 border-violet-600 dark:border-violet-400 text-violet-950 dark:text-white ring-2 ring-violet-500/30 shadow-[0_5px_0_#4c1d95]'
                    : isTakenByOther
                    ? 'bg-zinc-100/70 dark:bg-[#27272a]/40 border-zinc-200 dark:border-zinc-800 text-zinc-400 cursor-not-allowed'
                    : 'bg-white dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 hover:border-violet-500 text-zinc-900 dark:text-white shadow-[0_5px_0_#d4d4d8] dark:shadow-[0_5px_0_#18181b]'
                }`}
              >
                <span className="text-3xl">{isMine ? '🎁' : '📦'}</span>
                <span className="font-black text-sm">Kutu #{box.id}</span>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-zinc-200/80 dark:bg-zinc-900/80 text-zinc-700 dark:text-zinc-300">
                  {owner ? (isMine ? 'Senin Kutun' : owner.name) : 'Boş'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex justify-end pt-2">
          {isHost && (
            <button
              onClick={handleAdvanceToTrade}
              disabled={!allPicked}
              className="px-6 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-sm shadow-[0_4px_0_#4c1d95] bento-press transition"
            >
              {allPicked ? 'Takas Aşamasına Geç →' : 'Herkesin Kutu Seçmesi Bekleniyor...'}
            </button>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 3: TAKAS PAZARLIĞI ---
  if (state.phase === 'trade') {
    const progressPct = (timeLeft / TRADE_DURATION) * 100;
    const incomingOffer = state.tradeOffer?.toUid === uid ? state.tradeOffer : null;
    const offerSender = incomingOffer
      ? players.find((p) => p.uid === incomingOffer.fromUid)
      : null;

    return (
      <div className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        <div className="space-y-2.5">
          <div className="flex justify-between items-center text-sm">
            <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 font-bold text-xs">
              🤝 Takas Aşaması • Kutu #{myBox?.id}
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
                timeLeft <= 4 ? 'bg-rose-500' : 'bg-gradient-to-r from-amber-500 to-orange-500'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* GELEN TAKAS TEKLİFİ */}
        {incomingOffer && offerSender && (
          <div className="p-4 rounded-2xl bg-amber-100 dark:bg-amber-500/20 border border-amber-400 text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3 animate-pop-in">
            <span className="text-sm font-extrabold">
              🔄 {offerSender.name} seninle kutu takas etmek istiyor!
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => handleRespondTrade(true)}
                className="px-4 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-xs bento-press"
              >
                Kabul Et
              </button>
              <button
                onClick={() => handleRespondTrade(false)}
                className="px-4 py-1.5 rounded-full bg-rose-500 hover:bg-rose-400 text-white font-extrabold text-xs bento-press"
              >
                Reddet
              </button>
            </div>
          </div>
        )}

        {/* OYUNCULAR VE KUTULARI */}
        <div className="space-y-2.5">
          {players.map((p) => {
            const pBox = state.boxes.find((b) => b.ownerUid === p.uid);
            const pLocked = Boolean(state.lockedPlayers?.[p.uid]);
            const isMe = p.uid === uid;
            const isOfferedByMe =
              state.tradeOffer?.fromUid === uid && state.tradeOffer?.toUid === p.uid;

            return (
              <div
                key={p.uid}
                className={`flex flex-wrap justify-between items-center gap-3 p-4 rounded-2xl border ${
                  isMe
                    ? 'bg-violet-100/70 dark:bg-violet-500/15 border-violet-400/60'
                    : 'bg-zinc-100 dark:bg-[#27272a]/80 border-zinc-200 dark:border-zinc-700/80'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{pLocked ? '🔒' : '🎁'}</span>
                  <div>
                    <div className="font-extrabold text-zinc-900 dark:text-white text-sm">
                      {p.name} {isMe && '(Sen)'}
                    </div>
                    <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                      Kutu #{pBox?.id} {pLocked ? '• Kilitlendi' : '• Takasa Açık'}
                    </div>
                  </div>
                </div>

                <div>
                  {isMe ? (
                    <button
                      onClick={handleLockBox}
                      disabled={amILocked}
                      className="px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-zinc-950 font-extrabold text-xs shadow-[0_3px_0_#065f46] bento-press transition"
                    >
                      {amILocked ? '🔒 Kilitlendi' : 'Kutumu Kilitle'}
                    </button>
                  ) : (
                    <button
                      onClick={() => handleOfferTrade(p.uid)}
                      disabled={amILocked || pLocked || isOfferedByMe}
                      className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-zinc-950 font-extrabold text-xs shadow-[0_3px_0_#9a3412] bento-press transition"
                    >
                      {isOfferedByMe ? 'Teklif Gönderildi...' : '🔄 Takas Teklif Et'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end pt-2">
          {isHost && (
            <button
              onClick={handleRevealBoxes}
              className="px-6 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-sm shadow-[0_4px_0_#4c1d95] bento-press transition"
            >
              {allLocked ? 'Kutuları Aç! 🎁' : 'Şimdi Kutuları Aç'}
            </button>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 4: KUTULAR AÇILDI ---
  if (state.phase === 'reveal') {
    return (
      <div className="space-y-5 animate-pop-in">
        {TopStatusBar}

        <div className="text-center space-y-1">
          <div className="text-4xl">🎉</div>
          <h3 className="text-xl font-black text-zinc-900 dark:text-white">Kutular Açıldı!</h3>
          <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
            Tur {state.currentRound} / {state.totalRounds} Sonuçları
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {state.roundSummary.map((item) => (
            <div
              key={item.uid}
              className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                item.positive
                  ? 'bg-emerald-100/80 dark:bg-emerald-500/15 border-emerald-400/60'
                  : 'bg-rose-100/80 dark:bg-rose-500/15 border-rose-400/60'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-3xl">{item.icon}</span>
                <div>
                  <div className="font-extrabold text-zinc-900 dark:text-white text-sm">
                    {item.name}
                  </div>
                  <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Kutu #{item.boxId} • {item.label}
                  </div>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-black ${
                  item.positive
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'bg-rose-600 text-white'
                }`}
              >
                {item.deltaText}
              </span>
            </div>
          ))}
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
                <span className="font-extrabold text-violet-700 dark:text-violet-300">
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
              className="px-6 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-sm shadow-[0_4px_0_#4c1d95] bento-press transition"
            >
              {state.currentRound >= state.totalRounds ? 'Final Sonuçları →' : 'Sonraki Tur →'}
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

  // --- EKRAN 5: OYUN SONU ---
  return (
    <div className="space-y-6 text-center animate-pop-in">
      <div className="space-y-1.5">
        <div className="text-5xl">🏆</div>
        <h2 className="text-2xl font-black text-zinc-900 dark:text-white">Oyun Bitti!</h2>
        <p className="text-zinc-600 dark:text-zinc-400 text-sm font-medium">
          📦 Kutu Açma / Takas Düellosu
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