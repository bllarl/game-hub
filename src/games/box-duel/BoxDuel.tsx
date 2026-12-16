import { useEffect, useRef, useState } from 'react';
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
  actedAt?: number;
}

interface RoundLog {
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

type BoxDuelMode = 'classic' | 'chaos';

interface BoxDuelState {
  phase: 'setup' | 'action' | 'reveal' | 'finished';
  mode?: BoxDuelMode;
  bombCount?: number;
  totalRounds: number;
  currentRound: number;
  phaseStartedAt: number;
  boxes: Record<string, PlayerBox>;
  actions: Record<string, PlayerAction>;
  shieldsLeft: Record<string, number>;
  scores: Record<string, number>;
  roundLogs: RoundLog[];
  tiedPlayerIds: string[];
  tieFloorScore?: number;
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

function buildBoxPool(bombPenalty = 100): PlayerBox[] {
  const safePenalty = Math.abs(bombPenalty);
  return [
    { type: 'jackpot', icon: '💎', label: '+200 Elmas', points: 200 },
    { type: 'gold', icon: '🪙', label: '+100 Altın', points: 100 },
    { type: 'coin', icon: '✨', label: '+50 Gümüş', points: 50 },
    { type: 'bomb', icon: '💣', label: `-${safePenalty} Bomba`, points: -safePenalty },
    { type: 'empty', icon: '💨', label: '0 Boş Kutu', points: 0 },
  ];
}

function dealBoxes(
  playerUids: string[],
  bombPenalty = 100,
  bombCount = 1
): Record<string, PlayerBox> {
  const pool = buildBoxPool(bombPenalty);
  const deck: PlayerBox[] = [];
  const safeBombs = Math.max(1, Math.min(bombCount, Math.max(1, playerUids.length - 1)));
  deck.push(pool[0]);
  for (let b = 0; b < safeBombs && deck.length < playerUids.length; b++) {
    deck.push(pool[3]);
  }
  while (deck.length < playerUids.length) {
    deck.push(pool[Math.floor(Math.random() * pool.length)]);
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
  showDraftModes,
  updateGameState,
  patchGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const { buildGameSnapshot } = useAppConfig();
  const runtime = useGameRuntimeConfig('box-duel', room.gameState, { showDraftModes });
  const gameParams = runtime.params;
  const roundsOpt = runtime.getOption<number>('totalRounds');
  const bombCountOpt = runtime.getOption<number>('bombCount');

  const actionDuration = getNumParam(gameParams, 'actionDurationSec', ACTION_DURATION);
  const defaultRounds = roundsOpt?.defaultValue ?? 5;
  const defaultBombCount = bombCountOpt?.defaultValue ?? 1;
  const initialShieldsCount = getNumParam(gameParams, 'initialShields', INITIAL_SHIELDS);
  const peaceBonus = getNumParam(gameParams, 'peaceBonus', 50);
  const bombPenalty = getNumParam(gameParams, 'bombPenalty', 100);
  const tieExtraShields = getNumParam(gameParams, 'tieExtraShields', 1);

  const [swapMode, setSwapMode] = useState<boolean>(false);
  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(actionDuration);

  const rawState = room.gameState as Partial<BoxDuelState> | undefined;
  const state: BoxDuelState = rawState?.phase
    ? { ...DEFAULT_STATE, ...(rawState as BoxDuelState) }
    : {
        ...DEFAULT_STATE,
        totalRounds: defaultRounds,
        bombCount: defaultBombCount,
        ...(rawState || {}),
      };

  const activeModeId = runtime.resolveMode(state.mode) as BoxDuelMode | null;
  const effectiveMode: BoxDuelMode = activeModeId === 'chaos' ? 'chaos' : 'classic';
  const selectedRounds = roundsOpt
    ? roundsOpt.resolve(state.totalRounds)
    : state.totalRounds || defaultRounds;
  const selectedBombCount = bombCountOpt
    ? bombCountOpt.resolve(state.bombCount)
    : state.bombCount || defaultBombCount;
  const effectiveBombCount =
    effectiveMode === 'chaos' ? selectedBombCount + 1 : selectedBombCount;

  const players = Object.values(room.players || {});
  const isTieBreaker = (state.tiedPlayerIds?.length || 0) > 0;
  const activePlayers = isTieBreaker
    ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
    : players;
  const amIActive = activePlayers.some((p) => p.uid === uid);

  const myBox = state.boxes?.[uid];
  const myAction = state.actions?.[uid];
  const myShields = state.shieldsLeft?.[uid] ?? initialShieldsCount;
  const selectedTargetName =
    myAction?.type === 'swap' && myAction.targetUid
      ? activePlayers.find((p) => p.uid === myAction.targetUid)?.name
      : null;

  const actedCount = activePlayers.filter(
    (p) => state.actions?.[p.uid] !== undefined
  ).length;
  const allActed =
    activePlayers.length > 0 && actedCount === activePlayers.length;

  const prevPhaseRef = useRef<string>(state.phase);
  const lastTickSecRef = useRef<number>(actionDuration);
  const autoResolveKeyRef = useRef<string>('');
  const busyRef = useRef<boolean>(false);
  const stateRef = useRef<BoxDuelState>(state);
  const activePlayersRef = useRef(activePlayers);
  const playersRef = useRef(players);
  stateRef.current = state;
  activePlayersRef.current = activePlayers;
  playersRef.current = players;
  const isMarathonActive = room.marathon?.status === 'ACTIVE';

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  useEffect(() => {
    setSwapMode(false);
    busyRef.current = false;
  }, [state.currentRound, state.phase]);

  // Aktif oyuncu sayısı 2'nin altına düşerse (rakip ayrıldıysa) oyunu kilitlemeden bitir
  useEffect(() => {
    if (!isHost || state.phase !== 'action' || activePlayers.length >= 2) return;
    void updateGameState({
      ...stateRef.current,
      phase: 'finished',
    });
  }, [isHost, state.phase, activePlayers.length]);

  // --- ZAMANLAYICI ---
  useEffect(() => {
    if (state.phase !== 'action' || !state.phaseStartedAt) {
      setTimeLeft(actionDuration);
      return;
    }

    lastTickSecRef.current = actionDuration;
    const roundKey = `round-${state.currentRound}-${state.phaseStartedAt}`;

    const tick = () => {
      const elapsed = Math.floor((Date.now() - state.phaseStartedAt) / 1000);
      const remaining = Math.min(actionDuration, Math.max(0, actionDuration - elapsed));
      setTimeLeft(remaining);

      if (remaining !== lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        if (remaining > 0 && remaining <= 5 && amIActive) {
          sound.urgentTick();
        }
      }

      if (remaining === 0 && isHost && autoResolveKeyRef.current !== roundKey) {
        autoResolveKeyRef.current = roundKey;
        void handleResolveRound(true);
      }
    };

    tick();
    const interval = setInterval(tick, 250);

    return () => clearInterval(interval);
  }, [state.phase, state.phaseStartedAt, state.currentRound, isHost, amIActive]);

  // --- SES EFEKTLERİ ---
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'reveal' && state.phase === 'reveal') {
      const finalBox = state.boxes?.[uid];
      if (finalBox?.type === 'bomb') {
        sound.boom();
      } else if (finalBox && finalBox.points > 0) {
        sound.correct(finalBox.type === 'jackpot' ? 3 : 0);
      } else if (finalBox) {
        sound.select();
      }
    }

    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase]);

