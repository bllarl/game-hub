import { useEffect, useRef, useState } from 'react';
import { generateGameContent } from '../../core/ai';
import { buildDiversityPrompt, saveAskedQuestions } from '../../core/questionHistory';
import { getMuted, setMuted, sound } from '../../core/sound';
import type { GameComponentProps } from '../../core/types';

interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface QuizState {
  phase: 'setup' | 'loading' | 'question' | 'reveal' | 'finished';
  topic: string;
  questions: QuizQuestion[];
  mainQuestionCount: number;
  roundEndIndex: number;
  currentIndex: number;
  questionStartedAt: number;
  answers: Record<string, number>;
  scores: Record<string, number>;
  tiedPlayerIds: string[];
  error?: string;
}

const QUESTION_DURATION = 20;
const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

const DEFAULT_STATE: QuizState = {
  phase: 'setup',
  topic: '',
  questions: [],
  mainQuestionCount: 10,
  roundEndIndex: 10,
  currentIndex: 0,
  questionStartedAt: 0,
  answers: {},
  scores: {},
  tiedPlayerIds: [],
};

export function EverythingQuiz({
  room,
  uid,
  isHost,
  updateGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const [topicInput, setTopicInput] = useState('');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [customCount, setCustomCount] = useState<string>('');
  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(QUESTION_DURATION);

  const rawState = room.gameState as Partial<QuizState> | undefined;
  const state: QuizState = rawState?.phase ? (rawState as QuizState) : DEFAULT_STATE;

  const players = Object.values(room.players || {}) as Array<{ uid: string; name: string }>;
  const currentQuestion = state.questions?.[state.currentIndex];
  const myAnswer = state.answers?.[uid];
  const isTieBreaker = (state.tiedPlayerIds?.length || 0) > 0;

  const eligiblePlayers = isTieBreaker
    ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
    : players;
  const canIAnswer = !isTieBreaker || state.tiedPlayerIds.includes(uid);

  const allAnswered =
    eligiblePlayers.length > 0 &&
    eligiblePlayers.every((p) => state.answers?.[p.uid] !== undefined);

  const prevPhaseRef = useRef<string>(state.phase);
  const lastTickSecRef = useRef<number>(QUESTION_DURATION);
  const autoRevealedRef = useRef<number>(-1);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  useEffect(() => {
    if (state.phase !== 'question' || !state.questionStartedAt) {
      setTimeLeft(QUESTION_DURATION);
      return;
    }

    lastTickSecRef.current = QUESTION_DURATION;

    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - state.questionStartedAt) / 1000);
      const remaining = Math.max(0, QUESTION_DURATION - elapsed);
      setTimeLeft(remaining);

      if (remaining !== lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        if (remaining > 0 && remaining <= 5) {
          sound.urgentTick();
        }
      }

      if (remaining === 0 && isHost && autoRevealedRef.current !== state.currentIndex) {
        autoRevealedRef.current = state.currentIndex;
        handleReveal();
      }
    }, 250);

    return () => clearInterval(interval);
  }, [state.phase, state.questionStartedAt, state.currentIndex, isHost, state.answers]);

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'reveal' && state.phase === 'reveal' && currentQuestion && canIAnswer) {
      if (myAnswer === currentQuestion.correctIndex) {
        sound.correct();
      } else {
        sound.wrong();
      }
    }

    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase]);

  async function handleStartQuiz(overrideTopic?: string) {
    const cleanTopic = (overrideTopic ?? topicInput).trim();
    const targetCount = customCount ? Math.min(30, Math.max(1, Number(customCount))) : questionCount;
    if (!cleanTopic || !isHost) return;

    const totalToFetch = targetCount + 6;

    await updateGameState({
      ...DEFAULT_STATE,
      phase: 'loading',
      topic: cleanTopic,
      mainQuestionCount: targetCount,
      roundEndIndex: targetCount,
    });

    try {
      const systemPrompt = `Sen eğlenceli bir Türkçe bilgi yarışması sunucususun.
Verilen konu hakkında tam ${totalToFetch} adet, birbirinden farklı, 4 şıklı, orta zorlukta ve ilginç soru üret.
Sadece şu JSON formatında yanıt ver:
{
  "questions": [
    {
      "question": "Soru metni",
      "options": ["Şık A", "Şık B", "Şık C", "Şık D"],
      "correctIndex": 0,
      "explanation": "1 cümlelik kısa ve eğlenceli açıklama"
    }
  ]
}`;

      const diversityHint = buildDiversityPrompt('everything-quiz', cleanTopic);
      const result = await generateGameContent<{ questions: QuizQuestion[] }>(
        systemPrompt,
        `Konu: ${cleanTopic}\n${diversityHint}`
      );

      if (!result.questions || result.questions.length === 0) {
        throw new Error('Sorular üretilemedi.');
      }

      saveAskedQuestions(
        'everything-quiz',
        cleanTopic,
        result.questions.map((q) => q.question)
      );

      const actualMainCount = Math.min(targetCount, result.questions.length);
      const initialScores: Record<string, number> = {};
      players.forEach((p) => {
        initialScores[p.uid] = 0;
      });

      autoRevealedRef.current = -1;

      await updateGameState({
        phase: 'question',
        topic: cleanTopic,
        questions: result.questions,
        mainQuestionCount: actualMainCount,
        roundEndIndex: actualMainCount,
        currentIndex: 0,
        questionStartedAt: Date.now(),
        answers: {},
        scores: initialScores,
        tiedPlayerIds: [],
        error: '',
      });
    } catch (err) {
      await updateGameState({
        ...DEFAULT_STATE,
        phase: 'setup',
        error: (err as Error).message,
      });
    }
  }

  async function handleSelectOption(optionIndex: number) {
    if (state.phase !== 'question' || !canIAnswer || myAnswer === optionIndex) return;
    sound.select();

    await updateGameState({
      ...state,
      answers: {
        ...state.answers,
        [uid]: optionIndex,
      },
    });
  }

  async function handleReveal() {
    if (!isHost || !currentQuestion || state.phase !== 'question') return;

    const updatedScores = { ...state.scores };
    Object.entries(state.answers || {}).forEach(([playerUid, ansIndex]) => {
      if (ansIndex === currentQuestion.correctIndex) {
        updatedScores[playerUid] = (updatedScores[playerUid] || 0) + 100;
      }
    });

    await updateGameState({
      ...state,
      phase: 'reveal',
      scores: updatedScores,
      error: '',
    });
  }

  async function handleNext() {
    if (!isHost) return;

    const nextIndex = state.currentIndex + 1;

    if (nextIndex >= state.roundEndIndex) {
      const checkList = isTieBreaker
        ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
        : players;

      const maxScore = Math.max(...checkList.map((p) => state.scores?.[p.uid] || 0));
      const leaders = checkList.filter((p) => (state.scores?.[p.uid] || 0) === maxScore);

      if (leaders.length > 1) {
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

        await updateGameState({
          ...state,
          phase: 'loading',
          tiedPlayerIds: leaderIds,
          error: '',
        });

        try {
          const askedQuestions = state.questions.map((q) => q.question).join(' | ');
          const systemPrompt = `Sen eğlenceli bir Türkçe bilgi yarışması sunucususun.
Oyunda eşitlik bozulmadı! Verilen konu hakkında tam 3 adet, öncekilerden tamamen farklı, biraz daha zorlayıcı, 4 şıklı uzatma sorusu üret.
Sadece şu JSON formatında yanıt ver:
{
  "questions": [
    {
      "question": "Soru metni",
      "options": ["Şık A", "Şık B", "Şık C", "Şık D"],
      "correctIndex": 0,
      "explanation": "1 cümlelik kısa açıklama"
    }
  ]
}`;

          const result = await generateGameContent<{ questions: QuizQuestion[] }>(
            systemPrompt,
            `Konu: ${state.topic}\nDaha önce sorulanlar (bunları tekrar etme): ${askedQuestions}`
          );

          if (!result.questions || result.questions.length === 0) {
            throw new Error('Uzatma soruları üretilemedi.');
          }

          saveAskedQuestions(
            'everything-quiz',
            state.topic,
            result.questions.map((q) => q.question)
          );

          const updatedQuestions = [...state.questions, ...result.questions];

          await updateGameState({
            ...state,
            phase: 'question',
            questions: updatedQuestions,
            currentIndex: nextIndex,
            roundEndIndex: nextIndex + result.questions.length,
            tiedPlayerIds: leaderIds,
            questionStartedAt: Date.now(),
            answers: {},
            error: '',
          });
          return;
        } catch (err) {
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

    await updateGameState({
      ...state,
      phase: 'question',
      currentIndex: nextIndex,
      questionStartedAt: Date.now(),
      answers: {},
      error: '',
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
        <span className="px-3 py-1 rounded-full bg-indigo-100 dark:bg-indigo-500/20 border border-indigo-300 dark:border-indigo-400/35 text-indigo-800 dark:text-indigo-200 font-extrabold text-sm">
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

  if (state.phase === 'setup') {
    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
              Hızlı Bilgi Yarışması
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">🎯 Konu Sende</h2>
          </div>
          <button
            onClick={toggleMute}
            className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200"
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>

        {state.error && (
          <div className="p-3.5 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-sm font-medium">
            Hata: {state.error}
          </div>
        )}

        {isHost ? (
          <div className="space-y-4">
            <p className="text-zinc-700 dark:text-zinc-300 text-sm font-medium">
              Konuyu yaz, soru sayısını seç; yapay zeka eşitlik bozma soruları dahil tüm paketi tek seferde hazırlasın.
            </p>

            <input
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder="Örn: 90'lar Türkçe Pop, Anime, İstanbul Trafiği..."
              className="w-full p-4 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700/80 text-zinc-900 dark:text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-600 dark:focus:border-indigo-400 transition"
            />

            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Soru Sayısı
              </label>
              <div className="grid grid-cols-4 gap-2.5">
                {[10, 15, 20].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => {
                      setQuestionCount(count);
                      setCustomCount('');
                      sound.select();
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-sm border transition bento-press ${
                      !customCount && questionCount === count
                        ? 'bg-indigo-600 dark:bg-indigo-500 border-indigo-700 dark:border-indigo-400 text-white shadow-[0_3px_0_#312e81]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-zinc-500'
                    }`}
                  >
                    {count}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={customCount}
                  onChange={(e) => setCustomCount(e.target.value)}
                  placeholder="Özel"
                  className={`py-2.5 px-3 rounded-full text-center font-bold text-sm border bg-zinc-100 dark:bg-[#27272a] text-zinc-900 dark:text-white focus:outline-none transition ${
                    customCount
                      ? 'border-indigo-600 dark:border-indigo-400 ring-2 ring-indigo-500/30'
                      : 'border-zinc-300 dark:border-zinc-700 placeholder-zinc-500'
                  }`}
                />
              </div>
            </div>

            <button
              onClick={() => handleStartQuiz()}
              disabled={!topicInput.trim()}
              className="w-full py-3.5 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed font-extrabold text-white shadow-[0_4px_0_#312e81] bento-press transition"
            >
              Soruları Üret ve Başla →
            </button>
          </div>
        ) : (
          <div className="py-10 text-center space-y-2.5 bg-zinc-100 dark:bg-[#27272a]/50 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <div className="text-3xl animate-bounce">⏳</div>
            <p className="text-zinc-800 dark:text-zinc-300 font-semibold">
              Oda kurucusu quiz konusunu seçiyor...
            </p>
          </div>
        )}
      </div>
    );
  }

  if (state.phase === 'loading') {
    return (
      <div className="text-center py-14 space-y-4 animate-fade-in-up">
        <div className="text-5xl animate-bounce">{isTieBreaker ? '🔥' : '🤖'}</div>
        <p className="text-lg font-extrabold text-zinc-900 dark:text-white">
          {isTieBreaker
            ? 'Eşitlik bozulmadı! 3 yeni uzatma sorusu hazırlanıyor...'
            : `"${state.topic}" hakkında sorular hazırlanıyor...`}
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {isTieBreaker
            ? 'Tek bir kazanan çıkana kadar devam!'
            : 'Ana sorular + uzatma yedekleri tek pakette çekiliyor.'}
        </p>
      </div>
    );
  }

  if ((state.phase === 'question' || state.phase === 'reveal') && currentQuestion) {
    const progressPct = (timeLeft / QUESTION_DURATION) * 100;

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
          <div className="p-3.5 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-sm font-medium">
            {state.error}
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex justify-between items-center text-sm">
            <span className="px-3 py-1 rounded-full bg-indigo-100 dark:bg-indigo-500/15 text-indigo-800 dark:text-indigo-300 font-bold text-xs truncate max-w-[55%]">
              {state.topic}
            </span>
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

        <div className="p-5 rounded-3xl bg-zinc-100 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/70">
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
                  'bg-emerald-100 dark:bg-emerald-500/25 border-emerald-600 dark:border-emerald-400 text-emerald-950 dark:text-emerald-100 ring-2 ring-emerald-500/30 shadow-[0_4px_0_#065f46] animate-pop-in';
                badgeStyle = 'bg-emerald-600 dark:bg-emerald-500 text-white dark:text-zinc-950 border-emerald-600';
              } else if (myAnswer === idx) {
                cardStyle =
                  'bg-rose-100 dark:bg-rose-500/25 border-rose-600 dark:border-rose-400 text-rose-950 dark:text-rose-100 shadow-[0_4px_0_#881337]';
                badgeStyle = 'bg-rose-600 dark:bg-rose-500 text-white border-rose-600';
              } else {
                cardStyle =
                  'bg-zinc-100/70 dark:bg-[#27272a]/40 border-zinc-200 dark:border-zinc-800 text-zinc-500 shadow-none';
                badgeStyle =
                  'bg-zinc-200 dark:bg-zinc-900/60 text-zinc-600 dark:text-zinc-500 border-zinc-300 dark:border-zinc-800';
              }
            }

            return (
              <button
                key={idx}
                onClick={() => handleSelectOption(idx)}
                disabled={state.phase !== 'question' || !canIAnswer}
                className={`p-4 rounded-2xl border text-left font-bold flex items-center gap-3 bento-press transition ${cardStyle}`}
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
                    <span className="font-bold text-zinc-900 dark:text-white">{p.name}</span>
                    <span className="font-extrabold text-indigo-700 dark:text-indigo-300">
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

          <div className="flex justify-end">
            {isHost && state.phase === 'question' && (
              <button
                onClick={handleReveal}
                disabled={!allAnswered}
                className="px-6 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-extrabold text-sm shadow-[0_4px_0_#9a3412] bento-press transition"
              >
                {allAnswered ? 'Cevabı Açıkla' : 'Herkesin Cevaplaması Bekleniyor...'}
              </button>
            )}

            {isHost && state.phase === 'reveal' && (
              <button
                onClick={handleNext}
                className="px-6 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white font-extrabold text-sm shadow-[0_4px_0_#312e81] bento-press transition"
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

  return (
    <div className="space-y-6 text-center animate-pop-in">
      <div className="space-y-1.5">
        <div className="text-5xl">🏆</div>
        <h2 className="text-2xl font-black text-zinc-900 dark:text-white">Oyun Bitti!</h2>
        <p className="text-zinc-600 dark:text-zinc-400 text-sm font-medium">Konu: {state.topic}</p>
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
            <span className="font-extrabold text-indigo-700 dark:text-indigo-300">
              {state.scores?.[p.uid] || 0} puan
            </span>
          </div>
        ))}
      </div>

      {isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() => handleStartQuiz(state.topic)}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition"
          >
            Aynı Konudan Devam
          </button>
          <button
            onClick={() => updateGameState(DEFAULT_STATE as unknown as Record<string, unknown>)}
            className="py-3 px-4 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white font-extrabold text-xs shadow-[0_4px_0_#312e81] bento-press transition"
          >
            Yeni Konu Seç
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