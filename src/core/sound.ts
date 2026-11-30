let audioCtx: AudioContext | null = null;
let isMuted = false;

function getCtx(): AudioContext | null {
  if (isMuted || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

export function setMuted(muted: boolean) {
  isMuted = muted;
}

export function getMuted(): boolean {
  return isMuted;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'sine',
  volume = 0.15,
  delay = 0
) {
  const ctx = getCtx();
  if (!ctx) return;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const startTime = ctx.currentTime + delay;

  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(volume, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration);
}

export const sound = {
  select: () => playTone(520, 0.08, 'triangle', 0.12),
  tick: () => playTone(880, 0.05, 'sine', 0.08),
  urgentTick: () => playTone(1100, 0.09, 'square', 0.08),
  correct: () => {
    playTone(523.25, 0.12, 'triangle', 0.16, 0);
    playTone(659.25, 0.12, 'triangle', 0.16, 0.1);
    playTone(783.99, 0.25, 'triangle', 0.18, 0.2);
  },
  wrong: () => {
    playTone(300, 0.18, 'sawtooth', 0.12, 0);
    playTone(220, 0.3, 'sawtooth', 0.12, 0.15);
  },
  win: () => {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => playTone(n, 0.22, 'triangle', 0.18, i * 0.11));
  },
  tieBreaker: () => {
    playTone(440, 0.15, 'sawtooth', 0.12, 0);
    playTone(554.37, 0.15, 'sawtooth', 0.12, 0.15);
    playTone(659.25, 0.3, 'sawtooth', 0.14, 0.3);
  },
};