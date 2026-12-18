import type {
  DetectiveRank,
  FinalVotesMap,
  VakaCase,
  VakaFinalEvaluation,
  VakaPlayerSecret,
  VakaPublicFolderSlot,
  VakaSecretSlotPayload,
} from './types';

/**
 * 2–6 kişilik odalarda 4 delil klasörünü sıkı asimetrik olarak oyunculara böler.
 * - 2–4 oyuncu: 4 tam klasör oyuncular arasında dengeli dağıtılır (sıfır örtüşme, 0 açık delil).
 * - 5–6 oyuncu: En fazla delil kartına sahip 1–2 klasör 2 alt parçaya (Bölüm 1 / Bölüm 2)
 *   bölünerek her oyuncuya benzersiz en az 1 delil grubu verilir (hiçbir oyuncu boş kalmaz,
 *   hiçbir kart iki oyuncuya birden verilmez!).
 */
export function distributeCaseEvidence(
  vaka: VakaCase,
  playerUids: string[],
  matchId: string
): {
  folderSlots: VakaPublicFolderSlot[];
  secretsByUid: Record<string, VakaPlayerSecret>;
} {
  const uniquePlayers = Array.from(new Set(playerUids.filter(Boolean)));
  if (uniquePlayers.length === 0) {
    return { folderSlots: [], secretsByUid: {} };
  }

  // Başlangıçta 4 tam klasör slotu oluştur
  interface WorkingSlot {
    slotId: string;
    folderId: string;
    title: string;
    icon: string;
    partLabel?: string;
    clues: VakaCase['folders'][number]['clues'];
  }

  const working: WorkingSlot[] = vaka.folders.map((f) => ({
    slotId: f.id,
    folderId: f.id,
    title: f.title,
    icon: f.icon,
    clues: [...f.clues],
  }));

  // 5 veya 6 oyuncu varsa, en kalabalık klasörleri bölerek oyuncu sayısına eşit slot üret
  while (working.length < uniquePlayers.length) {
    let splitIdx = -1;
    let maxLen = 1;
    for (let i = 0; i < working.length; i++) {
      if (working[i].clues.length > maxLen) {
        maxLen = working[i].clues.length;
        splitIdx = i;
      }
    }
    if (splitIdx === -1 || maxLen < 2) break;

    const target = working[splitIdx];
    const mid = Math.ceil(target.clues.length / 2);
    const partA: WorkingSlot = {
      slotId: `${target.slotId}_a`,
      folderId: target.folderId,
      title: target.title,
      icon: target.icon,
      partLabel: target.partLabel ? `${target.partLabel}A` : 'Bölüm 1',
      clues: target.clues.slice(0, mid),
    };
    const partB: WorkingSlot = {
      slotId: `${target.slotId}_b`,
      folderId: target.folderId,
      title: target.title,
      icon: target.icon,
      partLabel: target.partLabel ? `${target.partLabel}B` : 'Bölüm 2',
      clues: target.clues.slice(mid),
    };
    working.splice(splitIdx, 1, partA, partB);
  }

  // Oyuncuları deterministik/dengeli sıraya göre eşle (her oyuncuya en az 1 slot)
  const slotsByUid = new Map<string, VakaSecretSlotPayload[]>();
  uniquePlayers.forEach((uid) => slotsByUid.set(uid, []));

  const folderSlots: VakaPublicFolderSlot[] = working.map((slot, idx) => {
    const ownerUid = uniquePlayers[idx % uniquePlayers.length];
    const secretSlot: VakaSecretSlotPayload = {
      slotId: slot.slotId,
      folderId: slot.folderId,
      title: slot.title,
      icon: slot.icon,
      ...(slot.partLabel ? { partLabel: slot.partLabel } : {}),
      clues: slot.clues,
    };
    slotsByUid.get(ownerUid)!.push(secretSlot);

    const pubSlot: VakaPublicFolderSlot = {
      slotId: slot.slotId,
      folderId: slot.folderId,
      title: slot.title,
      icon: slot.icon,
      ...(slot.partLabel ? { partLabel: slot.partLabel } : {}),
      ownerUid,
      clueCount: slot.clues.length,
    };
    return pubSlot;
  });

  const now = Date.now();
  const secretsByUid: Record<string, VakaPlayerSecret> = {};
  uniquePlayers.forEach((uid) => {
    secretsByUid[uid] = {
      matchId,
      caseId: vaka.id,
      slots: slotsByUid.get(uid) || [],
      updatedAt: now,
    };
  });

  return { folderSlots, secretsByUid };
}

/**
 * Bir veya daha fazla oyuncu odadan ayrıldığında sahipsiz kalan klasör slotlarını
 * kalan aktif oyunculara devreder ve yeni secretsByUid haritasını üretir.
 */
