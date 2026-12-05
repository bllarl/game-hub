import { useEffect, useState } from 'react';
import { sortMarathonTotals } from '../marathon';
import { sound } from '../sound';
import type { MarathonState } from '../types';

interface MarathonProgressBarProps {
  marathon: MarathonState;
  isHost: boolean;
  onSkipGame: () => void;
  onFinishEarly: () => void;
}

export function MarathonProgressBar({
  marathon,
  isHost,
  onSkipGame,
  onFinishEarly,
}: MarathonProgressBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'skip' | 'finish' | null>(null);

  useEffect(() => {
    setMenuOpen(false);
    setConfirmAction(null);
  }, [marathon.currentIndex, marathon.id]);

  const queue = Array.isArray(marathon.queue) ? marathon.queue : [];
  const results = Array.isArray(marathon.results) ? marathon.results : [];
  const totalGames = Math.max(1, queue.length);
  const currentNum = Math.min(marathon.currentIndex + 1, totalGames);
  const standings = sortMarathonTotals(marathon.totals || {});
  const leader = standings[0];

  function handleConfirm() {
    if (confirmAction === 'skip') {
      sound.swoosh();
      onSkipGame();
    } else if (confirmAction === 'finish') {
      sound.swoosh();
      onFinishEarly();
    }
    setConfirmAction(null);
    setMenuOpen(false);
  }

  return (
    <div className="rounded-2xl bg-white/90 dark:bg-zinc-900/90 border border-amber-400/45 dark:border-amber-500/35 backdrop-blur-md shadow-sm px-3.5 py-2.5 space-y-2 animate-fade-in-up">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/45 text-amber-800 dark:text-amber-300 text-[11px] font-black shrink-0">
            🏆 Maraton {currentNum}/{totalGames}
          </span>

          {/* İLERLEME NOKTALARI */}
          <div className="flex items-center gap-1" aria-label={`Oyun ${currentNum} / ${totalGames}`}>
            {marathon.queue.map((gameId, idx) => {
              const done = idx < marathon.currentIndex;
              const active = idx === marathon.currentIndex;
              return (
                <span
                  key={`${gameId}-${idx}`}
                  className={`h-2 rounded-full transition-all ${
                    active
                      ? 'w-5 bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.65)]'
                      : done
                      ? 'w-2 bg-emerald-500'
                      : 'w-2 bg-zinc-300 dark:bg-zinc-700'
                  }`}
                />
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {leader && leader.totalPoints > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200">
              <span>👑</span>
              <span className="truncate max-w-[90px] sm:max-w-[130px]">{leader.name}</span>
              <span className="font-mono text-amber-700 dark:text-amber-300">
                {leader.totalPoints} MP
              </span>
            </span>
          )}

          {isHost && (
            <button
              type="button"
              onClick={() => {
                sound.select();
                setConfirmAction(null);
                setMenuOpen((prev) => !prev);
              }}
              className="text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 transition cursor-pointer"
            >
              {menuOpen ? 'Kapat ✕' : '⚙️ Yönet'}
            </button>
          )}
        </div>
      </div>

      {isHost && menuOpen && (
        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          {confirmAction ? (
            <>
              <span className="font-bold text-rose-700 dark:text-rose-300">
                {confirmAction === 'skip'
                  ? 'Bu oyun puanlanmadan atlanacak. Emin misin?'
                  : results.length > 0
                  ? 'Maraton mevcut puanlarla podyuma giderek bitecek. Emin misin?'
                  : 'Maraton iptal edilip lobiye dönülecek. Emin misin?'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="px-3 py-1 rounded-full bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-100 font-bold cursor-pointer"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-extrabold cursor-pointer"
                >
                  Onayla
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="text-zinc-500 dark:text-zinc-400 font-semibold">
                Maraton Kontrolleri
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setConfirmAction('skip');
                  }}
                  className="px-3 py-1 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-800 dark:text-amber-200 font-extrabold cursor-pointer"
                >
                  ⏭️ Bu Oyunu Atla
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setConfirmAction('finish');
                  }}
                  className="px-3 py-1 rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/45 text-rose-700 dark:text-rose-300 font-extrabold cursor-pointer"
                >
                  🏁 Maratonu Bitir
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
