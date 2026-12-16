import type {
  CriteriaQuestion,
  FootballClub,
  FootballCountry,
  FootballDb,
  FootballPatchDoc,
  FootballPlayer,
  GridAxisCriterion,
} from './types';

export interface IndexedFootballDb {
  raw: FootballDb;
  clubById: Map<string, FootballClub>;
  countryByCode: Map<string, FootballCountry>;
  playerById: Map<string, FootballPlayer>;
  playersByClub: Map<string, FootballPlayer[]>;
  playersByCountry: Map<string, FootballPlayer[]>;
  /** Aynı isme sahip oyuncu sayısı (yalnızca >1 ise doğum yılı gösterilir) */
  duplicateNameCount: Map<string, number>;
  /** Hızlı arama için önceden normalize edilmiş alias dizileri */
  playerAliasKeys: Map<string, string[]>;
  clubAliasKeys: Map<string, string[]>;
  patchCount: number;
}

export function normalizeFootballSearch(input: string): string {
  if (!input) return '';
  return String(input)
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .replace(/ß/g, 'ss')
    .replace(/ø/g, 'o')
    .replace(/Ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'l')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const EMPTY_FOOTBALL_PATCHES: FootballPatchDoc = {
  stintPatches: [],
  playerUpdates: {},
  addedPlayers: [],
};

export function sanitizeFootballPatches(raw: unknown): FootballPatchDoc {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...EMPTY_FOOTBALL_PATCHES };
  }
  const src = raw as Record<string, unknown>;
  const stintPatches = Array.isArray(src.stintPatches)
    ? src.stintPatches
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          id: String(item.id || ''),
          playerId: String(item.playerId || ''),
          clubId: String(item.clubId || ''),
          from: Math.round(Number(item.from) || 2025),
          to: Math.round(Number(item.to) || 2026),
          apps: Math.max(1, Math.round(Number(item.apps) || 1)),
          createdAt: Number(item.createdAt) || Date.now(),
          ...(typeof item.createdBy === 'string' ? { createdBy: item.createdBy } : {}),
        }))
        .filter((s) => s.id && s.playerId && s.clubId && s.apps >= 1)
    : [];

  const playerUpdates: FootballPatchDoc['playerUpdates'] = {};
  if (src.playerUpdates && typeof src.playerUpdates === 'object' && !Array.isArray(src.playerUpdates)) {
    Object.entries(src.playerUpdates as Record<string, unknown>).forEach(([pid, val]) => {
      if (!val || typeof val !== 'object') return;
      const v = val as Record<string, unknown>;
      playerUpdates[pid] = {
        playerId: pid,
        ...(typeof v.active === 'boolean' ? { active: v.active } : {}),
        ...(typeof v.fameScore === 'number' && Number.isFinite(v.fameScore)
          ? { fameScore: Math.max(1, Math.min(99, Math.round(v.fameScore))) }
          : {}),
        ...(Array.isArray(v.aliases)
          ? { aliases: v.aliases.filter((a): a is string => typeof a === 'string' && a.trim().length > 0) }
          : {}),
        updatedAt: Number(v.updatedAt) || Date.now(),
        ...(typeof v.updatedBy === 'string' ? { updatedBy: v.updatedBy } : {}),
      };
    });
  }

  const addedPlayers = Array.isArray(src.addedPlayers)
    ? src.addedPlayers
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          id: String(item.id || ''),
          name: String(item.name || '').trim(),
          ...(Array.isArray(item.aliases)
            ? {
                aliases: item.aliases.filter(
                  (a): a is string => typeof a === 'string' && a.trim().length > 0
                ),
              }
            : {}),
          birthYear: Math.round(Number(item.birthYear) || 0),
          nationality: String(item.nationality || '').trim(),
          active: item.active !== false,
          fameScore: Math.max(20, Math.min(99, Math.round(Number(item.fameScore) || 75))),
          clubs: Array.isArray(item.clubs)
            ? item.clubs
                .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
                .map((c) => ({
                  clubId: String(c.clubId || ''),
                  from: Math.round(Number(c.from) || 2024),
                  to: Math.round(Number(c.to) || 2026),
                  apps: Math.max(1, Math.round(Number(c.apps) || 1)),
                }))
                .filter((c) => c.clubId && c.apps >= 1)
            : [],
          createdAt: Number(item.createdAt) || Date.now(),
          ...(typeof item.createdBy === 'string' ? { createdBy: item.createdBy } : {}),
        }))
        .filter((p) => p.id && p.name && p.nationality && p.clubs.length > 0)
    : [];

  return {
    stintPatches,
    playerUpdates,
    addedPlayers,
    ...(typeof src.updatedAt === 'number' ? { updatedAt: src.updatedAt } : {}),
    ...(typeof src.updatedBy === 'string' ? { updatedBy: src.updatedBy } : {}),
  };
}

