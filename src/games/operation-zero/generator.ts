import type {
  ButtonColor,
  ButtonLabel,
  ButtonModuleData,
  ButtonRule,
  ButtonRuleCondition,
  CipherModuleData,
  DeviceInfo,
  DynamicButtonManual,
  DynamicCipherManual,
  DynamicKeypadManual,
  DynamicManualBundle,
  DynamicSignalEntry,
  DynamicSignalManual,
  DynamicWiresManual,
  FullDynamicManual,
  IndicatorLabel,
  KeypadModuleData,
  ModuleType,
  OperationDifficulty,
  OperationModuleData,
  SignalModuleData,
  SignalPulse,
  StripColor,
  TeamGrade,
  WireColor,
  WiresModuleData,
  WiresRule,
  WiresRuleCondition,
  WiresRuleTarget,
} from './types';

// =========================================================================
// TOHUMLU DETERMINİSTİK PRNG (`mulberry32`)
// =========================================================================

export type RngFn = () => number;

export function createSeededRng(seed: number): RngFn {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRandomSeed(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] || 1;
  }
  return Math.floor(Math.random() * 0xffffffff) >>> 0 || 1;
}

export function formatRevisionCode(seed: number): string {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let v = (seed ^ 0x9e3779b9) >>> 0;
  let out = '#';
  for (let i = 0; i < 4; i++) {
    out += chars[v % chars.length];
    v = Math.floor(v / chars.length) ^ ((seed >>> (i * 5)) + 17);
    v = v >>> 0;
  }
  return out;
}

function randInt(rng: RngFn, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pickOne<T>(rng: RngFn, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)];
}

