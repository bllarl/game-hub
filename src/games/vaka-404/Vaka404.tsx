import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, runTransaction } from 'firebase/firestore';
import { syncedNow } from '../../core/clock';
import { getNumParam } from '../../core/configSchema';
import {
  LockedOptionBadge,
  ModeMaintenanceBanner,
  SetupModeSelector,
} from '../../core/components/GameSetupHelpers';
import { GamePodium } from '../../core/components/GameUI';
import { db } from '../../core/firebase';
import { sound } from '../../core/sound';
import type { GameComponentProps, GameOutcome, Player, Room } from '../../core/types';
import { useAppConfig, useGameRuntimeConfig } from '../../core/useAppConfig';
import { usePrivateSecret } from '../../core/usePrivateSecret';
import { BUILTIN_VAKA_CASES } from './cases';
import {
  fetchAllVakaCases,
  getPlayedVakaIds,
  markVakaAsPlayed,
} from './caseStore';
import {
  DEFAULT_VAKA_SCORING,
  distributeCaseEvidence,
  evaluateAllQuestionsConsensus,
  evaluateVakaSubmission,
  reassignOrphanedSlots,
} from './engine';
import type {
  FinalVotesMap,
  PinnedClueItem,
  Vaka404State,
  VakaCase,
  VakaClueCard,
  VakaDifficulty,
  VakaModeId,
  VakaPlayerSecret,
  VakaSecretSlotPayload,
} from './types';

type PlayingTab = 'files' | 'board' | 'final';

const ROOM_TTL_MS = 24 * 60 * 60 * 1000;

const DIFFICULTY_META: Record<
  'all' | VakaDifficulty,
  { label: string; short: string; badge: string }
> = {
  all: {
    label: 'Tümü',
    short: 'Tümü',
    badge: 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-200 border-zinc-400/35',
  },
  easy: {
    label: 'Kolay',
    short: 'Kolay',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  },
  medium: {
    label: 'Orta',
    short: 'Orta',
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
  },
  hard: {
    label: 'Zor',
    short: 'Zor',
    badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
  },
};

const RANK_STYLE: Record<
  'S' | 'A' | 'B' | 'C',
  { ring: string; bg: string; text: string; emoji: string }
> = {
  S: {
    ring: 'border-amber-400/70 shadow-[0_0_24px_-6px_rgba(245,158,11,0.5)]',
    bg: 'bg-gradient-to-br from-amber-500/20 via-yellow-500/10 to-orange-500/20',
    text: 'text-amber-700 dark:text-amber-300',
    emoji: '🕵️‍♂️',
  },
  A: {
    ring: 'border-emerald-400/60',
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-700 dark:text-emerald-300',
    emoji: '🎖️',
  },
  B: {
    ring: 'border-sky-400/60',
    bg: 'bg-sky-500/15',
    text: 'text-sky-700 dark:text-sky-300',
    emoji: '🔎',
  },
  C: {
    ring: 'border-zinc-400/50',
    bg: 'bg-zinc-500/15',
    text: 'text-zinc-700 dark:text-zinc-300',
    emoji: '📋',
  },
};

