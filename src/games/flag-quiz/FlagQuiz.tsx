import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatedScoreBadge, GamePodium } from '../../core/components/GameUI';
import {
  getDifficultyMeta,
  type DifficultyLevel,
} from '../../core/difficulty';
import { getMuted, setMuted, sound } from '../../core/sound';
import { getNumParam } from '../../core/configSchema';
import { useAppConfig, useGameRuntimeConfig } from '../../core/useAppConfig';
import {
  LockedOptionBadge,
  ModeMaintenanceBanner,
  SetupModeSelector,
} from '../../core/components/GameSetupHelpers';
import type { GameComponentProps } from '../../core/types';
import {
  buildFlagQuestions,
  FLAG_POOL,
  getFlagPngUrl,
  getFlagSvgUrl,
  type GeneratedFlagQuestion,
} from '../../data/pools/flags';

interface PlayerFlagAnswer {
  optionIndex: number;
  answeredAt: number;
  submittedAt?: number;
}

type FlagPreloadStatus = 'loading' | 'png' | 'svg' | 'error';

interface PreloadedFlagEntry {
  status: FlagPreloadStatus;
  img?: HTMLImageElement;
}

interface RoundGain {
  base: number;
  speedBonus: number;
  total: number;
}

interface FlagQuizState {
  phase: 'setup' | 'question' | 'reveal' | 'finished';
  difficulty: DifficultyLevel;
  questionDurationSec?: number;
  mainQuestionCount: number;
  roundEndIndex: number;
  currentIndex: number;
  questions: GeneratedFlagQuestion[];
  questionStartedAt: number;
  revealStartedAt?: number;
  answers: Record<string, PlayerFlagAnswer>;
  lastRoundGains: Record<string, RoundGain>;
  scores: Record<string, number>;
  tiedPlayerIds: string[];
  briefingPassed?: boolean;
}

const QUESTION_DURATION = 20;
const BASE_CORRECT_POINTS = 10;
const ROUND_COUNT_OPTIONS = [10, 15, 20] as const;
const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

const DIFFICULTY_FLAG_HINTS: Record<DifficultyLevel, string> = {
  easy: 'Tanıdık ve popüler dünya bayrakları gelir.',
  medium: 'Klasik ve orta seviye bayraklar karışık gelir; arada kafa karıştıran şıklar çıkar.',
  hard: 'Nadir bayraklar ve birbirine ikiz kadar benzeyen bayrak çeldiricileri masaya düşer!',
};

const DEFAULT_STATE: FlagQuizState = {
  phase: 'setup',
  difficulty: 'medium',
  mainQuestionCount: 10,
  roundEndIndex: 10,
  currentIndex: 0,
  questions: [],
  questionStartedAt: 0,
  answers: {},
  lastRoundGains: {},
  scores: {},
  tiedPlayerIds: [],
};

function computeSpeedBonus(
  questionStartedAt: number,
  answeredAt: number,
  durationSec = QUESTION_DURATION,
  maxBonus = 3
): number {
  if (maxBonus <= 0) return 0;
  const elapsedSec = Math.max(0, (answeredAt - questionStartedAt) / 1000);
  const remainingSec = Math.max(0, durationSec - elapsedSec);
  const bonus = Math.ceil((remainingSec / Math.max(1, durationSec)) * maxBonus);
  return Math.min(maxBonus, Math.max(1, bonus));
}

