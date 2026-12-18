const STORAGE_MUTE_KEY = 'gamehub_sound_muted';

// Pentatonik gam (seri/kombo yükselişleri için: C5 -> D5 -> E5 -> G5 -> A5 -> C6)
const PENTATONIC_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

let cachedMuted: boolean | null = null;
let sharedCtx: AudioContext | null = null;
let masterOut: GainNode | null = null;
let sharedNoiseBuffer: AudioBuffer | null = null;

export function getMuted(): boolean {
  if (cachedMuted !== null) return cachedMuted;
  try {
    cachedMuted = localStorage.getItem(STORAGE_MUTE_KEY) === 'true';
  } catch {
    cachedMuted = false;
  }
  return cachedMuted;
}

export function setMuted(muted: boolean): void {
  cachedMuted = muted;
  try {
    localStorage.setItem(STORAGE_MUTE_KEY, String(muted));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('gamehub:sound-changed', { detail: { muted } })
      );
    }
  } catch {
    // ignore
  }
}

function getAudioEngine(): { ctx: AudioContext; out: GainNode } | null {
  if (getMuted() || typeof window === 'undefined') return null;

  try {
    if (!sharedCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      sharedCtx = new AudioCtx();
      const compressor = sharedCtx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, sharedCtx.currentTime);
      compressor.knee.setValueAtTime(18, sharedCtx.currentTime);
      compressor.ratio.setValueAtTime(6, sharedCtx.currentTime);

      masterOut = sharedCtx.createGain();
      masterOut.gain.setValueAtTime(0.85, sharedCtx.currentTime);

      masterOut.connect(compressor);
      compressor.connect(sharedCtx.destination);
    }

    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {});
    }

    return masterOut ? { ctx: sharedCtx, out: masterOut } : null;
  } catch {
    return null;
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedNoiseBuffer && sharedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return sharedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.4);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  sharedNoiseBuffer = buffer;
  return buffer;
}

interface ToneOptions {
  freq: number;
  endFreq?: number;
  type?: OscillatorType;
  startOffset?: number;
  duration: number;
  volume?: number;
  filterFreq?: number;
}

function playTone(opts: ToneOptions) {
  const engine = getAudioEngine();
  if (!engine) return;

  const { ctx, out } = engine;
  const start = ctx.currentTime + (opts.startOffset ?? 0);
  const end = start + opts.duration;
  const vol = opts.volume ?? 0.12;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.freq, start);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), end);
  }

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(vol, start + Math.min(0.012, opts.duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.filterFreq, start);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(out);
  osc.start(start);
  osc.stop(end + 0.01);
}

function playNoise(duration: number, filterFreq: number, volume = 0.08, startOffset = 0) {
  const engine = getAudioEngine();
  if (!engine) return;

  const { ctx, out } = engine;
  const start = ctx.currentTime + startOffset;
  const end = start + duration;

  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, start);
  filter.Q.setValueAtTime(1.4, start);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);

  src.start(start);
  src.stop(end + 0.01);
}

