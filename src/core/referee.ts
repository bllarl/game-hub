import { sortMarathonTotals } from './marathon';
import { getApiAuthHeaders } from './firebase';
import type {
  GameOutcome,
  GamePlugin,
  GameResultMode,
  MarathonState,
  MatchSummaryState,
  MatchSummaryTone,
  Player,
  PlayerMiniTitle,
  RefereePersona,
} from './types';

export const DEFAULT_REFEREE_PERSONA: RefereePersona = 'standard';
export const DEFAULT_MATCH_SUMMARY_TONE: MatchSummaryTone = 'mixed';
const CONCRETE_TONES: RefereePersona[] = ['standard', 'savage', 'absurd'];

export interface MatchSummaryToneMeta {
  id: MatchSummaryTone;
  label: string;
  icon: string;
  tagline: string;
  activeClass: string;
}

export const MATCH_SUMMARY_TONE_OPTIONS: MatchSummaryToneMeta[] = [
  {
    id: 'mixed',
    label: 'Karışık',
    icon: '🎲',
    tagline: 'Her maç sonunda 3 tondan biri rastgele seçilir',
    activeClass:
      'bg-emerald-500/12 dark:bg-emerald-500/20 border-emerald-500 ring-2 ring-emerald-500/25 text-zinc-900 dark:text-white',
  },
  {
    id: 'standard',
    label: 'Standart',
    icon: '🎙️',
    tagline: 'Enerjik, samimi ve esprili değerlendirme',
    activeClass:
      'bg-indigo-500/12 dark:bg-indigo-500/20 border-indigo-500 ring-2 ring-indigo-500/25 text-zinc-900 dark:text-white',
  },
  {
    id: 'savage',
    label: 'Acımasız',
    icon: '🌶️',
    tagline: 'Laf sokan, keskin dilli tatlı-sert taşlamalar',
    activeClass:
      'bg-rose-500/12 dark:bg-rose-500/20 border-rose-500 ring-2 ring-rose-500/25 text-zinc-900 dark:text-white',
  },
  {
    id: 'absurd',
    label: 'Absürt',
    icon: '🌀',
    tagline: 'Sürreal benzetmeler ve kaotik mizah',
    activeClass:
      'bg-violet-500/12 dark:bg-violet-500/20 border-violet-500 ring-2 ring-violet-500/25 text-zinc-900 dark:text-white',
  },
];

export function normalizeMatchSummaryTone(value: unknown): MatchSummaryTone {
  if (
    value === 'standard' ||
    value === 'savage' ||
    value === 'absurd' ||
    value === 'mixed'
  ) {
    return value;
  }
  return DEFAULT_MATCH_SUMMARY_TONE;
}

/**
 * Admin panelindeki global ton ayarını somut bir değerlendirme tonuna çevirir.
 * 'mixed' seçiliyse her çağrıda 3 mevcut tondan biri rastgele seçilir.
 */
export function resolveEffectiveSummaryPersona(tone?: unknown): RefereePersona {
  if (tone === 'standard' || tone === 'savage' || tone === 'absurd') {
    return tone;
  }
  return CONCRETE_TONES[Math.floor(Math.random() * CONCRETE_TONES.length)];
}

export interface RefereePersonaMeta {
  id: RefereePersona;
  name: string;
  shortName: string;
  icon: string;
  tagline: string;
  description: string;
  accentBar: string;
  badgeClass: string;
  activeCardClass: string;
  pillClass: string;
}

export const REFEREE_PERSONAS: RefereePersonaMeta[] = [
  {
    id: 'standard',
    name: 'Standart Hakem',
    shortName: 'Standart',
    icon: '🎙️',
    tagline: 'Enerjik, adil ve esprili yarışma sunucusu',
    description: 'Skorları heyecanla yorumlar, herkesi gülümseten ünvanlar dağıtır.',
    accentBar: 'from-indigo-500 via-sky-500 to-cyan-400',
    badgeClass:
      'bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border-indigo-400/45',
    activeCardClass:
      'bg-indigo-500/12 dark:bg-indigo-500/20 border-indigo-500 ring-2 ring-indigo-500/25 text-zinc-900 dark:text-white',
    pillClass: 'bg-indigo-600 text-white',
  },
  {
    id: 'savage',
    name: 'Acımasız Hakem',
    shortName: 'Acımasız',
    icon: '🌶️',
    tagline: 'Laf sokan, keskin dilli stüdyo yorumcusu',
    description: 'Puan farklarına acımaz, tatlı-sert taşlamalarla masayı kızıştırır.',
    accentBar: 'from-rose-500 via-red-500 to-orange-500',
    badgeClass:
      'bg-rose-500/15 text-rose-700 dark:text-rose-200 border-rose-400/45',
    activeCardClass:
      'bg-rose-500/12 dark:bg-rose-500/20 border-rose-500 ring-2 ring-rose-500/25 text-zinc-900 dark:text-white',
    pillClass: 'bg-rose-600 text-white',
  },
  {
    id: 'absurd',
    name: 'Absürt Hakem',
    shortName: 'Absürt',
    icon: '🌀',
    tagline: 'Sürreal benzetmeler, kaotik mizah',
    description: 'Maçı paralel evren spikeri gibi anlatır, beklenmedik ünvanlar uydurur.',
    accentBar: 'from-violet-500 via-fuchsia-500 to-amber-400',
    badgeClass:
      'bg-violet-500/15 text-violet-700 dark:text-violet-200 border-violet-400/45',
    activeCardClass:
      'bg-violet-500/12 dark:bg-violet-500/20 border-violet-500 ring-2 ring-violet-500/25 text-zinc-900 dark:text-white',
    pillClass: 'bg-violet-600 text-white',
  },
];