export function applyFootballPatches(
  baseDb: FootballDb,
  patches?: FootballPatchDoc | null
): FootballDb {
  const safePatches = sanitizeFootballPatches(patches);
  const validClubIds = new Set(baseDb.clubs.map((c) => c.id));
  const playersMap = new Map<string, FootballPlayer>();

  for (const p of baseDb.players) {
    playersMap.set(p.id, {
      ...p,
      ...(p.aliases ? { aliases: [...p.aliases] } : {}),
      clubs: p.clubs.map((c) => ({ ...c })),
    });
  }

  // 1. Yeni eklenen oyuncular
  for (const added of safePatches.addedPlayers) {
    const validClubs = added.clubs.filter((c) => validClubIds.has(c.clubId) && c.apps >= 1);
    if (validClubs.length === 0) continue;
    playersMap.set(added.id, {
      id: added.id,
      name: added.name,
      searchKey: normalizeFootballSearch(added.name),
      ...(added.aliases?.length ? { aliases: [...added.aliases] } : {}),
      birthYear: added.birthYear,
      nationality: added.nationality,
      active: added.active,
      fameScore: added.fameScore,
      clubs: validClubs.sort((a, b) => a.from - b.from),
    });
  }

  // 2. Mevcut oyuncu profil düzeltmeleri (aktif/emekli, fameScore, aliases)
  for (const upd of Object.values(safePatches.playerUpdates)) {
    const target = playersMap.get(upd.playerId);
    if (!target) continue;
    if (typeof upd.active === 'boolean') target.active = upd.active;
    if (typeof upd.fameScore === 'number') target.fameScore = upd.fameScore;
    if (upd.aliases && upd.aliases.length > 0) {
      target.aliases = Array.from(new Set([...(target.aliases || []), ...upd.aliases]));
    }
  }

  // 3. Yeni kulüp dönemi / transfer yamaları (en az 1 resmi maç şartı)
  for (const st of safePatches.stintPatches) {
    if (!validClubIds.has(st.clubId) || st.apps < 1) continue;
    const target = playersMap.get(st.playerId);
    if (!target) continue;
    const existing = target.clubs.find((c) => c.clubId === st.clubId);
    if (existing) {
      existing.from = Math.min(existing.from, st.from);
      existing.to = Math.max(existing.to, st.to);
      existing.apps = Math.max(existing.apps, st.apps);
    } else {
      target.clubs.push({
        clubId: st.clubId,
        from: st.from,
        to: st.to,
        apps: st.apps,
      });
    }
    target.clubs.sort((a, b) => a.from - b.from);
    if (st.to >= 2025) target.active = true;
  }

  const players = Array.from(playersMap.values()).sort(
    (a, b) => b.fameScore - a.fameScore || a.name.localeCompare(b.name, 'tr')
  );

  return {
    meta: {
      ...baseDb.meta,
      playerCount: players.length,
    },
    clubs: baseDb.clubs,
    countries: baseDb.countries,
    players,
  };
}

export function buildIndexedFootballDb(
  db: FootballDb,
  patchCount = 0
): IndexedFootballDb {
  const clubById = new Map<string, FootballClub>();
  const clubAliasKeys = new Map<string, string[]>();
  for (const c of db.clubs) {
    clubById.set(c.id, c);
    clubAliasKeys.set(
      c.id,
      (c.aliases || []).map((a) => normalizeFootballSearch(a)).filter(Boolean)
    );
  }

  const countryByCode = new Map<string, FootballCountry>();
  for (const co of db.countries) {
    countryByCode.set(co.code, co);
  }

  const playerById = new Map<string, FootballPlayer>();
  const playersByClub = new Map<string, FootballPlayer[]>();
  const playersByCountry = new Map<string, FootballPlayer[]>();
  const duplicateNameCount = new Map<string, number>();
  const playerAliasKeys = new Map<string, string[]>();

  for (const p of db.players) {
    playerById.set(p.id, p);
    duplicateNameCount.set(p.searchKey, (duplicateNameCount.get(p.searchKey) || 0) + 1);
    playerAliasKeys.set(
      p.id,
      (p.aliases || []).map((a) => normalizeFootballSearch(a)).filter(Boolean)
    );

    const countryArr = playersByCountry.get(p.nationality);
    if (countryArr) countryArr.push(p);
    else playersByCountry.set(p.nationality, [p]);

    const seenClubs = new Set<string>();
    for (const st of p.clubs) {
      if (st.apps < 1 || seenClubs.has(st.clubId)) continue;
      seenClubs.add(st.clubId);
      const clubArr = playersByClub.get(st.clubId);
      if (clubArr) clubArr.push(p);
      else playersByClub.set(st.clubId, [p]);
    }
  }

  return {
    raw: db,
    clubById,
    countryByCode,
    playerById,
    playersByClub,
    playersByCountry,
    duplicateNameCount,
    playerAliasKeys,
    clubAliasKeys,
    patchCount,
  };
}

