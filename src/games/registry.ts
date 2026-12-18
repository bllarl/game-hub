import { lazy } from 'react';
import type { GameCategory, GamePlugin } from '../core/types';

export interface GameCategoryMeta {
  id: GameCategory;
  label: string;
  icon: string;
}

export const GAME_CATEGORIES: GameCategoryMeta[] = [
  { id: 'party', label: 'Parti & Bilgi', icon: '🎉' },
  { id: 'deduction', label: 'Sosyal Çıkarım', icon: '🕵️' },
  { id: 'duel', label: 'Zekâ & Düello', icon: '🧠' },
  { id: 'coop', label: 'İş Birliği & Senaryo', icon: '🤝' },
];

const EverythingQuiz = lazy(() =>
  import('./everything-quiz/EverythingQuiz').then((m) => ({ default: m.EverythingQuiz }))
);
const ClosestGuess = lazy(() =>
  import('./closest-guess/ClosestGuess').then((m) => ({ default: m.ClosestGuess }))
);
const TrueOrBluff = lazy(() =>
  import('./true-or-bluff/TrueOrBluff').then((m) => ({ default: m.TrueOrBluff }))
);
const HotCold = lazy(() =>
  import('./hot-cold/HotCold').then((m) => ({ default: m.HotCold }))
);
const BoxDuel = lazy(() =>
  import('./box-duel/BoxDuel').then((m) => ({ default: m.BoxDuel }))
);
const MemoryMatch = lazy(() =>
  import('./memory-match/MemoryMatch').then((m) => ({ default: m.MemoryMatch }))
);
const IsimSehir = lazy(() =>
  import('./isim-sehir/IsimSehir').then((m) => ({ default: m.IsimSehir }))
);
const FlagQuiz = lazy(() =>
  import('./flag-quiz/FlagQuiz').then((m) => ({ default: m.FlagQuiz }))
);
const CodeBreaker = lazy(() =>
  import('./code-breaker/CodeBreaker').then((m) => ({ default: m.CodeBreaker }))
);
const OperationZero = lazy(() =>
  import('./operation-zero/OperationZero').then((m) => ({ default: m.OperationZero }))
);
const FootballPair = lazy(() =>
  import('./football-pair/FootballPair').then((m) => ({ default: m.FootballPair }))
);
const Vaka404 = lazy(() =>
  import('./vaka-404/Vaka404').then((m) => ({ default: m.Vaka404 }))
);

