export type DifficultyLevel = 'easy' | 'medium' | 'hard';
export type DifficultyGameId = 'everything-quiz' | 'closest-guess' | 'true-or-bluff';

export interface DifficultyMeta {
  id: DifficultyLevel;
  label: string;
  icon: string;
  shortDesc: string;
  badgeClass: string;
}

export const DIFFICULTY_OPTIONS: DifficultyMeta[] = [
  {
    id: 'easy',
    label: 'Kolay',
    icon: '🟢',
    shortDesc: 'Günlük yaşam ve genel kültürden herkesin yaklaşabileceği sorular',
    badgeClass:
      'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-400/40',
  },
  {
    id: 'medium',
    label: 'Orta',
    icon: '🟡',
    shortDesc: 'Ne çok basit ne aşırı teknik; dengeli ve keyifli zorluk',
    badgeClass:
      'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-400/40',
  },
  {
    id: 'hard',
    label: 'Zor',
    icon: '🔴',
    shortDesc: 'Detay bilgi, kronoloji ve derin sezgi gerektiren zorlayıcı sorular',
    badgeClass:
      'bg-rose-100 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-400/40',
  },
];

export function getDifficultyMeta(level?: DifficultyLevel): DifficultyMeta {
  return DIFFICULTY_OPTIONS.find((d) => d.id === level) ?? DIFFICULTY_OPTIONS[1];
}

export function getDifficultyPrompt(
  gameId: DifficultyGameId,
  level: DifficultyLevel
): string {
  if (gameId === 'everything-quiz') {
    if (level === 'easy') {
      return `ZORLUK SEVİYESİ — KOLAY:
- Günlük hayattan, temel genel kültürden ve popüler kültürden herkesin bilebileceği veya mantıkla çıkarabileceği net sorular üret.
- Aşırı niş, akademik veya ezber gerektiren uç detaylardan kaçın.
- Çeldirici şıklar mantıklı olsun ama genel kültür sahibi bir oyuncu doğru cevabı rahatça seçebilsin.`;
    }
    if (level === 'hard') {
      return `ZORLUK SEVİYESİ — ZOR:
- Konuya gerçekten hakim olanları ayırt edecek, detay bilgi, kronoloji, perde arkası veya derin genel kültür gerektiren zorlayıcı sorular üret.
- Yüzeysel ve herkesin ilk bakışta bildiği klişe sorulardan kaçın; ancak cevabı yine %100 kesin ve ansiklopedik olarak doğrulanabilir olsun.`;
    }
    return `ZORLUK SEVİYESİ — ORTA:
- Ne çok basit ne de aşırı akademik olan, konuya biraz ilgisi olan oyuncuların keyifle çözebileceği dengeli sorular üret.
- Çeldirici şıklar inandırıcı ve birbirine yakın olsun.`;
  }

  if (gameId === 'closest-guess') {
    if (level === 'easy') {
      return `ZORLUK SEVİYESİ — KOLAY:
- Günlük hayattan, temel coğrafyadan, bilindik filmlerden/sporlardan veya herkesin referans noktası kurabileceği yaygın büyüklüklerden tam sayı soruları üret.
- Çok niş teknik ölçümler veya kimsenin fikir yürütemeyeceği uç istatistiklerden kaçın.`;
    }
    if (level === 'hard') {
      return `ZORLUK SEVİYESİ — ZOR:
- İlk bakışta kestirmesi zor, niş rekorlar, daha az bilinen resmi tarihler veya şaşırtıcı büyüklükler içeren zorlayıcı sayısal sorular üret.
- Buna rağmen cevabı %100 resmi ve kesin bir pozitif tam sayı olmalıdır.`;
    }
    return `ZORLUK SEVİYESİ — ORTA:
- Doğrudan ezbere bilinmese bile mantık ve genel kültürle yakın tahmin yapılabilecek dengeli sayısal sorular üret.`;
  }

  // true-or-bluff
  if (level === 'easy') {
    return `ZORLUK SEVİYESİ — KOLAY:
- Kulağa ilginç gelse de sağduyu, temel bilim veya genel kültürle ayırt edilebilecek erişilebilir gerçekler ve blöfler üret.
- Yine de cevabı herkesin saniyesinde ezbere bildiği aşırı basit cümleler (ör. "Dünya güneşin etrafında döner") kurma; eğlenceli ve merak uyandırıcı kalsın.`;
  }
  if (level === 'hard') {
    return `ZORLUK SEVİYESİ — ZOR:
- Konuya hakim olanları bile ters köşe yapacak seviyede şaşırtıcı ama %100 kanıtlanmış tuhaf gerçekler ile son derece gerçekçi detaylarla örülmüş ustaca blöfler üret.`;
  }
  return `ZORLUK SEVİYESİ — ORTA:
- Gerçek olanların kulağa biraz şaşırtıcı geldiği, blöf olanların ise gayet mantıklı ve inandırıcı kurgulandığı dengeli ifadeler üret.`;
}