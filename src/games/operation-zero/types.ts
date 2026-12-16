import type { GameConfigSnapshot } from '../../core/configSchema';
import type { GameOutcome, MatchSummaryState } from '../../core/types';

export type OperationDifficulty = 'easy' | 'medium' | 'hard';
export type ModuleType = 'wires' | 'keypad' | 'button' | 'cipher' | 'signal';

export type WireColor = 'red' | 'blue' | 'yellow' | 'white' | 'black';
export type ButtonColor = 'red' | 'blue' | 'yellow' | 'white';
export type ButtonLabel = 'BASILI TUT' | 'İPTAL' | 'ATEŞLE' | 'DURDUR';
export type StripColor = 'blue' | 'yellow' | 'white' | 'red';
export type SignalPulse = 'short' | 'long';
export type IndicatorLabel = 'FRK' | 'CAR' | 'SIG' | 'TRN' | 'BOB';

export interface DeviceInfo {
  serial: string;
  serialLastDigitOdd: boolean;
  batteries: number;
  indicator: {
    label: IndicatorLabel;
    lit: boolean;
  };
}

// =========================================================================
// DİNAMİK KILAVUZ ŞEMALARI (Her Maçta Yeniden Üretilir)
// =========================================================================

export type WiresRuleCondition =
  | { kind: 'moreThanOneColorAndSerialOdd'; color: WireColor }
  | { kind: 'moreThanOneColorAndSerialEven'; color: WireColor }
  | { kind: 'lastIsColorAndNoOther'; lastColor: WireColor; absentColor: WireColor }
  | { kind: 'exactOneColor'; color: WireColor }
  | { kind: 'exactOneAndMoreThanOne'; singleColor: WireColor; multiColor: WireColor }
  | { kind: 'noColorAndSerialOdd'; color: WireColor }
  | { kind: 'noColor'; color: WireColor }
  | { kind: 'moreThanOneColor'; color: WireColor }
  | { kind: 'fallback' };

export type WiresRuleTarget =
  | { type: 'position'; index: number }
  | { type: 'lastOfColor'; color: WireColor }
  | { type: 'firstOfColor'; color: WireColor };

export interface WiresRule {
  condition: WiresRuleCondition;
  target: WiresRuleTarget;
  conditionText: string;
  actionText: string;
}

export interface DynamicWiresManual {
  rulesByCount: {
    '4': WiresRule[];
    '5': WiresRule[];
    '6': WiresRule[];
  };
}

export interface KeypadColumnData {
  symbols: string[];
}

export interface DynamicKeypadManual {
  /** 5 sütun × 6 sembol ID'si (Firestore iç içe dizi yasağına uyumlu nesne dizisi) */
  columns: KeypadColumnData[];
}

export type ButtonRuleCondition =
  | { kind: 'colorAndLabel'; color: ButtonColor; label: ButtonLabel }
  | { kind: 'minBatteriesAndLabel'; minBatteries: number; label: ButtonLabel }
  | { kind: 'colorAndLitIndicator'; color: ButtonColor; indicator: IndicatorLabel }
  | { kind: 'minBatteriesAndLitIndicator'; minBatteries: number; indicator: IndicatorLabel }
  | { kind: 'colorOnly'; color: ButtonColor }
  | { kind: 'fallback' };

export interface ButtonRule {
  condition: ButtonRuleCondition;
  action: 'tap' | 'hold';
  conditionText: string;
  actionText: string;
}

export interface DynamicButtonManual {
  rules: ButtonRule[];
  stripDigits: Record<StripColor, string>;
}

export interface DynamicCipherManual {
  /** O maça özel seçilmiş 20 geçerli 3 harfli kod (alfabetik) */
  validCodes: string[];
}

export interface DynamicSignalEntry {
  id: string;
  callsign: string;
  pattern: SignalPulse[];
  frequency: string;
}

export interface DynamicSignalManual {
  entries: DynamicSignalEntry[];
}

export interface DynamicManualBundle {
  revision: string;
  wires?: DynamicWiresManual;
  keypad?: DynamicKeypadManual;
  button?: DynamicButtonManual;
  cipher?: DynamicCipherManual;
  signal?: DynamicSignalManual;
}

export interface FullDynamicManual {
  revision: string;
  wires: DynamicWiresManual;
  keypad: DynamicKeypadManual;
  button: DynamicButtonManual;
  cipher: DynamicCipherManual;
  signal: DynamicSignalManual;
}

// =========================================================================
// MODÜL VERİLERİ (Teknisyen Cihazı)
// =========================================================================

export interface BaseModuleData {
  id: string;
  type: ModuleType;
  title: string;
  icon: string;
  solutionText: string;
}

export interface WiresModuleData extends BaseModuleData {
  type: 'wires';
  wires: WireColor[];
  correctIndex: number;
  ruleReason: string;
}

