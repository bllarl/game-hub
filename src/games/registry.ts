import type { GamePlugin } from '../core/types';
import { EverythingQuiz } from './everything-quiz/EverythingQuiz';
import { ClosestGuess } from './closest-guess/ClosestGuess';
import { TrueOrBluff } from './true-or-bluff/TrueOrBluff';
import { HotCold } from './hot-cold/HotCold';
import { BoxDuel } from './box-duel/BoxDuel';
import { MemoryMatch } from './memory-match/MemoryMatch';
import { IsimSehir } from './isim-sehir/IsimSehir';

export const GAME_REGISTRY: GamePlugin[] = [
  {
    id: 'everything-quiz',
    name: '🎯 Konu Sende',
    description: 'İstediğin konuyu yaz, AI anında 4 şıklı bilgi yarışması üretsin.',
    howToPlay: [
      'Oda kurucusu bir konu ve soru sayısı belirler.',
      'Her soru için 20 saniyen var; süre bitmeden fikrini değiştirebilirsin.',
      'Doğru cevap +100 puan getirir; 1. sırada eşitlik olursa uzatma turları açılır.',
    ],
    minPlayers: 2,
    maxPlayers: 12,
    component: EverythingQuiz,
  },
  {
    id: 'closest-guess',
    name: '📏 Tam İsabet',
    description: 'Cevabı sayı olan sorularda en yakın ve en hızlı tahmini yapan kazanır.',
    howToPlay: [
      'Yapay zeka cevabı kesin bir sayı olan sorular üretir.',
      'Doğru cevaba en yakın tahmini yapan puanı kapar; eşitlikte daha hızlı gönderen öne geçer.',
      'Tam isabet tutturan oyuncu ekstra bonus puan alır.',
    ],
    minPlayers: 2,
    maxPlayers: 12,
    component: ClosestGuess,
  },
  {
    id: 'true-or-bluff',
    name: '🎭 Gerçek mi, Blöf mü?',
    description: 'AI’ın getirdiği şaşırtıcı bilgilerin gerçek mi yoksa uydurma mı olduğunu tahmin et.',
    howToPlay: [
      'Her turda kulağa şaşırtıcı gelen bir bilgi ekrana gelir.',
      '15 saniye içinde bunun gerçekten yaşanmış bir bilgi mi yoksa AI uydurması (blöf) mı olduğuna karar ver.',
      'Doğru sezgi +100 puan kazandırır.',
    ],
    minPlayers: 2,
    maxPlayers: 12,
    component: TrueOrBluff,
  },
  {
    id: 'hot-cold',
    name: '💣 Mayına Bastın!',
    description: 'Daralan aralıkta mayına basmadan sıranı sav; sıkışınca Yön Değiştir veya Pas Geç kartını yak!',
    howToPlay: [
      'Sistem gizli bir mayın sayısı tutar; oyuncular sırayla 12 saniye içinde sayı söyler.',
      'Mayın sayısını söyleyen veya süresi dolan patlar; hayatta kalan diğer herkes +100 puan alır.',
      'Oyun boyu 1 kez 🔄 Yön Değiştir ve 1 kez ⏭️ Pas Geç kartıyla bombayı rakiplerine itebilirsin.',
    ],
    minPlayers: 2,
    maxPlayers: 12,
    component: HotCold,
  },
  {
    id: 'box-duel',
    name: '👀 Kutuna Bak & Kitle',
    description: 'Kutunu gizlice gör, elinde bomba varsa rakibine kitle, elmas varsa kalkanını koru!',
    howToPlay: [
      'Her turda herkes kendi kutusunun içini (Elmas, Altın veya Bomba) gizlice görür.',
      'Aynı anda 3 hamleden birini seçersin: 🛡️ Kalkan, 🥷 Zorla Takas veya 🤝 Barışçıl Kal (+50 bonus).',
      'Oyun boyu sadece 2 Kalkan hakkın var; kalkanı bitmiş rakipleri takip et!',
    ],
    minPlayers: 3,
    maxPlayers: 12,
    component: BoxDuel,
  },
  {
    id: 'memory-match',
    name: '🃏 Eşini Bul!',
    description: 'Kapalı kartların yerini aklında tut, çiftleri yakala ve seri bonusuyla farkı aç!',
    howToPlay: [
      'Sırası gelen oyuncu 15 saniye içinde iki kapalı kart açar; eşleşmezse kartlar kapanır ve sıra geçer.',
      'Eşleşen çifti bulursan puanı kapar ve bir hamle hakkı daha kazanırsın; üst üste bulmak 🔥 seri bonusu verir.',
      'Masa bittiğinde 1. sırada eşitlik varsa liderler arasında 3×4 uzatma masası açılır.',
    ],
    minPlayers: 2,
    maxPlayers: 12,
    component: MemoryMatch,
  },
  {
    id: 'isim-sehir',
    name: '📝 İsim Şehir',
    description: 'Çarktan çıkan Türkçe harfle 6 kategoriyi doldur; AI hakem cevapları kontrol edip puanlasın!',
    howToPlay: [
      'Her turda çarktan Ğ hariç bir Türkçe harf seçilir ve herkes aynı anda 6 alanı doldurur.',
      '6 alanı bitirip ilk gönderen kişi kalan süreyi 10 saniyeye çeker; süre bitince AI hakem doğruluk kontrolü yapar.',
      'Her geçerli ve benzersiz cevap +10 puan, başka biriyle aynı olan cevap +5 puan kazandırır.',
    ],
    minPlayers: 2,
    maxPlayers: 12,
    component: IsimSehir,
  },
];

export function getGameById(id: string): GamePlugin | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}