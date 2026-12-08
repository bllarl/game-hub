import { useContext } from 'react';
import {
  marathonTotalsToScoreMap,
  sortMarathonTotals,
} from '../marathon';
import { MatchSummaryContext } from '../matchSummaryContext';
import type { ShareCardInput } from '../shareCard';
import { sound } from '../sound';
import type { MarathonLength, MarathonState } from '../types';
import { useAppConfig } from '../useAppConfig';
import { GamePodium } from './GameUI';
import { ShareScorecardButton } from './ShareScorecardButton';

interface MarathonPodiumProps {
  marathon: MarathonState;
  isHost: boolean;
  onNewMarathon: (length: MarathonLength) => void;
  onReturnToLobby: () => void;
}

export function MarathonPodium({
  marathon,
  isHost,
  onNewMarathon,
  onReturnToLobby,
}: MarathonPodiumProps) {
  const matchSummaryCtx = useContext(MatchSummaryContext);
  const { config: appConfig } = useAppConfig();
  const standings = sortMarathonTotals(marathon.totals || {});
  const scoreMap = marathonTotalsToScoreMap(marathon.totals || {});
  const podiumPlayers = standings.map((s) => ({
    uid: s.uid,
    name: s.name,
    avatar: s.avatar,
  }));

  const champions = standings.filter((s) =>
    (marathon.championUids || []).includes(s.uid)
  );
  const results = Array.isArray(marathon.results) ? marathon.results : [];

  const marathonShareInput: ShareCardInput = {
    roomCode: matchSummaryCtx.roomCode || 'HUB',
    matchType: 'marathon',
    matchTitle: `🏆 Parti Maratonu (${results.length} Oyun)`,
    subtitle: `🏆 ${results.length} Oyunluk Turnuva Genel Sıralaması`,
    unitLabel: 'MP',
    players: standings.map((s) => {
      const livePlayer = matchSummaryCtx.playersByUid?.[s.uid];
      return {
        uid: s.uid,
        name: s.name,
        avatar: s.avatar || livePlayer?.avatar,
        score: s.totalPoints,
        trophies: livePlayer?.trophies ?? 0,
        winStreak: livePlayer?.winStreak ?? 0,
      };
    }),
    summary: matchSummaryCtx.summary,
    persona: matchSummaryCtx.persona,
    marathonGames: results.map((r) => r.gameName).filter(Boolean),
  };

  const isSummaryLoading = Boolean(
    matchSummaryCtx.enabled &&
      (!matchSummaryCtx.summary || matchSummaryCtx.summary.status === 'loading')
  );

  return (
    <main className="game-surface border border-amber-400/60 dark:border-amber-500/45 rounded-3xl overflow-hidden animate-fade-in-up">
      <div className="h-2 w-full bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-500" />

      <div className="p-5 sm:p-7 space-y-6">
        <GamePodium
          title="Parti Maratonu Bitti!"
          subtitle={`🏆 ${results.length} Oyunluk Turnuva Genel Sıralaması`}
          players={podiumPlayers}
          scores={scoreMap}
          accent="amber"
          unitLabel="MP"
          hideShareButton
          hideReportLink
        />

        {/* ŞAMPİYONLUK ÖDÜL BANDI */}
        {champions.length > 0 && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-yellow-500/15 to-orange-500/15 border border-amber-400/60 text-center space-y-1.5 animate-pop-in">
            <div className="text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              👑 {champions.length > 1 ? 'Ortak Maraton Şampiyonları' : 'Maraton Şampiyonu'}
            </div>
            <div className="text-lg sm:text-xl font-black text-zinc-900 dark:text-white">
              {champions.map((c) => `${c.avatar} ${c.name}`).join(' & ')}
            </div>
            <div className="inline-flex flex-wrap items-center justify-center gap-2 text-xs font-black">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-zinc-950">
                +2 🏆 Kupa
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-orange-500 text-white">
                🔥 +1 Galibiyet Serisi
              </span>
            </div>
          </div>
        )}

        {/* PAYLAŞILABİLİR MARATON KARNESİ BUTONU */}
        {appConfig.features.shareCardEnabled && standings.length > 0 && (
          <ShareScorecardButton
            cardInput={marathonShareInput}
            summaryLoading={isSummaryLoading}
          />
        )}

        {/* GENEL İSTATİSTİK / EŞİTLİK BOZUCU ÖZETİ */}
        {standings.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Turnuva Detayları
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {standings.map((row) => (
                <div
                  key={row.uid}
                  className="px-3.5 py-2.5 rounded-2xl bg-zinc-100/85 dark:bg-[#27272a]/85 border border-zinc-200 dark:border-zinc-700/80 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-black text-zinc-500 w-5">
                      #{row.currentRank}
                    </span>
                    <span className="font-extrabold text-zinc-900 dark:text-white truncate">
                      {row.avatar} {row.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                    <span title="Oyun birinciliği sayısı">🥇 {row.winsCount}</span>
                    <span title="Toplam ham puan" className="font-mono text-zinc-500 dark:text-zinc-400">
                      ({row.totalRawScore} ham)
                    </span>
                    <span className="font-mono font-black text-amber-700 dark:text-amber-300">
                      {row.totalPoints} MP
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* OYUN BAZLI MARATON KARNESİ */}
        {results.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Oynanan Oyunlar Karnesi ({results.length})
            </div>
            <div className="space-y-2">
              {results.map((leg, idx) => {
                const legWinners = leg.entries.filter((e) =>
                  leg.winnerUids.includes(e.uid)
                );
                return (
                  <div
                    key={`${leg.gameId}-${leg.legIndex}-${idx}`}
                    className="px-4 py-3 rounded-2xl bg-white/85 dark:bg-[#222227]/85 border border-zinc-200 dark:border-zinc-700/80 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-indigo-600 dark:bg-indigo-500 text-white font-mono font-black text-xs flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="font-extrabold text-sm text-zinc-900 dark:text-white">
                        {leg.gameName}
                      </span>
                    </div>

                    <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                      {legWinners.length > 0 ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-800 dark:text-amber-200">
                          <span>🥇</span>
                          <span>
                            {legWinners.map((w) => `${w.avatar} ${w.name}`).join(', ')}
                          </span>
                          <span className="font-mono text-[11px] opacity-85">
                            ({legWinners[0].rawScore} ham / +{legWinners[0].totalPoints} MP)
                          </span>
                        </span>
                      ) : (
                        <span className="text-zinc-500">Kazanan yok (0 puan)</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* HOST AKSİYONLARI */}
        {isHost ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                sound.swoosh();
                onNewMarathon(marathon.length);
              }}
              className="py-3.5 px-5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#9a3412] bento-press transition cursor-pointer"
            >
              🏆 Yeni Maraton Kur
            </button>
            <button
              type="button"
              onClick={() => {
                sound.swoosh();
                onReturnToLobby();
              }}
              className="py-3.5 px-5 rounded-full bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-900 dark:text-white font-display font-extrabold text-sm shadow-[0_4px_0_#a1a1aa] dark:shadow-[0_4px_0_#27272a] bento-press transition cursor-pointer"
            >
              ← Lobiye Dön
            </button>
          </div>
        ) : (
          <p className="text-center text-xs font-semibold text-zinc-600 dark:text-zinc-400 pt-2">
            Oda kurucusunun yeni hamlesi bekleniyor...
          </p>
        )}

        {/* ZARİF SORUN BİLDİR BAĞLANTISI */}
        {appConfig.features.gameIdeasEnabled && matchSummaryCtx.onOpenFeedback && (
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={() => {
                sound.select();
                matchSummaryCtx.onOpenFeedback?.({
                  initialType: 'bug',
                  initialGameId: 'marathon',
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
    </main>
  );
}
