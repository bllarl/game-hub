import { useState } from 'react';
import { generateGameContent } from '../../core/ai';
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
  currentIndex: number;
  answers: Record<string, number>;
  scores: Record<string, number>;
  error?: string;
}

const DEFAULT_STATE: QuizState = {
  phase: 'setup',
  topic: '',
  questions: [],
  currentIndex: 0,
  answers: {},
  scores: {},
};

export function EverythingQuiz({
  room,
  uid,
  isHost,
  updateGameState,
  updateRoomStatus,
}: GameComponentProps) {
  const [topicInput, setTopicInput] = useState('');
  const [questionCount, setQuestionCount] = useState<number>(5);

  const rawState = room.gameState as Partial<QuizState> | undefined;
  const state: QuizState = rawState?.phase ? (rawState as QuizState) : DEFAULT_STATE;

  const players = Object.values(room.players || {}) as Array<{ uid: string; name: string }>;
  const currentQuestion = state.questions?.[state.currentIndex];
  const myAnswer = state.answers?.[uid];

  // 1. Host: Konuyu ve soru sayısını alıp Gemini'den tek seferde soruları üretir
  async function handleStartQuiz() {
    const cleanTopic = topicInput.trim();
    if (!cleanTopic || !isHost) return;

    await updateGameState({
      ...DEFAULT_STATE,
      phase: 'loading',
      topic: cleanTopic,
    });

    try {
      const systemPrompt = `Sen eğlenceli bir Türkçe bilgi yarışması sunucususun.
Verilen konu hakkında tam ${questionCount} adet, 4 şıklı, orta zorlukta ve ilginç soru üret.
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

      const initialScores: Record<string, number> = {};
      players.forEach((p) => {
        initialScores[p.uid] = 0;
      });

      await updateGameState({
        phase: 'question',
        topic: cleanTopic,
        questions: result.questions,
        currentIndex: 0,
        answers: {},
        scores: initialScores,
      });
    } catch (err) {
      await updateGameState({
        ...DEFAULT_STATE,
        phase: 'setup',
        error: (err as Error).message,
      });
    }
  }

  // 2. Oyuncu: Şık seçer
  async function handleSelectOption(optionIndex: number) {
    if (state.phase !== 'question' || myAnswer !== undefined) return;

    await updateGameState({
      ...state,
      answers: {
        ...state.answers,
        [uid]: optionIndex,
      },
    });
  }

  // 3. Host: Cevabı açıklar ve puanları hesaplar
  async function handleReveal() {
    if (!isHost || !currentQuestion) return;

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
    });
  }

  // 4. Host: Sonraki soruya geçer veya oyunu bitirir
  async function handleNext() {
    if (!isHost) return;

    const nextIndex = state.currentIndex + 1;
    if (nextIndex >= state.questions.length) {
      await updateGameState({
        ...state,
        phase: 'finished',
      });
    } else {
      await updateGameState({
        ...state,
        phase: 'question',
        currentIndex: nextIndex,
        answers: {},
      });
    }
  }

  // --- EKRAN 1: KONU VE SORU SAYISI SEÇİMİ ---
  if (state.phase === 'setup') {
    return (
      <div className="space-y-5">
        <h2 className="text-2xl font-bold text-white">🎯 Her Şeyden Quiz</h2>

        {state.error && (
          <div className="p-3 bg-red-500/20 border border-red-500/50 rounded-xl text-red-200 text-sm">
            Hata: {state.error}
          </div>
        )}

        {isHost ? (
          <div className="space-y-4">
            <p className="text-slate-300 text-sm">
              Aklına gelen herhangi bir konuyu yaz; yapay zeka anında soruları hazırlasın.
            </p>

            <input
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder="Örn: 90'lar Türkçe Pop, Anime, İstanbul Trafiği..."
              className="w-full p-3.5 rounded-xl bg-slate-800 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-400 uppercase tracking-wider">
                Soru Sayısı
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[3, 5, 10].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setQuestionCount(count)}
                    className={`py-2.5 rounded-xl font-semibold text-sm border transition ${
                      questionCount === count
                        ? 'bg-indigo-600 border-indigo-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {count} Soru
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handleStartQuiz}
              disabled={!topicInput.trim()}
              className="w-full py-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 font-semibold text-white transition"
            >
              Soruları Üret ve Başla
            </button>
          </div>
        ) : (
          <p className="text-slate-400 animate-pulse">
            Oda kurucusu quiz konusunu seçiyor...
          </p>
        )}
      </div>
    );
  }

  // --- EKRAN 2: YÜKLENİYOR ---
  if (state.phase === 'loading') {
    return (
      <div className="text-center py-12 space-y-3">
        <div className="text-4xl animate-bounce">🤖</div>
        <p className="text-lg font-medium text-white">
          "{state.topic}" hakkında sorular hazırlanıyor...
        </p>
        <p className="text-sm text-slate-400">Bu işlem birkaç saniye sürebilir.</p>
      </div>
    );
  }

  // --- EKRAN 3 & 4: SORU VE CEVAP AÇIKLAMA ---
  if ((state.phase === 'question' || state.phase === 'reveal') && currentQuestion) {
    const answeredCount = Object.keys(state.answers || {}).length;

    return (
      <div className="space-y-5">
        <div className="flex justify-between items-center text-sm text-slate-400">
          <span className="font-medium text-indigo-400">{state.topic}</span>
          <span>
            Soru {state.currentIndex + 1} / {state.questions.length}
          </span>
        </div>

        <h3 className="text-xl font-bold text-white leading-snug">
          {currentQuestion.question}
        </h3>

        <div className="grid grid-cols-1 gap-3">
          {currentQuestion.options.map((opt, idx) => {
            let btnStyle = 'bg-slate-800 border-slate-700 hover:border-indigo-500 text-slate-200';

            if (state.phase === 'question' && myAnswer === idx) {
              btnStyle = 'bg-indigo-600/40 border-indigo-400 text-white';
            } else if (state.phase === 'reveal') {
              if (idx === currentQuestion.correctIndex) {
                btnStyle = 'bg-emerald-600/40 border-emerald-400 text-emerald-100';
              } else if (myAnswer === idx) {
                btnStyle = 'bg-red-600/40 border-red-400 text-red-100';
              } else {
                btnStyle = 'bg-slate-800/50 border-slate-800 text-slate-500';
              }
            }

            return (
              <button
                key={idx}
                onClick={() => handleSelectOption(idx)}
                disabled={state.phase !== 'question' || myAnswer !== undefined}
                className={`p-4 rounded-xl border text-left font-medium transition ${btnStyle}`}
              >
                {opt}
              </button>
            );
          })}
        </div>

        {state.phase === 'reveal' && (
          <div className="p-4 rounded-xl bg-slate-800/80 border border-slate-700 text-sm text-slate-300">
            💡 {currentQuestion.explanation}
          </div>
        )}

        <div className="flex justify-between items-center pt-2">
          <span className="text-sm text-slate-400">
            Cevaplayanlar: {answeredCount} / {players.length}
          </span>

          {isHost && state.phase === 'question' && (
            <button
              onClick={handleReveal}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold transition"
            >
              Cevabı Açıkla
            </button>
          )}

          {isHost && state.phase === 'reveal' && (
            <button
              onClick={handleNext}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition"
            >
              {state.currentIndex + 1 >= state.questions.length ? 'Sonuçları Gör' : 'Sonraki Soru →'}
            </button>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 5: SKOR TABLOSU ---
  const sortedPlayers = [...players].sort(
    (a, b) => (state.scores?.[b.uid] || 0) - (state.scores?.[a.uid] || 0)
  );

  return (
    <div className="space-y-5 text-center">
      <h2 className="text-2xl font-bold text-white">🏆 Oyun Bitti!</h2>
      <p className="text-slate-400 text-sm">Konu: {state.topic}</p>

      <div className="space-y-2 text-left">
        {sortedPlayers.map((p, idx) => (
          <div
            key={p.uid}
            className="flex justify-between items-center p-3.5 rounded-xl bg-slate-800 border border-slate-700"
          >
            <span className="font-medium text-white">
              {idx === 0 ? '🥇 ' : idx === 1 ? '🥈 ' : idx === 2 ? '🥉 ' : `${idx + 1}. `}
              {p.name}
            </span>
            <span className="font-bold text-indigo-400">{state.scores?.[p.uid] || 0} puan</span>
          </div>
        ))}
      </div>

      {isHost && (
        <div className="flex gap-3 pt-2">
          <button
            onClick={() => updateGameState(DEFAULT_STATE as unknown as Record<string, unknown>)}
            className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition"
          >
            Yeni Konuyla Oyna
          </button>
          <button
            onClick={() => updateRoomStatus('LOBBY')}
            className="flex-1 py-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-semibold transition"
          >
            Lobiye Dön
          </button>
        </div>
      )}
    </div>
  );
}