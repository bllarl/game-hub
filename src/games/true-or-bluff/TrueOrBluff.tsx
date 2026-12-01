import { useEffect, useRef, useState } from 'react';
import { generateGameContent } from '../../core/ai';
import { buildDiversityPrompt, saveAskedQuestions } from '../../core/questionHistory';
import {
  buildMixedTopicInstruction,
  isMixedTopic,
  MIXED_TOPIC_LABEL,
  stripCategoryPrefix,
} from '../../core/randomTopics';
import { getMuted, setMuted, sound } from '../../core/sound';
import type { GameComponentProps } from '../../core/types';

interface BluffItem {
  statement: string;
  isTrue: boolean;
  explanation: string;
}

interface BluffState {
  phase: 'setup' | 'loading' | 'question' | 'reveal' | 'finished';
  topic: string;
  items: BluffItem[];
  mainQuestionCount: number;
  roundEndIndex: number;
  currentIndex: number;
  questionStartedAt: number;
  answers: Record<string, boolean>;
  scores: Record<string, number>;
  tiedPlayerIds: string[];
  error?: string;
}

const QUESTION_DURATION = 15;

const DEFAULT_STATE: BluffState = {
  phase: 'setup',
  topic: '',
  items: [],
  mainQuestionCount: 10,
  roundEndIndex: 10,
  currentIndex: 0,
  questionStartedAt: 0,
  answers: {},
  scores: {},
  tiedPlayerIds: [],
};

function shuffleBluffItems(items: BluffItem[]): BluffItem[] {
  const arr = items
    .filter(
      (item) => item && typeof item.statement === 'string' && typeof item.isTrue === 'boolean'
    )
    .map((item) => ({
      ...item,
      statement: stripCategoryPrefix(item.statement),
    }))
    .filter((item) => item.statement.length > 0);

  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }

  // Üst üste 3'ten fazla aynı sonucun (hep gerçek veya hep blöf) dizilmesini engelle
  for (let i = 2; i < arr.length; i++) {
    if (arr[i].isTrue === arr[i - 1].isTrue && arr[i].isTrue === arr[i - 2].isTrue) {
      const swapIdx = arr.findIndex((item, idx) => idx > i && item.isTrue !== arr[i].isTrue);
      if (swapIdx !== -1) {
        [arr[i], arr[swapIdx]] = [arr[swapIdx], arr[i]];
      }
    }
  }

  return arr;
}

