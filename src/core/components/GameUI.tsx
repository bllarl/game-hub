import { useContext, useEffect, useRef, useState } from 'react';
import { MatchSummaryContext } from '../matchSummaryContext';
import type { ShareCardInput } from '../shareCard';
import { sound } from '../sound';
import type { GameOutcome } from '../types';
import { useAppConfig } from '../useAppConfig';
import { MatchSummaryCard } from './MatchSummaryCard';
import { ShareScorecardButton } from './ShareScorecardButton';

type AccentTheme = 'indigo' | 'emerald' | 'amber' | 'teal' | 'rose' | 'violet';

const BADGE_STYLES: Record<AccentTheme, string> = {
  indigo:
    'bg-indigo-100 dark:bg-indigo-500/20 border-indigo-300 dark:border-indigo-400/35 text-indigo-800 dark:text-indigo-200',
  emerald:
    'bg-emerald-100 dark:bg-emerald-500/20 border-emerald-300 dark:border-emerald-400/35 text-emerald-800 dark:text-emerald-200',
  amber:
    'bg-amber-100 dark:bg-amber-500/20 border-amber-300 dark:border-amber-400/35 text-amber-900 dark:text-amber-200',
  teal:
    'bg-teal-100 dark:bg-teal-500/20 border-teal-300 dark:border-teal-400/35 text-teal-900 dark:text-teal-200',
  rose:
    'bg-rose-100 dark:bg-rose-500/20 border-rose-300 dark:border-rose-400/35 text-rose-900 dark:text-rose-200',
  violet:
    'bg-violet-100 dark:bg-violet-500/20 border-violet-300 dark:border-violet-400/35 text-violet-900 dark:text-violet-200',
};

const FLOAT_STYLES: Record<AccentTheme, string> = {
  indigo: 'bg-indigo-600 text-white shadow-indigo-500/30',
  emerald: 'bg-emerald-500 text-zinc-950 shadow-emerald-500/30',
  amber: 'bg-amber-500 text-zinc-950 shadow-amber-500/30',
  teal: 'bg-teal-600 text-white shadow-teal-500/30',
  rose: 'bg-rose-600 text-white shadow-rose-500/30',
  violet: 'bg-violet-600 text-white shadow-violet-500/30',
};

const SHIMMER_ACCENTS: Record<AccentTheme, string> = {
  indigo: 'from-indigo-500/20 via-cyan-400/20 to-indigo-500/20 border-indigo-300/60 dark:border-indigo-500/30',
  emerald: 'from-emerald-500/20 via-teal-400/20 to-emerald-500/20 border-emerald-300/60 dark:border-emerald-500/30',
  amber: 'from-amber-500/20 via-orange-400/20 to-amber-500/20 border-amber-300/60 dark:border-amber-500/30',
  teal: 'from-teal-500/20 via-cyan-400/20 to-teal-500/20 border-teal-300/60 dark:border-teal-500/30',
  rose: 'from-rose-500/20 via-orange-400/20 to-rose-500/20 border-rose-300/60 dark:border-rose-500/30',
  violet: 'from-violet-500/20 via-fuchsia-400/20 to-violet-500/20 border-violet-300/60 dark:border-violet-500/30',
};

const SCORE_TEXT_STYLES: Record<AccentTheme, string> = {
  indigo: 'text-indigo-700 dark:text-indigo-300',
  emerald: 'text-emerald-700 dark:text-emerald-300',
  amber: 'text-amber-800 dark:text-amber-300',
  teal: 'text-teal-700 dark:text-teal-300',
  rose: 'text-rose-700 dark:text-rose-300',
  violet: 'text-violet-700 dark:text-violet-300',
};

/**
 * Puan değiştikçe akarak (count-up) artar ve artış olduğunda üstten yüzen "+100" balonu fırlatır.
 */
