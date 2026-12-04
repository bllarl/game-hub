import { createContext } from 'react';
import type { MatchSummaryState, RefereePersona } from './types';

export interface MatchSummaryContextValue {
  enabled: boolean;
  summary: MatchSummaryState | null;
  persona: RefereePersona;
  isHost: boolean;
  onRegenerate?: () => void;
}

export const MatchSummaryContext = createContext<MatchSummaryContextValue>({
  enabled: false,
  summary: null,
  persona: 'standard',
  isHost: false,
});
