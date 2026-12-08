import { useEffect, useRef, useState } from 'react';
import { addDoc, collection } from 'firebase/firestore';
import {
  detectFeedbackPlatform,
  detectIsStandalonePwa,
  submitFeedbackReport,
  type FeedbackLocation,
  type GameIdeaSummary,
  type IdeaChatMessage,
} from '../feedback';
import { db, ensureAuth, getApiAuthHeaders } from '../firebase';
import { sound } from '../sound';

export interface GameIdeaWorkshopContext {
  appVersion: string;
  location: FeedbackLocation;
  roomCode?: string;
  activeGameId?: string;
  gamePhase?: string;
  playerRole: string;
  senderName: string;
  senderUid?: string;
}

interface GameIdeaWorkshopProps {
  autoContext: GameIdeaWorkshopContext;
  onClose: () => void;
  onSubmitted?: (toastMessage: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

const DAILY_LIMIT = 2;
const MAX_CHAR_LIMIT = 1200;

const STARTER_PROMPTS = [
  'Herkese gizli bir kelime verilsin, yakalanmadan cümle içinde kullansın',
  'Müzik veya film repliklerinden tahmin yarışı olsun',
  'Bir kişi casus olsun, diğerleri aynı mekânda rol yapsın',
];

function getTodayStorageKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `gamehub_ideas_sent_${y}-${m}-${d}`;
}

function getTodaySentCount(): number {
  try {
    return Number(localStorage.getItem(getTodayStorageKey()) || '0');
  } catch {
    return 0;
  }
}

function incrementTodaySentCount(): void {
  try {
    const next = getTodaySentCount() + 1;
    localStorage.setItem(getTodayStorageKey(), String(next));
  } catch {
    // ignore
  }
}

export function GameIdeaWorkshop({
  autoContext,
  onClose,
  onSubmitted,
  onBusyChange,
}: GameIdeaWorkshopProps) {
  const [messages, setMessages] = useState<IdeaChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [summary, setSummary] = useState<GameIdeaSummary | null>(null);
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const savedToFirestoreRef = useRef(false);

  const senderName = autoContext.senderName || 'Oyuncu';
  const roomCode = autoContext.roomCode || '';
  const userTurnCount = messages.filter((m) => m.role === 'user').length;
  const remainingQuota = Math.max(0, DAILY_LIMIT - getTodaySentCount());

  useEffect(() => {
    onBusyChange?.(sending);
  }, [sending, onBusyChange]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, summary, thinking]);

  async function requestBrainstorm(
    nextMessages: IdeaChatMessage[],
    forceSummary = false
  ) {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    setThinking(true);
    setErrorMsg(null);

    try {
      const headers = await getApiAuthHeaders();
      const res = await fetch('/api/brainstorm-game', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          messages: nextMessages,
          forceSummary,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error('Fikir atölyesine şu an ulaşılamadı.');
      }

      const data = (await res.json()) as {
        stage?: 'questioning' | 'summary';
        reply?: string;
        summary?: Partial<GameIdeaSummary> | null;
      };

      if (controller.signal.aborted) return;

      const normalizedSummary: GameIdeaSummary | null =
        data.summary &&
        typeof data.summary.title === 'string' &&
        data.summary.title.trim()
          ? {
              title: data.summary.title.trim(),
              tagline:
                typeof data.summary.tagline === 'string'
                  ? data.summary.tagline
                  : '',
              concept:
                typeof data.summary.concept === 'string'
                  ? data.summary.concept
                  : '',
              howToPlay: Array.isArray(data.summary.howToPlay)
                ? data.summary.howToPlay.filter(
                    (s): s is string =>
                      typeof s === 'string' && Boolean(s.trim())
                  )
                : [],
              playersAndDuration:
                typeof data.summary.playersAndDuration === 'string'
                  ? data.summary.playersAndDuration
                  : '2–8 oyuncu • ~5 dk',
              aiFeasibility:
                typeof data.summary.aiFeasibility === 'string'
                  ? data.summary.aiFeasibility
                  : '',
            }
          : null;

      const aiReply =
        data.reply ||
        (normalizedSummary
          ? 'Fikrini harika bir oyun konseptine dönüştürdüm! Aşağıdaki özeti onaylarsan doğrudan geliştiriciye ileteceğim. Okey misin?'
          : 'Fikrini çok sevdim! Netleştirmek için birkaç küçük detaya bakalım.');

      setMessages((prev) => [...prev, { role: 'assistant', content: aiReply }]);

      if (normalizedSummary) {
        savedToFirestoreRef.current = false;
        setSummary(normalizedSummary);
        sound.correct(1);
      } else {
        sound.select();
      }
    } catch {
      if (!controller.signal.aborted) {
        setErrorMsg(
          'Bağlantıda kısa bir sorun oldu, mesajını tekrar gönderebilirsin.'
        );
      }
    } finally {
      clearTimeout(timeoutId);
      if (!controller.signal.aborted) {
        setThinking(false);
      }
    }
  }

