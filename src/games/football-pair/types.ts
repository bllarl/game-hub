export type FootballMode = 'criteria-pair' | 'grid-duel';
export type FootballLeagueScope = 'super-lig' | 'top-5' | 'mixed';
export type FootballEra = 'active' | 'all';
export type FootballDifficulty = 'easy' | 'medium' | 'hard';
export type GridTeamId = 'X' | 'O';

export interface FootballClubStint {
  clubId: string;
  from: number;
  to: number;
  apps: number;
}

export interface FootballClub {
  id: string;
  name: string;
  searchKey: string;
  aliases?: string[];
  league: string;
  leagueGroup: 'super-lig' | 'top-5' | 'europe-other';
  isGiant?: boolean;
}

export interface FootballCountry {
  code: string;
  name: string;
  flag: string;
  searchKey: string;
}

export interface FootballPlayer {
  id: string;
  name: string;
  searchKey: string;
  aliases?: string[];
  birthYear: number;
  nationality: string;
  active: boolean;
  fameScore: number;
  clubs: FootballClubStint[];
}

export interface FootballDbMeta {
  builtAt: string;
  season: string;
  playerCount: number;
  clubCount: number;
  countryCount: number;
  source: string;
}

export interface FootballDb {
  meta: FootballDbMeta;
  clubs: FootballClub[];
  countries: FootballCountry[];
  players: FootballPlayer[];
}

// Firestore config/football_patches şeması (Admin Canlı Yama)
export interface FootballClubStintPatch {
  id: string;
  playerId: string;
  clubId: string;
  from: number;
  to: number;
  apps: number;
  createdAt: number;
  createdBy?: string;
}

export interface FootballPlayerUpdatePatch {
  playerId: string;
  active?: boolean;
  fameScore?: number;
  aliases?: string[];
  updatedAt: number;
  updatedBy?: string;
}

export interface FootballAddedPlayerPatch {
  id: string;
  name: string;
  aliases?: string[];
  birthYear: number;
  nationality: string;
  active: boolean;
  fameScore: number;
  clubs: FootballClubStint[];
  createdAt: number;
  createdBy?: string;
}

export interface FootballPatchDoc {
  stintPatches: FootballClubStintPatch[];
  playerUpdates: Record<string, FootballPlayerUpdatePatch>;
  addedPlayers: FootballAddedPlayerPatch[];
  updatedAt?: number;
  updatedBy?: string;
}

// --- MOD 1: KRİTER ÇİFTİ ---
export type CriteriaQuestionType = 'club_club' | 'club_country' | 'players_common_club';

export interface CriteriaQuestion {
  id: string;
  type: CriteriaQuestionType;
  /** club_club: clubA + clubB; club_country: clubA + countryCode; players_common_club: playerA + playerB */
  leftId: string;
  leftLabel: string;
  leftSub?: string;
  rightId: string;
  rightLabel: string;
  rightSub?: string;
  /** Hangi varlık seçilecek? */
  answerKind: 'player' | 'club';
  /** Doğrulanmış geçerli cevap sayısı (üretim anında hesaplanır) */
  validCount: number;
}

export interface CriteriaSubmission {
  entityId: string;
  entityName: string;
  submittedAt: number;
}

export interface CriteriaRevealEntry {
  uid: string;
  entityId: string;
  entityName: string;
  valid: boolean;
  isUnique: boolean;
  isDuplicate: boolean;
  basePoints: number;
  uniqueBonus: number;
  speedBonus: number;
  totalPoints: number;
  proof: string;
}

// --- MOD 2: 3x3 FUTBOL IZGARASI ---
export type GridCriterionKind = 'club' | 'country';

export interface GridAxisCriterion {
  kind: GridCriterionKind;
  id: string;
  label: string;
  badge: string;
}

/** Firestore uyumlu düz 9 elemanlı dizi (asla iç içe dizi yok!) */
export interface GridCellState {
  index: number;
  row: number;
  col: number;
  owner: GridTeamId | null;
  playerId: string;
  playerName: string;
  proof: string;
  claimedByUid: string;
  claimedAt: number;
}

export interface OvertimeAnswer {
  team: GridTeamId;
  uid: string;
  playerId: string;
  playerName: string;
  valid: boolean;
  proof: string;
  submittedAt: number;
}

export interface OvertimeChallenge {
  round: number;
  question: CriteriaQuestion;
  startedAt: number;
  endsAt: number;
  answers: Record<string, OvertimeAnswer>;
}

export type FootballPairPhase =
  | 'setup'
  | 'question'
  | 'reveal'
  | 'grid_playing'
  | 'overtime'
  | 'finished';

export interface FootballPairState {
  phase: FootballPairPhase;
  mode: FootballMode;
  leagueScope: FootballLeagueScope;
  era: FootballEra;
  difficulty: FootballDifficulty;
  totalRounds: number;
  turnDurationSec: number;
  gridTurnDurationSec: number;
  briefingPassed?: boolean;
  roundId: string;

  // Mod 1: Kriter Çifti
  questions: CriteriaQuestion[];
  currentIndex: number;
  questionStartedAt: number;
  answers: Record<string, CriteriaSubmission>;
  revealEntries: Record<string, CriteriaRevealEntry>;
  popularExamples: Array<{ id: string; name: string; proof: string }>;

  // Mod 2: 3x3 Futbol Izgarası (düz diziler, sıfır iç içe dizi)
  rowCriteria: GridAxisCriterion[];
  colCriteria: GridAxisCriterion[];
  gridCells: GridCellState[];
  usedPlayerIds: string[];
  teamXPlayers: string[];
  teamOPlayers: string[];
  teamXTurnCursor: number;
  teamOTurnCursor: number;
  activeTeam: GridTeamId;
  activeTurnUid: string;
  turnStartedAt: number;
  consecutiveMisses: number;
  lastMoveNote: string;
  winningLine: number[];
  winnerTeam: GridTeamId | '';
  finishReason: string;
  overtime: OvertimeChallenge | null;

  // Ortak Puan & Sonuç
  scores: Record<string, number>;
  teamMoveTimeSumMs: Record<string, number>;
  teamMoveCount: Record<string, number>;
  outcome?: {
    outcomeType: 'ranked' | 'faction';
    winnerUids: string[];
    scores: Record<string, number>;
    summaryLabel: string;
  };
  configSnapshot?: unknown;
}
