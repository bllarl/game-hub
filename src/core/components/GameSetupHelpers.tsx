import type { ResolvedGameMode } from '../configSchema';

export type SetupAccent = 'indigo' | 'emerald' | 'amber' | 'rose' | 'violet' | 'sky' | 'teal';

const ACCENT_SELECTED: Record<SetupAccent, string> = {
  indigo:
    'bg-indigo-600 dark:bg-indigo-500 border-indigo-700 dark:border-indigo-400 text-white shadow-[0_3px_0_#312e81]',
  emerald:
    'bg-emerald-500 border-emerald-600 dark:border-emerald-400 text-zinc-950 shadow-[0_3px_0_#065f46]',
  amber:
    'bg-amber-500 border-amber-600 dark:border-amber-400 text-zinc-950 shadow-[0_3px_0_#9a3412]',
  rose:
    'bg-rose-600 dark:bg-rose-500 border-rose-700 dark:border-rose-400 text-white shadow-[0_3px_0_#881337]',
  violet:
    'bg-violet-600 dark:bg-violet-500 border-violet-700 dark:border-violet-400 text-white shadow-[0_3px_0_#4c1d95]',
  sky:
    'bg-sky-500 border-sky-600 dark:border-sky-400 text-zinc-950 shadow-[0_3px_0_#0369a1]',
  teal:
    'bg-teal-600 dark:bg-teal-500 border-teal-700 dark:border-teal-400 text-white shadow-[0_3px_0_#115e59]',
};

const ACCENT_SUBTEXT: Record<SetupAccent, string> = {
  indigo: 'text-indigo-100',
  emerald: 'text-emerald-950/80',
  amber: 'text-amber-950/80',
  rose: 'text-rose-100',
  violet: 'text-violet-100',
  sky: 'text-sky-950/80',
  teal: 'text-teal-100',
};

export function LockedOptionBadge({ text = 'Sabit Kural' }: { text?: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-zinc-200/90 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-300/80 dark:border-zinc-700">
      <span>🔒</span>
      <span>{text}</span>
    </span>
  );
}

export function ModeMaintenanceBanner({ message }: { message: string }) {
  return (
    <div className="p-4 rounded-2xl bg-amber-100/90 dark:bg-amber-500/15 border border-amber-400/60 text-amber-950 dark:text-amber-200 space-y-1">
      <div className="text-xs sm:text-sm font-black flex items-center gap-1.5">
        <span>🛠️</span>
        <span>Şu An Başlatılamıyor</span>
      </div>
      <p className="text-xs font-medium opacity-90">{message}</p>
    </div>
  );
}

export function SetupModeSelector({
  modes,
  selectedModeId,
  isHost,
  accent,
  label = 'Oyun Modu',
  onSelect,
  columns = 2,
}: {
  modes: ResolvedGameMode[];
  selectedModeId: string | null;
  isHost: boolean;
  accent: SetupAccent;
  label?: string;
  onSelect: (modeId: string) => void;
  columns?: 2 | 3;
}) {
  if (modes.length === 0) return null;

  // Tek aktif ve tek görünür mod varsa sade bilgi rozeti göster (kalabalık yapma)
  if (modes.length === 1 && modes[0].status === 'active') {
    const only = modes[0];
    return (
      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-100 dark:bg-[#27272a] border border-zinc-200 dark:border-zinc-700 text-xs font-extrabold text-zinc-700 dark:text-zinc-200">
        <span>{only.icon}</span>
        <span>{only.label}</span>
      </div>
    );
  }

  const gridClass =
    columns === 3
      ? 'grid grid-cols-1 sm:grid-cols-3 gap-2.5'
      : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5';

  return (
    <div className="space-y-2">
      <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
        {label}
      </label>
      <div className={gridClass}>
        {modes.map((m) => {
          const isMaintenance = m.status === 'maintenance';
          const isComingSoon = m.status === 'coming_soon';
          const isLocked = !m.isPlayable;
          const isSelected = !isLocked && selectedModeId === m.id;
          const canClick = isHost && m.isPlayable;

          return (
            <button
              key={m.id}
              type="button"
              disabled={!canClick}
              onClick={() => {
                if (!canClick) return;
                onSelect(m.id);
              }}
              className={`p-3.5 rounded-2xl border text-left transition ${
                canClick ? 'bento-press cursor-pointer' : 'cursor-default'
              } ${
                isMaintenance
                  ? 'bg-zinc-100/70 dark:bg-zinc-900/60 border-amber-400/50 dark:border-amber-500/40 text-zinc-500 dark:text-zinc-400 opacity-80'
                  : isComingSoon && isLocked
                  ? 'bg-gradient-to-br from-violet-500/8 via-zinc-50/90 to-indigo-500/8 dark:from-violet-950/35 dark:via-zinc-900/75 dark:to-indigo-950/35 border-violet-400/55 dark:border-violet-500/45 text-zinc-700 dark:text-zinc-300 opacity-90'
                  : isSelected
                  ? ACCENT_SELECTED[accent]
                  : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-sm flex items-center gap-1.5 min-w-0">
                  <span>{m.icon}</span>
                  <span className="truncate">{m.label}</span>
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {m.isDraftPreview && (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                      👁️ Taslak
                    </span>
                  )}
                  {isMaintenance ? (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-zinc-950">
                      🛠️ Bakımda
                    </span>
                  ) : isComingSoon ? (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs">
                      🚀 Yakında
                    </span>
                  ) : m.badge ? (
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        isSelected
                          ? 'bg-black/15 text-current'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {m.badge}
                    </span>
                  ) : null}
                </div>
              </div>
              <p
                className={`text-[11px] mt-1 font-medium leading-snug ${
                  isMaintenance
                    ? 'text-amber-800 dark:text-amber-300'
                    : isComingSoon && !isSelected
                    ? 'font-bold text-violet-700 dark:text-violet-300'
                    : isSelected
                    ? ACCENT_SUBTEXT[accent]
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {isMaintenance
                  ? m.maintenanceMessage
                  : isComingSoon
                  ? m.comingSoonMessage
                  : m.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
