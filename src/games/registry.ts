import type { GamePlugin } from '../core/types';
import { EverythingQuiz } from './everything-quiz/EverythingQuiz';
import { ClosestGuess } from './closest-guess/ClosestGuess';

export const GAME_REGISTRY: GamePlugin[] = [
  {
    id: 'everything-quiz',
    name: '🎯 Konu Sende',
    description: 'İstediğin konuyu yaz, AI anında 4 şıklı bilgi yarışması üretsin.',
    minPlayers: 2,
    maxPlayers: 12,
    component: EverythingQuiz,
  },
  {
    id: 'closest-guess',
    name: '📏 Tam İsabet',
    description: 'Cevabı sayı olan sorularda en yakın ve en hızlı tahmini yapan kazanır.',
    minPlayers: 2,
    maxPlayers: 12,
    component: ClosestGuess,
  },
];

export function getGameById(id: string): GamePlugin | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}