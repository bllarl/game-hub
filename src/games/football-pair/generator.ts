import {
  getCommonClubsForPlayers,
  getValidPlayersForCriteriaPair,
  type IndexedFootballDb,
} from './footballDb';
import type {
  CriteriaQuestion,
  CriteriaRevealEntry,
  CriteriaSubmission,
  FootballClub,
  FootballDifficulty,
  FootballEra,
  FootballLeagueScope,
  FootballPlayer,
  GridAxisCriterion,
  GridCellState,
  GridTeamId,
} from './types';
import { validateCriteriaAnswer } from './footballDb';

const WINNING_LINES: number[][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const POPULAR_COUNTRY_CODES = [
  'TR',
  'BR',
  'AR',
  'FR',
  'ES',
  'DE',
  'IT',
  'GB-ENG',
  'PT',
  'NL',
  'BE',
  'HR',
  'UY',
  'CO',
  'NG',
  'MA',
  'SN',
  'BA',
  'RS',
  'PL',
  'NO',
  'SE',
  'DK',
  'CH',
  'AT',
  'RO',
];

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getScopedClubs(
  indexed: IndexedFootballDb,
  scope: FootballLeagueScope
): FootballClub[] {
  const all = indexed.raw.clubs;
  if (scope === 'super-lig') {
    const superLig = all.filter((c) => c.leagueGroup === 'super-lig');
    const giants = all.filter((c) => c.isGiant && c.leagueGroup !== 'super-lig');
    return [...superLig, ...giants];
  }
  if (scope === 'top-5') {
    return all.filter((c) => c.leagueGroup === 'top-5');
  }
  return all;
}

function getAnchorClubs(
  indexed: IndexedFootballDb,
  scope: FootballLeagueScope
): FootballClub[] {
  const scoped = getScopedClubs(indexed, scope);
  if (scope === 'super-lig') {
    const trClubs = scoped.filter((c) => c.leagueGroup === 'super-lig');
    // Büyük 4 + üst düzey Süper Lig kulüpleri
    return trClubs.filter((c) => (indexed.playersByClub.get(c.id)?.length || 0) >= 18);
  }
  const giants = scoped.filter((c) => c.isGiant);
  if (giants.length >= 10) return giants;
  return scoped.filter((c) => (indexed.playersByClub.get(c.id)?.length || 0) >= 22);
}

function difficultyBounds(difficulty: FootballDifficulty): {
  minCount: number;
  maxCount: number;
  minTopFame: number;
} {
  if (difficulty === 'easy') return { minCount: 5, maxCount: 999, minTopFame: 74 };
  if (difficulty === 'medium') return { minCount: 3, maxCount: 4, minTopFame: 66 };
  return { minCount: 1, maxCount: 2, minTopFame: 55 };
}

function matchesEra(player: FootballPlayer, era: FootballEra): boolean {
  return era === 'active' ? player.active : true;
}

/**
 * MOD 1 — KRİTER ÇİFTİ SORU ÜRETİCİ
 * Garantili üretim: Her sorunun ilgili dönem/kapsamda >= 1 doğrulanmış cevabı vardır.
 * 3 soru tipi dengeli karıştırılır: Kulüp+Kulüp, Kulüp+Ülke, 2 Futbolcu -> Ortak Kulüp.
 */
export function generateCriteriaQuestions(
  indexed: IndexedFootballDb,
  opts: {
    count: number;
    leagueScope: FootballLeagueScope;
    era: FootballEra;
    difficulty: FootballDifficulty;
  }
): CriteriaQuestion[] {
  const { count, leagueScope, era, difficulty } = opts;
  const onlyActive = era === 'active';
  const anchorClubs = getAnchorClubs(indexed, leagueScope);
  const partnerClubs = getScopedClubs(indexed, leagueScope).filter(
    (c) => c.isGiant || (indexed.playersByClub.get(c.id)?.length || 0) >= 22
  );
  const countries = POPULAR_COUNTRY_CODES.map((code) => indexed.countryByCode.get(code)).filter(
    (c): c is NonNullable<typeof c> => Boolean(c)
  );

  // 1) Kulüp + Kulüp aday havuzu
  const buildClubClubPool = (minCount: number, maxCount: number, minTopFame: number): CriteriaQuestion[] => {
    const results: CriteriaQuestion[] = [];
    const seen = new Set<string>();
    const shuffledAnchors = shuffle(anchorClubs);
    const shuffledPartners = shuffle(partnerClubs);

    for (const cA of shuffledAnchors) {
      const playersA = (indexed.playersByClub.get(cA.id) || []).filter((p) => matchesEra(p, era));
      if (playersA.length < minCount) continue;

      for (const cB of shuffledPartners) {
        if (cA.id === cB.id) continue;
        const pairKey = [cA.id, cB.id].sort().join('__');
        if (seen.has(pairKey)) continue;

        // Süper Lig Ağırlıklı kapsamda en az 1 kulüp Süper Lig'den olsun
        if (
          leagueScope === 'super-lig' &&
          cA.leagueGroup !== 'super-lig' &&
          cB.leagueGroup !== 'super-lig'
        ) {
          continue;
        }

        const matched = playersA.filter((p) =>
          p.clubs.some((st) => st.clubId === cB.id && st.apps >= 1)
        );
        if (matched.length < minCount || matched.length > maxCount) continue;
        const topFame = matched[0]?.fameScore || 0;
        if (topFame < minTopFame) continue;

        seen.add(pairKey);
        results.push({
          id: `cc_${pairKey}`,
          type: 'club_club',
          leftId: cA.id,
          leftLabel: cA.name,
          leftSub: 'Kulüp',
          rightId: cB.id,
          rightLabel: cB.name,
          rightSub: 'Kulüp',
          answerKind: 'player',
          validCount: matched.length,
        });
        if (results.length >= count * 4) return results;
      }
    }
    return results;
  };

  // 2) Kulüp + Ülke aday havuzu
  const buildClubCountryPool = (minCount: number, maxCount: number, minTopFame: number): CriteriaQuestion[] => {
    const results: CriteriaQuestion[] = [];
    const seen = new Set<string>();
    const shuffledAnchors = shuffle(anchorClubs);
    const shuffledCountries = shuffle(countries);

    for (const club of shuffledAnchors) {
      const clubPlayers = (indexed.playersByClub.get(club.id) || []).filter((p) => matchesEra(p, era));
      for (const country of shuffledCountries) {
        // Türkiye kulübü + Türkiye ülkesi çok kolay ve aşırı geniş olduğu için atla (yabancı yıldızlar daha eğlenceli)
        if (club.leagueGroup === 'super-lig' && country.code === 'TR') continue;
        const pairKey = `${club.id}__${country.code}`;
        if (seen.has(pairKey)) continue;

        const matched = clubPlayers.filter((p) => p.nationality === country.code);
        if (matched.length < minCount || matched.length > maxCount) continue;
        const topFame = matched[0]?.fameScore || 0;
        if (topFame < minTopFame) continue;

        seen.add(pairKey);
        results.push({
          id: `cn_${pairKey}`,
          type: 'club_country',
          leftId: club.id,
          leftLabel: club.name,
          leftSub: 'Kulüp',
          rightId: country.code,
          rightLabel: `${country.flag} ${country.name}`,
          rightSub: 'Ülke',
          answerKind: 'player',
          validCount: matched.length,
        });
        if (results.length >= count * 4) return results;
      }
    }
    return results;
  };

  // 3) 2 Futbolcu -> Ortak Kulüp aday havuzu
  const buildPlayersCommonClubPool = (minFame: number): CriteriaQuestion[] => {
    const results: CriteriaQuestion[] = [];
    const seen = new Set<string>();
    const scopeClubSet = new Set(getScopedClubs(indexed, leagueScope).map((c) => c.id));
    const eligibleClubs = shuffle(
      anchorClubs.filter((c) => scopeClubSet.has(c.id))
    );

    for (const club of eligibleClubs) {
      const stars = (indexed.playersByClub.get(club.id) || []).filter(
        (p) => matchesEra(p, era) && p.fameScore >= minFame
      );
      if (stars.length < 2) continue;

      const picked = shuffle(stars.slice(0, 24));
      for (let i = 0; i < Math.min(picked.length, 10); i++) {
        for (let j = i + 1; j < Math.min(picked.length, 10); j++) {
          const pA = picked[i];
          const pB = picked[j];
          const pairKey = [pA.id, pB.id].sort().join('__');
          if (seen.has(pairKey)) continue;
          const commonClubs = getCommonClubsForPlayers(indexed, pA.id, pB.id);
          if (commonClubs.length === 0) continue;
          // Zorluk uyumu: easy için ortak kulüplerde dev/Süper Lig kulübü bulunsun
          if (
            difficulty === 'easy' &&
            !commonClubs.some((c) => c.isGiant || c.leagueGroup === 'super-lig')
          ) {
            continue;
          }
          seen.add(pairKey);
          results.push({
            id: `pc_${pairKey}`,
            type: 'players_common_club',
            leftId: pA.id,
            leftLabel: pA.name,
            leftSub: 'Futbolcu 1',
            rightId: pB.id,
            rightLabel: pB.name,
            rightSub: 'Futbolcu 2',
            answerKind: 'club',
            validCount: commonClubs.length,
          });
          if (results.length >= count * 3) return results;
        }
      }
    }
    return results;
  };

  const bounds = difficultyBounds(difficulty);
  let ccPool = buildClubClubPool(bounds.minCount, bounds.maxCount, bounds.minTopFame);
  let cnPool = buildClubCountryPool(bounds.minCount, bounds.maxCount, bounds.minTopFame);
  const pcMinFame = difficulty === 'easy' ? 78 : difficulty === 'medium' ? 68 : 56;
  let pcPool = buildPlayersCommonClubPool(pcMinFame);

  // Yeterli soru yoksa kademeli güvenli gevşetme (asla boş/eksik tur dönmez!)
  if (ccPool.length < count) {
    ccPool = [...ccPool, ...buildClubClubPool(Math.max(1, bounds.minCount - 2), 999, 50)];
  }
  if (cnPool.length < count) {
    cnPool = [...cnPool, ...buildClubCountryPool(Math.max(1, bounds.minCount - 2), 999, 50)];
  }
  if (pcPool.length < Math.ceil(count / 3)) {
    pcPool = [...pcPool, ...buildPlayersCommonClubPool(45)];
  }

  // Son çare geniş fallback (tüm ligler, >= 1 cevap)
  if (ccPool.length + cnPool.length + pcPool.length < count) {
    const anyClubs = shuffle(indexed.raw.clubs.filter((c) => c.isGiant));
    for (let i = 0; i < anyClubs.length && ccPool.length < count * 2; i++) {
      for (let j = i + 1; j < anyClubs.length && ccPool.length < count * 2; j++) {
        const valid = getValidPlayersForCriteriaPair(
          indexed,
          { kind: 'club', id: anyClubs[i].id, label: anyClubs[i].name, badge: '🏟️' },
          { kind: 'club', id: anyClubs[j].id, label: anyClubs[j].name, badge: '🏟️' },
          onlyActive
        );
        if (valid.length >= 1) {
          ccPool.push({
            id: `cc_fb_${anyClubs[i].id}_${anyClubs[j].id}`,
            type: 'club_club',
            leftId: anyClubs[i].id,
            leftLabel: anyClubs[i].name,
            leftSub: 'Kulüp',
            rightId: anyClubs[j].id,
            rightLabel: anyClubs[j].name,
            rightSub: 'Kulüp',
            answerKind: 'player',
            validCount: valid.length,
          });
        }
      }
    }
  }

  // Tekrarsız ve dengeli harman: ~%40 Kulüp+Kulüp, ~%35 Kulüp+Ülke, ~%25 2 Futbolcu->Ortak Kulüp
  const usedIds = new Set<string>();
  const takeUnique = (pool: CriteriaQuestion[], maxTake: number): CriteriaQuestion[] => {
    const out: CriteriaQuestion[] = [];
    for (const q of shuffle(pool)) {
      if (out.length >= maxTake) break;
      if (usedIds.has(q.id)) continue;
      usedIds.add(q.id);
      out.push(q);
    }
    return out;
  };

  const targetPc = Math.max(1, Math.round(count * 0.25));
  const targetCn = Math.max(1, Math.round(count * 0.35));
  const targetCc = Math.max(1, count - targetPc - targetCn);

  const chosen: CriteriaQuestion[] = [
    ...takeUnique(ccPool, targetCc),
    ...takeUnique(cnPool, targetCn),
    ...takeUnique(pcPool, targetPc),
  ];

  // Eksik kalan slotları kalan havuzlardan tamamla
  if (chosen.length < count) {
    const rest = shuffle([...ccPool, ...cnPool, ...pcPool]);
    for (const q of rest) {
      if (chosen.length >= count) break;
      if (usedIds.has(q.id)) continue;
      usedIds.add(q.id);
      chosen.push(q);
    }
  }

  return shuffle(chosen).slice(0, count);
}

/**
 * MOD 1 — TUR PUANLAMA (Benzersiz Cevap Bonusu + Pişti + Hız Bonusu)
 */
export function computeCriteriaRoundScoring(params: {
  indexed: IndexedFootballDb;
  question: CriteriaQuestion;
  playerUids: string[];
  answers: Record<string, CriteriaSubmission>;
  questionStartedAt: number;
  turnDurationSec: number;
  basePoints: number;
  uniqueBonus: number;
  speedBonusMax: number;
}): Record<string, CriteriaRevealEntry> {
  const {
    indexed,
    question,
    playerUids,
    answers,
    questionStartedAt,
    turnDurationSec,
    basePoints,
    uniqueBonus,
    speedBonusMax,
  } = params;

  const validations = new Map<
    string,
    { valid: boolean; entityId: string; entityName: string; proof: string; submittedAt: number }
  >();
  const validEntityCounts = new Map<string, number>();

  for (const uid of playerUids) {
    const sub = answers[uid];
    if (!sub || !sub.entityId) {
      validations.set(uid, {
        valid: false,
        entityId: '',
        entityName: '',
        proof: '',
        submittedAt: 0,
      });
      continue;
    }
    const res = validateCriteriaAnswer(indexed, question, sub.entityId);
    validations.set(uid, {
      valid: res.valid,
      entityId: sub.entityId,
      entityName: res.entityName || sub.entityName,
      proof: res.proof,
      submittedAt: sub.submittedAt || questionStartedAt + turnDurationSec * 1000,
    });
    if (res.valid) {
      validEntityCounts.set(sub.entityId, (validEntityCounts.get(sub.entityId) || 0) + 1);
    }
  }

  const out: Record<string, CriteriaRevealEntry> = {};
  const durMs = Math.max(1000, turnDurationSec * 1000);

  for (const uid of playerUids) {
    const v = validations.get(uid);
    if (!v || !v.valid) {
      out[uid] = {
        uid,
        entityId: v?.entityId || '',
        entityName: v?.entityName || '',
        valid: false,
        isUnique: false,
        isDuplicate: false,
        basePoints: 0,
        uniqueBonus: 0,
        speedBonus: 0,
        totalPoints: 0,
        proof: v?.proof || '',
      };
      continue;
    }

    const pickedCount = validEntityCounts.get(v.entityId) || 1;
    const isUnique = pickedCount === 1;
    const isDuplicate = pickedCount > 1;
    const elapsedMs = Math.max(0, Math.min(durMs, v.submittedAt - questionStartedAt));
    const speedRatio = Math.max(0, Math.min(1, 1 - elapsedMs / durMs));
    const speedBonus = speedBonusMax > 0 ? Math.round(speedRatio * speedBonusMax) : 0;
    const uBonus = isUnique ? uniqueBonus : 0;

    out[uid] = {
      uid,
      entityId: v.entityId,
      entityName: v.entityName,
      valid: true,
      isUnique,
      isDuplicate,
      basePoints,
      uniqueBonus: uBonus,
      speedBonus,
      totalPoints: basePoints + uBonus + speedBonus,
      proof: v.proof,
    };
  }

  return out;
}

// =========================================================================
// MOD 2 — 3x3 FUTBOL IZGARASI (KİLİTLENMEZ TAHTA GARANTİSİ + BIPARTITE MATCHING)
// =========================================================================

/**
 * 9 hücrenin birbirinden tamamen FARKLI 9 geçerli futbolcuyla doldurulabildiğini
 * DFS Augmenting Path (Bipartite Matching) ile matematiksel olarak kanıtlar.
 */
export function hasPerfectGridMatching(cellPlayerIds: string[][]): boolean {
  if (cellPlayerIds.length !== 9) return false;
  for (let i = 0; i < 9; i++) {
    if (!cellPlayerIds[i] || cellPlayerIds[i].length === 0) return false;
  }

  const matchPlayerToCell = new Map<string, number>();

  function dfs(cellIdx: number, visitedPlayers: Set<string>): boolean {
    for (const pid of cellPlayerIds[cellIdx]) {
      if (visitedPlayers.has(pid)) continue;
      visitedPlayers.add(pid);
      const prevCell = matchPlayerToCell.get(pid);
      if (prevCell === undefined || dfs(prevCell, visitedPlayers)) {
        matchPlayerToCell.set(pid, cellIdx);
        return true;
      }
    }
    return false;
  }

  // En az adaylı hücrelerden başlayarak hızlı çözüm bul
  const order = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(
    (a, b) => cellPlayerIds[a].length - cellPlayerIds[b].length
  );

  let matchedCount = 0;
  for (const cellIdx of order) {
    if (dfs(cellIdx, new Set<string>())) {
      matchedCount += 1;
    } else {
      return false;
    }
  }
  return matchedCount === 9;
}

export function generateGridBoard(
  indexed: IndexedFootballDb,
  opts: {
    leagueScope: FootballLeagueScope;
    era: FootballEra;
    difficulty: FootballDifficulty;
  }
): {
  rowCriteria: GridAxisCriterion[];
  colCriteria: GridAxisCriterion[];
  cells: GridCellState[];
} {
  const { leagueScope, era, difficulty } = opts;
  const onlyActive = era === 'active';
  const minPerCell = difficulty === 'easy' ? 3 : difficulty === 'medium' ? 2 : 1;

  const scopedClubs = getScopedClubs(indexed, leagueScope);
  const superLigGiants = scopedClubs.filter(
    (c) => c.leagueGroup === 'super-lig' && (indexed.playersByClub.get(c.id)?.length || 0) >= 20
  );
  const topClubs = scopedClubs.filter(
    (c) => c.isGiant || (indexed.playersByClub.get(c.id)?.length || 0) >= 28
  );
  const richCountries = POPULAR_COUNTRY_CODES.map((code) => indexed.countryByCode.get(code))
    .filter((co): co is NonNullable<typeof co> => Boolean(co))
    .filter((co) => (indexed.playersByCountry.get(co.code)?.length || 0) >= 25);

  const toClubAxis = (c: FootballClub): GridAxisCriterion => ({
    kind: 'club',
    id: c.id,
    label: c.name,
    badge: c.leagueGroup === 'super-lig' ? '🇹🇷' : '🏟️',
  });

  const toCountryAxis = (co: { code: string; name: string; flag: string }): GridAxisCriterion => ({
    kind: 'country',
    id: co.code,
    label: co.name,
    badge: co.flag,
  });

  const attemptBuild = (
    clubPool: FootballClub[],
    countryPool: Array<{ code: string; name: string; flag: string }>,
    cellMin: number,
    requireActive: boolean,
    maxTries: number
  ): { rowCriteria: GridAxisCriterion[]; colCriteria: GridAxisCriterion[] } | null => {
    for (let t = 0; t < maxTries; t++) {
      // Satırlar: 3 kulüp (veya Süper Lig ağırlıklı 2-3 Süper Lig + dev kulüp)
      // Sütunlar: 2 kulüp + 1 ülke VEYA 3 kulüp (Ülke × Ülke imkânsız olduğu için asla iki eksende birden ülke olmaz)
      const useCountryCol = countryPool.length > 0 && t % 2 === 0;
      const shuffledClubs = shuffle(clubPool);
      if (shuffledClubs.length < (useCountryCol ? 5 : 6)) return null;

      let rowClubs: FootballClub[];
      let colClubs: FootballClub[];

      if (leagueScope === 'super-lig' && superLigGiants.length >= 2) {
        const pickedTr = shuffle(superLigGiants).slice(0, 2);
        const remaining = shuffledClubs.filter((c) => !pickedTr.some((x) => x.id === c.id));
        if (remaining.length < (useCountryCol ? 3 : 4)) continue;
        rowClubs = [pickedTr[0], pickedTr[1], remaining[0]];
        colClubs = useCountryCol ? remaining.slice(1, 3) : remaining.slice(1, 4);
      } else {
        rowClubs = shuffledClubs.slice(0, 3);
        colClubs = useCountryCol ? shuffledClubs.slice(3, 5) : shuffledClubs.slice(3, 6);
      }

      const rowCriteria: GridAxisCriterion[] = rowClubs.map(toClubAxis);
      const colCriteria: GridAxisCriterion[] = colClubs.map(toClubAxis);
      if (useCountryCol) {
        const pickedCo = countryPool[Math.floor(Math.random() * countryPool.length)];
        colCriteria.push(toCountryAxis(pickedCo));
      }

      const cellCandidates: string[][] = [];
      let allCellsOk = true;
      for (let r = 0; r < 3 && allCellsOk; r++) {
        for (let c = 0; c < 3 && allCellsOk; c++) {
          const validPlayers = getValidPlayersForCriteriaPair(
            indexed,
            rowCriteria[r],
            colCriteria[c],
            requireActive
          );
          if (validPlayers.length < cellMin) {
            allCellsOk = false;
            break;
          }
          // En popüler 35 oyuncuyu eşleştirme grafına koy (hızlı & kilitlenmez)
          cellCandidates.push(validPlayers.slice(0, 35).map((p) => p.id));
        }
      }

      if (!allCellsOk) continue;
      if (hasPerfectGridMatching(cellCandidates)) {
        return { rowCriteria, colCriteria };
      }
    }
    return null;
  };

  // Kademeli arama: 1) Tam hedef -> 2) Daha esnek minPerCell -> 3) Dev kulüpler (her zaman kesin çözüm)
  const giantPool = indexed.raw.clubs.filter((c) => c.isGiant);
  const found =
    attemptBuild(topClubs, richCountries, minPerCell, onlyActive, 240) ||
    attemptBuild(topClubs, richCountries, 1, onlyActive, 240) ||
    attemptBuild(giantPool, richCountries, 1, onlyActive, 300) ||
    attemptBuild(giantPool, richCountries, 1, false, 300);

  if (!found) {
    throw new Error('3×3 Futbol Izgarası için geçerli tahta üretilemedi.');
  }

  const cells: GridCellState[] = [];
  for (let idx = 0; idx < 9; idx++) {
    cells.push({
      index: idx,
      row: Math.floor(idx / 3),
      col: idx % 3,
      owner: null,
      playerId: '',
      playerName: '',
      proof: '',
      claimedByUid: '',
      claimedAt: 0,
    });
  }

  return {
    rowCriteria: found.rowCriteria,
    colCriteria: found.colCriteria,
    cells,
  };
}

/**
 * 3×3 Beraberlik / Ani Ölüm Uzatması için garantili tek kriter çifti üretir
 * (usedPlayerIds dışındaki en az 1 geçerli oyuncuyu garanti eder).
 */
export function generateOvertimeChallenge(
  indexed: IndexedFootballDb,
  opts: {
    leagueScope: FootballLeagueScope;
    era: FootballEra;
    usedPlayerIds: string[];
  }
): CriteriaQuestion {
  const usedSet = new Set(opts.usedPlayerIds);
  const onlyActive = opts.era === 'active';
  const clubs = shuffle(
    getAnchorClubs(indexed, opts.leagueScope).length >= 6
      ? getAnchorClubs(indexed, opts.leagueScope)
      : indexed.raw.clubs.filter((c) => c.isGiant)
  );

  for (let i = 0; i < clubs.length; i++) {
    for (let j = i + 1; j < clubs.length; j++) {
      const valid = getValidPlayersForCriteriaPair(
        indexed,
        { kind: 'club', id: clubs[i].id, label: clubs[i].name, badge: '🏟️' },
        { kind: 'club', id: clubs[j].id, label: clubs[j].name, badge: '🏟️' },
        onlyActive
      ).filter((p) => !usedSet.has(p.id));

      if (valid.length >= 2) {
        return {
          id: `ot_${Date.now()}_${clubs[i].id}_${clubs[j].id}`,
          type: 'club_club',
          leftId: clubs[i].id,
          leftLabel: clubs[i].name,
          leftSub: 'Kulüp',
          rightId: clubs[j].id,
          rightLabel: clubs[j].name,
          rightSub: 'Kulüp',
          answerKind: 'player',
          validCount: valid.length,
        };
      }
    }
  }

  // Fallback: tüm dönemlerden dev kulüpler
  const giants = shuffle(indexed.raw.clubs.filter((c) => c.isGiant));
  for (let i = 0; i < giants.length; i++) {
    for (let j = i + 1; j < giants.length; j++) {
      const valid = getValidPlayersForCriteriaPair(
        indexed,
        { kind: 'club', id: giants[i].id, label: giants[i].name, badge: '🏟️' },
        { kind: 'club', id: giants[j].id, label: giants[j].name, badge: '🏟️' },
        false
      ).filter((p) => !usedSet.has(p.id));
      if (valid.length >= 1) {
        return {
          id: `ot_fb_${Date.now()}_${giants[i].id}_${giants[j].id}`,
          type: 'club_club',
          leftId: giants[i].id,
          leftLabel: giants[i].name,
          leftSub: 'Kulüp',
          rightId: giants[j].id,
          rightLabel: giants[j].name,
          rightSub: 'Kulüp',
          answerKind: 'player',
          validCount: valid.length,
        };
      }
    }
  }

  throw new Error('Uzatma sorusu üretilemedi.');
}

export function checkGridWinner(cells: GridCellState[]): {
  winner: GridTeamId | null;
  winningLine: number[];
} {
  for (const line of WINNING_LINES) {
    const a = cells[line[0]]?.owner;
    if (a && a === cells[line[1]]?.owner && a === cells[line[2]]?.owner) {
      return { winner: a, winningLine: line };
    }
  }
  return { winner: null, winningLine: [] };
}

export function buildBalancedTeams(playerUids: string[]): {
  teamXPlayers: string[];
  teamOPlayers: string[];
} {
  const unique = Array.from(new Set(playerUids.filter(Boolean)));
  const teamXPlayers: string[] = [];
  const teamOPlayers: string[] = [];
  unique.forEach((uid, idx) => {
    if (idx % 2 === 0) teamXPlayers.push(uid);
    else teamOPlayers.push(uid);
  });
  return { teamXPlayers, teamOPlayers };
}

export function countGridCellsByTeam(cells: GridCellState[]): { X: number; O: number; empty: number } {
  let X = 0;
  let O = 0;
  let empty = 0;
  for (const c of cells) {
    if (c.owner === 'X') X += 1;
    else if (c.owner === 'O') O += 1;
    else empty += 1;
  }
  return { X, O, empty };
}
