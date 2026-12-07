import { useEffect, useState } from 'react';
import { sortMarathonTotals } from '../marathon';
import { sound } from '../sound';
import type { MarathonState, Player } from '../types';
import { useAppConfig } from '../useAppConfig';

interface MarathonIntermissionProps {
  marathon: MarathonState;
  players: Player[];
  uid: string;
  isHost: boolean;
  onNextGame: () => void;
  onSwapUpcoming: (newGameId: string) => void;
  onSkipUpcoming: () => void;
  onFinishEarly: () => void;
}

export function MarathonIntermission({
  marathon,
  players,
  uid,
  isHost,
  onNextGame,
  onSwapUpcoming,
  onSkipUpcoming,
  onFinishEarly,
}: MarathonIntermissionProps) {
  const { getMarathonGames, getResolvedGame } = useAppConfig();
  const [swapOpen, setSwapOpen] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);

  const results = Array.isArray(marathon.results) ? marathon.results : [];
  const lastLeg = results[results.length - 1];
  const standings = sortMarathonTotals(marathon.totals || {});

  const totalGames = marathon.queue.length;
  const completedCount = results.length;
  const nextIndex = marathon.currentIndex + 1;
  const nextGameId = marathon.queue[nextIndex];
  const nextGame = nextGameId ? getResolvedGame(nextGameId) : undefined;

  useEffect(() => {
    setSwapOpen(false);
    setConfirmFinish(false);
  }, [nextGameId, marathon.currentIndex]);

  const playerCount = players.length;
  const nextGameBlocked = Boolean(
    nextGame && (nextGame.status !== 'active' || playerCount < nextGame.minPlayers)
  );

  // Değiştirilebilecek alternatif oyunlar (aktif, maratona uygun, henüz kuyrukta olmayan ve oyuncu sayısı uyan)
  const swapCandidates = getMarathonGames().filter(
    (g) => !marathon.queue.includes(g.id) && playerCount >= g.minPlayers && playerCount <= g.maxPlayers
  );

  return (
    <main className="space-y-5 animate-fade-in-up">
      {/* 1. BÖLÜM: SON OYUN SONUCU VE PUAN KIRILIMI */}
      <section className="game-surface border border-amber-400/45 dark:border-amber-500/35 rounded-3xl overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-amber-400 via-orange-500 to-indigo-500" />
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/45">
                🏆 Parti Maratonu • {completedCount} / {totalGames} Tamamlandı
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-zinc-900 dark:text-white tracking-tight">
                Maraton Ara Tablosu
              </h2>
            </div>

            {lastLeg && (
              <div className="px-3.5 py-2 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-200 dark:border-zinc-700 text-right">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Tamamlanan Oyun
                </div>
                <div className="text-sm font-black text-zinc-900 dark:text-white">
                  {lastLeg.gameName}
                </div>
              </div>
            )}
          </div>

          {/* KÜMÜLATİF MARATON SIRALAMASI */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              <span>Genel Sıralama</span>
              <span>Toplam Maraton Puanı (MP)</span>
            </div>

            <div className="space-y-2">
              {standings.map((row, idx) => {
                const isMe = row.uid === uid;
                const rankDelta =
                  row.previousRank > 0 ? row.previousRank - row.currentRank : 0;
                const medal =
                  row.currentRank === 1
                    ? '🥇'
                    : row.currentRank === 2
                    ? '🥈'
                    : row.currentRank === 3
                    ? '🥉'
                    : `#${row.currentRank}`;

                return (
                  <div
                    key={row.uid}
                    style={{ animationDelay: `${idx * 45}ms` }}
                    className={`animate-pop-in px-3.5 sm:px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 transition ${
                      row.currentRank === 1
                        ? 'bg-gradient-to-r from-amber-500/15 via-yellow-500/10 to-orange-500/10 border-amber-400/70'
                        : isMe
                        ? 'bg-indigo-500/10 border-indigo-400/60'
                        : 'bg-zinc-100/85 dark:bg-[#27272a]/85 border-zinc-200 dark:border-zinc-700/80'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                      <span className="w-7 text-center text-base sm:text-lg font-black shrink-0">
                        {medal}
                      </span>

                      <span className="w-9 h-9 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-lg shrink-0">
                        {row.avatar}
                      </span>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-extrabold text-sm sm:text-base text-zinc-900 dark:text-white truncate">
                            {row.name}
                          </span>
                          {rankDelta > 0 && (
                            <span
                              title={`${rankDelta} sıra yükseldi`}
                              className="shrink-0 text-[10px] font-black px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                            >
                              ▲{rankDelta}
                            </span>
                          )}
                          {rankDelta < 0 && (
                            <span
                              title={`${Math.abs(rankDelta)} sıra geriledi`}
                              className="shrink-0 text-[10px] font-black px-1.5 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            >
                              ▼{Math.abs(rankDelta)}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                          {row.winsCount > 0 && (
                            <span className="text-amber-700 dark:text-amber-300 font-bold">
                              🥇 {row.winsCount} birincilik
                            </span>
                          )}
                          <span>Ham toplam: {row.totalRawScore}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {row.lastLegPoints > 0 && (
                        <span className="text-[11px] font-mono font-black px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/40">
                          +{row.lastLegPoints}
                        </span>
                      )}
                      <span className="font-mono font-black text-base sm:text-lg text-zinc-900 dark:text-white min-w-[68px] text-right">
                        {row.totalPoints}{' '}
                        <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400">MP</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SON OYUN PUAN KIRILIMI */}
          {lastLeg && lastLeg.entries.length > 0 && (
            <div className="p-4 rounded-2xl bg-zinc-100/80 dark:bg-[#18181b]/75 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  {lastLeg.gameName} — Puan Dağılımı
                </span>
                <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  Sıralama (maks. 100) + Performans (maks. 100)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {lastLeg.entries.map((entry) => (
                  <div
                    key={entry.uid}
                    className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#27272a]/90 border border-zinc-200 dark:border-zinc-700/75 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-black text-zinc-500 w-5 shrink-0">
                        #{entry.rank}
                      </span>
                      <span className="truncate font-bold text-zinc-900 dark:text-white">
                        {entry.avatar} {entry.name}
                      </span>
                      <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                        ({entry.rawScore} ham)
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-mono">
                      <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                        {entry.rankPoints}+{entry.normalizedPoints}
                      </span>
                      <span className="font-black text-indigo-700 dark:text-indigo-300">
                        +{entry.totalPoints}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. BÖLÜM: SIRADAKİ OYUN VE HOST KONTROLLERİ */}
      {nextGame ? (
        <section className="game-surface border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Sıradaki Oyun ({nextIndex + 1} / {totalGames})
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white">
                {nextGame.name}
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                {nextGame.description}
              </p>
            </div>

            {isHost && swapCandidates.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  setSwapOpen((prev) => !prev);
                }}
                className="px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 transition cursor-pointer shrink-0"
              >
                {swapOpen ? 'Kapat ✕' : '🔄 Oyunu Değiştir'}
              </button>
            )}
          </div>

          {nextGameBlocked && (
            <div className="p-3.5 rounded-2xl bg-rose-100/90 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold space-y-1">
              <div>
                ⚠️ {nextGame.name} için en az {nextGame.minPlayers} oyuncu gerekli (şu an {playerCount} oyuncu var).
              </div>
              {isHost && (
                <div className="font-semibold opacity-90">
                  {swapCandidates.length > 0
                    ? 'Oyunu aşağıdan uygun başka bir oyunla değiştirebilir veya atlayabilirsin.'
                    : 'Yeni oyuncu katılmasını bekleyebilir veya maratonu erken bitirebilirsin.'}
                </div>
              )}
            </div>
          )}

          {isHost && (swapOpen || nextGameBlocked) && swapCandidates.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/80 border border-zinc-200 dark:border-zinc-700 space-y-2">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Alternatif Oyun Seç
              </div>
              <div className="flex flex-wrap gap-2">
                {swapCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => {
                      sound.select();
                      onSwapUpcoming(cand.id);
                      setSwapOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 hover:border-indigo-500 border border-zinc-300 dark:border-zinc-700 text-xs font-extrabold text-zinc-800 dark:text-zinc-100 transition bento-press cursor-pointer"
                  >
                    {cand.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isHost ? (
            <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      sound.swoosh();
                      onSkipUpcoming();
                    }}
                    className="px-4 py-2.5 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 font-display font-extrabold text-xs transition cursor-pointer"
                  >
                    ⏭️ Bu Oyunu Atla
                  </button>

                  {!confirmFinish ? (
                    <button
                      type="button"
                      onClick={() => {
                        sound.select();
                        setConfirmFinish(true);
                      }}
                      className="px-4 py-2.5 rounded-full bg-rose-500/12 hover:bg-rose-500/20 border border-rose-400/40 text-rose-700 dark:text-rose-300 font-display font-extrabold text-xs transition cursor-pointer"
                    >
                      🏁 Erken Bitir
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          sound.select();
                          setConfirmFinish(false);
                        }}
                        className="px-3.5 py-2.5 rounded-full bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-100 font-display font-bold text-xs transition cursor-pointer"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sound.swoosh();
                          onFinishEarly();
                        }}
                        className="px-4 py-2.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-display font-extrabold text-xs transition cursor-pointer"
                      >
                        Podyuma Git (Onayla)
                      </button>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  disabled={nextGameBlocked}
                  onClick={() => {
                    sound.swoosh();
                    onNextGame();
                  }}
                  className="flex-1 sm:flex-initial px-7 py-3 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#065f46] disabled:shadow-none bento-press transition cursor-pointer"
                >
                  Sıradaki Oyuna Geç →
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-400/35 text-center text-xs sm:text-sm font-bold text-indigo-800 dark:text-indigo-200 animate-pulse">
              ⏳ Oda kurucusunun sıradaki oyunu başlatması bekleniyor...
            </div>
          )}
        </section>
      ) : (
        <section className="game-surface border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-6 text-center space-y-3">
          {isHost ? (
            <button
              type="button"
              onClick={() => {
                sound.swoosh();
                onFinishEarly();
              }}
              className="px-7 py-3 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#9a3412] bento-press transition cursor-pointer"
            >
              🏆 Genel Şampiyonluk Podyumuna Geç →
            </button>
          ) : (
            <p className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
              Oda kurucusunun final podyumunu açması bekleniyor...
            </p>
          )}
        </section>
      )}
    </main>
  );
}