export function AnimatedScoreBadge({
  score,
  accent = 'indigo',
  suffix = 'pts',
}: {
  score: number;
  accent?: AccentTheme;
  suffix?: string;
}) {
  const [displayScore, setDisplayScore] = useState<number>(score);
  const [deltaEvent, setDeltaEvent] = useState<{ id: number; amount: number } | null>(null);
  const prevScoreRef = useRef<number>(score);

  useEffect(() => {
    const prev = prevScoreRef.current;
    prevScoreRef.current = score;

    if (prev === score) return;

    const delta = score - prev;
    let clearDeltaTimer: ReturnType<typeof setTimeout> | null = null;

    if (delta > 0) {
      setDeltaEvent({ id: Date.now(), amount: delta });
      clearDeltaTimer = setTimeout(() => setDeltaEvent(null), 1100);
    }

    // Yeni oyunda sıfırlandıysa direkt atla
    if (score === 0) {
      setDisplayScore(0);
      return () => {
        if (clearDeltaTimer) clearTimeout(clearDeltaTimer);
      };
    }

    const duration = 480;
    const startTime = performance.now();
    let frameId = 0;

    function tick(now: number) {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(prev + delta * eased));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frameId);
      if (clearDeltaTimer) clearTimeout(clearDeltaTimer);
    };
  }, [score]);

  return (
    <span className="relative inline-flex items-center">
      <span
        className={`px-3 py-1 rounded-full border font-mono font-extrabold text-sm transition-transform duration-200 ${
          BADGE_STYLES[accent]
        } ${deltaEvent ? 'scale-105' : ''}`}
      >
        {displayScore} {suffix}
      </span>

      {deltaEvent && (
        <span
          key={deltaEvent.id}
          className={`pointer-events-none absolute -top-2 left-1/2 z-20 px-2 py-0.5 rounded-full text-[11px] font-mono font-black shadow-md whitespace-nowrap animate-float-score ${FLOAT_STYLES[accent]}`}
        >
          +{deltaEvent.amount}
        </span>
      )}
    </span>
  );
}

/**
 * AI içerik veya hakem yanıtı beklenirken dönen esprili mesajlar + parıltılı iskelet kartı.
 */
export function SmartAILoading({
  icon,
  title,
  tips,
  accent = 'indigo',
}: {
  icon: string;
  title: string;
  tips: string[];
  accent?: AccentTheme;
}) {
  const [tipIndex, setTipIndex] = useState(0);

  useEffect(() => {
    if (tips.length <= 1) return;
    const interval = setInterval(() => {
      setTipIndex((prev) => (prev + 1) % tips.length);
    }, 1750);
    return () => clearInterval(interval);
  }, [tips.length]);

  const activeTip = tips[tipIndex % tips.length] || '';

  return (
    <div className="py-10 space-y-6 text-center animate-fade-in-up">
      <div className="space-y-3">
        <div className="inline-flex w-16 h-16 rounded-3xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-200 dark:border-zinc-700 items-center justify-center text-4xl shadow-md animate-bounce">
          {icon}
        </div>
        <h3 className="text-xl font-black text-zinc-900 dark:text-white">{title}</h3>
        <p
          key={tipIndex}
          className="text-sm font-semibold text-zinc-600 dark:text-zinc-400 animate-fade-in-up"
        >
          {activeTip}
        </p>
      </div>

      {/* Parıltılı İskelet Önizleme Kartı */}
      <div
        className={`max-w-md mx-auto p-4 rounded-3xl bg-gradient-to-r border space-y-3 overflow-hidden relative ${SHIMMER_ACCENTS[accent]}`}
      >
        <div className="pointer-events-none absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/40 dark:via-white/10 to-transparent" />
        <div className="h-4 w-3/4 mx-auto rounded-full bg-zinc-300/70 dark:bg-zinc-700/70" />
        <div className="h-3 w-1/2 mx-auto rounded-full bg-zinc-300/50 dark:bg-zinc-700/50" />
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <div className="h-9 rounded-2xl bg-zinc-200/80 dark:bg-zinc-800/80" />
          <div className="h-9 rounded-2xl bg-zinc-200/80 dark:bg-zinc-800/80" />
        </div>
      </div>
    </div>
  );
}

export interface PodiumPlayer {
  uid: string;
  name: string;
  avatar?: string;
  trophies?: number;
  winStreak?: number;
}

/**
 * Gerçek 3 basamaklı oyun sonu podyumu (2. - 1. - 3.) + 4. ve sonrası için kompakt liste.
 */
