import { useEffect, useRef, useState } from 'react';
import { generateGameContent } from '../../core/ai';
import { getMuted, setMuted, sound } from '../../core/sound';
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
  topic: string;
  questions: NumericQuestion[];
  mainQuestionCount: number;
  roundEndIndex: number;
  currentIndex: number;
  questionStartedAt: number;
  answers: Record<string, PlayerGuess>;
  roundPoints: Record<string, number>;
  scores: Record<string, number>;
  tiedPlayerIds: string[];
  error?: string;
}

const QUESTION_DURATION = 20;

const DEFAULT_STATE: ClosestGuessState = {
  phase: 'setup',
  topic: '',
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

export function ClosestGuess({
  room,
  uid,
  isHost,
  updateGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const [topicInput, setTopicInput] = useState('');
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [customCount, setCustomCount] = useState<string>('');
  const [guessInput, setGuessInput] = useState<string>('');
  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(QUESTION_DURATION);

  const rawState = room.gameState as Partial<ClosestGuessState> | undefined;
  const state: ClosestGuessState = rawState?.phase
    ? (rawState as ClosestGuessState)
    : DEFAULT_STATE;

  const players = Object.values(room.players || {}) as Array<{ uid: string; name: string }>;
  const currentQuestion = state.questions?.[state.currentIndex];
  const myGuess = state.answers?.[uid];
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

  // Yeni soruya geçince tahmin kutusunu temizle
  useEffect(() => {
    setGuessInput('');
  }, [state.currentIndex, state.phase === 'setup']);

  // --- ZAMANLAYICI & OTOMATİK AÇIKLAMA ---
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

  // --- FAZ DEĞİŞİMİ SES EFEKTLERİ ---
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'reveal' && state.phase === 'reveal' && canIAnswer) {
      const earned = state.roundPoints?.[uid] || 0;
      if (earned > 0) {
        sound.correct();
      } else {
        sound.wrong();
      }
    }

    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase]);

  // 1. Host: Sayısal soruları (+6 yedek) tek seferde üretir
  async function handleStartGame(overrideTopic?: string) {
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
      const systemPrompt = `Sen eğlenceli bir Türkçe sayısal tahmin yarışması sunucususun.
Verilen konu hakkında tam ${totalToFetch} adet, cevabı KESİN BİR TAM SAYI olan ilginç sorular üret (ör. çıkış yılı, uzunluk, yükseklik, kişi sayısı, bölüm sayısı, rekor vb.).
Sorunun içinde birimi açıkça belirt (ör. "kaç yılındadır?", "kaç metredir?").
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

      const result = await generateGameContent<{ questions: NumericQuestion[] }>(
        systemPrompt,
        `Konu: ${cleanTopic}`
      );

      if (!result.questions || result.questions.length === 0) {
        throw new Error('Sorular üretilemedi.');
      }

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
        roundPoints: {},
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

  // 2. Oyuncu: Sayısal tahminini gönderir (veya süre bitmeden günceller)
  async function handleSubmitGuess(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (state.phase !== 'question' || !canIAnswer) return;

    const parsed = Number(guessInput.replace(',', '.'));
    if (guessInput.trim() === '' || Number.isNaN(parsed)) return;

    sound.select();

    await updateGameState({
      ...state,
      answers: {
        ...state.answers,
        [uid]: {
          value: parsed,
          submittedAt: Date.now(),
        },
      },
    });
  }

  // 3. Host: En yakın + en hızlı kuralına göre puanları dağıtır
  async function handleReveal() {
    if (!isHost || !currentQuestion || state.phase !== 'question') return;

    const updatedScores = { ...state.scores };
    const roundPoints: Record<string, number> = {};

    const entries = Object.entries(state.answers || {}).map(([playerUid, guess]) => ({
      playerUid,
      value: guess.value,
      submittedAt: guess.submittedAt,
      diff: Math.abs(guess.value - currentQuestion.answer),
    }));

    if (entries.length > 0) {
      const minDiff = Math.min(...entries.map((e) => e.diff));
      const winners = entries
        .filter((e) => e.diff === minDiff)
        .sort((a, b) => a.submittedAt - b.submittedAt);

      if (minDiff === 0) {
        // Tam doğru bilenler: En hızlı 20, diğer tam bilenler 15
        winners.forEach((w, idx) => {
          const pts = idx === 0 ? 20 : 15;
          roundPoints[w.playerUid] = pts;
          updatedScores[w.playerUid] = (updatedScores[w.playerUid] || 0) + pts;
        });
      } else if (winners.length === 1) {
        // Tek en yakın kişi: 10 puan
        const w = winners[0];
        roundPoints[w.playerUid] = 10;
        updatedScores[w.playerUid] = (updatedScores[w.playerUid] || 0) + 10;
      } else {
        // Birden fazla aynı yakınlıkta kişi: En hızlı 15, diğerleri 10
        winners.forEach((w, idx) => {
          const pts = idx === 0 ? 15 : 10;
          roundPoints[w.playerUid] = pts;
          updatedScores[w.playerUid] = (updatedScores[w.playerUid] || 0) + pts;
        });
      }
    }

    await updateGameState({
      ...state,
      phase: 'reveal',
      roundPoints,
      scores: updatedScores,
      error: '',
    });
  }

  // 4. Host: Sonraki soru veya sınırsız uzatma turu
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
            roundPoints: {},
            error: '',
          });
          return;
        }

        // Yedekler bittiyse 3 yeni sayısal soru çek
        await updateGameState({
          ...state,
          phase: 'loading',
          tiedPlayerIds: leaderIds,
          error: '',
        });

        try {
          const askedQuestions = state.questions.map((q) => q.question).join(' | ');
          const systemPrompt = `Sen eğlenceli bir Türkçe sayısal tahmin yarışması sunucususun.
Eşitlik bozulmadı! Verilen konu hakkında tam 3 adet, öncekilerden tamamen farklı, cevabı KESİN BİR TAM SAYI olan uzatma sorusu üret.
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

          const result = await generateGameContent<{ questions: NumericQuestion[] }>(
            systemPrompt,
            `Konu: ${state.topic}\nDaha önce sorulanlar (bunları tekrar etme): ${askedQuestions}`
          );

          if (!result.questions || result.questions.length === 0) {
            throw new Error('Uzatma soruları üretilemedi.');
          }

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
            roundPoints: {},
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
      roundPoints: {},
      error: '',
    });
  }

  const sortedPlayers = [...players].sort(
    (a, b) => (state.scores?.[b.uid] || 0) - (state.scores?.[a.uid] || 0)
  );

  const TopStatusBar = (
    <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-800">
      <div className="flex items-center gap-2">
        <span className="text-xs uppercase tracking-wider text-slate-400">Puanın</span>
        <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 font-bold text-sm">
          {state.scores?.[uid] || 0}
        </span>
      </div>
      <button
        onClick={toggleMute}
        className="text-xs px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
      >
        {muted ? '🔇 Ses Kapalı' : '🔊 Ses Açık'}
      </button>
    </div>
  );

  // --- EKRAN 1: KONU VE SORU SAYISI SEÇİMİ ---
  if (state.phase === 'setup') {
    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-bold text-white">📏 Tam İsabet</h2>
          <button
            onClick={toggleMute}
            className="text-xs px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>

        {state.error && (
          <div className="p-3 bg-red-500/20 border border-red-500/50 rounded-xl text-red-200 text-sm">
            Hata: {state.error}
          </div>
        )}

        {isHost ? (
          <div className="space-y-4">
            <p className="text-slate-300 text-sm">
              Cevabı sayı olan sorular gelir. En yakın tahmin kazanır; eşitlikte hız konuşur, tam bilen 20 puanı kapar!
            </p>

            <input
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder="Örn: Sinema Tarihi, Coğrafya, Futbol, Teknoloji..."
              className="w-full p-3.5 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
            />

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider">
                Soru Sayısı
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[10, 15, 20].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => {
                      setQuestionCount(count);
                      setCustomCount('');
                      sound.select();
                    }}
                    className={`py-2.5 rounded-xl font-semibold text-sm border transition ${
                      !customCount && questionCount === count
                        ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg shadow-indigo-500/20'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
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
                  className={`py-2.5 px-2 rounded-xl text-center font-semibold text-sm border bg-slate-800 text-white focus:outline-none transition ${
                    customCount
                      ? 'border-indigo-500 ring-1 ring-indigo-500'
                      : 'border-slate-700 placeholder-slate-500'
                  }`}
                />
              </div>
            </div>

            <button
              onClick={() => handleStartGame()}
              disabled={!topicInput.trim()}
              className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.99] disabled:opacity-50 font-semibold text-white transition shadow-lg shadow-indigo-600/20"
            >
              Soruları Üret ve Başla
            </button>
          </div>
        ) : (
          <div className="py-8 text-center space-y-2">
            <div className="text-3xl animate-bounce">⏳</div>
            <p className="text-slate-400">Oda kurucusu konuyu seçiyor...</p>
          </div>
        )}
      </div>
    );
  }

  // --- EKRAN 2: YÜKLENİYOR ---
  if (state.phase === 'loading') {
    return (
      <div className="text-center py-14 space-y-4 animate-fade-in-up">
        <div className="text-5xl animate-bounce">{isTieBreaker ? '🔥' : '🤖'}</div>
        <p className="text-lg font-semibold text-white">
          {isTieBreaker
            ? 'Eşitlik bozulmadı! 3 yeni uzatma sorusu hazırlanıyor...'
            : `"${state.topic}" hakkında sayısal sorular hazırlanıyor...`}
        </p>
        <p className="text-sm text-slate-400">
          {isTieBreaker
            ? 'Tek bir kazanan çıkana kadar devam!'
            : 'Ana sorular + uzatma yedekleri tek pakette çekiliyor.'}
        </p>
      </div>
    );
  }

  // --- EKRAN 3 & 4: SORU VE CEVAP AÇIKLAMA ---
  if ((state.phase === 'question' || state.phase === 'reveal') && currentQuestion) {
    const progressPct = (timeLeft / QUESTION_DURATION) * 100;

    // Reveal ekranı için tahminleri yakınlığa ve hıza göre sırala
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
          <div className="p-3 rounded-xl bg-amber-500/20 border border-amber-500/50 text-amber-200 text-sm font-medium flex items-center justify-between animate-pop-in">
            <span>🔥 UZATMA TURU! Sadece eşit puandaki liderler yarışıyor.</span>
            {!canIAnswer && <span className="text-xs bg-slate-900/60 px-2 py-0.5 rounded">İzleyici</span>}
          </div>
        )}

        {state.error && (
          <div className="p-3 bg-red-500/20 border border-red-500/50 rounded-xl text-red-200 text-sm">
            {state.error}
          </div>
        )}

        {/* BAŞLIK & SAYAÇ */}
        <div className="space-y-2">
          <div className="flex justify-between items-center text-sm">
            <span className="font-semibold text-indigo-400 truncate max-w-[60%]">{state.topic}</span>
            <div className="flex items-center gap-3">
              <span className="text-slate-400">
                Soru {state.currentIndex + 1} / {state.roundEndIndex}
              </span>
              {state.phase === 'question' && (
                <span
                  className={`font-mono font-bold px-2.5 py-0.5 rounded-lg ${
                    timeLeft <= 5
                      ? 'bg-red-500/20 text-red-400 animate-pulse'
                      : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  ⏱ {timeLeft}s
                </span>
              )}
            </div>
          </div>

          {state.phase === 'question' && (
            <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ease-linear ${
                  timeLeft <= 5 ? 'bg-red-500' : 'bg-indigo-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>

        {/* SORU */}
        <h3 className="text-xl font-bold text-white leading-snug">{currentQuestion.question}</h3>

        {/* TAHMİN GİRİŞ ALANI (QUESTION FAZI) */}
        {state.phase === 'question' && (
          <form onSubmit={handleSubmitGuess} className="space-y-3">
            <div className="flex gap-2">
              <input
                type="number"
                step="any"
                value={guessInput}
                onChange={(e) => setGuessInput(e.target.value)}
                disabled={!canIAnswer}
                placeholder={
                  currentQuestion.unit
                    ? `Tahminini yaz (${currentQuestion.unit})...`
                    : 'Sayısal tahminini yaz...'
                }
                className="flex-1 p-4 rounded-xl bg-slate-800 border border-slate-700 text-white text-lg font-mono font-bold placeholder-slate-500 focus:outline-none focus:border-indigo-500 disabled:opacity-40"
              />
              <button
                type="submit"
                disabled={!canIAnswer || guessInput.trim() === ''}
                className="px-6 py-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] disabled:opacity-40 text-white font-semibold transition"
              >
                {myGuess ? 'Güncelle' : 'Gönder'}
              </button>
            </div>

            {myGuess && (
              <div className="text-xs text-emerald-400 flex items-center gap-1.5">
                <span>✅ Kaydedilen tahminin:</span>
                <span className="font-mono font-bold text-sm">
                  {myGuess.value.toLocaleString('tr-TR')} {currentQuestion.unit}
                </span>
                <span className="text-slate-500">(Değiştirirsen süre sıfırlanır)</span>
              </div>
            )}
          </form>
        )}

        {/* DOĞRU CEVAP VE TAHMİN SIRALAMASI (REVEAL FAZI) */}
        {state.phase === 'reveal' && (
          <div className="space-y-4 animate-fade-in-up">
            <div className="p-5 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-center space-y-1 animate-pop-in">
              <div className="text-xs uppercase tracking-wider text-emerald-300 font-semibold">
                Doğru Cevap
              </div>
              <div className="text-3xl font-extrabold font-mono text-white">
                {currentQuestion.answer.toLocaleString('tr-TR')}{' '}
                <span className="text-lg font-normal text-emerald-200">{currentQuestion.unit}</span>
              </div>
              <p className="text-sm text-slate-300 pt-1">💡 {currentQuestion.explanation}</p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Tur Tahminleri (En Yakından Uzağa)
              </div>
              {revealRows.map((row) => (
                <div
                  key={row.player.uid}
                  className={`flex justify-between items-center p-3 rounded-xl border text-sm ${
                    row.earned > 0
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-white'
                      : 'bg-slate-800/70 border-slate-700/70 text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{row.player.name}</span>
                    {row.guess ? (
                      <span className="font-mono text-indigo-300 font-bold">
                        {row.guess.value.toLocaleString('tr-TR')}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500 italic">Cevap yok</span>
                    )}
                    {row.guess && (
                      <span className="text-xs text-slate-400">
                        (Fark: {row.diff.toLocaleString('tr-TR')} • {row.sec.toFixed(1)}s)
                      </span>
                    )}
                  </div>
                  {row.earned > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-extrabold text-xs">
                      +{row.earned} puan
                    </span>
                  )}
                </div>
              ))}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Güncel Puan Durumu
              </div>
              <div className="flex flex-wrap gap-2">
                {sortedPlayers.map((p, i) => (
                  <div
                    key={p.uid}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs flex items-center gap-2"
                  >
                    <span className="text-slate-400">{i + 1}.</span>
                    <span className="font-medium text-white">{p.name}</span>
                    <span className="font-bold text-indigo-400">{state.scores?.[p.uid] || 0}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* KİMLER CEVAPLADI + HOST BUTONLARI */}
        <div className="pt-2 border-t border-slate-800/80 space-y-3">
          <div className="flex flex-wrap gap-2">
            {eligiblePlayers.map((p) => {
              const hasAnswered = state.answers?.[p.uid] !== undefined;
              return (
                <span
                  key={p.uid}
                  className={`text-xs px-2.5 py-1 rounded-full border transition ${
                    hasAnswered
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-800/70 border-slate-700 text-slate-400'
                  }`}
                >
                  {hasAnswered ? '✅' : '⏳'} {p.name}
                </span>
              );
            })}
          </div>

          <div className="flex justify-end">
            {isHost && state.phase === 'question' && (
              <button
                onClick={handleReveal}
                disabled={!allAnswered}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-semibold transition"
              >
                {allAnswered ? 'Cevabı Açıkla' : 'Herkesin Tahmini Bekleniyor...'}
              </button>
            )}

            {isHost && state.phase === 'reveal' && (
              <button
                onClick={handleNext}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-semibold transition shadow-lg shadow-indigo-600/20"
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

  // --- EKRAN 5: SKOR TABLOSU ---
  return (
    <div className="space-y-6 text-center animate-pop-in">
      <div className="space-y-1">
        <div className="text-5xl">🏆</div>
        <h2 className="text-2xl font-extrabold text-white">Oyun Bitti!</h2>
        <p className="text-slate-400 text-sm">Konu: {state.topic}</p>
      </div>

      <div className="space-y-2 text-left">
        {sortedPlayers.map((p, idx) => (
          <div
            key={p.uid}
            className={`flex justify-between items-center p-3.5 rounded-xl border ${
              idx === 0
                ? 'bg-amber-500/15 border-amber-500/40'
                : 'bg-slate-800 border-slate-700'
            }`}
          >
            <span className="font-semibold text-white">
              {idx === 0 ? '🥇 ' : idx === 1 ? '🥈 ' : idx === 2 ? '🥉 ' : `${idx + 1}. `}
              {p.name}
            </span>
            <span className="font-bold text-indigo-400">{state.scores?.[p.uid] || 0} puan</span>
          </div>
        ))}
      </div>

      {isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
          <button
            onClick={() => handleStartGame(state.topic)}
            className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition"
          >
            Aynı Konudan Devam
          </button>
          <button
            onClick={() => updateGameState(DEFAULT_STATE as unknown as Record<string, unknown>)}
            className="py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition"
          >
            Yeni Konu Seç
          </button>
          <button
            onClick={() => updateRoomStatus('LOBBY')}
            className="py-3 px-4 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-semibold text-sm transition"
          >
            Lobiye Dön
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-400">Oda kurucusunun yeni hamlesi bekleniyor...</p>
      )}
    </div>
  );
}