import type { GamePlugin } from '../core/types';
import { EverythingQuiz } from './everything-quiz/EverythingQuiz';
import { ClosestGuess } from './closest-guess/ClosestGuess';
import { TrueOrBluff } from './true-or-bluff/TrueOrBluff';
import { HotCold } from './hot-cold/HotCold';
import { BoxDuel } from './box-duel/BoxDuel';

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
  {
    id: 'true-or-bluff',
    name: '🎭 Gerçek mi, Blöf mü?',
    description: 'AI’ın getirdiği şaşırtıcı bilgilerin gerçek mi yoksa uydurma mı olduğunu tahmin et.',
    minPlayers: 2,
    maxPlayers: 12,
    component: TrueOrBluff,
  },
  {
    id: 'hot-cold',
    name: '🌡️ Sıcak / Soğuk',
    description: 'Daralan aralıkta sırayla tahmin yap, rakibine pas vermeden gizli sayıyı vur.',
    minPlayers: 2,
    maxPlayers: 12,
    component: HotCold,
  },
  {
    id: 'box-duel',
    name: '📦 Kutu Açma / Takas',
    description: 'Kapalı kutunu seç, açılmadan önce takas pazarlığı yap; ödül mü tuzak mı şansına!',
    minPlayers: 2,
    maxPlayers: 12,
    component: BoxDuel,
  },
];

export function getGameById(id: string): GamePlugin | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}