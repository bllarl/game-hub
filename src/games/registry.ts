import type { GamePlugin } from '../core/types';
import { TestGame } from './test-game/TestGame';

export const GAMES: GamePlugin[] = [
  {
    id: 'test-game',
    name: 'Altyapı Testi',
    description: 'Firebase senkronizasyonu ve Gemini API bağlantı testi.',
    component: TestGame,
  },
];

export function getGameById(id: string): GamePlugin | undefined {
  return GAMES.find((g) => g.id === id);
}