import { useEffect, useRef, useState } from 'react';
import { generateGameContent } from '../../core/ai';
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
  tiedPlayerIds: string[]; // Boşsa normal tur, doluysa sadece bu oyuncular cevaplar
  error?: string;
}

const QUESTION_DURATION = 20; // saniye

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

  // 1. Host: Konuyu ve (seçilen + 6 uzatma) soruyu tek seferde üretir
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

      const result = await generateGameContent<{ questions: QuizQuestion[] }>(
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

  // 2. Oyuncu: Şık seçer veya süreden önce fikrini değiştirir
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

  // 3. Host: Cevabı açıklar ve puanları günceller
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

  // 4. Host: Sonraki soruya geçer veya Sınırsız Eşitlik Bozma (Uzatma) kontrolü yapar
  async function handleNext() {
    if (!isHost) return;

    const nextIndex = state.currentIndex + 1;

    // Turun sonuna geldiysek (normal tur veya 3 soruluk uzatma turu)
    if (nextIndex >= state.roundEndIndex) {
      const checkList = isTieBreaker
        ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
        : players;

      const maxScore = Math.max(...checkList.map((p) => state.scores?.[p.uid] || 0));
      const leaders = checkList.filter((p) => (state.scores?.[p.uid] || 0) === maxScore);

      // 1'den fazla lider varsa uzatma turu başlat
      if (leaders.length > 1) {
        const leaderIds = leaders.map((l) => l.uid);
        sound.tieBreaker();

        // Elimizde hâlâ kullanılmamış yedek soru varsa doğrudan onlardan 3 tane aç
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

        // Yedek sorular bittiyse AI'dan 3 yeni uzatma sorusu çek (eşitlik bozulana kadar tekrar eder)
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
          // Hata olursa oyunu sıfırlama, reveal ekranında tekrar denemeye izin ver
          await updateGameState({
            ...state,
            phase: 'reveal',
            error: `Uzatma soruları çekilemedi, tekrar dene: ${(err as Error).message}`,
          });
          return;
        }
      }

      // Tek kazanan çıktı -> Oyun Bitti
      await updateGameState({
        ...state,
        phase: 'finished',
      });
      return;
    }

    // Normal sonraki soru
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

  // --- ÜST KÜÇÜK BAR (SES & ANLIK PUAN) ---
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
          <h2 className="text-2xl font-bold text-white">🎯 Her Şeyden Quiz</h2>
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
              Konuyu yaz, soru sayısını seç; yapay zeka eşitlik bozma soruları dahil tüm paketi tek seferde hazırlasın.
            </p>

            <input
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder="Örn: 90'lar Türkçe Pop, Anime, İstanbul Trafiği..."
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
              onClick={() => handleStartQuiz()}
              disabled={!topicInput.trim()}
              className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.99] disabled:opacity-50 font-semibold text-white transition shadow-lg shadow-indigo-600/20"
            >
              Soruları Üret ve Başla
            </button>
          </div>
        ) : (
          <div className="py-8 text-center space-y-2">
            <div className="text-3xl animate-bounce">⏳</div>
            <p className="text-slate-400">Oda kurucusu quiz konusunu seçiyor...</p>
          </div>
        )}
      </div>
    );
  }

  // --- EKRAN 2: YÜKLENİYOR (NORMAL VEYA UZATMA PAKETİ) ---
  if (state.phase === 'loading') {
    return (
      <div className="text-center py-14 space-y-4 animate-fade-in-up">
        <div className="text-5xl animate-bounce">{isTieBreaker ? '🔥' : '🤖'}</div>
        <p className="text-lg font-semibold text-white">
          {isTieBreaker
            ? 'Eşitlik bozulmadı! 3 yeni uzatma sorusu hazırlanıyor...'
            : `"${state.topic}" hakkında sorular hazırlanıyor...`}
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

        <h3 className="text-xl font-bold text-white leading-snug">{currentQuestion.question}</h3>

        <div className="grid grid-cols-1 gap-3">
          {currentQuestion.options.map((opt, idx) => {
            let btnStyle =
              'bg-slate-800/90 border-slate-700 hover:border-indigo-500 hover:bg-slate-800 text-slate-200 active:scale-[0.99]';

            if (state.phase === 'question' && myAnswer === idx) {
              btnStyle =
                'bg-indigo-600/40 border-indigo-400 text-white ring-2 ring-indigo-500/40 scale-[1.01]';
            } else if (state.phase === 'reveal') {
              if (idx === currentQuestion.correctIndex) {
                btnStyle =
                  'bg-emerald-600/35 border-emerald-400 text-emerald-100 ring-2 ring-emerald-500/30 animate-pop-in';
              } else if (myAnswer === idx) {
                btnStyle = 'bg-red-600/35 border-red-400 text-red-100';
              } else {
                btnStyle = 'bg-slate-800/40 border-slate-800 text-slate-500';
              }
            }

            return (
              <button
                key={idx}
                onClick={() => handleSelectOption(idx)}
                disabled={state.phase !== 'question' || !canIAnswer}
                className={`p-4 rounded-xl border text-left font-medium transition-all duration-200 ${btnStyle}`}
              >
                {opt}
              </button>
            );
          })}
        </div>

        {state.phase === 'reveal' && (
          <div className="space-y-3 animate-fade-in-up">
            <div className="p-4 rounded-xl bg-slate-800/80 border border-slate-700 text-sm text-slate-200">
              💡 {currentQuestion.explanation}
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
                {allAnswered ? 'Cevabı Açıkla' : 'Herkesin Cevaplaması Bekleniyor...'}
              </button>
            )}

            {isHost && state.phase === 'reveal' && (
              <button
                onClick={handleNext}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-semibold transition shadow-lg shadow-indigo-600/20"
              >
                {state.currentIndex + 1 >= state.roundEndIndex ? 'Sonuçları Kontrol Et →' : 'Sonraki Soru →'}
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
            onClick={() => handleStartQuiz(state.topic)}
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