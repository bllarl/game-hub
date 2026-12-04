import { getRefereePersonaMeta } from '../referee';
import { sound } from '../sound';
import type { MatchSummaryState, RefereePersona } from '../types';

export interface SummaryPlayerInfo {
  uid: string;
  name: string;
  avatar?: string;
}

interface MatchSummaryCardProps {
  summary?: MatchSummaryState | null;
  persona?: RefereePersona;
  players: SummaryPlayerInfo[];
  isHost?: boolean;
  onRegenerate?: () => void;
}

export function MatchSummaryCard({
  summary,
  persona,
  players,
  isHost = false,
  onRegenerate,
}: MatchSummaryCardProps) {
  const effectivePersona = summary?.persona || persona || 'standard';
  const meta = getRefereePersonaMeta(effectivePersona);
  const playerMap = new Map(players.map((p) => [p.uid, p]));

  const isLoading = !summary || summary.status === 'loading';
  const hasContent =
    summary && summary.status === 'ready' && Boolean(summary.commentary);

  return (
    <section className="rounded-3xl overflow-hidden border border-zinc-200/90 dark:border-zinc-700/80 bg-zinc-50/90 dark:bg-[#18181b]/90 text-left shadow-sm animate-fade-in-up">
      <div className={`h-1.5 w-full bg-gradient-to-r ${meta.accentBar}`} />

      <div className="p-4 sm:p-5 space-y-4">
        {/* BAŞLIK & HAKEM ROZETİ */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-9 h-9 rounded-2xl bg-white dark:bg-[#27272a] border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-xl shadow-sm shrink-0">
              {meta.icon}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs sm:text-sm font-black text-zinc-900 dark:text-white truncate">
                  {meta.name} Yorumu
                </span>
                <span
                  className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}
                >
                  AI Maç Özeti
                </span>
              </div>
              <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                {meta.tagline}
              </p>
            </div>
          </div>

          {isHost && onRegenerate && !isLoading && (
            <button
              type="button"
              onClick={() => {
                sound.select();
                onRegenerate();
              }}
              title="Hakemden yeni bir yorum iste"
              className="shrink-0 px-3 py-1.5 rounded-full bg-zinc-200/85 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-[11px] font-extrabold transition bento-press cursor-pointer"
            >
              🔄 Yeniden Yorumla
            </button>
          )}
        </div>

        {/* YÜKLENİYOR İSKELETİ */}
        {isLoading && (
          <div className="space-y-3 relative overflow-hidden rounded-2xl p-4 bg-white/80 dark:bg-[#222227]/80 border border-zinc-200/80 dark:border-zinc-700/70">
            <div className="pointer-events-none absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/45 dark:via-white/10 to-transparent" />
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-600 dark:text-zinc-300">
              <span className="animate-bounce inline-block">{meta.icon}</span>
              <span>Hakem skorları inceliyor ve mini ünvanları dağıtıyor...</span>
            </div>
            <div className="space-y-2">
              <div className="h-3.5 w-11/12 rounded-full bg-zinc-200 dark:bg-zinc-700/80" />
              <div className="h-3.5 w-3/4 rounded-full bg-zinc-200/80 dark:bg-zinc-700/60" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div className="h-12 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/80" />
              <div className="h-12 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/80" />
            </div>
          </div>
        )}

        {/* HAZIR MAÇ YORUMU & MİNİ ÜNVANLAR */}
        {hasContent && (
          <>
            <div className="relative p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#222227] border border-zinc-200 dark:border-zinc-700/80 shadow-xs">
              <p className="text-sm sm:text-[15px] font-semibold leading-relaxed text-zinc-800 dark:text-zinc-100">
                “{summary.commentary}”
              </p>
            </div>

            {summary.titles.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  🏅 Günün Mini Ünvanları
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {summary.titles.map((award, idx) => {
                    const p = playerMap.get(award.uid);
                    const displayName = p?.name || 'Oyuncu';
                    const displayAvatar =
                      p?.avatar || (displayName.trim()?.[0] || '🎮').toUpperCase();

                    return (
                      <div
                        key={`${award.uid}-${idx}`}
                        style={{ animationDelay: `${idx * 45}ms` }}
                        className="animate-pop-in p-3 rounded-2xl bg-white/90 dark:bg-[#222227]/90 border border-zinc-200 dark:border-zinc-700/80 flex items-start gap-2.5 min-w-0"
                      >
                        <span className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-lg shrink-0">
                          {displayAvatar}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="text-xs font-extrabold text-zinc-900 dark:text-white truncate max-w-[120px]">
                              {displayName}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full border max-w-full ${meta.badgeClass}`}
                            >
                              <span className="shrink-0">{award.emoji || '🏅'}</span>
                              <span className="truncate">{award.title}</span>
                            </span>
                          </div>
                          {award.reason && (
                            <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 leading-snug">
                              {award.reason}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
