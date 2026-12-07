import { useState } from 'react';
import { sound } from '../../../core/sound';
import { WIRE_COLOR_META } from '../generator';
import type { WiresModuleData } from '../types';

export interface WiresModuleProps {
  module: WiresModuleData;
  solved: boolean;
  disabled?: boolean;
  onSolve: () => void;
  onStrike: (reason: string) => void;
}

export function WiresModule({
  module,
  solved,
  disabled = false,
  onSolve,
  onStrike,
}: WiresModuleProps) {
  const [cutIndices, setCutIndices] = useState<number[]>([]);
  const [wrongIndex, setWrongIndex] = useState<number | null>(null);

  function handleCut(idx: number) {
    if (solved || disabled || cutIndices.includes(idx)) return;
    setCutIndices((prev) => [...prev, idx]);

    if (idx === module.correctIndex) {
      onSolve();
    } else {
      sound.wrong();
      setWrongIndex(idx);
      setTimeout(() => setWrongIndex((prev) => (prev === idx ? null : prev)), 650);
      const colorLabel = WIRE_COLOR_META[module.wires[idx]].label;
      onStrike(`${idx + 1}. kablo (${colorLabel}) yanlış kesildi!`);
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
        <span>{module.wires.length} Kablo</span>
        <span>Kesmek için kabloya dokun</span>
      </div>

      <div className="space-y-2">
        {module.wires.map((color, idx) => {
          const meta = WIRE_COLOR_META[color];
          const isCut = cutIndices.includes(idx) || (solved && idx === module.correctIndex);
          const isRightCut = solved && idx === module.correctIndex;
          const isWrongFlash = wrongIndex === idx;

          return (
            <button
              key={idx}
              type="button"
              disabled={solved || disabled || isCut}
              onClick={() => handleCut(idx)}
              aria-label={`${idx + 1}. kablo, ${meta.label}`}
              className={`group w-full flex items-center gap-2.5 p-2 rounded-xl border transition select-none ${
                isRightCut
                  ? 'bg-emerald-500/12 border-emerald-500/45'
                  : isWrongFlash
                  ? 'bg-rose-500/20 border-rose-500 animate-shake'
                  : isCut
                  ? 'bg-zinc-100/70 dark:bg-zinc-900/40 border-zinc-200 dark:border-zinc-800 opacity-65'
                  : 'bg-zinc-50 dark:bg-zinc-900/70 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 border-zinc-200 dark:border-zinc-800 hover:border-indigo-400/60 cursor-pointer active:scale-[0.99]'
              }`}
            >
              {/* Sol terminal + sıra numarası */}
              <span className="w-6 h-6 rounded-lg bg-zinc-200 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 font-mono text-xs font-black text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0">
                {idx + 1}
              </span>

              {/* Kablo gövdesi */}
              <div className="flex-1 min-w-0 flex items-center">
                {isCut ? (
                  <div className="w-full flex items-center justify-between gap-2">
                    <div
                      className={`h-3.5 flex-1 rounded-l-full bg-gradient-to-b border ${meta.wireClass}`}
                    />
                    <span className="text-xs font-black shrink-0 px-1 text-zinc-500 dark:text-zinc-400">
                      {isRightCut ? '✅' : '✂️'}
                    </span>
                    <div
                      className={`h-3.5 flex-1 rounded-r-full bg-gradient-to-b border ${meta.wireClass}`}
                    />
                  </div>
                ) : (
                  <div
                    className={`w-full h-3.5 rounded-full bg-gradient-to-b border shadow-xs group-hover:brightness-110 transition ${meta.wireClass}`}
                  />
                )}
              </div>

              {/* Renk etiketi (renk körlüğü dostu) */}
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border shrink-0 min-w-[54px] text-center ${meta.pillClass}`}
              >
                {meta.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