  async function handleStartGame(overrideRounds?: number) {
    if (!isHost || !runtime.hasPlayableMode || !activeModeId) return;
    const rounds = roundsOpt
      ? roundsOpt.resolve(overrideRounds ?? selectedRounds)
      : overrideRounds ?? selectedRounds;
    const bombs = bombCountOpt ? bombCountOpt.resolve(selectedBombCount) : selectedBombCount;
    const dealBombCount = effectiveMode === 'chaos' ? bombs + 1 : bombs;
    const uids = players.map((p) => p.uid);

    const initialScores: Record<string, number> = {};
    const initialShields: Record<string, number> = {};
    uids.forEach((id) => {
      initialScores[id] = 0;
      initialShields[id] = initialShieldsCount;
    });

    autoResolveKeyRef.current = '';

    await updateGameState({
      phase: 'action',
      mode: effectiveMode,
      bombCount: bombs,
      totalRounds: rounds,
      currentRound: 1,
      phaseStartedAt: Date.now(),
      boxes: dealBoxes(uids, bombPenalty, dealBombCount),
      actions: {},
      shieldsLeft: initialShields,
      scores: initialScores,
      roundLogs: [],
      tiedPlayerIds: [],
      configSnapshot: buildGameSnapshot('box-duel', effectiveMode),
    });
  }