export function normalizeRefereePersona(value: unknown): RefereePersona {
  if (value === 'savage' || value === 'absurd' || value === 'standard') {
    return value;
  }
  return DEFAULT_REFEREE_PERSONA;
}

export function getRefereePersonaMeta(persona?: RefereePersona): RefereePersonaMeta {
  const normalized = normalizeRefereePersona(persona);
  return (
    REFEREE_PERSONAS.find((p) => p.id === normalized) || REFEREE_PERSONAS[0]
  );
}

export interface MatchPlayerFact {
  uid: string;
  name: string;
  score: number;
  rank: number;
  trophies: number;
  winStreak: number;
  isWinner?: boolean;
  extra?: string;
}

export interface MatchSummaryFacts {
  matchType: 'single' | 'marathon';
  gameId: string;
  gameName: string;
  persona: RefereePersona;
  unitLabel: string;
  outcomeType?: GameResultMode;
  winnerUids?: string[];
  outcomeLabel?: string;
  players: MatchPlayerFact[];
  highlights: string[];
}

function assignCompetitionRanks(
  items: Array<{ uid: string; score: number }>
): Map<string, number> {
  const sorted = [...items].sort((a, b) => b.score - a.score);
  const rankMap = new Map<string, number>();
  let currentRank = 1;
  sorted.forEach((item, idx) => {
    if (idx > 0 && item.score < sorted[idx - 1].score) {
      currentRank = idx + 1;
    }
    rankMap.set(item.uid, currentRank);
  });
  return rankMap;
}