let cachedBaseDbPromise: Promise<FootballDb> | null = null;
let cachedIndexedDb: IndexedFootballDb | null = null;

export async function fetchBaseFootballDb(): Promise<FootballDb> {
  if (!cachedBaseDbPromise) {
    cachedBaseDbPromise = fetch('/data/football-db.json', { cache: 'default' })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Futbol veritabanı yüklenemedi (HTTP ${res.status})`);
        }
        return res.json() as Promise<FootballDb>;
      })
      .catch((err) => {
        cachedBaseDbPromise = null;
        throw err;
      });
  }
  return cachedBaseDbPromise;
}

export async function fetchFootballPatches(): Promise<FootballPatchDoc> {
  try {
    const [{ doc, getDoc }, { db: firestoreDb }] = await Promise.all([
      import('firebase/firestore'),
      import('../../core/firebase'),
    ]);
    const snap = await getDoc(doc(firestoreDb, 'config', 'football_patches'));
    if (!snap.exists()) return { ...EMPTY_FOOTBALL_PATCHES };
    return sanitizeFootballPatches(snap.data());
  } catch {
    return { ...EMPTY_FOOTBALL_PATCHES };
  }
}

export async function loadFootballDb(forceRefreshPatches = false): Promise<IndexedFootballDb> {
  if (cachedIndexedDb && !forceRefreshPatches) {
    return cachedIndexedDb;
  }
  const [baseDb, patches] = await Promise.all([
    fetchBaseFootballDb(),
    fetchFootballPatches(),
  ]);
  const merged = applyFootballPatches(baseDb, patches);
  const patchCount =
    patches.stintPatches.length +
    patches.addedPlayers.length +
    Object.keys(patches.playerUpdates).length;
  cachedIndexedDb = buildIndexedFootballDb(merged, patchCount);
  return cachedIndexedDb;
}

export function invalidateFootballDbCache() {
  cachedIndexedDb = null;
}

/** < 5 ms yerel Türkçe/aksan duyarsız futbolcu arama */
export function searchPlayers(
  indexed: IndexedFootballDb,
  query: string,
  limit = 8
): FootballPlayer[] {
  const q = normalizeFootballSearch(query);
  if (q.length < 2) return [];
  const tokens = q.split(' ').filter(Boolean);

  const scored: Array<{ player: FootballPlayer; score: number }> = [];

  for (const p of indexed.raw.players) {
    const key = p.searchKey;
    const aliases = indexed.playerAliasKeys.get(p.id) || [];

    let matchScore = 0;

    if (key === q || aliases.some((a) => a === q)) {
      matchScore = 1000;
    } else if (key.startsWith(q) || aliases.some((a) => a.startsWith(q))) {
      matchScore = 700;
    } else if (
      key.split(' ').some((part) => part.startsWith(q)) ||
      aliases.some((a) => a.includes(q))
    ) {
      matchScore = 500;
    } else if (tokens.every((t) => key.includes(t) || aliases.some((a) => a.includes(t)))) {
      matchScore = 300;
    } else {
      continue;
    }

    scored.push({
      player: p,
      score: matchScore + p.fameScore * 2,
    });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.player.fameScore - a.player.fameScore ||
      a.player.name.localeCompare(b.player.name, 'tr')
  );

  return scored.slice(0, limit).map((s) => s.player);
}

/** < 5 ms yerel kulüp arama */
export function searchClubs(
  indexed: IndexedFootballDb,
  query: string,
  limit = 8
): FootballClub[] {
  const q = normalizeFootballSearch(query);
  if (q.length < 1) return [];
  const tokens = q.split(' ').filter(Boolean);

  const scored: Array<{ club: FootballClub; score: number }> = [];

  for (const c of indexed.raw.clubs) {
    const key = c.searchKey;
    const nameKey = normalizeFootballSearch(c.name);
    const aliases = indexed.clubAliasKeys.get(c.id) || [];

    let matchScore = 0;
    if (nameKey === q || aliases.some((a) => a === q)) {
      matchScore = 1000;
    } else if (nameKey.startsWith(q) || aliases.some((a) => a.startsWith(q))) {
      matchScore = 700;
    } else if (tokens.every((t) => key.includes(t))) {
      matchScore = 400;
    } else {
      continue;
    }

    scored.push({
      club: c,
      score: matchScore + (c.isGiant ? 120 : 0) + (c.leagueGroup === 'super-lig' ? 40 : 0),
    });
  }

  scored.sort((a, b) => b.score - a.score || a.club.name.localeCompare(b.club.name, 'tr'));
  return scored.slice(0, limit).map((s) => s.club);
}

export function formatPlayerCareerProof(
  indexed: IndexedFootballDb,
  player: FootballPlayer,
  highlightClubIds?: string[]
): string {
  const highlightSet = new Set(highlightClubIds || []);
  const relevant = highlightSet.size
    ? player.clubs.filter((c) => highlightSet.has(c.clubId))
    : player.clubs.slice(-3);

  const list = relevant.length > 0 ? relevant : player.clubs.slice(-2);
  return list
    .map((st) => {
      const clubName = indexed.clubById.get(st.clubId)?.name || st.clubId;
      const years = st.from === st.to ? `${st.from}` : `${st.from}–${st.to}`;
      return `${clubName} (${years}, ${st.apps} maç)`;
    })
    .join(' • ');
}

export function playerMatchesCriterion(
  player: FootballPlayer,
  criterion: GridAxisCriterion
): boolean {
  if (criterion.kind === 'country') {
    return player.nationality === criterion.id;
  }
  return player.clubs.some((st) => st.clubId === criterion.id && st.apps >= 1);
}

export function getValidPlayersForCriteriaPair(
  indexed: IndexedFootballDb,
  rowCrit: GridAxisCriterion,
  colCrit: GridAxisCriterion,
  onlyActive = false
): FootballPlayer[] {
  const baseList =
    rowCrit.kind === 'club'
      ? indexed.playersByClub.get(rowCrit.id) || []
      : indexed.playersByCountry.get(rowCrit.id) || [];

  return baseList.filter((p) => {
    if (onlyActive && !p.active) return false;
    return playerMatchesCriterion(p, colCrit);
  });
}

export function getCommonClubsForPlayers(
  indexed: IndexedFootballDb,
  playerAId: string,
  playerBId: string
): FootballClub[] {
  const pA = indexed.playerById.get(playerAId);
  const pB = indexed.playerById.get(playerBId);
  if (!pA || !pB) return [];

  const clubsA = new Set(pA.clubs.filter((c) => c.apps >= 1).map((c) => c.clubId));
  const out: FootballClub[] = [];
  for (const st of pB.clubs) {
    if (st.apps >= 1 && clubsA.has(st.clubId)) {
      const club = indexed.clubById.get(st.clubId);
      if (club && !out.some((x) => x.id === club.id)) {
        out.push(club);
      }
    }
  }
  return out;
}

export function validateCriteriaAnswer(
  indexed: IndexedFootballDb,
  question: CriteriaQuestion,
  entityId: string
): {
  valid: boolean;
  entityName: string;
  proof: string;
} {
  if (!entityId) {
    return { valid: false, entityName: '', proof: '' };
  }

  if (question.type === 'players_common_club') {
    const club = indexed.clubById.get(entityId);
    if (!club) return { valid: false, entityName: '', proof: '' };
    const pA = indexed.playerById.get(question.leftId);
    const pB = indexed.playerById.get(question.rightId);
    if (!pA || !pB) return { valid: false, entityName: club.name, proof: '' };
    const stA = pA.clubs.find((c) => c.clubId === club.id && c.apps >= 1);
    const stB = pB.clubs.find((c) => c.clubId === club.id && c.apps >= 1);
    if (stA && stB) {
      const yA = stA.from === stA.to ? `${stA.from}` : `${stA.from}–${stA.to}`;
      const yB = stB.from === stB.to ? `${stB.from}` : `${stB.from}–${stB.to}`;
      return {
        valid: true,
        entityName: club.name,
        proof: `${pA.name} (${yA}, ${stA.apps} maç) • ${pB.name} (${yB}, ${stB.apps} maç)`,
      };
    }
    return {
      valid: false,
      entityName: club.name,
      proof: `${club.name} iki futbolcunun ortak resmi kulübü değil.`,
    };
  }

  const player = indexed.playerById.get(entityId);
  if (!player) return { valid: false, entityName: '', proof: '' };

  if (question.type === 'club_club') {
    const hasLeft = player.clubs.some((c) => c.clubId === question.leftId && c.apps >= 1);
    const hasRight = player.clubs.some((c) => c.clubId === question.rightId && c.apps >= 1);
    if (hasLeft && hasRight) {
      return {
        valid: true,
        entityName: player.name,
        proof: formatPlayerCareerProof(indexed, player, [question.leftId, question.rightId]),
      };
    }
    return {
      valid: false,
      entityName: player.name,
      proof: formatPlayerCareerProof(indexed, player),
    };
  }

  // club_country
  const hasClub = player.clubs.some((c) => c.clubId === question.leftId && c.apps >= 1);
  const hasCountry = player.nationality === question.rightId;
  const coMeta = indexed.countryByCode.get(player.nationality);
  if (hasClub && hasCountry) {
    return {
      valid: true,
      entityName: player.name,
      proof: `${coMeta ? `${coMeta.flag} ${coMeta.name}` : player.nationality} • ${formatPlayerCareerProof(indexed, player, [question.leftId])}`,
    };
  }
  return {
    valid: false,
    entityName: player.name,
    proof: `${coMeta ? `${coMeta.flag} ${coMeta.name}` : player.nationality} • ${formatPlayerCareerProof(indexed, player)}`,
  };
}

export function validateGridCellAnswer(
  indexed: IndexedFootballDb,
  rowCrit: GridAxisCriterion,
  colCrit: GridAxisCriterion,
  playerId: string,
  usedPlayerIds: string[]
): {
  valid: boolean;
  reason?: 'duplicate' | 'not_found' | 'mismatch';
  playerName: string;
  proof: string;
} {
  if (usedPlayerIds.includes(playerId)) {
    const existing = indexed.playerById.get(playerId);
    return {
      valid: false,
      reason: 'duplicate',
      playerName: existing?.name || '',
      proof: 'Bu futbolcu bu maçta zaten seçildi!',
    };
  }
  const player = indexed.playerById.get(playerId);
  if (!player) {
    return { valid: false, reason: 'not_found', playerName: '', proof: '' };
  }
  const okRow = playerMatchesCriterion(player, rowCrit);
  const okCol = playerMatchesCriterion(player, colCrit);
  if (!okRow || !okCol) {
    return {
      valid: false,
      reason: 'mismatch',
      playerName: player.name,
      proof: formatPlayerCareerProof(indexed, player),
    };
  }
  const highlightClubs: string[] = [];
  if (rowCrit.kind === 'club') highlightClubs.push(rowCrit.id);
  if (colCrit.kind === 'club') highlightClubs.push(colCrit.id);
  const coMeta = indexed.countryByCode.get(player.nationality);
  const clubProof = formatPlayerCareerProof(indexed, player, highlightClubs);
  const proof =
    rowCrit.kind === 'country' || colCrit.kind === 'country'
      ? `${coMeta ? `${coMeta.flag} ${coMeta.name}` : player.nationality} • ${clubProof}`
      : clubProof;

  return {
    valid: true,
    playerName: player.name,
    proof,
  };
}

export function getPopularAnswersForQuestion(
  indexed: IndexedFootballDb,
  question: CriteriaQuestion,
  limit = 6
): Array<{ id: string; name: string; proof: string }> {
  if (question.type === 'players_common_club') {
    const clubs = getCommonClubsForPlayers(indexed, question.leftId, question.rightId);
    return clubs.slice(0, limit).map((c) => {
      const check = validateCriteriaAnswer(indexed, question, c.id);
      return { id: c.id, name: c.name, proof: check.proof };
    });
  }

  const rowCrit: GridAxisCriterion = {
    kind: 'club',
    id: question.leftId,
    label: question.leftLabel,
    badge: '🏟️',
  };
  const colCrit: GridAxisCriterion = {
    kind: question.type === 'club_country' ? 'country' : 'club',
    id: question.rightId,
    label: question.rightLabel,
    badge: question.type === 'club_country' ? '🌍' : '🏟️',
  };

  const validPlayers = getValidPlayersForCriteriaPair(indexed, rowCrit, colCrit, false);
  return validPlayers.slice(0, limit).map((p) => {
    const check = validateCriteriaAnswer(indexed, question, p.id);
    return { id: p.id, name: p.name, proof: check.proof };
  });
}

export function getPopularPlayersForGridCell(
  indexed: IndexedFootballDb,
  rowCrit: GridAxisCriterion,
  colCrit: GridAxisCriterion,
  limit = 5
): FootballPlayer[] {
  return getValidPlayersForCriteriaPair(indexed, rowCrit, colCrit, false).slice(0, limit);
}