function shuffle<T>(rng: RngFn, list: readonly T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// =========================================================================
// GÖRSEL METADATA & GENİŞ SEMBOL / KELİME / SİNYAL HAVUZLARI
// =========================================================================

export const MODULE_META: Record<
  ModuleType,
  { title: string; icon: string; shortLabel: string }
> = {
  wires: { title: 'Kablo Devresi', icon: '🔌', shortLabel: 'Kablo' },
  keypad: { title: 'Sembol Tuş Takımı', icon: '🔣', shortLabel: 'Sembol' },
  button: { title: 'Güvenlik Butonu', icon: '🔴', shortLabel: 'Buton' },
  cipher: { title: 'Şifre Çarkı', icon: '🔐', shortLabel: 'Şifre' },
  signal: { title: 'Sinyal Frekansı', icon: '📡', shortLabel: 'Sinyal' },
};

export const ALL_MODULE_TYPES: ModuleType[] = [
  'wires',
  'keypad',
  'button',
  'cipher',
  'signal',
];

export const WIRE_COLOR_META: Record<
  WireColor,
  {
    label: string;
    short: string;
    wireClass: string;
    pillClass: string;
  }
> = {
  red: {
    label: 'Kırmızı',
    short: 'K',
    wireClass: 'from-rose-600 via-red-500 to-rose-600 border-rose-800',
    pillClass: 'bg-rose-500 text-white border-rose-700',
  },
  blue: {
    label: 'Mavi',
    short: 'M',
    wireClass: 'from-blue-600 via-sky-500 to-blue-600 border-blue-800',
    pillClass: 'bg-sky-500 text-white border-sky-700',
  },
  yellow: {
    label: 'Sarı',
    short: 'S',
    wireClass: 'from-amber-400 via-yellow-300 to-amber-400 border-amber-600',
    pillClass: 'bg-amber-400 text-zinc-950 border-amber-600',
  },
  white: {
    label: 'Beyaz',
    short: 'B',
    wireClass: 'from-zinc-100 via-white to-zinc-200 border-zinc-400',
    pillClass: 'bg-zinc-100 text-zinc-900 border-zinc-400',
  },
  black: {
    label: 'Siyah',
    short: 'Y',
    wireClass: 'from-zinc-900 via-zinc-700 to-zinc-950 border-zinc-600',
    pillClass: 'bg-zinc-900 text-zinc-100 border-zinc-600',
  },
};

export const BUTTON_COLOR_META: Record<
  ButtonColor,
  {
    label: string;
    btnClass: string;
    ringClass: string;
  }
> = {
  red: {
    label: 'Kırmızı',
    btnClass:
      'from-rose-500 via-red-600 to-rose-700 text-white border-rose-800 shadow-[0_8px_0_#881337]',
    ringClass: 'ring-rose-500/40',
  },
  blue: {
    label: 'Mavi',
    btnClass:
      'from-sky-500 via-blue-600 to-indigo-700 text-white border-blue-900 shadow-[0_8px_0_#1e3a8a]',
    ringClass: 'ring-sky-500/40',
  },
  yellow: {
    label: 'Sarı',
    btnClass:
      'from-yellow-300 via-amber-400 to-amber-500 text-zinc-950 border-amber-700 shadow-[0_8px_0_#92400e]',
    ringClass: 'ring-amber-400/50',
  },
  white: {
    label: 'Beyaz',
    btnClass:
      'from-white via-zinc-100 to-zinc-200 text-zinc-950 border-zinc-400 shadow-[0_8px_0_#71717a]',
    ringClass: 'ring-zinc-300/60',
  },
};

export const STRIP_COLOR_META: Record<
  StripColor,
  {
    label: string;
    icon: string;
    glowClass: string;
    badgeClass: string;
    cardClass: string;
  }
> = {
  blue: {
    label: 'Mavi',
    icon: '🔵',
    glowClass: 'bg-sky-400 shadow-[0_0_24px_rgba(56,189,248,0.95)] border-sky-200',
    badgeClass: 'bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-400/50',
    cardClass: 'bg-sky-500/15 border-sky-400/45 text-sky-900 dark:text-sky-200',
  },
  yellow: {
    label: 'Sarı',
    icon: '🟡',
    glowClass: 'bg-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.95)] border-amber-100',
    badgeClass: 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-400/50',
    cardClass: 'bg-amber-500/15 border-amber-400/45 text-amber-900 dark:text-amber-200',
  },
  white: {
    label: 'Beyaz',
    icon: '⚪',
    glowClass: 'bg-white shadow-[0_0_24px_rgba(255,255,255,0.95)] border-zinc-200',
    badgeClass: 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-400/50',
    cardClass: 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200',
  },
  red: {
    label: 'Kırmızı',
    icon: '🔴',
    glowClass: 'bg-rose-500 shadow-[0_0_24px_rgba(244,63,94,0.95)] border-rose-200',
    badgeClass: 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-400/50',
    cardClass: 'bg-rose-500/15 border-rose-400/45 text-rose-900 dark:text-rose-200',
  },
};

export interface KeypadSymbolDef {
  id: string;
  glyph: string;
  hint: string;
}

/** 28 farklı geometrik / sembolik gliften oluşan geniş havuz */
export const KEYPAD_SYMBOLS: Record<string, KeypadSymbolDef> = {
  omega: { id: 'omega', glyph: 'Ω', hint: 'Omega' },
  psi: { id: 'psi', glyph: 'Ψ', hint: 'Üç Dişli' },
  starFull: { id: 'starFull', glyph: '★', hint: 'Dolu Yıldız' },
  starEmpty: { id: 'starEmpty', glyph: '☆', hint: 'Boş Yıldız' },
  copy: { id: 'copy', glyph: '©', hint: 'Çember C' },
  section: { id: 'section', glyph: '§', hint: 'Çift S' },
  diamond: { id: 'diamond', glyph: '◈', hint: 'İç İçe Karo' },
  sun: { id: 'sun', glyph: '☀', hint: 'Güneş' },
  moon: { id: 'moon', glyph: '☾', hint: 'Hilal' },
  bolt: { id: 'bolt', glyph: '⚡', hint: 'Şimşek' },
  anchor: { id: 'anchor', glyph: '⚓', hint: 'Çapa' },
  clover: { id: 'clover', glyph: '⌘', hint: 'Dörtlü Düğüm' },
  infinity: { id: 'infinity', glyph: '∞', hint: 'Sonsuzluk' },
  delta: { id: 'delta', glyph: 'Δ', hint: 'Üçgen' },
  quad: { id: 'quad', glyph: '❖', hint: 'Dörtlü Çiçek' },
  radio: { id: 'radio', glyph: '☢', hint: 'Radyasyon' },
  snow: { id: 'snow', glyph: '❄', hint: 'Kar Tanesi' },
  spade: { id: 'spade', glyph: '♠', hint: 'Maça' },
  club: { id: 'club', glyph: '♣', hint: 'Sinek' },
  heart: { id: 'heart', glyph: '♥', hint: 'Kupa' },
  lozenge: { id: 'lozenge', glyph: '♦', hint: 'Karo' },
  spark: { id: 'spark', glyph: '✦', hint: 'Dört Uçlu Yıldız' },
  hex: { id: 'hex', glyph: '⬡', hint: 'Altıgen' },
  bullseye: { id: 'bullseye', glyph: '◉', hint: 'Hedef Gözü' },
  oplus: { id: 'oplus', glyph: '⊕', hint: 'Artı Çember' },
  otimes: { id: 'otimes', glyph: '⊗', hint: 'Çarpı Çember' },
  hourglass: { id: 'hourglass', glyph: '⌛', hint: 'Kum Saati' },
  flag: { id: 'flag', glyph: '⚑', hint: 'Bayrak' },
};

const ALL_KEYPAD_SYMBOL_IDS = Object.keys(KEYPAD_SYMBOLS);

/** 56 temiz 3 harfli Türkçe/taktik kod havuzu (her maçta 20 tanesi seçilir) */
export const CIPHER_WORD_POOL: string[] = [
  'ACI', 'AKS', 'ARI', 'BAS', 'BAZ', 'BOR', 'BOZ', 'BUZ',
  'CAM', 'CAN', 'CAY', 'DAL', 'DAR', 'DEN', 'DIZ', 'EKS',
  'FES', 'FIL', 'GAZ', 'GOZ', 'GUC', 'GUL', 'HIZ', 'KAR',
  'KAS', 'KIL', 'KIR', 'KOD', 'KOR', 'KUM', 'KUS', 'LAZ',
  'MOR', 'NAR', 'ODA', 'OKU', 'PAS', 'PIL', 'PIS', 'RAY',
  'ROK', 'SAC', 'SAZ', 'SEL', 'SES', 'SIS', 'SOL', 'SON',
  'TAS', 'TEK', 'TEL', 'TIR', 'TOS', 'TUZ', 'YEL', 'ZOR',
];

const CIPHER_ALPHABET = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L',
  'M', 'N', 'O', 'P', 'R', 'S', 'T', 'U', 'Y', 'Z',
];

/** 12 farklı 4 atımlı Kısa/Uzun sinyal deseni havuzu */
const SIGNAL_PATTERN_POOL: SignalPulse[][] = [
  ['short', 'long', 'short', 'long'],
  ['long', 'short', 'short', 'long'],
  ['short', 'short', 'long', 'long'],
  ['long', 'long', 'short', 'short'],
  ['short', 'long', 'long', 'short'],
  ['long', 'short', 'long', 'short'],
  ['short', 'short', 'short', 'long'],
  ['long', 'long', 'long', 'short'],
  ['short', 'long', 'short', 'short'],
  ['long', 'short', 'long', 'long'],
  ['short', 'short', 'long', 'short'],
  ['long', 'long', 'short', 'long'],
];