export function buildSingleGameMatchFacts(params: {
  game: GamePlugin;
  players: Player[];
  gameState: Record<string, unknown>;
  persona: RefereePersona;
}): MatchSummaryFacts {
  const { game, players, gameState, persona } = params;
  const rawOutcome = gameState.outcome as GameOutcome | undefined;
  const outcomeType: GameResultMode =
    rawOutcome?.outcomeType || game.resultMode || 'ranked';
  const scoresMap =
    rawOutcome?.scores ||
    (gameState.scores as Record<string, number> | undefined) ||
    {};
  const highlights: string[] = [];

  const isTeamOutcome = outcomeType === 'faction' || outcomeType === 'coop';
  const explicitWinnerSet = new Set(
    Array.isArray(rawOutcome?.winnerUids) ? rawOutcome.winnerUids : []
  );

  const sortedPlayers = [...players].sort((a, b) => {
    if (isTeamOutcome) {
      const aWin = explicitWinnerSet.has(a.uid) ? 1 : 0;
      const bWin = explicitWinnerSet.has(b.uid) ? 1 : 0;
      if (aWin !== bWin) return bWin - aWin;
    }
    return Number(scoresMap[b.uid] || 0) - Number(scoresMap[a.uid] || 0);
  });

  const rankMap = isTeamOutcome
    ? new Map(
        sortedPlayers.map((p) => [
          p.uid,
          explicitWinnerSet.has(p.uid) ? 1 : 2,
        ])
      )
    : assignCompetitionRanks(
        sortedPlayers.map((p) => ({ uid: p.uid, score: Number(scoresMap[p.uid] || 0) }))
      );

  const outcomeLabel =
    typeof rawOutcome?.summaryLabel === 'string' && rawOutcome.summaryLabel.trim()
      ? rawOutcome.summaryLabel.trim()
      : undefined;
  if (outcomeLabel) {
    highlights.push(outcomeLabel);
  }
  if (outcomeType === 'coop') {
    highlights.push(
      explicitWinnerSet.size > 0
        ? 'Ekip iş birliğiyle görevi başarıyla tamamladı!'
        : 'Ekip bu sefer görevde başarısız oldu.'
    );
  } else if (outcomeType === 'faction' && explicitWinnerSet.size > 0) {
    const winnerNames = sortedPlayers
      .filter((p) => explicitWinnerSet.has(p.uid))
      .map((p) => p.name);
    if (winnerNames.length > 0) {
      highlights.push(`Kazanan taraf: ${winnerNames.join(', ')}`);
    }
  }

  // Oyuna özgü doğrulanmış veriler (halüsinasyonu engellemek için sadece gerçek state alanları)
  const topic = typeof gameState.topic === 'string' ? gameState.topic.trim() : '';
  if (topic) {
    highlights.push(`Konu: ${topic}`);
  }

  const difficulty = typeof gameState.difficulty === 'string' ? gameState.difficulty : '';
  if (difficulty) {
    const diffLabel =
      difficulty === 'easy'
        ? 'Kolay'
        : difficulty === 'hard'
        ? 'Zor'
        : 'Orta';
    highlights.push(`Zorluk: ${diffLabel}`);
  }

  const mainCount =
    typeof gameState.mainQuestionCount === 'number' ? gameState.mainQuestionCount : 0;
  const roundEndIndex =
    typeof gameState.roundEndIndex === 'number' ? gameState.roundEndIndex : 0;
  const currentIndex =
    typeof gameState.currentIndex === 'number' ? gameState.currentIndex : 0;
  const playedQuestionCount = Math.max(roundEndIndex, currentIndex + 1);
  if (mainCount > 0 && playedQuestionCount > mainCount) {
    highlights.push(
      `Birincilik eşitliği nedeniyle uzatma oynandı (${playedQuestionCount - mainCount} ekstra soru).`
    );
  }

  const totalRounds =
    typeof gameState.totalRounds === 'number' ? gameState.totalRounds : 0;
  if (totalRounds > 0) {
    highlights.push(`Toplam ${totalRounds} tur oynandı.`);
  }

  if (game.id === 'hot-cold') {
    const mode = gameState.mode === 'grid' ? 'Mayın Tarlası Izgara' : 'Sayı Aralığı';
    highlights.push(`Oyun modu: ${mode}`);
  }

  if (game.id === 'flag-quiz' && Array.isArray(gameState.questions)) {
    highlights.push(`Toplam ${gameState.questions.length} ülke bayrağı soruldu.`);
  }

  if (game.id === 'code-breaker') {
    const cbMode =
      gameState.mode === 'duel' ? 'Şifre Kur & Çöz Düellosu' : 'Ortak Kasa Yarışı';
    const cbLen = typeof gameState.codeLength === 'number' ? gameState.codeLength : 4;
    highlights.push(`Oyun modu: ${cbMode} (${cbLen} haneli şifre).`);
  }

  if (game.id === 'operation-zero') {
    const modList = Array.isArray(gameState.moduleStates)
      ? (gameState.moduleStates as Array<{ solved?: boolean }>)
      : [];
    const solvedModCount = modList.filter((m) => Boolean(m?.solved)).length;
    const strikes = Number(gameState.strikes || 0);
    const maxStrikes = Number(gameState.maxStrikes || 3);
    const grade = typeof gameState.teamGrade === 'string' ? gameState.teamGrade : '';
    const remSec = Number(gameState.remainingSecAtFinish || 0);
    const techUid = typeof gameState.technicianUid === 'string' ? gameState.technicianUid : '';
    const techName = players.find((p) => p.uid === techUid)?.name;
    if (modList.length > 0) {
      highlights.push(
        `${solvedModCount}/${modList.length} modül çözüldü, hata: ${strikes}/${maxStrikes}${
          grade && grade !== 'F' ? `, derece: ${grade}` : ''
        }${remSec > 0 ? `, kalan süre: ${remSec} sn` : ''}.`
      );
    }
    if (techName) {
      highlights.push(`Cihazın başındaki Teknisyen: ${techName}`);
    }
  }

  if (game.id === 'football-pair') {
    const fpMode =
      gameState.mode === 'grid-duel' ? '3×3 Futbol Izgarası' : 'Kriter Çifti';
    highlights.push(`Oyun modu: ${fpMode}.`);
    if (gameState.mode === 'grid-duel' && Array.isArray(gameState.gridCells)) {
      const cells = gameState.gridCells as Array<{ owner?: string | null }>;
      const xCount = cells.filter((c) => c?.owner === 'X').length;
      const oCount = cells.filter((c) => c?.owner === 'O').length;
      highlights.push(`3×3 Tahta Skoru: Kırmızı (X) ${xCount} – ${oCount} Mavi (O).`);
      if (gameState.finishReason === 'overtime_win' || gameState.finishReason === 'overtime_speed_tiebreak') {
        highlights.push('Maç Ani Ölüm Uzatması ile sonuçlandı!');
      }
    }
  }

  if (game.id === 'vaka-404') {
    const caseTitle = typeof gameState.caseTitle === 'string' ? gameState.caseTitle.trim() : '';
    const evalObj =
      gameState.evaluation && typeof gameState.evaluation === 'object'
        ? (gameState.evaluation as Record<string, unknown>)
        : null;
    const hintsUsed = Number(gameState.hintsUsed || 0);
    if (caseTitle) {
      highlights.push(`Vaka: ${caseTitle}`);
    }
    if (evalObj) {
      const rank = typeof evalObj.rank === 'string' ? evalObj.rank : '';
      const rankLabel = typeof evalObj.rankLabel === 'string' ? evalObj.rankLabel : '';
      const remSec = Number(evalObj.remainingSecAtFinish || 0);
      const correctCount =
        (evalObj.culpritCorrect ? 1 : 0) +
        (evalObj.evidenceCorrect ? 1 : 0) +
        (evalObj.motiveCorrect ? 1 : 0);
      highlights.push(
        `3 sorudan ${correctCount} doğru uzlaşma, rütbe: ${rank} (${rankLabel}), kullanılan ipucu: ${hintsUsed}${
          remSec > 0 ? `, kalan süre: ${remSec} sn` : ''
        }.`
      );
    }
  }

  const shieldsLeft = (gameState.shieldsLeft as Record<string, number> | undefined) || undefined;
  const pairsFound = (gameState.pairsFound as Record<string, number> | undefined) || undefined;

  if (game.id === 'isim-sehir' && Array.isArray(gameState.usedLetters)) {
    const letters = (gameState.usedLetters as unknown[])
      .filter((l): l is string => typeof l === 'string' && l.length > 0)
      .slice(0, 8);
    if (letters.length > 0) {
      highlights.push(`Çarktan çıkan harfler: ${letters.join(', ')}`);
    }
  }

  // Skor farkı ve puan dağılımı özeti (yalnızca sıralamalı oyunlarda)
  if (!isTeamOutcome && sortedPlayers.length >= 2) {
    const topScore = Number(scoresMap[sortedPlayers[0].uid] || 0);
    const secondScore = Number(scoresMap[sortedPlayers[1].uid] || 0);
    const lastScore = Number(
      scoresMap[sortedPlayers[sortedPlayers.length - 1].uid] || 0
    );
    const gap = topScore - secondScore;

    if (topScore === 0) {
      highlights.push('Kimse puan alamadı, tam bir 0 puan şoku yaşandı.');
    } else if (gap === 0) {
      highlights.push('Zirvede ortak birincilik yaşandı.');
    } else if (gap <= 20) {
      highlights.push(`1. ile 2. arasında sadece ${gap} puanlık kıl payı fark var.`);
    } else if (gap >= 150) {
      highlights.push(`Lider en yakın rakibine ${gap} puan fark attı.`);
    }

    if (topScore > 0 && lastScore === 0) {
      highlights.push('Maçı 0 puanla kapatan oyuncu oldu.');
    }
  }

  const playerFacts: MatchPlayerFact[] = sortedPlayers.map((p) => {
    const score = Number(scoresMap[p.uid] || 0);
    const extras: string[] = [];

    if (game.id === 'box-duel' && shieldsLeft && typeof shieldsLeft[p.uid] === 'number') {
      extras.push(`kalan kalkan: ${shieldsLeft[p.uid]}`);
    }
    if (game.id === 'memory-match' && pairsFound && typeof pairsFound[p.uid] === 'number') {
      extras.push(`bulduğu çift: ${pairsFound[p.uid]}`);
    }
    if (game.id === 'operation-zero') {
      extras.push(gameState.technicianUid === p.uid ? 'Teknisyen (cihaz)' : 'Uzman (kılavuz)');
    }

    if (isTeamOutcome) {
      if (explicitWinnerSet.has(p.uid)) {
        extras.push(outcomeType === 'coop' ? 'görevi başaran ekipte' : 'kazanan tarafta');
      } else {
        extras.push(outcomeType === 'coop' ? 'görevde takıldı' : 'kaybeden tarafta');
      }
    }

    const fact: MatchPlayerFact = {
      uid: p.uid,
      name: p.name,
      score,
      rank: rankMap.get(p.uid) || 1,
      trophies: Number(p.trophies || 0),
      winStreak: Number(p.winStreak || 0),
      ...(isTeamOutcome ? { isWinner: explicitWinnerSet.has(p.uid) } : {}),
    };
    if (extras.length > 0) {
      fact.extra = extras.join(', ');
    }
    return fact;
  });

  const resolvedWinnerUids = isTeamOutcome
    ? Array.from(explicitWinnerSet)
    : (() => {
        const topScore =
          sortedPlayers.length > 0 ? Number(scoresMap[sortedPlayers[0].uid] || 0) : 0;
        if (topScore <= 0) return [];
        return sortedPlayers
          .filter((p) => Number(scoresMap[p.uid] || 0) === topScore)
          .map((p) => p.uid);
      })();

  return {
    matchType: 'single',
    gameId: game.id,
    gameName: game.name,
    persona,
    unitLabel: 'puan',
    outcomeType,
    winnerUids: resolvedWinnerUids,
    ...(outcomeLabel ? { outcomeLabel } : {}),
    players: playerFacts,
    highlights: highlights.slice(0, 6),
  };
}

