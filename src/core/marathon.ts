import { getMarathonEligibleGames } from '../games/registry';
import type {
  GamePlugin,
  MarathonLegPlayerScore,
  MarathonLegResult,
  MarathonLength,
  MarathonPlayerTotal,
  Player,
} from './types';

export const MARATHON_MAX_RANK_POINTS = 100;
export const MARATHON_MIN_RANK_POINTS = 20;
export const MARATHON_MAX_NORMALIZED_POINTS = 100;
export const MARATHON_MAX_GAME_POINTS =
  MARATHON_MAX_RANK_POINTS + MARATHON_MAX_NORMALIZED_POINTS;

/**
 * Bir mini oyun bittiğinde oyuncuların ham puanlarını Sıralama Puanı (maks. 100)
 * + Normalize Performans Puanı (maks. 100) = toplam maks. 200 MP olacak şekilde hesaplar.
 * Tüm oyuncular 0 ham puan aldıysa (maxRaw === 0) sıfıra bölme (NaN) koruması devreye girer.
 */
export function computeMarathonLegScores(
  players: Player[],
  rawScores: Record<string, number>
): { entries: MarathonLegPlayerScore[]; winnerUids: string[] } {
  if (players.length === 0) {
    return { entries: [], winnerUids: [] };
  }

  const normalizedInputs = players.map((p) => {
    const rawVal = Number(rawScores?.[p.uid] ?? 0);
    const safeRaw = Number.isFinite(rawVal) ? Math.max(0, Math.round(rawVal)) : 0;
    return {
      uid: p.uid,
      name: p.name || 'Oyuncu',
      avatar: p.avatar || '🎮',
      rawScore: safeRaw,
    };
  });

  // Ham puana göre azalan sırala (kararlılık için uid ikincil anahtar)
  normalizedInputs.sort(
    (a, b) => b.rawScore - a.rawScore || a.name.localeCompare(b.name, 'tr-TR') || a.uid.localeCompare(b.uid)
  );

  const maxRaw = normalizedInputs.reduce((acc, item) => Math.max(acc, item.rawScore), 0);
  const playerCount = normalizedInputs.length;

  // Standart rekabet sıralaması (1, 1, 3...)
  const entries: MarathonLegPlayerScore[] = [];
  for (let i = 0; i < playerCount; i++) {
    const item = normalizedInputs[i];
    const prev = i > 0 ? normalizedInputs[i - 1] : null;
    const rank = prev && prev.rawScore === item.rawScore ? entries[i - 1].rank : i + 1;

    let rankPoints = 0;
    let normalizedPoints = 0;

    if (maxRaw > 0) {
      if (playerCount === 1) {
        rankPoints = MARATHON_MAX_RANK_POINTS;
      } else {
        rankPoints = Math.round(
          MARATHON_MIN_RANK_POINTS +
            ((MARATHON_MAX_RANK_POINTS - MARATHON_MIN_RANK_POINTS) * (playerCount - rank)) /
              (playerCount - 1)
        );
      }
      normalizedPoints = Math.round((item.rawScore / maxRaw) * MARATHON_MAX_NORMALIZED_POINTS);
    }

    entries.push({
      uid: item.uid,
      name: item.name,
      avatar: item.avatar,
      rawScore: item.rawScore,
      rank,
      rankPoints,
      normalizedPoints,
      totalPoints: rankPoints + normalizedPoints,
    });
  }

  const winnerUids =
    maxRaw > 0 ? entries.filter((e) => e.rank === 1).map((e) => e.uid) : [];

  return { entries, winnerUids };
}

/**
 * Maraton genel sıralama karşılaştırıcısı:
 * 1) Toplam Maraton Puanı (azalan)
 * 2) Maraton boyunca 1.lik sayısı (azalan)
 * 3) Toplam ham puan (azalan)
 */
export function compareMarathonTotals(
  a: MarathonPlayerTotal,
  b: MarathonPlayerTotal
): number {
  return (
    b.totalPoints - a.totalPoints ||
    b.winsCount - a.winsCount ||
    b.totalRawScore - a.totalRawScore ||
    a.name.localeCompare(b.name, 'tr-TR') ||
    a.uid.localeCompare(b.uid)
  );
}

export function areMarathonTotalsTied(
  a: MarathonPlayerTotal,
  b: MarathonPlayerTotal
): boolean {
  return (
    a.totalPoints === b.totalPoints &&
    a.winsCount === b.winsCount &&
    a.totalRawScore === b.totalRawScore
  );
}

export function sortMarathonTotals(
  totals: Record<string, MarathonPlayerTotal>
): MarathonPlayerTotal[] {
  return Object.values(totals || {}).sort(compareMarathonTotals);
}