const SIGNAL_FREQUENCY_POOL: string[] = [
  '3.505', '3.515', '3.522', '3.532', '3.542', '3.555', '3.565',
  '3.575', '3.582', '3.595', '3.608', '3.620', '3.635', '3.645',
];

const SIGNAL_CALLSIGN_POOL: string[] = [
  'ALFA', 'BRAVO', 'DELTA', 'EKO', 'FOKS', 'KILO',
  'LIMA', 'NOVA', 'OSKAR', 'ROMEO', 'SIFIR', 'TANGO',
];

export function formatPatternGlyphs(pattern: SignalPulse[]): string {
  return pattern.map((p) => (p === 'short' ? '•' : '—')).join(' ');
}

export function formatPatternWords(pattern: SignalPulse[]): string {
  return pattern.map((p) => (p === 'short' ? 'Kısa' : 'Uzun')).join(' - ');
}

// =========================================================================
// 1. DİNAMİK KABLO DEVRESİ KILAVUZU & ÇÖZÜCÜ
// =========================================================================

const WIRE_COLORS: WireColor[] = ['red', 'blue', 'yellow', 'white', 'black'];

function formatWireTargetText(target: WiresRuleTarget, wireCount: number): string {
  if (target.type === 'lastOfColor') {
    return `Son ${WIRE_COLOR_META[target.color].label} kabloyu kes`;
  }
  if (target.type === 'firstOfColor') {
    return `İlk ${WIRE_COLOR_META[target.color].label} kabloyu kes`;
  }
  if (target.index === wireCount - 1) {
    return `Son (${wireCount}.) kabloyu kes`;
  }
  return `${target.index + 1}. kabloyu kes`;
}

function formatWireConditionText(cond: WiresRuleCondition): string {
  switch (cond.kind) {
    case 'moreThanOneColorAndSerialOdd':
      return `Birden fazla ${WIRE_COLOR_META[cond.color].label} var VE seri no son rakamı tek ise`;
    case 'moreThanOneColorAndSerialEven':
      return `Birden fazla ${WIRE_COLOR_META[cond.color].label} var VE seri no son rakamı çift ise`;
    case 'lastIsColorAndNoOther':
      return `Son kablo ${WIRE_COLOR_META[cond.lastColor].label} VE hiç ${WIRE_COLOR_META[cond.absentColor].label} yoksa`;
    case 'exactOneColor':
      return `Tam olarak 1 ${WIRE_COLOR_META[cond.color].label} kablo varsa`;
    case 'exactOneAndMoreThanOne':
      return `Tam 1 ${WIRE_COLOR_META[cond.singleColor].label} VE birden fazla ${WIRE_COLOR_META[cond.multiColor].label} varsa`;
    case 'noColorAndSerialOdd':
      return `Hiç ${WIRE_COLOR_META[cond.color].label} yoksa VE seri no son rakamı tek ise`;
    case 'noColor':
      return `Hiç ${WIRE_COLOR_META[cond.color].label} kablo yoksa`;
    case 'moreThanOneColor':
      return `Birden fazla ${WIRE_COLOR_META[cond.color].label} kablo varsa`;
    case 'fallback':
      return 'Yukarıdaki koşulların hiçbiri uymuyorsa';
  }
}

function buildDynamicWiresRulesForCount(
  rng: RngFn,
  wireCount: 4 | 5 | 6
): WiresRule[] {
  const c = shuffle(rng, WIRE_COLORS);
  const posChoices = shuffle(
    rng,
    Array.from({ length: wireCount }, (_, i) => i)
  );

  const makeRule = (condition: WiresRuleCondition, target: WiresRuleTarget): WiresRule => ({
    condition,
    target,
    conditionText: formatWireConditionText(condition),
    actionText: formatWireTargetText(target, wireCount),
  });

  if (wireCount === 4) {
    const serialOddFirst = rng() < 0.5;
    return [
      makeRule(
        serialOddFirst
          ? { kind: 'moreThanOneColorAndSerialOdd', color: c[0] }
          : { kind: 'moreThanOneColorAndSerialEven', color: c[0] },
        { type: serialOddFirst ? 'lastOfColor' : 'firstOfColor', color: c[0] }
      ),
      makeRule(
        { kind: 'lastIsColorAndNoOther', lastColor: c[1], absentColor: c[0] },
        { type: 'position', index: posChoices[0] }
      ),
      makeRule(
        { kind: 'exactOneColor', color: c[2] },
        { type: 'position', index: posChoices[1] }
      ),
      makeRule(
        { kind: 'moreThanOneColor', color: c[3] },
        { type: 'position', index: posChoices[2] }
      ),
      makeRule({ kind: 'fallback' }, { type: 'position', index: posChoices[3] }),
    ];
  }

  if (wireCount === 5) {
    return [
      makeRule(
        { kind: 'lastIsColorAndNoOther', lastColor: c[0], absentColor: c[1] },
        { type: 'position', index: posChoices[0] }
      ),
      makeRule(
        { kind: 'exactOneAndMoreThanOne', singleColor: c[2], multiColor: c[3] },
        { type: 'position', index: posChoices[1] }
      ),
      makeRule(
        { kind: 'noColorAndSerialOdd', color: c[4] },
        { type: 'position', index: posChoices[2] }
      ),
      makeRule(
        { kind: 'noColor', color: c[0] },
        { type: 'position', index: posChoices[3] }
      ),
      makeRule({ kind: 'fallback' }, { type: 'position', index: posChoices[4] }),
    ];
  }

  // 6 kablo
  return [
    makeRule(
      { kind: 'noColorAndSerialOdd', color: c[0] },
      { type: 'position', index: posChoices[0] }
    ),
    makeRule(
      { kind: 'exactOneAndMoreThanOne', singleColor: c[0], multiColor: c[1] },
      { type: 'position', index: posChoices[1] }
    ),
    makeRule(
      { kind: 'moreThanOneColorAndSerialEven', color: c[2] },
      { type: 'lastOfColor', color: c[2] }
    ),
    makeRule(
      { kind: 'noColor', color: c[3] },
      { type: 'position', index: posChoices[2] }
    ),
    makeRule({ kind: 'fallback' }, { type: 'position', index: posChoices[3] }),
  ];
}

