import { useEffect, useRef, useState } from 'react';
import { AnimatedScoreBadge, GamePodium, SmartAILoading } from '../../core/components/GameUI';
import { generateGameContent } from '../../core/ai';
import {
  DIFFICULTY_OPTIONS,
  getDifficultyMeta,
  getDifficultyPrompt,
  type DifficultyLevel,
} from '../../core/difficulty';
import { buildDiversityPrompt, saveAskedQuestions } from '../../core/questionHistory';
import {
  buildMixedTopicInstruction,
  isMixedTopic,
  MIXED_TOPIC_LABEL,
  stripCategoryPrefix,
} from '../../core/randomTopics';
import { getMuted, setMuted, sound } from '../../core/sound';
import { getNumParam } from '../../core/configSchema';
import { useAppConfig, useGameRuntimeConfig } from '../../core/useAppConfig';
import {
  LockedOptionBadge,
  ModeMaintenanceBanner,
  SetupModeSelector,
} from '../../core/components/GameSetupHelpers';
import type { GameComponentProps } from '../../core/types';

interface RawQuizQuestion {
  question: string;
  correctAnswer: string;
  wrongAnswers: string[];
  explanation: string;
}

interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface QuizState {
  phase: 'setup' | 'loading' | 'question' | 'reveal' | 'finished';
  modeId?: string;
  setupTopicMode?: 'custom' | 'mixed';
  setupTopic?: string;
  setupCustomCount?: string;
  questionDurationSec?: number;
  topic: string;
  difficulty: DifficultyLevel;
  questions: QuizQuestion[];
  mainQuestionCount: number;
  roundEndIndex: number;
  currentIndex: number;
  questionStartedAt: number;
  revealStartedAt?: number;
  answers: Record<string, number>;
  answerTimes?: Record<string, number>;
  scores: Record<string, number>;
  tiedPlayerIds: string[];
  error?: string;
}

const QUESTION_DURATION = 20;
const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

const LOADING_TIPS = [
  'Konuya göre en iyi sorular masaya diziliyor...',
  'Kafa karıştırıcı şıklar hazırlanıyor...',
  'Aynı şık üst üste gelmesin diye karıştırılıyor...',
  'İş uzatmaya kalırsa diye yedek sorular kenara alınıyor...',
];

const FACTUAL_QUIZ_RULES = `KESİN DOĞRULUK VE TEMİZ SORU KURALLARI:
1. SADECE %100 kesin, ansiklopedik ve tartışmasız olarak doğru olan gerçek bilgilerle soru üret. Asla uydurma, tahmini veya emin olmadığın bilgi yazma.
2. SORU METNİNİN BAŞINA KATEGORİ/KONU ADI YAZMA! Doğrudan soruyu yaz.
3. SORUNUN İÇİNDE DOĞRU CEVABI (veya cevabı açıkça ele veren ifadeyi) ASLA GEÇİRME!
4. "correctAnswer" alanına KESİNLİKLE doğru cevabı yaz.
5. "wrongAnswers" dizisine birbirinden ve doğru cevaptan tamamen farklı, kesinlikle YANLIŞ ama mantıklı 3 çeldirici yaz.
6. "explanation" alanındaki açıklama mutlaka "correctAnswer" değerini doğrulamalı ve onunla birebir tutarlı olmalıdır.
7. Şık indeks numarası (correctIndex) YAZMA; şıkları sistem kendisi karıştıracaktır.`;

const DEFAULT_STATE: QuizState = {
  phase: 'setup',
  setupTopicMode: 'custom',
  setupTopic: '',
  setupCustomCount: '',
  topic: '',
  difficulty: 'medium',
  questions: [],
  mainQuestionCount: 10,
  roundEndIndex: 10,
  currentIndex: 0,
  questionStartedAt: 0,
  answers: {},
  scores: {},
  tiedPlayerIds: [],
};

function normalizeOption(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
}

