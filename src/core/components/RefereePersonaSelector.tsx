import { REFEREE_PERSONAS, normalizeRefereePersona } from '../referee';
import { sound } from '../sound';
import type { RefereePersona } from '../types';

interface RefereePersonaSelectorProps {
  value?: RefereePersona;
  isHost: boolean;
  onChange: (persona: RefereePersona) => void;
  compact?: boolean;
}

export function RefereePersonaSelector({
  value,
  isHost,
  onChange,
  compact = false,
}: RefereePersonaSelectorProps) {
  const activePersona = normalizeRefereePersona(value);

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            🎙️ Hakem Tarzı
          </span>
          {!isHost && (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-400/35">
              👀 Canlı
            </span>
          )}
        </div>
        <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
          Maç sonu yorumu & mini ünvanlar
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {REFEREE_PERSONAS.map((persona) => {
          const isSelected = persona.id === activePersona;

          return (
            <button
              key={persona.id}
              type="button"
              disabled={!isHost}
              onClick={() => {
                if (!isHost || isSelected) return;
                sound.select();
                onChange(persona.id);
              }}
              className={`min-w-0 text-left rounded-2xl border transition ${
                compact ? 'p-2.5 sm:p-3' : 'p-3 sm:p-3.5'
              } ${
                isHost ? 'bento-press cursor-pointer' : 'cursor-default'
              } ${
                isSelected
                  ? persona.activeCardClass
                  : `bg-zinc-100/80 dark:bg-[#27272a]/80 border-zinc-200 dark:border-zinc-700/80 text-zinc-700 dark:text-zinc-300 ${
                      isHost ? 'hover:border-zinc-400/70' : ''
                    }`
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-base sm:text-lg leading-none shrink-0">
                    {persona.icon}
                  </span>
                  <span className="font-extrabold text-xs sm:text-sm truncate">
                    {persona.shortName}
                  </span>
                </div>
                {isSelected && (
                  <span
                    className={`shrink-0 text-[10px] font-black px-2 py-0.5 rounded-full ${persona.pillClass}`}
                  >
                    Aktif
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-snug text-zinc-600 dark:text-zinc-400 line-clamp-2">
                {persona.tagline}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
