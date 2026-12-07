import { useState } from 'react';
import { sound } from '../../../core/sound';
import { KEYPAD_SYMBOLS } from '../generator';
import type { KeypadModuleData } from '../types';

export interface KeypadModuleProps {
  module: KeypadModuleData;
  solved: boolean;
  disabled?: boolean;
  onSolve: () => void;
  onStrike: (reason: string) => void;
}

export function KeypadModule({
  module,
  solved,
  disabled = false,
  onSolve,
  onStrike,
}: KeypadModuleProps) {
  const [pressedIds, setPressedIds] = useState<string[]>([]);
  const [wrongId, setWrongId] = useState<string | null>(null);

  function handlePress(symId: string) {
    if (solved || disabled || pressedIds.includes(symId)) return;
    const expectedId = module.correctOrder[pressedIds.length];

    if (symId === expectedId) {
      sound.select();
      const next = [...pressedIds, symId];
      setPressedIds(next);
      if (next.length >= module.correctOrder.length) {
        onSolve();
      }
    } else {
      sound.wrong();
      setWrongId(symId);
      setTimeout(() => setWrongId((prev) => (prev === symId ? null : prev)), 600);
      const sym = KEYPAD_SYMBOLS[symId];
      onStrike(`Yanlış sembol sırası (${sym?.glyph || symId})!`);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
        <span>Doğru sırayla 4 sembole bas</span>
        <div className="flex items-center gap-1">
          {module.correctOrder.map((_, idx) => {
            const lit = solved || idx < pressedIds.length;
            return (
              <span
                key={idx}
                className={`w-2.5 h-2.5 rounded-full border transition ${
                  lit
                    ? 'bg-emerald-500 border-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.8)]'
                    : 'bg-zinc-200 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700'
                }`}
              />
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {module.symbols.map((symId) => {
          const def = KEYPAD_SYMBOLS[symId] || { id: symId, glyph: symId, hint: symId };
          const stepIndex = pressedIds.indexOf(symId);
          const isLit = solved || stepIndex !== -1;
          const isWrong = wrongId === symId;

          return (
            <button
              key={symId}
              type="button"
              disabled={solved || disabled || isLit}
              onClick={() => handlePress(symId)}
              title={def.hint}
              aria-label={`Sembol ${def.hint}`}
              className={`relative min-h-[82px] rounded-2xl border-2 flex flex-col items-center justify-center gap-1 transition select-none touch-manipulation ${
                isLit
                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-200 shadow-inner'
                  : isWrong
                  ? 'bg-rose-500/20 border-rose-500 text-rose-700 dark:text-rose-200 animate-shake'
                  : 'bg-zinc-50 dark:bg-zinc-900 hover:bg-indigo-50/70 dark:hover:bg-zinc-800 border-zinc-300 dark:border-zinc-700 hover:border-indigo-400 text-zinc-900 dark:text-white shadow-[0_4px_0_rgba(0,0,0,0.16)] active:translate-y-0.5 cursor-pointer'
              }`}
            >
              {/* Üst LED çubuğu */}
              <span
                className={`w-8 h-1.5 rounded-full transition ${
                  isLit
                    ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]'
                    : isWrong
                    ? 'bg-rose-500'
                    : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
              />
              <span className="text-3xl sm:text-4xl font-black leading-none py-0.5">
                {def.glyph}
              </span>
              {stepIndex !== -1 && (
                <span className="absolute top-1.5 right-2 text-[10px] font-mono font-black text-emerald-600 dark:text-emerald-300">
                  #{stepIndex + 1}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