export function reassignOrphanedSlots(
  vaka: VakaCase,
  currentSlots: VakaPublicFolderSlot[],
  activePlayerUids: string[],
  matchId: string
): {
  changed: boolean;
  folderSlots: VakaPublicFolderSlot[];
  secretsByUid: Record<string, VakaPlayerSecret>;
} {
  const activeList = Array.from(new Set(activePlayerUids.filter(Boolean)));
  const activeSet = new Set(activeList);
  if (activeList.length === 0) {
    return { changed: false, folderSlots: currentSlots, secretsByUid: {} };
  }

  const hasOrphan = currentSlots.some((s) => !activeSet.has(s.ownerUid));
  if (!hasOrphan) {
    return { changed: false, folderSlots: currentSlots, secretsByUid: {} };
  }

  // Mevcut sahiplik sayısını hesapla ve sahipsiz slotları en az slotlu aktif oyuncuya ver
  const loadCount = new Map<string, number>();
  activeList.forEach((uid) => loadCount.set(uid, 0));
  currentSlots.forEach((s) => {
    if (activeSet.has(s.ownerUid)) {
      loadCount.set(s.ownerUid, (loadCount.get(s.ownerUid) || 0) + 1);
    }
  });

  const nextSlots: VakaPublicFolderSlot[] = currentSlots.map((slot) => {
    if (activeSet.has(slot.ownerUid)) return { ...slot };
    const recipient = [...activeList].sort(
      (a, b) => (loadCount.get(a) || 0) - (loadCount.get(b) || 0)
    )[0];
    loadCount.set(recipient, (loadCount.get(recipient) || 0) + 1);
    return {
      ...slot,
      ownerUid: recipient,
    };
  });

  // Slot ID'lerinden orijinal kartları yeniden kur (split kuralları deterministik)
  const folderById = new Map(vaka.folders.map((f) => [f.id, f]));
  const slotsGroupedByFolder = new Map<string, VakaPublicFolderSlot[]>();
  nextSlots.forEach((s) => {
    const arr = slotsGroupedByFolder.get(s.folderId) || [];
    arr.push(s);
    slotsGroupedByFolder.set(s.folderId, arr);
  });

  const cluesBySlotId = new Map<string, VakaCase['folders'][number]['clues']>();
  slotsGroupedByFolder.forEach((group, folderId) => {
    const folder = folderById.get(folderId);
    if (!folder) return;
    if (group.length === 1) {
      cluesBySlotId.set(group[0].slotId, [...folder.clues]);
    } else {
      let offset = 0;
      group.forEach((sl, idx) => {
        const take =
          idx === group.length - 1
            ? folder.clues.slice(offset)
            : folder.clues.slice(offset, offset + sl.clueCount);
        cluesBySlotId.set(sl.slotId, take);
        offset += take.length;
      });
    }
  });

  const now = Date.now();
  const secretsByUid: Record<string, VakaPlayerSecret> = {};
  activeList.forEach((uid) => {
    const mySlots: VakaSecretSlotPayload[] = nextSlots
      .filter((s) => s.ownerUid === uid)
      .map((s) => ({
        slotId: s.slotId,
        folderId: s.folderId,
        title: s.title,
        icon: s.icon,
        ...(s.partLabel ? { partLabel: s.partLabel } : {}),
        clues: cluesBySlotId.get(s.slotId) || [],
      }));
    secretsByUid[uid] = {
      matchId,
      caseId: vaka.id,
      slots: mySlots,
      updatedAt: now,
    };
  });

  return {
    changed: true,
    folderSlots: nextSlots,
    secretsByUid,
  };
}

// =========================================================================
// %100 ZORUNLU UZLAŞMA DEĞERLENDİRİCİSİ
// =========================================================================

export interface QuestionConsensusState {
  consensusChoiceId: string | null;
  isUnanimous: boolean;
  topChoiceCount: number;
  totalActive: number;
  votedCount: number;
}

export function evaluateQuestionConsensus(
  voteMap: Record<string, string> | undefined,
  activePlayerUids: string[]
): QuestionConsensusState {
  const uniqueActive = Array.from(new Set(activePlayerUids.filter(Boolean)));
  const totalActive = uniqueActive.length;
  if (totalActive === 0) {
    return {
      consensusChoiceId: null,
      isUnanimous: false,
      topChoiceCount: 0,
      totalActive: 0,
      votedCount: 0,
    };
  }

  const counts = new Map<string, number>();
  let votedCount = 0;
  for (const uid of uniqueActive) {
    const pick = voteMap?.[uid];
    if (typeof pick === 'string' && pick.trim().length > 0) {
      votedCount += 1;
      counts.set(pick, (counts.get(pick) || 0) + 1);
    }
  }

  let topChoiceId: string | null = null;
  let topChoiceCount = 0;
  counts.forEach((cnt, choiceId) => {
    if (cnt > topChoiceCount) {
      topChoiceCount = cnt;
      topChoiceId = choiceId;
    }
  });

  const isUnanimous = topChoiceId !== null && topChoiceCount === totalActive;
  return {
    consensusChoiceId: isUnanimous ? topChoiceId : null,
    isUnanimous,
    topChoiceCount,
    totalActive,
    votedCount,
  };
}

