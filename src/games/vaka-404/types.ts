export type VakaDifficulty = 'easy' | 'medium' | 'hard';
export type VakaCaseStatus = 'active' | 'hidden' | 'maintenance';
export type VakaModeId = 'coop-investigation';
export type DetectiveRank = 'S' | 'A' | 'B' | 'C';

export interface VakaSuspect {
  id: string;
  name: string;
  role: string;
  avatarEmoji: string;
  shortBio: string;
}

export interface VakaClueCard {
  id: string;
  timeTag?: string;
  subjectTag?: string;
  text: string;
}

export interface VakaFolder {
  id: string;
  title: string;
  icon: string;
  clues: VakaClueCard[];
}

export interface VakaChoiceOption {
  id: string;
  label: string;
}

export interface VakaQuestions {
  culpritId: string;
  evidenceOptions: VakaChoiceOption[];
  correctEvidenceId: string;
  motiveOptions: VakaChoiceOption[];
  correctMotiveId: string;
}

export interface VakaResolutionStory {
  keyContradiction: string;
  steps: string[];
}

/**
 * Firestore-güvenli, sıfır iç içe dizili ve ileride v3.0.0 Son Kapı için de
 * temel oluşturabilecek evrensel Vaka JSON şeması.
 */
export interface VakaCase {
  id: string;
  title: string;
  subtitle: string;
  difficulty: VakaDifficulty;
  estimatedMinutes: number;
  themeTag: string;
  isBuiltIn?: boolean;
  status?: VakaCaseStatus;
  summary: string;
  suspects: VakaSuspect[];
  folders: VakaFolder[];
  hints: string[];
  questions: VakaQuestions;
  resolutionStory: VakaResolutionStory;
  createdAt?: number;
  updatedAt?: number;
  updatedBy?: string;
}

// =========================================================================
// OYUN DURUMU VE GİZLİ KASA (secrets/{uid}) TİPLERİ
// =========================================================================

export interface VakaPublicFolderSlot {
  slotId: string;
  folderId: string;
  title: string;
  icon: string;
  partLabel?: string;
  ownerUid: string;
  clueCount: number;
}

export interface VakaSecretSlotPayload {
  slotId: string;
  folderId: string;
  title: string;
  icon: string;
  partLabel?: string;
  clues: VakaClueCard[];
}

/** Yalnızca ilgili oyuncunun rooms/{roomCode}/secrets/{uid} belgesine yazılır */
export interface VakaPlayerSecret {
  matchId: string;
  caseId: string;
  slots: VakaSecretSlotPayload[];
  updatedAt?: number;
}

export interface PinnedClueItem {
  clueId: string;
  folderId: string;
  folderTitle: string;
  folderIcon: string;
  timeTag?: string;
  subjectTag?: string;
  text: string;
  pinnedByUid: string;
  pinnedByName: string;
  pinnedAt: number;
  isContradiction: boolean;
}

export interface FinalVotesMap {
  /** uid -> suspectId */
  culprit: Record<string, string>;
  /** uid -> evidenceOptionId */
  evidence: Record<string, string>;
  /** uid -> motiveOptionId */
  motive: Record<string, string>;
}

export interface VakaFinalEvaluation {
  culpritConsensusId: string | null;
  evidenceConsensusId: string | null;
  motiveConsensusId: string | null;
  culpritCorrect: boolean;
  evidenceCorrect: boolean;
  motiveCorrect: boolean;
  teamWon: boolean;
  culpritPoints: number;
  evidencePoints: number;
  motivePoints: number;
  timeBonusPoints: number;
  hintPenaltyPoints: number;
  teamScore: number;
  rank: DetectiveRank;
  rankLabel: string;
  submittedReason: 'consensus' | 'timeout';
  remainingSecAtFinish: number;
}

export type VakaPhase = 'setup' | 'playing' | 'finished';

export interface Vaka404State {
  phase: VakaPhase;
  modeId: VakaModeId;
  briefingPassed?: boolean;
  matchId: string;
  // Kurulum ayarları
  selectedCaseId: string; // 'random' veya konkret caseId
  difficultyFilter: 'all' | VakaDifficulty;
  timeLimitSec: number;
  maxHints: number;
  // Aktif vakanın herkese açık özeti (gizli deliller hariç!)
  activeCaseId: string;
  caseTitle: string;
  caseSubtitle: string;
  caseDifficulty: VakaDifficulty;
  caseThemeTag: string;
  caseSummary: string;
  suspects: VakaSuspect[];
  evidenceOptions: VakaChoiceOption[];
  motiveOptions: VakaChoiceOption[];
  // Klasör sahiplik haritası (düz liste, 0 iç içe dizi)
  folderSlots: VakaPublicFolderSlot[];
  // Ortak ipucu panosu (düz liste)
  pinnedClues: PinnedClueItem[];
  // Açılan ipuçları
  revealedHints: string[];
  hintsUsed: number;
  // Zamanlayıcı
  startedAt: number;
  endsAt: number;
  // %100 Uzlaşma oyları
  votes: FinalVotesMap;
  // Sonuç & kronoloji (yalnızca phase === 'finished' olduğunda doldurulur)
  evaluation?: VakaFinalEvaluation;
  resolvedAnswers?: {
    culpritId: string;
    correctEvidenceId: string;
    correctMotiveId: string;
    resolutionStory: VakaResolutionStory;
  };
  scores: Record<string, number>;
  outcome?: {
    outcomeType: 'coop';
    winnerUids: string[];
    scores: Record<string, number>;
    summaryLabel: string;
  };
  configSnapshot?: unknown;
}
