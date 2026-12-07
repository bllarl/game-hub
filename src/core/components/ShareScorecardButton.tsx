import { useEffect, useRef, useState } from 'react';
import {
  shareOrDownloadMatchCard,
  type ShareCardInput,
} from '../shareCard';
import { sound } from '../sound';

interface ShareScorecardButtonProps {
  cardInput: ShareCardInput;
  summaryLoading?: boolean;
  className?: string;
}

type FeedbackState =
  | { type: 'downloaded'; text: string }
  | { type: 'shared'; text: string }
  | { type: 'error'; text: string }
  | null;

export function ShareScorecardButton({
  cardInput,
  summaryLoading = false,
  className = '',
}: ShareScorecardButtonProps) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function showTransientFeedback(next: FeedbackState, durationMs = 3200) {
    if (timerRef.current) clearTimeout(timerRef.current);
    setFeedback(next);
    if (next) {
      timerRef.current = setTimeout(() => setFeedback(null), durationMs);
    }
  }

  async function handleShareClick() {
    if (busy) return;
    sound.select();
    setBusy(true);
    setFeedback(null);

    try {
      const result = await shareOrDownloadMatchCard(cardInput);
      if (result.outcome === 'downloaded') {
        sound.correct(1);
        showTransientFeedback({
          type: 'downloaded',
          text: 'Görsel indirildi!',
        });
      } else if (result.outcome === 'shared') {
        sound.correct(2);
        showTransientFeedback({
          type: 'shared',
          text: 'Skor kartı paylaşıldı!',
        });
      }
    } catch (err) {
      console.error('Scorecard share error:', err);
      sound.wrong();
      showTransientFeedback(
        {
          type: 'error',
          text: 'Görsel oluşturulamadı, tekrar dene.',
        },
        3600
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`flex flex-col items-center gap-2 ${className}`}>
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleShareClick()}
        className="w-full sm:w-auto min-w-0 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-amber-500 via-yellow-400 to-orange-500 hover:from-amber-400 hover:via-yellow-300 hover:to-orange-400 disabled:opacity-60 disabled:cursor-not-allowed text-zinc-950 font-display font-black text-sm tracking-wide shadow-[0_4px_0_#9a3412] bento-press transition cursor-pointer"
      >
        <span>{busy ? '⏳ Kart Hazırlanıyor...' : '📸 Skor Kartını Paylaş'}</span>
      </button>

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-extrabold border animate-pop-in ${
            feedback.type === 'error'
              ? 'bg-rose-100 dark:bg-rose-500/20 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-100 dark:bg-emerald-500/20 border-emerald-400/70 dark:border-emerald-400/45 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <span>{feedback.type === 'error' ? '⚠️' : '✓'}</span>
          <span>{feedback.text}</span>
        </div>
      )}

      {!feedback && summaryLoading && (
        <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
          Oyun değerlendirmesi hazırlanıyor — hazır olunca karta otomatik eklenir.
        </p>
      )}
    </div>
  );
}