export function buildMarathonMatchFacts(params: {
  marathon: MarathonState;
  playersMap: Record<string, Player>;
  persona: RefereePersona;
}): MatchSummaryFacts {
  const { marathon, playersMap, persona } = params;
  const standings = sortMarathonTotals(marathon.totals || {});
  const results = Array.isArray(marathon.results) ? marathon.results : [];
  const highlights: string[] = [];

  const playedNames = results.map((r) => r.gameName).filter(Boolean);
  highlights.push(`${results.length} oyunluk Parti Maratonu tamamlandı.`);
  if (playedNames.length > 0) {
    highlights.push(`Oynanan oyunlar: ${playedNames.join(', ')}`);
  }

  if (standings.length >= 2) {
    const gap = standings[0].totalPoints - standings[1].totalPoints;
    if (gap === 0) {
      highlights.push('Maraton zirvesinde ortak şampiyonluk çıktı!');
    } else if (gap <= 25) {
      highlights.push(`Şampiyonluk sadece ${gap} MP farkla belli oldu!`);
    } else if (gap >= 150) {
      highlights.push(`Şampiyon rakiplerine ${gap} MP fark atarak kupayı domine etti.`);
    }
  }

  const playerFacts: MatchPlayerFact[] = standings.map((row) => {
    const roomPlayer = playersMap[row.uid];
    const extras: string[] = [];
    if (row.winsCount > 0) {
      extras.push(`${row.winsCount} oyun birinciliği`);
    }
    extras.push(`ham skor: ${row.totalRawScore}`);

    return {
      uid: row.uid,
      name: row.name,
      score: row.totalPoints,
      rank: row.currentRank,
      trophies: Number(roomPlayer?.trophies || 0),
      winStreak: Number(roomPlayer?.winStreak || 0),
      extra: extras.join(', '),
    };
  });

  return {
    matchType: 'marathon',
    gameId: 'marathon',
    gameName: `🏆 Parti Maratonu (${results.length} Oyun)`,
    persona,
    unitLabel: 'MP',
    players: playerFacts,
    highlights: highlights.slice(0, 6),
  };
}

