import type { GamePlugin } from '../core/types';
import { EverythingQuiz } from './everything-quiz/EverythingQuiz';

export const GAME_REGISTRY: GamePlugin[] = [
  {
    id: 'everything-quiz',
    name: 'Her Şeyden Quiz',
    description: 'İstediğin konuyu yaz, AI anında istediğin soruluk yarışma üretsin.',
    minPlayers: 2,
    maxPlayers: 12,
    component: EverythingQuiz,
  },
];

export function getGameById(id: string): GamePlugin | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}