export function TrueOrBluff({
  room,
  uid,
  isHost,
  updateGameState,
  patchGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const [topicMode, setTopicMode] = useState<'custom' | 'mixed'>('custom');
  const [topicInput, setTopicInput] = useState('');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [customCount, setCustomCount] = useState<string>('');
  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(QUESTION_DURATION);

  const rawState = room.gameState as Partial<BluffState> | undefined;
  const state: BluffState = rawState?.phase ? (rawState as BluffState) : DEFAULT_STATE;

  const players = Object.values(room.players || {}) as Array<{ uid: string; name: string }>;
  const currentItem = state.items?.[state.currentIndex];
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

    if (prev !== 'reveal' && state.phase === 'reveal' && currentItem && canIAnswer) {
      if (myAnswer === currentItem.isTrue) {
        sound.correct();
      } else {
        sound.wrong();
      }
    }

    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase]);

  async function handleStartGame(overrideTopic?: string) {
    const cleanTopic =
      overrideTopic ?? (topicMode === 'mixed' ? MIXED_TOPIC_LABEL : topicInput.trim());
    const targetCount = customCount ? Math.min(30, Math.max(1, Number(customCount))) : questionCount;
    if (!cleanTopic || !isHost) return;

    const mixed = isMixedTopic(cleanTopic);
    const totalToFetch = targetCount + 6;

    await updateGameState({
      ...DEFAULT_STATE,
      phase: 'loading',
      topic: cleanTopic,
      mainQuestionCount: targetCount,
      roundEndIndex: targetCount,
    });

    try {
      const systemPrompt = `Sen eğlenceli bir "Gerçek mi, Blöf mü?" yarışması sunucususun.
Tam ${totalToFetch} adet şaşırtıcı ifade üret.
Yarısı kulağa inanılmaz gelse de GERÇEK (isTrue: true), yarısı ise çok inandırıcı ama tamamen UYDURMA/BLÖF (isTrue: false) olsun ve rastgele sıralansın.
Sadece şu JSON formatında yanıt ver:
{
  "items": [
    {
      "statement": "Kısa ve vurucu bilgi cümlesi",
      "isTrue": true,
      "explanation": "1 cümlelik eğlenceli açıklama (blöfse gerçeğinin ne olduğunu söyle)"
    }
  ]
}`;

      const diversityHint = buildDiversityPrompt('true-or-bluff', cleanTopic);
      const userPrompt = mixed
        ? `${buildMixedTopicInstruction(totalToFetch, 'ifade')}\n${diversityHint}`
        : `Konu: ${cleanTopic}\n${diversityHint}`;

      const result = await generateGameContent<{ items: BluffItem[] }>(
        systemPrompt,
        userPrompt
      );

      const preparedItems = shuffleBluffItems(result.items || []);

      if (preparedItems.length === 0) {
        throw new Error('İfadeler üretilemedi.');
      }

      saveAskedQuestions(
        'true-or-bluff',
        cleanTopic,
        preparedItems.map((item) => item.statement)
      );

      const actualMainCount = Math.min(targetCount, preparedItems.length);
      const initialScores: Record<string, number> = {};
      players.forEach((p) => {
        initialScores[p.uid] = 0;
      });

      autoRevealedRef.current = -1;

      await updateGameState({
        phase: 'question',
        topic: cleanTopic,
        items: preparedItems,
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

  async function handleSelectChoice(choice: boolean) {
    if (state.phase !== 'question' || !canIAnswer || myAnswer === choice) return;
    sound.select();
    await patchGameState(`answers.${uid}`, choice);
  }

  async function handleReveal() {
    if (!isHost || !currentItem || state.phase !== 'question') return;

    const updatedScores = { ...state.scores };
    Object.entries(state.answers || {}).forEach(([playerUid, ans]) => {
      if (ans === currentItem.isTrue) {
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

        if (nextIndex < state.items.length) {
          const nextRoundEnd = Math.min(nextIndex + 3, state.items.length);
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
          const asked = state.items.map((i) => i.statement).join(' | ');
          const systemPrompt = `Sen eğlenceli bir "Gerçek mi, Blöf mü?" yarışması sunucususun.
Eşitlik bozulmadı! Tam 3 adet, öncekilerden tamamen farklı, çok zorlayıcı ifade üret (karışık olarak gerçek ve blöf olsun).
Sadece şu JSON formatında yanıt ver:
{
  "items": [
    {
      "statement": "Kısa ve vurucu bilgi cümlesi",
      "isTrue": false,
      "explanation": "1 cümlelik kısa açıklama"
    }
  ]
}`;

          const tieUserPrompt = isMixedTopic(state.topic)
            ? `${buildMixedTopicInstruction(3, 'ifade')}\nDaha önce sorulanlar (bunları tekrar etme): ${asked}`
            : `Konu: ${state.topic}\nDaha önce sorulanlar (bunları tekrar etme): ${asked}`;

          const result = await generateGameContent<{ items: BluffItem[] }>(
            systemPrompt,
            tieUserPrompt
          );

          const preparedBonus = shuffleBluffItems(result.items || []);

          if (preparedBonus.length === 0) {
            throw new Error('Uzatma ifadeleri üretilemedi.');
          }

          saveAskedQuestions(
            'true-or-bluff',
            state.topic,
            preparedBonus.map((i) => i.statement)
          );

          const updatedItems = [...state.items, ...preparedBonus];

          await updateGameState({
            ...state,
            phase: 'question',
            items: updatedItems,
            currentIndex: nextIndex,
            roundEndIndex: nextIndex + preparedBonus.length,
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
            error: `Uzatma turları çekilemedi, tekrar dene: ${(err as Error).message}`,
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
        <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-400/35 text-amber-900 dark:text-amber-200 font-extrabold text-sm">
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
    const canStart = topicMode === 'mixed' || Boolean(topicInput.trim());

    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Algı & Sezgi Oyunu
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
              🎭 Gerçek mi, Blöf mü?
            </h2>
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
              Yapay zeka şaşırtıcı bilgiler getirir. Hangisi gerçekten yaşanmış, hangisi ustaca bir blöf? 15 saniyede karar ver!
            </p>

            {/* KONU MODU SEÇİCİ */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setTopicMode('custom');
                  sound.select();
                }}
                className={`py-3 px-4 rounded-2xl border font-extrabold text-sm transition bento-press ${
                  topicMode === 'custom'
                    ? 'bg-amber-500 border-amber-600 dark:border-amber-400 text-zinc-950 shadow-[0_3px_0_#9a3412]'
                    : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300 hover:border-zinc-400'
                }`}
              >
                ✍️ Konu Yaz
              </button>
              <button
                type="button"
                onClick={() => {
                  setTopicMode('mixed');
                  sound.select();
                }}
                className={`py-3 px-4 rounded-2xl border font-extrabold text-sm transition bento-press ${
                  topicMode === 'mixed'
                    ? 'bg-amber-500 border-amber-600 dark:border-amber-400 text-zinc-950 shadow-[0_3px_0_#9a3412]'
                    : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300 hover:border-zinc-400'
                }`}
              >
                {MIXED_TOPIC_LABEL}
              </button>
            </div>

            {topicMode === 'custom' ? (
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                placeholder="Örn: Uzay, İlginç Yasalar, Hayvanlar Alemi, Teknoloji..."
                className="w-full p-4 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700/80 text-zinc-900 dark:text-white placeholder-zinc-500 focus:outline-none focus:border-amber-600 dark:focus:border-amber-400 transition"
              />
            ) : (
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-400/30 text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200 animate-fade-in-up">
                🎲 Her turda tamamen bağımsız bir alandan akıl çelici gerçekler ve blöfler gelir.
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Tur Sayısı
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
                        ? 'bg-amber-500 border-amber-600 dark:border-amber-400 text-zinc-950 shadow-[0_3px_0_#9a3412]'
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
                      ? 'border-amber-600 dark:border-amber-400 ring-2 ring-amber-500/30'
                      : 'border-zinc-300 dark:border-zinc-700 placeholder-zinc-500'
                  }`}
                />
              </div>
            </div>

            <button
              onClick={() => handleStartGame()}
              disabled={!canStart}
              className="w-full py-3.5 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed font-extrabold text-zinc-950 shadow-[0_4px_0_#9a3412] bento-press transition"
            >
              İfadeleri Üret ve Başla →
            </button>
          </div>
        ) : (
          <div className="py-10 text-center space-y-2.5 bg-zinc-100 dark:bg-[#27272a]/50 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <div className="text-3xl animate-bounce">⏳</div>
            <p className="text-zinc-800 dark:text-zinc-300 font-semibold">
              Oda kurucusu konuyu seçiyor...
            </p>
          </div>
        )}
      </div>
    );
  }

  if (state.phase === 'loading') {
    return (
      <div className="text-center py-14 space-y-4 animate-fade-in-up">
        <div className="text-5xl animate-bounce">{isTieBreaker ? '🔥' : '🎭'}</div>
        <p className="text-lg font-extrabold text-zinc-900 dark:text-white">
          {isTieBreaker
            ? 'Eşitlik bozulmadı! 3 yeni uzatma turu hazırlanıyor...'
            : isMixedTopic(state.topic)
            ? 'Birbirinden bağımsız gerçekler ve blöfler hazırlanıyor...'
            : `"${state.topic}" hakkında gerçekler ve blöfler hazırlanıyor...`}
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {isTieBreaker
            ? 'Tek bir kazanan çıkana kadar devam!'
            : 'Bakalım hangisi uydurma, hangisi gerçek...'}
        </p>
      </div>
    );
  }

  if ((state.phase === 'question' || state.phase === 'reveal') && currentItem) {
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
            <span className="px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 font-bold text-xs truncate max-w-[55%]">
              {state.topic}
            </span>
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                Tur {state.currentIndex + 1} / {state.roundEndIndex}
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
                  timeLeft <= 5 ? 'bg-rose-500' : 'bg-gradient-to-r from-amber-500 to-orange-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>

        <div className="p-6 rounded-3xl bg-zinc-100 dark:bg-[#27272a]/75 border border-zinc-200 dark:border-zinc-700/80 text-center">
          <p className="text-xl font-extrabold text-zinc-900 dark:text-white leading-relaxed">
            "{currentItem.statement}"
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          {[
            { value: true, label: 'GERÇEK', icon: '✓' },
            { value: false, label: 'BLÖF', icon: '🎭' },
          ].map((opt) => {
            let btnStyle =
              'bg-white dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700/80 hover:border-amber-600 dark:hover:border-amber-400 text-zinc-900 dark:text-zinc-100 shadow-[0_5px_0_#d4d4d8] dark:shadow-[0_5px_0_#18181b]';

            if (state.phase === 'question' && myAnswer === opt.value) {
              btnStyle = opt.value
                ? 'bg-emerald-100 dark:bg-emerald-500/25 border-emerald-600 dark:border-emerald-400 text-emerald-950 dark:text-white ring-2 ring-emerald-500/30 shadow-[0_5px_0_#065f46]'
                : 'bg-rose-100 dark:bg-rose-500/25 border-rose-600 dark:border-rose-400 text-rose-950 dark:text-white ring-2 ring-rose-500/30 shadow-[0_5px_0_#881337]';
            } else if (state.phase === 'reveal') {
              if (opt.value === currentItem.isTrue) {
                btnStyle =
                  'bg-emerald-100 dark:bg-emerald-500/25 border-emerald-600 dark:border-emerald-400 text-emerald-950 dark:text-emerald-100 ring-2 ring-emerald-500/30 shadow-[0_5px_0_#065f46] animate-pop-in';
              } else if (myAnswer === opt.value) {
                btnStyle =
                  'bg-rose-100 dark:bg-rose-500/25 border-rose-600 dark:border-rose-400 text-rose-950 dark:text-rose-100 shadow-[0_5px_0_#881337]';
              } else {
                btnStyle =
                  'bg-zinc-100/70 dark:bg-[#27272a]/40 border-zinc-200 dark:border-zinc-800 text-zinc-500 shadow-none';
              }
            }

            return (
              <button
                key={opt.label}
                onClick={() => handleSelectChoice(opt.value)}
                disabled={state.phase !== 'question' || !canIAnswer}
                className={`py-5 px-4 rounded-3xl border font-black text-lg flex flex-col items-center justify-center gap-1 bento-press transition ${btnStyle}`}
              >
                <span className="text-2xl">{opt.icon}</span>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {state.phase === 'reveal' && (
          <div className="space-y-3 animate-fade-in-up">
            <div className="p-4 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700/80 text-sm font-medium text-zinc-900 dark:text-zinc-200">
              <span
                className={`inline-block font-extrabold mr-2 px-2.5 py-0.5 rounded-full text-xs ${
                  currentItem.isTrue
                    ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300'
                }`}
              >
                {currentItem.isTrue ? 'GERÇEK' : 'BLÖF'}
              </span>
              {currentItem.explanation}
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
                    <span className="font-extrabold text-amber-800 dark:text-amber-300">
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
                {allAnswered ? 'Cevabı Açıkla' : 'Herkesin Kararı Bekleniyor...'}
              </button>
            )}

            {isHost && state.phase === 'reveal' && (
              <button
                onClick={handleNext}
                className="px-6 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white font-extrabold text-sm shadow-[0_4px_0_#312e81] bento-press transition"
              >
                {state.currentIndex + 1 >= state.roundEndIndex
                  ? 'Sonuçları Kontrol Et →'
                  : 'Sonraki Tur →'}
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
            <span className="font-extrabold text-amber-800 dark:text-amber-300">
              {state.scores?.[p.uid] || 0} puan
            </span>
          </div>
        ))}
      </div>

      {isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() => handleStartGame(state.topic)}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition"
          >
            {isMixedTopic(state.topic) ? 'Yeni Karışık Paket' : 'Aynı Konudan Devam'}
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