import { useEffect, useRef, useState } from 'react';
import { generateGameContent } from '../../core/ai';
import { buildDiversityPrompt, saveAskedQuestions } from '../../core/questionHistory';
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

const QUESTION_DURATION = 15; // 2 seçenekli olduğu için 15 sn tempolu olur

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

export function TrueOrBluff({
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

  // 1. Host: Gerçek ve Blöf ifadelerini (+6 yedek) tek seferde üretir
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
      const systemPrompt = `Sen eğlenceli bir "Gerçek mi, Blöf mü?" yarışması sunucususun.
Verilen konu hakkında tam ${totalToFetch} adet şaşırtıcı ifade üret.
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
      const result = await generateGameContent<{ items: BluffItem[] }>(
        systemPrompt,
        `Konu: ${cleanTopic}\n${diversityHint}`
      );

      if (!result.items || result.items.length === 0) {
        throw new Error('İfadeler üretilemedi.');
      }

      saveAskedQuestions(
        'true-or-bluff',
        cleanTopic,
        result.items.map((item) => item.statement)
      );

      const actualMainCount = Math.min(targetCount, result.items.length);
      const initialScores: Record<string, number> = {};
      players.forEach((p) => {
        initialScores[p.uid] = 0;
      });

      autoRevealedRef.current = -1;

      await updateGameState({
        phase: 'question',
        topic: cleanTopic,
        items: result.items,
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

  // 2. Oyuncu: Gerçek (true) veya Blöf (false) seçer
  async function handleSelectChoice(choice: boolean) {
    if (state.phase !== 'question' || !canIAnswer || myAnswer === choice) return;
    sound.select();

    await updateGameState({
      ...state,
      answers: {
        ...state.answers,
        [uid]: choice,
      },
    });
  }

  // 3. Host: Cevabı açıklar ve puanları günceller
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

  // 4. Host: Sonraki ifade veya sınırsız uzatma turu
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
Eşitlik bozulmadı! Verilen konu hakkında tam 3 adet, öncekilerden tamamen farklı, çok zorlayıcı ifade üret (karışık olarak gerçek ve blöf olsun).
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

          const result = await generateGameContent<{ items: BluffItem[] }>(
            systemPrompt,
            `Konu: ${state.topic}\nDaha önce sorulanlar (bunları tekrar etme): ${asked}`
          );

          if (!result.items || result.items.length === 0) {
            throw new Error('Uzatma ifadeleri üretilemedi.');
          }

          saveAskedQuestions(
            'true-or-bluff',
            state.topic,
            result.items.map((i) => i.statement)
          );

          const updatedItems = [...state.items, ...result.items];

          await updateGameState({
            ...state,
            phase: 'question',
            items: updatedItems,
            currentIndex: nextIndex,
            roundEndIndex: nextIndex + result.items.length,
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
          <h2 className="text-2xl font-bold text-white">🎭 Gerçek mi, Blöf mü?</h2>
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
              Yapay zeka şaşırtıcı bilgiler getirir. Hangisi gerçekten yaşanmış, hangisi ustaca bir blöf? 15 saniyede karar ver!
            </p>

            <input
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder="Örn: Uzay, İlginç Yasalar, Hayvanlar Alemi, Teknoloji..."
              className="w-full p-3.5 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition"
            />

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider">
                Tur Sayısı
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
              İfadeleri Üret ve Başla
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
        <div className="text-5xl animate-bounce">{isTieBreaker ? '🔥' : '🎭'}</div>
        <p className="text-lg font-semibold text-white">
          {isTieBreaker
            ? 'Eşitlik bozulmadı! 3 yeni uzatma turu hazırlanıyor...'
            : `"${state.topic}" hakkında gerçekler ve blöfler hazırlanıyor...`}
        </p>
        <p className="text-sm text-slate-400">
          {isTieBreaker
            ? 'Tek bir kazanan çıkana kadar devam!'
            : 'Bakalım hangisi uydurma, hangisi gerçek...'}
        </p>
      </div>
    );
  }

  // --- EKRAN 3 & 4: İFADE VE CEVAP AÇIKLAMA ---
  if ((state.phase === 'question' || state.phase === 'reveal') && currentItem) {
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

        {/* BAŞLIK & SAYAÇ */}
        <div className="space-y-2">
          <div className="flex justify-between items-center text-sm">
            <span className="font-semibold text-indigo-400 truncate max-w-[60%]">{state.topic}</span>
            <div className="flex items-center gap-3">
              <span className="text-slate-400">
                Tur {state.currentIndex + 1} / {state.roundEndIndex}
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

        {/* İFADE KARTI */}
        <div className="p-6 rounded-2xl bg-slate-800/70 border border-slate-700 text-center">
          <p className="text-xl font-bold text-white leading-relaxed">"{currentItem.statement}"</p>
        </div>

        {/* GERÇEK / BLÖF BUTONLARI */}
        <div className="grid grid-cols-2 gap-3">
          {[
            { value: true, label: 'GERÇEK', icon: '✅' },
            { value: false, label: 'BLÖF', icon: '🎭' },
          ].map((opt) => {
            let btnStyle =
              'bg-slate-800 border-slate-700 hover:border-indigo-500 text-slate-200 active:scale-[0.98]';

            if (state.phase === 'question' && myAnswer === opt.value) {
              btnStyle = opt.value
                ? 'bg-emerald-600/35 border-emerald-400 text-white ring-2 ring-emerald-500/40 scale-[1.02]'
                : 'bg-rose-600/35 border-rose-400 text-white ring-2 ring-rose-500/40 scale-[1.02]';
            } else if (state.phase === 'reveal') {
              if (opt.value === currentItem.isTrue) {
                btnStyle =
                  'bg-emerald-600/40 border-emerald-400 text-emerald-100 ring-2 ring-emerald-500/40 animate-pop-in';
              } else if (myAnswer === opt.value) {
                btnStyle = 'bg-red-600/35 border-red-400 text-red-100';
              } else {
                btnStyle = 'bg-slate-800/40 border-slate-800 text-slate-500';
              }
            }

            return (
              <button
                key={opt.label}
                onClick={() => handleSelectChoice(opt.value)}
                disabled={state.phase !== 'question' || !canIAnswer}
                className={`py-5 px-4 rounded-2xl border font-extrabold text-lg flex flex-col items-center justify-center gap-1 transition-all duration-200 ${btnStyle}`}
              >
                <span className="text-2xl">{opt.icon}</span>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* AÇIKLAMA & CANLI SKOR */}
        {state.phase === 'reveal' && (
          <div className="space-y-3 animate-fade-in-up">
            <div className="p-4 rounded-xl bg-slate-800/80 border border-slate-700 text-sm text-slate-200">
              <span
                className={`inline-block font-bold mr-2 px-2 py-0.5 rounded text-xs ${
                  currentItem.isTrue
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {currentItem.isTrue ? 'GERÇEK' : 'BLÖF'}
              </span>
              {currentItem.explanation}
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
                {allAnswered ? 'Cevabı Açıkla' : 'Herkesin Kararı Bekleniyor...'}
              </button>
            )}

            {isHost && state.phase === 'reveal' && (
              <button
                onClick={handleNext}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-semibold transition shadow-lg shadow-indigo-600/20"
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