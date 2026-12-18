import { createContext } from 'react';
import type { FeedbackOpenOptions } from './feedback';
import type { GameOutcome, MatchSummaryState, Player, RefereePersona } from './types';

export interface MatchSummaryContextValue {
  enabled: boolean;
  summary: MatchSummaryState | null;
  persona: RefereePersona;
  isHost: boolean;
  onRegenerate?: () => void;
  roomCode?: string;
  activeGameId?: string;
  matchType?: 'single' | 'marathon';
  matchTitle?: string;
  playersByUid?: Record<string, Player>;
  marathonGames?: string[];
  outcome?: GameOutcome | null;
  onOpenFeedback?: (options?: FeedbackOpenOptions) => void;
  getFriendQuickAddState?: (targetUid: string) => 'add' | 'pending' | 'none';
  onQuickAddFriend?: (targetUid: string) => void;
}

export const MatchSummaryContext = createContext<MatchSummaryContextValue>({
  enabled: false,
  summary: null,
  persona: 'standard',
  isHost: false,
});