export function generateDynamicWiresManual(rng: RngFn): DynamicWiresManual {
  return {
    rulesByCount: {
      '4': buildDynamicWiresRulesForCount(rng, 4),
      '5': buildDynamicWiresRulesForCount(rng, 5),
      '6': buildDynamicWiresRulesForCount(rng, 6),
    },
  };
}

function matchesWireCondition(
  cond: WiresRuleCondition,
  wires: WireColor[],
  serialLastDigitOdd: boolean
): boolean {
  const countOf = (c: WireColor) => wires.filter((w) => w === c).length;
  const lastColor = wires[wires.length - 1];

  switch (cond.kind) {
    case 'moreThanOneColorAndSerialOdd':
      return countOf(cond.color) > 1 && serialLastDigitOdd;
    case 'moreThanOneColorAndSerialEven':
      return countOf(cond.color) > 1 && !serialLastDigitOdd;
    case 'lastIsColorAndNoOther':
      return lastColor === cond.lastColor && countOf(cond.absentColor) === 0;
    case 'exactOneColor':
      return countOf(cond.color) === 1;
    case 'exactOneAndMoreThanOne':
      return countOf(cond.singleColor) === 1 && countOf(cond.multiColor) > 1;
    case 'noColorAndSerialOdd':
      return countOf(cond.color) === 0 && serialLastDigitOdd;
    case 'noColor':
      return countOf(cond.color) === 0;
    case 'moreThanOneColor':
      return countOf(cond.color) > 1;
    case 'fallback':
      return true;
  }
}

function resolveWireTargetIndex(target: WiresRuleTarget, wires: WireColor[]): number {
  if (target.type === 'lastOfColor') {
    const idx = wires.lastIndexOf(target.color);
    return idx >= 0 ? idx : 0;
  }
  if (target.type === 'firstOfColor') {
    const idx = wires.indexOf(target.color);
    return idx >= 0 ? idx : 0;
  }
  return Math.min(wires.length - 1, Math.max(0, target.index));
}

export function solveWiresWithManual(
  wires: WireColor[],
  serialLastDigitOdd: boolean,
  manual: DynamicWiresManual
): { correctIndex: number; ruleReason: string } {
  const key = String(wires.length) as '4' | '5' | '6';
  const rules = manual.rulesByCount[key] || manual.rulesByCount['4'];

  for (const rule of rules) {
    if (matchesWireCondition(rule.condition, wires, serialLastDigitOdd)) {
      const correctIndex = resolveWireTargetIndex(rule.target, wires);
      return {
        correctIndex,
        ruleReason: `${rule.conditionText} → ${rule.actionText}`,
      };
    }
  }

  return {
    correctIndex: 0,
    ruleReason: '1. kablo',
  };
}

// =========================================================================
// 2. DİNAMİK SEMBOL TUŞ TAKIMI KILAVUZU (5 Benzersiz Sütun × 6 Sembol)
// =========================================================================

export function generateDynamicKeypadManual(rng: RngFn): DynamicKeypadManual {
  // 28 sembolden 5 sütun × 6 sembol oluştur: her sütunda en az 3 özgün sembol +
  // komşu sütunlarla 1-2 gerçekçi örtüşme olsun (4'lü alt kümenin tek sütuna düşmesi garanti!)
  const pool = shuffle(rng, ALL_KEYPAD_SYMBOL_IDS);
  const sharedPool = pool.slice(15);
  const columns: Array<{ symbols: string[] }> = [];

  for (let colIdx = 0; colIdx < 5; colIdx++) {
    const core = pool.slice(colIdx * 3, colIdx * 3 + 3);
    const extras: string[] = [];
    for (let k = 0; k < 3; k++) {
      const pick = sharedPool[(colIdx * 2 + k * 3) % sharedPool.length];
      if (!core.includes(pick) && !extras.includes(pick)) {
        extras.push(pick);
      }
    }
    for (const candidate of sharedPool) {
      if (extras.length >= 3) break;
      if (!core.includes(candidate) && !extras.includes(candidate)) {
        extras.push(candidate);
      }
    }
    columns.push({ symbols: shuffle(rng, [...core, ...extras.slice(0, 3)]) });
  }

  return { columns };
}

// =========================================================================
// 3. DİNAMİK GÜVENLİK BUTONU KILAVUZU & ÇÖZÜCÜ
// =========================================================================

const BUTTON_COLORS: ButtonColor[] = ['red', 'blue', 'yellow', 'white'];
const BUTTON_LABELS: ButtonLabel[] = ['BASILI TUT', 'İPTAL', 'ATEŞLE', 'DURDUR'];
const INDICATORS: IndicatorLabel[] = ['FRK', 'CAR', 'SIG', 'TRN', 'BOB'];
const STRIP_COLORS: StripColor[] = ['blue', 'yellow', 'white', 'red'];

function formatButtonConditionText(cond: ButtonRuleCondition): string {
  switch (cond.kind) {
    case 'colorAndLabel':
      return `Buton ${BUTTON_COLOR_META[cond.color].label} VE üzerinde "${cond.label}" yazıyorsa`;
    case 'minBatteriesAndLabel':
      return `Cihazda ${cond.minBatteries}+ pil var VE üzerinde "${cond.label}" yazıyorsa`;
    case 'colorAndLitIndicator':
      return `Buton ${BUTTON_COLOR_META[cond.color].label} VE yanan "${cond.indicator}" göstergesi varsa`;
    case 'minBatteriesAndLitIndicator':
      return `Cihazda ${cond.minBatteries}+ pil var VE yanan "${cond.indicator}" göstergesi varsa`;
    case 'colorOnly':
      return `Buton ${BUTTON_COLOR_META[cond.color].label} ise`;
    case 'fallback':
      return 'Yukarıdaki koşulların hiçbiri uymuyorsa';
  }
}

