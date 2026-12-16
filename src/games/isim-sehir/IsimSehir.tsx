import { useEffect, useRef, useState } from 'react';
import { AnimatedScoreBadge, GamePodium, SmartAILoading } from '../../core/components/GameUI';
import { getApiAuthHeaders } from '../../core/firebase';
import { resolveEffectiveSummaryPersona } from '../../core/referee';
import { getMuted, setMuted, sound } from '../../core/sound';
import { getBoolParam, getNumParam } from '../../core/configSchema';
import { useAppConfig, useGameRuntimeConfig } from '../../core/useAppConfig';
import {
  LockedOptionBadge,
  ModeMaintenanceBanner,
  SetupModeSelector,
} from '../../core/components/GameSetupHelpers';
import type { GameComponentProps, Player } from '../../core/types';

type CategoryKey = 'isim' | 'sehir' | 'hayvan' | 'bitki' | 'esya' | 'unlu';

interface CategoryDef {
  key: CategoryKey;
  label: string;
  icon: string;
  placeholder: string;
}

interface CellResult {
  answer: string;
  valid: boolean;
  points: number;
  reason: string;
  isDuplicate: boolean;
  normalizedKey?: string;
  overriddenByVote?: 'approved' | 'rejected';
}

interface CellAppeal {
  id: string;
  targetUid: string;
  category: CategoryKey;
  proposedValid: boolean;
  openedBy: string;
  openedByName: string;
  openedAt?: number;
  votes: Record<string, boolean>;
  status: 'open' | 'approved' | 'rejected';
}

type IsimSehirMode = 'classic' | 'blitz';

interface IsimSehirState {
  phase: 'setup' | 'spinning' | 'writing' | 'evaluating' | 'round_result' | 'finished';
  mode?: IsimSehirMode;
  activeCategoryKeys?: CategoryKey[];
  setupRoundMode?: 'preset' | 'custom';
  setupCustomRounds?: string;
  totalRounds: number;
  currentRound: number;
  roundDuration: number;
  currentLetter: string;
  usedLetters: string[];
  spinStartedAt: number;
  roundEndsAt: number;
  hurryBy: string | null;
  submissions: Record<string, Record<CategoryKey, string>>;
  roundResults: Record<string, Record<CategoryKey, CellResult>>;
  roundTotals: Record<string, number>;
  baseScores: Record<string, number>;
  scores: Record<string, number>;
  appeals: Record<string, CellAppeal>;
  judgeMode: 'ai' | 'fallback';
  tiedPlayerIds: string[];
}

// Ğ hariç 28 Türkçe harf
const TURKISH_LETTERS = [
  'A', 'B', 'C', 'Ç', 'D', 'E', 'F', 'G', 'H', 'I', 'İ', 'J', 'K', 'L',
  'M', 'N', 'O', 'Ö', 'P', 'R', 'S', 'Ş', 'T', 'U', 'Ü', 'V', 'Y', 'Z',
];

const CATEGORIES: CategoryDef[] = [
  { key: 'isim', label: 'İsim', icon: '🧑', placeholder: 'Örn: Ahmet' },
  { key: 'sehir', label: 'Şehir', icon: '🏙️', placeholder: 'Örn: Ankara' },
  { key: 'hayvan', label: 'Hayvan', icon: '🐾', placeholder: 'Örn: Aslan' },
  { key: 'bitki', label: 'Bitki', icon: '🌿', placeholder: 'Örn: Ayçiçeği' },
  { key: 'esya', label: 'Eşya', icon: '🪑', placeholder: 'Örn: Ayna' },
  { key: 'unlu', label: 'Ünlü', icon: '⭐', placeholder: 'Örn: Atatürk' },
];

const JUDGE_TIPS = [
  'Hakem kağıtları topladı, cevaplara bakıyor...',
  'Uydurma şehirler ve alakasız kelimeler ayıklanıyor...',
  'Pişti olan cevaplar yarı puana bölünüyor...',
  'Tur puanları hesaplanıyor...',
];

const EMPTY_ANSWERS: Record<CategoryKey, string> = {
  isim: '',
  sehir: '',
  hayvan: '',
  bitki: '',
  esya: '',
  unlu: '',
};

const DEFAULT_STATE: IsimSehirState = {
  phase: 'setup',
  setupRoundMode: 'preset',
  setupCustomRounds: '8',
  totalRounds: 5,
  currentRound: 1,
  roundDuration: 60,
  currentLetter: 'A',
  usedLetters: [],
  spinStartedAt: 0,
  roundEndsAt: 0,
  hurryBy: null,
  submissions: {},
  roundResults: {},
  roundTotals: {},
  baseScores: {},
  scores: {},
  appeals: {},
  judgeMode: 'ai',
  tiedPlayerIds: [],
};

function pickNextLetter(used: string[]): { letter: string; nextUsed: string[] } {
  const available = TURKISH_LETTERS.filter((l) => !used.includes(l));
  const pool = available.length > 0 ? available : TURKISH_LETTERS;
  const letter = pool[Math.floor(Math.random() * pool.length)];
  const nextUsed = available.length > 0 ? [...used, letter] : [letter];
  return { letter, nextUsed };
}

function normalizeTr(text: string): string {
  return text.trim().normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('tr-TR');
}

function startsWithLetterTr(text: string, letter: string, allowAnyWord = false): boolean {
  const trimmed = text.trim().normalize('NFC');
  if (!trimmed) return false;
  const target = letter.trim().normalize('NFC').toLocaleUpperCase('tr-TR');
  if (trimmed.charAt(0).toLocaleUpperCase('tr-TR') === target) return true;
  if (allowAnyWord) {
    return trimmed
      .split(/\s+/)
      .some((w) => w.length > 0 && w.charAt(0).toLocaleUpperCase('tr-TR') === target);
  }
  return false;
}

function recalculateRoundWithAppeals(
  latest: IsimSehirState,
  appealsMap: Record<string, CellAppeal>,
  fallbackParticipants: Player[],
  uniquePoints = 10,
  duplicatePoints = 5,
  emptyPenalty = 0,
  activeCats: CategoryDef[] = CATEGORIES
): {
  roundResults: Record<string, Record<CategoryKey, CellResult>>;
  roundTotals: Record<string, number>;
  scores: Record<string, number>;
} {
  // Turu oynayan tüm katılımcıları (ayrılanlar dahil) koru ki çift cevaplar haksız +10 olmasın
  const participantIds = Array.from(
    new Set([
      ...Object.keys(latest.roundResults || {}),
      ...fallbackParticipants.map((p) => p.uid),
    ])
  );
  const nextRoundResults: Record<string, Record<CategoryKey, CellResult>> = {};

  participantIds.forEach((pid) => {
    const existingRow = latest.roundResults?.[pid] || ({} as Record<CategoryKey, CellResult>);
    nextRoundResults[pid] = {} as Record<CategoryKey, CellResult>;
    activeCats.forEach((c) => {
      const cell = existingRow[c.key];
      nextRoundResults[pid][c.key] = cell
        ? { ...cell }
        : {
            answer: '',
            valid: false,
            points: emptyPenalty > 0 ? -emptyPenalty : 0,
            reason: 'Boş bırakıldı',
            isDuplicate: false,
            normalizedKey: '',
          };
    });
  });

  Object.values(appealsMap).forEach((appeal) => {
    const cell = nextRoundResults[appeal.targetUid]?.[appeal.category];
    if (!cell) return;
    if (appeal.status === 'approved') {
      cell.valid = appeal.proposedValid;
      cell.overriddenByVote = 'approved';
      if (cell.valid && !cell.normalizedKey) {
        cell.normalizedKey = normalizeTr(cell.answer);
      }
    } else if (appeal.status === 'rejected') {
      cell.overriddenByVote = 'rejected';
    }
  });

  const keyCountsByCat: Record<CategoryKey, Record<string, number>> = {
    isim: {},
    sehir: {},
    hayvan: {},
    bitki: {},
    esya: {},
    unlu: {},
  };

  participantIds.forEach((pid) => {
    activeCats.forEach((c) => {
      const cell = nextRoundResults[pid]?.[c.key];
      if (cell?.valid) {
        const key = cell.normalizedKey || normalizeTr(cell.answer);
        if (key) {
          keyCountsByCat[c.key][key] = (keyCountsByCat[c.key][key] || 0) + 1;
        }
      }
    });
  });

  const nextRoundTotals: Record<string, number> = {};
  const nextScores: Record<string, number> = { ...(latest.baseScores || {}) };

  participantIds.forEach((pid) => {
    let total = 0;
    activeCats.forEach((c) => {
      const cell = nextRoundResults[pid][c.key];
      if (!cell.valid) {
        cell.points = emptyPenalty > 0 ? -emptyPenalty : 0;
        cell.isDuplicate = false;
        if (cell.overriddenByVote === 'approved') {
          cell.reason = 'Oylamayla reddedildi';
        }
      } else {
        const key = cell.normalizedKey || normalizeTr(cell.answer);
        const dupCount = key ? keyCountsByCat[c.key][key] || 0 : 0;
        const isDup = dupCount > 1;
        cell.isDuplicate = isDup;
        cell.points = isDup ? duplicatePoints : uniquePoints;

        if (isDup) {
          cell.reason = 'Aynı cevap (yarı puan)';
        } else if (cell.overriddenByVote === 'approved') {
          cell.reason = 'Oylamayla kabul edildi';
        } else if (cell.reason === 'Aynı cevap (yarı puan)') {
          cell.reason = 'Geçerli';
        }
      }
      total += cell.points;
    });

    nextRoundTotals[pid] = total;
    nextScores[pid] = Math.max(0, (latest.baseScores?.[pid] || 0) + total);
  });

  return {
    roundResults: nextRoundResults,
    roundTotals: nextRoundTotals,
    scores: nextScores,
  };
}

