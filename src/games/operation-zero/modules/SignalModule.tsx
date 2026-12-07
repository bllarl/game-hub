import { useEffect, useState } from 'react';
import { sound } from '../../../core/sound';
import type { SignalModuleData } from '../types';

export interface SignalModuleProps {
  module: SignalModuleData;
  solved: boolean;
  disabled?: boolean;
  onSolve: () => void;
  onStrike: (reason: string) => void;
}

const SHORT_ON_MS = 240;
const LONG_ON_MS = 720;
const PULSE_GAP_MS = 240;
const CYCLE_PAUSE_MS = 1200;

export function SignalModule({
  module,
  solved,
  disabled = false,
  onSolve,
  onStrike,
}: SignalModuleProps) {
  const frequencies =
    module.availableFrequencies && module.availableFrequencies.length > 0
      ? module.availableFrequencies
      : [module.targetFrequency];

  const [freqIdx, setFreqIdx] = useState<number>(() =>
    Math.min(Math.max(0, module.initialFreqIndex || 0), frequencies.length - 1)
  );
  const [lampOn, setLampOn] = useState(false);
  const [activePulseIdx, setActivePulseIdx] = useState<number>(-1);
  const [inCyclePause, setInCyclePause] = useState(false);
  const [wrongFlash, setWrongFlash] = useState(false);

  // Kısa / Uzun ışık döngüsü
  useEffect(() => {
    if (solved) {
      setLampOn(false);
      setActivePulseIdx(-1);
      setInCyclePause(false);
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const pattern = module.pattern;

    function runStep(stepIdx: number) {
      if (cancelled) return;
      if (stepIdx >= pattern.length) {
        setLampOn(false);
        setActivePulseIdx(-1);
        setInCyclePause(true);
        timer = setTimeout(() => runStep(0), CYCLE_PAUSE_MS);
        return;
      }

      setInCyclePause(false);
      setActivePulseIdx(stepIdx);
      setLampOn(true);
      const onDuration = pattern[stepIdx] === 'long' ? LONG_ON_MS : SHORT_ON_MS;

      timer = setTimeout(() => {
        if (cancelled) return;
        setLampOn(false);
        timer = setTimeout(() => runStep(stepIdx + 1), PULSE_GAP_MS);
      }, onDuration);
    }

    timer = setTimeout(() => runStep(0), 350);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [module.pattern, solved]);

  const currentFreq = frequencies[freqIdx] || frequencies[0];
  const displayFrequency = solved ? module.targetFrequency : currentFreq;

  function stepFreq(delta: -1 | 1) {
    if (solved || disabled) return;
    sound.spinTick();
    setFreqIdx((prev) => (prev + delta + frequencies.length) % frequencies.length);
  }

  function handleConfirm() {
    if (solved || disabled) return;
    if (currentFreq === module.targetFrequency) {
      onSolve();
    } else {
      sound.wrong();
      setWrongFlash(true);
      setTimeout(() => setWrongFlash(false), 600);
      onStrike(`${currentFreq} MHz yanlış frekans!`);
    }
  }

  return (
    <div className="space-y-3">
      {/* Sinyal Işığı Paneli */}
      <div className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-zinc-400">
          <span>Gelen Sinyal (4 Atım)</span>
          <span className="font-mono text-[10px] text-amber-300/90">
            {solved
              ? 'KİLİTLENDİ'
              : inCyclePause
              ? '↻ Döngü yenileniyor...'
              : activePulseIdx >= 0
              ? `Atım ${activePulseIdx + 1} / 4`
              : 'Hazır'}
          </span>
        </div>

        <div className="flex items-center justify-center gap-4 py-1">
          {/* Ana Sinyal Lambası */}
          <div
            className={`w-16 h-16 rounded-full border-4 flex items-center justify-center transition-all duration-75 ${
              solved
                ? 'bg-emerald-400 border-emerald-200 shadow-[0_0_24px_rgba(52,211,153,0.85)]'
                : lampOn
                ? 'bg-amber-400 border-yellow-200 shadow-[0_0_32px_rgba(251,191,36,0.95)] scale-105'
                : 'bg-zinc-900 border-zinc-700'
            }`}
          >
            <span className="text-xl select-none">
              {solved ? '✅' : lampOn ? '⚡' : '📡'}
            </span>
          </div>

          {/* 4 Atım Adım Göstergesi */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              {[0, 1, 2, 3].map((i) => {
                const isActive = !solved && activePulseIdx === i;
                return (
                  <span
                    key={i}
                    className={`w-6 h-6 rounded-lg font-mono text-[11px] font-black flex items-center justify-center border transition ${
                      solved
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : isActive && lampOn
                        ? 'bg-amber-400 border-yellow-200 text-zinc-950 scale-110'
                        : isActive
                        ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                    }`}
                  >
                    {i + 1}
                  </span>
                );
              })}
            </div>
            <div className="text-[10px] text-zinc-400">
              Kısa (•) veya Uzun (—) yanışları takip et
            </div>
          </div>
        </div>
      </div>

      {/* Frekans Ayarlayıcı */}
      <div
        className={`flex items-center gap-2 p-2 rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 border transition ${
          wrongFlash
            ? 'border-rose-500 animate-shake'
            : solved
            ? 'border-emerald-500/50 bg-emerald-500/8'
            : 'border-zinc-200 dark:border-zinc-800'
        }`}
      >
        <button
          type="button"
          disabled={solved || disabled}
          onClick={() => stepFreq(-1)}
          aria-label="Önceki frekans"
          className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-800 hover:bg-indigo-50 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 font-black text-sm text-zinc-800 dark:text-zinc-100 transition cursor-pointer disabled:opacity-40 shrink-0"
        >
          ◀
        </button>

        <div className="flex-1 min-w-0 text-center py-1 rounded-xl bg-zinc-950 border border-zinc-800">
          <div className="font-mono text-lg sm:text-xl font-black text-emerald-400 tracking-wider">
            {displayFrequency} <span className="text-xs text-emerald-300/80">MHz</span>
          </div>
        </div>

        <button
          type="button"
          disabled={solved || disabled}
          onClick={() => stepFreq(1)}
          aria-label="Sonraki frekans"
          className="w-11 h-11 rounded-xl bg-white dark:bg-zinc-800 hover:bg-indigo-50 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 font-black text-sm text-zinc-800 dark:text-zinc-100 transition cursor-pointer disabled:opacity-40 shrink-0"
        >
          ▶
        </button>
      </div>

      <button
        type="button"
        disabled={solved || disabled}
        onClick={handleConfirm}
        className={`w-full py-2.5 px-4 rounded-xl font-display font-extrabold text-xs tracking-wide transition cursor-pointer disabled:opacity-50 ${
          solved
            ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
            : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-[0_3px_0_#312e81] active:translate-y-0.5'
        }`}
      >
        {solved
          ? `✅ Frekans Kilitlendi (${displayFrequency} MHz)`
          : `📡 ${displayFrequency} MHz Frekansını Kilitle`}
      </button>
    </div>
  );
}
