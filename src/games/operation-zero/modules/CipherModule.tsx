import { useState } from 'react';
import { sound } from '../../../core/sound';
import type { CipherModuleData } from '../types';

export interface CipherModuleProps {
  module: CipherModuleData;
  solved: boolean;
  disabled?: boolean;
  onSolve: () => void;
  onStrike: (reason: string) => void;
}

export function CipherModule({
  module,
  solved,
  disabled = false,
  onSolve,
  onStrike,
}: CipherModuleProps) {
  const [indices, setIndices] = useState<[number, number, number]>(module.initialIndices);
  const [wrongFlash, setWrongFlash] = useState(false);

  const getColLetters = (colIdx: 0 | 1 | 2): string[] =>
    module.columns[colIdx]?.letters || ['A', 'B', 'C', 'D', 'E'];

  const displayedLetters = solved
    ? module.targetCode.split('')
    : [
        getColLetters(0)[indices[0]] || 'A',
        getColLetters(1)[indices[1]] || 'A',
        getColLetters(2)[indices[2]] || 'A',
      ];

  function stepWheel(colIdx: 0 | 1 | 2, delta: -1 | 1) {
    if (solved || disabled) return;
    sound.spinTick();
    setIndices((prev) => {
      const next: [number, number, number] = [...prev] as [number, number, number];
      const len = Math.max(1, getColLetters(colIdx).length);
      next[colIdx] = (next[colIdx] + delta + len) % len;
      return next;
    });
  }

  function handleSubmit() {
    if (solved || disabled) return;
    const candidate = displayedLetters.join('');
    if (candidate === module.targetCode) {
      onSolve();
    } else {
      sound.wrong();
      setWrongFlash(true);
      setTimeout(() => setWrongFlash(false), 600);
      onStrike(`"${candidate}" geçerli şifre kodu değil!`);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
        <span>3 sütunu çevirip geçerli kodu kur</span>
        <span className="font-mono">Her sütun 5 harf</span>
      </div>

      <div
        className={`p-3 rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 border transition ${
          wrongFlash
            ? 'border-rose-500 animate-shake'
            : solved
            ? 'border-emerald-500/50 bg-emerald-500/8'
            : 'border-zinc-200 dark:border-zinc-800'
        }`}
      >
        <div className="grid grid-cols-3 gap-2.5">
          {([0, 1, 2] as const).map((colIdx) => {
            const currentPos = indices[colIdx];
            const letter = displayedLetters[colIdx];
            return (
              <div key={colIdx} className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  disabled={solved || disabled}
                  onClick={() => stepWheel(colIdx, -1)}
                  aria-label={`${colIdx + 1}. sütun önceki harf`}
                  className="w-full py-1.5 rounded-xl bg-white dark:bg-zinc-800 hover:bg-indigo-50 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 text-xs font-black text-zinc-700 dark:text-zinc-200 transition cursor-pointer disabled:opacity-40 select-none"
                >
                  ▲
                </button>

                <div
                  className={`w-full h-14 rounded-xl border-2 flex items-center justify-center font-mono text-2xl font-black select-none ${
                    solved
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-200'
                      : 'bg-zinc-950 text-amber-300 border-zinc-700 shadow-inner'
                  }`}
                >
                  {letter}
                </div>

                <button
                  type="button"
                  disabled={solved || disabled}
                  onClick={() => stepWheel(colIdx, 1)}
                  aria-label={`${colIdx + 1}. sütun sonraki harf`}
                  className="w-full py-1.5 rounded-xl bg-white dark:bg-zinc-800 hover:bg-indigo-50 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 text-xs font-black text-zinc-700 dark:text-zinc-200 transition cursor-pointer disabled:opacity-40 select-none"
                >
                  ▼
                </button>

                <span className="text-[10px] font-mono font-bold text-zinc-500 dark:text-zinc-400">
                  {currentPos + 1}/5
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        disabled={solved || disabled}
        onClick={handleSubmit}
        className={`w-full py-2.5 px-4 rounded-xl font-display font-extrabold text-xs tracking-wide transition cursor-pointer disabled:opacity-50 ${
          solved
            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
            : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-[0_3px_0_#312e81] active:translate-y-0.5'
        }`}
      >
        {solved ? `✅ Kilit Açıldı (${module.targetCode})` : `✓ "${displayedLetters.join('')}" Kodunu Onayla`}
      </button>
    </div>
  );
}