export function buildFallbackMatchSummary(
  facts: MatchSummaryFacts,
  matchKey: string
): MatchSummaryState {
  const players = facts.players;
  const top = players[0];
  const second = players[1];
  const last = players[players.length - 1];
  const gap = top && second ? top.score - second.score : 0;
  const outcomeType = facts.outcomeType || 'ranked';
  const winnerSet = new Set(facts.winnerUids || []);
  const winners = players.filter((p) => winnerSet.has(p.uid));

  let commentary: string;
  if (!top) {
    commentary = 'Oyun sona erdi ve sonuçlar masaya döküldü. Bir sonraki turda heyecan daha da artacak!';
  } else if (outcomeType === 'coop') {
    const teamWon = winners.length > 0;
    const labelPrefix = facts.outcomeLabel ? `${facts.outcomeLabel} ` : '';
    if (facts.persona === 'savage') {
      commentary = teamWon
        ? `${labelPrefix}Mucize eseri kimse panikleyip düğmeye yanlış basmadı ve ekip görevi sağ salim bitirdi. Bu uyumun bir sonraki turda da sürmesini bekliyorum.`
        : `${labelPrefix}Ekip çalışması diye çıktığınız yolda masayı hep birlikte havaya uçurdunuz. Bir sonraki denemede birbirinizi biraz daha iyi dinleseniz fena olmaz.`;
    } else if (facts.persona === 'absurd') {
      commentary = teamWon
        ? `${labelPrefix}Ekip tek bir beyin hücresini kusursuz paylaşarak galaksiyi kurtardı! Paralel evren komitesi bu uyuma ayakta alkış gönderiyor.`
        : `${labelPrefix}Görev biraz ters gitti ama uzay-zaman sürekliliğinde şahane bir havai fişek gösterisi izledik. Bir sonraki denemede kabloları tersten bağlayalım!`;
    } else {
      commentary = teamWon
        ? `${labelPrefix}Harika bir takım uyumuyla herkes omuz omuza verip görevi tamamladı! Ekip ruhu bu masada gerçekten işe yarıyor.`
        : `${labelPrefix}Bu turda görev kıl payı kaçtı ama ekipçe iyi direndiniz. Hemen bir rövanşla hesabı kapatma zamanı!`;
    }
  } else if (outcomeType === 'faction') {
    const winnerNames =
      winners.length > 0 ? winners.map((w) => w.name).join(', ') : top.name;
    const labelPrefix = facts.outcomeLabel ? `${facts.outcomeLabel} ` : '';
    if (facts.persona === 'savage') {
      commentary = `${labelPrefix}${winnerNames} tarafı masayı avucunun içinde oynatıp galibiyeti söke söke aldı. Karşı taraf ise son ana kadar ne olduğunu anlamadan izlemekle yetindi.`;
    } else if (facts.persona === 'absurd') {
      commentary = `${labelPrefix}${winnerNames} ekibi üç boyutlu satranç oynayıp masadaki tüm şüpheleri buharlaştırdı. Kaybeden cephe hâlâ güvenlik kameralarını geri sarıyor!`;
    } else {
      commentary = `${labelPrefix}${winnerNames} ekibi harika bir stratejiyle maçın kazanan tarafı oldu! Masada gerilim ve kahkaha bir an bile düşmedi.`;
    }
  } else if (facts.persona === 'savage') {
    if (top.score === 0) {
      commentary = `${facts.gameName} bitti ama kimse tek bir puan bile toplayamadı; açıkçası masa komple ısınma turunda kalmış. Bir sonraki elde biraz olsun uyanmanızı bekliyorum.`;
    } else if (second && gap === 0) {
      commentary = `${top.name} ve ${second.name} zirveyi paylaşmak zorunda kaldı çünkü kimse fişi çekecek son darbeyi vuramadı. Geri kalanlar ise bu düelloyu en ön sıradan biletsiz izledi.`;
    } else if (second && gap <= 25) {
      commentary = `${top.name} bu maçı ${second.name} önünden sadece ${gap} ${facts.unitLabel} farkla kıl payı kaptı. ${last && last.uid !== top.uid ? `${last.name} için ise skor tablosunun alt katında manzara pek iç açıcı değil.` : 'Bir sonraki turda rövanş sert geçer.'}`;
    } else {
      commentary = `${top.name} ${top.score} ${facts.unitLabel} ile rakiplerine sahayı dar etti; diğerleri sadece figüranlık yaptı. ${last && last.uid !== top.uid ? `${last.name} bir sonraki maçta en azından puan tabelasını çalıştırmayı deneyebilir.` : 'Bu fark kolay kapanmaz.'}`;
    }
  } else if (facts.persona === 'absurd') {
    if (top.score === 0) {
      commentary = `Paralel evren puan komitesi bu 0 puanlık tabloyu modern sanat eseri ilan etti. Puanlar görünmez bir uzay gemisiyle kaçırılmış olabilir, bir sonraki elde radar açalım!`;
    } else if (second && gap === 0) {
      commentary = `${top.name} ve ${second.name} aynı anda bitiş çizgisinden geçerek zaman-mekân dokusunda mini bir çatlak açtı. Kupa şimdilik ikiye bölünmüş bir kozmik karpuz gibi paylaştırılıyor!`;
    } else {
      commentary = `${top.name}, ${top.score} ${facts.unitLabel} toplayarak galaksinin en hızlı parti stratejisti unvanını kaptı. ${last && last.uid !== top.uid ? `${last.name} ise bu turda yerçekimine meydan okuyup skor tablosunun gizemli derinliklerini keşfetti!` : 'Masadaki tüm fincanlar bu zaferi alkışlıyor!'}`;
    }
  } else {
    if (top.score === 0) {
      commentary = `${facts.gameName} tam bir sürprizle bitti ve kimse puan çıkaramadı. Isınma turu tamamlandı, şimdi asıl şov başlasın!`;
    } else if (second && gap === 0) {
      commentary = `${top.name} ve ${second.name} nefes kesen bir mücadele sonunda zirveyi paylaştı! Masadaki rekabet şimdiden rövanş sinyali veriyor.`;
    } else if (second && gap <= 25) {
      commentary = `${top.name}, ${second.name} karşısında sadece ${gap} ${facts.unitLabel} farkla foto-finişte ipi göğüsledi! Her anı heyecan dolu harika bir maçtı.`;
    } else {
      commentary = `${top.name}, ${top.score} ${facts.unitLabel} ile ${facts.gameName} podyumunun zirvesine kurulmayı başardı! Tüm oyuncular harika bir parti enerjisi sergiledi.`;
    }
  }

  const middlePools: Record<
    RefereePersona,
    Array<{ title: string; emoji: string; reason: string }>
  > = {
    standard: [
      { title: 'İstikrar Abidesi', emoji: '🧭', reason: 'Oyundan hiç kopmadan dengeli ilerledi.' },
      { title: 'Sessiz Tehlike', emoji: '🎯', reason: 'Doğru anlarda puanları hanesine yazdırdı.' },
      { title: 'Masa Dinamosu', emoji: '⚡', reason: 'Maç boyunca tempoyu yüksek tuttu.' },
      { title: 'Strateji Avcısı', emoji: '🧠', reason: 'Kritik turlarda sağlam hamleler yaptı.' },
    ],
    savage: [
      { title: 'Orta Sıra Kiracısı', emoji: '🪑', reason: 'Ne zirveye çıktı ne dibi bıraktı.' },
      { title: 'Neredeyse Şampiyon', emoji: '🤏', reason: 'Kupa uzaktan el sallamakla yetindi.' },
      { title: 'Gizli Turist', emoji: '🧳', reason: 'Maçı gezip görmeye gelmiş gibiydi.' },
      { title: 'Yarım Adım Geride', emoji: '🐢', reason: 'Fırsatları hep bir tık kaçırdı.' },
    ],
    absurd: [
      { title: 'Kozmik Gözlemci', emoji: '🛸', reason: 'Oyunu üçüncü boyuttan takip etti.' },
      { title: 'Kuantum Puanlayıcı', emoji: '🌀', reason: 'Skoru hem yüksek hem gizemliydi.' },
      { title: 'Sürreal Stratejist', emoji: '🦩', reason: 'Kimsenin tahmin etmediği bir rotadan gitti.' },
      { title: 'Ters Köşe Profesörü', emoji: '🎩', reason: 'Masada beklenmedik bir aura yarattı.' },
    ],
  };

  const titles: PlayerMiniTitle[] = players.map((p, idx) => {
    if (outcomeType === 'coop' || outcomeType === 'faction') {
      const won = winnerSet.has(p.uid);
      if (won) {
        const winPool =
          outcomeType === 'coop'
            ? [
                { emoji: '🤝', title: 'Görev Kahramanı', reason: 'Ekip uyumunu son saniyeye kadar taşıdı.' },
                { emoji: '⚡', title: 'Soğukkanlı Uzman', reason: 'Kritik anda doğru hamleyi yapıp ekibi kurtardı.' },
                { emoji: '🛡️', title: 'Takım Direği', reason: 'Baskı altında bile paniği masadan uzak tuttu.' },
                { emoji: '🌟', title: 'Uyum Ustası', reason: 'Ekiple aynı frekansta buluşup görevi bitirdi.' },
              ]
            : [
                { emoji: '👑', title: 'Zaferin Mimarı', reason: 'Kazanan tarafta soğukkanlı oyunuyla fark yarattı.' },
                { emoji: '🎭', title: 'Ters Köşe Ustası', reason: 'Rakipleri yanlış izlere sürüp galibiyeti getirdi.' },
                { emoji: '🔍', title: 'Keskin Göz', reason: 'Doğru anda doğru hamleyle tarafını öne taşıdı.' },
                { emoji: '🏆', title: 'Masa Stratejisti', reason: 'Ekibiyle uyumlu oynayıp zafere ulaştı.' },
              ];
        const picked = winPool[idx % winPool.length];
        return { uid: p.uid, ...picked };
      }
      const losePool =
        outcomeType === 'coop'
          ? [
              { emoji: '💥', title: 'Kablo Karıştıran', reason: 'Bir sonraki denemede kesin daha sağlam dönecek.' },
              { emoji: '😅', title: 'Son Saniye Paniği', reason: 'Az kalsın oluyordu, rövanşta telafi garantili.' },
              { emoji: '🔧', title: 'Acil Yedek Plan', reason: 'Ekibi kurtarmak için elinden geleni yaptı.' },
            ]
          : [
              { emoji: '🕵️', title: 'Şüphe Mıknatısı', reason: 'Bütün gözler üzerindeydi ama yine de iyi direndi.' },
              { emoji: '🔥', title: 'Rövanş Bekleyen', reason: 'Bir sonraki elde masayı tersine çevirmeye hazır.' },
              { emoji: '🎲', title: 'Cesur Riskçi', reason: 'Büyük oynadı ama bu tur şans karşı taraftaydı.' },
            ];
      const picked = losePool[idx % losePool.length];
      return { uid: p.uid, ...picked };
    }

    const isTop = p.rank === 1 && p.score > 0;
    const isRunnerUp = idx === 1 && players.length > 2 && p.score > 0;
    const isLast = idx === players.length - 1 && players.length > 1;

    if (isTop) {
      if (facts.persona === 'savage') {
        return {
          uid: p.uid,
          emoji: '👑',
          title: 'Acımasız Patron',
          reason: `${p.score} ${facts.unitLabel} ile rakiplere nefes aldırmadı.`,
        };
      }
      if (facts.persona === 'absurd') {
        return {
          uid: p.uid,
          emoji: '🦄',
          title: 'Galaktik Podyum Kralı',
          reason: `${p.score} ${facts.unitLabel} ile yerçekimini büktü.`,
        };
      }
      return {
        uid: p.uid,
        emoji: '🏆',
        title: facts.matchType === 'marathon' ? 'Maraton Efsanesi' : 'Günün Şampiyonu',
        reason: `${p.score} ${facts.unitLabel} ile zirveyi kimseye bırakmadı.`,
      };
    }

    if (isLast) {
      if (p.score === 0) {
        return {
          uid: p.uid,
          emoji: facts.persona === 'savage' ? '🧊' : facts.persona === 'absurd' ? '🕳️' : '🌱',
          title:
            facts.persona === 'savage'
              ? 'Sıfırın Gücü'
              : facts.persona === 'absurd'
              ? 'Kara Delik Kaşifi'
              : 'Isınma Temsilcisi',
          reason:
            facts.persona === 'savage'
              ? 'Tabelada sıfırı bozmamak için direndi.'
              : 'Bir sonraki elde büyük patlama potansiyeli var.',
        };
      }
      return {
        uid: p.uid,
        emoji: facts.persona === 'savage' ? '📉' : facts.persona === 'absurd' ? '🐙' : '🔥',
        title:
          facts.persona === 'savage'
            ? 'Rövanş Borçlusu'
            : facts.persona === 'absurd'
            ? 'Ters Podyum Şampiyonu'
            : 'Rövanş Adayı',
        reason:
          facts.persona === 'savage'
            ? 'Bu skorla masadan kalkmak yasak.'
            : 'Sıradaki oyunda sürpriz geri dönüş bekleniyor.',
      };
    }

    if (isRunnerUp && gap <= 25) {
      return {
        uid: p.uid,
        emoji: '⚡',
        title: facts.persona === 'savage' ? 'Foto-Finiş Mağduru' : 'Kıl Payı Takipçi',
        reason: `Zirveyi sadece ${gap} ${facts.unitLabel} farkla kaçırdı.`,
      };
    }

    const pool = middlePools[facts.persona];
    const picked = pool[idx % pool.length];
    return {
      uid: p.uid,
      emoji: picked.emoji,
      title: picked.title,
      reason: picked.reason,
    };
  });

  return {
    matchKey,
    status: 'ready',
    persona: facts.persona,
    commentary,
    titles,
    generatedAt: Date.now(),
    isFallback: true,
  };
}