export const sound = {
  /** Tok, ahşap/arcade hisli tıklama */
  select() {
    playTone({ freq: 540, endFreq: 310, type: 'triangle', duration: 0.055, volume: 0.13, filterFreq: 1800 });
    playTone({ freq: 880, endFreq: 660, type: 'sine', duration: 0.035, volume: 0.045 });
  },

  /** Doğru cevap — streak verilirse pentatonik gamda tırmanır */
  correct(streak = 0) {
    const base = PENTATONIC_SCALE[Math.min(Math.max(0, streak), PENTATONIC_SCALE.length - 1)];
    playTone({ freq: base, type: 'triangle', duration: 0.16, volume: 0.13, filterFreq: 2800 });
    playTone({
      freq: base * 1.25,
      type: 'sine',
      startOffset: 0.07,
      duration: 0.24,
      volume: 0.14,
    });
    playTone({
      freq: base * 1.5,
      type: 'sine',
      startOffset: 0.13,
      duration: 0.28,
      volume: 0.09,
    });
  },

  /** Yanlış cevap — kulak tırmalamayan yumuşak alçalan çift nota */
  wrong() {
    playTone({ freq: 300, endFreq: 235, type: 'triangle', duration: 0.16, volume: 0.14, filterFreq: 900 });
    playTone({
      freq: 225,
      endFreq: 160,
      type: 'sawtooth',
      startOffset: 0.11,
      duration: 0.24,
      volume: 0.085,
      filterFreq: 700,
    });
  },

  /** Son 5 saniye gerilim tiki + hafif kalp atışı bası */
  urgentTick() {
    playTone({ freq: 920, endFreq: 760, type: 'triangle', duration: 0.045, volume: 0.1 });
    playTone({ freq: 105, endFreq: 52, type: 'sine', duration: 0.09, volume: 0.16 });
  },

  /** Normal hafif tik (gerekirse) */
  tick() {
    playTone({ freq: 680, endFreq: 520, type: 'triangle', duration: 0.04, volume: 0.08 });
  },

  /** Uzatma turu dramatik yükselişi */
  tieBreaker() {
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((freq, i) => {
      playTone({
        freq,
        type: 'triangle',
        startOffset: i * 0.075,
        duration: 0.24,
        volume: 0.13,
        filterFreq: 2400,
      });
    });
  },

  /** Oyun sonu zafer arpeji */
  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1174.66];
    notes.forEach((freq, i) => {
      playTone({
        freq,
        type: i === notes.length - 1 ? 'sine' : 'triangle',
        startOffset: i * 0.085,
        duration: i === notes.length - 1 ? 0.55 : 0.22,
        volume: 0.13,
        filterFreq: 3200,
      });
    });
  },

  /** İsim Şehir harf çarkı mekanik tıkı */
  spinTick() {
    const jitter = (Math.random() - 0.5) * 90;
    playTone({
      freq: 560 + jitter,
      endFreq: 280,
      type: 'triangle',
      duration: 0.038,
      volume: 0.1,
      filterFreq: 1900,
    });
  },

  /** İsim Şehir harf kilitlenme akoru */
  spinStop() {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      playTone({
        freq,
        type: 'sine',
        startOffset: i * 0.045,
        duration: 0.3,
        volume: 0.11,
      });
    });
  },

  /** Anlık tepki balonu kabarcık sesi */
  reaction() {
    playTone({ freq: 340, endFreq: 780, type: 'sine', duration: 0.095, volume: 0.11 });
    playTone({ freq: 880, endFreq: 1120, type: 'sine', startOffset: 0.055, duration: 0.06, volume: 0.06 });
  },

  /** Odaya yeni oyuncu katıldığında sıcak karşılama zili */
  playerJoin() {
    playTone({ freq: 659.25, type: 'sine', duration: 0.14, volume: 0.09 });
    playTone({ freq: 880.0, type: 'sine', startOffset: 0.08, duration: 0.22, volume: 0.1 });
  },

  /** Konfeti patlama efekti */
  confetti() {
    playNoise(0.16, 2200, 0.09, 0);
    playNoise(0.14, 3400, 0.06, 0.09);
    playTone({ freq: 1174.66, endFreq: 1567.98, type: 'sine', startOffset: 0.04, duration: 0.18, volume: 0.07 });
  },

  /** Faz geçişi yumuşak hava efekti */
  swoosh() {
    playNoise(0.14, 1100, 0.055, 0);
  },

  /** Kart çevirme / açma sesi */
  flip() {
    playTone({ freq: 420, endFreq: 690, type: 'triangle', duration: 0.06, volume: 0.1, filterFreq: 1600 });
  },

  /** Patlama / mayın sesi (Mayına Bastın uyumluluğu için) */
  boom() {
    playTone({ freq: 130, endFreq: 36, type: 'sawtooth', duration: 0.38, volume: 0.2, filterFreq: 380 });
    playNoise(0.32, 420, 0.16, 0);
  },

  /** Neşeli maymun tepkisi efekti */
  monkey() {
    playTone({ freq: 420, endFreq: 860, type: 'triangle', startOffset: 0, duration: 0.085, volume: 0.13, filterFreq: 2400 });
    playTone({ freq: 880, endFreq: 520, type: 'sine', startOffset: 0.085, duration: 0.08, volume: 0.11 });
    playTone({ freq: 560, endFreq: 1080, type: 'triangle', startOffset: 0.17, duration: 0.11, volume: 0.13, filterFreq: 2600 });
  },
};

export type ReactionSoundEffect =
  | 'default'
  | 'monkey'
  | 'confetti'
  | 'swoosh'
  | 'boom'
  | 'correct'
  | 'none';

export function playReactionSound(effect?: ReactionSoundEffect): void {
  switch (effect) {
    case 'none':
      return;
    case 'monkey':
      sound.monkey();
      return;
    case 'confetti':
      sound.confetti();
      return;
    case 'swoosh':
      sound.swoosh();
      return;
    case 'boom':
      sound.boom();
      return;
    case 'correct':
      sound.correct(1);
      return;
    default:
      sound.reaction();
  }
}