  async function handleChooseAction(action: PlayerAction) {
    if (state.phase !== 'action' || !amIActive) return;
    if (action.type === 'shield' && myShields <= 0) return;

    sound.select();
    setSwapMode(false);
    await patchGameState(`actions.${uid}`, { ...action, actedAt: Date.now() });
  }

  async function handleResolveRound(force = false) {
    const latestState = stateRef.current;
    const latestActivePlayers = activePlayersRef.current;
    const latestPlayers = playersRef.current;
    if (!isHost || latestState.phase !== 'action' || busyRef.current) return;

    const everyoneActed =
      latestActivePlayers.length > 0 &&
      latestActivePlayers.every((p) => latestState.actions?.[p.uid] !== undefined);
    if (!force && !everyoneActed) return;

    busyRef.current = true;
    autoResolveKeyRef.current = `round-${latestState.currentRound}-${latestState.phaseStartedAt}`;

    try {
      const currentBoxes: Record<string, PlayerBox> = { ...latestState.boxes };
      const nextShields: Record<string, number> = { ...latestState.shieldsLeft };
      const nextScores: Record<string, number> = { ...latestState.scores };
      const logs: RoundLog[] = [];
      const touchedPlayers = new Set<string>();
      const processedMutualPairs = new Set<string>();
      const activeIds = new Set(latestActivePlayers.map((p) => p.uid));

      const getName = (id: string) => latestPlayers.find((p) => p.uid === id)?.name || 'Oyuncu';

      const shieldedSet = new Set<string>();
      latestActivePlayers.forEach((p) => {
        const act = latestState.actions?.[p.uid];
        if (act?.type === 'shield' && (nextShields[p.uid] || 0) > 0) {
          shieldedSet.add(p.uid);
          nextShields[p.uid] = nextShields[p.uid] - 1;
          logs.push({
            text: `🛡️ ${p.name} kalkanını açtı! (Kalan: ${nextShields[p.uid]})`,
            tone: 'neutral',
          });
        }
      });

      // Takasları hamle zamanına göre deterministik sırala (UID bias'ını ortadan kaldırır)
      const swapActors = [...latestActivePlayers]
        .filter((p) => latestState.actions?.[p.uid]?.type === 'swap')
        .sort(
          (a, b) =>
            (latestState.actions?.[a.uid]?.actedAt || 0) -
              (latestState.actions?.[b.uid]?.actedAt || 0) || a.uid.localeCompare(b.uid)
        );

      swapActors.forEach((p) => {
        const act = latestState.actions?.[p.uid];
        if (act?.type !== 'swap' || !act.targetUid) return;

        const targetId = act.targetUid;
        if (targetId === p.uid || !activeIds.has(targetId)) return;
        if (!currentBoxes[p.uid] || !currentBoxes[targetId]) return;

        if (shieldedSet.has(targetId)) {
          logs.push({
            text: `🚫 ${p.name}, ${getName(targetId)}'in kutusunu çalmaya çalıştı ama KALKANA çarptı!`,
            tone: 'bad',
          });
          return;
        }

        const targetAct = latestState.actions?.[targetId];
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

      const inTie = (latestState.tiedPlayerIds?.length || 0) > 0;
      const tieFloor = typeof latestState.tieFloorScore === 'number' ? latestState.tieFloorScore : 0;

      latestActivePlayers.forEach((p) => {
        const box = currentBoxes[p.uid];
        const act = latestState.actions?.[p.uid];
        let delta = box ? box.points : 0;

        // +50 cesaret bonusu yalnızca bilinçli olarak 'peace' seçenlere verilir (AFK'ya değil)
        if (act?.type === 'peace' && !touchedPlayers.has(p.uid)) {
          delta += peaceBonus;
          logs.push({
            text: `🤝 ${p.name} barışçıl kaldı ve kimse dokunmadığı için +${peaceBonus} cesaret bonusu aldı!`,
            tone: 'good',
          });
        }

        const computed = Math.max(0, (nextScores[p.uid] || 0) + delta);
        // Uzatmada liderlerin puanı uzatma öncesi taban puanının altına düşmez
        nextScores[p.uid] = inTie ? Math.max(tieFloor, computed) : computed;
      });

      await updateGameState({
        ...latestState,
        phase: 'reveal',
        boxes: currentBoxes,
        shieldsLeft: nextShields,
        scores: nextScores,
        roundLogs: logs,
      });
    } catch {
      busyRef.current = false;
      autoResolveKeyRef.current = '';
    }
  }

  async function handleNextRound() {
    if (!isHost || state.phase !== 'reveal' || busyRef.current) return;
    busyRef.current = true;

    try {
      if (state.currentRound >= state.totalRounds || players.length < 2) {
        const maxScore =
          activePlayers.length > 0
            ? Math.max(...activePlayers.map((p) => state.scores?.[p.uid] || 0))
            : 0;
        const leaders = activePlayers.filter((p) => (state.scores?.[p.uid] || 0) === maxScore);

        if (leaders.length > 1) {
          sound.tieBreaker();
          const leaderIds = leaders.map((l) => l.uid);
          autoResolveKeyRef.current = '';

          // Uzatma turunda kalkanı 0 olan liderlere +1 uzatma kalkanı ver (2 kişilik kilidi önler)
          const nextShields = { ...state.shieldsLeft };
          leaderIds.forEach((id) => {
            if ((nextShields[id] || 0) <= 0) {
              nextShields[id] = tieExtraShields;
            }
          });

          await updateGameState({
            ...state,
            phase: 'action',
            currentRound: state.currentRound + 1,
            phaseStartedAt: Date.now(),
            boxes: dealBoxes(leaderIds, bombPenalty, effectiveBombCount),
            actions: {},
            shieldsLeft: nextShields,
            roundLogs: [],
            tiedPlayerIds: leaderIds,
            tieFloorScore: maxScore,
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
        boxes: dealBoxes(players.map((p) => p.uid), bombPenalty, effectiveBombCount),
        actions: {},
        roundLogs: [],
        tiedPlayerIds: [],
      });
    } catch {
      busyRef.current = false;
      autoResolveKeyRef.current = '';
    }
  }

  const TopStatusBar = (
    <div className="flex items-center justify-between pb-3.5 mb-5 border-b border-zinc-200 dark:border-zinc-800/90">
      <div className="flex items-center gap-2.5">
        <AnimatedScoreBadge score={state.scores?.[uid] || 0} accent="violet" />
        <span className="px-3 py-1 rounded-full bg-sky-100 dark:bg-sky-500/20 border border-sky-300 dark:border-sky-400/35 text-sky-900 dark:text-sky-200 font-extrabold text-xs">
          🛡️ {myShields} Kalkan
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
    const roundsEditable = isHost && (roundsOpt?.allowHostOverride ?? true);
    const bombsEditable = isHost && (bombCountOpt?.allowHostOverride ?? true);
    const availableRounds = roundsOpt?.options ?? [4, 5, 7];
    const availableBombs = bombCountOpt?.options ?? [1, 2, 3];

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
            className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 cursor-pointer"
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>

        {!runtime.hasPlayableMode && (
          <ModeMaintenanceBanner message={runtime.maintenanceBannerMessage} />
        )}

        <SetupModeSelector
          modes={runtime.visibleModes}
          selectedModeId={activeModeId}
          isHost={isHost}
          accent="violet"
          onSelect={(id) => {
            sound.select();
            void patchGameState('mode', id);
          }}
        />

        <div className="space-y-5">
          <p className="text-zinc-700 dark:text-zinc-300 text-sm font-medium">
            Herkes kendi kutusunun içini gizlice görür. Elinde bomba (-{bombPenalty}) varsa birine kitle, elmas varsa kalkanını yakıp yakmamaya karar ver! Oyun boyu <b>{initialShieldsCount} kalkanın</b> var.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                  Tur Sayısı
                </label>
                {!(roundsOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
              </div>
              <div className="flex flex-wrap gap-2">
                {availableRounds.map((rnd) => (
                  <button
                    key={rnd}
                    type="button"
                    disabled={!roundsEditable}
                    onClick={() => {
                      if (!roundsEditable) return;
                      sound.select();
                      void patchGameState('totalRounds', rnd);
                    }}
                    className={`flex-1 min-w-[70px] py-2.5 px-3 rounded-full font-extrabold text-sm border transition ${
                      roundsEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      selectedRounds === rnd
                        ? 'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    {rnd} Tur
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                  💣 Bomba Sayısı
                </label>
                {!(bombCountOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
              </div>
              <div className="flex flex-wrap gap-2">
                {availableBombs.map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    disabled={!bombsEditable}
                    onClick={() => {
                      if (!bombsEditable) return;
                      sound.select();
                      void patchGameState('bombCount', cnt);
                    }}
                    className={`flex-1 min-w-[70px] py-2.5 px-3 rounded-full font-extrabold text-sm border transition ${
                      bombsEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      selectedBombCount === cnt
                        ? 'bg-rose-600 dark:bg-rose-500 border-rose-700 dark:border-rose-400 text-white shadow-[0_3px_0_#881337]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    💣 {cnt}
                  </button>
                ))}
              </div>
              {effectiveMode === 'chaos' && (
                <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  💥 Kaos Modu ekstra +1 bomba daha ekler (toplam {effectiveBombCount}).
                </p>
              )}
            </div>
          </div>

          {isHost ? (
            <button
              onClick={() => handleStartGame()}
              disabled={!runtime.hasPlayableMode}
              className="w-full py-3.5 rounded-full bg-violet-600 hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-white shadow-[0_4px_0_#4c1d95] bento-press transition cursor-pointer"
            >
              Kutuları Dağıt ve Başla →
            </button>
          ) : (
            <div className="p-3.5 rounded-2xl bg-violet-500/10 border border-violet-400/35 text-center text-xs sm:text-sm font-bold text-violet-900 dark:text-violet-200 animate-pulse">
              👀 Host ayarları seçiyor — birazdan başlıyor...
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 2: GİZLİ KUTU & HAMLE SEÇİMİ ---
  if (state.phase === 'action') {
    const progressPct = (timeLeft / Math.max(1, actionDuration)) * 100;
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
            <div
              className={`p-6 rounded-3xl border text-center space-y-1.5 ${
                myBox.type === 'bomb'
                  ? 'bg-rose-100 dark:bg-rose-500/15 border-rose-400/70 animate-shake'
                  : myBox.type === 'jackpot'
                  ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-400/70 animate-correct-ring'
                  : 'bg-zinc-100 dark:bg-[#27272a]/80 border-zinc-300 dark:border-zinc-700'
              }`}
            >
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                🔒 Senin Kutun (Sadece Sen Görüyorsun)
              </div>
              <div className="text-4xl">{myBox.icon}</div>
              <div className="text-2xl font-black text-zinc-900 dark:text-white">{myBox.label}</div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                onClick={() => handleChooseAction({ type: 'shield' })}
                disabled={myShields <= 0}
                className={`p-4 rounded-2xl border text-left space-y-1 bento-press transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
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
                onClick={() => {
                  sound.select();
                  setSwapMode(true);
                }}
                className={`p-4 rounded-2xl border text-left space-y-1 bento-press transition cursor-pointer ${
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
                className={`p-4 rounded-2xl border text-left space-y-1 bento-press transition cursor-pointer ${
                  myAction?.type === 'peace'
                    ? 'bg-emerald-100 dark:bg-emerald-500/25 border-emerald-600 dark:border-emerald-400 ring-2 ring-emerald-500/30'
                    : 'bg-white dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 hover:border-emerald-500'
                }`}
              >
                <div className="font-black text-zinc-900 dark:text-white text-sm">
                  🤝 Barışçıl Kal
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Dokunulmazsan +{peaceBonus} cesaret bonusu!
                </p>
              </button>
            </div>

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
                        className={`px-4 py-2 rounded-full border text-xs font-extrabold flex items-center gap-2 bento-press transition cursor-pointer ${
                          isSelected
                            ? 'bg-rose-600 text-white border-rose-700'
                            : 'bg-white dark:bg-[#27272a] text-zinc-900 dark:text-white border-zinc-300 dark:border-zinc-700 hover:border-rose-500'
                        }`}
                      >
                        <span>
                          {p.avatar ? `${p.avatar} ` : ''}
                          {p.name}
                        </span>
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
              {isTieBreaker
                ? 'Uzatma turunu izliyorsun — liderler hamlelerini seçiyor...'
                : 'Seyirci modundasın — oyuncular gizli hamlelerini seçiyor...'}
            </p>
          </div>
        )}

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
                type="button"
                onClick={() => void handleResolveRound()}
                disabled={!allActed}
                className={`px-6 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#9a3412] bento-press transition cursor-pointer ${
                  allActed ? 'ring-2 ring-amber-400/50 animate-pop-in' : ''
                }`}
              >
                {allActed
                  ? '✨ Hamleleri Çöz! 💥'
                  : `Tüm oyuncuların hamlesi bekleniyor (${actedCount}/${activePlayers.length})...`}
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

        {state.roundLogs && state.roundLogs.length > 0 && (
          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Neler Oldu?
            </div>
            {state.roundLogs.map((log, i) => (
              <div
                key={i}
                style={{ animationDelay: `${i * 45}ms` }}
                className={`animate-fade-in-up p-3 rounded-2xl border text-xs font-bold ${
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {activePlayers.map((p) => {
            const box = state.boxes?.[p.uid];
            const isBomb = box?.type === 'bomb';
            return (
              <div
                key={p.uid}
                className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                  isBomb
                    ? 'bg-rose-100/80 dark:bg-rose-500/15 border-rose-400/70 animate-shake'
                    : 'bg-zinc-100 dark:bg-[#27272a]/80 border-zinc-200 dark:border-zinc-700'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">{box?.icon || '📦'}</span>
                  <div>
                    <div className="font-extrabold text-zinc-900 dark:text-white text-sm">
                      {p.avatar ? `${p.avatar} ` : ''}
                      {p.name}
                    </div>
                    <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                      Elinde Kalan: {box?.label}
                    </div>
                  </div>
                </div>
                <span className="font-mono font-extrabold text-violet-700 dark:text-violet-300 text-sm">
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
              className="px-6 py-2.5 rounded-full bg-violet-600 hover:bg-violet-500 text-white font-display font-extrabold text-sm shadow-[0_4px_0_#4c1d95] bento-press transition cursor-pointer"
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
        subtitle="👀 Kutuna Bak & Kitle"
        players={players}
        scores={state.scores || {}}
        accent="violet"
      />

      {isMarathonActive ? (
        <p className="text-center text-xs font-bold text-amber-700 dark:text-amber-300 animate-pulse">
          🏆 Maraton puanları kaydediliyor...
        </p>
      ) : isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() => handleStartGame(state.totalRounds)}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
          >
            Tekrar Oyna
          </button>
          <button
            onClick={() => updateGameState(DEFAULT_STATE as unknown as Record<string, unknown>)}
            className="py-3 px-4 rounded-full bg-violet-600 hover:bg-violet-500 text-white font-display font-extrabold text-xs shadow-[0_4px_0_#4c1d95] bento-press transition cursor-pointer"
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