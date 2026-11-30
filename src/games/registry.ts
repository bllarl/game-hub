import type { GamePlugin } from '../core/types';
import { EverythingQuiz } from './everything-quiz/EverythingQuiz';

export const GAME_REGISTRY: GamePlugin[] = [
  {
    id: 'everything-quiz',
    name: 'Her Şeyden Quiz',
    description: 'İstediğin konuyu yaz, AI anında 5 soruluk yarışma üretsin.',
    minPlayers: 1,
    maxPlayers: 12,
    component: EverythingQuiz,
  },
];

export function getGameById(id: string): GamePlugin | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}