export function generateDynamicButtonManual(rng: RngFn): DynamicButtonManual {
  const colors = shuffle(rng, BUTTON_COLORS);
  const labels = shuffle(rng, BUTTON_LABELS);
  const inds = shuffle(rng, INDICATORS);
  const firstIsHold = rng() < 0.5;

  const makeRule = (condition: ButtonRuleCondition, action: 'tap' | 'hold'): ButtonRule => ({
    condition,
    action,
    conditionText: formatButtonConditionText(condition),
    actionText: action === 'tap' ? 'Tek Tık (Hemen Bas & Bırak)' : 'Basılı Tut',
  });

  const rules: ButtonRule[] = [
    makeRule(
      { kind: 'colorAndLabel', color: colors[0], label: labels[0] },
      firstIsHold ? 'hold' : 'tap'
    ),
    makeRule(
      { kind: 'minBatteriesAndLabel', minBatteries: 2, label: labels[1] },
      firstIsHold ? 'tap' : 'hold'
    ),
    makeRule(
      { kind: 'colorAndLitIndicator', color: colors[1], indicator: inds[0] },
      'hold'
    ),
    makeRule(
      { kind: 'minBatteriesAndLitIndicator', minBatteries: 3, indicator: inds[1] },
      'tap'
    ),
    makeRule({ kind: 'colorOnly', color: colors[2] }, rng() < 0.5 ? 'hold' : 'tap'),
    makeRule(
      { kind: 'colorAndLabel', color: colors[3], label: labels[2] },
      'tap'
    ),
    makeRule({ kind: 'fallback' }, 'hold'),
  ];

  // 1..5 rakamlarından 4 farklı rakam (MM:SS sayacında sık görünür, oyuncuyu bekletmez)
  const digits = shuffle(rng, ['1', '2', '3', '4', '5']);
  const stripDigits: Record<StripColor, string> = {
    blue: digits[0],
    yellow: digits[1],
    white: digits[2],
    red: digits[3],
  };

  return { rules, stripDigits };
}

function matchesButtonCondition(
  cond: ButtonRuleCondition,
  color: ButtonColor,
  label: ButtonLabel,
  device: DeviceInfo
): boolean {
  switch (cond.kind) {
    case 'colorAndLabel':
      return color === cond.color && label === cond.label;
    case 'minBatteriesAndLabel':
      return device.batteries >= cond.minBatteries && label === cond.label;
    case 'colorAndLitIndicator':
      return (
        color === cond.color &&
        device.indicator.lit &&
        device.indicator.label === cond.indicator
      );
    case 'minBatteriesAndLitIndicator':
      return (
        device.batteries >= cond.minBatteries &&
        device.indicator.lit &&
        device.indicator.label === cond.indicator
      );
    case 'colorOnly':
      return color === cond.color;
    case 'fallback':
      return true;
  }
}

export function solveButtonWithManual(
  color: ButtonColor,
  label: ButtonLabel,
  device: DeviceInfo,
  manual: DynamicButtonManual
): { expectedAction: 'tap' | 'hold'; ruleReason: string } {
  for (const rule of manual.rules) {
    if (matchesButtonCondition(rule.condition, color, label, device)) {
      return {
        expectedAction: rule.action,
        ruleReason: `${rule.conditionText} → ${rule.actionText}`,
      };
    }
  }
  return {
    expectedAction: 'hold',
    ruleReason: 'Basılı Tut',
  };
}

// =========================================================================
// 4. DİNAMİK ŞİFRE ÇARKI KILAVUZU (56 Kelimeden 20'li Maç Tablosu)
// =========================================================================

export function generateDynamicCipherManual(rng: RngFn): DynamicCipherManual {
  const validCodes = shuffle(rng, CIPHER_WORD_POOL).slice(0, 20).sort();
  return { validCodes };
}

// =========================================================================
// 5. DİNAMİK SİNYAL / FREKANS KILAVUZU (8 Benzersiz Desen → MHz Eşleşmesi)
// =========================================================================

export function generateDynamicSignalManual(rng: RngFn): DynamicSignalManual {
  const pickedPatterns = shuffle(rng, SIGNAL_PATTERN_POOL).slice(0, 8);
  const pickedFreqs = shuffle(rng, SIGNAL_FREQUENCY_POOL)
    .slice(0, 8)
    .sort((a, b) => Number(a) - Number(b));
  const pickedCallsigns = shuffle(rng, SIGNAL_CALLSIGN_POOL).slice(0, 8);

  const entries: DynamicSignalEntry[] = pickedFreqs.map((frequency, idx) => ({
    id: `sig-${idx + 1}`,
    callsign: pickedCallsigns[idx],
    pattern: [...pickedPatterns[idx]],
    frequency,
  }));

  return { entries };
}

// =========================================================================
// TAM DİNAMİK KILAVUZ PAKETİ + UZMAN BAZLI SIKI İZOLASYON DİLİMLEME
// =========================================================================

export function generateDynamicManual(seed: number): FullDynamicManual {
  const rng = createSeededRng(seed);
  return {
    revision: formatRevisionCode(seed),
    wires: generateDynamicWiresManual(rng),
    keypad: generateDynamicKeypadManual(rng),
    button: generateDynamicButtonManual(rng),
    cipher: generateDynamicCipherManual(rng),
    signal: generateDynamicSignalManual(rng),
  };
}