export interface KeypadModuleData extends BaseModuleData {
  type: 'keypad';
  /** 2x2 ekranda gösterilen 4 sembol ID'si (karıştırılmış sıra) */
  symbols: string[];
  /** Doğru basılma sırası (yukarıdan aşağıya sütun sırası) */
  correctOrder: string[];
  columnIndex: number;
}

export interface ButtonModuleData extends BaseModuleData {
  type: 'button';
  color: ButtonColor;
  label: ButtonLabel;
  stripColor: StripColor;
  expectedAction: 'tap' | 'hold';
  /** Basılı tutma durumunda sayaçta görünmesi gereken rakam */
  releaseDigit: string;
  ruleReason: string;
}

export interface CipherColumnData {
  letters: string[];
}

export interface CipherModuleData extends BaseModuleData {
  type: 'cipher';
  /** 3 sütun, her sütunda 5 harf (Firestore uyumlu nesne dizisi — iç içe dizi yok) */
  columns: CipherColumnData[];
  /** Başlangıç kadran indeksleri (cevaba eşit başlamaz) */
  initialIndices: [number, number, number];
  /** Tek geçerli 3 harfli kod */
  targetCode: string;
}

export interface SignalModuleData extends BaseModuleData {
  type: 'signal';
  pattern: SignalPulse[];
  targetFrequency: string;
  callsign: string;
  /** O maça özel kadran frekans listesi */
  availableFrequencies: string[];
  initialFreqIndex: number;
}

export type OperationModuleData =
  | WiresModuleData
  | KeypadModuleData
  | ButtonModuleData
  | CipherModuleData
  | SignalModuleData;

// =========================================================================
// GİZLİ KASA (`rooms/{roomCode}/secrets/{uid}`) & AÇIK MASA DURUMU
// =========================================================================

export interface TechnicianSecretPayload {
  role: 'technician';
  gameId: 'operation-zero';
  matchId: string;
  manualRevision: string;
  device: DeviceInfo;
  modules: OperationModuleData[];
}

export interface ExpertSecretPayload {
  role: 'expert';
  gameId: 'operation-zero';
  matchId: string;
  manualRevision: string;
  assignedModuleTypes: ModuleType[];
  /** Yalnızca bu uzmana atanan modül kılavuzlarını içerir (sıkı izolasyon) */
  manual: DynamicManualBundle;
}

export type OperationSecretPayload = TechnicianSecretPayload | ExpertSecretPayload;

export interface PublicModuleStatus {
  id: string;
  type: ModuleType;
  title: string;
  icon: string;
  solved: boolean;
  solvedAt?: number;
  strikes: number;
}

export interface FinalModuleReview {
  id: string;
  type: ModuleType;
  title: string;
  icon: string;
  solved: boolean;
  solutionText: string;
}

export type TeamGrade = 'S' | 'A' | 'B' | 'C' | 'F';

export interface OperationZeroState {
  phase?: 'setup' | 'playing' | 'finished';
  modeId?: string;
  briefingPassed?: boolean;
  readyPlayers?: Record<string, boolean>;
  configSnapshot?: GameConfigSnapshot;
  matchId?: string;
  manualRevision?: string;
  difficulty?: OperationDifficulty;
  moduleCount?: number;
  timeLimitSec?: number;
  maxStrikes?: number;
  /** Kurulumda seçilen teknisyen: 'random' veya oyuncu UID */
  selectedTechnician?: string;
  /** Aktif maçta cihazı tutan oyuncu UID */
  technicianUid?: string;
  /** Uzman UID -> atanan modül türleri (yalnızca tür kimliği; kural/çözüm içermez) */
  expertAssignments?: Record<string, ModuleType[]>;
  /** Teknisyen düştüğünde host olmayan uzmanın devralma talebi */
  takeoverRequestUid?: string;
  /** Açık masa durumu (yalnızca çözüldü / bekliyor bilgisi — gizli veri yok) */
  moduleStates?: PublicModuleStatus[];
  strikes?: number;
  startedAt?: number;
  roundEndsAt?: number;
  finishedAt?: number;
  teamWon?: boolean;
  failReason?: 'time' | 'strikes' | 'abandoned';
  remainingSecAtFinish?: number;
  teamGrade?: TeamGrade;
  teamGradeLabel?: string;
  teamScore?: number;
  lastEvent?: {
    id: number;
    kind: 'solve' | 'strike' | 'takeover' | 'info';
    text: string;
  };
  /** Oyun bitiminde tüm oyunculara gösterilen gerçek modül çözümleri */
  finalModules?: FinalModuleReview[];
  scores?: Record<string, number>;
  outcome?: GameOutcome;
  trophyAwarded?: boolean;
  matchSummary?: MatchSummaryState;
}