  async function handleSendMessage(e?: React.FormEvent, overrideText?: string) {
    if (e) e.preventDefault();
    const text = (overrideText ?? input).trim();
    if (!text || thinking || sending || submitted) return;

    if (remainingQuota <= 0) {
      setErrorMsg(
        'Bugünlük fikir gönderme limitine (2/2) ulaştın. Yarın tekrar gönderebilirsin!'
      );
      return;
    }

    sound.select();
    const updatedMessages: IdeaChatMessage[] = [
      ...messages,
      { role: 'user', content: text.slice(0, MAX_CHAR_LIMIT) },
    ];
    setMessages(updatedMessages);
    setInput('');
    setSummary(null);

    await requestBrainstorm(updatedMessages, false);
  }

  async function handleSummarizeNow() {
    if (messages.length === 0 || thinking || sending || submitted) return;
    sound.select();
    await requestBrainstorm(messages, true);
  }

  async function handleApproveAndSend() {
    if (!summary || sending || submitted) return;

    if (remainingQuota <= 0) {
      setErrorMsg('Bugünlük fikir gönderme limitine (2/2) ulaştın.');
      return;
    }

    setSending(true);
    setErrorMsg(null);
    sound.select();

    try {
      const user = await ensureAuth();
      const effectiveUid = user.uid;

      // 1. Birleşik gelen kutusuna (feedback_reports, type: 'idea' + yapılandırılmış özet + sohbet dökümü) kaydet
      //    Kurallar henüz yayınlanmadıysa eski game_ideas koleksiyonuna sessizce düş
      let firestoreSaved = savedToFirestoreRef.current;
      if (!firestoreSaved) {
        try {
          await submitFeedbackReport({
            type: 'idea',
            gameId: 'general',
            title: summary.title,
            description:
              summary.concept ||
              summary.tagline ||
              summary.title,
            ideaSummary: summary,
            transcript: messages,
            skipCooldown: true,
            context: {
              appVersion: autoContext.appVersion,
              screen: `${window.innerWidth}x${window.innerHeight}`,
              platform: detectFeedbackPlatform(),
              isStandalonePwa: detectIsStandalonePwa(),
              location: autoContext.location,
              roomCode: autoContext.roomCode,
              activeGameId: autoContext.activeGameId,
              gamePhase: autoContext.gamePhase,
              playerRole: autoContext.playerRole,
              senderUid: effectiveUid,
              senderName,
            },
          });
          savedToFirestoreRef.current = true;
          firestoreSaved = true;
        } catch {
          try {
            await addDoc(collection(db, 'game_ideas'), {
              senderName,
              senderUid: effectiveUid,
              roomCode,
              summary,
              transcript: messages,
              status: 'new',
              createdAt: Date.now(),
              createdAtIso: new Date().toISOString(),
            });
            savedToFirestoreRef.current = true;
            firestoreSaved = true;
          } catch {
            // Firestore kuralı izin vermiyorsa mail adımını dene
          }
        }
      }

      // 2. Resend üzerinden geliştiriciye mail gönder (eski gönderim mekanizması korunur)
      let emailSent = false;
      try {
        const headers = await getApiAuthHeaders();
        const res = await fetch('/api/submit-game-idea', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            senderName,
            senderUid: effectiveUid,
            roomCode,
            summary,
            transcript: messages,
          }),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            emailSent?: boolean;
          };
          emailSent = Boolean(data.emailSent);
        }
      } catch {
        // Mail başarısız olursa firestoreSaved kontrolüne düş
      }

      if (!firestoreSaved && !emailSent) {
        throw new Error('Fikir kaydedilemedi.');
      }

      incrementTodaySentCount();
      sound.correct(3);
      setSubmitted(true);
      onSubmitted?.(`💡 "${summary.title}" oyun fikrin geliştiriciye iletildi!`);
    } catch {
      setErrorMsg('Fikir gönderilirken bir hata oluştu. Tekrar dene.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Atölye Alt Şeridi: Günlük Hak & Durum */}
      <div className="shrink-0 px-4 sm:px-5 py-2 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-gradient-to-r from-indigo-500/8 via-violet-500/8 to-amber-500/8 flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 truncate">
          💡 Aklındaki Oyunu Tasarla
        </span>
        <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 shrink-0">
          Günlük hak: {remainingQuota}/{DAILY_LIMIT}
        </span>
      </div>

      {/* Kaydırılabilir Sohbet Gövdesi */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
        {submitted ? (
          <div className="py-8 px-4 text-center space-y-4 animate-pop-in">
            <div className="w-16 h-16 mx-auto rounded-3xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-4xl">
              🚀
            </div>
            <div className="space-y-1.5">
              <h3 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white">
                Fikrin Geliştiriciye İletildi!
              </h3>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 max-w-md mx-auto">
                <b>{summary?.title}</b> önerin inceleme listesine eklendi. Uygun görülürse bir sonraki güncellemelerde Oyun Vitrini&apos;nde yerini alacak!
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                sound.select();
                onClose();
              }}
              className="px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-display font-extrabold text-sm shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
            >
              Vitrine Dön
            </button>
          </div>
        ) : (
          <>
            {/* İlk Karşılama & Hızlı Örnekler */}
            {messages.length === 0 && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#22222b] border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
                  👋 Selam <b>{senderName}</b>! Arkadaşlarla oynasak efsane olur dediğin bir oyun fikri mi var? Aklındakini kısaca anlat, birkaç soruyla birlikte şekillendirelim; <b>&ldquo;Okey&rdquo;</b> dediğin anda doğrudan bize ulaşsın.
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    İlham almak için dokun:
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {STARTER_PROMPTS.map((sample, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          setInput(sample);
                          sound.select();
                        }}
                        className="text-left text-xs font-semibold px-3.5 py-2 rounded-xl bg-indigo-500/8 hover:bg-indigo-500/15 border border-indigo-400/25 text-indigo-800 dark:text-indigo-200 transition cursor-pointer"
                      >
                        ✨ “{sample}”
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Sohbet Mesajları */}
            {messages.length > 0 && (
              <div className="space-y-2.5">
                {messages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  return (
                    <div
                      key={idx}
                      className={`flex ${isUser ? 'justify-end' : 'justify-start'} animate-fade-in-up`}
                    >
                      <div
                        className={`max-w-[86%] px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm leading-relaxed whitespace-pre-line break-words ${
                          isUser
                            ? 'bg-indigo-600 text-white font-semibold rounded-br-sm'
                            : 'bg-zinc-100 dark:bg-[#24242e] border border-zinc-200 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200 rounded-bl-sm'
                        }`}
                      >
                        {!isUser && (
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 mb-1">
                            💡 Oyun Tasarımcısı
                          </div>
                        )}
                        {msg.content}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Düşünüyor Göstergesi */}
            {thinking && (
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-600 dark:text-indigo-300 px-3 py-2 rounded-2xl bg-indigo-500/10 border border-indigo-400/30 w-fit animate-pulse">
                <span>💡</span>
                <span>Fikrine göz atılıyor...</span>
              </div>
            )}

            {/* NETLEŞTİRİLMİŞ ÖZET & ONAY KARTI */}
            {summary && !thinking && (
              <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-emerald-500/10 via-indigo-500/10 to-amber-500/10 border-2 border-emerald-500/45 space-y-3.5 animate-pop-in">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                      ✓ Tasarım Özeti Hazır
                    </span>
                    <h3 className="text-lg sm:text-xl font-black text-zinc-900 dark:text-white mt-1">
                      {summary.title}
                    </h3>
                    {summary.tagline && (
                      <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                        {summary.tagline}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/80 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300">
                    {summary.playersAndDuration}
                  </span>
                </div>

                <p className="text-xs sm:text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                  {summary.concept}
                </p>

                {Array.isArray(summary.howToPlay) && summary.howToPlay.length > 0 && (
                  <div className="space-y-1.5 p-3 rounded-2xl bg-white/75 dark:bg-zinc-900/75 border border-zinc-200/80 dark:border-zinc-800">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Nasıl Oynanır?
                    </div>
                    <ol className="list-decimal list-inside space-y-1 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                      {summary.howToPlay.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {summary.aiFeasibility && (
                  <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    ⚙️ Teknik Not: {summary.aiFeasibility}
                  </div>
                )}

                <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void handleApproveAndSend()}
                    className="flex-1 py-3 px-5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-display font-extrabold text-xs sm:text-sm shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
                  >
                    {sending ? 'Gönderiliyor...' : '✅ Okey, Geliştiriciye Gönder!'}
                  </button>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold">
                ⚠️ {errorMsg}
              </div>
            )}

            <div ref={chatEndRef} />
          </>
        )}
      </div>

      {/* Alt Sabit Mesaj Yazma Çubuğu */}
      {!submitted && (
        <form
          onSubmit={(e) => void handleSendMessage(e)}
          className="shrink-0 p-3.5 sm:p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/95 dark:bg-[#121218] space-y-2"
        >
          {userTurnCount >= 1 && !summary && !thinking && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Detaylar tamamsa hemen özet çıkarabilirsin:
              </span>
              <button
                type="button"
                onClick={() => void handleSummarizeNow()}
                className="text-[11px] font-extrabold px-3 py-1 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-800 dark:text-amber-200 transition cursor-pointer"
              >
                ✨ Konuyu Netleştir &amp; Özetle
              </button>
            </div>
          )}

          <div className="flex items-end gap-2">
            <div className="relative flex-1 min-w-0">
              <textarea
                rows={2}
                maxLength={MAX_CHAR_LIMIT}
                disabled={thinking || sending || remainingQuota <= 0}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
                placeholder={
                  summary
                    ? 'Özet üzerinde değiştirmek istediğin bir şey varsa yaz...'
                    : userTurnCount === 0
                    ? 'Aklındaki oyun fikrini, kurallarını ve nasıl kazanıldığını anlat...'
                    : 'Soruları yanıtla veya eklemek istediğini yaz...'
                }
                className="w-full px-3.5 py-2.5 pb-6 rounded-2xl bg-white dark:bg-[#1e1e26] border border-zinc-300 dark:border-zinc-700 text-xs sm:text-sm font-medium text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-indigo-500 resize-none disabled:opacity-50"
              />
              <span className="pointer-events-none absolute bottom-2 right-3 text-[10px] font-mono font-semibold text-zinc-400 dark:text-zinc-500">
                {input.length}/{MAX_CHAR_LIMIT}
              </span>
            </div>
            <button
              type="submit"
              disabled={!input.trim() || thinking || sending || remainingQuota <= 0}
              className="px-4 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-display font-extrabold text-xs sm:text-sm shadow-[0_3px_0_#312e81] bento-press transition cursor-pointer shrink-0"
            >
              Gönder →
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
