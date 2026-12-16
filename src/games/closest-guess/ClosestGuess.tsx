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

interface NumericQuestion {
  question: string;
  answer: number;
  unit: string;
  explanation: string;
}

interface PlayerGuess {
  value: number;
  submittedAt: number;
}

interface ClosestGuessState {
  phase: 'setup' | 'loading' | 'question' | 'reveal' | 'finished';
  modeId?: string;
  setupTopicMode?: 'custom' | 'mixed';
  setupTopic?: string;
  setupCustomCount?: string;
  questionDurationSec?: number;
  topic: string;
  difficulty: DifficultyLevel;
  questions: NumericQuestion[];
  mainQuestionCount: number;
  roundEndIndex: number;
  currentIndex: number;
  questionStartedAt: number;
  revealStartedAt?: number;
  answers: Record<string, PlayerGuess>;
  roundPoints: Record<string, number>;
  scores: Record<string, number>;
  tiedPlayerIds: string[];
  error?: string;
}

const QUESTION_DURATION = 20;

const LOADING_TIPS = [
  'Cevabı net ve şaşırtıcı sayılar seçiliyor...',
  'Tahmin etmesi keyifli sorular ayrılıyor...',
  'İpucu sızmasın diye sorular gözden geçiriliyor...',
  'Eşitlik çıkarsa diye uzatma soruları kenara alınıyor...',
];

const POSITIVE_NUMERIC_RULES = `KRİTİK KURALLAR — KESİN DOĞRULUK, CEVAP GİZLİLİĞİ VE POZİTİF TAM SAYI:
1. SADECE %100 kesin, resmi, ansiklopedik ve sabit TAM SAYILARI sor (resmi çıkış/kuruluş yılı, sabit yükseklik/uzunluk, toplam bölüm/madalya/gezegen sayısı).
2. SORUNUN İÇİNDE CEVABI ASLA GEÇİRME! (Örn: "1810 yılında bağımsızlığını ilan eden Venezuela'nın bağımsızlık yılı kaçtır?" gibi cevabı soruda veren cümleler KESİNLİKLE YASAKTIR.)
3. SORU METNİNİN BAŞINA KATEGORİ/KONU ADI YAZMA! Doğrudan soruyu yaz.
4. "genellikle", "yaklaşık", "ortalama" gibi muğlak ifadeler veya uydurma teknik detaylar (ör. "kaç dakikada bir çark değiştirir") ASLA sorma.
5. Cevap ondalıklı olacaksa (ör. 5.89 km) soruyu tam sayı çıkacak birimle sor (ör. metre) ya da başka bir net tam sayı olgusu seç.
6. "explanation" içindeki sayı ile "answer" alanı BİREBİR aynı olmalıdır.
7. Tüm "answer" değerleri KESİNLİKLE 0 veya POZİTİF (answer >= 0) tam sayı olmalıdır; eksi sıcaklık, M.Ö. tarih veya derinlik için soruyu pozitif çerçevele:
  - DOĞRU: "Plüton'un yüzey sıcaklığı sıfırın altında (eksi) kaç derecedir?" -> answer: 229, unit: "eksi °C"
  - DOĞRU: "Büyük İskender M.Ö. kaç yılında doğmuştur?" -> answer: 356, unit: "M.Ö. yıl"
  - DOĞRU: "Mariana Çukuru deniz seviyesinin kaç metre altındadır?" -> answer: 10984, unit: "metre derinlik"`;

const NEGATIVE_FRAMING_REGEX =
  /(eksi|sıfırın altında|m\.ö\.?|milattan önce|deniz seviyesinin altında|derinliğ|su altında)/i;

const DEFAULT_STATE: ClosestGuessState = {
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
  roundPoints: {},
  scores: {},
  tiedPlayerIds: [],
};

