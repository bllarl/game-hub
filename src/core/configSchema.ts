import type { GameCategory, GamePace, MatchSummaryTone } from './types';

export type GameStatus = 'active' | 'hidden' | 'maintenance';
export type AnnouncementType = 'info' | 'warning' | 'event';

export interface ConfigParamOption {
  value: string | number;
  label: string;
}

export interface ConfigParamDef {
  key: string;
  label: string;
  description: string;
  type: 'number' | 'boolean' | 'select' | 'text';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: ConfigParamOption[];
  defaultValue: number | boolean | string;
}

export interface AnnouncementConfig {
  enabled: boolean;
  text: string;
  type: AnnouncementType;
  dismissible: boolean;
}

export interface FeatureFlagsConfig {
  voiceChatEnabled: boolean;
  gameIdeasEnabled: boolean;
  marathonEnabled: boolean;
  matchSummaryEnabled: boolean;
  shareCardEnabled: boolean;
  reactionsEnabled: boolean;
  lobbyPresenceEnabled: boolean;
}

export interface RoomSettingsConfig {
  maxPlayersPerRoom: number;
  hostTimeoutSec: number;
  newBadgeCount: number;
  marathonPresets: number[];
  matchSummaryTone: MatchSummaryTone;
}

export interface CategoryConfig {
  id: GameCategory;
  label: string;
  icon: string;
  sortOrder: number;
  visible: boolean;
}

export type GameParamValues = Record<string, number | boolean | string>;

export interface GameConfigOverride {
  status: GameStatus;
  maintenanceMessage: string;
  name: string;
  description: string;
  icon: string;
  tagLabel: string;
  category: GameCategory;
  sortOrder: number;
  addedOrder: number;
  minPlayers: number;
  maxPlayers: number;
  pace: GamePace;
  marathonEligible: boolean;
  supportsDropIn: boolean;
  howToPlay: string[];
  params: GameParamValues;
}

export interface GameConfigSnapshot {
  gameId: string;
  capturedAt: number;
  params: GameParamValues;
}

export interface GlobalAppConfig {
  schemaVersion: number;
  announcement: AnnouncementConfig;
  features: FeatureFlagsConfig;
  room: RoomSettingsConfig;
  categories: Record<GameCategory, CategoryConfig>;
  games: Record<string, GameConfigOverride>;
  updatedAt?: number;
  updatedBy?: string;
}

export const CONFIG_SCHEMA_VERSION = 1;

export const DEFAULT_ANNOUNCEMENT: AnnouncementConfig = {
  enabled: false,
  text: '',
  type: 'info',
  dismissible: true,
};

export const DEFAULT_FEATURES: FeatureFlagsConfig = {
  voiceChatEnabled: true,
  gameIdeasEnabled: true,
  marathonEnabled: true,
  matchSummaryEnabled: true,
  shareCardEnabled: true,
  reactionsEnabled: true,
  lobbyPresenceEnabled: true,
};

export const DEFAULT_ROOM_CONFIG: RoomSettingsConfig = {
  maxPlayersPerRoom: 12,
  hostTimeoutSec: 18,
  newBadgeCount: 2,
  marathonPresets: [3, 5],
  matchSummaryTone: 'mixed',
};

export const DEFAULT_CATEGORIES: Record<GameCategory, CategoryConfig> = {
  party: {
    id: 'party',
    label: 'Parti & Bilgi',
    icon: '🎉',
    sortOrder: 1,
    visible: true,
  },
  deduction: {
    id: 'deduction',
    label: 'Sosyal Çıkarım',
    icon: '🕵️',
    sortOrder: 2,
    visible: true,
  },
  duel: {
    id: 'duel',
    label: 'Zekâ & Düello',
    icon: '🧠',
    sortOrder: 3,
    visible: true,
  },
  coop: {
    id: 'coop',
    label: 'İş Birliği & Senaryo',
    icon: '🤝',
    sortOrder: 4,
    visible: true,
  },
};