function containsCorrectAnswerInQuestion(question: string, correctText: string): boolean {
  const normQ = normalizeOption(question);
  const normA = normalizeOption(correctText);
  if (normA.length < 4) return false;
  const escaped = normA.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(^|[^a-zçğıöşü0-9])${escaped}($|[^a-zçğıöşü0-9])`, 'i');
  return regex.test(normQ);
}

function buildShuffledQuizQuestions(
  rawQuestions: RawQuizQuestion[],
  initialPrevCorrectIndex?: number
): QuizQuestion[] {
  let prevCorrectIndex = initialPrevCorrectIndex;
  const result: QuizQuestion[] = [];

  for (const raw of rawQuestions) {
    if (
      !raw ||
      typeof raw.question !== 'string' ||
      typeof raw.correctAnswer !== 'string' ||
      !Array.isArray(raw.wrongAnswers)
    ) {
      continue;
    }

    const question = stripCategoryPrefix(raw.question);
    const correctText = raw.correctAnswer.trim();
    if (!question || !correctText) continue;
    if (containsCorrectAnswerInQuestion(question, correctText)) continue;

    const seen = new Set<string>([normalizeOption(correctText)]);
    const uniqueWrongs: string[] = [];

    for (const w of raw.wrongAnswers) {
      if (typeof w !== 'string') continue;
      const trimmed = w.trim();
      const norm = normalizeOption(trimmed);
      if (trimmed && !seen.has(norm)) {
        seen.add(norm);
        uniqueWrongs.push(trimmed);
      }
      if (uniqueWrongs.length === 3) break;
    }

    if (uniqueWrongs.length < 3) continue;

    const tagged = [
      { text: correctText, isCorrect: true },
      ...uniqueWrongs.map((text) => ({ text, isCorrect: false })),
    ];

    for (let i = tagged.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
    }

    let correctIndex = tagged.findIndex((item) => item.isCorrect);

    if (prevCorrectIndex !== undefined && correctIndex === prevCorrectIndex) {
      const otherIndices = [0, 1, 2, 3].filter((idx) => idx !== correctIndex);
      const swapWith = otherIndices[Math.floor(Math.random() * otherIndices.length)];
      [tagged[correctIndex], tagged[swapWith]] = [tagged[swapWith], tagged[correctIndex]];
      correctIndex = swapWith;
    }

    prevCorrectIndex = correctIndex;

    result.push({
      question,
      options: tagged.map((item) => item.text),
      correctIndex,
      explanation:
        typeof raw.explanation === 'string' && raw.explanation.trim()
          ? raw.explanation.trim()
          : `Doğru cevap: ${correctText}.`,
    });
  }

  return result;
}

export function EverythingQuiz({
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
  const runtime = useGameRuntimeConfig('everything-quiz', room.gameState, { showDraftModes });
  const gameParams = runtime.params;
  const topicModeOpt = runtime.getOption<'custom' | 'mixed'>('topicMode');
  const difficultyOpt = runtime.getOption<DifficultyLevel>('difficulty');
  const countOpt = runtime.getOption<number>('questionCount');
  const durationOpt = runtime.getOption<number>('questionDurationSec');

  const defaultQuestionDuration =
    durationOpt?.defaultValue ?? getNumParam(gameParams, 'questionDurationSec', QUESTION_DURATION);
  const defaultQuestionCount = countOpt?.defaultValue ?? 10;
  const baseCorrectPoints = getNumParam(gameParams, 'baseCorrectPoints', 100);
  const speedBonusMax = getNumParam(gameParams, 'speedBonusMax', 0);
  const revealDurationSec = getNumParam(gameParams, 'revealDurationSec', 0);

  const [localTopicInput, setLocalTopicInput] = useState('');
  const [muted, setMutedState] = useState<boolean>(getMuted());

  const rawState = room.gameState as Partial<QuizState> | undefined;
  const state: QuizState = rawState?.phase
    ? { ...DEFAULT_STATE, ...(rawState as QuizState) }
    : {
        ...DEFAULT_STATE,
        mainQuestionCount: defaultQuestionCount,
        roundEndIndex: defaultQuestionCount,
        questionDurationSec: defaultQuestionDuration,
        ...(rawState || {}),
      };

  const activeModeId = runtime.resolveMode(state.modeId);
  const topicMode: 'custom' | 'mixed' = topicModeOpt
    ? topicModeOpt.resolve(state.setupTopicMode)
    : state.setupTopicMode || 'custom';
  const difficulty: DifficultyLevel = difficultyOpt
    ? difficultyOpt.resolve(state.difficulty)
    : state.difficulty || 'medium';
  const questionCount: number = countOpt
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
  const displayTopicInput = isHost ? localTopicInput : state.setupTopic || '';

  const players = Object.values(room.players || {});
  const currentQuestion = state.questions?.[state.currentIndex];
  const myAnswer = state.answers?.[uid];
  const isTieBreaker = (state.tiedPlayerIds?.length || 0) > 0;
  const activeDifficultyMeta = getDifficultyMeta(state.difficulty);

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
  const aiAbortRef = useRef<AbortController | null>(null);
  const stateRef = useRef<QuizState>(state);
  const eligiblePlayersRef = useRef(eligiblePlayers);
  stateRef.current = state;
  eligiblePlayersRef.current = eligiblePlayers;
  const isMarathonActive = room.marathon?.status === 'ACTIVE';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      aiAbortRef.current?.abort();
    };
  }, []);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  useEffect(() => {
    if (state.phase === 'setup') {
      setLocalTopicInput(state.setupTopic || '');
    }
    if (state.phase === 'setup' || state.phase === 'loading') {
      streakRef.current = 0;
    }
    busyRef.current = false;
  }, [state.phase, state.currentIndex, isHost]);

  useEffect(() => {
    if (!isHost || state.phase !== 'setup') return;
    if (localTopicInput === (state.setupTopic || '')) return;
    const timer = setTimeout(() => {
      void patchGameState('setupTopic', localTopicInput);
    }, 250);
    return () => clearTimeout(timer);
  }, [isHost, state.phase, localTopicInput, state.setupTopic]);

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

      if (remaining === 0 && isHost && autoRevealedRef.current !== state.questionStartedAt) {
        autoRevealedRef.current = state.questionStartedAt;
        void handleReveal(true);
      }
    };

    tick();
    const interval = setInterval(tick, 250);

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
    const elapsedMs = Date.now() - startedAt;
    const waitMs = Math.max(0, revealDurationSec * 1000 - elapsedMs);
    const timer = setTimeout(() => {
      if (autoAdvancedRef.current === startedAt) return;
      autoAdvancedRef.current = startedAt;
      void handleNext();
    }, waitMs);
    return () => clearTimeout(timer);
  }, [isHost, revealDurationSec, state.phase, state.revealStartedAt, state.currentIndex]);

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'reveal' && state.phase === 'reveal' && currentQuestion && canIAnswer) {
      if (myAnswer === currentQuestion.correctIndex) {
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

  async function handleStartQuiz(
    overrideTopic?: string,
    overrideDifficulty?: DifficultyLevel
  ) {
    if (!runtime.hasPlayableMode || !activeModeId) return;
    const resolvedTopicMode = topicModeOpt ? topicModeOpt.resolve(topicMode) : topicMode;
    const cleanTopic =
      overrideTopic ?? (resolvedTopicMode === 'mixed' ? MIXED_TOPIC_LABEL : localTopicInput.trim());
    const chosenDifficulty = difficultyOpt
      ? difficultyOpt.resolve(overrideDifficulty ?? difficulty)
      : overrideDifficulty ?? difficulty;
    const targetCount = countOpt ? countOpt.resolve(questionCount) : questionCount;
    const targetDurationSec = durationOpt
      ? durationOpt.resolve(selectedDurationSec)
      : selectedDurationSec;
    if (!cleanTopic || !isHost || busyRef.current) return;
    busyRef.current = true;

    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;

    const mixed = isMixedTopic(cleanTopic);
    const totalToFetch = targetCount + 6;
    const matchSnapshot = buildGameSnapshot('everything-quiz', activeModeId);

    await updateGameState({
      ...DEFAULT_STATE,
      phase: 'loading',
      modeId: activeModeId,
      topic: cleanTopic,
      difficulty: chosenDifficulty,
      questionDurationSec: targetDurationSec,
      mainQuestionCount: targetCount,
      roundEndIndex: targetCount,
      configSnapshot: matchSnapshot,
    });

    try {
      const difficultyRules = getDifficultyPrompt('everything-quiz', chosenDifficulty);
      const systemPrompt = `Sen son derece titiz ve bilgi doğruluğuna önem veren bir Türkçe bilgi yarışması editörüsün.
Tam ${totalToFetch} adet, birbirinden farklı ve ilginç soru üret.
${difficultyRules}
${FACTUAL_QUIZ_RULES}
Sadece şu JSON formatında yanıt ver:
{
  "questions": [
    {
      "question": "Soru metni",
      "correctAnswer": "Kesin doğru cevap",
      "wrongAnswers": ["Yanlış şık 1", "Yanlış şık 2", "Yanlış şık 3"],
      "explanation": "Doğru cevabı teyit eden 1 cümlelik kısa açıklama"
    }
  ]
}`;

      const diversityHint = buildDiversityPrompt('everything-quiz', cleanTopic);
      const userPrompt = mixed
        ? `${buildMixedTopicInstruction(totalToFetch, 'soru')}\n${diversityHint}`
        : `Konu: ${cleanTopic}\n${diversityHint}`;

      const result = await generateGameContent<{ questions: RawQuizQuestion[] }>(
        systemPrompt,
        userPrompt,
        { temperature: 0.25, reasoningEffort: 'medium', signal: controller.signal }
      );

      if (!mountedRef.current || controller.signal.aborted) return;

      const preparedQuestions = buildShuffledQuizQuestions(result.questions || []);

      if (preparedQuestions.length === 0) {
        throw new Error('Sorular üretilemedi.');
      }

      saveAskedQuestions(
        'everything-quiz',
        cleanTopic,
        preparedQuestions.map((q) => q.question)
      );

      const actualMainCount = Math.min(targetCount, preparedQuestions.length);
      const initialScores: Record<string, number> = {};
      players.forEach((p) => {
        initialScores[p.uid] = 0;
      });

      autoRevealedRef.current = 0;

      await updateGameState({
        phase: 'question',
        modeId: activeModeId,
        topic: cleanTopic,
        difficulty: chosenDifficulty,
        questionDurationSec: targetDurationSec,
        questions: preparedQuestions,
        mainQuestionCount: actualMainCount,
        roundEndIndex: actualMainCount,
        currentIndex: 0,
        questionStartedAt: Date.now(),
        answers: {},
        answerTimes: {},
        scores: initialScores,
        tiedPlayerIds: [],
        error: '',
        configSnapshot: matchSnapshot,
      });
    } catch (err) {
      if (!mountedRef.current || controller.signal.aborted) return;
      await updateGameState({
        ...DEFAULT_STATE,
        phase: 'setup',
        modeId: activeModeId,
        setupTopicMode: resolvedTopicMode,
        setupTopic: localTopicInput,
        difficulty: chosenDifficulty,
        questionDurationSec: targetDurationSec,
        mainQuestionCount: targetCount,
        error: (err as Error).message,
      });
    } finally {
      busyRef.current = false;
    }
  }

  async function handleSelectOption(optionIndex: number) {
    if (state.phase !== 'question' || !canIAnswer || myAnswer === optionIndex) return;
    sound.select();
    await patchGameState(`answers.${uid}`, optionIndex);
    if (speedBonusMax > 0) {
      void patchGameState(`answerTimes.${uid}`, Date.now());
    }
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
      const eligibleIds = new Set(eligiblePlayersRef.current.map((p) => p.uid));
      Object.entries(latest.answers || {}).forEach(([playerUid, ansIndex]) => {
        if (eligibleIds.has(playerUid) && ansIndex === latestQuestion.correctIndex) {
          let speedBonus = 0;
          if (speedBonusMax > 0 && latest.questionStartedAt) {
            const ansAt = latest.answerTimes?.[playerUid] ?? Date.now();
            const elapsedSec = Math.max(0, (ansAt - latest.questionStartedAt) / 1000);
            const ratio = Math.max(0, Math.min(1, (questionDuration - elapsedSec) / questionDuration));
            speedBonus = Math.round(ratio * speedBonusMax);
          }
          updatedScores[playerUid] =
            (updatedScores[playerUid] || 0) + baseCorrectPoints + speedBonus;
        }
      });

      await updateGameState({
        ...latest,
        phase: 'reveal',
        revealStartedAt: Date.now(),
        scores: updatedScores,
        error: '',
      });
    } catch {
      busyRef.current = false;
      autoRevealedRef.current = 0;
    }
  }

  async function handleNext() {
    if (!isHost || state.phase !== 'reveal' || busyRef.current) return;
    busyRef.current = true;

    try {
      const nextIndex = state.currentIndex + 1;

      if (nextIndex >= state.roundEndIndex || (isTieBreaker && eligiblePlayers.length <= 1)) {
        const checkList = isTieBreaker
          ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
          : players;

        const maxScore =
          checkList.length > 0
            ? Math.max(...checkList.map((p) => state.scores?.[p.uid] || 0))
            : 0;
        const leaders = checkList.filter((p) => (state.scores?.[p.uid] || 0) === maxScore);

        if (leaders.length > 1 && maxScore > 0) {
          const leaderIds = leaders.map((l) => l.uid);
          sound.tieBreaker();

          if (nextIndex < state.questions.length) {
            const nextRoundEnd = Math.min(nextIndex + 3, state.questions.length);
            await updateGameState({
              ...state,
              phase: 'question',
              currentIndex: nextIndex,
              roundEndIndex: nextRoundEnd,
              tiedPlayerIds: leaderIds,
              questionStartedAt: Date.now(),
              answers: {},
              error: '',
            });
            return;
          }

          aiAbortRef.current?.abort();
          const controller = new AbortController();
          aiAbortRef.current = controller;

          await updateGameState({
            ...state,
            phase: 'loading',
            tiedPlayerIds: leaderIds,
            error: '',
          });

          try {
            const askedQuestions = state.questions.map((q) => q.question).join(' | ');
            const difficultyRules = getDifficultyPrompt(
              'everything-quiz',
              state.difficulty || 'medium'
            );
            const systemPrompt = `Sen son derece titiz ve bilgi doğruluğuna önem veren bir Türkçe bilgi yarışması editörüsün.
Oyunda eşitlik bozulmadı! Tam 3 adet, öncekilerden tamamen farklı, biraz daha zorlayıcı ama kesin olarak doğrulanabilir uzatma sorusu üret.
${difficultyRules}
${FACTUAL_QUIZ_RULES}
Sadece şu JSON formatında yanıt ver:
{
  "questions": [
    {
      "question": "Soru metni",
      "correctAnswer": "Kesin doğru cevap",
      "wrongAnswers": ["Yanlış şık 1", "Yanlış şık 2", "Yanlış şık 3"],
      "explanation": "Doğru cevabı teyit eden 1 cümlelik kısa açıklama"
    }
  ]
}`;

            const tieUserPrompt = isMixedTopic(state.topic)
              ? `${buildMixedTopicInstruction(3, 'soru')}\nDaha önce sorulanlar (bunları tekrar etme): ${askedQuestions}`
              : `Konu: ${state.topic}\nDaha önce sorulanlar (bunları tekrar etme): ${askedQuestions}`;

            const result = await generateGameContent<{ questions: RawQuizQuestion[] }>(
              systemPrompt,
              tieUserPrompt,
              { temperature: 0.25, reasoningEffort: 'medium', signal: controller.signal }
            );

            if (!mountedRef.current || controller.signal.aborted) return;

            const lastCorrectIdx = state.questions[state.questions.length - 1]?.correctIndex;
            const preparedBonus = buildShuffledQuizQuestions(result.questions || [], lastCorrectIdx);

            if (preparedBonus.length === 0) {
              throw new Error('Uzatma soruları üretilemedi.');
            }

            saveAskedQuestions(
              'everything-quiz',
              state.topic,
              preparedBonus.map((q) => q.question)
            );

            const updatedQuestions = [...state.questions, ...preparedBonus];

            await updateGameState({
              ...state,
              phase: 'question',
              questions: updatedQuestions,
              currentIndex: nextIndex,
              roundEndIndex: nextIndex + preparedBonus.length,
              tiedPlayerIds: leaderIds,
              questionStartedAt: Date.now(),
              answers: {},
              error: '',
            });
            return;
          } catch (err) {
            if (!mountedRef.current || controller.signal.aborted) return;
            await updateGameState({
              ...state,
              phase: 'reveal',
              error: `Uzatma soruları çekilemedi, tekrar dene: ${(err as Error).message}`,
            });
            return;
          }
        }

        await updateGameState({
          ...state,
          phase: 'finished',
        });
        return;
      }

      const promotedIds = promoteWaitingSpectators
        ? await promoteWaitingSpectators()
        : [];
      const nextScores = { ...state.scores };
      promotedIds.forEach((pid) => {
        if (nextScores[pid] === undefined) nextScores[pid] = 0;
      });

      await updateGameState({
        ...state,
        phase: 'question',
        currentIndex: nextIndex,
        questionStartedAt: Date.now(),
        answers: {},
        scores: nextScores,
        error: '',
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
        <AnimatedScoreBadge score={state.scores?.[uid] || 0} accent="indigo" />
      </div>
      <button
        onClick={toggleMute}
        className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200 transition cursor-pointer"
      >
        {muted ? '🔇 Ses Kapalı' : '🔊 Ses Açık'}
      </button>
    </div>
  );

  if (state.phase === 'setup') {
    const canStart =
      runtime.hasPlayableMode && (topicMode === 'mixed' || Boolean(displayTopicInput.trim()));
    const selectedDiffMeta = getDifficultyMeta(difficulty);
    const topicModeEditable = isHost && (topicModeOpt?.allowHostOverride ?? true);
    const diffEditable = isHost && (difficultyOpt?.allowHostOverride ?? true);
    const countEditable = isHost && (countOpt?.allowHostOverride ?? true);
    const durationEditable = isHost && (durationOpt?.allowHostOverride ?? true);
    const availableTopicModes = topicModeOpt?.options ?? ['custom', 'mixed'];
    const availableDiffs = DIFFICULTY_OPTIONS.filter((opt) =>
      (difficultyOpt?.options ?? ['easy', 'medium', 'hard']).includes(opt.id)
    );
    const availableCounts = countOpt?.options ?? [5, 10, 15, 20];
    const availableDurations = durationOpt?.options ?? [15, 20, 30];

    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
              Hızlı Bilgi Yarışması
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">🎯 Konu Sende</h2>
          </div>
          <div className="flex items-center gap-2">
            {!isHost && (
              <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 border border-indigo-400/35">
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

        {!runtime.hasPlayableMode && (
          <ModeMaintenanceBanner message={runtime.maintenanceBannerMessage} />
        )}

        {runtime.visibleModes.length > 0 && (
          <SetupModeSelector
            modes={runtime.visibleModes}
            selectedModeId={activeModeId}
            isHost={isHost}
            accent="indigo"
            onSelect={(id) => {
              sound.select();
              void patchGameState('modeId', id);
            }}
          />
        )}

        {state.error && (
          <div className="p-3.5 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-sm font-medium animate-shake">
            Hata: {state.error}
          </div>
        )}

        <div className="space-y-4">
          <p className="text-zinc-700 dark:text-zinc-300 text-sm font-medium">
            İster kendi konunu yaz, ister <b>Ortaya Karışık</b> seçerek her soruda bambaşka bir alandan sürpriz sorularla yarış!
          </p>

          <div className="space-y-2">
            {!(topicModeOpt?.allowHostOverride ?? true) && (
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                  Konu Modu
                </span>
                <LockedOptionBadge />
              </div>
            )}
            <div className={`grid gap-2.5 ${availableTopicModes.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
              {availableTopicModes.includes('custom') && (
                <button
                  type="button"
                  disabled={!topicModeEditable}
                  onClick={() => {
                    if (!topicModeEditable) return;
                    sound.select();
                    void patchGameState('setupTopicMode', 'custom');
                  }}
                  className={`py-3 px-4 rounded-2xl border font-extrabold text-sm transition ${
                    topicModeEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    topicMode === 'custom'
                      ? 'bg-indigo-600 dark:bg-indigo-500 border-indigo-700 dark:border-indigo-400 text-white shadow-[0_3px_0_#312e81]'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  ✍️ Konu Yaz
                </button>
              )}
              {availableTopicModes.includes('mixed') && (
                <button
                  type="button"
                  disabled={!topicModeEditable}
                  onClick={() => {
                    if (!topicModeEditable) return;
                    sound.select();
                    void patchGameState('setupTopicMode', 'mixed');
                  }}
                  className={`py-3 px-4 rounded-2xl border font-extrabold text-sm transition ${
                    topicModeEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    topicMode === 'mixed'
                      ? 'bg-indigo-600 dark:bg-indigo-500 border-indigo-700 dark:border-indigo-400 text-white shadow-[0_3px_0_#312e81]'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  {MIXED_TOPIC_LABEL}
                </button>
              )}
            </div>
          </div>

          {topicMode === 'custom' ? (
            <input
              type="text"
              readOnly={!isHost}
              value={displayTopicInput}
              onChange={(e) => {
                if (isHost) setLocalTopicInput(e.target.value);
              }}
              placeholder={
                isHost
                  ? "Örn: 90'lar Türkçe Pop, Anime, İstanbul Trafiği..."
                  : 'Host konu yazıyor...'
              }
              className={`w-full p-4 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700/80 text-zinc-900 dark:text-white placeholder-zinc-500 focus:outline-none transition ${
                isHost
                  ? 'focus:border-indigo-600 dark:focus:border-indigo-400'
                  : 'cursor-default'
              }`}
            />
          ) : (
            <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-300/70 dark:border-indigo-400/30 text-xs sm:text-sm font-semibold text-indigo-900 dark:text-indigo-200 animate-fade-in-up">
              🎲 70+ farklı alt alandan her soru için bağımsız konular seçilir; her oyunda bambaşka bir karışım gelir.
            </div>
          )}

          {/* ZORLUK SEVİYESİ SEÇİMİ */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Zorluk Seviyesi
              </label>
              {!(difficultyOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
            </div>
            <div className="flex flex-wrap gap-2">
              {availableDiffs.map((opt) => {
                const isSelected = difficulty === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!diffEditable}
                    onClick={() => {
                      if (!diffEditable) return;
                      sound.select();
                      void patchGameState('difficulty', opt.id);
                    }}
                    className={`flex-1 min-w-[90px] py-2.5 px-3 rounded-full font-extrabold text-xs sm:text-sm border transition flex items-center justify-center gap-1.5 ${
                      diffEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      isSelected
                        ? 'bg-indigo-600 dark:bg-indigo-500 border-indigo-700 dark:border-indigo-400 text-white shadow-[0_3px_0_#312e81]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    <span>{opt.icon}</span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 px-1">
              {selectedDiffMeta.shortDesc}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                  Soru Sayısı
                </label>
                {!(countOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
              </div>
              <div className="flex flex-wrap gap-2">
                {availableCounts.map((count) => (
                  <button
                    key={count}
                    type="button"
                    disabled={!countEditable}
                    onClick={() => {
                      if (!countEditable) return;
                      sound.select();
                      void patchGameState('mainQuestionCount', count);
                    }}
                    className={`flex-1 min-w-[56px] py-2.5 px-3 rounded-full font-extrabold text-sm border transition ${
                      countEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      questionCount === count
                        ? 'bg-indigo-600 dark:bg-indigo-500 border-indigo-700 dark:border-indigo-400 text-white shadow-[0_3px_0_#312e81]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                  ⏱️ Soru Süresi
                </label>
                {!(durationOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
              </div>
              <div className="flex flex-wrap gap-2">
                {availableDurations.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={!durationEditable}
                    onClick={() => {
                      if (!durationEditable) return;
                      sound.select();
                      void patchGameState('questionDurationSec', sec);
                    }}
                    className={`flex-1 min-w-[68px] py-2.5 px-3 rounded-full font-extrabold text-sm border transition ${
                      durationEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      selectedDurationSec === sec
                        ? 'bg-indigo-600 dark:bg-indigo-500 border-indigo-700 dark:border-indigo-400 text-white shadow-[0_3px_0_#312e81]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    {sec} sn
                  </button>
                ))}
              </div>
            </div>
          </div>

          {isHost ? (
            <button
              onClick={() => handleStartQuiz()}
              disabled={!canStart}
              className="w-full py-3.5 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-white shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
            >
              Soruları Üret ve Başla →
            </button>
          ) : (
            <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-400/35 text-center text-xs sm:text-sm font-bold text-indigo-900 dark:text-indigo-200 animate-pulse">
              👀 Host ayarları seçiyor — birazdan başlıyor...
            </div>
          )}
        </div>
      </div>
    );
  }

  if (state.phase === 'loading') {
    return (
      <div className="space-y-4">
        <SmartAILoading
          icon={isTieBreaker ? '🔥' : '🎯'}
          accent="indigo"
          title={
            isTieBreaker
              ? 'Eşitlik bozulmadı! Uzatma soruları geliyor...'
              : isMixedTopic(state.topic)
              ? `Ortaya karışık sorular (${activeDifficultyMeta.label}) masaya geliyor...`
              : `"${state.topic}" (${activeDifficultyMeta.label}) soruları hazırlanıyor...`
          }
          tips={
            isTieBreaker
              ? ['Tek bir şampiyon çıkana kadar devam!', 'Daha sıkı 3 uzatma sorusu seçiliyor...']
              : LOADING_TIPS
          }
        />
        {isHost && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                aiAbortRef.current?.abort();
                busyRef.current = false;
                void updateGameState(
                  isTieBreaker
                    ? { ...state, phase: 'reveal', error: 'Yükleme iptal edildi, tekrar deneyebilirsin.' }
                    : { ...DEFAULT_STATE, phase: 'setup', error: 'Yükleme iptal edildi.' }
                );
              }}
              className="px-4 py-2 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-extrabold transition cursor-pointer"
            >
              ✕ İptal Et / Geri Dön
            </button>
          </div>
        )}
      </div>
    );
  }

  if ((state.phase === 'question' || state.phase === 'reveal') && currentQuestion) {
    const progressPct = (timeLeft / Math.max(1, questionDuration)) * 100;

    return (
      <div key={state.currentIndex} className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        {isTieBreaker && (
          <div className="p-3.5 rounded-2xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 text-sm font-bold flex items-center justify-between animate-pop-in">
            <span>🔥 UZATMA TURU! Sadece eşit puandaki liderler yarışıyor.</span>
            {!canIAnswer && (
              <span className="text-xs bg-white/80 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 px-2.5 py-0.5 rounded-full">
                İzleyici
              </span>
            )}
          </div>
        )}

        {state.error && (
          <div className="p-3.5 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-sm font-medium animate-shake">
            {state.error}
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex flex-wrap justify-between items-center gap-2 text-sm">
            <div className="flex items-center gap-1.5 min-w-0 max-w-full">
              <span className="px-3 py-1 rounded-full bg-indigo-100 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 font-bold text-xs truncate">
                {state.topic}
              </span>
              <span
                className={`shrink-0 px-2.5 py-1 rounded-full border font-bold text-[11px] ${activeDifficultyMeta.badgeClass}`}
              >
                {activeDifficultyMeta.icon} {activeDifficultyMeta.label}
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                Soru {state.currentIndex + 1} / {state.roundEndIndex}
              </span>
              {state.phase === 'question' && (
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
          </div>

          {state.phase === 'question' && (
            <div className="w-full h-2.5 bg-zinc-200 dark:bg-[#27272a] rounded-full overflow-hidden p-0.5">
              <div
                className={`h-full rounded-full transition-all duration-300 ease-linear ${
                  timeLeft <= 5 ? 'bg-rose-500' : 'bg-gradient-to-r from-indigo-600 to-cyan-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>

        <div className="p-5 rounded-3xl bg-zinc-100/90 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/70">
          <h3 className="text-xl font-extrabold text-zinc-900 dark:text-white leading-snug">
            {currentQuestion.question}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {currentQuestion.options.map((opt, idx) => {
            let cardStyle =
              'bg-white dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700/80 hover:border-indigo-600 dark:hover:border-indigo-400 text-zinc-900 dark:text-zinc-100 shadow-[0_4px_0_#d4d4d8] dark:shadow-[0_4px_0_#18181b]';
            let badgeStyle =
              'bg-indigo-100 dark:bg-zinc-900 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-zinc-700';

            if (state.phase === 'question' && myAnswer === idx) {
              cardStyle =
                'bg-indigo-100 dark:bg-indigo-500/25 border-indigo-600 dark:border-indigo-400 text-indigo-950 dark:text-white ring-2 ring-indigo-500/30 shadow-[0_4px_0_#312e81]';
              badgeStyle = 'bg-indigo-600 dark:bg-indigo-500 text-white border-indigo-600';
            } else if (state.phase === 'reveal') {
              if (idx === currentQuestion.correctIndex) {
                cardStyle =
                  'bg-emerald-100 dark:bg-emerald-500/25 border-emerald-600 dark:border-emerald-400 text-emerald-950 dark:text-emerald-100 ring-2 ring-emerald-500/30 shadow-[0_4px_0_#065f46] animate-correct-ring';
                badgeStyle = 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-zinc-950 border-emerald-600';
              } else if (myAnswer === idx) {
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
                style={state.phase === 'question' ? { animationDelay: `${idx * 45}ms` } : undefined}
                onClick={() => handleSelectOption(idx)}
                disabled={state.phase !== 'question' || !canIAnswer}
                className={`p-4 rounded-2xl border text-left font-bold flex items-center gap-3 bento-press transition cursor-pointer disabled:cursor-default ${
                  state.phase === 'question' ? 'animate-fade-in-up' : ''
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

        {state.phase === 'reveal' && (
          <div className="space-y-3 animate-fade-in-up">
            <div className="p-4 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700/80 text-sm font-medium text-zinc-900 dark:text-zinc-200">
              💡 {currentQuestion.explanation}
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
                    <span className="font-bold text-zinc-900 dark:text-white">
                      {p.avatar ? `${p.avatar} ` : ''}
                      {p.name}
                    </span>
                    <span className="font-mono font-extrabold text-indigo-700 dark:text-indigo-300">
                      {state.scores?.[p.uid] || 0}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800/90 space-y-3">
          <div className="flex flex-wrap gap-2">
            {eligiblePlayers.map((p) => {
              const ansIdx = state.answers?.[p.uid];
              const hasAnswered = ansIdx !== undefined;

              if (state.phase === 'reveal') {
                const isCorrect = hasAnswered && ansIdx === currentQuestion.correctIndex;
                const letter = hasAnswered ? OPTION_LETTERS[ansIdx] || String(ansIdx + 1) : null;

                const revealBadgeStyle = !hasAnswered
                  ? 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400'
                  : isCorrect
                  ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-400 dark:border-emerald-400/40 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-100 dark:bg-rose-500/15 border-rose-400 dark:border-rose-400/40 text-rose-800 dark:text-rose-300';

                return (
                  <span
                    key={p.uid}
                    className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border transition ${revealBadgeStyle}`}
                  >
                    <span>
                      {p.avatar ? `${p.avatar} ` : ''}
                      {p.name}
                    </span>
                    {hasAnswered ? (
                      <span className="font-mono font-black">
                        {letter} {isCorrect ? '✓' : '✕'}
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

          <div className="flex justify-end">
            {isHost && state.phase === 'question' && (
              <button
                type="button"
                onClick={() => void handleReveal()}
                disabled={!allAnswered}
                className={`px-6 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#9a3412] bento-press transition cursor-pointer ${
                  allAnswered ? 'ring-2 ring-amber-400/50 animate-pop-in' : ''
                }`}
              >
                {allAnswered
                  ? '✨ Cevabı Açıkla'
                  : `Tüm oyuncuların cevap vermesi bekleniyor (${answeredCount}/${eligiblePlayers.length})...`}
              </button>
            )}

            {isHost && state.phase === 'reveal' && (
              <button
                onClick={handleNext}
                className="px-6 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white font-display font-extrabold text-sm shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
              >
                {state.currentIndex + 1 >= state.roundEndIndex
                  ? 'Sonuçları Kontrol Et →'
                  : 'Sonraki Soru →'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (state.phase !== 'finished') {
    return null;
  }

  return (
    <div className="space-y-6">
      <GamePodium
        subtitle={`Konu: ${state.topic} (${activeDifficultyMeta.label})`}
        players={players}
        scores={state.scores || {}}
        accent="indigo"
      />

      {isMarathonActive ? (
        <p className="text-center text-xs font-bold text-amber-700 dark:text-amber-300 animate-pulse">
          🏆 Maraton puanları kaydediliyor...
        </p>
      ) : isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() => handleStartQuiz(state.topic, state.difficulty)}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
          >
            {isMixedTopic(state.topic) ? 'Yeni Karışık Paket' : 'Aynı Konudan Devam'}
          </button>
          <button
            onClick={() => updateGameState(DEFAULT_STATE as unknown as Record<string, unknown>)}
            className="py-3 px-4 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white font-display font-extrabold text-xs shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
          >
            Yeni Konu Seç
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