/**
 * Sıkı veri izolasyonu: Uzmanın `secrets/{uid}` dokümanına YALNIZCA atandığı
 * modüllerin kılavuz kuralları koyulur; diğer modüllerin kılavuzları hiç eklenmez.
 */
export function sliceManualForExpert(
  fullManual: FullDynamicManual,
  assignedTypes: ModuleType[]
): DynamicManualBundle {
  const bundle: DynamicManualBundle = {
    revision: fullManual.revision,
  };
  for (const type of assignedTypes) {
    if (type === 'wires') bundle.wires = fullManual.wires;
    if (type === 'keypad') bundle.keypad = fullManual.keypad;
    if (type === 'button') bundle.button = fullManual.button;
    if (type === 'cipher') bundle.cipher = fullManual.cipher;
    if (type === 'signal') bundle.signal = fullManual.signal;
  }
  return bundle;
}

// =========================================================================
// CİHAZ & MODÜL ÜRETİCİLERİ (Dinamik Kılavuza %100 Bağlı)
// =========================================================================

const SERIAL_PREFIXES = ['TR', 'OP', 'ZX', 'KR', 'BL', 'NV'];
const SERIAL_LETTERS = ['A', 'C', 'E', 'H', 'K', 'M', 'P', 'R', 'T', 'V', 'X'];

export function generateDeviceInfo(rng: RngFn): DeviceInfo {
  const prefix = pickOne(rng, SERIAL_PREFIXES);
  const d1 = randInt(rng, 1, 9);
  const d2 = randInt(rng, 0, 9);
  const midLetter = pickOne(rng, SERIAL_LETTERS);
  const lastDigit = randInt(rng, 0, 9);
  const serial = `${prefix}-${d1}${d2}${midLetter}${lastDigit}`;

  return {
    serial,
    serialLastDigitOdd: lastDigit % 2 === 1,
    batteries: randInt(rng, 1, 4),
    indicator: {
      label: pickOne(rng, INDICATORS),
      lit: rng() < 0.65,
    },
  };
}

export function generateWiresModule(
  id: string,
  device: DeviceInfo,
  difficulty: OperationDifficulty,
  manual: DynamicWiresManual,
  rng: RngFn
): WiresModuleData {
  const wireCount =
    difficulty === 'easy'
      ? 4
      : difficulty === 'hard'
      ? pickOne(rng, [5, 6] as const)
      : pickOne(rng, [4, 5] as const);

  const wires: WireColor[] = Array.from({ length: wireCount }, () =>
    pickOne(rng, WIRE_COLORS)
  );
  const { correctIndex, ruleReason } = solveWiresWithManual(
    wires,
    device.serialLastDigitOdd,
    manual
  );
  const targetColorLabel = WIRE_COLOR_META[wires[correctIndex]].label;

  return {
    id,
    type: 'wires',
    title: MODULE_META.wires.title,
    icon: MODULE_META.wires.icon,
    wires,
    correctIndex,
    ruleReason,
    solutionText: `${correctIndex + 1}. kablo (${targetColorLabel}) kesilmeli — ${ruleReason}`,
  };
}

export function generateKeypadModule(
  id: string,
  manual: DynamicKeypadManual,
  rng: RngFn
): KeypadModuleData {
  const cols = manual.columns.map((c) => c.symbols);

  for (let attempt = 0; attempt < 250; attempt++) {
    const colIdx = randInt(rng, 0, cols.length - 1);
    const column = cols[colIdx];
    const picked = shuffle(rng, column).slice(0, 4);

    // Matematiksel garanti: Bu 4 sembolün tamamını içeren YALNIZCA 1 sütun olmalı
    const matchingCols = cols.filter((col) => picked.every((sym) => col.includes(sym)));
    if (matchingCols.length !== 1) continue;

    const correctOrder = [...picked].sort(
      (a, b) => column.indexOf(a) - column.indexOf(b)
    );
    const displayOrder = shuffle(rng, picked);
    const glyphsStr = correctOrder
      .map((symId) => KEYPAD_SYMBOLS[symId]?.glyph || symId)
      .join(' → ');

    return {
      id,
      type: 'keypad',
      title: MODULE_META.keypad.title,
      icon: MODULE_META.keypad.icon,
      symbols: displayOrder,
      correctOrder,
      columnIndex: colIdx,
      solutionText: `Sütun ${colIdx + 1}: ${glyphsStr}`,
    };
  }

  // Her sütunda 3 benzersiz çekirdek sembol olduğu için kesin deterministik yedek
  for (let colIdx = 0; colIdx < cols.length; colIdx++) {
    const col = cols[colIdx];
    for (let i = 0; i < col.length - 3; i++) {
      const candidate = col.slice(i, i + 4);
      const matching = cols.filter((c) => candidate.every((sym) => c.includes(sym)));
      if (matching.length === 1) {
        return {
          id,
          type: 'keypad',
          title: MODULE_META.keypad.title,
          icon: MODULE_META.keypad.icon,
          symbols: shuffle(rng, candidate),
          correctOrder: candidate,
          columnIndex: colIdx,
          solutionText: `Sütun ${colIdx + 1}: ${candidate
            .map((s) => KEYPAD_SYMBOLS[s]?.glyph || s)
            .join(' → ')}`,
        };
      }
    }
  }

  const fallback = cols[0].slice(0, 4);
  return {
    id,
    type: 'keypad',
    title: MODULE_META.keypad.title,
    icon: MODULE_META.keypad.icon,
    symbols: shuffle(rng, fallback),
    correctOrder: fallback,
    columnIndex: 0,
    solutionText: `Sütun 1: ${fallback.map((s) => KEYPAD_SYMBOLS[s]?.glyph || s).join(' → ')}`,
  };
}