export function IsimSehir({
  room,
  uid,
  isHost,
  showDraftModes,
  updateGameState,
  patchGameState,
  updateRoomStatus,
  promoteWaitingSpectators,
}: GameComponentProps) {
  const { config: appConfig, buildGameSnapshot } = useAppConfig();
  const runtime = useGameRuntimeConfig('isim-sehir', room.gameState, { showDraftModes });
  const gameParams = runtime.params;
  const roundsOpt = runtime.getOption<number>('totalRounds');
  const durationOpt = runtime.getOption<number>('roundDuration');

  const defaultWritingDuration = durationOpt?.defaultValue ?? 60;
  const baseHurryCountdownSec = getNumParam(gameParams, 'hurryCountdownSec', 10);
  const blitzDurationSec = getNumParam(gameParams, 'blitzDurationSec', 30);
  const defaultRounds = roundsOpt?.defaultValue ?? 5;
  const uniqueWordPoints = getNumParam(gameParams, 'uniqueWordPoints', 10);
  const duplicateWordPoints = getNumParam(gameParams, 'duplicateWordPoints', 5);
  const emptyWordPenalty = getNumParam(gameParams, 'emptyWordPenalty', 0);
  const appealVoteDurationSec = getNumParam(gameParams, 'appealVoteDurationSec', 0);

  const enabledParamCats = CATEGORIES.filter((cat) => {
    const paramKey =
      cat.key === 'isim'
        ? 'catIsim'
        : cat.key === 'sehir'
        ? 'catSehir'
        : cat.key === 'hayvan'
        ? 'catHayvan'
        : cat.key === 'bitki'
        ? 'catBitki'
        : cat.key === 'esya'
        ? 'catEsya'
        : 'catUnlu';
    return getBoolParam(gameParams, paramKey, true);
  });
  const configCategories = enabledParamCats.length > 0 ? enabledParamCats : CATEGORIES;

  const [draft, setDraft] = useState<Record<CategoryKey, string>>({ ...EMPTY_ANSWERS });
  const [slotIndex, setSlotIndex] = useState<number>(0);
  const [spinStepKey, setSpinStepKey] = useState<number>(0);
  const [spinLanded, setSpinLanded] = useState<boolean>(false);
  const [timeLeft, setTimeLeft] = useState<number>(defaultWritingDuration);
  const [muted, setMutedState] = useState<boolean>(getMuted());

  const rawState = room.gameState as Partial<IsimSehirState> | undefined;
  const state: IsimSehirState = rawState?.phase
    ? { ...DEFAULT_STATE, ...(rawState as IsimSehirState) }
    : {
        ...DEFAULT_STATE,
        totalRounds: defaultRounds,
        roundDuration: defaultWritingDuration,
        ...(rawState || {}),
      };

  const activeModeId = runtime.resolveMode(state.mode) as IsimSehirMode | null;
  const effectiveMode: IsimSehirMode = activeModeId === 'blitz' ? 'blitz' : 'classic';
  const hurryCountdownSec =
    effectiveMode === 'blitz' ? Math.min(baseHurryCountdownSec, 5) : baseHurryCountdownSec;

  const activeCategories: CategoryDef[] =
    state.phase !== 'setup' && Array.isArray(state.activeCategoryKeys) && state.activeCategoryKeys.length > 0
      ? CATEGORIES.filter((c) => state.activeCategoryKeys!.includes(c.key))
      : configCategories;

  const selectedRounds: number = roundsOpt
    ? roundsOpt.resolve(state.totalRounds)
    : state.totalRounds || defaultRounds;
  const selectedDuration: number =
    effectiveMode === 'blitz'
      ? blitzDurationSec
      : durationOpt
      ? durationOpt.resolve(state.roundDuration)
      : state.roundDuration || defaultWritingDuration;

  const players = Object.values(room.players || {});
  const isTieBreaker = (state.tiedPlayerIds?.length || 0) > 0;
  const activePlayers = isTieBreaker
    ? players.filter((p) => state.tiedPlayerIds.includes(p.uid))
    : players;
  const amIActive = activePlayers.some((p) => p.uid === uid);
  const amIVoter = players.some((p) => p.uid === uid);
  const majorityNeeded = Math.max(1, Math.floor(players.length / 2) + 1);

  const hasSubmitted = Boolean(state.submissions?.[uid]);
  const allSubmitted =
    activePlayers.length > 0 &&
    activePlayers.every((p) => state.submissions?.[p.uid] !== undefined);

  const filledCount = activeCategories.filter((c) => draft[c.key].trim().length > 0).length;

  const stateRef = useRef<IsimSehirState>(state);
  stateRef.current = state;
  const draftRef = useRef<Record<CategoryKey, string>>(draft);
  draftRef.current = draft;
  const activePlayersRef = useRef(activePlayers);
  activePlayersRef.current = activePlayers;

  const autoSubmitKeyRef = useRef<string>('');
  const evalTriggeredKeyRef = useRef<string>('');
  const lastTickSecRef = useRef<number>(60);
  const prevPhaseRef = useRef<string>(state.phase);
  const mountedRef = useRef<boolean>(true);
  const evalAbortRef = useRef<AbortController | null>(null);
  const nextBusyRef = useRef<boolean>(false);
  const isMarathonActive = room.marathon?.status === 'ACTIVE';

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      evalAbortRef.current?.abort();
    };
  }, []);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  useEffect(() => {
    if (state.phase === 'spinning' || state.phase === 'setup') {
      setDraft({ ...EMPTY_ANSWERS });
      autoSubmitKeyRef.current = '';
      evalTriggeredKeyRef.current = '';
      setTimeLeft(state.roundDuration || defaultWritingDuration);
    }
    nextBusyRef.current = false;
  }, [state.currentRound, state.phase, isHost, defaultWritingDuration]);

  // --- 3D SLOT MAKİNESİ HARF ÇARKI ANİMASYONU & SESİ ---
  useEffect(() => {
    if (state.phase !== 'spinning') {
      setSpinLanded(false);
      return;
    }

    setSpinLanded(false);
    const targetIdx = Math.max(0, TURKISH_LETTERS.indexOf(state.currentLetter));
    const delays = [45, 45, 50, 55, 62, 72, 82, 95, 112, 132, 155, 185, 220, 260, 315];
    const totalSteps = delays.length;
    let currentIdx = (targetIdx - totalSteps + TURKISH_LETTERS.length * 4) % TURKISH_LETTERS.length;
    let step = 0;
    let timerId: ReturnType<typeof setTimeout>;
    let cancelled = false;

    function runStep() {
      if (cancelled) return;
      if (step < totalSteps) {
        currentIdx = (currentIdx + 1) % TURKISH_LETTERS.length;
        setSlotIndex(currentIdx);
        setSpinStepKey((k) => k + 1);
        sound.spinTick();
        const delay = delays[step];
        step++;
        timerId = setTimeout(runStep, delay);
      } else {
        setSlotIndex(targetIdx);
        setSpinStepKey((k) => k + 1);
        setSpinLanded(true);
        sound.spinStop();
      }
    }

    runStep();

    return () => {
      cancelled = true;
      clearTimeout(timerId);
    };
  }, [state.phase, state.currentLetter, state.spinStartedAt]);

  // --- HOST: ÇARK BİTİNCE YAZMA FAZINA GEÇ ---
  useEffect(() => {
    if (!isHost || state.phase !== 'spinning') return;

    const timer = setTimeout(() => {
      const latest = stateRef.current;
      if (latest.phase !== 'spinning') return;
      updateGameState({
        ...latest,
        phase: 'writing',
        roundEndsAt: Date.now() + latest.roundDuration * 1000,
        hurryBy: null,
        submissions: {},
      });
    }, 3150);

    return () => clearTimeout(timer);
  }, [isHost, state.phase, state.currentRound, state.spinStartedAt]);

  // --- YAZMA SAYACI + OTOMATİK GÖNDERİM + HOST DEĞERLENDİRME TETİĞİ ---
  useEffect(() => {
    if (state.phase !== 'writing' || !state.roundEndsAt) {
      return;
    }

    const roundKey = `${state.spinStartedAt}-${state.currentRound}`;
    lastTickSecRef.current = state.roundDuration;
    let bufferTimer: ReturnType<typeof setTimeout> | null = null;
    let evalStarted = false;

    const tick = () => {
      const latest = stateRef.current;
      const remaining = Math.min(
        latest.roundDuration || 60,
        Math.max(0, Math.ceil((latest.roundEndsAt - Date.now()) / 1000))
      );
      setTimeLeft(remaining);

      if (remaining !== lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        if (remaining > 0 && remaining <= 5 && amIActive && !latest.submissions?.[uid]) {
          sound.urgentTick();
        }
      }

      if (remaining === 0) {
        if (amIActive && !latest.submissions?.[uid] && autoSubmitKeyRef.current !== roundKey) {
          autoSubmitKeyRef.current = roundKey;
          void patchGameState(`submissions.${uid}`, cleanDraft(draftRef.current));
        }

        if (isHost && evalTriggeredKeyRef.current !== roundKey) {
          evalTriggeredKeyRef.current = roundKey;
          bufferTimer = setTimeout(() => {
            evalStarted = true;
            void handleEvaluateRound();
          }, 1500);
        }
      }
    };

    tick();
    const interval = setInterval(tick, 250);

    return () => {
      clearInterval(interval);
      if (bufferTimer) {
        clearTimeout(bufferTimer);
        if (!evalStarted && evalTriggeredKeyRef.current === roundKey) {
          evalTriggeredKeyRef.current = '';
        }
      }
    };
  }, [state.phase, state.currentRound, state.spinStartedAt, isHost, amIActive, uid]);

  // Aktif oyuncu sayısı 2'nin altına düşerse (rakip ayrıldıysa) tek başına yazmaya zorlamadan bitir
  useEffect(() => {
    if (
      !isHost ||
      (state.phase !== 'spinning' && state.phase !== 'writing') ||
      activePlayers.length >= 2
    ) {
      return;
    }
    void updateGameState({
      ...stateRef.current,
      phase: 'finished',
    });
  }, [isHost, state.phase, activePlayers.length]);

  useEffect(() => {
    if (!isHost || state.phase !== 'writing' || !allSubmitted) return;
    const roundKey = `${state.spinStartedAt}-${state.currentRound}`;
    if (evalTriggeredKeyRef.current === roundKey) return;
    evalTriggeredKeyRef.current = roundKey;
    void handleEvaluateRound();
  }, [isHost, state.phase, allSubmitted, state.currentRound, state.spinStartedAt]);

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;

    if (prev !== 'round_result' && state.phase === 'round_result' && amIActive) {
      const myRoundPts = state.roundTotals?.[uid] || 0;
      if (myRoundPts >= 40) {
        sound.correct(3);
      } else if (myRoundPts > 0) {
        sound.correct(1);
      } else {
        sound.wrong();
      }
    }
    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
  }, [state.phase, amIActive]);

  // --- İTİRAZ OYLAMASI ÇOĞUNLUK KONTROLÜ & OTOMATİK PUAN GÜNCELLEME ---
  useEffect(() => {
    if (state.phase !== 'round_result') return;

    const appealsMap = state.appeals || {};
    const openAppeals = Object.values(appealsMap).filter((a) => a.status === 'open');
    if (openAppeals.length === 0) return;

    const validVoterIds = new Set(players.map((p) => p.uid));
    let anyResolved = false;
    let anyApproved = false;
    const nextAppeals: Record<string, CellAppeal> = { ...appealsMap };

    openAppeals.forEach((appeal) => {
      const voteEntries = Object.entries(appeal.votes || {}).filter(([voterId]) =>
        validVoterIds.has(voterId)
      );
      const yesCount = voteEntries.filter(([, val]) => val === true).length;
      const noCount = voteEntries.filter(([, val]) => val === false).length;
      const canStillPass = players.length - noCount >= majorityNeeded;

      if (yesCount >= majorityNeeded) {
        nextAppeals[appeal.id] = { ...appeal, status: 'approved' };
        anyResolved = true;
        anyApproved = true;
      } else if (!canStillPass) {
        nextAppeals[appeal.id] = { ...appeal, status: 'rejected' };
        anyResolved = true;
      }
    });

    if (!anyResolved) return;

    const commitResolution = () => {
      const latest = stateRef.current;
      if (latest.phase !== 'round_result') return;
      const recalculated = recalculateRoundWithAppeals(
        latest,
        nextAppeals,
        activePlayersRef.current,
        uniqueWordPoints,
        duplicateWordPoints,
        emptyWordPenalty,
        activeCategories
      );
      if (anyApproved) {
        sound.correct(2);
      }
      updateGameState({
        ...latest,
        appeals: nextAppeals,
        roundResults: recalculated.roundResults,
        roundTotals: recalculated.roundTotals,
        scores: recalculated.scores,
      });
    };

    if (isHost) {
      commitResolution();
      return;
    }

    const fallbackTimer = setTimeout(commitResolution, 1200);
    return () => clearTimeout(fallbackTimer);
  }, [state.phase, state.appeals, players.length, majorityNeeded, isHost, uniqueWordPoints, duplicateWordPoints]);

  // İtiraz oylama süresi tanımlıysa süresi dolan açık itirazları host otomatik sonuçlandırır
  useEffect(() => {
    if (!isHost || appealVoteDurationSec <= 0 || state.phase !== 'round_result') return;
    const openAppeals = Object.values(state.appeals || {}).filter(
      (a) => a.status === 'open' && typeof a.openedAt === 'number' && a.openedAt > 0
    );
    if (openAppeals.length === 0) return;

    const earliestEnd = Math.min(
      ...openAppeals.map((a) => (a.openedAt || 0) + appealVoteDurationSec * 1000)
    );
    const waitMs = Math.max(50, earliestEnd - Date.now());

    const timer = setTimeout(() => {
      const latest = stateRef.current;
      if (latest.phase !== 'round_result') return;
      const now = Date.now();
      const nextAppeals: Record<string, CellAppeal> = { ...(latest.appeals || {}) };
      let changed = false;
      Object.values(nextAppeals).forEach((appeal) => {
        if (
          appeal.status === 'open' &&
          typeof appeal.openedAt === 'number' &&
          now - appeal.openedAt >= appealVoteDurationSec * 1000 - 100
        ) {
          const votes = Object.values(appeal.votes || {});
          const yes = votes.filter((v) => v === true).length;
          const no = votes.filter((v) => v === false).length;
          nextAppeals[appeal.id] = {
            ...appeal,
            status: yes > no ? 'approved' : 'rejected',
          };
          changed = true;
        }
      });
      if (!changed) return;
      const recalculated = recalculateRoundWithAppeals(
        latest,
        nextAppeals,
        activePlayersRef.current,
        uniqueWordPoints,
        duplicateWordPoints,
        emptyWordPenalty,
        activeCategories
      );
      void updateGameState({
        ...latest,
        appeals: nextAppeals,
        roundResults: recalculated.roundResults,
        roundTotals: recalculated.roundTotals,
        scores: recalculated.scores,
      });
    }, waitMs);

    return () => clearTimeout(timer);
  }, [isHost, appealVoteDurationSec, state.phase, state.appeals, uniqueWordPoints, duplicateWordPoints]);

  function cleanDraft(raw: Record<CategoryKey, string>): Record<CategoryKey, string> {
    const out = { ...EMPTY_ANSWERS };
    CATEGORIES.forEach((c) => {
      out[c.key] = (raw[c.key] || '').trim().slice(0, 40);
    });
    return out;
  }

  async function handleStartGame(overrideRounds?: number, overrideDuration?: number) {
    if (!isHost || !runtime.hasPlayableMode || !activeModeId) return;

    const rounds = roundsOpt
      ? roundsOpt.resolve(overrideRounds ?? selectedRounds)
      : overrideRounds ?? selectedRounds;
    const duration =
      effectiveMode === 'blitz'
        ? blitzDurationSec
        : durationOpt
        ? durationOpt.resolve(overrideDuration ?? selectedDuration)
        : overrideDuration ?? selectedDuration;
    const { letter, nextUsed } = pickNextLetter([]);

    const initialScores: Record<string, number> = {};
    players.forEach((p) => {
      initialScores[p.uid] = 0;
    });

    autoSubmitKeyRef.current = '';
    evalTriggeredKeyRef.current = '';

    await updateGameState({
      phase: 'spinning',
      mode: effectiveMode,
      activeCategoryKeys: configCategories.map((c) => c.key),
      totalRounds: rounds,
      currentRound: 1,
      roundDuration: duration,
      currentLetter: letter,
      usedLetters: nextUsed,
      spinStartedAt: Date.now(),
      roundEndsAt: 0,
      hurryBy: null,
      submissions: {},
      roundResults: {},
      roundTotals: {},
      baseScores: initialScores,
      scores: initialScores,
      appeals: {},
      judgeMode: 'ai',
      tiedPlayerIds: [],
      configSnapshot: buildGameSnapshot('isim-sehir', effectiveMode),
    });
  }

  async function handleSubmitAnswers(e: React.FormEvent) {
    e.preventDefault();
    if (state.phase !== 'writing' || !amIActive || hasSubmitted) return;

    sound.select();
    const cleaned = cleanDraft(draft);
    autoSubmitKeyRef.current = `${state.spinStartedAt}-${state.currentRound}`;

    await patchGameState(`submissions.${uid}`, cleaned);

    // Tüm aktif alanları doğru harfle bitiren ilk oyuncu kalan süreyi erken bitiş geri sayımına çeker
    const allFieldsValidStart = activeCategories.every((c) =>
      startsWithLetterTr(cleaned[c.key], state.currentLetter, c.key === 'unlu')
    );
    const otherPending = activePlayers.some(
      (p) => p.uid !== uid && !state.submissions?.[p.uid]
    );
    const hurryMs = hurryCountdownSec * 1000;
    const remainingMs = state.roundEndsAt - Date.now();
    if (allFieldsValidStart && otherPending && !state.hurryBy && remainingMs > hurryMs + 500) {
      const myName = players.find((p) => p.uid === uid)?.name || 'Oyuncu';
      await patchGameState('hurryBy', myName);
      await patchGameState('roundEndsAt', Date.now() + hurryMs);
    }
  }

  async function handleEvaluateRound(forceRetry = false) {
    if (!isHost) return;
    const latest = stateRef.current;
    if (!forceRetry && latest.phase !== 'writing') return;
    if (forceRetry && latest.phase !== 'evaluating') return;

    evalAbortRef.current?.abort();
    const controller = new AbortController();
    evalAbortRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 22000);

    if (!forceRetry) {
      await updateGameState({
        ...latest,
        phase: 'evaluating',
      });
    }

    const letter = latest.currentLetter;
    const participants = activePlayersRef.current;

    type Preliminary = {
      id: string;
      uid: string;
      cat: CategoryKey;
      answer: string;
      preValid: boolean;
      reason: string;
      normalizedKey: string;
    };

    const prelimList: Preliminary[] = [];
    const toVerify: Array<{ id: string; category: string; answer: string }> = [];

    participants.forEach((p) => {
      const sub = latest.submissions?.[p.uid] || EMPTY_ANSWERS;
      activeCategories.forEach((c) => {
        const answer = (sub[c.key] || '').trim();
        const id = `${p.uid}__${c.key}`;

        if (!answer) {
          prelimList.push({
            id,
            uid: p.uid,
            cat: c.key,
            answer: '',
            preValid: false,
            reason: 'Boş bırakıldı',
            normalizedKey: '',
          });
        } else if (!startsWithLetterTr(answer, letter, c.key === 'unlu')) {
          prelimList.push({
            id,
            uid: p.uid,
            cat: c.key,
            answer,
            preValid: false,
            reason: `'${letter}' ile başlamıyor`,
            normalizedKey: normalizeTr(answer),
          });
        } else {
          prelimList.push({
            id,
            uid: p.uid,
            cat: c.key,
            answer,
            preValid: true,
            reason: 'Geçerli',
            normalizedKey: normalizeTr(answer),
          });
          toVerify.push({ id, category: c.label, answer });
        }
      });
    });

    let judgeMode: 'ai' | 'fallback' = 'ai';
    const aiMap = new Map<string, { valid: boolean; normalizedKey: string; reason: string }>();

    if (toVerify.length > 0) {
      try {
        const headers = await getApiAuthHeaders();
        const res = await fetch('/api/evaluate-isim-sehir', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            letter,
            entries: toVerify,
            persona: resolveEffectiveSummaryPersona(appConfig.room.matchSummaryTone),
          }),
          signal: controller.signal,
        });

        if (!res.ok) throw new Error('Judge HTTP error');
        const data = (await res.json()) as {
          results?: Array<{
            id: string;
            valid: boolean;
            normalizedKey?: string;
            reason?: string;
          }>;
        };

        if (!Array.isArray(data.results)) throw new Error('Invalid judge payload');
        data.results.forEach((r) => {
          aiMap.set(r.id, {
            valid: Boolean(r.valid),
            normalizedKey: r.normalizedKey ? normalizeTr(r.normalizedKey) : '',
            reason: r.reason || (r.valid ? 'Geçerli' : 'Geçersiz'),
          });
        });
      } catch {
        judgeMode = 'fallback';
      } finally {
        clearTimeout(timeoutId);
      }
    } else {
      clearTimeout(timeoutId);
    }

    if (!mountedRef.current || controller.signal.aborted) return;

    const missingAiVerdict = toVerify.some((item) => !aiMap.has(item.id));
    if (missingAiVerdict && judgeMode === 'ai') {
      judgeMode = 'fallback';
    }

    const judged = prelimList.map((item) => {
      if (!item.preValid) {
        return { ...item, valid: false };
      }
      const aiVerdict = aiMap.get(item.id);
      if (aiVerdict) {
        return {
          ...item,
          valid: aiVerdict.valid,
          normalizedKey: aiVerdict.normalizedKey || item.normalizedKey,
          reason: aiVerdict.reason,
        };
      }
      return {
        ...item,
        valid: true,
        reason: 'Harf doğrulandı (yedek)',
      };
    });

    const keyCountsByCat: Record<CategoryKey, Record<string, number>> = {
      isim: {},
      sehir: {},
      hayvan: {},
      bitki: {},
      esya: {},
      unlu: {},
    };

    judged.forEach((item) => {
      if (item.valid && item.normalizedKey) {
        const bucket = keyCountsByCat[item.cat];
        bucket[item.normalizedKey] = (bucket[item.normalizedKey] || 0) + 1;
      }
    });

    const roundResults: Record<string, Record<CategoryKey, CellResult>> = {};
    const roundTotals: Record<string, number> = {};
    const baseScores: Record<string, number> = { ...latest.scores };
    const nextScores: Record<string, number> = { ...latest.scores };

    participants.forEach((p) => {
      roundResults[p.uid] = {} as Record<CategoryKey, CellResult>;
      roundTotals[p.uid] = 0;
    });

    judged.forEach((item) => {
      const dupCount =
        item.valid && item.normalizedKey
          ? keyCountsByCat[item.cat][item.normalizedKey] || 0
          : 0;
      const isDuplicate = item.valid && dupCount > 1;
      const points = !item.valid
        ? emptyWordPenalty > 0
          ? -emptyWordPenalty
          : 0
        : isDuplicate
        ? duplicateWordPoints
        : uniqueWordPoints;

      roundResults[item.uid][item.cat] = {
        answer: item.answer,
        valid: item.valid,
        points,
        reason: isDuplicate ? 'Aynı cevap (yarı puan)' : item.reason,
        isDuplicate,
        normalizedKey: item.normalizedKey,
      };
      roundTotals[item.uid] = (roundTotals[item.uid] || 0) + points;
    });

    participants.forEach((p) => {
      nextScores[p.uid] = Math.max(0, (baseScores[p.uid] || 0) + (roundTotals[p.uid] || 0));
    });

    await updateGameState({
      ...latest,
      phase: 'round_result',
      roundResults,
      roundTotals,
      baseScores,
      scores: nextScores,
      appeals: {},
      judgeMode,
    });
  }

  async function handleOpenAppeal(targetUid: string, category: CategoryKey) {
    if (state.phase !== 'round_result' || !amIVoter) return;
    const cell = state.roundResults?.[targetUid]?.[category];
    if (!cell || !cell.answer.trim()) return;

    const appealId = `${targetUid}__${category}`;
    if (state.appeals?.[appealId]) return;

    sound.select();
    const myName = players.find((p) => p.uid === uid)?.name || 'Oyuncu';
    const proposedValid = !cell.valid;

    const newAppeal: CellAppeal = {
      id: appealId,
      targetUid,
      category,
      proposedValid,
      openedBy: uid,
      openedByName: myName,
      openedAt: Date.now(),
      votes: { [uid]: true },
      status: majorityNeeded <= 1 ? 'approved' : 'open',
    };

    if (majorityNeeded <= 1) {
      const nextAppeals = { ...(state.appeals || {}), [appealId]: newAppeal };
      const recalculated = recalculateRoundWithAppeals(
        state,
        nextAppeals,
        activePlayers,
        uniqueWordPoints,
        duplicateWordPoints,
        emptyWordPenalty,
        activeCategories
      );
      sound.correct(2);
      await updateGameState({
        ...state,
        appeals: nextAppeals,
        roundResults: recalculated.roundResults,
        roundTotals: recalculated.roundTotals,
        scores: recalculated.scores,
      });
      return;
    }

    await patchGameState(`appeals.${appealId}`, newAppeal);
  }

  async function handleVoteAppeal(appealId: string, vote: boolean) {
    if (state.phase !== 'round_result' || !amIVoter) return;
    const appeal = state.appeals?.[appealId];
    if (!appeal || appeal.status !== 'open') return;
    if (appeal.votes?.[uid] === vote) return;

    sound.select();
    await patchGameState(`appeals.${appealId}.votes.${uid}`, vote);
  }

  async function handleNextRound() {
    if (!isHost || state.phase !== 'round_result' || nextBusyRef.current) return;
    nextBusyRef.current = true;

    try {
      if (state.currentRound >= state.totalRounds || activePlayers.length < 2) {
        const maxScore =
          activePlayers.length > 0
            ? Math.max(...activePlayers.map((p) => state.scores?.[p.uid] || 0))
            : 0;
        const leaders = activePlayers.filter((p) => (state.scores?.[p.uid] || 0) === maxScore);

        if (leaders.length > 1 && maxScore > 0) {
          sound.tieBreaker();
          const { letter, nextUsed } = pickNextLetter(state.usedLetters || []);
          autoSubmitKeyRef.current = '';
          evalTriggeredKeyRef.current = '';

          await updateGameState({
            ...state,
            phase: 'spinning',
            currentRound: state.currentRound + 1,
            currentLetter: letter,
            usedLetters: nextUsed,
            spinStartedAt: Date.now(),
            roundEndsAt: 0,
            hurryBy: null,
            submissions: {},
            roundResults: {},
            roundTotals: {},
            baseScores: { ...state.scores },
            appeals: {},
            tiedPlayerIds: leaders.map((l) => l.uid),
          });
          return;
        }

        await updateGameState({
          ...state,
          phase: 'finished',
        });
        return;
      }

      const promotedIds = promoteWaitingSpectators
        ? await promoteWaitingSpectators()
        : [];
      const nextScores = { ...state.scores };
      promotedIds.forEach((pid) => {
        if (nextScores[pid] === undefined) nextScores[pid] = 0;
      });

      const { letter, nextUsed } = pickNextLetter(state.usedLetters || []);
      autoSubmitKeyRef.current = '';
      evalTriggeredKeyRef.current = '';

      await updateGameState({
        ...state,
        phase: 'spinning',
        currentRound: state.currentRound + 1,
        currentLetter: letter,
        usedLetters: nextUsed,
        spinStartedAt: Date.now(),
        roundEndsAt: 0,
        hurryBy: null,
        submissions: {},
        roundResults: {},
        roundTotals: {},
        scores: nextScores,
        baseScores: { ...nextScores },
        appeals: {},
        tiedPlayerIds: [],
      });
    } catch {
      nextBusyRef.current = false;
    }
  }

  const sortedPlayers = [...players].sort(
    (a, b) => (state.scores?.[b.uid] || 0) - (state.scores?.[a.uid] || 0)
  );

  const TopStatusBar = (
    <div className="flex items-center justify-between pb-3.5 mb-5 border-b border-zinc-200 dark:border-zinc-800/90">
      <div className="flex items-center gap-2">
        <AnimatedScoreBadge score={state.scores?.[uid] || 0} accent="amber" />
        <span className="px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 font-bold text-xs">
          {isTieBreaker ? '🔥 Uzatma' : `Tur ${state.currentRound} / ${state.totalRounds}`}
        </span>
      </div>
      <button
        onClick={toggleMute}
        className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200 transition cursor-pointer"
      >
        {muted ? '🔇 Ses Kapalı' : '🔊 Ses Açık'}
      </button>
    </div>
  );

  // --- EKRAN 1: KURULUM (CANLI İZLENEBİLİR) ---
  if (state.phase === 'setup') {
    const roundsEditable = isHost && (roundsOpt?.allowHostOverride ?? true);
    const durationEditable = isHost && (durationOpt?.allowHostOverride ?? true);
    const availableRounds = roundsOpt?.options ?? [3, 5, 10, 15];
    const availableDurations = durationOpt?.options ?? [45, 60, 90];

    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Klasik Kelime Yarışı
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
              📝 İsim Şehir
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!isHost && (
              <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-900 dark:text-amber-300 border border-amber-400/35">
                👀 Canlı İzleme
              </span>
            )}
            <button
              onClick={toggleMute}
              className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              {muted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>

        {!runtime.hasPlayableMode && (
          <ModeMaintenanceBanner message={runtime.maintenanceBannerMessage} />
        )}

        {runtime.visibleModes.length > 0 && (
          <SetupModeSelector
            modes={runtime.visibleModes}
            selectedModeId={activeModeId}
            isHost={isHost}
            accent="amber"
            onSelect={(id) => {
              sound.select();
              void patchGameState('mode', id);
            }}
          />
        )}

        <div className="space-y-5">
          <p className="text-zinc-700 dark:text-zinc-300 text-sm font-medium">
            Her turda çarktan <b>Ğ hariç</b> bir Türkçe harf gelir. {activeCategories.length} alanı en hızlı ve özgün şekilde doldur! Benzersiz doğru cevap <b>+{uniqueWordPoints}</b>, aynı doğru cevap <b>+{duplicateWordPoints}</b> puan getirir
            {emptyWordPenalty > 0 ? `, boş/geçersiz cevap -${emptyWordPenalty} puan düşer.` : '.'}
          </p>

          {/* AKTİF KATEGORİLER ÖZETİ */}
          <div className="flex flex-wrap gap-1.5">
            {activeCategories.map((c) => (
              <span
                key={c.key}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-[#27272a] border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-700 dark:text-zinc-200"
              >
                <span>{c.icon}</span>
                <span>{c.label}</span>
              </span>
            ))}
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Tur Sayısı
              </label>
              {!(roundsOpt?.allowHostOverride ?? true) && <LockedOptionBadge />}
            </div>
            <div className="flex flex-wrap gap-2">
              {availableRounds.map((rnd) => {
                const active = selectedRounds === rnd;
                return (
                  <button
                    key={rnd}
                    type="button"
                    disabled={!roundsEditable}
                    onClick={() => {
                      if (!roundsEditable) return;
                      sound.select();
                      void patchGameState('totalRounds', rnd);
                    }}
                    className={`flex-1 min-w-[76px] py-2.5 px-3 rounded-full font-extrabold text-sm border transition ${
                      roundsEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      active
                        ? 'bg-amber-500 border-amber-600 text-zinc-950 shadow-[0_3px_0_#9a3412]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    {rnd} Tur
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Tur Süresi
              </label>
              {effectiveMode === 'blitz' ? (
                <LockedOptionBadge text={`Hızlı Tur (${blitzDurationSec} sn)`} />
              ) : !(durationOpt?.allowHostOverride ?? true) ? (
                <LockedOptionBadge />
              ) : null}
            </div>
            {effectiveMode === 'blitz' ? (
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/12 border border-amber-300/70 dark:border-amber-500/35 text-xs font-bold text-amber-900 dark:text-amber-200">
                ⚡ Hızlı Tur aktif: Yazma süresi <b>{blitzDurationSec} sn</b>, erken bitiş geri sayımı <b>{hurryCountdownSec} sn</b>!
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {availableDurations.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={!durationEditable}
                    onClick={() => {
                      if (!durationEditable) return;
                      sound.select();
                      void patchGameState('roundDuration', sec);
                    }}
                    className={`flex-1 min-w-[82px] py-2.5 px-3 rounded-full font-extrabold text-sm border transition ${
                      durationEditable ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      selectedDuration === sec
                        ? 'bg-amber-500 border-amber-600 text-zinc-950 shadow-[0_3px_0_#9a3412]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    ⏱ {sec} sn
                  </button>
                ))}
              </div>
            )}
          </div>

          {isHost ? (
            <button
              onClick={() => handleStartGame()}
              disabled={!runtime.hasPlayableMode}
              className="w-full py-3.5 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-zinc-950 shadow-[0_4px_0_#9a3412] bento-press transition cursor-pointer"
            >
              Harf Çarkını Çevir ve Başla →
            </button>
          ) : (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/35 text-center text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200 animate-pulse">
              👀 Host ayarları seçiyor — birazdan başlıyor...
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 2: 3D SLOT MAKİNESİ HARF ÇARKI ---
  if (state.phase === 'spinning') {
    const len = TURKISH_LETTERS.length;
    const prevChar = TURKISH_LETTERS[(slotIndex - 1 + len) % len];
    const currChar = TURKISH_LETTERS[slotIndex % len];
    const nextChar = TURKISH_LETTERS[(slotIndex + 1) % len];

    return (
      <div className="space-y-6 py-4 text-center animate-fade-in-up">
        {TopStatusBar}

        <div className="space-y-1.5">
          <span className="text-xs font-extrabold uppercase tracking-widest text-amber-700 dark:text-amber-400">
            {isTieBreaker
              ? '🔥 Uzatma Turu Harfi Seçiliyor'
              : `Tur ${state.currentRound} / ${state.totalRounds} — Harf Çarkı`}
          </span>
          <h3 className="text-2xl font-black text-zinc-900 dark:text-white">
            {spinLanded ? 'Harf Kilitlendi, Hazır Ol!' : 'Harf Çarkı Dönüyor...'}
          </h3>
        </div>

        {/* SLOT PENCERESİ */}
        <div className="flex items-center justify-center gap-3 py-2">
          <span
            className={`text-xl font-black transition-transform duration-200 select-none ${
              spinLanded ? 'text-amber-500 scale-125' : 'text-zinc-400 dark:text-zinc-600'
            }`}
          >
            ▶
          </span>

          <div
            className={`relative w-40 h-52 rounded-3xl border-4 overflow-hidden select-none transition-all duration-300 ${
              spinLanded
                ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-orange-400 border-amber-500 scale-105 shadow-[0_0_45px_rgba(245,158,11,0.55)]'
                : 'bg-zinc-100 dark:bg-[#141418] border-amber-500/50 shadow-inner'
            }`}
          >
            {!spinLanded && (
              <>
                <div className="pointer-events-none absolute inset-x-0 top-0 h-14 z-10 bg-gradient-to-b from-zinc-100 dark:from-[#141418] to-transparent" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 z-10 bg-gradient-to-t from-zinc-100 dark:from-[#141418] to-transparent" />
              </>
            )}

            <div
              className={`pointer-events-none absolute inset-x-2 top-1/2 -translate-y-1/2 h-24 rounded-2xl border-2 z-10 transition-colors ${
                spinLanded
                  ? 'border-zinc-950/20 bg-white/25'
                  : 'border-amber-500/35 bg-amber-500/5'
              }`}
            />

            <div
              key={spinStepKey}
              className={`h-full flex flex-col items-center justify-center gap-1 ${
                spinLanded ? 'animate-pop-in' : 'animate-slot-roll'
              }`}
            >
              <span
                className={`font-display text-3xl font-extrabold leading-none ${
                  spinLanded ? 'text-zinc-950/25' : 'text-zinc-400 dark:text-zinc-600'
                }`}
              >
                {prevChar}
              </span>
              <span
                className={`font-display text-7xl font-black leading-none py-2 ${
                  spinLanded
                    ? 'text-zinc-950 drop-shadow-sm'
                    : 'text-amber-600 dark:text-amber-300'
                }`}
              >
                {currChar}
              </span>
              <span
                className={`font-display text-3xl font-extrabold leading-none ${
                  spinLanded ? 'text-zinc-950/25' : 'text-zinc-400 dark:text-zinc-600'
                }`}
              >
                {nextChar}
              </span>
            </div>
          </div>

          <span
            className={`text-xl font-black transition-transform duration-200 select-none ${
              spinLanded ? 'text-amber-500 scale-125' : 'text-zinc-400 dark:text-zinc-600'
            }`}
          >
            ◀
          </span>
        </div>

        <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
          {spinLanded
            ? `"${state.currentLetter}" harfiyle ${activeCategories.length} alanı dolduracaksın!`
            : 'Türkçe harfler dönüyor (Ğ hariç)...'}
        </p>
      </div>
    );
  }

  // --- EKRAN 3: YAZMA FAZI ---
  if (state.phase === 'writing') {
    const progressPct = Math.min(100, (timeLeft / state.roundDuration) * 100);

    return (
      <div className="space-y-5 animate-fade-in-up">
        {TopStatusBar}

        {state.hurryBy && (
          <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-400/70 text-rose-900 dark:text-rose-200 text-xs sm:text-sm font-extrabold animate-pop-in">
            ⚡ {state.hurryBy} tüm alanları bitirdi — son saniyeler!
          </div>
        )}

        <div className="flex items-center justify-between gap-4 p-4 rounded-3xl bg-amber-100 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/40">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-amber-500 text-zinc-950 font-display flex items-center justify-center text-3xl font-black shadow-[0_3px_0_#9a3412]">
              {state.currentLetter}
            </div>
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                Bu Turun Harfi
              </div>
              <div className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
                "{state.currentLetter}" ile başlayan kelimeler yaz ({filledCount}/{activeCategories.length})
              </div>
            </div>
          </div>

          <span
            className={`font-mono font-black text-base px-3.5 py-1.5 rounded-full border ${
              timeLeft <= 10
                ? 'bg-rose-100 dark:bg-rose-500/25 text-rose-700 dark:text-rose-200 border-rose-400 animate-pulse'
                : 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white border-amber-300 dark:border-zinc-700'
            }`}
          >
            ⏱ {timeLeft}s
          </span>
        </div>

        <div className="w-full h-2.5 bg-zinc-200 dark:bg-[#27272a] rounded-full overflow-hidden p-0.5">
          <div
            className={`h-full rounded-full transition-all duration-300 ease-linear ${
              timeLeft <= 10 ? 'bg-rose-500' : 'bg-gradient-to-r from-amber-500 to-orange-500'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {amIActive ? (
          <form onSubmit={handleSubmitAnswers} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeCategories.map((cat) => {
                const val = draft[cat.key];
                const wrongStart =
                  val.trim().length > 0 && !startsWithLetterTr(val, state.currentLetter);

                return (
                  <div key={cat.key} className="space-y-1">
                    <label className="flex items-center justify-between text-xs font-extrabold text-zinc-700 dark:text-zinc-300 px-1">
                      <span>
                        {cat.icon} {cat.label}
                      </span>
                      {wrongStart && (
                        <span className="text-[10px] text-rose-600 dark:text-rose-400">
                          "{state.currentLetter}" ile başlamalı!
                        </span>
                      )}
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      disabled={hasSubmitted}
                      value={val}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, [cat.key]: e.target.value }))
                      }
                      placeholder={`${state.currentLetter}... (${cat.label})`}
                      className={`w-full px-4 py-3 rounded-2xl border text-sm font-bold text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none transition disabled:opacity-55 ${
                        wrongStart
                          ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-400 focus:border-rose-500'
                          : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 focus:border-amber-500'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            {hasSubmitted ? (
              <div className="p-4 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-400/60 text-emerald-900 dark:text-emerald-200 text-center text-sm font-extrabold">
                ✓ Cevapların gönderildi! Diğer oyuncular bekleniyor...
              </div>
            ) : (
              <button
                type="submit"
                className="w-full py-3.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#9a3412] bento-press transition cursor-pointer"
              >
                {filledCount === activeCategories.length
                  ? `⚡ Bitirdim! Gönder & Süreyi ${hurryCountdownSec}sn’ye Çek`
                  : `Cevapları Gönder (${filledCount}/${activeCategories.length} dolu)`}
              </button>
            )}
          </form>
        ) : (
          <div className="py-8 text-center space-y-2 bg-zinc-100 dark:bg-[#27272a]/50 rounded-3xl border border-zinc-200 dark:border-zinc-800">
            <div className="text-3xl">🍿</div>
            <p className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
              Uzatma turunu izliyorsun — liderler kelimelerini yazıyor...
            </p>
          </div>
        )}

        <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800/90 flex flex-wrap gap-2">
          {activePlayers.map((p) => {
            const done = Boolean(state.submissions?.[p.uid]);
            return (
              <span
                key={p.uid}
                className={`text-xs font-bold px-3 py-1 rounded-full border ${
                  done
                    ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-400 text-emerald-800 dark:text-emerald-300'
                    : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {done ? '✓' : '✍️'} {p.name}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  // --- EKRAN 4: AI HAKEM KONTROL EDİYOR ---
  if (state.phase === 'evaluating') {
    return (
      <div className="space-y-4">
        {TopStatusBar}
        <SmartAILoading
          icon="⚖️"
          accent="amber"
          title={`"${state.currentLetter}" Harfi Cevapları Kontrol Ediliyor...`}
          tips={JUDGE_TIPS}
        />
        {isHost && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => void handleEvaluateRound(true)}
              className="px-4 py-2 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-extrabold transition cursor-pointer"
            >
              🔄 Değerlendirmeyi Yeniden Başlat
            </button>
          </div>
        )}
      </div>
    );
  }

  // --- EKRAN 5: TUR SONUCU TABLOSU + İTİRAZ OYLAMASI ---
  if (state.phase === 'round_result') {
    const allAppeals = Object.values(state.appeals || {});
    const openAppeals = allAppeals.filter((a) => a.status === 'open');
    const validVoterSet = new Set(players.map((p) => p.uid));

    return (
      <div className="space-y-5 animate-pop-in">
        {TopStatusBar}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xl font-black text-zinc-900 dark:text-white">
              "{state.currentLetter}" Harfi Sonuçları
            </h3>
            <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              Benzersiz: +{uniqueWordPoints} • Aynı: +{duplicateWordPoints}
              {emptyWordPenalty > 0 ? ` • Boş/Geçersiz: -${emptyWordPenalty}` : ''} • Hatalı karara hücreden <b>⚖️ İtiraz</b> açabilirsin
              {state.judgeMode === 'fallback' ? ' (Yedek kontrol)' : ''}
            </p>
          </div>
        </div>

        {/* CANLI İTİRAZ OYLAMA KARTLARI */}
        {openAppeals.length > 0 && (
          <div className="space-y-2.5">
            {openAppeals.map((appeal) => {
              const targetPlayer = players.find((p) => p.uid === appeal.targetUid);
              const catMeta = CATEGORIES.find((c) => c.key === appeal.category);
              const cell = state.roundResults?.[appeal.targetUid]?.[appeal.category];
              const myVote = appeal.votes?.[uid];
              const activeVoteEntries = Object.entries(appeal.votes || {}).filter(([vId]) =>
                validVoterSet.has(vId)
              );
              const yesCount = activeVoteEntries.filter(([, v]) => v === true).length;
              const noCount = activeVoteEntries.filter(([, v]) => v === false).length;

              return (
                <div
                  key={appeal.id}
                  className="p-3.5 rounded-2xl bg-indigo-500/12 dark:bg-indigo-500/15 border border-indigo-400/50 space-y-2.5 animate-pop-in"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-bold text-zinc-900 dark:text-white">
                      ⚖️ <span className="text-indigo-700 dark:text-indigo-300">{appeal.openedByName}</span> itiraz etti:{' '}
                      <span>
                        {targetPlayer?.name} ({catMeta?.icon} {catMeta?.label}:{' '}
                        <b className="underline">"{cell?.answer}"</b>)
                      </span>{' '}
                      →{' '}
                      <span
                        className={
                          appeal.proposedValid
                            ? 'text-emerald-700 dark:text-emerald-300 font-black'
                            : 'text-rose-700 dark:text-rose-300 font-black'
                        }
                      >
                        {appeal.proposedValid ? 'Geçerli sayılsın mı?' : 'Geçersiz sayılsın mı?'}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono font-extrabold px-2 py-0.5 rounded-full bg-white/80 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300">
                      Çoğunluk: {yesCount}/{majorityNeeded}
                    </span>
                  </div>

                  {amIVoter && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleVoteAppeal(appeal.id, true)}
                        className={`flex-1 py-2 px-3 rounded-full text-xs font-extrabold border transition cursor-pointer ${
                          myVote === true
                            ? 'bg-emerald-500 border-emerald-600 text-zinc-950 shadow-sm'
                            : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-emerald-500'
                        }`}
                      >
                        👍 Evet ({yesCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVoteAppeal(appeal.id, false)}
                        className={`flex-1 py-2 px-3 rounded-full text-xs font-extrabold border transition cursor-pointer ${
                          myVote === false
                            ? 'bg-rose-500 border-rose-600 text-white shadow-sm'
                            : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-rose-500'
                        }`}
                      >
                        👎 Hayır ({noCount})
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-zinc-100 dark:bg-[#27272a] border-b border-zinc-200 dark:border-zinc-700">
                <th className="p-3 font-extrabold text-zinc-700 dark:text-zinc-300">Oyuncu</th>
                {activeCategories.map((c) => (
                  <th key={c.key} className="p-3 font-extrabold text-zinc-700 dark:text-zinc-300">
                    {c.icon} {c.label}
                  </th>
                ))}
                <th className="p-3 font-extrabold text-right text-amber-800 dark:text-amber-300">
                  Tur
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {activePlayers.map((p) => {
                const row = state.roundResults?.[p.uid];
                return (
                  <tr key={p.uid} className="bg-white dark:bg-zinc-900/50">
                    <td className="p-3 font-extrabold text-zinc-900 dark:text-white whitespace-nowrap">
                      {p.avatar ? `${p.avatar} ` : ''}
                      {p.name}
                    </td>
                    {activeCategories.map((c) => {
                      const cell = row?.[c.key];
                      const appealId = `${p.uid}__${c.key}`;
                      const appeal = state.appeals?.[appealId];
                      const canAppeal = Boolean(
                        amIVoter && cell && cell.answer.trim().length > 0 && !appeal
                      );

                      const badgeClass =
                        cell?.valid && !cell.isDuplicate
                          ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                          : cell?.valid && cell.isDuplicate
                          ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                          : 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300';
                      const cellPts = cell?.points ?? 0;

                      return (
                        <td key={c.key} className="p-3 align-top min-w-[125px]">
                          <div className="font-bold text-zinc-900 dark:text-zinc-100">
                            {cell?.answer || '—'}
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono font-black text-[10px] ${badgeClass}`}
                            >
                              {cellPts >= 0 ? `+${cellPts}` : cellPts}
                            </span>
                            {cell && (cell.points < uniqueWordPoints || cell.overriddenByVote) && (
                              <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                                {cell.reason}
                              </span>
                            )}
                          </div>

                          {canAppeal && (
                            <button
                              type="button"
                              onClick={() => handleOpenAppeal(p.uid, c.key)}
                              title={
                                cell?.valid
                                  ? 'Bu cevabın geçersiz sayılması için oylama başlat'
                                  : 'Bu cevabın geçerli sayılması için oylama başlat'
                              }
                              className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-indigo-500/15 border border-zinc-300 dark:border-zinc-700 hover:border-indigo-400 text-[10px] font-bold text-zinc-600 dark:text-zinc-300 hover:text-indigo-700 dark:hover:text-indigo-300 transition cursor-pointer"
                            >
                              ⚖️ İtiraz
                            </button>
                          )}

                          {appeal && (
                            <div className="mt-1.5">
                              {appeal.status === 'open' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-bold text-[10px] animate-pulse">
                                  ⚖️ Oylanıyor...
                                </span>
                              )}
                              {appeal.status === 'approved' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                                  ✓ Oybirliği/Çoğunlukla Değişti
                                </span>
                              )}
                              {appeal.status === 'rejected' && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-bold text-[10px]">
                                  ✕ İtiraz Reddedildi
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td className="p-3 text-right font-mono font-black text-amber-700 dark:text-amber-300 whitespace-nowrap">
                      +{state.roundTotals?.[p.uid] || 0}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#09090b]/70 border border-zinc-200 dark:border-zinc-800 flex flex-wrap gap-2">
          {sortedPlayers.map((p, idx) => (
            <div
              key={p.uid}
              className="px-3 py-1.5 rounded-full bg-white dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700 text-xs flex items-center gap-2"
            >
              <span className="text-zinc-500 dark:text-zinc-400 font-bold">#{idx + 1}</span>
              <span className="font-bold text-zinc-900 dark:text-white">
                {p.avatar ? `${p.avatar} ` : ''}
                {p.name}
              </span>
              <span className="font-mono font-black text-amber-700 dark:text-amber-300">
                {state.scores?.[p.uid] || 0}
              </span>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3">
          {isHost ? (
            <>
              {openAppeals.length > 0 && (
                <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
                  ⚖️ Açık oylama var (istersen yine de geçebilirsin)
                </span>
              )}
              <button
                onClick={handleNextRound}
                className="px-6 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-sm shadow-[0_4px_0_#9a3412] bento-press transition cursor-pointer"
              >
                {state.currentRound >= state.totalRounds || activePlayers.length < 2
                  ? 'Sonuçları Kontrol Et →'
                  : 'Sonraki Harf →'}
              </button>
            </>
          ) : (
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Oda kurucusunun sonraki tura geçmesi bekleniyor...
            </p>
          )}
        </div>
      </div>
    );
  }

  // --- EKRAN 6: OYUN SONU PODYUMU ---
  return (
    <div className="space-y-6">
      <GamePodium
        subtitle={`📝 İsim Şehir (${state.totalRounds} Tur)`}
        players={players}
        scores={state.scores || {}}
        accent="amber"
      />

      {isMarathonActive ? (
        <p className="text-center text-xs font-bold text-amber-700 dark:text-amber-300 animate-pulse">
          🏆 Maraton puanları kaydediliyor...
        </p>
      ) : isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            onClick={() => handleStartGame(state.totalRounds, state.roundDuration)}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
          >
            Tekrar Oyna
          </button>
          <button
            onClick={() => updateGameState(DEFAULT_STATE as unknown as Record<string, unknown>)}
            className="py-3 px-4 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#9a3412] bento-press transition cursor-pointer"
          >
            Ayarları Değiştir
          </button>
          <button
            onClick={() => updateRoomStatus('LOBBY')}
            className="py-3 px-4 rounded-full bg-zinc-200 dark:bg-zinc-700 hover:bg-zinc-300 dark:hover:bg-zinc-600 text-zinc-900 dark:text-white font-display font-extrabold text-xs shadow-[0_4px_0_#a1a1aa] dark:shadow-[0_4px_0_#27272a] bento-press transition cursor-pointer"
          >
            Lobiye Dön
          </button>
        </div>
      ) : (
        <p className="text-center text-xs text-zinc-600 dark:text-zinc-400">
          Oda kurucusunun yeni hamlesi bekleniyor...
        </p>
      )}
    </div>
  );
}