export const GAME_PARAM_SCHEMAS: Record<string, ConfigParamDef[]> = {
  'everything-quiz': [
    {
      key: 'questionDurationSec',
      label: 'Soru Süresi',
      description: 'Her soru için oyunculara verilen cevaplama süresi.',
      type: 'number',
      min: 8,
      max: 60,
      step: 1,
      unit: 'sn',
      defaultValue: 20,
    },
    {
      key: 'defaultQuestionCount',
      label: 'Varsayılan Soru Sayısı',
      description: 'Kurulum ekranında seçili gelen soru adedi.',
      type: 'number',
      min: 3,
      max: 25,
      step: 1,
      unit: 'soru',
      defaultValue: 10,
    },
    {
      key: 'baseCorrectPoints',
      label: 'Doğru Cevap Taban Puanı',
      description: 'Doğru şıkkı bilen her oyuncuya eklenen puan.',
      type: 'number',
      min: 10,
      max: 500,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'speedBonusMax',
      label: 'Maksimum Hız Bonusu',
      description: '0 iken kapalıdır; açıldığında hızlı doğru cevaplara ek puan verir.',
      type: 'number',
      min: 0,
      max: 100,
      step: 5,
      unit: 'puan',
      defaultValue: 0,
    },
    {
      key: 'revealDurationSec',
      label: 'Otomatik Açıklama Süresi',
      description: '0 iken kurucu elle geçer; >0 ise bu süre sonunda sonraki soruya geçer.',
      type: 'number',
      min: 0,
      max: 20,
      step: 1,
      unit: 'sn',
      defaultValue: 0,
    },
  ],
  'closest-guess': [
    {
      key: 'questionDurationSec',
      label: 'Tahmin Süresi',
      description: 'Her sayısal soru için tahmin gönderme süresi.',
      type: 'number',
      min: 8,
      max: 60,
      step: 1,
      unit: 'sn',
      defaultValue: 20,
    },
    {
      key: 'defaultQuestionCount',
      label: 'Varsayılan Tur Sayısı',
      description: 'Kurulum ekranında seçili gelen varsayılan soru adedi.',
      type: 'number',
      min: 3,
      max: 25,
      step: 1,
      unit: 'tur',
      defaultValue: 10,
    },
    {
      key: 'winnerPoints',
      label: 'Kazanan Puanı',
      description: 'En yakın tahmini yapan (veya eşitlikte en hızlı) oyuncunun puanı.',
      type: 'number',
      min: 5,
      max: 200,
      step: 5,
      unit: 'puan',
      defaultValue: 10,
    },
    {
      key: 'tiePoints',
      label: 'Eşitlik Puanı',
      description: 'Aynı uzaklıkta tahmin yapan diğer oyuncuların aldığı puan.',
      type: 'number',
      min: 0,
      max: 150,
      step: 1,
      unit: 'puan',
      defaultValue: 7,
    },
    {
      key: 'exactHitPoints',
      label: 'Tam İsabet Puanı',
      description: 'Sayıyı birebir tutturan en hızlı oyuncunun puanı.',
      type: 'number',
      min: 10,
      max: 300,
      step: 5,
      unit: 'puan',
      defaultValue: 20,
    },
    {
      key: 'revealDurationSec',
      label: 'Otomatik Açıklama Süresi',
      description: '0 iken kurucu elle geçer; >0 ise süre sonunda sonraki tura geçer.',
      type: 'number',
      min: 0,
      max: 20,
      step: 1,
      unit: 'sn',
      defaultValue: 0,
    },
  ],
  'true-or-bluff': [
    {
      key: 'questionDurationSec',
      label: 'Soru Süresi',
      description: 'Her iddia için karar verme süresi.',
      type: 'number',
      min: 6,
      max: 45,
      step: 1,
      unit: 'sn',
      defaultValue: 15,
    },
    {
      key: 'defaultQuestionCount',
      label: 'Varsayılan Tur Sayısı',
      description: 'Kurulum ekranında seçili gelen varsayılan ifade sayısı.',
      type: 'number',
      min: 3,
      max: 25,
      step: 1,
      unit: 'tur',
      defaultValue: 10,
    },
    {
      key: 'baseCorrectPoints',
      label: 'Doğru Sezgi Puanı',
      description: 'Doğru tahminde bulunan oyunculara verilen taban puan.',
      type: 'number',
      min: 10,
      max: 500,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'speedBonusMax',
      label: 'Maksimum Hız Bonusu',
      description: '0 iken kapalıdır; açıldığında hızlı doğru kararlara ek puan verir.',
      type: 'number',
      min: 0,
      max: 100,
      step: 5,
      unit: 'puan',
      defaultValue: 0,
    },
    {
      key: 'revealDurationSec',
      label: 'Otomatik Açıklama Süresi',
      description: '0 iken kurucu elle geçer; >0 ise süre sonunda sonraki tura geçer.',
      type: 'number',
      min: 0,
      max: 20,
      step: 1,
      unit: 'sn',
      defaultValue: 0,
    },
  ],
  'isim-sehir': [
    {
      key: 'writingDurationSec',
      label: 'Varsayılan Yazma Süresi',
      description: 'Kurulum ekranında seçili gelen tur yazma süresi.',
      type: 'number',
      min: 25,
      max: 120,
      step: 5,
      unit: 'sn',
      defaultValue: 60,
    },
    {
      key: 'hurryCountdownSec',
      label: '6/6 Erken Bitiş Geri Sayımı',
      description: 'Bir oyuncu 6 alanı doldurup bitirdiğinde kalan sürenin ineceği değer.',
      type: 'number',
      min: 5,
      max: 25,
      step: 1,
      unit: 'sn',
      defaultValue: 10,
    },
    {
      key: 'defaultRounds',
      label: 'Varsayılan Tur Sayısı',
      description: 'Kurulum ekranında seçili gelen tur adedi.',
      type: 'number',
      min: 2,
      max: 15,
      step: 1,
      unit: 'tur',
      defaultValue: 5,
    },
    {
      key: 'uniqueWordPoints',
      label: 'Tekil Kelime Puanı',
      description: 'Yalnızca bir oyuncunun yazdığı geçerli cevabın puanı.',
      type: 'number',
      min: 5,
      max: 50,
      step: 5,
      unit: 'puan',
      defaultValue: 10,
    },
    {
      key: 'duplicateWordPoints',
      label: 'Pişti Kelime Puanı',
      description: 'İki veya daha fazla oyuncunun aynı yazdığı geçerli cevabın puanı.',
      type: 'number',
      min: 0,
      max: 25,
      step: 1,
      unit: 'puan',
      defaultValue: 5,
    },
    {
      key: 'appealVoteDurationSec',
      label: 'İtiraz Oylama Süresi',
      description: '0 iken çoğunlukla kapanır; >0 ise bu süre sonunda açık itirazlar sonuçlanır.',
      type: 'number',
      min: 0,
      max: 60,
      step: 5,
      unit: 'sn',
      defaultValue: 0,
    },
  ],
  'flag-quiz': [
    {
      key: 'questionDurationSec',
      label: 'Bayrak Süresi',
      description: 'Her ülke bayrağı için tanınan cevap süresi.',
      type: 'number',
      min: 8,
      max: 45,
      step: 1,
      unit: 'sn',
      defaultValue: 20,
    },
    {
      key: 'defaultQuestionCount',
      label: 'Varsayılan Bayrak Sayısı',
      description: 'Kurulumda ilk seçili gelen bayrak sayısı.',
      type: 'select',
      options: [
        { value: 10, label: '10 Bayrak' },
        { value: 15, label: '15 Bayrak' },
        { value: 20, label: '20 Bayrak' },
      ],
      defaultValue: 10,
    },
    {
      key: 'defaultDifficulty',
      label: 'Varsayılan Zorluk',
      description: 'Kurulumda ilk seçili gelen zorluk seviyesi.',
      type: 'select',
      options: [
        { value: 'easy', label: 'Kolay' },
        { value: 'medium', label: 'Orta' },
        { value: 'hard', label: 'Zor' },
      ],
      defaultValue: 'medium',
    },
    {
      key: 'baseCorrectPoints',
      label: 'Doğru Cevap Puanı',
      description: 'Doğru ülkeyi bilen oyuncunun taban puanı.',
      type: 'number',
      min: 5,
      max: 100,
      step: 5,
      unit: 'puan',
      defaultValue: 10,
    },
    {
      key: 'speedBonusMax',
      label: 'Maksimum Hız Bonusu',
      description: 'Hızlı doğru cevaba verilebilecek en yüksek ek puan.',
      type: 'number',
      min: 0,
      max: 20,
      step: 1,
      unit: 'puan',
      defaultValue: 3,
    },
    {
      key: 'revealDurationSec',
      label: 'Otomatik Açıklama Süresi',
      description: '0 iken kurucu elle geçer; >0 ise süre sonunda sonraki bayrağa geçer.',
      type: 'number',
      min: 0,
      max: 20,
      step: 1,
      unit: 'sn',
      defaultValue: 0,
    },
  ],
  'hot-cold': [
    {
      key: 'turnDurationSec',
      label: 'Hamle Süresi',
      description: 'Sırası gelen oyuncunun hamle yapması gereken süre.',
      type: 'number',
      min: 5,
      max: 30,
      step: 1,
      unit: 'sn',
      defaultValue: 12,
    },
    {
      key: 'defaultMinRange',
      label: 'Varsayılan Alt Sınır',
      description: 'Aralık modunda sayı tahmininin başlangıç alt sınırı.',
      type: 'number',
      min: 1,
      max: 50,
      step: 1,
      defaultValue: 1,
    },
    {
      key: 'defaultMaxRange',
      label: 'Varsayılan Üst Sınır (Aralık)',
      description: 'Aralık moduna geçildiğinde seçili gelen üst sayı sınırı.',
      type: 'number',
      min: 20,
      max: 1000,
      step: 10,
      defaultValue: 100,
    },
    {
      key: 'defaultGridSize',
      label: 'Varsayılan Izgara Boyutu',
      description: 'Mayın Tarlası modunda varsayılan kutu sayısı.',
      type: 'select',
      options: [
        { value: 16, label: '4×4 (16 Kutu)' },
        { value: 25, label: '5×5 (25 Kutu)' },
        { value: 36, label: '6×6 (36 Kutu)' },
        { value: 49, label: '7×7 (49 Kutu)' },
      ],
      defaultValue: 25,
    },
    {
      key: 'survivalPoints',
      label: 'Hayatta Kalma Puanı',
      description: 'Biri patladığında hayatta kalan diğer her oyuncuya eklenen puan.',
      type: 'number',
      min: 20,
      max: 500,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'boomPenalty',
      label: 'Patlama Puan Cezası',
      description: 'Mayına basan veya süresi dolan oyuncudan düşülen puan (0 = düşmez).',
      type: 'number',
      min: 0,
      max: 200,
      step: 10,
      unit: 'puan',
      defaultValue: 0,
    },
  ],
  'memory-match': [
    {
      key: 'turnDurationSec',
      label: 'Hamle Süresi',
      description: 'Sırası gelen oyuncunun kart açması gereken süre.',
      type: 'number',
      min: 6,
      max: 40,
      step: 1,
      unit: 'sn',
      defaultValue: 15,
    },
    {
      key: 'mismatchDelayMs',
      label: 'Kart Kapanma Gecikmesi',
      description: 'Eşleşmeyen iki kartın geri kapanmadan önce açık kalma süresi.',
      type: 'number',
      min: 500,
      max: 3000,
      step: 50,
      unit: 'ms',
      defaultValue: 1250,
    },
    {
      key: 'defaultGridSize',
      label: 'Varsayılan Izgara Boyutu',
      description: 'Kurulumda ilk seçili gelen kart masası boyutu.',
      type: 'select',
      options: [
        { value: '4x4', label: '4 × 4 (16 Kart)' },
        { value: '4x5', label: '4 × 5 (20 Kart)' },
        { value: '6x6', label: '6 × 6 (36 Kart)' },
      ],
      defaultValue: '4x4',
    },
    {
      key: 'matchPoints',
      label: 'Eşleşme Taban Puanı',
      description: 'Doğru eşleştirilen her çift için verilen taban puan.',
      type: 'number',
      min: 20,
      max: 500,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'streakBonus',
      label: 'Seri Bonusu',
      description: 'Üst üste yapılan her ekstra eşleşmede artan kombo puanı.',
      type: 'number',
      min: 0,
      max: 200,
      step: 10,
      unit: 'puan',
      defaultValue: 50,
    },
  ],
  'box-duel': [
    {
      key: 'actionDurationSec',
      label: 'Aksiyon Süresi',
      description: 'Her turda Kalkan / Takas / Barışçıl hamlesini seçme süresi.',
      type: 'number',
      min: 8,
      max: 45,
      step: 1,
      unit: 'sn',
      defaultValue: 20,
    },
    {
      key: 'defaultRounds',
      label: 'Varsayılan Tur Sayısı',
      description: 'Kurulumda ilk seçili gelen tur adedi.',
      type: 'number',
      min: 2,
      max: 12,
      step: 1,
      unit: 'tur',
      defaultValue: 5,
    },
    {
      key: 'initialShields',
      label: 'Başlangıç Kalkanı',
      description: 'Maç başında her oyuncuya verilen kalkan hakkı.',
      type: 'number',
      min: 0,
      max: 5,
      step: 1,
      unit: 'adet',
      defaultValue: 2,
    },
    {
      key: 'peaceBonus',
      label: 'Barışçıl Kal Bonusu',
      description: 'Barışçıl seçip takasa uğramayan oyuncuya verilen cesaret bonusu.',
      type: 'number',
      min: 0,
      max: 200,
      step: 10,
      unit: 'puan',
      defaultValue: 50,
    },
    {
      key: 'bombPenalty',
      label: 'Bomba Cezası',
      description: 'Tur sonunda elinde bomba kalan oyuncunun puan kaybı.',
      type: 'number',
      min: 20,
      max: 300,
      step: 10,
      unit: 'puan',
      defaultValue: 100,
    },
    {
      key: 'tieExtraShields',
      label: 'Uzatma Ek Kalkanı',
      description: 'Uzatma turuna kalkanı bitmiş giren liderlere tanımlanan kalkan sayısı.',
      type: 'number',
      min: 0,
      max: 3,
      step: 1,
      unit: 'adet',
      defaultValue: 1,
    },
  ],
  'code-breaker': [
    {
      key: 'defaultCodeLength',
      label: 'Varsayılan Hane Uzunluğu',
      description: 'Kurulumda ilk seçili gelen gizli şifre hane sayısı.',
      type: 'select',
      options: [
        { value: 4, label: '4 Haneli' },
        { value: 5, label: '5 Haneli' },
      ],
      defaultValue: 4,
    },
    {
      key: 'defaultMaxAttempts',
      label: 'Varsayılan Tahmin Hakkı',
      description: 'Kurulumda ilk seçili gelen toplam tahmin hakkı.',
      type: 'select',
      options: [
        { value: 8, label: '8 Hak' },
        { value: 10, label: '10 Hak' },
      ],
      defaultValue: 8,
    },
    {
      key: 'defaultRoundDurationSec',
      label: 'Varsayılan Tur Süresi',
      description: 'Kurulumda ilk seçili gelen ortak kasa / çözme süresi.',
      type: 'select',
      options: [
        { value: 120, label: '2 Dakika (120 sn)' },
        { value: 180, label: '3 Dakika (180 sn)' },
        { value: 240, label: '4 Dakika (240 sn)' },
      ],
      defaultValue: 180,
    },
    {
      key: 'defaultAllowRepeats',
      label: 'Varsayılan Tekrarlı Renk İzni',
      description: 'Aynı renk/şeklin gizli şifrede birden fazla kez bulunmasına varsayılan izin.',
      type: 'boolean',
      defaultValue: false,
    },
    {
      key: 'crackBasePoints',
      label: 'Kırma Taban Puanı',
      description: 'Gizli şifreyi başarıyla kıran her oyuncuya verilen taban puan.',
      type: 'number',
      min: 100,
      max: 1000,
      step: 50,
      unit: 'puan',
      defaultValue: 500,
    },
    {
      key: 'remainingAttemptBonus',
      label: 'Kalan Hak Bonusu',
      description: 'Şifreyi kırdıktan sonra artan her tahmin hakkı başına ek puan.',
      type: 'number',
      min: 0,
      max: 150,
      step: 10,
      unit: 'puan',
      defaultValue: 50,
    },
    {
      key: 'speedBonusMax',
      label: 'Maksimum Hız Bonusu',
      description: 'Kalan sürenin toplam süreye oranına göre verilen tavan hız bonusu.',
      type: 'number',
      min: 0,
      max: 500,
      step: 25,
      unit: 'puan',
      defaultValue: 300,
    },
    {
      key: 'firstCrackBonus',
      label: 'İlk Kıran Liderlik Bonusu',
      description: 'Ortak kasa yarışında şifreyi ilk kıran oyuncuya verilen küçük ekstra bonus.',
      type: 'number',
      min: 0,
      max: 200,
      step: 10,
      unit: 'puan',
      defaultValue: 50,
    },
    {
      key: 'exactMatchPoints',
      label: 'Yakın Tahmin: Tam İsabet',
      description: 'Şifreyi kıramayanlarda en iyi denemedeki her tam isabet (doğru yer & renk) puanı.',
      type: 'number',
      min: 10,
      max: 150,
      step: 5,
      unit: 'puan',
      defaultValue: 70,
    },
    {
      key: 'colorMatchPoints',
      label: 'Yakın Tahmin: Renk İsabeti',
      description: 'Şifreyi kıramayanlarda en iyi denemedeki her doğru renk (yanlış yer) puanı.',
      type: 'number',
      min: 5,
      max: 75,
      step: 5,
      unit: 'puan',
      defaultValue: 25,
    },
  ],
  'operation-zero': [
    {
      key: 'defaultTimeSec',
      label: 'Varsayılan Görev Süresi',
      description: 'Kurulum ekranında ilk seçili gelen cihaz çözme süresi.',
      type: 'select',
      options: [
        { value: 180, label: '3 Dakika (180 sn)' },
        { value: 240, label: '4 Dakika (240 sn)' },
        { value: 300, label: '5 Dakika (300 sn)' },
      ],
      defaultValue: 240,
    },
    {
      key: 'defaultModuleCount',
      label: 'Varsayılan Modül Sayısı',
      description: 'Cihaz üzerinde kaç adet kilit modülü oluşturulacağı.',
      type: 'select',
      options: [
        { value: 3, label: '3 Modül' },
        { value: 4, label: '4 Modül' },
        { value: 5, label: '5 Modül' },
      ],
      defaultValue: 4,
    },
    {
      key: 'defaultMaxStrikes',
      label: 'Varsayılan Hata Hakkı',
      description: 'Cihaz patlamadan önce izin verilen yanlış hamle sayısı.',
      type: 'select',
      options: [
        { value: 2, label: '2 Hata Hakkı' },
        { value: 3, label: '3 Hata Hakkı' },
      ],
      defaultValue: 3,
    },
    {
      key: 'defaultDifficulty',
      label: 'Varsayılan Zorluk',
      description: 'Kablo sayısı ve modül karışımını belirleyen varsayılan seviye.',
      type: 'select',
      options: [
        { value: 'easy', label: 'Kolay' },
        { value: 'medium', label: 'Orta' },
        { value: 'hard', label: 'Zor' },
      ],
      defaultValue: 'medium',
    },
    {
      key: 'allowRolePick',
      label: 'Teknisyen Elle Seçilebilsin',
      description: 'Kapalıysa teknisyen her maçta otomatik rastgele atanır.',
      type: 'boolean',
      defaultValue: true,
    },
  ],
};