export function generateButtonModule(
  id: string,
  device: DeviceInfo,
  manual: DynamicButtonManual,
  rng: RngFn
): ButtonModuleData {
  const color = pickOne(rng, BUTTON_COLORS);
  const label = pickOne(rng, BUTTON_LABELS);
  const stripColor = pickOne(rng, STRIP_COLORS);
  const { expectedAction, ruleReason } = solveButtonWithManual(
    color,
    label,
    device,
    manual
  );
  const releaseDigit = manual.stripDigits[stripColor] || '4';

  const solutionText =
    expectedAction === 'tap'
      ? `Tek tık (hemen bas ve bırak) — ${ruleReason}`
      : `Basılı tut, ${STRIP_COLOR_META[stripColor].label} şerit yanınca sayaçta "${releaseDigit}" rakamı varken bırak — ${ruleReason}`;

  return {
    id,
    type: 'button',
    title: MODULE_META.button.title,
    icon: MODULE_META.button.icon,
    color,
    label,
    stripColor,
    expectedAction,
    releaseDigit,
    ruleReason,
    solutionText,
  };
}

export function generateCipherModule(
  id: string,
  manual: DynamicCipherManual,
  rng: RngFn
): CipherModuleData {
  const validCodes = manual.validCodes;

  for (let attempt = 0; attempt < 350; attempt++) {
    const targetCode = pickOne(rng, validCodes);
    const cols: [string[], string[], string[]] = [[], [], []];

    for (let pos = 0; pos < 3; pos++) {
      const targetChar = targetCode[pos];
      const pool = shuffle(
        rng,
        CIPHER_ALPHABET.filter((ch) => ch !== targetChar)
      ).slice(0, 4);
      cols[pos] = shuffle(rng, [targetChar, ...pool]);
    }

    // Matematiksel garanti: validCodes içinden YALNIZCA targetCode üretilebilmeli
    const matching = validCodes.filter(
      (code) =>
        cols[0].includes(code[0]) &&
        cols[1].includes(code[1]) &&
        cols[2].includes(code[2])
    );
    if (matching.length !== 1 || matching[0] !== targetCode) continue;

    let initialIndices: [number, number, number] = [
      randInt(rng, 0, 4),
      randInt(rng, 0, 4),
      randInt(rng, 0, 4),
    ];
    if (
      cols[0][initialIndices[0]] === targetCode[0] &&
      cols[1][initialIndices[1]] === targetCode[1] &&
      cols[2][initialIndices[2]] === targetCode[2]
    ) {
      initialIndices = [(initialIndices[0] + 1) % 5, initialIndices[1], initialIndices[2]];
    }

    return {
      id,
      type: 'cipher',
      title: MODULE_META.cipher.title,
      icon: MODULE_META.cipher.icon,
      columns: [
        { letters: cols[0] },
        { letters: cols[1] },
        { letters: cols[2] },
      ],
      initialIndices,
      targetCode,
      solutionText: `Şifre kodu: ${targetCode}`,
    };
  }

  // Kesin garanti yedeği: diğer kodların harflerinden kaçınarak 1 eşleşme kur
  const targetCode = validCodes[0];
  const forbidden0 = new Set(validCodes.slice(1).map((w) => w[0]));
  const safePool0 = CIPHER_ALPHABET.filter(
    (ch) => ch !== targetCode[0] && !forbidden0.has(ch)
  );
  const col0 = [
    targetCode[0],
    ...safePool0,
    ...CIPHER_ALPHABET.filter((ch) => ch !== targetCode[0] && !safePool0.includes(ch)),
  ].slice(0, 5);
  const col1 = [
    targetCode[1],
    ...CIPHER_ALPHABET.filter((ch) => ch !== targetCode[1]),
  ].slice(0, 5);
  const col2 = [
    targetCode[2],
    ...CIPHER_ALPHABET.filter((ch) => ch !== targetCode[2]),
  ].slice(0, 5);

  return {
    id,
    type: 'cipher',
    title: MODULE_META.cipher.title,
    icon: MODULE_META.cipher.icon,
    columns: [{ letters: col0 }, { letters: col1 }, { letters: col2 }],
    initialIndices: [1, 1, 1],
    targetCode,
    solutionText: `Şifre kodu: ${targetCode}`,
  };
}

export function generateSignalModule(
  id: string,
  manual: DynamicSignalManual,
  rng: RngFn
): SignalModuleData {
  const entries = manual.entries;
  const targetIdx = randInt(rng, 0, entries.length - 1);
  const entry = entries[targetIdx];
  const availableFrequencies = entries.map((e) => e.frequency);
  const otherIndices = entries.map((_, i) => i).filter((i) => i !== targetIdx);
  const initialFreqIndex = pickOne(rng, otherIndices);

  return {
    id,
    type: 'signal',
    title: MODULE_META.signal.title,
    icon: MODULE_META.signal.icon,
    pattern: [...entry.pattern],
    targetFrequency: entry.frequency,
    callsign: entry.callsign,
    availableFrequencies,
    initialFreqIndex,
    solutionText: `Desen ${formatPatternGlyphs(entry.pattern)} (${entry.callsign}) → ${entry.frequency} MHz`,
  };
}

// =========================================================================
// TAM GÖREV ÜRETİCİ (Dinamik Kılavuz + Cihaz + Modüller Tek Atomik Çıktı)
// =========================================================================

export function generateModuleByType(
  type: ModuleType,
  id: string,
  device: DeviceInfo,
  difficulty: OperationDifficulty,
  manual: FullDynamicManual,
  rng: RngFn
): OperationModuleData {
  switch (type) {
    case 'wires':
      return generateWiresModule(id, device, difficulty, manual.wires, rng);
    case 'keypad':
      return generateKeypadModule(id, manual.keypad, rng);
    case 'button':
      return generateButtonModule(id, device, manual.button, rng);
    case 'cipher':
      return generateCipherModule(id, manual.cipher, rng);
    case 'signal':
      return generateSignalModule(id, manual.signal, rng);
  }
}