function containsAnswerInQuestion(question: string, answer: number): boolean {
  const abs = Math.abs(answer);
  if (abs < 10) return false;

  const candidates = Array.from(
    new Set([String(abs), abs.toLocaleString('tr-TR'), abs.toLocaleString('en-US')])
  );

  return candidates.some((numStr) => {
    const escaped = numStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^\\d.,])${escaped}($|[^\\d.,])`);
    return regex.test(question);
  });
}

function sanitizeNumericQuestions(questions: NumericQuestion[]): NumericQuestion[] {
  const cleanIntegers: NumericQuestion[] = [];
  const cleanDecimalsFallback: NumericQuestion[] = [];

  for (const q of questions) {
    if (!q || typeof q.question !== 'string') continue;

    const cleanQuestion = stripCategoryPrefix(q.question);
    if (!cleanQuestion) continue;

    const rawNum = typeof q.answer === 'number' ? q.answer : Number(q.answer);
    if (!Number.isFinite(rawNum)) continue;

    let finalAnswer = rawNum;
    if (rawNum < 0) {
      if (
        NEGATIVE_FRAMING_REGEX.test(cleanQuestion) ||
        NEGATIVE_FRAMING_REGEX.test(q.unit || '')
      ) {
        finalAnswer = Math.abs(rawNum);
      } else {
        continue;
      }
    }

    if (containsAnswerInQuestion(cleanQuestion, finalAnswer)) {
      continue;
    }

    const sanitized: NumericQuestion = {
      question: cleanQuestion,
      answer: finalAnswer,
      unit: typeof q.unit === 'string' ? q.unit.trim() : '',
      explanation:
        typeof q.explanation === 'string' && q.explanation.trim()
          ? q.explanation.trim()
          : `Doğru cevap: ${finalAnswer.toLocaleString('tr-TR')}`,
    };

    if (Number.isInteger(finalAnswer)) {
      cleanIntegers.push(sanitized);
    } else {
      cleanDecimalsFallback.push(sanitized);
    }
  }

  return cleanIntegers.length > 0 ? cleanIntegers : cleanDecimalsFallback;
}

export function ClosestGuess({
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
  const runtime = useGameRuntimeConfig('closest-guess', room.gameState, { showDraftModes });
  const gameParams = runtime.params;
  const topicModeOpt = runtime.getOption<'custom' | 'mixed'>('topicMode');
  const difficultyOpt = runtime.getOption<DifficultyLevel>('difficulty');
  const countOpt = runtime.getOption<number>('questionCount');
  const durationOpt = runtime.getOption<number>('questionDurationSec');

  const defaultQuestionDuration =
    durationOpt?.defaultValue ?? getNumParam(gameParams, 'questionDurationSec', QUESTION_DURATION);
  const defaultQuestionCount = countOpt?.defaultValue ?? 10;
  const winnerPoints = getNumParam(gameParams, 'winnerPoints', 10);
  const tiePoints = getNumParam(gameParams, 'tiePoints', 7);
  const exactHitPoints = getNumParam(gameParams, 'exactHitPoints', 20);
  const revealDurationSec = getNumParam(gameParams, 'revealDurationSec', 0);

  const [localTopicInput, setLocalTopicInput] = useState('');
  const [guessInput, setGuessInput] = useState<string>('');
  const [muted, setMutedState] = useState<boolean>(getMuted());

  const rawState = room.gameState as Partial<ClosestGuessState> | undefined;
  const state: ClosestGuessState = rawState?.phase
    ? { ...DEFAULT_STATE, ...(rawState as ClosestGuessState) }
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
  const myGuess = state.answers?.[uid];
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
  const stateRef = useRef<ClosestGuessState>(state);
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
  }, [state.phase, isHost]);

  useEffect(() => {
    if (!isHost || state.phase !== 'setup') return;
    if (localTopicInput === (state.setupTopic || '')) return;
    const timer = setTimeout(() => {
      void patchGameState('setupTopic', localTopicInput);
    }, 250);
    return () => clearTimeout(timer);
  }, [isHost, state.phase, localTopicInput, state.setupTopic]);

  useEffect(() => {
    setGuessInput('');
    busyRef.current = false;
    if (state.phase === 'setup' || state.phase === 'loading') {
      streakRef.current = 0;
    }
  }, [state.currentIndex, state.phase]);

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
    const waitMs = Math.max(0, revealDurationSec * 1000 - (Date.now() - startedAt));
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

    if (prev !== 'reveal' && state.phase === 'reveal' && canIAnswer) {
      const earned = state.roundPoints?.[uid] || 0;
      if (earned > 0) {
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
    const totalToFetch = targetCount + 8;
    const matchSnapshot = buildGameSnapshot('closest-guess', activeModeId);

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
      const difficultyRules = getDifficultyPrompt('closest-guess', chosenDifficulty);
      const systemPrompt = `Sen eğlenceli bir Türkçe sayısal tahmin yarışması sunucususun.
Tam ${totalToFetch} adet, cevabı KESİN BİR POZİTİF TAM SAYI olan ilginç sorular üret (ör. çıkış yılı, uzunluk, yükseklik, kişi sayısı, bölüm sayısı, rekor vb.).
Sorunun içinde birimi açıkça belirt (ör. "kaç yılındadır?", "kaç metredir?").
${difficultyRules}
${POSITIVE_NUMERIC_RULES}
Sadece şu JSON formatında yanıt ver:
{
  "questions": [
    {
      "question": "Soru metni",
      "answer": 1994,
      "unit": "yıl",
      "explanation": "1 cümlelik kısa ve eğlenceli açıklama"
    }
  ]
}`;

      const diversityHint = buildDiversityPrompt('closest-guess', cleanTopic);
      const userPrompt = mixed
        ? `${buildMixedTopicInstruction(totalToFetch, 'soru')}\n${diversityHint}`
        : `Konu: ${cleanTopic}\n${diversityHint}`;

      const result = await generateGameContent<{ questions: NumericQuestion[] }>(
        systemPrompt,
        userPrompt,
        { temperature: 0.25, reasoningEffort: 'medium', signal: controller.signal }
      );

      if (!mountedRef.current || controller.signal.aborted) return;

      const cleanQuestions = sanitizeNumericQuestions(result.questions || []).slice(
        0,
        targetCount + 6
      );

      if (cleanQuestions.length === 0) {
        throw new Error('Geçerli pozitif sayısal sorular üretilemedi.');
      }

      saveAskedQuestions(
        'closest-guess',
        cleanTopic,
        cleanQuestions.map((q) => q.question)
      );

      const actualMainCount = Math.min(targetCount, cleanQuestions.length);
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
        questions: cleanQuestions,
        mainQuestionCount: actualMainCount,
        roundEndIndex: actualMainCount,
        currentIndex: 0,
        questionStartedAt: Date.now(),
        answers: {},
        roundPoints: {},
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

  async function handleSubmitGuess(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (state.phase !== 'question' || !canIAnswer) return;

    const raw = guessInput.trim().replace(',', '.');
    const parsed = Number(raw);
    if (raw === '' || !Number.isFinite(parsed) || parsed < 0 || parsed > 1e15) return;
    // Aynı tahmini tekrar göndermek hız avantajını sıfırlamasın
    if (myGuess && Math.abs(myGuess.value - parsed) < 1e-9) return;

    sound.select();

    await patchGameState(`answers.${uid}`, {
      value: parsed,
      submittedAt: Date.now(),
    });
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
      const roundPoints: Record<string, number> = {};
      const eligibleIds = new Set(eligiblePlayersRef.current.map((p) => p.uid));

      const entries = Object.entries(latest.answers || {})
        .filter(([playerUid, guess]) => eligibleIds.has(playerUid) && Number.isFinite(guess?.value))
        .map(([playerUid, guess]) => ({
          playerUid,
          value: guess.value,
          submittedAt: guess.submittedAt,
          diff: Math.abs(guess.value - latestQuestion.answer),
        }));

      if (entries.length > 0) {
        const minDiff = Math.min(...entries.map((e) => e.diff));
        const winners = entries
          .filter((e) => Math.abs(e.diff - minDiff) < 1e-9)
          .sort((a, b) => a.submittedAt - b.submittedAt);

        const fastestTime = winners[0]?.submittedAt ?? 0;

        if (minDiff < 1e-9) {
          // Tam isabet: en hızlı (ve aynı ms eşitler) exactHitPoints, diğer tam isabetler %75
          const secondaryExact = Math.max(winnerPoints, Math.round(exactHitPoints * 0.75));
          winners.forEach((w) => {
            const pts = w.submittedAt === fastestTime ? exactHitPoints : secondaryExact;
            roundPoints[w.playerUid] = pts;
            updatedScores[w.playerUid] = (updatedScores[w.playerUid] || 0) + pts;
          });
        } else if (winners.length === 1) {
          // Tek başına en yakın: winnerPoints
          const w = winners[0];
          roundPoints[w.playerUid] = winnerPoints;
          updatedScores[w.playerUid] = (updatedScores[w.playerUid] || 0) + winnerPoints;
        } else {
          // Eşit yakınlık: en hızlı winnerPoints, diğer eşitler tiePoints
          const safeTiePts = Math.min(winnerPoints, tiePoints);
          winners.forEach((w) => {
            const pts = w.submittedAt === fastestTime ? winnerPoints : safeTiePts;
            roundPoints[w.playerUid] = pts;
            updatedScores[w.playerUid] = (updatedScores[w.playerUid] || 0) + pts;
          });
        }
      }

      await updateGameState({
        ...latest,
        phase: 'reveal',
        revealStartedAt: Date.now(),
        roundPoints,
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
              roundPoints: {},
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
              'closest-guess',
              state.difficulty || 'medium'
            );
            const systemPrompt = `Sen eğlenceli bir Türkçe sayısal tahmin yarışması sunucususun.
Eşitlik bozulmadı! Tam 5 adet, öncekilerden tamamen farklı, cevabı KESİN BİR POZİTİF TAM SAYI olan uzatma sorusu üret.
${difficultyRules}
${POSITIVE_NUMERIC_RULES}
Sadece şu JSON formatında yanıt ver:
{
  "questions": [
    {
      "question": "Soru metni",
      "answer": 2005,
      "unit": "yıl",
      "explanation": "1 cümlelik kısa açıklama"
    }
  ]
}`;

            const tieUserPrompt = isMixedTopic(state.topic)
              ? `${buildMixedTopicInstruction(5, 'soru')}\nDaha önce sorulanlar (bunları tekrar etme): ${askedQuestions}`
              : `Konu: ${state.topic}\nDaha önce sorulanlar (bunları tekrar etme): ${askedQuestions}`;

            const result = await generateGameContent<{ questions: NumericQuestion[] }>(
              systemPrompt,
              tieUserPrompt,
              { temperature: 0.25, reasoningEffort: 'medium', signal: controller.signal }
            );

            if (!mountedRef.current || controller.signal.aborted) return;

            const cleanBonus = sanitizeNumericQuestions(result.questions || []).slice(0, 3);

            if (cleanBonus.length === 0) {
              throw new Error('Uzatma soruları üretilemedi.');
            }

            saveAskedQuestions(
              'closest-guess',
              state.topic,
              cleanBonus.map((q) => q.question)
            );

            const updatedQuestions = [...state.questions, ...cleanBonus];

            await updateGameState({
              ...state,
              phase: 'question',
              questions: updatedQuestions,
              currentIndex: nextIndex,
              roundEndIndex: nextIndex + cleanBonus.length,
              tiedPlayerIds: leaderIds,
              questionStartedAt: Date.now(),
              answers: {},
              roundPoints: {},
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
        roundPoints: {},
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
        <AnimatedScoreBadge score={state.scores?.[uid] || 0} accent="emerald" />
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
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Sayısal Tahmin & Hız
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">📏 Tam İsabet</h2>
          </div>
          <div className="flex items-center gap-2">
            {!isHost && (
              <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-400/35">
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
            accent="emerald"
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
            Cevabı pozitif bir sayı olan sorular gelir. En yakın tahmin kazanır; eşitlikte hız konuşur, tam bilen <b>{exactHitPoints} puanı</b> kapar!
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
                      ? 'bg-emerald-500 border-emerald-600 dark:border-emerald-400 text-zinc-950 shadow-[0_3px_0_#065f46]'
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
                      ? 'bg-emerald-500 border-emerald-600 dark:border-emerald-400 text-zinc-950 shadow-[0_3px_0_#065f46]'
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
                  ? 'Örn: Sinema Tarihi, Coğrafya, Futbol, Teknoloji...'
                  : 'Host konu yazıyor...'
              }
              className={`w-full p-4 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700/80 text-zinc-900 dark:text-white placeholder-zinc-500 focus:outline-none transition ${
                isHost
                  ? 'focus:border-emerald-600 dark:focus:border-emerald-400'
                  : 'cursor-default'
              }`}
            />
          ) : (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300/70 dark:border-emerald-400/30 text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-200 animate-fade-in-up">
              🎲 Her soruda tamamen alakasız farklı bir alandan sayısal tahmin sorusu gelir.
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
                        ? 'bg-emerald-500 border-emerald-600 dark:border-emerald-400 text-zinc-950 shadow-[0_3px_0_#065f46]'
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
                  Tur Sayısı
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
                        ? 'bg-emerald-500 border-emerald-600 dark:border-emerald-400 text-zinc-950 shadow-[0_3px_0_#065f46]'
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
                  ⏱️ Tahmin Süresi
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
                        ? 'bg-emerald-500 border-emerald-600 dark:border-emerald-400 text-zinc-950 shadow-[0_3px_0_#065f46]'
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
              onClick={() => handleStartGame()}
              disabled={!canStart}
              className="w-full py-3.5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-zinc-950 shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
            >
              Soruları Üret ve Başla →
            </button>
          ) : (
            <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/35 text-center text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200 animate-pulse">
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
          icon={isTieBreaker ? '🔥' : '📏'}
          accent="emerald"
          title={
            isTieBreaker
              ? 'Eşitlik bozulmadı! Uzatma soruları geliyor...'
              : isMixedTopic(state.topic)
              ? `Ortaya karışık sayısal sorular (${activeDifficultyMeta.label}) hazırlanıyor...`
              : `"${state.topic}" (${activeDifficultyMeta.label}) soruları hazırlanıyor...`
          }
          tips={
            isTieBreaker
              ? ['Tek bir şampiyon çıkana kadar devam!', 'Net sayısal uzatma soruları seçiliyor...']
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
    const myEarned = state.roundPoints?.[uid] || 0;

    const revealRows = eligiblePlayers
      .map((p) => {
        const g = state.answers?.[p.uid];
        const diff = g ? Math.abs(g.value - currentQuestion.answer) : Infinity;
        const sec = g ? Math.max(0, (g.submittedAt - state.questionStartedAt) / 1000) : Infinity;
        return {
          player: p,
          guess: g,
          diff,
          sec,
          earned: state.roundPoints?.[p.uid] || 0,
        };
      })
      .sort((a, b) => a.diff - b.diff || a.sec - b.sec);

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
              <span className="px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-bold text-xs truncate">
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
                  timeLeft <= 5 ? 'bg-rose-500' : 'bg-gradient-to-r from-emerald-600 to-teal-500'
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

        {state.phase === 'question' && (
          <form onSubmit={handleSubmitGuess} className="space-y-3">
            <div className="flex items-stretch gap-2 w-full">
              <input
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                value={guessInput}
                onKeyDown={(e) => {
                  if (e.key === '-' || e.key === 'e' || e.key === 'E') {
                    e.preventDefault();
                  }
                }}
                onChange={(e) => setGuessInput(e.target.value.replace(/-/g, ''))}
                disabled={!canIAnswer}
                placeholder={
                  currentQuestion.unit
                    ? `Tahmin (${currentQuestion.unit})...`
                    : 'Pozitif sayısal tahmin...'
                }
                className="min-w-0 flex-1 px-3.5 py-3.5 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700/80 text-zinc-900 dark:text-white text-base sm:text-lg font-mono font-extrabold placeholder-zinc-500 focus:outline-none focus:border-emerald-600 dark:focus:border-emerald-400 disabled:opacity-40"
              />
              <button
                type="submit"
                disabled={!canIAnswer || guessInput.trim() === ''}
                className="shrink-0 px-4 sm:px-6 py-3.5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
              >
                {myGuess ? 'Güncelle' : 'Gönder'}
              </button>
            </div>

            {myGuess && (
              <div className="text-xs text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1.5 px-1">
                <span>✓ Kaydedilen tahminin:</span>
                <span className="font-mono font-extrabold text-sm">
                  {myGuess.value.toLocaleString('tr-TR')} {currentQuestion.unit}
                </span>
              </div>
            )}
          </form>
        )}

        {state.phase === 'reveal' && (
          <div className="space-y-4 animate-fade-in-up">
            <div
              className={`p-5 rounded-3xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-400/40 text-center space-y-1 ${
                canIAnswer && myEarned > 0 ? 'animate-correct-ring' : 'animate-pop-in'
              }`}
            >
              <div className="text-[11px] uppercase tracking-wider text-emerald-800 dark:text-emerald-300 font-extrabold">
                Doğru Cevap
              </div>
              <div className="text-3xl font-black font-mono text-zinc-900 dark:text-white">
                {currentQuestion.answer.toLocaleString('tr-TR')}{' '}
                <span className="text-lg font-bold text-emerald-800 dark:text-emerald-200">
                  {currentQuestion.unit}
                </span>
              </div>
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-300 pt-1">
                💡 {currentQuestion.explanation}
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Tur Tahminleri (En Yakından Uzağa)
              </div>
              {revealRows.map((row, idx) => (
                <div
                  key={row.player.uid}
                  style={{ animationDelay: `${idx * 45}ms` }}
                  className={`animate-fade-in-up flex justify-between items-center p-3.5 rounded-2xl border text-sm ${
                    row.earned > 0
                      ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-400 dark:border-emerald-400/40 text-zinc-900 dark:text-white'
                      : row.player.uid === uid && canIAnswer
                      ? 'bg-zinc-100 dark:bg-[#27272a]/80 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300 animate-shake'
                      : 'bg-zinc-100 dark:bg-[#27272a]/80 border-zinc-200 dark:border-zinc-700/70 text-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">
                      {row.player.avatar ? `${row.player.avatar} ` : ''}
                      {row.player.name}
                    </span>
                    {row.guess ? (
                      <span className="font-mono text-emerald-800 dark:text-emerald-300 font-extrabold">
                        {row.guess.value.toLocaleString('tr-TR')}
                      </span>
                    ) : (
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 italic">Cevap yok</span>
                    )}
                    {row.guess && (
                      <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        (Fark: {row.diff.toLocaleString('tr-TR')} • {row.sec.toFixed(1)}s)
                      </span>
                    )}
                  </div>
                  {row.earned > 0 && (
                    <span className="px-3 py-0.5 rounded-full bg-emerald-500 text-zinc-950 font-mono font-black text-xs">
                      +{row.earned} puan
                    </span>
                  )}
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
                    <span className="font-bold text-zinc-900 dark:text-white">
                      {p.avatar ? `${p.avatar} ` : ''}
                      {p.name}
                    </span>
                    <span className="font-mono font-extrabold text-emerald-700 dark:text-emerald-300">
                      {state.scores?.[p.uid] || 0}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800/90 space-y-3">
          {state.phase === 'question' && (
            <div className="flex flex-wrap gap-2">
              {eligiblePlayers.map((p) => {
                const hasAnswered = state.answers?.[p.uid] !== undefined;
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
          )}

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
                className="px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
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
        accent="emerald"
      />

      {isMarathonActive ? (
        <p className="text-center text-xs font-bold text-amber-700 dark:text-amber-300 animate-pulse">
          🏆 Maraton puanları kaydediliyor...
        </p>
      ) : isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() => handleStartGame(state.topic, state.difficulty)}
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