export function getDefaultParamsForGame(gameId: string): GameParamValues {
  const defs = GAME_PARAM_SCHEMAS[gameId] || [];
  const result: GameParamValues = {};
  defs.forEach((def) => {
    result[def.key] = def.defaultValue;
  });
  return result;
}

export function sanitizeParamsForGame(
  gameId: string,
  rawParams?: Record<string, unknown>
): GameParamValues {
  const defs = GAME_PARAM_SCHEMAS[gameId] || [];
  const result: GameParamValues = {};

  defs.forEach((def) => {
    const rawVal = rawParams?.[def.key];
    if (rawVal === undefined || rawVal === null) {
      result[def.key] = def.defaultValue;
      return;
    }

    if (def.type === 'number') {
      const parsed = Number(rawVal);
      if (!Number.isFinite(parsed)) {
        result[def.key] = def.defaultValue;
        return;
      }
      let clamped = parsed;
      if (typeof def.min === 'number') clamped = Math.max(def.min, clamped);
      if (typeof def.max === 'number') clamped = Math.min(def.max, clamped);
      result[def.key] = clamped;
      return;
    }

    if (def.type === 'boolean') {
      result[def.key] = Boolean(rawVal);
      return;
    }

    if (def.type === 'select') {
      const matched = def.options?.find((opt) => String(opt.value) === String(rawVal));
      result[def.key] = matched ? matched.value : def.defaultValue;
      return;
    }

    result[def.key] = String(rawVal).slice(0, 160);
  });

  return result;
}