interface MatchSummaryApiResponse {
  commentary?: string;
  titles?: Array<{
    uid?: string;
    title?: string;
    emoji?: string;
    reason?: string;
  }>;
}

export async function fetchMatchSummary(
  facts: MatchSummaryFacts,
  matchKey: string
): Promise<MatchSummaryState> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 11000);

  try {
    const headers = await getApiAuthHeaders();
    const res = await fetch('/api/match-summary', {
      method: 'POST',
      headers,
      body: JSON.stringify(facts),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = (await res.json()) as MatchSummaryApiResponse;
    const commentary =
      typeof data.commentary === 'string' ? data.commentary.trim() : '';
    const rawTitles = Array.isArray(data.titles) ? data.titles : [];

    if (!commentary) {
      throw new Error('Empty commentary');
    }

    const fallback = buildFallbackMatchSummary(facts, matchKey);
    const fallbackByUid = new Map(fallback.titles.map((t) => [t.uid, t]));
    const apiByUid = new Map<string, PlayerMiniTitle>();

    rawTitles.forEach((item) => {
      if (!item || typeof item.uid !== 'string') return;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      const emoji = typeof item.emoji === 'string' ? item.emoji.trim() : '';
      const reason = typeof item.reason === 'string' ? item.reason.trim() : '';
      if (!title) return;
      apiByUid.set(item.uid, {
        uid: item.uid,
        title: title.slice(0, 40),
        emoji: emoji ? emoji.slice(0, 8) : '🏅',
        reason: reason ? reason.slice(0, 90) : 'Maçta iz bıraktı.',
      });
    });

    // Odadaki her aktif oyuncu için sıralı ve eksiksiz ünvan dizisi oluştur
    const normalizedTitles: PlayerMiniTitle[] = facts.players.map((p) => {
      return (
        apiByUid.get(p.uid) ||
        fallbackByUid.get(p.uid) || {
          uid: p.uid,
          emoji: '🎮',
          title: 'Parti Oyuncusu',
          reason: `${p.score} ${facts.unitLabel} ile maçı tamamladı.`,
        }
      );
    });

    return {
      matchKey,
      status: 'ready',
      persona: facts.persona,
      commentary: commentary.slice(0, 420),
      titles: normalizedTitles,
      generatedAt: Date.now(),
      isFallback: false,
    };
  } catch (err) {
    console.warn('fetchMatchSummary fallback triggered:', err);
    return buildFallbackMatchSummary(facts, matchKey);
  } finally {
    clearTimeout(timeoutId);
  }
}