export function GamePodium({
  title = 'Oyun Bitti!',
  subtitle,
  players,
  scores,
  outcome,
  accent = 'indigo',
  unitLabel = 'puan',
  hideMatchSummary = false,
  hideShareButton = false,
  hideReportLink = false,
}: {
  title?: string;
  subtitle: string;
  players: PodiumPlayer[];
  scores: Record<string, number>;
  outcome?: GameOutcome | null;
  accent?: AccentTheme;
  unitLabel?: string;
  hideMatchSummary?: boolean;
  hideShareButton?: boolean;
  hideReportLink?: boolean;
}) {
  const matchSummaryCtx = useContext(MatchSummaryContext);
  const { config: appConfig } = useAppConfig();
  const resolvedOutcome = outcome ?? matchSummaryCtx.outcome ?? null;
  const isTeamOutcome = Boolean(
    resolvedOutcome &&
      (resolvedOutcome.outcomeType === 'faction' ||
        resolvedOutcome.outcomeType === 'coop')
  );
  const winnerSet = new Set(resolvedOutcome?.winnerUids || []);

  const sorted = [...players].sort((a, b) => {
    if (isTeamOutcome) {
      const aWin = winnerSet.has(a.uid) ? 1 : 0;
      const bWin = winnerSet.has(b.uid) ? 1 : 0;
      if (aWin !== bWin) return bWin - aWin;
    }
    return (scores?.[b.uid] || 0) - (scores?.[a.uid] || 0);
  });

  const shareCardInput: ShareCardInput = {
    roomCode: matchSummaryCtx.roomCode || 'HUB',
    matchType: matchSummaryCtx.matchType || 'single',
    matchTitle: matchSummaryCtx.matchTitle || subtitle || title,
    subtitle: resolvedOutcome?.summaryLabel || subtitle,
    unitLabel,
    players: sorted.map((p) => {
      const livePlayer = matchSummaryCtx.playersByUid?.[p.uid];
      return {
        uid: p.uid,
        name: p.name,
        avatar: p.avatar || livePlayer?.avatar,
        score: Number(resolvedOutcome?.scores?.[p.uid] ?? scores?.[p.uid] ?? 0),
        trophies: livePlayer?.trophies ?? p.trophies ?? 0,
        winStreak: livePlayer?.winStreak ?? p.winStreak ?? 0,
      };
    }),
    outcome: resolvedOutcome,
    summary: hideMatchSummary ? null : matchSummaryCtx.summary,
    persona: matchSummaryCtx.persona,
    marathonGames: matchSummaryCtx.marathonGames,
  };

  const isSummaryLoading = Boolean(
    !hideMatchSummary &&
      matchSummaryCtx.enabled &&
      (!matchSummaryCtx.summary || matchSummaryCtx.summary.status === 'loading')
  );

  const first = sorted[0];
  const second = sorted[1];
  const third = sorted[2];
  const rest = sorted.slice(3);

  const slots = [
    second
      ? {
          player: second,
          rank: 2,
          medal: '🥈',
          heightClass: 'h-24 sm:h-28',
          delay: '160ms',
          barStyle:
            'bg-gradient-to-t from-zinc-300 to-zinc-100 dark:from-zinc-700 dark:to-zinc-600 border-zinc-400/70 dark:border-zinc-500/70 text-zinc-900 dark:text-white',
        }
      : null,
    first
      ? {
          player: first,
          rank: 1,
          medal: '🥇',
          heightClass: 'h-32 sm:h-36',
          delay: '40ms',
          barStyle:
            'bg-gradient-to-t from-amber-500 via-amber-400 to-yellow-300 dark:from-amber-600 dark:via-amber-500 dark:to-amber-400 border-amber-500 text-zinc-950 shadow-[0_0_32px_rgba(245,158,11,0.38)]',
        }
      : null,
    third
      ? {
          player: third,
          rank: 3,
          medal: '🥉',
          heightClass: 'h-20 sm:h-24',
          delay: '280ms',
          barStyle:
            'bg-gradient-to-t from-orange-300 to-orange-100 dark:from-orange-900/80 dark:to-orange-700/70 border-orange-400/70 dark:border-orange-500/60 text-orange-950 dark:text-orange-100',
        }
      : null,
  ].filter(Boolean) as Array<{
    player: PodiumPlayer;
    rank: number;
    medal: string;
    heightClass: string;
    delay: string;
    barStyle: string;
  }>;

  const teamWinners = isTeamOutcome ? sorted.filter((p) => winnerSet.has(p.uid)) : [];
  const teamOthers = isTeamOutcome ? sorted.filter((p) => !winnerSet.has(p.uid)) : [];

  const renderQuickAddButton = (targetUid: string, targetName: string) => {
    const state = matchSummaryCtx.getFriendQuickAddState?.(targetUid) || 'none';
    if (state === 'none') return null;
    if (state === 'pending') {
      return (
        <span
          title="Arkadaşlık isteği bekliyor"
          className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300 text-[10px] font-black shrink-0"
        >
          ⏳
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          sound.select();
          matchSummaryCtx.onQuickAddFriend?.(targetUid);
        }}
        title={`${targetName} oyuncusunu arkadaş ekle`}
        aria-label={`${targetName} oyuncusunu arkadaş ekle`}
        className="w-5 h-5 rounded-full bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-700 dark:text-indigo-200 text-[11px] font-black inline-flex items-center justify-center transition cursor-pointer shrink-0"
      >
        ➕
      </button>
    );
  };

  return (
    <div className="space-y-6 text-center animate-pop-in">
      <div className="space-y-1">
        <span className="text-[11px] font-extrabold uppercase tracking-widest text-amber-600 dark:text-amber-400">
          {resolvedOutcome?.outcomeType === 'coop'
            ? 'Ekip Görevi Sonucu'
            : resolvedOutcome?.outcomeType === 'faction'
            ? 'Taraf Mücadelesi Sonucu'
            : 'Şampiyonluk Podyumu'}
        </span>
        <h2 className="text-3xl font-black text-zinc-900 dark:text-white">{title}</h2>
        <p className="text-zinc-600 dark:text-zinc-400 text-sm font-medium">
          {resolvedOutcome?.summaryLabel || subtitle}
        </p>
      </div>

      {/* TAKIM / CO-OP ZAFER ALANI veya 3 BASAMAKLI PODYUM */}
      {isTeamOutcome ? (
        <div className="space-y-3 text-left">
          <div
            className={`p-4 sm:p-5 rounded-3xl border space-y-3 ${
              teamWinners.length > 0
                ? 'bg-gradient-to-br from-amber-500/15 via-yellow-500/10 to-emerald-500/12 border-amber-400/60'
                : 'bg-gradient-to-br from-rose-500/12 via-zinc-500/5 to-indigo-500/10 border-rose-400/50'
            }`}
          >
            <div className="text-center text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              {teamWinners.length > 0
                ? resolvedOutcome?.outcomeType === 'coop'
                  ? '🤝 Görevi Tamamlayan Ekip (+1 🏆)'
                  : '👑 Kazanan Taraf (+1 🏆)'
                : '💥 Bu Turda Görev Tamamlanamadı'}
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {(teamWinners.length > 0 ? teamWinners : sorted).map((p) => (
                <span
                  key={p.uid}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 dark:bg-zinc-900/90 border border-amber-400/50 text-xs sm:text-sm font-extrabold text-zinc-900 dark:text-white shadow-sm"
                >
                  <span>{p.avatar || '🎮'}</span>
                  <span>{p.name}</span>
                  {(scores?.[p.uid] || 0) > 0 && (
                    <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                      ({scores[p.uid]})
                    </span>
                  )}
                  {renderQuickAddButton(p.uid, p.name)}
                </span>
              ))}
            </div>
          </div>

          {teamWinners.length > 0 && teamOthers.length > 0 && (
            <div className="px-4 py-3 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/85 border border-zinc-200 dark:border-zinc-700/80 flex flex-wrap items-center justify-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
              <span className="font-bold">Diğer Oyuncular:</span>
              {teamOthers.map((p) => (
                <span
                  key={p.uid}
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  <span>{p.avatar || '🎮'} {p.name}</span>
                  {renderQuickAddButton(p.uid, p.name)}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {slots.length > 0 && (
            <div className="flex items-end justify-center gap-2.5 sm:gap-4 pt-6 px-2">
              {slots.map((slot) => {
                const isWinner = slot.rank === 1;
                const pts = scores?.[slot.player.uid] || 0;
                const avatarDisplay =
                  slot.player.avatar || (slot.player.name?.trim()?.[0] || '?').toUpperCase();

                return (
                  <div
                    key={slot.player.uid}
                    className={`flex flex-col items-center ${
                      isWinner ? 'w-32 sm:w-36 z-10' : 'w-24 sm:w-28'
                    }`}
                  >
                    <div className="relative flex flex-col items-center mb-2">
                      {isWinner && (
                        <span className="text-2xl -mb-1 animate-crown-float select-none">👑</span>
                      )}
                      <div
                        className={`rounded-full flex items-center justify-center border-2 shadow-md ${
                          isWinner
                            ? 'w-14 h-14 text-3xl bg-amber-100 dark:bg-amber-500/20 border-amber-400'
                            : 'w-11 h-11 text-xl bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-600'
                        }`}
                      >
                        {avatarDisplay}
                      </div>
                      <div className="mt-1.5 flex items-center justify-center gap-1 max-w-[116px] sm:max-w-[144px]">
                        <span className="text-xs sm:text-sm font-extrabold text-zinc-900 dark:text-white truncate">
                          {slot.player.name}
                        </span>
                        {renderQuickAddButton(slot.player.uid, slot.player.name)}
                      </div>
                    </div>

                    <div
                      style={{ animationDelay: slot.delay }}
                      className={`w-full ${slot.heightClass} rounded-t-2xl border-t-2 border-x-2 flex flex-col items-center justify-center px-2 animate-podium-rise ${slot.barStyle}`}
                    >
                      <span className="text-xl sm:text-2xl leading-none">{slot.medal}</span>
                      <span className="mt-1 font-mono font-black text-base sm:text-lg leading-tight">
                        {pts}
                      </span>
                      <span className="text-[10px] font-bold uppercase opacity-80">{unitLabel}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. VE SONRASI */}
          {rest.length > 0 && (
            <div className="space-y-2 text-left pt-2">
              {rest.map((p, i) => (
                <div
                  key={p.uid}
                  className="flex justify-between items-center px-4 py-3 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-200 dark:border-zinc-700/80 text-sm"
                >
                  <span className="font-bold text-zinc-900 dark:text-white flex items-center gap-2 min-w-0">
                    <span className="text-xs font-mono text-zinc-500 w-5">{i + 4}.</span>
                    <span>{p.avatar || '🎮'}</span>
                    <span className="truncate">{p.name}</span>
                    {renderQuickAddButton(p.uid, p.name)}
                  </span>
                  <span className={`font-mono font-extrabold ${SCORE_TEXT_STYLES[accent]}`}>
                    {scores?.[p.uid] || 0} {unitLabel}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {/* AI HAKEM MAÇ ÖZETİ & MİNİ ÜNVANLAR */}
      {!hideMatchSummary && matchSummaryCtx.enabled && (
        <div className="pt-1">
          <MatchSummaryCard
            summary={matchSummaryCtx.summary}
            persona={matchSummaryCtx.persona}
            players={sorted}
            isHost={matchSummaryCtx.isHost}
            onRegenerate={matchSummaryCtx.onRegenerate}
          />
        </div>
      )}

      {/* PAYLAŞILABİLİR MAÇ KARNESİ BUTONU */}
      {!hideShareButton && appConfig.features.shareCardEnabled && sorted.length > 0 && (
        <div className="pt-1">
          <ShareScorecardButton
            cardInput={shareCardInput}
            summaryLoading={isSummaryLoading}
          />
        </div>
      )}

      {/* ZARİF SORUN BİLDİR BAĞLANTISI */}
      {!hideReportLink &&
        appConfig.features.gameIdeasEnabled &&
        matchSummaryCtx.onOpenFeedback && (
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={() => {
                sound.select();
                matchSummaryCtx.onOpenFeedback?.({
                  initialType: 'bug',
                  initialGameId: matchSummaryCtx.activeGameId || 'general',
                });
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 underline-offset-4 hover:underline transition cursor-pointer"
            >
              <span>🐛</span>
              <span>Bir sorun mu gördün? Bildir</span>
            </button>
          </div>
        )}
    </div>
  );
}