import { useEffect, useRef, useState } from 'react';
import { sound } from '../../../core/sound';
import { BUTTON_COLOR_META, STRIP_COLOR_META } from '../generator';
import type { ButtonModuleData } from '../types';

export interface ButtonModuleProps {
  module: ButtonModuleData;
  solved: boolean;
  disabled?: boolean;
  /** Ekranda aktif görünen geri sayım metni (ör. "02:45") */
  formattedTimer: string;
  onSolve: () => void;
  onStrike: (reason: string) => void;
}

const HOLD_THRESHOLD_MS = 400;

export function ButtonModule({
  module,
  solved,
  disabled = false,
  formattedTimer,
  onSolve,
  onStrike,
}: ButtonModuleProps) {
  const [pressing, setPressing] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [wrongFlash, setWrongFlash] = useState(false);

  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressingRef = useRef(false);
  const holdingRef = useRef(false);
  const timerStrRef = useRef(formattedTimer);

  useEffect(() => {
    timerStrRef.current = formattedTimer;
  }, [formattedTimer]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    };
  }, []);

  function clearPressState() {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    pressingRef.current = false;
    holdingRef.current = false;
    setPressing(false);
    setIsHolding(false);
  }

  function triggerWrong(reason: string) {
    sound.wrong();
    setWrongFlash(true);
    setTimeout(() => setWrongFlash(false), 600);
    onStrike(reason);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (solved || disabled || pressingRef.current) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Bazı tarayıcılarda desteklenmeyebilir
    }

    sound.select();
    pressingRef.current = true;
    holdingRef.current = false;
    setPressing(true);
    setIsHolding(false);

    holdTimerRef.current = setTimeout(() => {
      if (!pressingRef.current) return;
      holdingRef.current = true;
      setIsHolding(true);
      sound.tick();
    }, HOLD_THRESHOLD_MS);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    if (!pressingRef.current) return;
    e.preventDefault();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const wasHolding = holdingRef.current;
    clearPressState();

    if (solved || disabled) return;

    if (!wasHolding) {
      // Tek tık (hemen bas ve bırak)
      if (module.expectedAction === 'tap') {
        onSolve();
      } else {
        triggerWrong('Bu butonu basılı tutup şerit rengine bakman gerekiyordu!');
      }
      return;
    }

    // Basılı tutup bırakma
    if (module.expectedAction !== 'hold') {
      triggerWrong('Bu butona basılı tutmak yerine tek tık yapman gerekiyordu!');
      return;
    }

    const activeTimer = timerStrRef.current;
    if (activeTimer.includes(module.releaseDigit)) {
      onSolve();
    } else {
      triggerWrong(
        `${STRIP_COLOR_META[module.stripColor].label} şerit için yanlış sayaç anında (${activeTimer}) bırakıldı!`
      );
    }
  }

  function handlePointerCancel() {
    clearPressState();
  }

  const btnMeta = BUTTON_COLOR_META[module.color];
  const stripMeta = STRIP_COLOR_META[module.stripColor];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
        <span>Renk: {btnMeta.label}</span>
        <span>
          {isHolding
            ? `Şerit: ${stripMeta.label} • Sayaç: ${formattedTimer}`
            : 'Tek tık veya basılı tut'}
        </span>
      </div>

      <div
        className={`flex items-center justify-center gap-4 p-4 rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/80 border transition ${
          wrongFlash
            ? 'border-rose-500 animate-shake'
            : solved
            ? 'border-emerald-500/50 bg-emerald-500/8'
            : 'border-zinc-200 dark:border-zinc-800'
        }`}
      >
        {/* Ana Güvenlik Butonu */}
        <button
          type="button"
          disabled={solved || disabled}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onContextMenu={(e) => e.preventDefault()}
          aria-label={`${btnMeta.label} buton, üzerinde ${module.label} yazıyor`}
          className={`w-36 h-36 sm:w-40 sm:h-40 rounded-full border-4 bg-gradient-to-b font-display font-black text-base sm:text-lg tracking-wider flex flex-col items-center justify-center text-center px-3 touch-none select-none transition-transform cursor-pointer disabled:cursor-default ${
            btnMeta.btnClass
          } ${
            pressing
              ? `translate-y-1.5 shadow-none ring-4 ${btnMeta.ringClass} scale-[0.97]`
              : 'hover:brightness-105'
          } ${solved ? 'opacity-80' : ''}`}
        >
          <span className="leading-tight drop-shadow-xs">{module.label}</span>
          {isHolding && !solved && (
            <span className="mt-1.5 px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-mono font-bold tracking-normal">
              BASILI ({formattedTimer})
            </span>
          )}
        </button>

        {/* Yan Işıklı Şerit Göstergesi */}
        <div className="flex flex-col items-center gap-2 shrink-0">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Şerit
          </span>
          <div className="w-8 h-28 rounded-full p-1.5 bg-zinc-900 dark:bg-black border-2 border-zinc-700 flex items-stretch justify-center shadow-inner">
            <div
              className={`w-full rounded-full border transition-all duration-150 ${
                isHolding
                  ? stripMeta.glowClass
                  : solved
                  ? 'bg-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.85)] border-emerald-200'
                  : 'bg-zinc-800 border-zinc-700'
              }`}
            />
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border min-w-[54px] text-center transition ${
              isHolding
                ? stripMeta.badgeClass
                : 'bg-zinc-200/70 dark:bg-zinc-800 text-zinc-500 border-zinc-300 dark:border-zinc-700'
            }`}
          >
            {isHolding ? stripMeta.label : solved ? 'Kilitli' : 'Kapalı'}
          </span>
        </div>
      </div>
    </div>
  );
}