export const DEFAULT_GAMES_META: Record<string, Omit<GameConfigOverride, 'params'>> = {
  'everything-quiz': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🎯 Konu Sende',
    description:
      'Aklındaki konuyu yaz, 4 şıklı bilgi yarışması saniyeler içinde masaya gelsin.',
    icon: '🎯',
    tagLabel: 'Bilgi Yarışması',
    category: 'party',
    sortOrder: 1,
    addedOrder: 1,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Oda kurucusu konuyu ve soru sayısını seçer — isterseniz ortaya karışık da oynayabilirsiniz.',
      'Her soru için 20 saniyen var; süre bitmeden şıkkını değiştirebilirsin.',
      'Doğru cevap +100 puan getirir; zirvede eşitlik olursa uzatma turları açılır.',
    ],
  },
  'closest-guess': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '📏 Tam İsabet',
    description:
      'Cevabı sayı olan sorularda en yakın tahmini yapan puanı kapar; eşitlikte hızlı olan kazanır.',
    icon: '📏',
    tagLabel: 'Sayısal Tahmin',
    category: 'party',
    sortOrder: 2,
    addedOrder: 2,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Her turda cevabı net bir sayı olan şaşırtıcı bir soru ekrana gelir.',
      'Doğru cevaba en yakın tahmini yapan puanı kapar; aynı farkta daha hızlı gönderen öne geçer.',
      'Sayıyı birebir tutturan oyuncu ekstra tam isabet bonusu alır.',
    ],
  },
  'true-or-bluff': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🎭 Gerçek mi, Blöf mü?',
    description:
      'Kulağa tuhaf gelen bilgilerin hangisi gerçekten yaşanmış, hangisi ustaca bir blöf? Sezgine güven!',
    icon: '🎭',
    tagLabel: 'Sezgi & Blöf',
    category: 'party',
    sortOrder: 3,
    addedOrder: 3,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Her turda masaya kulağa şaşırtıcı gelen bir iddia bırakılır.',
      '15 saniye içinde bunun gerçek bir bilgi mi yoksa inandırıcı bir blöf mü olduğuna karar ver.',
      'Doğru sezgi +100 puan kazandırır.',
    ],
  },
  'hot-cold': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '💣 Mayına Bastın!',
    description:
      'Mayın Tarlası ızgarasında veya daralan sayı aralığında mayına basmadan sıranı sav; Yön Değiştir ve Pas Geç kartlarını akıllıca kullan!',
    icon: '💣',
    tagLabel: 'Sabotaj',
    category: 'duel',
    sortOrder: 4,
    addedOrder: 4,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: false,
    howToPlay: [
      'Mayın Tarlası modunda kapalı kutuları açıp komşu mayın ipuçlarını oku; Aralık modunda gizli mayın sayısına basmadan tahmin yap.',
      'Her hamle için 12 saniyen var; mayına basan veya süresi dolan patlar, hayatta kalan diğer herkes +100 puan alır.',
      'Oyun boyu 1 kez 🔄 Yön Değiştir ve 1 kez ⏭️ Pas Geç kartıyla sırayı rakiplerine itebilirsin.',
    ],
  },
  'box-duel': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '👀 Kutuna Bak & Kitle',
    description:
      'Kutunu gizlice gör, elinde bomba varsa rakibine kitle, elmas varsa kalkanını koru!',
    icon: '👀',
    tagLabel: 'Blöf & Strateji',
    category: 'deduction',
    sortOrder: 5,
    addedOrder: 5,
    minPlayers: 3,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: false,
    howToPlay: [
      'Her turda herkes kendi kutusunun içini (Elmas +200, Altın +100, Gümüş +50, Boş 0 veya Bomba -100) gizlice görür.',
      'Aynı anda 3 hamleden birini seçersin: 🛡️ Kalkan, 🥷 Zorla Takas veya 🤝 Barışçıl Kal (+50 bonus).',
      'Oyun boyu sadece 2 Kalkan hakkın var; kalkanı bitmiş rakipleri takip et!',
    ],
  },
  'memory-match': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🃏 Eşini Bul!',
    description:
      'Kapalı kartların yerini aklında tut, çiftleri yakala ve seri bonusuyla farkı aç!',
    icon: '🃏',
    tagLabel: 'Hafıza',
    category: 'duel',
    sortOrder: 6,
    addedOrder: 6,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: false,
    howToPlay: [
      'Sırası gelen oyuncu 15 saniye içinde iki kapalı kart açar; eşleşmezse kartlar kapanır ve sıra geçer.',
      'Eşleşen çifti bulursan puanı kapar ve bir hamle hakkı daha kazanırsın; üst üste bulmak 🔥 seri bonusu verir.',
      'Masa bittiğinde 1. sırada eşitlik varsa liderler arasında 3×4 uzatma masası açılır.',
    ],
  },
  'isim-sehir': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '📝 İsim Şehir',
    description:
      'Çarktan çıkan harfle 6 kategoriyi en hızlı sen doldur; hakem kontrol etsin, itirazda masa karar versin!',
    icon: '📝',
    tagLabel: 'Kelime Yarışı',
    category: 'party',
    sortOrder: 7,
    addedOrder: 7,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Her turda çarktan Ğ hariç bir Türkçe harf gelir ve herkes aynı anda 6 alanı doldurur.',
      '6 alanı doğru harfle ilk bitiren kalan süreyi 10 saniyeye çeker; süre dolunca hakem cevapları kontrol eder.',
      'Benzersiz doğru cevap +10, başka biriyle aynı cevap +5 puan kazandırır; karara katılmazsan oylama açabilirsin.',
    ],
  },
  'flag-quiz': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🏁 Bayrak Bilmece',
    description:
      '190+ ülke bayrağı arasından doğru ülkeyi en hızlı sen bil; hız bonusunu kap, ikiz bayrak tuzaklarına düşme!',
    icon: '🏁',
    tagLabel: 'Bayrak Yarışı',
    category: 'party',
    sortOrder: 8,
    addedOrder: 8,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: true,
    howToPlay: [
      'Oda kurucusu bayrak sayısını (10, 15 veya 20) ve zorluğu (Kolay, Orta, Zor) seçer.',
      'Her bayrak için 20 saniyen var; doğru cevap +10 puan, hızlı bilmek +1 ile +3 arası hız bonusu getirir.',
      'Zor modda birbirine çok benzeyen ikiz bayraklar çeldirici olur; zirvede eşitlik çıkarsa uzatma bayrağı açılır.',
    ],
  },
  'code-breaker': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '🔐 Şifre Avcısı',
    description:
      'Gizli renk ve şekil şifresini ipuçlarından en az hamlede çöz — ister ortak kasada yarış, ister 2 kişilik şifre düellosuna çık!',
    icon: '🔐',
    tagLabel: 'Mantık & Şifre',
    category: 'duel',
    sortOrder: 9,
    addedOrder: 9,
    minPlayers: 2,
    maxPlayers: 12,
    pace: 'quick',
    marathonEligible: true,
    supportsDropIn: false,
    howToPlay: [
      'Ortak Kasa Yarışı modunda herkes aynı gizli şifreyi ortak süre boyunca çözmeye çalışır — biri kırsa bile diğerleri süre bitene dek devam eder!',
      'Her tahmin sonrası 🎯 Tam İsabet (doğru sembol + doğru yer) ve 🔄 Yeri Farklı (doğru sembol + yanlış yer) ipucu verilir.',
      'Şifreyi kıranlar taban puan + kalan tahmin hakkı + hız bonusu (ilk kırana ekstra liderlik bonusu) kapar; kıramayanlar en yakın tahminleriyle kısmi puan alır.',
    ],
  },
  'operation-zero': {
    status: 'active',
    maintenanceMessage: 'Bu oyun kısa süreli bakımda, birazdan tekrar açılacak.',
    name: '💣 Operasyon: Sıfır',
    description:
      'Biri cihazın başında, diğerleri teknik kılavuzda! Süre dolmadan konuşarak tüm kilit modüllerini ekipçe etkisiz hale getirin.',
    icon: '💣',
    tagLabel: 'Asimetrik Co-op',
    category: 'coop',
    sortOrder: 10,
    addedOrder: 10,
    minPlayers: 2,
    maxPlayers: 6,
    pace: 'scenario',
    marathonEligible: false,
    supportsDropIn: false,
    howToPlay: [
      'Odadan 1 kişi Teknisyen olur ve cihazın ekranını (kablolar, semboller, seri no, piller) görür; kılavuzu göremez.',
      'Diğer oyuncular Uzman olur ve Teknik Çözüm Kılavuzu ile Teknisyene adım adım yol gösterir; cihazı göremezler.',
      'Süre dolmadan ve hata hakkı bitmeden tüm modülleri yeşil kilide çevirirseniz tüm ekip birlikte kazanır!',
    ],
  },
};