export function evaluateAllQuestionsConsensus(
  votes: FinalVotesMap | undefined,
  activePlayerUids: string[]
): {
  culprit: QuestionConsensusState;
  evidence: QuestionConsensusState;
  motive: QuestionConsensusState;
  allUnanimous: boolean;
} {
  const culprit = evaluateQuestionConsensus(votes?.culprit, activePlayerUids);
  const evidence = evaluateQuestionConsensus(votes?.evidence, activePlayerUids);
  const motive = evaluateQuestionConsensus(votes?.motive, activePlayerUids);
  return {
    culprit,
    evidence,
    motive,
    allUnanimous: culprit.isUnanimous && evidence.isUnanimous && motive.isUnanimous,
  };
}

export interface VakaScoringConfig {
  culpritPoints: number;
  evidencePoints: number;
  motivePoints: number;
  timeBonusMax: number;
  hintPenalty: number;
}

export const DEFAULT_VAKA_SCORING: VakaScoringConfig = {
  culpritPoints: 500,
  evidencePoints: 250,
  motivePoints: 250,
  timeBonusMax: 200,
  hintPenalty: 150,
};

export function getDetectiveRank(
  teamWon: boolean,
  teamScore: number
): { rank: DetectiveRank; rankLabel: string } {
  if (!teamWon) {
    return { rank: 'C', rankLabel: 'Çaylak' };
  }
  if (teamScore >= 950) {
    return { rank: 'S', rankLabel: 'Sherlock' };
  }
  if (teamScore >= 750) {
    return { rank: 'A', rankLabel: 'Başkomiser' };
  }
  if (teamScore >= 500) {
    return { rank: 'B', rankLabel: 'Dedektif' };
  }
  return { rank: 'C', rankLabel: 'Çaylak' };
}

/**
 * Final değerlendirme + puanlama + rütbe hesabı:
 * - %100 uzlaşılmayan herhangi bir soru geçersiz/yanlış sayılır.
 * - Fail doğru ve %100 uzlaşılmışsa teamWon = true, aksi halde false.
 */
export function evaluateVakaSubmission(params: {
  vaka: VakaCase;
  votes: FinalVotesMap;
  activePlayerUids: string[];
  remainingSec: number;
  timeLimitSec: number;
  hintsUsed: number;
  submittedReason: 'consensus' | 'timeout';
  scoring?: Partial<VakaScoringConfig>;
}): VakaFinalEvaluation {
  const cfg: VakaScoringConfig = {
    ...DEFAULT_VAKA_SCORING,
    ...(params.scoring || {}),
  };

  const consensus = evaluateAllQuestionsConsensus(params.votes, params.activePlayerUids);

  const culpritCorrect =
    consensus.culprit.isUnanimous &&
    consensus.culprit.consensusChoiceId === params.vaka.questions.culpritId;
  const evidenceCorrect =
    consensus.evidence.isUnanimous &&
    consensus.evidence.consensusChoiceId === params.vaka.questions.correctEvidenceId;
  const motiveCorrect =
    consensus.motive.isUnanimous &&
    consensus.motive.consensusChoiceId === params.vaka.questions.correctMotiveId;

  const teamWon = culpritCorrect;
  const safeRem = Math.max(0, Math.round(params.remainingSec));
  const safeLimit = Math.max(1, Math.round(params.timeLimitSec));

  const culpritPoints = culpritCorrect ? cfg.culpritPoints : 0;
  const evidencePoints = evidenceCorrect ? cfg.evidencePoints : 0;
  const motivePoints = motiveCorrect ? cfg.motivePoints : 0;
  const timeBonusPoints =
    teamWon && cfg.timeBonusMax > 0
      ? Math.round((Math.min(safeRem, safeLimit) / safeLimit) * cfg.timeBonusMax)
      : 0;
  const hintPenaltyPoints = Math.max(0, Math.round(params.hintsUsed)) * cfg.hintPenalty;

  const rawTotal =
    culpritPoints + evidencePoints + motivePoints + timeBonusPoints - hintPenaltyPoints;
  const teamScore = Math.max(0, rawTotal);

  const { rank, rankLabel } = getDetectiveRank(teamWon, teamScore);

  return {
    culpritConsensusId: consensus.culprit.consensusChoiceId,
    evidenceConsensusId: consensus.evidence.consensusChoiceId,
    motiveConsensusId: consensus.motive.consensusChoiceId,
    culpritCorrect,
    evidenceCorrect,
    motiveCorrect,
    teamWon,
    culpritPoints,
    evidencePoints,
    motivePoints,
    timeBonusPoints,
    hintPenaltyPoints,
    teamScore,
    rank,
    rankLabel,
    submittedReason: params.submittedReason,
    remainingSecAtFinish: safeRem,
  };
}