function FlagImage({
  code,
  preloadedStatus,
  onReady,
}: {
  code: string;
  preloadedStatus?: FlagPreloadStatus;
  onReady?: () => void;
}) {
  const [sourceMode, setSourceMode] = useState<'png' | 'svg' | 'fallback'>(() =>
    preloadedStatus === 'svg' ? 'svg' : 'png'
  );
  const [loaded, setLoaded] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    setSourceMode(preloadedStatus === 'svg' ? 'svg' : 'png');
    setLoaded(false);
  }, [code]);

  useEffect(() => {
    if (!loaded && sourceMode === 'png' && preloadedStatus === 'svg') {
      setSourceMode('svg');
    }
  }, [preloadedStatus, loaded, sourceMode]);

  useEffect(() => {
    if (sourceMode === 'fallback') return;
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
      onReadyRef.current?.();
    }
  }, [code, sourceMode, retryKey]);

  if (sourceMode === 'fallback') {
    return (
      <div className="w-full max-w-[300px] sm:max-w-[320px] aspect-[3/2] mx-auto rounded-2xl bg-zinc-200/80 dark:bg-zinc-800/90 border-2 border-dashed border-zinc-300 dark:border-zinc-700 flex flex-col items-center justify-center gap-2 px-4 text-zinc-600 dark:text-zinc-300 shadow-inner select-none">
        <span className="text-4xl">🏁</span>
        <div className="space-y-0.5 text-center">
          <p className="text-xs font-extrabold">Bayrak görseli yüklenemedi</p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Bağlantını kontrol edip tekrar deneyebilirsin.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoaded(false);
            setSourceMode('png');
            setRetryKey((k) => k + 1);
          }}
          className="mt-0.5 text-[11px] font-extrabold px-3 py-1 rounded-full bg-zinc-300/80 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-800 dark:text-zinc-100 transition cursor-pointer"
        >
          ↻ Tekrar Dene
        </button>
      </div>
    );
  }

  const src = sourceMode === 'png' ? getFlagPngUrl(code) : getFlagSvgUrl(code);

  return (
    <div className="relative w-full max-w-[300px] sm:max-w-[320px] aspect-[3/2] mx-auto rounded-2xl overflow-hidden bg-zinc-200/70 dark:bg-zinc-900/90 border-2 border-zinc-300/90 dark:border-zinc-700/90 shadow-lg flex items-center justify-center select-none">
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 z-10 animate-pulse bg-gradient-to-br from-zinc-200 via-zinc-100 to-zinc-200 dark:from-zinc-800 dark:via-zinc-700/90 dark:to-zinc-800 flex flex-col items-center justify-center gap-2.5"
        >
          <div className="w-12 h-8 rounded-lg bg-zinc-300/80 dark:bg-zinc-600/70" />
          <div className="w-24 h-2 rounded-full bg-zinc-300/75 dark:bg-zinc-600/60" />
        </div>
      )}
      <img
        ref={imgRef}
        key={`${code}-${sourceMode}-${retryKey}`}
        src={src}
        alt="Ülke bayrağı"
        draggable={false}
        decoding="async"
        onLoad={() => {
          setLoaded(true);
          onReadyRef.current?.();
        }}
        onError={() => {
          setLoaded(false);
          setSourceMode((prev) => (prev === 'png' ? 'svg' : 'fallback'));
        }}
        className={`w-full h-full object-contain p-1.5 transition-opacity duration-300 ease-out ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}

export function FlagQuiz({
  room,
  uid,
  isHost,
  showDraftModes,
  updateGameState,
  patchGameState,
  updateRoomStatus,
  promoteWaitingSpectators,
}: GameComponentProps) {
  const { buildGameSnapshot } = useAppConfig();
  const runtime = useGameRuntimeConfig('flag-quiz', room.gameState, { showDraftModes });
  const gameParams = runtime.params;
  const countOpt = runtime.getOption<number>('questionCount');
  const durationOpt = runtime.getOption<number>('questionDurationSec');

  const defaultQuestionDuration =
    durationOpt?.defaultValue ?? getNumParam(gameParams, 'questionDurationSec', QUESTION_DURATION);
  const defaultQuestionCount = countOpt?.defaultValue ?? 10;
  const defaultDifficulty: DifficultyLevel =
    runtime.defaultModeId === 'easy' || runtime.defaultModeId === 'hard'
      ? runtime.defaultModeId
      : 'medium';
  const baseCorrectPoints = getNumParam(gameParams, 'baseCorrectPoints', BASE_CORRECT_POINTS);
  const speedBonusMax = getNumParam(gameParams, 'speedBonusMax', 3);
  const revealDurationSec = getNumParam(gameParams, 'revealDurationSec', 0);

  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [preloadedFlags, setPreloadedFlags] = useState<Record<string, FlagPreloadStatus>>({});

  const rawState = room.gameState as Partial<FlagQuizState> | undefined;
  const rawPhase = rawState?.phase as string | undefined;
  const normalizedPhase: FlagQuizState['phase'] =
    rawPhase === 'playing'
      ? 'question'
      : rawPhase === 'setup' ||
        rawPhase === 'question' ||
        rawPhase === 'reveal' ||
        rawPhase === 'finished'
      ? rawPhase
      : DEFAULT_STATE.phase;

  const state: FlagQuizState = {
    ...DEFAULT_STATE,
    difficulty: defaultDifficulty,
    mainQuestionCount: defaultQuestionCount,
    roundEndIndex: defaultQuestionCount,
    questionDurationSec: defaultQuestionDuration,
    ...(rawState || {}),
    phase: normalizedPhase,
  };

  const resolvedDiffMode = runtime.resolveMode(state.difficulty) as DifficultyLevel | null;
  const difficulty: DifficultyLevel = resolvedDiffMode || defaultDifficulty;
  const roundCount: number = countOpt
    ? countOpt.resolve(state.mainQuestionCount)
    : state.mainQuestionCount || defaultQuestionCount;
  const selectedDurationSec: number = durationOpt
    ? durationOpt.resolve(state.questionDurationSec)
    : state.questionDurationSec || defaultQuestionDuration;
  const questionDuration =
    state.phase === 'setup'
      ? selectedDurationSec
      : typeof state.questionDurationSec === 'number' && state.questionDurationSec >= 5
      ? state.questionDurationSec
      : selectedDurationSec;

  const [timeLeft, setTimeLeft] = useState<number>(questionDuration);

  const players = Object.values(room.players || {});
  const currentQuestion = state.questions?.[state.currentIndex];
  const myAnswer = state.answers?.[uid];
  const isTieBreaker = (state.tiedPlayerIds?.length || 0) > 0;
  const activeDifficultyMeta = getDifficultyMeta(difficulty);
  const isMarathonActive = room.marathon?.status === 'ACTIVE';

  const eligiblePlayers = isTieBreaker
    ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
    : players;
  const canIAnswer = !isTieBreaker || state.tiedPlayerIds.includes(uid);

  const answeredCount = eligiblePlayers.filter(
    (p) => state.answers?.[p.uid] !== undefined
  ).length;
  const allAnswered =
    eligiblePlayers.length > 0 && answeredCount === eligiblePlayers.length;

  const prevPhaseRef = useRef<string>(state.phase);
  const lastTickSecRef = useRef<number>(questionDuration);
  const autoRevealedRef = useRef<number>(0);
  const autoAdvancedRef = useRef<number>(0);
  const streakRef = useRef<number>(0);
  const busyRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const preloadedFlagsRef = useRef<Map<string, PreloadedFlagEntry>>(new Map());
  const stateRef = useRef<FlagQuizState>(state);
  const playersRef = useRef(players);
  const eligiblePlayersRef = useRef(eligiblePlayers);

  stateRef.current = state;
  playersRef.current = players;
  eligiblePlayersRef.current = eligiblePlayers;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  const preloadFlag = useCallback((rawCode?: string) => {
    if (!rawCode) return;
    const code = rawCode.toLowerCase();
    const existing = preloadedFlagsRef.current.get(code);
    if (existing && existing.status !== 'error') return;

    const pngImg = new Image();
    pngImg.decoding = 'async';
    preloadedFlagsRef.current.set(code, { status: 'loading', img: pngImg });

    pngImg.onload = () => {
      preloadedFlagsRef.current.set(code, { status: 'png', img: pngImg });
      if (mountedRef.current) {
        setPreloadedFlags((prev) =>
          prev[code] === 'png' ? prev : { ...prev, [code]: 'png' }
        );
      }
    };

    pngImg.onerror = () => {
      const svgImg = new Image();
      svgImg.decoding = 'async';
      preloadedFlagsRef.current.set(code, { status: 'loading', img: svgImg });

      svgImg.onload = () => {
        preloadedFlagsRef.current.set(code, { status: 'svg', img: svgImg });
        if (mountedRef.current) {
          setPreloadedFlags((prev) =>
            prev[code] === 'svg' ? prev : { ...prev, [code]: 'svg' }
          );
        }
      };

      svgImg.onerror = () => {
        preloadedFlagsRef.current.set(code, { status: 'error' });
        if (mountedRef.current) {
          setPreloadedFlags((prev) =>
            prev[code] === 'error' ? prev : { ...prev, [code]: 'error' }
          );
        }
      };

      svgImg.src = getFlagSvgUrl(code);
    };

    pngImg.src = getFlagPngUrl(code);
  }, []);

  const preloadFlagBatch = useCallback(
    (codes: string[]) => {
      codes.forEach((code) => preloadFlag(code));
    },
    [preloadFlag]
  );

  const questionsSignature = (state.questions || []).map((q) => q.code).join(',');

  // Maçtaki tüm seçili bayrakları arka planda önbelleğe al (aktif ve sıradaki öncelikli)
  useEffect(() => {
    if (!questionsSignature) return;
    const allCodes = questionsSignature.split(',').filter(Boolean);
    if (allCodes.length === 0) return;

    const priorityCodes: string[] = [];
    for (let offset = 0; offset <= 2; offset++) {
      const code = allCodes[state.currentIndex + offset];
      if (code) priorityCodes.push(code);
    }

    const ordered = [...new Set([...priorityCodes, ...allCodes])];
    preloadFlagBatch(ordered);
  }, [questionsSignature, state.currentIndex, preloadFlagBatch]);

  useEffect(() => {
    if (state.phase === 'setup') {
      streakRef.current = 0;
    }
    busyRef.current = false;
  }, [state.phase, state.currentIndex, isHost]);

  // 20 sn soru sayacı — otomatik geçiş yalnızca süre dolduğunda (timeLeft <= 0)
  useEffect(() => {
    if (state.phase !== 'question' || !state.questionStartedAt) {
      setTimeLeft(questionDuration);
      return;
    }

    lastTickSecRef.current = questionDuration;

    const tick = () => {
      const elapsed = Math.floor((Date.now() - state.questionStartedAt) / 1000);
      const remaining = Math.min(questionDuration, Math.max(0, questionDuration - elapsed));
      setTimeLeft(remaining);

      if (remaining !== lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        if (remaining > 0 && remaining <= 5) {
          sound.urgentTick();
        }
      }

      if (remaining <= 0 && isHost && autoRevealedRef.current !== state.questionStartedAt) {
        autoRevealedRef.current = state.questionStartedAt;
        void handleReveal(true);
      }
    };

    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [state.phase, state.questionStartedAt, state.currentIndex, isHost, questionDuration]);

  useEffect(() => {
    if (
      !isHost ||
      revealDurationSec <= 0 ||
      state.phase !== 'reveal' ||
      !state.revealStartedAt
    ) {
      return;
    }
    const startedAt = state.revealStartedAt;
    const waitMs = Math.max(0, revealDurationSec * 1000 - (Date.now() - startedAt));
    const timer = setTimeout(() => {
      if (autoAdvancedRef.current === startedAt) return;
      autoAdvancedRef.current = startedAt;
      void handleNext();
    }, waitMs);
    return () => clearTimeout(timer);
  }, [isHost, revealDurationSec, state.phase, state.revealStartedAt, state.currentIndex]);

  // Ses efektleri
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'reveal' && state.phase === 'reveal' && currentQuestion && canIAnswer) {
      if (myAnswer && myAnswer.optionIndex === currentQuestion.correctIndex) {
        sound.correct(streakRef.current);
        streakRef.current += 1;
      } else {
        streakRef.current = 0;
        sound.wrong();
      }
    }

    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase]);

  async function handleStartGame(
    overrideCount?: number,
    overrideDifficulty?: DifficultyLevel
  ) {
    if (!isHost || busyRef.current || !runtime.hasPlayableMode) return;
    const chosenDifficulty =
      (runtime.resolveMode(overrideDifficulty ?? difficulty) as DifficultyLevel | null) || null;
    if (!chosenDifficulty) return;
    busyRef.current = true;

    try {
      const targetCount = countOpt
        ? countOpt.resolve(overrideCount ?? roundCount)
        : overrideCount ?? roundCount;
      const targetDurationSec = durationOpt
        ? durationOpt.resolve(selectedDurationSec)
        : selectedDurationSec;
      const preparedQuestions = buildFlagQuestions(targetCount, chosenDifficulty);

      preloadFlagBatch(preparedQuestions.map((q) => q.code));

      const initialScores: Record<string, number> = {};
      players.forEach((p) => {
        initialScores[p.uid] = 0;
      });

      autoRevealedRef.current = 0;
      sound.swoosh();

      await updateGameState({
        phase: 'question',
        difficulty: chosenDifficulty,
        questionDurationSec: targetDurationSec,
        mainQuestionCount: preparedQuestions.length,
        roundEndIndex: preparedQuestions.length,
        currentIndex: 0,
        questions: preparedQuestions,
        questionStartedAt: Date.now(),
        answers: {},
        lastRoundGains: {},
        scores: initialScores,
        tiedPlayerIds: [],
        briefingPassed: true,
        configSnapshot: buildGameSnapshot('flag-quiz', chosenDifficulty),
      });
    } finally {
      busyRef.current = false;
    }
  }

  async function handleSelectOption(optionIndex: number) {
    if (
      state.phase !== 'question' ||
      !canIAnswer ||
      myAnswer?.optionIndex === optionIndex
    ) {
      return;
    }
    sound.select();
    const payload: PlayerFlagAnswer = {
      optionIndex,
      answeredAt: Date.now(),
    };
    await patchGameState(`answers.${uid}`, payload);
  }

  async function handleReveal(force = false) {
    const latest = stateRef.current;
    const latestQuestion = latest.questions?.[latest.currentIndex];
    if (!isHost || !latestQuestion || latest.phase !== 'question' || busyRef.current) return;

    const currentEligible = eligiblePlayersRef.current;
    const everyoneAnswered =
      currentEligible.length > 0 &&
      currentEligible.every((p) => latest.answers?.[p.uid] !== undefined);
    if (!force && !everyoneAnswered) return;

    busyRef.current = true;
    autoRevealedRef.current = latest.questionStartedAt;

    try {
      const updatedScores = { ...latest.scores };
      const gains: Record<string, RoundGain> = {};
      const eligibleIds = new Set(eligiblePlayersRef.current.map((p) => p.uid));

      Object.entries(latest.answers || {}).forEach(([playerUid, ans]) => {
        if (!eligibleIds.has(playerUid) || !ans) return;
        if (ans.optionIndex === latestQuestion.correctIndex) {
          const answeredAt =
            ans.answeredAt ?? ans.submittedAt ?? latest.questionStartedAt;
          const speedBonus = computeSpeedBonus(
            latest.questionStartedAt,
            answeredAt,
            questionDuration,
            speedBonusMax
          );
          const total = baseCorrectPoints + speedBonus;
          updatedScores[playerUid] = (updatedScores[playerUid] || 0) + total;
          gains[playerUid] = {
            base: baseCorrectPoints,
            speedBonus,
            total,
          };
        }
      });

      await updateGameState({
        ...latest,
        phase: 'reveal',
        revealStartedAt: Date.now(),
        scores: updatedScores,
        lastRoundGains: gains,
      });
    } catch {
      busyRef.current = false;
      autoRevealedRef.current = 0;
    }
  }

  async function handleNext() {
    const latest = stateRef.current;
    if (!isHost || latest.phase !== 'reveal' || busyRef.current) return;
    busyRef.current = true;

    try {
      const nextIndex = latest.currentIndex + 1;
      const activePlayers = playersRef.current;
      const inTieBreaker = (latest.tiedPlayerIds?.length || 0) > 0;
      const activeEligible = inTieBreaker
        ? activePlayers.filter((p) => latest.tiedPlayerIds.includes(p.uid))
        : activePlayers;

      if (nextIndex >= latest.roundEndIndex || (inTieBreaker && activeEligible.length <= 1)) {
        const maxScore =
          activeEligible.length > 0
            ? Math.max(...activeEligible.map((p) => latest.scores?.[p.uid] || 0))
            : 0;
        const leaders = activeEligible.filter(
          (p) => (latest.scores?.[p.uid] || 0) === maxScore
        );

        if (leaders.length > 1 && maxScore > 0) {
          const usedCodes = latest.questions.map((q) => q.code);
          const lastCorrectIdx = latest.questions[latest.questions.length - 1]?.correctIndex;
          // Uzatma bayraklarında heyecanı artırmak için kullanılmamış zor/benzer bayrak seç
          const tieDifficulty: DifficultyLevel =
            latest.difficulty === 'easy' ? 'medium' : 'hard';
          const bonusQuestions = buildFlagQuestions(1, tieDifficulty, usedCodes, lastCorrectIdx);

          if (bonusQuestions.length > 0) {
            preloadFlag(bonusQuestions[0].code);
            sound.tieBreaker();
            const updatedQuestions = [...latest.questions, bonusQuestions[0]];
            autoRevealedRef.current = 0;

            await updateGameState({
              ...latest,
              phase: 'question',
              questions: updatedQuestions,
              currentIndex: nextIndex,
              roundEndIndex: nextIndex + 1,
              tiedPlayerIds: leaders.map((l) => l.uid),
              questionStartedAt: Date.now(),
              answers: {},
              lastRoundGains: {},
            });
            return;
          }
        }

        await updateGameState({
          ...latest,
          phase: 'finished',
        });
        return;
      }

      const promotedIds = promoteWaitingSpectators
        ? await promoteWaitingSpectators()
        : [];
      const nextScores = { ...latest.scores };
      promotedIds.forEach((pid) => {
        if (nextScores[pid] === undefined) nextScores[pid] = 0;
      });

      autoRevealedRef.current = 0;
      await updateGameState({
        ...latest,
        phase: 'question',
        currentIndex: nextIndex,
        questionStartedAt: Date.now(),
        answers: {},
        lastRoundGains: {},
        scores: nextScores,
      });
    } finally {
      busyRef.current = false;
    }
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
        <AnimatedScoreBadge score={state.scores?.[uid] || 0} accent="teal" />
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
    const countEditable = isHost && (countOpt?.allowHostOverride ?? true);
    const durationEditable = isHost && (durationOpt?.allowHostOverride ?? true);
    const availableCounts = countOpt?.options ?? [...ROUND_COUNT_OPTIONS];
    const availableDurations = durationOpt?.options ?? [15, 20, 30];

    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center gap-2">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-400">
              Dünya Bayrakları Yarışı
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
              🏁 Bayrak Bilmece
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!isHost && (
              <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-800 dark:text-sky-300 border border-sky-400/35">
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

        {!runtime.hasPlayableMode && (
          <ModeMaintenanceBanner message={runtime.maintenanceBannerMessage} />
        )}

        <p className="text-zinc-700 dark:text-zinc-300 text-sm font-medium leading-relaxed">
          <b>{FLAG_POOL.length}</b> ülkeden oluşan doğrulamalı bayrak havuzunda en hızlı sen bil! Her doğru cevap <b>+{baseCorrectPoints} puan</b>
          {speedBonusMax > 0 ? `, hızlı yakalamak ise +1 ile +${speedBonusMax} arası hız bonusu kazandırır.` : '.'}
        </p>

        {/* ZORLUK MODLARI (ALT MOD YÖNETİMİ) */}
        <SetupModeSelector
          modes={runtime.visibleModes}
          selectedModeId={resolvedDiffMode}
          isHost={isHost}
          accent="sky"
          label="Zorluk Modu"
          columns={3}
          onSelect={(id) => {
            sound.select();
            void patchGameState('difficulty', id);
          }}
        />
        {resolvedDiffMode && (
          <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 px-1 -mt-3">
            {DIFFICULTY_FLAG_HINTS[difficulty]}
          </p>
        )}

        {/* BAYRAK SAYISI & SÜRE */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Bayrak Sayısı
              </label>
              {!(countOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
            </div>
            <div className="flex flex-wrap gap-2">
              {availableCounts.map((count) => {
                const isSelected = roundCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    disabled={!countEditable}
                    onClick={() => {
                      if (!countEditable) return;
                      sound.select();
                      void patchGameState('mainQuestionCount', count);
                    }}
                    className={`flex-1 min-w-[82px] py-3 px-3 rounded-2xl border font-extrabold text-sm transition ${
                      countEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      isSelected
                        ? 'bg-sky-500 border-sky-600 dark:border-sky-400 text-zinc-950 shadow-[0_3px_0_#0369a1]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    🏁 {count}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                ⏱️ Bayrak Süresi
              </label>
              {!(durationOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
            </div>
            <div className="flex flex-wrap gap-2">
              {availableDurations.map((sec) => {
                const isSelected = selectedDurationSec === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    disabled={!durationEditable}
                    onClick={() => {
                      if (!durationEditable) return;
                      sound.select();
                      void patchGameState('questionDurationSec', sec);
                    }}
                    className={`flex-1 min-w-[74px] py-3 px-3 rounded-2xl border font-extrabold text-sm transition ${
                      durationEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      isSelected
                        ? 'bg-sky-500 border-sky-600 dark:border-sky-400 text-zinc-950 shadow-[0_3px_0_#0369a1]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    {sec} sn
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {isHost ? (
          <button
            type="button"
            disabled={!runtime.hasPlayableMode}
            onClick={() => void handleStartGame()}
            className="w-full py-3.5 rounded-full bg-sky-500 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-zinc-950 shadow-[0_4px_0_#0369a1] bento-press transition cursor-pointer"
          >
            Bayrakları Aç ve Başla →
          </button>
        ) : (
          <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-400/35 text-center text-xs sm:text-sm font-bold text-sky-900 dark:text-sky-200 animate-pulse">
            👀 Oda kurucusu ayarları seçiyor — birazdan başlıyor...
          </div>
        )}
      </div>
    );
  }

  // --- 2. AKTİF TUR & CEVAP GÖSTERİMİ (QUESTION / REVEAL) ---
  if ((state.phase === 'question' || state.phase === 'reveal') && currentQuestion) {
    const progressPct = (timeLeft / Math.max(1, questionDuration)) * 100;
    const isReveal = state.phase === 'reveal';
    const myGain = state.lastRoundGains?.[uid];
    const currentCodeKey = currentQuestion.code.toLowerCase();
    const nextQuestionCode = state.questions?.[state.currentIndex + 1]?.code;
    const afterNextQuestionCode = state.questions?.[state.currentIndex + 2]?.code;

    return (
      <div key={state.currentIndex} className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        {isTieBreaker && (
          <div className="p-3.5 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 text-sm font-bold flex items-center justify-between gap-2 animate-pop-in">
            <span>🔥 UZATMA BAYRAĞI! Zirvedeki eşitlik bu bayrakta bozuluyor.</span>
            {!canIAnswer && (
              <span className="shrink-0 text-xs bg-white/80 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 px-2.5 py-0.5 rounded-full">
                İzleyici
              </span>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex flex-wrap justify-between items-center gap-2 text-sm">
            <div className="flex items-center gap-1.5">
              <span className="px-3 py-1 rounded-full bg-sky-100 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 font-bold text-xs">
                🏁 Bayrak {state.currentIndex + 1} / {state.roundEndIndex}
              </span>
              <span
                className={`px-2.5 py-1 rounded-full border font-bold text-[11px] ${activeDifficultyMeta.badgeClass}`}
              >
                {activeDifficultyMeta.icon} {activeDifficultyMeta.label}
              </span>
            </div>

            {!isReveal && (
              <span
                className={`font-mono font-extrabold text-xs px-3 py-1 rounded-full ${
                  timeLeft <= 5
                    ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40 animate-pulse'
                    : 'bg-zinc-100 dark:bg-[#27272a] text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700'
                }`}
              >
                ⏱ {timeLeft}s
              </span>
            )}
          </div>

          {!isReveal && (
            <div className="w-full h-2.5 bg-zinc-200 dark:bg-[#27272a] rounded-full overflow-hidden p-0.5">
              <div
                className={`h-full rounded-full transition-all duration-200 ease-linear ${
                  timeLeft <= 5
                    ? 'bg-rose-500'
                    : 'bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-400'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>

        {/* BAYRAK KARTI */}
        <div className="p-5 sm:p-6 rounded-3xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/70 space-y-3 text-center">
          <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Bu bayrak hangi ülkeye ait?
          </div>
          <FlagImage
            code={currentQuestion.code}
            preloadedStatus={preloadedFlags[currentCodeKey]}
            onReady={() => {
              if (nextQuestionCode) preloadFlag(nextQuestionCode);
              if (afterNextQuestionCode) preloadFlag(afterNextQuestionCode);
            }}
          />
          {!isReveal && myAnswer !== undefined && canIAnswer && (
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1 rounded-full bg-sky-500/15 text-sky-800 dark:text-sky-200 border border-sky-400/40 animate-pop-in">
              ✓ Seçimin alındı — cevap açılana kadar değiştirebilirsin
            </div>
          )}
        </div>

        {/* 4 ŞIK */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {currentQuestion.options.map((opt, idx) => {
            const isMyPick = myAnswer?.optionIndex === idx;
            let cardStyle =
              'bg-white dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700/80 hover:border-sky-500 dark:hover:border-sky-400 text-zinc-900 dark:text-zinc-100 shadow-[0_4px_0_#d4d4d8] dark:shadow-[0_4px_0_#18181b]';
            let badgeStyle =
              'bg-sky-100 dark:bg-zinc-900 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-zinc-700';

            if (!isReveal && isMyPick) {
              cardStyle =
                'bg-sky-100 dark:bg-sky-500/25 border-sky-600 dark:border-sky-400 text-sky-950 dark:text-white ring-2 ring-sky-500/30 shadow-[0_4px_0_#0369a1]';
              badgeStyle = 'bg-sky-600 dark:bg-sky-500 text-white border-sky-600';
            } else if (isReveal) {
              if (idx === currentQuestion.correctIndex) {
                cardStyle =
                  'bg-emerald-100 dark:bg-emerald-500/25 border-emerald-600 dark:border-emerald-400 text-emerald-950 dark:text-emerald-100 ring-2 ring-emerald-500/30 shadow-[0_4px_0_#065f46] animate-correct-ring';
                badgeStyle =
                  'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-zinc-950 border-emerald-600';
              } else if (isMyPick) {
                cardStyle =
                  'bg-rose-100 dark:bg-rose-500/25 border-rose-600 dark:border-rose-400 text-rose-950 dark:text-rose-100 shadow-[0_4px_0_#881337] animate-shake';
                badgeStyle = 'bg-rose-600 dark:bg-rose-500 text-white border-rose-600';
              } else {
                cardStyle =
                  'bg-zinc-100/70 dark:bg-[#27272a]/40 border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 shadow-none';
                badgeStyle =
                  'bg-zinc-200 dark:bg-zinc-900/60 text-zinc-600 dark:text-zinc-500 border-zinc-300 dark:border-zinc-800';
              }
            }

            return (
              <button
                key={idx}
                type="button"
                style={!isReveal ? { animationDelay: `${idx * 40}ms` } : undefined}
                onClick={() => void handleSelectOption(idx)}
                disabled={isReveal || !canIAnswer}
                className={`p-4 rounded-2xl border text-left font-bold flex items-center gap-3 bento-press transition cursor-pointer disabled:cursor-default ${
                  !isReveal ? 'animate-fade-in-up' : ''
                } ${cardStyle}`}
              >
                <span
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center text-xs font-black shrink-0 ${badgeStyle}`}
                >
                  {OPTION_LETTERS[idx] || idx + 1}
                </span>
                <span className="leading-snug">{opt}</span>
              </button>
            );
          })}
        </div>

        {/* REVEAL AÇIKLAMA & PUAN ÖZETİ */}
        {isReveal && (
          <div className="space-y-3 animate-fade-in-up">
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/12 border border-emerald-300/80 dark:border-emerald-500/35 flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="font-bold text-emerald-950 dark:text-emerald-100">
                ✅ Doğru cevap: <span className="font-black">{currentQuestion.countryName}</span>
                <span className="ml-2 text-xs font-semibold text-emerald-800/90 dark:text-emerald-300/90">
                  ({currentQuestion.region})
                </span>
              </div>
              {myGain ? (
                <span className="text-xs font-mono font-black px-2.5 py-1 rounded-full bg-emerald-500 text-zinc-950">
                  +{myGain.base} +{myGain.speedBonus}⚡ = +{myGain.total} puan
                </span>
              ) : currentQuestion.hasSimilarDistractors && difficulty === 'hard' ? (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-900 dark:text-amber-200 border border-amber-400/40">
                  Benzer bayrak tuzağı!
                </span>
              ) : null}
            </div>

            <div className="p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#09090b]/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Güncel Sıralama
              </div>
              <div className="flex flex-wrap gap-2">
                {sortedPlayers.map((p, i) => (
                  <div
                    key={p.uid}
                    className="px-3 py-1.5 rounded-full bg-white dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700 text-xs flex items-center gap-1.5"
                  >
                    <span className="text-zinc-500 dark:text-zinc-400 font-bold">#{i + 1}</span>
                    <span className="font-bold text-zinc-900 dark:text-white">
                      {p.avatar ? `${p.avatar} ` : ''}
                      {p.name}
                    </span>
                    <span className="font-mono font-extrabold text-teal-700 dark:text-teal-300">
                      {state.scores?.[p.uid] || 0}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* OYUNCU DURUM ROZETLERİ VE HOST KONTROLLERİ */}
        <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800/90 space-y-3">
          <div className="flex flex-wrap gap-2">
            {eligiblePlayers.map((p) => {
              const ans = state.answers?.[p.uid];
              const hasAnswered = ans !== undefined;

              if (isReveal) {
                const isCorrect = hasAnswered && ans.optionIndex === currentQuestion.correctIndex;
                const letter = hasAnswered
                  ? OPTION_LETTERS[ans.optionIndex] || String(ans.optionIndex + 1)
                  : null;
                const gain = state.lastRoundGains?.[p.uid];

                const badgeStyle = !hasAnswered
                  ? 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400'
                  : isCorrect
                  ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-400 dark:border-emerald-400/40 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-100 dark:bg-rose-500/15 border-rose-400 dark:border-rose-400/40 text-rose-800 dark:text-rose-300';

                return (
                  <span
                    key={p.uid}
                    className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border transition ${badgeStyle}`}
                  >
                    <span>
                      {p.avatar ? `${p.avatar} ` : ''}
                      {p.name}
                    </span>
                    {hasAnswered ? (
                      <span className="font-mono font-black">
                        {letter} {isCorrect ? `✓ +${gain?.total || baseCorrectPoints}` : '✕'}
                      </span>
                    ) : (
                      <span className="font-normal opacity-80">• Boş</span>
                    )}
                  </span>
                );
              }

              return (
                <span
                  key={p.uid}
                  className={`text-xs font-bold px-3 py-1 rounded-full border transition ${
                    hasAnswered
                      ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-400 dark:border-emerald-400/40 text-emerald-800 dark:text-emerald-300'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-400'
                  }`}
                >
                  {hasAnswered ? '✓' : '⏳'} {p.name}
                </span>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {!isReveal && (
              <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                {allAnswered
                  ? isHost
                    ? 'Herkes seçimini yaptı — cevabı açıklayabilirsin!'
                    : '✨ Herkes hazır, oda kurucusunun cevabı açıklaması bekleniyor...'
                  : `${answeredCount} / ${eligiblePlayers.length} oyuncu seçim yaptı`}
              </p>
            )}

            {isReveal && !isHost && (
              <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                Oda kurucusunun sonraki bayrağa geçmesi bekleniyor...
              </p>
            )}

            <div className="flex justify-end ml-auto">
              {isHost && !isReveal && (
                <button
                  type="button"
                  onClick={() => void handleReveal()}
                  disabled={!allAnswered}
                  className={`px-6 py-2.5 rounded-full font-display font-extrabold text-sm bento-press transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    allAnswered
                      ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-[0_4px_0_#9a3412] ring-2 ring-amber-400/50 animate-pop-in'
                      : 'bg-amber-500 text-zinc-950 shadow-[0_4px_0_#9a3412]'
                  }`}
                >
                  {allAnswered
                    ? '✨ Cevabı Açıkla'
                    : `Tüm oyuncuların cevap vermesi bekleniyor (${answeredCount}/${eligiblePlayers.length})...`}
                </button>
              )}

              {isHost && isReveal && (
                <button
                  type="button"
                  onClick={() => void handleNext()}
                  className="px-6 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#0369a1] bento-press transition cursor-pointer"
                >
                  {state.currentIndex + 1 >= state.roundEndIndex
                    ? 'Sonuçları Kontrol Et →'
                    : 'Sonraki Bayrak →'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- 3. FİNAL PODYUMU (FINISHED) ---
  if (state.phase !== 'finished') {
    return null;
  }

  return (
    <div className="space-y-6">
      <GamePodium
        subtitle={`🏁 ${state.questions.length} Bayrak • ${activeDifficultyMeta.label} Seviye`}
        players={players}
        scores={state.scores || {}}
        accent="teal"
      />

      {isMarathonActive ? (
        <p className="text-center text-xs font-bold text-amber-700 dark:text-amber-300 animate-pulse">
          🏆 Maraton puanları kaydediliyor...
        </p>
      ) : isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            type="button"
            onClick={() => void handleStartGame(roundCount, difficulty)}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
          >
            Yeni Bayraklarla Tekrar
          </button>
          <button
            type="button"
            onClick={() =>
              void updateGameState({
                ...DEFAULT_STATE,
                difficulty,
                mainQuestionCount: roundCount,
                briefingPassed: true,
              } as unknown as Record<string, unknown>)
            }
            className="py-3 px-4 rounded-full bg-sky-500 hover:bg-sky-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#0369a1] bento-press transition cursor-pointer"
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