export function buildDefaultGameConfig(gameId: string): GameConfigOverride {
  const base = DEFAULT_GAMES_META[gameId];
  if (!base) {
    return {
      status: 'active',
      maintenanceMessage: 'Bu oyun kısa süreli bakımda.',
      name: gameId,
      description: '',
      icon: '🎮',
      tagLabel: 'Parti Oyunu',
      category: 'party',
      sortOrder: 99,
      addedOrder: 1,
      minPlayers: 2,
      maxPlayers: 12,
      pace: 'quick',
      marathonEligible: true,
      supportsDropIn: false,
      howToPlay: [],
      params: getDefaultParamsForGame(gameId),
    };
  }
  return {
    ...base,
    howToPlay: [...base.howToPlay],
    params: getDefaultParamsForGame(gameId),
  };
}

export function buildDefaultGlobalConfig(): GlobalAppConfig {
  const games: Record<string, GameConfigOverride> = {};
  Object.keys(DEFAULT_GAMES_META).forEach((id) => {
    games[id] = buildDefaultGameConfig(id);
  });

  const categories: Record<GameCategory, CategoryConfig> = {
    party: { ...DEFAULT_CATEGORIES.party },
    deduction: { ...DEFAULT_CATEGORIES.deduction },
    duel: { ...DEFAULT_CATEGORIES.duel },
    coop: { ...DEFAULT_CATEGORIES.coop },
  };

  return {
    schemaVersion: CONFIG_SCHEMA_VERSION,
    announcement: { ...DEFAULT_ANNOUNCEMENT },
    features: { ...DEFAULT_FEATURES },
    room: {
      ...DEFAULT_ROOM_CONFIG,
      marathonPresets: [...DEFAULT_ROOM_CONFIG.marathonPresets],
    },
    categories,
    games,
  };
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function mergeGlobalConfig(raw: unknown): GlobalAppConfig {
  const defaults = buildDefaultGlobalConfig();
  const src = asRecord(raw);

  // Announcement
  const rawAnn = asRecord(src.announcement);
  const annType =
    rawAnn.type === 'info' || rawAnn.type === 'warning' || rawAnn.type === 'event'
      ? rawAnn.type
      : defaults.announcement.type;
  const announcement: AnnouncementConfig = {
    enabled:
      typeof rawAnn.enabled === 'boolean' ? rawAnn.enabled : defaults.announcement.enabled,
    text: typeof rawAnn.text === 'string' ? rawAnn.text.slice(0, 280) : defaults.announcement.text,
    type: annType,
    dismissible:
      typeof rawAnn.dismissible === 'boolean'
        ? rawAnn.dismissible
        : defaults.announcement.dismissible,
  };

  // Features
  const rawFeat = asRecord(src.features);
  const features: FeatureFlagsConfig = {
    voiceChatEnabled:
      typeof rawFeat.voiceChatEnabled === 'boolean'
        ? rawFeat.voiceChatEnabled
        : defaults.features.voiceChatEnabled,
    gameIdeasEnabled:
      typeof rawFeat.gameIdeasEnabled === 'boolean'
        ? rawFeat.gameIdeasEnabled
        : defaults.features.gameIdeasEnabled,
    marathonEnabled:
      typeof rawFeat.marathonEnabled === 'boolean'
        ? rawFeat.marathonEnabled
        : defaults.features.marathonEnabled,
    matchSummaryEnabled:
      typeof rawFeat.matchSummaryEnabled === 'boolean'
        ? rawFeat.matchSummaryEnabled
        : defaults.features.matchSummaryEnabled,
    shareCardEnabled:
      typeof rawFeat.shareCardEnabled === 'boolean'
        ? rawFeat.shareCardEnabled
        : defaults.features.shareCardEnabled,
    reactionsEnabled:
      typeof rawFeat.reactionsEnabled === 'boolean'
        ? rawFeat.reactionsEnabled
        : defaults.features.reactionsEnabled,
    lobbyPresenceEnabled:
      typeof rawFeat.lobbyPresenceEnabled === 'boolean'
        ? rawFeat.lobbyPresenceEnabled
        : defaults.features.lobbyPresenceEnabled,
  };

  // Room settings
  const rawRoom = asRecord(src.room);
  const rawPresets = Array.isArray(rawRoom.marathonPresets)
    ? Array.from(
        new Set(
          rawRoom.marathonPresets
            .map((v) => Math.round(Number(v)))
            .filter((n) => n === 3 || n === 5)
        )
      ).sort((a, b) => a - b)
    : [];
  const rawTone = rawRoom.matchSummaryTone ?? src.matchSummaryTone;
  const matchSummaryTone: MatchSummaryTone =
    rawTone === 'standard' ||
    rawTone === 'savage' ||
    rawTone === 'absurd' ||
    rawTone === 'mixed'
      ? rawTone
      : defaults.room.matchSummaryTone;

  const room: RoomSettingsConfig = {
    maxPlayersPerRoom: clampInt(
      rawRoom.maxPlayersPerRoom,
      defaults.room.maxPlayersPerRoom,
      4,
      20
    ),
    hostTimeoutSec: clampInt(rawRoom.hostTimeoutSec, defaults.room.hostTimeoutSec, 8, 60),
    newBadgeCount: clampInt(rawRoom.newBadgeCount, defaults.room.newBadgeCount, 0, 6),
    marathonPresets: rawPresets.length > 0 ? rawPresets : [...defaults.room.marathonPresets],
    matchSummaryTone,
  };

  // Categories
  const rawCats = asRecord(src.categories);
  const categories = { ...defaults.categories };
  (['party', 'deduction', 'duel', 'coop'] as GameCategory[]).forEach((catId) => {
    const rawCat = asRecord(rawCats[catId]);
    const defCat = defaults.categories[catId];
    categories[catId] = {
      id: catId,
      label:
        typeof rawCat.label === 'string' && rawCat.label.trim()
          ? rawCat.label.trim().slice(0, 40)
          : defCat.label,
      icon:
        typeof rawCat.icon === 'string' && rawCat.icon.trim()
          ? rawCat.icon.trim().slice(0, 8)
          : defCat.icon,
      sortOrder: clampInt(rawCat.sortOrder, defCat.sortOrder, 1, 20),
      visible: typeof rawCat.visible === 'boolean' ? rawCat.visible : defCat.visible,
    };
  });

  // Games
  const rawGames = asRecord(src.games);
  const games: Record<string, GameConfigOverride> = {};
  Object.keys(defaults.games).forEach((gameId) => {
    const defGame = defaults.games[gameId];
    const rawGame = asRecord(rawGames[gameId]);
    const status: GameStatus =
      rawGame.status === 'active' ||
      rawGame.status === 'hidden' ||
      rawGame.status === 'maintenance'
        ? rawGame.status
        : defGame.status;
    const category: GameCategory =
      rawGame.category === 'party' ||
      rawGame.category === 'deduction' ||
      rawGame.category === 'duel' ||
      rawGame.category === 'coop'
        ? rawGame.category
        : defGame.category;
    const pace: GamePace =
      rawGame.pace === 'quick' || rawGame.pace === 'scenario' ? rawGame.pace : defGame.pace;
    const minPlayers = clampInt(rawGame.minPlayers, defGame.minPlayers, 2, 20);
    const maxPlayers = clampInt(rawGame.maxPlayers, defGame.maxPlayers, minPlayers, 20);
    const howToPlay = Array.isArray(rawGame.howToPlay)
      ? rawGame.howToPlay
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim().slice(0, 260))
      : [...defGame.howToPlay];

    games[gameId] = {
      status,
      maintenanceMessage:
        typeof rawGame.maintenanceMessage === 'string' && rawGame.maintenanceMessage.trim()
          ? rawGame.maintenanceMessage.trim().slice(0, 200)
          : defGame.maintenanceMessage,
      name:
        typeof rawGame.name === 'string' && rawGame.name.trim()
          ? rawGame.name.trim().slice(0, 60)
          : defGame.name,
      description:
        typeof rawGame.description === 'string' && rawGame.description.trim()
          ? rawGame.description.trim().slice(0, 240)
          : defGame.description,
      icon:
        typeof rawGame.icon === 'string' && rawGame.icon.trim()
          ? rawGame.icon.trim().slice(0, 8)
          : defGame.icon,
      tagLabel:
        typeof rawGame.tagLabel === 'string' && rawGame.tagLabel.trim()
          ? rawGame.tagLabel.trim().slice(0, 40)
          : defGame.tagLabel,
      category,
      sortOrder: clampInt(rawGame.sortOrder, defGame.sortOrder, 1, 99),
      addedOrder: clampInt(rawGame.addedOrder, defGame.addedOrder, 1, 999),
      minPlayers,
      maxPlayers,
      pace,
      marathonEligible:
        typeof rawGame.marathonEligible === 'boolean'
          ? rawGame.marathonEligible
          : defGame.marathonEligible,
      supportsDropIn:
        typeof rawGame.supportsDropIn === 'boolean'
          ? rawGame.supportsDropIn
          : defGame.supportsDropIn,
      howToPlay,
      params: sanitizeParamsForGame(gameId, asRecord(rawGame.params)),
    };
  });

  const merged: GlobalAppConfig = {
    schemaVersion: CONFIG_SCHEMA_VERSION,
    announcement,
    features,
    room,
    categories,
    games,
  };

  if (typeof src.updatedAt === 'number' && src.updatedAt > 0) {
    merged.updatedAt = src.updatedAt;
  }
  if (typeof src.updatedBy === 'string' && src.updatedBy.trim()) {
    merged.updatedBy = src.updatedBy.trim();
  }

  return merged;
}

/**
 * Aktif maç koruması: Önce gameState.configSnapshot?.params okunur,
 * yoksa canlı global ayar (liveParams), o da yoksa şema varsayılanı döner.
 */
export function resolveGameParams(
  gameId: string,
  gameState?: Record<string, unknown> | null,
  liveParams?: GameParamValues | null
): GameParamValues {
  const snapshot = asRecord(asRecord(gameState).configSnapshot);
  const snapshotParams = asRecord(snapshot.params);
  const hasSnapshot = Object.keys(snapshotParams).length > 0;
  const source = hasSnapshot ? snapshotParams : liveParams || {};
  return sanitizeParamsForGame(gameId, source);
}

export function getNumParam(
  params: GameParamValues,
  key: string,
  fallback: number
): number {
  const v = Number(params[key]);
  return Number.isFinite(v) ? v : fallback;
}

export function getBoolParam(
  params: GameParamValues,
  key: string,
  fallback: boolean
): boolean {
  return typeof params[key] === 'boolean' ? params[key] : fallback;
}

export function getStrParam(
  params: GameParamValues,
  key: string,
  fallback: string
): string {
  return typeof params[key] === 'string' && params[key] ? params[key] : fallback;
}
