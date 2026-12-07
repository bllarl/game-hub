import { pickRandomMarathonQueue } from '../marathon';
import { sound } from '../sound';
import type { MarathonLength, MarathonState, RefereePersona } from '../types';
import { useAppConfig } from '../useAppConfig';
import { RefereePersonaSelector } from './RefereePersonaSelector';

interface MarathonSetupPanelProps {
  marathon: MarathonState;
  playerCount: number;
  isHost: boolean;
  refereePersona?: RefereePersona;
  onChangeRefereePersona: (persona: RefereePersona) => void;
  onUpdateDraft: (length: MarathonLength, queue: string[]) => void;
  onCancel: () => void;
  onStart: () => void;
}

export function MarathonSetupPanel({
  marathon,
  playerCount,
  isHost,
  refereePersona,
  onChangeRefereePersona,
  onUpdateDraft,
  onCancel,
  onStart,
}: MarathonSetupPanelProps) {
  const { config: appConfig, getMarathonGames, getResolvedGame } = useAppConfig();
  const targetLength = marathon.length;
  const queue = Array.isArray(marathon.queue) ? marathon.queue : [];

  const marathonGames = getMarathonGames();
  const availablePresets = (
    appConfig.room.marathonPresets.filter((n): n is MarathonLength => n === 3 || n === 5)
  );
  const presetsToShow: MarathonLength[] =
    availablePresets.length > 0 ? availablePresets : [3, 5];

  const ineligibleSelected = queue.filter((id) => {
    const g = getResolvedGame(id);
    return (
      !g ||
      g.status !== 'active' ||
      g.marathonEligible === false ||
      playerCount < g.minPlayers ||
      playerCount > g.maxPlayers
    );
  });

  const canStart =
    isHost &&
    playerCount >= 2 &&
    queue.length === targetLength &&
    ineligibleSelected.length === 0;

  function handleLengthChange(nextLength: MarathonLength) {
    if (!isHost || nextLength === targetLength) return;
    sound.select();
    if (nextLength < queue.length) {
      onUpdateDraft(nextLength, queue.slice(0, nextLength));
      return;
    }
    // 3'ten 5'e çıkarken kalan slotları uygun oyunlarla otomatik doldur
    const needed = nextLength - queue.length;
    const candidates = marathonGames.filter(
      (g) => !queue.includes(g.id) && playerCount >= g.minPlayers && playerCount <= g.maxPlayers
    ).map((g) => g.id);
    const nextQueue = [...queue, ...candidates.slice(0, needed)];
    onUpdateDraft(nextLength, nextQueue);
  }

  function handleRandomPick() {
    if (!isHost) return;
    sound.swoosh();
    const randomQueue = pickRandomMarathonQueue(targetLength, playerCount, marathonGames);
    onUpdateDraft(targetLength, randomQueue);
  }

  function handleToggleGame(gameId: string) {
    if (!isHost) return;
    const game = getResolvedGame(gameId);
    if (!game) return;

    if (queue.includes(gameId)) {
      sound.select();
      onUpdateDraft(
        targetLength,
        queue.filter((id) => id !== gameId)
      );
      return;
    }

    if (playerCount < game.minPlayers || queue.length >= targetLength) return;
    sound.select();
    onUpdateDraft(targetLength, [...queue, gameId]);
  }

  function handleMove(index: number, direction: -1 | 1) {
    if (!isHost) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= queue.length) return;
    sound.select();
    const next = [...queue];
    const tmp = next[index];
    next[index] = next[targetIdx];
    next[targetIdx] = tmp;
    onUpdateDraft(targetLength, next);
  }

  function handleRemoveAt(index: number) {
    if (!isHost) return;
    sound.select();
    onUpdateDraft(
      targetLength,
      queue.filter((_, idx) => idx !== index)
    );
  }

  return (
    <section className="game-surface border border-amber-400/50 dark:border-amber-500/40 rounded-3xl overflow-hidden animate-fade-in-up">
      <div className="h-1.5 w-full bg-gradient-to-r from-amber-400 via-orange-500 to-indigo-500" />

      <div className="p-5 sm:p-6 space-y-5">
        {/* BAŞLIK */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/45">
                🏆 Parti Maratonu Kurulumu
              </span>
              {!isHost && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-400/35">
                  👀 Canlı İzleme
                </span>
              )}
            </div>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white tracking-tight">
              {targetLength} Oyunluk Turnuva Serisi
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Her oyun maks. <b>200 MP</b> (100 Sıralama + 100 Performans) kazandırır. Final şampiyonu <b>+2 🏆</b> ve <b>+1 🔥 Seri</b> alır!
            </p>
          </div>

          {isHost && (
            <button
              type="button"
              onClick={handleRandomPick}
              className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_3px_0_#9a3412] bento-press transition cursor-pointer shrink-0"
            >
              🎲 Rastgele Seç
            </button>
          )}
        </div>

        {/* SERİ UZUNLUĞU (3 / 5 OYUN) */}
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            Maraton Uzunluğu
          </label>
          <div className={`grid gap-2.5 ${presetsToShow.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {presetsToShow.map((len) => {
              const active = targetLength === len;
              return (
                <button
                  key={len}
                  type="button"
                  disabled={!isHost}
                  onClick={() => handleLengthChange(len)}
                  className={`p-3 rounded-2xl border text-left transition ${
                    isHost ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    active
                      ? 'bg-amber-500/15 dark:bg-amber-500/20 border-amber-500 ring-2 ring-amber-500/25 text-zinc-900 dark:text-white'
                      : 'bg-zinc-100/80 dark:bg-[#27272a]/80 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-sm sm:text-base">
                      {len === 3 ? '⚡ 3 Oyunluk Seri' : '🔥 5 Oyunluk Seri'}
                    </span>
                    {active && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-zinc-950">
                        Seçili
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                    {len === 3 ? 'Hızlı turnuva • ~12–15 dk' : 'Büyük parti maratonu • ~20–25 dk'}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* AI HAKEM KARAKTERİ SEÇİMİ */}
        <RefereePersonaSelector
          value={refereePersona}
          isHost={isHost}
          onChange={onChangeRefereePersona}
          compact
        />

        {/* SEÇİLİ OYUN SIRASI */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Oyun Sırası ({queue.length} / {targetLength})
            </span>
            <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              Her oyun en fazla 1 kez seçilebilir
            </span>
          </div>

          <div className="space-y-2">
            {Array.from({ length: targetLength }, (_, slotIdx) => {
              const gameId = queue[slotIdx];
              const game = gameId ? getResolvedGame(gameId) : undefined;
              const notEnoughPlayers = Boolean(game && playerCount < game.minPlayers);

              if (!game) {
                return (
                  <div
                    key={`empty-${slotIdx}`}
                    className="px-4 py-3 rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900/40 flex items-center justify-between text-xs font-semibold text-zinc-500 dark:text-zinc-400"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-mono font-black text-xs flex items-center justify-center">
                        {slotIdx + 1}
                      </span>
                      <span>Aşağıdan {slotIdx + 1}. oyunu seç...</span>
                    </span>
                  </div>
                );
              }

              return (
                <div
                  key={game.id}
                  className={`px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-2 transition ${
                    notEnoughPlayers
                      ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-400/70'
                      : 'bg-white/90 dark:bg-[#222227]/90 border-zinc-200 dark:border-zinc-700/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-amber-500 text-zinc-950 font-mono font-black text-xs flex items-center justify-center shrink-0">
                      {slotIdx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-zinc-900 dark:text-white truncate">
                        {game.name}
                      </div>
                      {notEnoughPlayers && (
                        <div className="text-[11px] font-bold text-rose-600 dark:text-rose-300">
                          ⚠️ En az {game.minPlayers} kişi gerekli (şu an {playerCount})
                        </div>
                      )}
                    </div>
                  </div>

                  {isHost && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={slotIdx === 0}
                        onClick={() => handleMove(slotIdx, -1)}
                        title="Yukarı taşı"
                        className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-30 text-xs font-black text-zinc-700 dark:text-zinc-200 transition cursor-pointer disabled:cursor-default"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={slotIdx === queue.length - 1}
                        onClick={() => handleMove(slotIdx, 1)}
                        title="Aşağı taşı"
                        className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-30 text-xs font-black text-zinc-700 dark:text-zinc-200 transition cursor-pointer disabled:cursor-default"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveAt(slotIdx)}
                        title="Listeden çıkar"
                        className="w-7 h-7 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-xs font-black text-rose-600 dark:text-rose-300 transition cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* OYUN HAVUZU */}
        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            Oyun Havuzu
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {marathonGames.map((game) => {
              const selectedIdx = queue.indexOf(game.id);
              const isSelected = selectedIdx !== -1;
              const tooFewPlayers = playerCount < game.minPlayers;
              const slotsFull = !isSelected && queue.length >= targetLength;
              const disabled = !isHost || (!isSelected && (tooFewPlayers || slotsFull));

              return (
                <button
                  key={game.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleToggleGame(game.id)}
                  className={`p-3.5 rounded-2xl border text-left transition flex items-start justify-between gap-2.5 ${
                    isHost && !disabled ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    isSelected
                      ? 'bg-indigo-500/12 dark:bg-indigo-500/20 border-indigo-500/70 text-zinc-900 dark:text-white'
                      : tooFewPlayers
                      ? 'bg-zinc-100/60 dark:bg-zinc-900/40 border-zinc-200 dark:border-zinc-800 opacity-55 text-zinc-500'
                      : slotsFull
                      ? 'bg-zinc-100/70 dark:bg-[#27272a]/50 border-zinc-200 dark:border-zinc-800 opacity-65 text-zinc-700 dark:text-zinc-400'
                      : 'bg-white/85 dark:bg-[#222227]/85 border-zinc-200 dark:border-zinc-700/80 hover:border-indigo-400 text-zinc-900 dark:text-white'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-extrabold text-sm truncate">{game.name}</div>
                    <div className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-2">
                      {tooFewPlayers
                        ? `En az ${game.minPlayers} oyuncu gerekli`
                        : game.description}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-mono font-black border ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700'
                    }`}
                  >
                    {isSelected ? `#${selectedIdx + 1}` : `👥${game.minPlayers}+`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* UYARILAR VE ALT AKSİYONLAR */}
        {playerCount < 2 && (
          <div className="p-3 rounded-2xl bg-amber-100/90 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 text-xs font-bold text-center">
            👥 Parti Maratonu başlatmak için odada en az 2 oyuncu olmalı.
          </div>
        )}

        {isHost ? (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                sound.select();
                onCancel();
              }}
              className="px-5 py-3 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white font-display font-extrabold text-xs transition cursor-pointer"
            >
              ← Tek Oyunlara Dön
            </button>

            <button
              type="button"
              disabled={!canStart}
              onClick={() => {
                sound.swoosh();
                onStart();
              }}
              className="flex-1 sm:flex-initial px-7 py-3 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#065f46] disabled:shadow-none bento-press transition cursor-pointer"
            >
              {queue.length < targetLength
                ? `${targetLength - queue.length} Oyun Daha Seç`
                : ineligibleSelected.length > 0
                ? 'Oyuncu Sayısı Yetersiz Oyun Var'
                : `🏆 Maratonu Başlat (${targetLength} Oyun) →`}
            </button>
          </div>
        ) : (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 text-center text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200 animate-pulse">
            👀 Oda kurucusu maraton oyunlarını seçiyor — birazdan başlıyor...
          </div>
        )}
      </div>
    </section>
  );
}