const ALL_GAMES: GamePlugin[] = [
  {
    id: 'everything-quiz',
    name: '🎯 Konu Sende',
    description: 'Aklındaki konuyu yaz, 4 şıklı bilgi yarışması saniyeler içinde masaya gelsin.',
    howToPlay: [
      'Oda kurucusu konuyu ve soru sayısını seçer — isterseniz ortaya karışık da oynayabilirsiniz.',
      'Her soru için 20 saniyen var; süre bitmeden şıkkını değiştirebilirsin.',
      'Doğru cevap +100 puan getirir; zirvede eşitlik olursa uzatma turları açılır.',
    ],
    category: 'party',
    pace: 'quick',
    marathonEligible: true,
    resultMode: 'ranked',
    supportsDropIn: true,
    addedOrder: 1,
    minPlayers: 2,
    maxPlayers: 12,
    component: EverythingQuiz,
  },
  {
    id: 'closest-guess',
    name: '📏 Tam İsabet',
    description: 'Cevabı sayı olan sorularda en yakın tahmini yapan puanı kapar; eşitlikte hızlı olan kazanır.',
    howToPlay: [
      'Her turda cevabı net bir sayı olan şaşırtıcı bir soru ekrana gelir.',
      'Doğru cevaba en yakın tahmini yapan puanı kapar; aynı farkta daha hızlı gönderen öne geçer.',
      'Sayıyı birebir tutturan oyuncu ekstra tam isabet bonusu alır.',
    ],
    category: 'party',
    pace: 'quick',
    marathonEligible: true,
    resultMode: 'ranked',
    supportsDropIn: true,
    addedOrder: 2,
    minPlayers: 2,
    maxPlayers: 12,
    component: ClosestGuess,
  },
  {
    id: 'true-or-bluff',
    name: '🎭 Gerçek mi, Blöf mü?',
    description: 'Kulağa tuhaf gelen bilgilerin hangisi gerçekten yaşanmış, hangisi ustaca bir blöf? Sezgine güven!',
    howToPlay: [
      'Her turda masaya kulağa şaşırtıcı gelen bir iddia bırakılır.',
      '15 saniye içinde bunun gerçek bir bilgi mi yoksa inandırıcı bir blöf mü olduğuna karar ver.',
      'Doğru sezgi +100 puan kazandırır.',
    ],
    category: 'party',
    pace: 'quick',
    marathonEligible: true,
    resultMode: 'ranked',
    supportsDropIn: true,
    addedOrder: 3,
    minPlayers: 2,
    maxPlayers: 12,
    component: TrueOrBluff,
  },
  {
    id: 'hot-cold',
    name: '💣 Mayına Bastın!',
    description: 'Mayın Tarlası ızgarasında veya daralan sayı aralığında mayına basmadan sıranı sav; Yön Değiştir ve Pas Geç kartlarını akıllıca kullan!',
    howToPlay: [
      'Mayın Tarlası modunda kapalı kutuları açıp komşu mayın ipuçlarını oku; Aralık modunda gizli mayın sayısına basmadan tahmin yap.',
      'Her hamle için 12 saniyen var; mayına basan veya süresi dolan patlar, hayatta kalan diğer herkes +100 puan alır.',
      'Oyun boyu 1 kez 🔄 Yön Değiştir ve 1 kez ⏭️ Pas Geç kartıyla sırayı rakiplerine itebilirsin.',
    ],
    category: 'duel',
    pace: 'quick',
    marathonEligible: true,
    resultMode: 'ranked',
    addedOrder: 4,
    minPlayers: 2,
    maxPlayers: 12,
    component: HotCold,
  },
  {
    id: 'box-duel',
    name: '👀 Kutuna Bak & Kitle',
    description: 'Kutunu gizlice gör, elinde bomba varsa rakibine kitle, elmas varsa kalkanını koru!',
    howToPlay: [
      'Her turda herkes kendi kutusunun içini (Elmas +200, Altın +100, Gümüş +50, Boş 0 veya Bomba -100) gizlice görür.',
      'Aynı anda 3 hamleden birini seçersin: 🛡️ Kalkan, 🥷 Zorla Takas veya 🤝 Barışçıl Kal (+50 bonus).',
      'Oyun boyu sadece 2 Kalkan hakkın var; kalkanı bitmiş rakipleri takip et!',
    ],
    category: 'deduction',
    pace: 'quick',
    marathonEligible: true,
    resultMode: 'ranked',
    addedOrder: 5,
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
    category: 'duel',
    pace: 'quick',
    marathonEligible: true,
    resultMode: 'ranked',
    addedOrder: 6,
    minPlayers: 2,
    maxPlayers: 12,
    component: MemoryMatch,
  },
  {
    id: 'isim-sehir',
    name: '📝 İsim Şehir',
    description: 'Çarktan çıkan harfle 6 kategoriyi en hızlı sen doldur; hakem kontrol etsin, itirazda masa karar versin!',
    howToPlay: [
      'Her turda çarktan Ğ hariç bir Türkçe harf gelir ve herkes aynı anda 6 alanı doldurur.',
      '6 alanı doğru harfle ilk bitiren kalan süreyi 10 saniyeye çeker; süre dolunca hakem cevapları kontrol eder.',
      'Benzersiz doğru cevap +10, başka biriyle aynı cevap +5 puan kazandırır; karara katılmazsan oylama açabilirsin.',
    ],
    category: 'party',
    pace: 'quick',
    marathonEligible: true,
    resultMode: 'ranked',
    supportsDropIn: true,
    addedOrder: 7,
    minPlayers: 2,
    maxPlayers: 12,
    component: IsimSehir,
  },
  {
    id: 'flag-quiz',
    name: '🏁 Bayrak Bilmece',
    description: '190+ ülke bayrağı arasından doğru ülkeyi en hızlı sen bil; hız bonusunu kap, ikiz bayrak tuzaklarına düşme!',
    howToPlay: [
      'Oda kurucusu bayrak sayısını (10, 15 veya 20) ve zorluğu (Kolay, Orta, Zor) seçer.',
      'Her bayrak için 20 saniyen var; doğru cevap +10 puan, hızlı bilmek +1 ile +3 arası hız bonusu getirir.',
      'Zor modda birbirine çok benzeyen ikiz bayraklar çeldirici olur; zirvede eşitlik çıkarsa uzatma bayrağı açılır.',
    ],
    category: 'party',
    pace: 'quick',
    marathonEligible: true,
    resultMode: 'ranked',
    supportsDropIn: true,
    addedOrder: 8,
    minPlayers: 2,
    maxPlayers: 12,
    component: FlagQuiz,
  },
  {
    id: 'code-breaker',
    name: '🔐 Şifre Avcısı',
    description: 'Gizli renk ve şekil şifresini ipuçlarından en az hamlede çöz — ister ortak kasada yarış, ister 2 kişilik şifre düellosuna çık!',
    howToPlay: [
      'Ortak Kasa Yarışı modunda herkes aynı gizli şifreyi ortak süre boyunca çözmeye çalışır — biri kırsa bile diğerleri süre bitene dek devam eder!',
      'Her tahmin sonrası 🎯 Tam İsabet (doğru sembol + doğru yer) ve 🔄 Yeri Farklı (doğru sembol + yanlış yer) ipucu verilir.',
      'Şifreyi kıranlar taban puan + kalan tahmin hakkı + hız bonusu (ilk kırana ekstra liderlik bonusu) kapar; kıramayanlar en yakın tahminleriyle kısmi puan alır.',
    ],
    category: 'duel',
    pace: 'quick',
    marathonEligible: true,
    resultMode: 'ranked',
    supportsDropIn: false,
    addedOrder: 9,
    minPlayers: 2,
    maxPlayers: 12,
    component: CodeBreaker,
  },
  {
    id: 'operation-zero',
    name: '💣 Operasyon: Sıfır',
    description:
      'Biri cihazın başında, diğerleri teknik kılavuzda! Süre dolmadan konuşarak tüm kilit modüllerini ekipçe etkisiz hale getirin.',
    howToPlay: [
      'Odadan 1 kişi Teknisyen olur ve cihazın ekranını (kablolar, semboller, seri no, piller) görür; kılavuzu göremez.',
      'Diğer oyuncular Uzman olur ve Teknik Çözüm Kılavuzu ile Teknisyene adım adım yol gösterir; cihazı göremezler.',
      'Süre dolmadan ve hata hakkı bitmeden tüm modülleri yeşil kilide çevirirseniz tüm ekip birlikte kazanır!',
    ],
    category: 'coop',
    pace: 'scenario',
    marathonEligible: false,
    resultMode: 'coop',
    supportsDropIn: false,
    addedOrder: 10,
    minPlayers: 2,
    maxPlayers: 6,
    component: OperationZero,
  },
  {
    id: 'football-pair',
    name: '⚽ Futbolcu Çifti',
    description:
      'İki kulübü veya kulüp + ülkeyi birleştiren gerçek futbolcuyu bul; ister Kriter Çifti ile yarış, ister 3×3 Futbol Izgarası’nda taktik düelloya çık!',
    howToPlay: [
      'Kriter Çifti modunda ekrandaki iki kulüp, kulüp+ülke veya 2 futbolcunun ortak kulübü için gizlice seçim yap; kimsenin seçmediği doğru cevap ekstra benzersizlik bonusu verir.',
      '3×3 Futbol Izgarası modunda 1v1 veya 2 takım halinde 9 hücreden yatay, dikey ya da çapraz 3’lü yapmaya çalış; her futbolcu maçta sadece 1 kez kullanılabilir.',
      'Tüm cevaplar resmi A Takım maç kayıtlarıyla anında doğrulanır; 3×3’te eşitlik olursa Ani Ölüm Uzatması kazananı belirler.',
    ],
    category: 'duel',
    pace: 'quick',
    marathonEligible: true,
    resultMode: 'ranked',
    supportsDropIn: true,
    defaultStatus: 'active',
    addedOrder: 11,
    minPlayers: 2,
    maxPlayers: 12,
    component: FootballPair,
  },
  {
    id: 'vaka-404',
    name: '🔎 Vaka 404',
    description:
      'Delil klasörleri ekibe gizlice bölünür! Konuşarak çelişkileri yakalayın, ortak panoya sabitleyin ve final raporunda %100 uzlaşma sağlayın.',
    howToPlay: [
      '4 delil klasörü ekipteki oyunculara gizlice paylaştırılır — her oyuncu yalnızca kendi dosyalarını okuyabilir.',
      'Önemli bulduğun delilleri 📌 Ortak Pano’ya sabitle, çelişen kayıtları işaretle ve sesli konuşarak faili daralt.',
      'Final raporunda Fail, Kesin Delil ve Motivasyon sorularında tüm aktif oyuncular %100 aynı şıkta uzlaşmadan rapor teslim edilemez!',
    ],
    category: 'coop',
    pace: 'scenario',
    marathonEligible: false,
    resultMode: 'coop',
    supportsDropIn: false,
    defaultStatus: 'active',
    addedOrder: 12,
    minPlayers: 2,
    maxPlayers: 6,
    component: Vaka404,
  },
];

export const GAME_REGISTRY: GamePlugin[] = ALL_GAMES.filter((g) => !g.disabled);

export function getMarathonEligibleGames(): GamePlugin[] {
  return GAME_REGISTRY.filter(
    (g) => g.marathonEligible !== false && (g.defaultStatus ?? 'active') === 'active'
  );
}

export function getGameById(id: string): GamePlugin | undefined {
  return GAME_REGISTRY.find((g) => g.id === id);
}

export function getNewestGameIds(limit = 2): Set<string> {
  return new Set(
    [...GAME_REGISTRY]
      .filter((g) => (g.defaultStatus ?? 'active') === 'active')
      .sort((a, b) => b.addedOrder - a.addedOrder)
      .slice(0, limit)
      .map((g) => g.id)
  );
}