/**
 * Tüm eşitlik bozucular (Toplam MP -> 1.lik sayısı -> Toplam ham puan) sonrası
 * genel şampiyon(lar)ın UID listesini döndürür.
 */
export function getMarathonChampions(
  totals: Record<string, MarathonPlayerTotal>
): string[] {
  const sorted = sortMarathonTotals(totals);
  if (sorted.length === 0) return [];
  const leader = sorted[0];
  if (leader.totalPoints <= 0 && leader.totalRawScore <= 0) return [];
  return sorted
    .filter((entry) => areMarathonTotalsTied(entry, leader))
    .map((entry) => entry.uid);
}

/**
 * Yeni tamamlanan ayak sonucunu mevcut maraton toplamlarına birleştirir,
 * önceki ve yeni sıralamaları hesaplayarak Firestore'a yazıma hazır (undefined içermeyen) nesne döndürür.
 */
export function mergeMarathonTotals(
  prevTotals: Record<string, MarathonPlayerTotal>,
  legResult: MarathonLegResult,
  activePlayers: Record<string, Player>
): Record<string, MarathonPlayerTotal> {
  const nextMap: Record<string, MarathonPlayerTotal> = {};

  // Önce mevcut kayıtları kopyala ve bu ayak için lastLegPoints'i sıfırla
  Object.values(prevTotals || {}).forEach((item) => {
    const livePlayer = activePlayers?.[item.uid];
    nextMap[item.uid] = {
      uid: item.uid,
      name: livePlayer?.name || item.name || 'Oyuncu',
      avatar: livePlayer?.avatar || item.avatar || '🎮',
      totalPoints: item.totalPoints || 0,
      winsCount: item.winsCount || 0,
      totalRawScore: item.totalRawScore || 0,
      gamesPlayed: item.gamesPlayed || 0,
      lastLegPoints: 0,
      previousRank: item.currentRank || 0,
      currentRank: item.currentRank || 0,
    };
  });

  // Bu ayakta yarışan oyuncuları işle (sonradan katılanlar dahil)
  const winnerSet = new Set(legResult.winnerUids || []);
  legResult.entries.forEach((entry) => {
    const existing = nextMap[entry.uid];
    const livePlayer = activePlayers?.[entry.uid];
    const isWinner = winnerSet.has(entry.uid);

    nextMap[entry.uid] = {
      uid: entry.uid,
      name: livePlayer?.name || entry.name || existing?.name || 'Oyuncu',
      avatar: livePlayer?.avatar || entry.avatar || existing?.avatar || '🎮',
      totalPoints: (existing?.totalPoints || 0) + entry.totalPoints,
      winsCount: (existing?.winsCount || 0) + (isWinner ? 1 : 0),
      totalRawScore: (existing?.totalRawScore || 0) + entry.rawScore,
      gamesPlayed: (existing?.gamesPlayed || 0) + 1,
      lastLegPoints: entry.totalPoints,
      previousRank: existing?.currentRank || 0,
      currentRank: 0,
    };
  });

  // Yeni sıralamaları hesapla (eşitlik bozucu dahil aynı değerlerde aynı sıra)
  const sorted = Object.values(nextMap).sort(compareMarathonTotals);
  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    const prev = i > 0 ? sorted[i - 1] : null;
    item.currentRank =
      prev && areMarathonTotalsTied(prev, item) ? prev.currentRank : i + 1;
    nextMap[item.uid] = item;
  }

  return nextMap;
}

/**
 * Odadaki mevcut oyuncu sayısına uygun benzersiz rastgele maraton sırası üretir.
 */
export function pickRandomMarathonQueue(
  length: MarathonLength,
  playerCount: number,
  overrideEligibleGames?: GamePlugin[]
): string[] {
  const effectiveCount = Math.max(playerCount, 2);
  const marathonGames = overrideEligibleGames ?? getMarathonEligibleGames();
  const eligible = marathonGames.filter(
    (g) => effectiveCount >= g.minPlayers && effectiveCount <= g.maxPlayers
  );
  const pool = eligible.length >= length ? [...eligible] : [...marathonGames];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, length).map((g) => g.id);
}

/**
 * Maraton toplamlarını GamePodium'un beklediği scores Record'una dönüştürür.
 */
export function marathonTotalsToScoreMap(
  totals: Record<string, MarathonPlayerTotal>
): Record<string, number> {
  const map: Record<string, number> = {};
  Object.values(totals || {}).forEach((item) => {
    map[item.uid] = item.totalPoints;
  });
  return map;
}
