import { createContext } from 'react';
import type { GameOutcome, MatchSummaryState, Player, RefereePersona } from './types';

export interface MatchSummaryContextValue {
  enabled: boolean;
  summary: MatchSummaryState | null;
  persona: RefereePersona;
  isHost: boolean;
  onRegenerate?: () => void;
  roomCode?: string;
  matchType?: 'single' | 'marathon';
  matchTitle?: string;
  playersByUid?: Record<string, Player>;
  marathonGames?: string[];
  outcome?: GameOutcome | null;
}

export const MatchSummaryContext = createContext<MatchSummaryContextValue>({
  enabled: false,
  summary: null,
  persona: 'standard',
  isHost: false,
});