function nextRoomExpiryIso(): string {
  return new Date(Date.now() + ROOM_TTL_MS).toISOString();
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatMinutesLabel(sec: number): string {
  if (sec % 60 === 0) return `${Math.round(sec / 60)} dk`;
  return `${sec} sn`;
}

function normalizeDiffFilter(raw: unknown): 'all' | VakaDifficulty {
  if (raw === 'easy' || raw === 'medium' || raw === 'hard') return raw;
  return 'all';
}

function emptyVotes(): FinalVotesMap {
  return {
    culprit: {},
    evidence: {},
    motive: {},
  };
}

export function Vaka404({
  room,
  uid,
  isHost,
  showDraftModes,
  updateGameState,
  patchGameState,
  updateRoomStatus,
  writePlayerSecrets,
  clearPlayerSecrets,
}: GameComponentProps) {
  const { buildGameSnapshot } = useAppConfig();
  const runtime = useGameRuntimeConfig('vaka-404', room.gameState, { showDraftModes });
  const gameParams = runtime.params;

  const diffOpt = runtime.getOption<'all' | VakaDifficulty>('difficultyFilter');
  const timeOpt = runtime.getOption<number>('timeLimitSec');
  const hintsOpt = runtime.getOption<number>('maxHints');

  const defaultDiffFilter = normalizeDiffFilter(diffOpt?.defaultValue ?? 'all');
  const defaultTimeSec = timeOpt?.defaultValue ?? 600;
  const defaultMaxHints = hintsOpt?.defaultValue ?? 2;

  const scoringConfig = useMemo(
    () => ({
      culpritPoints: getNumParam(gameParams, 'culpritPoints', DEFAULT_VAKA_SCORING.culpritPoints),
      evidencePoints: getNumParam(gameParams, 'evidencePoints', DEFAULT_VAKA_SCORING.evidencePoints),
      motivePoints: getNumParam(gameParams, 'motivePoints', DEFAULT_VAKA_SCORING.motivePoints),
      timeBonusMax: getNumParam(gameParams, 'timeBonusMax', DEFAULT_VAKA_SCORING.timeBonusMax),
      hintPenalty: getNumParam(gameParams, 'hintPenalty', DEFAULT_VAKA_SCORING.hintPenalty),
    }),
    [gameParams]
  );

  const gs = (room.gameState || {}) as Partial<Vaka404State>;
  const phase = gs.phase || 'setup';
  const activeModeId = runtime.resolveMode(gs.modeId) as VakaModeId;

  const players = useMemo<Player[]>(() => Object.values(room.players || {}), [room.players]);
  const playerMap = useMemo(() => room.players || {}, [room.players]);
  const activePlayerUids = useMemo(() => players.map((p) => p.uid), [players]);
  const isSpectator = Boolean(room.spectators?.[uid] && !room.players?.[uid]);
  const isMarathonActive = Boolean(room.marathon && room.marathon.status === 'ACTIVE');
  const voiceActiveCount = Object.keys(room.voicePeers || {}).length;

  const { secret, loading: secretLoading } = usePrivateSecret<VakaPlayerSecret>(
    room.roomCode,
    uid
  );

  const [allCases, setAllCases] = useState<VakaCase[]>(() => BUILTIN_VAKA_CASES);
  const [casesLoading, setCasesLoading] = useState<boolean>(true);
  const [playedIds, setPlayedIds] = useState<string[]>(() => getPlayedVakaIds());
  const [nowMs, setNowMs] = useState<number>(() => syncedNow());
  const [activeTab, setActiveTab] = useState<PlayingTab>('files');
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [showSuspects, setShowSuspects] = useState<boolean>(true);
  const [showSummary, setShowSummary] = useState<boolean>(false);
  const [starting, setStarting] = useState<boolean>(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [redistributing, setRedistributing] = useState<boolean>(false);

  const stateRef = useRef<Partial<Vaka404State>>(gs);
  const playersRef = useRef<Player[]>(players);
  const casesRef = useRef<VakaCase[]>(allCases);
  const finalizeInFlightRef = useRef<boolean>(false);
  const orphanTransferKeyRef = useRef<string>('');
  const lastUrgentSecRef = useRef<number>(-1);

  stateRef.current = gs;
  playersRef.current = players;
  casesRef.current = allCases;

  // Vakaları (built-in + Firestore vaka_cases) tembel yükle
  useEffect(() => {
    let alive = true;
    setCasesLoading(true);
    fetchAllVakaCases()
      .then((list) => {
        if (!alive) return;
        setAllCases(list.length > 0 ? list : BUILTIN_VAKA_CASES);
      })
      .catch(() => {
        if (!alive) return;
        setAllCases(BUILTIN_VAKA_CASES);
      })
      .finally(() => {
        if (alive) setCasesLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Oynanabilir vakalar (normal kullanıcı yalnızca active vakaları görür)
  const visibleCases = useMemo(() => {
    return allCases.filter((c) => {
      const st = c.status || 'active';
      if (st === 'active') return true;
      return Boolean(showDraftModes);
    });
  }, [allCases, showDraftModes]);

  const playableCases = useMemo(() => {
    return allCases.filter((c) => {
      const st = c.status || 'active';
      if (st === 'active') return true;
      return Boolean(showDraftModes && st === 'hidden');
    });
  }, [allCases, showDraftModes]);

  // Kurulum değerleri (host kilidi + canlı misafir görünümü)
  const selectedCaseId = gs.selectedCaseId || 'random';
  const difficultyFilter = diffOpt
    ? diffOpt.resolve(normalizeDiffFilter(gs.difficultyFilter ?? defaultDiffFilter))
    : normalizeDiffFilter(gs.difficultyFilter ?? defaultDiffFilter);
  const timeLimitSec = timeOpt
    ? timeOpt.resolve(Number(gs.timeLimitSec ?? defaultTimeSec))
    : Number(gs.timeLimitSec ?? defaultTimeSec);
  const maxHints = hintsOpt
    ? hintsOpt.resolve(Number(gs.maxHints ?? defaultMaxHints))
    : Number(gs.maxHints ?? defaultMaxHints);

  const filteredSetupCases = useMemo(() => {
    if (difficultyFilter === 'all') return visibleCases;
    return visibleCases.filter((c) => c.difficulty === difficultyFilter);
  }, [visibleCases, difficultyFilter]);

  const activeCase = useMemo(
    () => allCases.find((c) => c.id === gs.activeCaseId) || null,
    [allCases, gs.activeCaseId]
  );

  // Kendi slotlarını gizli kasadan oku (maç kimliği eşleşmesi zorunlu)
  const mySecretSlots = useMemo<VakaSecretSlotPayload[]>(() => {
    if (!secret || !gs.matchId || secret.matchId !== gs.matchId) return [];
    return Array.isArray(secret.slots) ? secret.slots : [];
  }, [secret, gs.matchId]);

  const mySecretSlotMap = useMemo(() => {
    const map = new Map<string, VakaSecretSlotPayload>();
    mySecretSlots.forEach((sl) => map.set(sl.slotId, sl));
    return map;
  }, [mySecretSlots]);

  // İlk kendi slotunu otomatik seç
  useEffect(() => {
    if (phase !== 'playing') return;
    if (mySecretSlots.length === 0) return;
    if (!selectedSlotId || !mySecretSlotMap.has(selectedSlotId)) {
      setSelectedSlotId(mySecretSlots[0].slotId);
    }
  }, [phase, mySecretSlots, mySecretSlotMap, selectedSlotId]);

  // Maç bittiğinde vaka ID'sini yerel oynananlar listesine kaydet + ses çal
  const finishedCelebratedMatchRef = useRef<string>('');
  useEffect(() => {
    if (phase === 'finished' && gs.matchId && finishedCelebratedMatchRef.current !== gs.matchId) {
      finishedCelebratedMatchRef.current = gs.matchId;
      if (gs.activeCaseId) {
        markVakaAsPlayed(gs.activeCaseId);
        setPlayedIds(getPlayedVakaIds());
      }
      if (gs.evaluation?.teamWon) {
        sound.win();
      } else {
        sound.wrong();
      }
    }
  }, [phase, gs.matchId, gs.activeCaseId, gs.evaluation?.teamWon]);

  // Oyun içi ortak geri sayım tikleyici
  useEffect(() => {
    if (phase !== 'playing' || !gs.endsAt) return;
    setNowMs(syncedNow());
    const id = setInterval(() => {
      setNowMs(syncedNow());
    }, 300);
    return () => clearInterval(id);
  }, [phase, gs.endsAt]);

  const remainingSec = useMemo(() => {
    if (phase !== 'playing' || !gs.endsAt) return 0;
    return Math.max(0, Math.ceil((gs.endsAt - nowMs) / 1000));
  }, [phase, gs.endsAt, nowMs]);

  // Son 10 saniye gerilim tiki
  useEffect(() => {
    if (phase !== 'playing') {
      lastUrgentSecRef.current = -1;
      return;
    }
    if (remainingSec > 0 && remainingSec <= 10 && lastUrgentSecRef.current !== remainingSec) {
      lastUrgentSecRef.current = remainingSec;
      sound.urgentTick();
    }
  }, [phase, remainingSec]);

  // Canlı %100 Uzlaşma hesabı
  const consensus = useMemo(
    () => evaluateAllQuestionsConsensus(gs.votes, activePlayerUids),
    [gs.votes, activePlayerUids]
  );

  const unanimousQuestionCount =
    (consensus.culprit.isUnanimous ? 1 : 0) +
    (consensus.evidence.isUnanimous ? 1 : 0) +
    (consensus.motive.isUnanimous ? 1 : 0);

  // Sahipsiz kalan klasör slotlarını tespit et (ayrılan oyuncu kurtarması)
  const orphanedSlots = useMemo(() => {
    if (phase !== 'playing') return [];
    const activeSet = new Set(activePlayerUids);
    return (gs.folderSlots || []).filter((sl) => !activeSet.has(sl.ownerUid));
  }, [phase, gs.folderSlots, activePlayerUids]);

  const handleRedistributeOrphans = useCallback(async () => {
    const cur = stateRef.current;
    if (!isHost || cur.phase !== 'playing' || !cur.matchId || !cur.activeCaseId) return;
    const vaka = casesRef.current.find((c) => c.id === cur.activeCaseId);
    if (!vaka) return;

    const uids = playersRef.current.map((p) => p.uid);
    if (uids.length === 0) return;

    const result = reassignOrphanedSlots(vaka, cur.folderSlots || [], uids, cur.matchId);
    if (!result.changed) return;

    setRedistributing(true);
    try {
      await writePlayerSecrets?.(
        result.secretsByUid as unknown as Record<string, Record<string, unknown>>
      );
      await patchGameState('folderSlots', result.folderSlots);
      sound.swoosh();
    } catch {
      setActionError('Ayrılan oyuncunun dosyaları devredilemedi, tekrar dene.');
    } finally {
      setRedistributing(false);
    }
  }, [isHost, patchGameState, writePlayerSecrets]);

  // Host sahipsiz slot fark edince otomatik kurtarır
  useEffect(() => {
    if (!isHost || phase !== 'playing' || orphanedSlots.length === 0 || !gs.matchId) return;
    const key = `${gs.matchId}:${orphanedSlots.map((s) => `${s.slotId}:${s.ownerUid}`).join(',')}:${activePlayerUids.join(',')}`;
    if (orphanTransferKeyRef.current === key) return;
    orphanTransferKeyRef.current = key;
    void handleRedistributeOrphans();
  }, [isHost, phase, orphanedSlots, gs.matchId, activePlayerUids, handleRedistributeOrphans]);

  // Kurulum güncelleme (host için canlı senkron)
  const updateSetupPatch = useCallback(
    async (patch: Partial<Vaka404State>) => {
      if (!isHost) return;
      const cur = stateRef.current;
      const next: Partial<Vaka404State> = {
        ...cur,
        phase: 'setup',
        modeId: activeModeId,
        selectedCaseId: cur.selectedCaseId || 'random',
        difficultyFilter: cur.difficultyFilter || defaultDiffFilter,
        timeLimitSec: cur.timeLimitSec ?? defaultTimeSec,
        maxHints: cur.maxHints ?? defaultMaxHints,
        ...patch,
      };
      await updateGameState(next);
    },
    [isHost, activeModeId, defaultDiffFilter, defaultTimeSec, defaultMaxHints, updateGameState]
  );

  // Maçı Başlat (Asimetrik delil dağıtımı + secrets/{uid} yazımı + configSnapshot)
  const handleStartCase = useCallback(async () => {
    if (!isHost || starting) return;
    if (!runtime.hasPlayableMode) {
      setStartError('Bu oyun modu şu an bakımda.');
      return;
    }

    const activePlayers = playersRef.current;
    if (activePlayers.length < 2) {
      setStartError('Vaka 404 en az 2 oyuncuyla oynanır.');
      return;
    }
    if (activePlayers.length > 6) {
      setStartError('Vaka 404 en fazla 6 oyuncuyla oynanır.');
      return;
    }

    setStarting(true);
    setStartError(null);

    try {
      const clampedDiff = diffOpt
        ? diffOpt.resolve(normalizeDiffFilter(stateRef.current.difficultyFilter ?? defaultDiffFilter))
        : normalizeDiffFilter(stateRef.current.difficultyFilter ?? defaultDiffFilter);
      const clampedTime = timeOpt
        ? timeOpt.resolve(Number(stateRef.current.timeLimitSec ?? defaultTimeSec))
        : Number(stateRef.current.timeLimitSec ?? defaultTimeSec);
      const clampedHints = hintsOpt
        ? hintsOpt.resolve(Number(stateRef.current.maxHints ?? defaultMaxHints))
        : Number(stateRef.current.maxHints ?? defaultMaxHints);

      const pool = playableCases.filter((c) =>
        clampedDiff === 'all' ? true : c.difficulty === clampedDiff
      );
      const effectivePool = pool.length > 0 ? pool : playableCases;
      if (effectivePool.length === 0) {
        setStartError('Oynanabilir aktif vaka bulunamadı.');
        setStarting(false);
        return;
      }

      const wantedId = stateRef.current.selectedCaseId || 'random';
      let chosen: VakaCase | undefined;
      if (wantedId !== 'random') {
        chosen = playableCases.find((c) => c.id === wantedId);
      }
      if (!chosen) {
        const localPlayed = new Set(getPlayedVakaIds());
        const unplayed = effectivePool.filter((c) => !localPlayed.has(c.id));
        const pickFrom = unplayed.length > 0 ? unplayed : effectivePool;
        chosen = pickFrom[Math.floor(Math.random() * pickFrom.length)];
      }

      const matchId = `v404_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const uids = activePlayers.map((p) => p.uid);
      const { folderSlots, secretsByUid } = distributeCaseEvidence(chosen, uids, matchId);

      // Önce gizli delil kasalarını yaz (böylece oyuncular playing fazına geçer geçmez dosyalarını görür)
      await writePlayerSecrets?.(
        secretsByUid as unknown as Record<string, Record<string, unknown>>
      );

      const startedAt = syncedNow();
      const endsAt = startedAt + clampedTime * 1000;
      const initialScores: Record<string, number> = {};
      uids.forEach((id) => {
        initialScores[id] = 0;
      });

      const nextState: Vaka404State = {
        phase: 'playing',
        modeId: activeModeId,
        briefingPassed: true,
        matchId,
        selectedCaseId: wantedId,
        difficultyFilter: clampedDiff,
        timeLimitSec: clampedTime,
        maxHints: Math.min(clampedHints, chosen.hints.length),
        activeCaseId: chosen.id,
        caseTitle: chosen.title,
        caseSubtitle: chosen.subtitle,
        caseDifficulty: chosen.difficulty,
        caseThemeTag: chosen.themeTag,
        caseSummary: chosen.summary,
        suspects: chosen.suspects,
        evidenceOptions: chosen.questions.evidenceOptions,
        motiveOptions: chosen.questions.motiveOptions,
        folderSlots,
        pinnedClues: [],
        revealedHints: [],
        hintsUsed: 0,
        startedAt,
        endsAt,
        votes: emptyVotes(),
        scores: initialScores,
        configSnapshot: buildGameSnapshot('vaka-404', activeModeId),
      };

      finalizeInFlightRef.current = false;
      orphanTransferKeyRef.current = '';
      setActiveTab('files');
      await updateGameState(nextState as unknown as Record<string, unknown>);
      sound.swoosh();
    } catch {
      setStartError('Vaka başlatılırken bir bağlantı sorunu oluştu. Tekrar dene.');
    } finally {
      setStarting(false);
    }
  }, [
    isHost,
    starting,
    runtime.hasPlayableMode,
    diffOpt,
    timeOpt,
    hintsOpt,
    defaultDiffFilter,
    defaultTimeSec,
    defaultMaxHints,
    playableCases,
    writePlayerSecrets,
    activeModeId,
    buildGameSnapshot,
    updateGameState,
  ]);

  // Atomik Panoya Sabitle / Kaldır
  const handleTogglePinClue = useCallback(
    async (slot: VakaSecretSlotPayload, clue: VakaClueCard) => {
      if (isSpectator || phase !== 'playing' || !gs.matchId || actionBusy) return;
      setActionBusy(true);
      setActionError(null);
      try {
        const roomRef = doc(db, 'rooms', room.roomCode);
        const myName = playerMap[uid]?.name || 'Dedektif';
        let didPin = false;

        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return;
          const data = snap.data() as Room;
          const curGs = (data.gameState || {}) as Partial<Vaka404State>;
          if (curGs.phase !== 'playing' || curGs.matchId !== gs.matchId) return;

          const existing = Array.isArray(curGs.pinnedClues) ? [...curGs.pinnedClues] : [];
          const idx = existing.findIndex((item) => item.clueId === clue.id);

          if (idx >= 0) {
            existing.splice(idx, 1);
            didPin = false;
          } else {
            const nextPin: PinnedClueItem = {
              clueId: clue.id,
              folderId: slot.folderId,
              folderTitle: slot.partLabel ? `${slot.title} (${slot.partLabel})` : slot.title,
              folderIcon: slot.icon,
              ...(clue.timeTag ? { timeTag: clue.timeTag } : {}),
              ...(clue.subjectTag ? { subjectTag: clue.subjectTag } : {}),
              text: clue.text,
              pinnedByUid: uid,
              pinnedByName: myName,
              pinnedAt: Date.now(),
              isContradiction: false,
            };
            existing.push(nextPin);
            didPin = true;
          }

          tx.update(roomRef, {
            'gameState.pinnedClues': existing,
            expiresAt: nextRoomExpiryIso(),
          });
        });

        if (didPin) {
          sound.flip();
        } else {
          sound.select();
        }
      } catch {
        setActionError('Pano güncellenemedi, bağlantını kontrol edip tekrar dene.');
      } finally {
        setActionBusy(false);
      }
    },
    [isSpectator, phase, gs.matchId, actionBusy, room.roomCode, playerMap, uid]
  );

  // Atomik Çelişki İşaretle / Kaldır
  const handleToggleContradiction = useCallback(
    async (clueId: string) => {
      if (isSpectator || phase !== 'playing' || !gs.matchId || actionBusy) return;
      setActionBusy(true);
      setActionError(null);
      try {
        const roomRef = doc(db, 'rooms', room.roomCode);
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return;
          const data = snap.data() as Room;
          const curGs = (data.gameState || {}) as Partial<Vaka404State>;
          if (curGs.phase !== 'playing' || curGs.matchId !== gs.matchId) return;

          const existing = Array.isArray(curGs.pinnedClues) ? curGs.pinnedClues : [];
          const next = existing.map((item) =>
            item.clueId === clueId
              ? { ...item, isContradiction: !item.isContradiction }
              : item
          );
          tx.update(roomRef, {
            'gameState.pinnedClues': next,
            expiresAt: nextRoomExpiryIso(),
          });
        });
        sound.select();
      } catch {
        setActionError('Çelişki işareti güncellenemedi.');
      } finally {
        setActionBusy(false);
      }
    },
    [isSpectator, phase, gs.matchId, actionBusy, room.roomCode]
  );

  // Atomik Pano Kartını Kaldır
  const handleRemovePin = useCallback(
    async (clueId: string) => {
      if (isSpectator || phase !== 'playing' || !gs.matchId || actionBusy) return;
      setActionBusy(true);
      setActionError(null);
      try {
        const roomRef = doc(db, 'rooms', room.roomCode);
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return;
          const data = snap.data() as Room;
          const curGs = (data.gameState || {}) as Partial<Vaka404State>;
          if (curGs.phase !== 'playing' || curGs.matchId !== gs.matchId) return;

          const existing = Array.isArray(curGs.pinnedClues) ? curGs.pinnedClues : [];
          const next = existing.filter((item) => item.clueId !== clueId);
          tx.update(roomRef, {
            'gameState.pinnedClues': next,
            expiresAt: nextRoomExpiryIso(),
          });
        });
        sound.select();
      } catch {
        setActionError('Kart panodan kaldırılamadı.');
      } finally {
        setActionBusy(false);
      }
    },
    [isSpectator, phase, gs.matchId, actionBusy, room.roomCode]
  );

  // Atomik İpucu Açma
  const handleRevealHint = useCallback(async () => {
    if (isSpectator || phase !== 'playing' || !gs.matchId || !activeCase || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const roomRef = doc(db, 'rooms', room.roomCode);
      let opened = false;
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(roomRef);
        if (!snap.exists()) return;
        const data = snap.data() as Room;
        const curGs = (data.gameState || {}) as Partial<Vaka404State>;
        if (curGs.phase !== 'playing' || curGs.matchId !== gs.matchId) return;

        const curHints = Array.isArray(curGs.revealedHints) ? [...curGs.revealedHints] : [];
        const allowedMax = Math.min(Number(curGs.maxHints ?? 2), activeCase.hints.length);
        if (curHints.length >= allowedMax) return;

        const nextHintText = activeCase.hints[curHints.length];
        if (!nextHintText) return;
        curHints.push(nextHintText);
        opened = true;

        tx.update(roomRef, {
          'gameState.revealedHints': curHints,
          'gameState.hintsUsed': curHints.length,
          expiresAt: nextRoomExpiryIso(),
        });
      });
      if (opened) {
        sound.tieBreaker();
      }
    } catch {
      setActionError('İpucu açılamadı, tekrar dene.');
    } finally {
      setActionBusy(false);
    }
  }, [isSpectator, phase, gs.matchId, activeCase, actionBusy, room.roomCode]);

  // Atomik Oy Değiştirme (nokta-notasyonu updateDoc)
  const handleCastVote = useCallback(
    async (field: 'culprit' | 'evidence' | 'motive', choiceId: string) => {
      if (isSpectator || phase !== 'playing') return;
      sound.select();
      try {
        await patchGameState(`votes.${field}.${uid}`, choiceId);
      } catch {
        setActionError('Oyun kaydedilemedi, tekrar tıkla.');
      }
    },
    [isSpectator, phase, patchGameState, uid]
  );

  // Atomik Rapor Teslimi / Süre Bitimi Değerlendirmesi
  const handleFinalizeReport = useCallback(
    async (reason: 'consensus' | 'timeout') => {
      if (finalizeInFlightRef.current) return;
      const curState = stateRef.current;
      if (curState.phase !== 'playing' || !curState.matchId || !curState.activeCaseId) return;

      const vaka = casesRef.current.find((c) => c.id === curState.activeCaseId);
      if (!vaka) return;

      if (reason === 'consensus') {
        const liveCheck = evaluateAllQuestionsConsensus(
          curState.votes,
          playersRef.current.map((p) => p.uid)
        );
        if (!liveCheck.allUnanimous) return;
      }

      finalizeInFlightRef.current = true;
      setActionBusy(true);
      setActionError(null);

      try {
        const roomRef = doc(db, 'rooms', room.roomCode);
        let committed = false;

        await runTransaction(db, async (tx) => {
          const snap = await tx.get(roomRef);
          if (!snap.exists()) return;
          const data = snap.data() as Room;
          const freshGs = (data.gameState || {}) as Partial<Vaka404State>;
          if (freshGs.phase !== 'playing' || freshGs.matchId !== curState.matchId) return;

          const freshActiveUids = Object.keys(data.players || {});
          const freshVotes: FinalVotesMap = {
            culprit: freshGs.votes?.culprit || {},
            evidence: freshGs.votes?.evidence || {},
            motive: freshGs.votes?.motive || {},
          };

          if (reason === 'consensus') {
            const check = evaluateAllQuestionsConsensus(freshVotes, freshActiveUids);
            if (!check.allUnanimous) {
              return;
            }
          }

          const endsAtMs = Number(freshGs.endsAt || 0);
          const remSec =
            reason === 'timeout'
              ? 0
              : Math.max(0, Math.ceil((endsAtMs - syncedNow()) / 1000));

          const evaluation = evaluateVakaSubmission({
            vaka,
            votes: freshVotes,
            activePlayerUids: freshActiveUids,
            remainingSec: remSec,
            timeLimitSec: Number(freshGs.timeLimitSec || 600),
            hintsUsed: Number(freshGs.hintsUsed || 0),
            submittedReason: reason,
            scoring: scoringConfig,
          });

          const scores: Record<string, number> = {};
          freshActiveUids.forEach((pUid) => {
            scores[pUid] = evaluation.teamScore;
          });

          const outcome: GameOutcome = {
            outcomeType: 'coop',
            winnerUids: evaluation.teamWon ? freshActiveUids : [],
            scores,
            summaryLabel: evaluation.teamWon
              ? `Vaka Çözüldü • Rütbe ${evaluation.rank} (${evaluation.rankLabel}) • ${evaluation.teamScore} Puan`
              : `Vaka Kapanamadı • ${evaluation.teamScore} Puan`,
          };

          tx.update(roomRef, {
            'gameState.phase': 'finished',
            'gameState.evaluation': evaluation,
            'gameState.resolvedAnswers': {
              culpritId: vaka.questions.culpritId,
              correctEvidenceId: vaka.questions.correctEvidenceId,
              correctMotiveId: vaka.questions.correctMotiveId,
              resolutionStory: vaka.resolutionStory,
            },
            'gameState.scores': scores,
            'gameState.outcome': outcome,
            expiresAt: nextRoomExpiryIso(),
          });
          committed = true;
        });

        if (committed && isHost) {
          await clearPlayerSecrets?.().catch(() => {});
        }
      } catch {
        setActionError('Rapor teslim edilirken bir hata oluştu, tekrar dene.');
      } finally {
        finalizeInFlightRef.current = false;
        setActionBusy(false);
      }
    },
    [room.roomCode, scoringConfig, isHost, clearPlayerSecrets]
  );

  // Süre 00:00 olduğunda host otomatik değerlendirmeyi tetikler
  useEffect(() => {
    if (!isHost || phase !== 'playing' || !gs.endsAt) return;
    if (remainingSec <= 0 && !finalizeInFlightRef.current) {
      void handleFinalizeReport('timeout');
    }
  }, [isHost, phase, gs.endsAt, remainingSec, handleFinalizeReport]);

  const handleResetToSetup = useCallback(async () => {
    if (!isHost) return;
    await clearPlayerSecrets?.().catch(() => {});
    await updateGameState({
      phase: 'setup',
      modeId: activeModeId,
      briefingPassed: true,
      selectedCaseId: 'random',
      difficultyFilter,
      timeLimitSec,
      maxHints,
      scores: {},
    });
    sound.select();
  }, [
    isHost,
    clearPlayerSecrets,
    updateGameState,
    activeModeId,
    difficultyFilter,
    timeLimitSec,
    maxHints,
  ]);

  const handleReturnLobby = useCallback(async () => {
    if (!isHost) return;
    await clearPlayerSecrets?.().catch(() => {});
    await updateRoomStatus('LOBBY');
  }, [isHost, clearPlayerSecrets, updateRoomStatus]);

  const pinnedClueIdSet = useMemo(
    () => new Set((gs.pinnedClues || []).map((p) => p.clueId)),
    [gs.pinnedClues]
  );

  // =========================================================================
  // 1) KURULUM EKRANI (Canlı & Misafirlere Salt-Okunur)
  // =========================================================================
  if (phase === 'setup') {
    const timeOptions = (timeOpt?.options as number[] | undefined) || [360, 600, 900];
    const hintOptions = (hintsOpt?.options as number[] | undefined) || [0, 1, 2];
    const diffOptions = (diffOpt?.options as Array<'all' | VakaDifficulty> | undefined) || [
      'all',
      'easy',
      'medium',
      'hard',
    ];
    const playedSet = new Set(playedIds);
    const tooFewPlayers = players.length < 2;
    const tooManyPlayers = players.length > 6;

    return (
      <div className="space-y-4 pb-6">
        {/* Başlık */}
        <div className="rounded-3xl border border-amber-500/30 bg-gradient-to-br from-amber-500/12 via-white to-indigo-500/10 dark:from-amber-500/15 dark:via-zinc-900 dark:to-indigo-500/15 p-4 sm:p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                <span>🔎</span>
                <span>Asimetrik Co-op Dedektiflik</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white mt-1.5">
                Vaka 404 — Dosya Masası
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 mt-1">
                Delil klasörleri ekibe gizlice bölünür. Konuşun, kritik delilleri ortak panoya
                sabitleyin ve final raporunda <strong>%100 uzlaşma</strong> sağlayın!
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs font-bold text-zinc-500 dark:text-zinc-400">Ekip</div>
              <div
                className={`text-lg font-black ${
                  tooFewPlayers || tooManyPlayers
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {players.length} / 6 Dedektif
              </div>
            </div>
          </div>

          {/* Sesli Sohbet Hatırlatması */}
          <div className="mt-3.5 rounded-2xl border border-indigo-400/35 bg-indigo-500/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-indigo-900 dark:text-indigo-200">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-base shrink-0">🎙️</span>
              <span className="font-medium">
                <strong>Sesli sohbet önerilir:</strong> Her oyuncuda farklı delil klasörleri
                olacak — sesli konuşarak çelişkileri çok daha hızlı yakalarsınız.
              </span>
            </div>
            {voiceActiveCount > 0 && (
              <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border border-emerald-500/35">
                🔊 {voiceActiveCount} seste
              </span>
            )}
          </div>
        </div>

        {/* Alt Mod Seçici / Bakım Kontrolü */}
        {!runtime.hasPlayableMode ? (
          <ModeMaintenanceBanner message={runtime.maintenanceBannerMessage} />
        ) : (
          <SetupModeSelector
            modes={runtime.visibleModes}
            selectedModeId={activeModeId}
            isHost={isHost}
            accent="amber"
            onSelect={(modeId) => {
              sound.select();
              void updateSetupPatch({ modeId: modeId as VakaModeId });
            }}
          />
        )}

        {/* Ayarlar Izgarası */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Zorluk Filtresi */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                🎯 Zorluk Filtresi
              </span>
              {diffOpt && !diffOpt.allowHostOverride && <LockedOptionBadge />}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {diffOptions.map((d) => {
                const active = difficultyFilter === d;
                const locked = !isHost || (diffOpt && !diffOpt.allowHostOverride);
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      sound.select();
                      void updateSetupPatch({
                        difficultyFilter: d,
                        selectedCaseId: 'random',
                      });
                    }}
                    className={`px-2.5 py-2 rounded-xl text-xs font-bold border transition ${
                      active
                        ? 'bg-amber-500 text-zinc-950 border-amber-500 shadow-sm'
                        : 'bg-zinc-50 dark:bg-zinc-800/70 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:border-amber-400'
                    } ${locked && !active ? 'opacity-55 cursor-default' : ''}`}
                  >
                    {DIFFICULTY_META[d].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Süre ve İpucu Hakkı */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-3.5 space-y-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  ⏱️ Soruşturma Süresi
                </span>
                {timeOpt && !timeOpt.allowHostOverride && <LockedOptionBadge />}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {timeOptions.map((sec) => {
                  const active = timeLimitSec === sec;
                  const locked = !isHost || (timeOpt && !timeOpt.allowHostOverride);
                  return (
                    <button
                      key={sec}
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        sound.select();
                        void updateSetupPatch({ timeLimitSec: sec });
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                          : 'bg-zinc-50 dark:bg-zinc-800/70 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:border-indigo-400'
                      } ${locked && !active ? 'opacity-55 cursor-default' : ''}`}
                    >
                      {formatMinutesLabel(sec)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  💡 İpucu Hakkı (-{scoringConfig.hintPenalty} Puan)
                </span>
                {hintsOpt && !hintsOpt.allowHostOverride && <LockedOptionBadge />}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {hintOptions.map((h) => {
                  const active = maxHints === h;
                  const locked = !isHost || (hintsOpt && !hintsOpt.allowHostOverride);
                  return (
                    <button
                      key={h}
                      type="button"
                      disabled={locked}
                      onClick={() => {
                        sound.select();
                        void updateSetupPatch({ maxHints: h });
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-zinc-50 dark:bg-zinc-800/70 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:border-emerald-400'
                      } ${locked && !active ? 'opacity-55 cursor-default' : ''}`}
                    >
                      {h === 0 ? 'İpucu Yok' : `${h} İpucu`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Vaka Seçici */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-zinc-900 dark:text-white">
                🗂️ Vaka Dosyası Seçimi
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Rastgele seçimde daha önce çözmediğiniz vakalar önceliklendirilir.
              </p>
            </div>
            {casesLoading && (
              <span className="text-[11px] font-semibold text-zinc-400">Yükleniyor…</span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Rastgele Oynanmamış Vaka */}
            <button
              type="button"
              disabled={!isHost}
              onClick={() => {
                sound.select();
                void updateSetupPatch({ selectedCaseId: 'random' });
              }}
              className={`text-left rounded-2xl border-2 p-3 transition min-w-0 ${
                selectedCaseId === 'random'
                  ? 'border-amber-500 bg-amber-500/12 dark:bg-amber-500/15 shadow-sm'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 hover:border-amber-400/70'
              } ${!isHost ? 'cursor-default' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-black text-zinc-900 dark:text-white">
                  🎲 Rastgele Oynanmamış Vaka
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300">
                  Önerilen
                </span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                Seçili zorluk havuzundan ({filteredSetupCases.length} vaka) oynanmamış bir dosya
                otomatik seçilir.
              </p>
            </button>

            {filteredSetupCases.map((c) => {
              const active = selectedCaseId === c.id;
              const isPlayed = playedSet.has(c.id);
              const isCustomNew = !c.isBuiltIn;
              const isHiddenPreview = c.status === 'hidden';
              const isMaint = c.status === 'maintenance';
              const disabled = !isHost || isMaint;

              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    sound.select();
                    void updateSetupPatch({ selectedCaseId: c.id });
                  }}
                  className={`text-left rounded-2xl border-2 p-3 transition min-w-0 ${
                    active
                      ? 'border-indigo-500 bg-indigo-500/12 dark:bg-indigo-500/15 shadow-sm'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 hover:border-indigo-400/70'
                  } ${disabled && !active ? 'opacity-65 cursor-default' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-extrabold text-sm text-zinc-900 dark:text-white truncate">
                      {c.title}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {isCustomNew && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-500/35">
                          YENİ
                        </span>
                      )}
                      {isPlayed && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                          ✓ Oynandı
                        </span>
                      )}
                      {isHiddenPreview && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-zinc-500/20 text-zinc-600 dark:text-zinc-300">
                          Taslak
                        </span>
                      )}
                      {isMaint && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300">
                          Bakım
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 line-clamp-1">
                    {c.subtitle}
                  </p>
                  <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        DIFFICULTY_META[c.difficulty].badge
                      }`}
                    >
                      {DIFFICULTY_META[c.difficulty].short}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                      {c.themeTag}
                    </span>
                    <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                      ~{c.estimatedMinutes} dk
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {startError && (
          <div className="rounded-2xl border border-rose-400/50 bg-rose-500/12 px-4 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300">
            ⚠️ {startError}
          </div>
        )}

        {/* Başlat Butonu */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          {isHost ? (
            <button
              type="button"
              disabled={
                starting ||
                !runtime.hasPlayableMode ||
                tooFewPlayers ||
                tooManyPlayers
              }
              onClick={() => void handleStartCase()}
              className="flex-1 py-3.5 px-6 rounded-2xl font-black text-base bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 shadow-[0_4px_0_#b45309] active:translate-y-0.5 transition"
            >
              {starting
                ? '🗂️ Delil Klasörleri Dağıtılıyor...'
                : tooFewPlayers
                ? 'En az 2 Dedektif Gerekli'
                : tooManyPlayers
                ? 'En fazla 6 Dedektif Oynayabilir'
                : '🔎 Soruşturmayı Başlat'}
            </button>
          ) : (
            <div className="flex-1 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-4 py-3 text-center text-xs sm:text-sm font-semibold text-zinc-600 dark:text-zinc-300">
              ⏳ Oda kurucusunun soruşturmayı başlatması bekleniyor — seçimler canlı güncellenir.
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2) SONUÇ EKRANI (`finished`)
  // =========================================================================
  if (phase === 'finished') {
    const evalData = gs.evaluation;
    const resolved = gs.resolvedAnswers;
    const teamWon = Boolean(evalData?.teamWon);
    const rank = evalData?.rank || 'C';
    const rankStyle = RANK_STYLE[rank];
    const culpritSuspect = (gs.suspects || []).find((s) => s.id === resolved?.culpritId);
    const correctEvidence = (gs.evidenceOptions || []).find(
      (e) => e.id === resolved?.correctEvidenceId
    );
    const correctMotive = (gs.motiveOptions || []).find(
      (m) => m.id === resolved?.correctMotiveId
    );
    const chosenSuspect = (gs.suspects || []).find(
      (s) => s.id === evalData?.culpritConsensusId
    );
    const chosenEvidence = (gs.evidenceOptions || []).find(
      (e) => e.id === evalData?.evidenceConsensusId
    );
    const chosenMotive = (gs.motiveOptions || []).find(
      (m) => m.id === evalData?.motiveConsensusId
    );

    return (
      <div className="space-y-4 pb-6">
        {/* Zafer / Başarısızlık + Rütbe Kartı */}
        <div
          className={`rounded-3xl border-2 p-5 text-center space-y-3 ${
            teamWon
              ? 'border-emerald-400/70 bg-gradient-to-br from-emerald-500/15 via-white to-amber-500/10 dark:from-emerald-500/20 dark:via-zinc-900 dark:to-amber-500/15'
              : 'border-rose-400/70 bg-gradient-to-br from-rose-500/15 via-white to-zinc-100 dark:from-rose-500/20 dark:via-zinc-900 dark:to-zinc-950'
          }`}
        >
          <div className="text-4xl">{teamWon ? '🎉' : '🚨'}</div>
          <div>
            <h2 className="text-2xl sm:text-3xl font-black text-zinc-900 dark:text-white">
              {teamWon ? 'Vaka Çözüldü!' : 'Vaka Kapanamadı!'}
            </h2>
            <p className="text-xs sm:text-sm font-semibold text-zinc-600 dark:text-zinc-300 mt-1">
              {gs.caseTitle} •{' '}
              {evalData?.submittedReason === 'timeout'
                ? 'Süre dolduğu için rapor otomatik kapatıldı'
                : `Kalan süre: ${formatClock(evalData?.remainingSecAtFinish || 0)}`}
            </p>
          </div>

          {/* Dedektif Rütbesi */}
          <div className="flex justify-center pt-1">
            <div
              className={`inline-flex items-center gap-3 px-5 py-2.5 rounded-2xl border-2 ${rankStyle.ring} ${rankStyle.bg}`}
            >
              <span className="text-2xl">{rankStyle.emoji}</span>
              <div className="text-left">
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Dedektif Rütbesi
                </div>
                <div className={`text-lg font-black ${rankStyle.text}`}>
                  {rank} — {evalData?.rankLabel || 'Çaylak'}
                </div>
              </div>
              <div className="pl-3 ml-1 border-l border-zinc-300/60 dark:border-zinc-700 text-right">
                <div className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400">
                  Ekip Puanı
                </div>
                <div className="text-xl font-black text-zinc-900 dark:text-white">
                  {evalData?.teamScore ?? 0}
                </div>
              </div>
            </div>
          </div>

          {/* Puan Dökümü */}
          {evalData && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 text-xs">
              <div className="rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 p-2">
                <div className="text-zinc-500 dark:text-zinc-400 font-semibold">Fail</div>
                <div
                  className={`font-black text-sm ${
                    evalData.culpritCorrect
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {evalData.culpritCorrect ? `+${evalData.culpritPoints}` : '0'}
                </div>
              </div>
              <div className="rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 p-2">
                <div className="text-zinc-500 dark:text-zinc-400 font-semibold">Kesin Delil</div>
                <div
                  className={`font-black text-sm ${
                    evalData.evidenceCorrect
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {evalData.evidenceCorrect ? `+${evalData.evidencePoints}` : '0'}
                </div>
              </div>
              <div className="rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 p-2">
                <div className="text-zinc-500 dark:text-zinc-400 font-semibold">Motivasyon</div>
                <div
                  className={`font-black text-sm ${
                    evalData.motiveCorrect
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {evalData.motiveCorrect ? `+${evalData.motivePoints}` : '0'}
                </div>
              </div>
              <div className="rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 p-2">
                <div className="text-zinc-500 dark:text-zinc-400 font-semibold">Süre Bonusu</div>
                <div className="font-black text-sm text-sky-600 dark:text-sky-400">
                  +{evalData.timeBonusPoints}
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-xl bg-white/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 p-2">
                <div className="text-zinc-500 dark:text-zinc-400 font-semibold">İpucu Cezası</div>
                <div className="font-black text-sm text-amber-600 dark:text-amber-400">
                  -{evalData.hintPenaltyPoints}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3 Final Sorusunun Karşılaştırması */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-4 space-y-2.5">
          <h3 className="text-sm font-black text-zinc-900 dark:text-white">
            ⚖️ Ekip Raporu vs Gerçek Cevaplar
          </h3>
          {[
            {
              title: '1) Fail Kim?',
              ok: Boolean(evalData?.culpritCorrect),
              teamPick: chosenSuspect
                ? `${chosenSuspect.avatarEmoji} ${chosenSuspect.name}`
                : 'Uzlaşma sağlanamadı',
              realAnswer: culpritSuspect
                ? `${culpritSuspect.avatarEmoji} ${culpritSuspect.name} (${culpritSuspect.role})`
                : '-',
            },
            {
              title: '2) Ele Veren Kesin Delil',
              ok: Boolean(evalData?.evidenceCorrect),
              teamPick: chosenEvidence ? chosenEvidence.label : 'Uzlaşma sağlanamadı',
              realAnswer: correctEvidence?.label || '-',
            },
            {
              title: '3) Motivasyon',
              ok: Boolean(evalData?.motiveCorrect),
              teamPick: chosenMotive ? chosenMotive.label : 'Uzlaşma sağlanamadı',
              realAnswer: correctMotive?.label || '-',
            },
          ].map((row) => (
            <div
              key={row.title}
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                row.ok
                  ? 'border-emerald-400/50 bg-emerald-500/8'
                  : 'border-rose-400/50 bg-rose-500/8'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-extrabold">
                <span className="text-zinc-900 dark:text-white">{row.title}</span>
                <span
                  className={
                    row.ok
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-rose-700 dark:text-rose-300'
                  }
                >
                  {row.ok ? '✅ Doğru' : '❌ Yanlış / Geçersiz'}
                </span>
              </div>
              <div className="text-zinc-600 dark:text-zinc-300">
                <strong>Ekip Kararı:</strong> {row.teamPick}
              </div>
              {!row.ok && (
                <div className="text-emerald-800 dark:text-emerald-300">
                  <strong>Doğru Cevap:</strong> {row.realAnswer}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Gerçekte Ne Oldu? Kronoloji */}
        {resolved?.resolutionStory && (
          <div className="rounded-2xl border border-amber-400/45 bg-amber-500/8 dark:bg-amber-500/10 p-4 space-y-3">
            <h3 className="text-sm font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <span>📜</span>
              <span>Gerçekte Ne Oldu?</span>
            </h3>
            <div className="rounded-xl bg-white/85 dark:bg-zinc-900/85 border border-amber-400/40 p-3 text-xs text-zinc-800 dark:text-zinc-200">
              <div className="font-extrabold text-amber-800 dark:text-amber-300 mb-1">
                ⚡ Kritik Çelişki
              </div>
              <p className="leading-relaxed">{resolved.resolutionStory.keyContradiction}</p>
            </div>
            <ol className="space-y-2">
              {resolved.resolutionStory.steps.map((step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 text-xs sm:text-sm text-zinc-700 dark:text-zinc-200"
                >
                  <span className="shrink-0 w-5 h-5 rounded-full bg-amber-500 text-zinc-950 font-black text-[11px] flex items-center justify-center mt-0.5">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Oyun Değerlendirmesi & Paylaşım Kartı Podyumu */}
        <GamePodium
          title={teamWon ? '🔎 Ekip Zaferi' : '🔎 Soruşturma Raporu'}
          subtitle={`${gs.caseTitle || 'Vaka 404'} • Rütbe ${rank} (${evalData?.rankLabel || 'Çaylak'})`}
          players={players}
          scores={gs.scores || {}}
          outcome={gs.outcome}
          accent="amber"
        />

        {/* Host Aksiyonları (Maraton aktifse gizlenir) */}
        {!isMarathonActive && isHost && (
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => void handleResetToSetup()}
              className="flex-1 py-3 px-4 rounded-2xl font-black text-sm bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-[0_4px_0_#b45309] transition"
            >
              🗂️ Yeni Vaka Seç
            </button>
            <button
              type="button"
              onClick={() => void handleReturnLobby()}
              className="flex-1 py-3 px-4 rounded-2xl font-bold text-sm bg-zinc-200 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white transition"
            >
              🏠 Lobiye Dön
            </button>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 3) SORUŞTURMA FAZI (`playing`)
  // =========================================================================
  const folderSlots = gs.folderSlots || [];
  const pinnedClues = gs.pinnedClues || [];
  const revealedHints = gs.revealedHints || [];
  const canOpenHint =
    !isSpectator &&
    activeCase !== null &&
    revealedHints.length < Math.min(Number(gs.maxHints ?? 2), activeCase.hints.length);
  const currentSelectedSlot = selectedSlotId ? mySecretSlotMap.get(selectedSlotId) : undefined;
  const isUrgent = remainingSec <= 60;

  return (
    <div className="space-y-3.5 pb-8">
      {/* Üst Vaka Başlığı + Ortak Sayaç */}
      <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/95 p-3.5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  DIFFICULTY_META[gs.caseDifficulty || 'medium'].badge
                }`}
              >
                {DIFFICULTY_META[gs.caseDifficulty || 'medium'].short}
              </span>
              {gs.caseThemeTag && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                  {gs.caseThemeTag}
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-black text-zinc-900 dark:text-white truncate mt-1">
              🔎 {gs.caseTitle}
            </h2>
          </div>

          <div
            className={`shrink-0 px-3.5 py-2 rounded-2xl border-2 text-center font-mono ${
              isUrgent
                ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-300 animate-pulse'
                : 'border-amber-400/50 bg-amber-500/10 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="text-[9px] font-sans font-bold uppercase tracking-wider opacity-75">
              Kalan Süre
            </div>
            <div className="text-lg sm:text-xl font-black leading-none mt-0.5">
              {formatClock(remainingSec)}
            </div>
          </div>
        </div>

        {/* Açılır/Kapanır Olay Özeti + Şüpheliler */}
        <div className="flex flex-wrap gap-2 mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setShowSummary((v) => !v)}
            className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition ${
              showSummary
                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/50'
                : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
            }`}
          >
            📄 Olay Özeti {showSummary ? '▲' : '▼'}
          </button>
          <button
            type="button"
            onClick={() => setShowSuspects((v) => !v)}
            className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition ${
              showSuspects
                ? 'bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 border-indigo-400/50'
                : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
            }`}
          >
            🕵️ Şüpheliler ({(gs.suspects || []).length}) {showSuspects ? '▲' : '▼'}
          </button>
          {isHost && (
            <button
              type="button"
              onClick={() => void handleResetToSetup()}
              className="ml-auto px-2.5 py-1 rounded-xl text-[11px] font-bold text-zinc-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400"
              title="Soruşturmayı iptal edip kurulum ekranına dön"
            >
              ✕ İptal
            </button>
          )}
        </div>

        {showSummary && gs.caseSummary && (
          <div className="mt-2.5 rounded-xl bg-amber-500/8 border border-amber-400/35 p-3 text-xs sm:text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed">
            {gs.caseSummary}
          </div>
        )}

        {showSuspects && (gs.suspects || []).length > 0 && (
          <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(gs.suspects || []).map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-800/60 p-2.5 min-w-0"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-lg shrink-0">{s.avatarEmoji}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-zinc-900 dark:text-white truncate">
                      {s.name}
                    </div>
                    <div className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-300 truncate">
                      {s.role}
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-1.5 leading-snug">
                  {s.shortBio}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ayrılan Oyuncu Dosya Kurtarma Uyarısı */}
      {orphanedSlots.length > 0 && (
        <div className="rounded-2xl border border-amber-500/50 bg-amber-500/12 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
          <span className="font-bold">
            ⚠️ Odadan ayrılan oyuncunun {orphanedSlots.length} delil klasörü sahipsiz kaldı.
          </span>
          {isHost && (
            <button
              type="button"
              disabled={redistributing}
              onClick={() => void handleRedistributeOrphans()}
              className="px-3 py-1.5 rounded-xl font-black bg-amber-500 text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {redistributing ? 'Devrediliyor...' : '📂 Dosyaları Aktif Ekibe Devret'}
            </button>
          )}
        </div>
      )}

      {actionError && (
        <div className="rounded-xl border border-rose-400/50 bg-rose-500/12 px-3.5 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>⚠️ {actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-500 font-black"
          >
            ✕
          </button>
        </div>
      )}

      {/* 3 Temiz Mobil Sekme */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => {
            sound.select();
            setActiveTab('files');
          }}
          className={`py-2.5 px-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 min-w-0 ${
            activeTab === 'files'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
          }`}
        >
          <span>📂</span>
          <span className="truncate">Dosyalarım</span>
          {!isSpectator && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              {mySecretSlots.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            sound.select();
            setActiveTab('board');
          }}
          className={`py-2.5 px-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 min-w-0 ${
            activeTab === 'board'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
          }`}
        >
          <span>📌</span>
          <span className="truncate">Ortak Pano</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-500/20 text-amber-800 dark:text-amber-300">
            {pinnedClues.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            sound.select();
            setActiveTab('final');
          }}
          className={`py-2.5 px-2 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 min-w-0 ${
            activeTab === 'final'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
          }`}
        >
          <span>⚖️</span>
          <span className="truncate">Final</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
              consensus.allUnanimous
                ? 'bg-emerald-500 text-zinc-950'
                : 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
            }`}
          >
            {unanimousQuestionCount}/3
          </span>
        </button>
      </div>

      {/* SEKME 1: 📂 DOSYALARIM (Sıkı Asimetrik İzolasyon) */}
      {activeTab === 'files' && (
        <div className="space-y-3">
          {/* Klasör Sekme Çubuğu — Sende vs 🔒 [Oyuncu Adı] */}
          <div className="flex flex-wrap gap-2">
            {folderSlots.map((slot) => {
              const isMine = !isSpectator && slot.ownerUid === uid && mySecretSlotMap.has(slot.slotId);
              const ownerName = playerMap[slot.ownerUid]?.name || 'Ayrılan Oyuncu';
              const isSelected = isMine && selectedSlotId === slot.slotId;

              return (
                <button
                  key={slot.slotId}
                  type="button"
                  disabled={!isMine}
                  onClick={() => {
                    if (!isMine) return;
                    sound.select();
                    setSelectedSlotId(slot.slotId);
                  }}
                  className={`px-3 py-2 rounded-2xl border text-left transition flex items-center gap-2 text-xs ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-950 dark:text-emerald-100 shadow-sm'
                      : isMine
                      ? 'border-emerald-400/45 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:border-emerald-500'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900/50 text-zinc-500 dark:text-zinc-500 cursor-not-allowed opacity-75'
                  }`}
                >
                  <span className="text-base">{slot.icon}</span>
                  <div>
                    <div className="font-extrabold leading-tight">
                      {slot.title}
                      {slot.partLabel ? ` (${slot.partLabel})` : ''}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-[10px] font-bold">
                      {isMine ? (
                        <span className="text-emerald-700 dark:text-emerald-300">
                          ✓ Sende • {slot.clueCount} kart
                        </span>
                      ) : (
                        <span>
                          🔒 {ownerName} • {slot.clueCount} kart
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {isSpectator ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 p-5 text-center text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              👀 İzleyici modundasın. Gizli delil klasörleri yalnızca aktif dedektiflere açıktır;
              <strong> Ortak Pano</strong> ve <strong>Final</strong> sekmelerinden soruşturmayı
              canlı takip edebilirsin.
            </div>
          ) : secretLoading && mySecretSlots.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 text-center text-xs font-semibold text-zinc-500">
              🗂️ Gizli delil klasörün açılıyor...
            </div>
          ) : currentSelectedSlot ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="text-xs font-extrabold text-zinc-700 dark:text-zinc-200">
                  {currentSelectedSlot.icon} {currentSelectedSlot.title}
                  {currentSelectedSlot.partLabel ? ` — ${currentSelectedSlot.partLabel}` : ''}
                </div>
                <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  Sadece sen görebiliyorsun • Önemlileri Panoya Sabitle
                </span>
              </div>

              {currentSelectedSlot.clues.map((clue) => {
                const isPinned = pinnedClueIdSet.has(clue.id);
                return (
                  <div
                    key={clue.id}
                    className={`rounded-2xl border p-3.5 transition ${
                      isPinned
                        ? 'border-amber-400/70 bg-amber-500/8 dark:bg-amber-500/12'
                        : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="space-y-1.5 min-w-0">
                        {(clue.timeTag || clue.subjectTag) && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {clue.timeTag && (
                              <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                                🕒 {clue.timeTag}
                              </span>
                            )}
                            {clue.subjectTag && (
                              <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                                🏷️ {clue.subjectTag}
                              </span>
                            )}
                          </div>
                        )}
                        <p className="text-xs sm:text-sm text-zinc-800 dark:text-zinc-100 leading-relaxed">
                          {clue.text}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleTogglePinClue(currentSelectedSlot, clue)}
                        className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border transition ${
                          isPinned
                            ? 'bg-amber-500 text-zinc-950 border-amber-500 hover:bg-amber-400'
                            : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:border-amber-400'
                        }`}
                      >
                        {isPinned ? '📌 Panoda' : '📌 Sabitle'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 text-center text-xs text-zinc-500">
              Sana atanmış delil klasörü bulunamadı.
            </div>
          )}
        </div>
      )}

      {/* SEKME 2: 📌 ORTAK İPUCU PANOSU & KADEMELİ İPUÇLARI */}
      {activeTab === 'board' && (
        <div className="space-y-3.5">
          {/* Kademeli İpuçları Kutusu */}
          <div className="rounded-2xl border border-indigo-400/35 bg-indigo-500/8 dark:bg-indigo-500/12 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-indigo-900 dark:text-indigo-200">
                  💡 Ekip İpuçları ({revealedHints.length} / {Number(gs.maxHints ?? 2)})
                </div>
                <div className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                  Tıkanırsanız ortak ipucu açabilirsiniz (her ipucu -{scoringConfig.hintPenalty}{' '}
                  puan).
                </div>
              </div>
              {canOpenHint && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleRevealHint()}
                  className="px-3 py-1.5 rounded-xl text-xs font-black bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white shadow-sm transition"
                >
                  💡 İpucu Aç (-{scoringConfig.hintPenalty} Puan)
                </button>
              )}
            </div>

            {revealedHints.length > 0 && (
              <div className="space-y-1.5">
                {revealedHints.map((hint, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-white/90 dark:bg-zinc-900/90 border border-indigo-300/50 dark:border-indigo-500/40 px-3 py-2 text-xs text-zinc-800 dark:text-zinc-100"
                  >
                    <span className="font-black text-indigo-700 dark:text-indigo-300 mr-1.5">
                      İpucu #{idx + 1}:
                    </span>
                    {hint}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sabitlenen Delil Kartları */}
          {pinnedClues.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900/50 p-6 text-center space-y-1.5">
              <div className="text-2xl">📌</div>
              <div className="text-sm font-extrabold text-zinc-800 dark:text-zinc-200">
                Ortak Pano Henüz Boş
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                <strong>Dosyalarım</strong> sekmesinde önemli bulduğun kartları sabitle; böylece
                tüm ekip çelişkileri tek ekranda yan yana görebilir.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pinnedClues.map((item) => (
                <div
                  key={item.clueId}
                  className={`rounded-2xl border-2 p-3.5 transition ${
                    item.isContradiction
                      ? 'border-rose-500 bg-rose-500/10 dark:bg-rose-500/15'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                      <span className="px-2 py-0.5 rounded-lg font-extrabold bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
                        {item.folderIcon} {item.folderTitle}
                      </span>
                      {item.timeTag && (
                        <span className="px-2 py-0.5 rounded-lg font-mono font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                          🕒 {item.timeTag}
                        </span>
                      )}
                      {item.subjectTag && (
                        <span className="px-2 py-0.5 rounded-lg font-bold bg-amber-500/15 text-amber-800 dark:text-amber-200">
                          {item.subjectTag}
                        </span>
                      )}
                      {item.isContradiction && (
                        <span className="px-2 py-0.5 rounded-lg font-black bg-rose-500 text-white">
                          ⚠️ ÇELİŞKİ
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                      📌 {item.pinnedByName}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-zinc-800 dark:text-zinc-100 leading-relaxed">
                    {item.text}
                  </p>

                  {!isSpectator && (
                    <div className="flex items-center justify-end gap-2 mt-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleToggleContradiction(item.clueId)}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border transition ${
                          item.isContradiction
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:border-rose-400'
                        }`}
                      >
                        {item.isContradiction ? '⚠️ Çelişki İşaretli' : '⚠️ Çelişki İşaretle'}
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleRemovePin(item.clueId)}
                        className="px-2.5 py-1 rounded-xl text-[11px] font-bold text-zinc-500 hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400"
                      >
                        Kaldır
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SEKME 3: ⚖️ %100 ZORUNLU UZLAŞMA FİNALİ */}
      {activeTab === 'final' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-400/45 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-950 dark:text-amber-200">
            <strong>⚖️ %100 Uzlaşma Kuralı:</strong> Raporu teslim edebilmek için odadaki{' '}
            <strong>tüm aktif oyuncular ({players.length} kişi)</strong> 3 sorunun tamamında aynı
            şıkkı seçmelidir. Süre dolduğunda uzlaşılmamış sorular geçersiz sayılır!
          </div>

          {/* SORU 1: FAİL KİM? */}
          <ConsensusQuestionCard
            number={1}
            title="Fail Kim?"
            pointsLabel={`+${scoringConfig.culpritPoints} Puan (Zorunlu)`}
            consensus={consensus.culprit}
            votes={gs.votes?.culprit || {}}
            myUid={uid}
            isSpectator={isSpectator}
            players={players}
            options={(gs.suspects || []).map((s) => ({
              id: s.id,
              label: `${s.avatarEmoji} ${s.name}`,
              sublabel: s.role,
            }))}
            onVote={(choiceId) => void handleCastVote('culprit', choiceId)}
          />

          {/* SORU 2: ELE VEREN KESİN DELİL */}
          <ConsensusQuestionCard
            number={2}
            title="Ele Veren Kesin Delil"
            pointsLabel={`+${scoringConfig.evidencePoints} Puan`}
            consensus={consensus.evidence}
            votes={gs.votes?.evidence || {}}
            myUid={uid}
            isSpectator={isSpectator}
            players={players}
            options={(gs.evidenceOptions || []).map((o) => ({
              id: o.id,
              label: o.label,
            }))}
            onVote={(choiceId) => void handleCastVote('evidence', choiceId)}
          />

          {/* SORU 3: MOTİVASYON */}
          <ConsensusQuestionCard
            number={3}
            title="Motivasyon (Neden Yaptı?)"
            pointsLabel={`+${scoringConfig.motivePoints} Puan`}
            consensus={consensus.motive}
            votes={gs.votes?.motive || {}}
            myUid={uid}
            isSpectator={isSpectator}
            players={players}
            options={(gs.motiveOptions || []).map((o) => ({
              id: o.id,
              label: o.label,
            }))}
            onVote={(choiceId) => void handleCastVote('motive', choiceId)}
          />

          {/* Raporu Teslim Et Kilidi */}
          {!isSpectator && (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-2.5">
              <button
                type="button"
                disabled={!consensus.allUnanimous || actionBusy}
                onClick={() => void handleFinalizeReport('consensus')}
                className={`w-full py-3.5 px-5 rounded-2xl font-black text-base transition ${
                  consensus.allUnanimous
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-[0_4px_0_#047857] active:translate-y-0.5'
                    : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 cursor-not-allowed'
                }`}
              >
                {actionBusy
                  ? '📁 Rapor Teslim Ediliyor...'
                  : consensus.allUnanimous
                  ? '📁 %100 Uzlaşıldı — Raporu Teslim Et!'
                  : `🔒 Raporu Teslim Et (${unanimousQuestionCount}/3 Soruda Uzlaşıldı)`}
              </button>
              {!consensus.allUnanimous && (
                <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400">
                  Tek bir oyuncu bile farklı şıkta kalırsa teslim kilidi açılmaz — ekipçe ortak
                  kararda buluşun!
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// =========================================================================
// YARDIMCI BİLEŞEN: CANLI %100 UZLAŞMA SORU KARTI
// =========================================================================

interface ConsensusQuestionCardProps {
  number: number;
  title: string;
  pointsLabel: string;
  consensus: {
    isUnanimous: boolean;
    topChoiceCount: number;
    totalActive: number;
  };
  votes: Record<string, string>;
  myUid: string;
  isSpectator: boolean;
  players: Player[];
  options: Array<{ id: string; label: string; sublabel?: string }>;
  onVote: (choiceId: string) => void;
}

function ConsensusQuestionCard({
  number,
  title,
  pointsLabel,
  consensus,
  votes,
  myUid,
  isSpectator,
  players,
  options,
  onVote,
}: ConsensusQuestionCardProps) {
  const myPick = votes[myUid];

  return (
    <div
      className={`rounded-2xl border-2 p-3.5 sm:p-4 space-y-3 transition ${
        consensus.isUnanimous
          ? 'border-emerald-500/70 bg-emerald-500/6 dark:bg-emerald-500/10'
          : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-black text-zinc-900 dark:text-white">
            {number}) {title}
          </div>
          <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            {pointsLabel}
          </div>
        </div>

        <span
          className={`px-2.5 py-1 rounded-full text-[11px] font-black border ${
            consensus.isUnanimous
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
              : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40'
          }`}
        >
          {consensus.isUnanimous
            ? '✅ Uzlaşıldı'
            : `⚠️ Uzlaşma Bekleniyor (${consensus.topChoiceCount}/${consensus.totalActive})`}
        </span>
      </div>

      <div className="space-y-2">
        {options.map((opt) => {
          const voters = players.filter((p) => votes[p.uid] === opt.id);
          const isMine = myPick === opt.id;
          const isUnanimousChoice =
            consensus.isUnanimous && voters.length === consensus.totalActive && voters.length > 0;

          return (
            <button
              key={opt.id}
              type="button"
              disabled={isSpectator}
              onClick={() => onVote(opt.id)}
              className={`w-full text-left rounded-xl border-2 p-3 transition ${
                isUnanimousChoice
                  ? 'border-emerald-500 bg-emerald-500/15 dark:bg-emerald-500/20'
                  : isMine
                  ? 'border-indigo-500 bg-indigo-500/12 dark:bg-indigo-500/18'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 hover:border-indigo-400/70'
              } ${isSpectator ? 'cursor-default' : ''}`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-zinc-900 dark:text-white leading-snug">
                    {opt.label}
                  </div>
                  {opt.sublabel && (
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {opt.sublabel}
                    </div>
                  )}
                </div>

                {voters.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 shrink-0">
                    {voters.map((v) => (
                      <span
                        key={v.uid}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 shadow-xs"
                      >
                        <span>{v.avatar}</span>
                        <span className="max-w-[80px] truncate">{v.name}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