export function generateMissionPackage(params: {
  moduleCount: number;
  difficulty: OperationDifficulty;
  seed?: number;
  forcedTypes?: ModuleType[];
  allowedTypes?: ModuleType[];
  existingManual?: FullDynamicManual;
}): {
  seed: number;
  manual: FullDynamicManual;
  device: DeviceInfo;
  modules: OperationModuleData[];
} {
  const seed = params.seed ?? createRandomSeed();
  const manual = params.existingManual ?? generateDynamicManual(seed);
  const rng = createSeededRng((seed ^ 0x517cc1b7) >>> 0);
  const device = generateDeviceInfo(rng);

  let selectedTypes: ModuleType[];
  if (params.forcedTypes && params.forcedTypes.length > 0) {
    selectedTypes = params.forcedTypes.slice(0, 5);
  } else {
    const pool =
      params.allowedTypes !== undefined
        ? Array.from(
            new Set(params.allowedTypes.filter((t) => ALL_MODULE_TYPES.includes(t)))
          )
        : [...ALL_MODULE_TYPES];

    if (pool.length === 0) {
      throw new Error('Aktif cihaz modülü bulunamadı.');
    }

    const effectiveCount = Math.max(1, Math.min(Math.round(params.moduleCount), pool.length));

    if (effectiveCount === pool.length) {
      selectedTypes = shuffle(rng, pool);
    } else if (params.difficulty === 'easy') {
      const corePreferred: ModuleType[] = (['wires', 'button', 'keypad'] as ModuleType[]).filter(
        (t) => pool.includes(t)
      );
      const extras = shuffle(
        rng,
        pool.filter((t) => !corePreferred.includes(t))
      );
      selectedTypes = shuffle(rng, [...corePreferred, ...extras].slice(0, effectiveCount));
    } else {
      selectedTypes = shuffle(rng, pool).slice(0, effectiveCount);
    }
  }

  const modules = selectedTypes.map((type, idx) =>
    generateModuleByType(type, `mod-${idx + 1}-${type}`, device, params.difficulty, manual, rng)
  );

  return { seed, manual, device, modules };
}

/**
 * Sıkı Kılavuz Dağıtım Motoru:
 * - expertCount <= activeModuleTypes.length: Her aktif modül TAM OLARAK 1 uzmana atanır,
 *   uzmanlar arasında en fazla 1 fark olacak şekilde eşit bölünür (sıfır örtüşme).
 * - expertCount > activeModuleTypes.length (ör. 3 modül, 4 uzman): Hiçbir uzman boş kalmaz;
 *   her uzman en az 1 aktif modül alır ve dağılım mümkün olduğunca farklı modüllere yayılır.
 */
export function distributeExpertManuals(
  expertUids: string[],
  activeModuleTypes: ModuleType[],
  seed?: number
): Record<string, ModuleType[]> {
  const result: Record<string, ModuleType[]> = {};
  const uniqueExperts = Array.from(new Set(expertUids.filter(Boolean)));
  const uniqueModules = Array.from(new Set(activeModuleTypes));

  if (uniqueExperts.length === 0 || uniqueModules.length === 0) return result;

  const rng = createSeededRng(((seed ?? createRandomSeed()) ^ 0x27d4eb2d) >>> 0);
  const shuffledExperts = shuffle(rng, uniqueExperts);
  const shuffledModules = shuffle(rng, uniqueModules);

  shuffledExperts.forEach((uid) => {
    result[uid] = [];
  });

  if (shuffledExperts.length <= shuffledModules.length) {
    // Her modül kesinlikle tam 1 uzmana atanır (sıfır örtüşme)
    shuffledModules.forEach((modType, idx) => {
      const ownerUid = shuffledExperts[idx % shuffledExperts.length];
      result[ownerUid].push(modType);
    });
  } else {
    // Uzman sayısı modül sayısından fazla: ilk M uzmana farklı modüller, kalanlara dengeli tekrar
    shuffledExperts.forEach((exUid, idx) => {
      result[exUid].push(shuffledModules[idx % shuffledModules.length]);
    });
  }

  return result;
}

export function calculateTeamResult(params: {
  teamWon: boolean;
  remainingSec: number;
  timeLimitSec: number;
  strikes: number;
  solvedCount: number;
}): {
  grade: TeamGrade;
  gradeLabel: string;
  teamScore: number;
} {
  const { teamWon, remainingSec, timeLimitSec, strikes, solvedCount } = params;
  if (!teamWon) {
    return {
      grade: 'F',
      gradeLabel: 'Operasyon Başarısız',
      teamScore: solvedCount * 50,
    };
  }

  const ratio = remainingSec / Math.max(1, timeLimitSec);
  let grade: TeamGrade;
  let gradeLabel: string;
  let gradeBonus: number;

  if (strikes === 0 && ratio >= 0.35) {
    grade = 'S';
    gradeLabel = 'Kusursuz Operasyon';
    gradeBonus = 150;
  } else if (strikes <= 1 && ratio >= 0.2) {
    grade = 'A';
    gradeLabel = 'Usta Ekip Uyumu';
    gradeBonus = 90;
  } else if (strikes <= 2 && ratio >= 0.08) {
    grade = 'B';
    gradeLabel = 'Soğukkanlı Çözüm';
    gradeBonus = 40;
  } else {
    grade = 'C';
    gradeLabel = 'Son Saniye Kurtuluşu';
    gradeBonus = 0;
  }

  const rawScore = solvedCount * 100 + remainingSec * 3 - strikes * 50 + gradeBonus;
  return {
    grade,
    gradeLabel,
    teamScore: Math.max(100, Math.round(rawScore)),
  };
}
