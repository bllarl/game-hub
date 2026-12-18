import { useEffect, useMemo, useRef, useState } from 'react';
import { doc, runTransaction } from 'firebase/firestore';
import { db as firestoreDb } from '../../core/firebase';
import { AnimatedScoreBadge, GamePodium } from '../../core/components/GameUI';
import {
  LockedOptionBadge,
  ModeMaintenanceBanner,
  SetupModeSelector,
} from '../../core/components/GameSetupHelpers';
import { getNumParam } from '../../core/configSchema';
import { useAppConfig, useGameRuntimeConfig } from '../../core/useAppConfig';
import { getMuted, setMuted, sound } from '../../core/sound';
import { toServerTimestamps } from '../../core/clock';
import type { GameComponentProps } from '../../core/types';
import { EntityPicker, type PickedEntity } from './EntityPicker';
import {
  getPopularAnswersForQuestion,
  loadFootballDb,
  validateCriteriaAnswer,
  validateGridCellAnswer,
  type IndexedFootballDb,
} from './footballDb';
import {
  buildBalancedTeams,
  checkGridWinner,
  computeCriteriaRoundScoring,
  countGridCellsByTeam,
  generateCriteriaQuestions,
  generateGridBoard,
  generateOvertimeChallenge,
} from './generator';
import type {
  FootballDifficulty,
  FootballEra,
  FootballLeagueScope,
  FootballMode,
  FootballPairState,
  GridTeamId,
  OvertimeAnswer,
} from './types';

const DEFAULT_STATE: FootballPairState = {
  phase: 'setup',
  mode: 'criteria-pair',
  leagueScope: 'mixed',
  era: 'all',
  difficulty: 'medium',
  totalRounds: 8,
  turnDurationSec: 30,
  gridTurnDurationSec: 30,
  roundId: '',
  questions: [],
  currentIndex: 0,
  questionStartedAt: 0,
  answers: {},
  revealEntries: {},
  popularExamples: [],
  rowCriteria: [],
  colCriteria: [],
  gridCells: [],
  usedPlayerIds: [],
  teamXPlayers: [],
  teamOPlayers: [],
  teamXTurnCursor: 0,
  teamOTurnCursor: 0,
  activeTeam: 'X',
  activeTurnUid: '',
  turnStartedAt: 0,
  consecutiveMisses: 0,
  lastMoveNote: '',
  winningLine: [],
  winnerTeam: '',
  finishReason: '',
  overtime: null,
  scores: {},
  teamMoveTimeSumMs: { X: 0, O: 0 },
  teamMoveCount: { X: 0, O: 0 },
};

const GRID_SHORT_CLUB_LABELS: Record<string, string> = {
  '1. Fußballclub Heidenheim 1846': 'Heidenheim',
  'Thonon Évian Grand Genève FC': 'Évian TG',
  'Deportivo de La Coruña': 'Deportivo',
  'Eintracht Braunschweig': 'E. Braunschweig',
  'FC Sochaux-Montbéliard': 'Sochaux',
  'Gaziantepspor (- 2020)': 'Gaziantepspor',
  'RCD Espanyol Barcelona': 'Espanyol',
  'Delfino Pescara 1936': 'Pescara',
  'Kardemir Karabükspor': 'Karabükspor',
  'Mersin Talimyurdu SK': 'Mersin İY',
  'SpVgg Greuther Fürth': 'Greuther Fürth',
  'Paris Saint-Germain': 'Paris SG',
  'Eintracht Frankfurt': 'E. Frankfurt',
  'Kayseri Erciyesspor': 'K. Erciyesspor',
  'Queens Park Rangers': 'QPR',
  'Fortuna Düsseldorf': 'F. Düsseldorf',
  'Pisa Sporting Club': 'Pisa SC',
  'Borussia Dortmund': 'B. Dortmund',
  'Borussia Mönchengladbach': 'B. M\'gladbach',
  'Manchester United': 'Man. United',
  'Manchester City': 'Man. City',
  'Nottingham Forest': 'Nottm Forest',
  'Wolverhampton Wanderers': 'Wolves',
  'Tottenham Hotspur': 'Tottenham',
  'Brighton & Hove Albion': 'Brighton',
  'Olympique de Marseille': 'Marseille',
  'Olympique Lyonnais': 'Lyon',
  'İstanbul Başakşehir': 'Başakşehir',
};

function formatGridAxisLabel(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return '';
  return GRID_SHORT_CLUB_LABELS[trimmed] || trimmed;
}

function getCriteriaLabelSizeClass(label: string): string {
  return label.trim().length > 16 ? 'text-xs sm:text-sm' : 'text-sm sm:text-base';
}

function getNextConnectedTeamPlayer(
  teamUids: string[],
  cursor: number,
  activePlayerSet: Set<string>
): { uid: string; nextCursor: number } | null {
  const connected = teamUids.filter((id) => activePlayerSet.has(id));
  if (connected.length === 0) return null;
  const idx = Math.abs(cursor) % connected.length;
  return {
    uid: connected[idx],
    nextCursor: (idx + 1) % connected.length,
  };
}

function buildGridOutcome(
  winnerTeam: GridTeamId,
  teamXPlayers: string[],
  teamOPlayers: string[],
  cells: FootballPairState['gridCells'],
  reasonLabel: string
): {
  scores: Record<string, number>;
  outcome: NonNullable<FootballPairState['outcome']>;
} {
  const counts = countGridCellsByTeam(cells);
  const scores: Record<string, number> = {};
  const winPts = 300;
  const losePts = 100;
  teamXPlayers.forEach((id) => {
    scores[id] = (winnerTeam === 'X' ? winPts : losePts) + counts.X * 25;
  });
  teamOPlayers.forEach((id) => {
    scores[id] = (winnerTeam === 'O' ? winPts : losePts) + counts.O * 25;
  });
  const winnerUids = winnerTeam === 'X' ? [...teamXPlayers] : [...teamOPlayers];
  const teamLabel = winnerTeam === 'X' ? '🔴 Kırmızı (X)' : '🔵 Mavi (O)';
  return {
    scores,
    outcome: {
      outcomeType: 'faction',
      winnerUids,
      scores,
      summaryLabel: `${teamLabel} kazandı (${counts.X}–${counts.O}) • ${reasonLabel}`,
    },
  };
}

export function FootballPair({
  room,
  uid,
  isHost,
  updateGameState,
  patchGameState,
  updateRoomStatus,
  promoteWaitingSpectators,
  showDraftModes,
}: GameComponentProps) {
  const { buildGameSnapshot, getResolvedGame } = useAppConfig();
  const resolvedGame = getResolvedGame('football-pair');
  const runtimeConfig = useGameRuntimeConfig('football-pair', room.gameState, {
    showDraftModes,
  });
  const gameParams = runtimeConfig.params;

  const leagueScopeOpt = runtimeConfig.getOption<FootballLeagueScope>('leagueScope');
  const eraOpt = runtimeConfig.getOption<FootballEra>('era');
  const difficultyOpt = runtimeConfig.getOption<FootballDifficulty>('difficulty');
  const totalRoundsOpt = runtimeConfig.getOption<number>('totalRounds');
  const turnDurationOpt = runtimeConfig.getOption<number>('turnDurationSec');
  const gridTurnDurationOpt = runtimeConfig.getOption<number>('gridTurnDurationSec');

  const leagueScopeOptions = leagueScopeOpt?.options || ['super-lig', 'top-5', 'mixed'];
  const eraOptions = eraOpt?.options || ['active', 'all'];
  const difficultyOptions = difficultyOpt?.options || ['easy', 'medium', 'hard'];
  const totalRoundsOptions = totalRoundsOpt?.options || [5, 8, 10, 15];
  const turnDurationOptions = turnDurationOpt?.options || [20, 30, 45];
  const gridTurnDurationOptions = gridTurnDurationOpt?.options || [20, 30, 45];

  const baseCorrectPoints = getNumParam(gameParams, 'baseCorrectPoints', 100);
  const uniqueBonusPoints = getNumParam(gameParams, 'uniqueBonusPoints', 50);
  const speedBonusMax = getNumParam(gameParams, 'speedBonusMax', 40);
  const revealDurationSec = getNumParam(gameParams, 'revealDurationSec', 6);
  const maxConsecutiveMisses = getNumParam(gameParams, 'maxConsecutiveMisses', 6);
  const overtimeDurationSec = getNumParam(gameParams, 'overtimeDurationSec', 25);

  const [db, setDb] = useState<IndexedFootballDb | null>(null);
  const [dbError, setDbError] = useState<string>('');
  const [dbReloadTick, setDbReloadTick] = useState(0);

  const [muted, setMutedState] = useState<boolean>(getMuted());
  const [timeLeft, setTimeLeft] = useState<number>(30);
  const [selectedCellIdx, setSelectedCellIdx] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Veritabanını yalnızca bu oyuna girildiğinde lazily yükle
  useEffect(() => {
    let cancelled = false;
    setDbError('');
    loadFootballDb(dbReloadTick > 0)
      .then((loaded) => {
        if (!cancelled) setDb(loaded);
      })
      .catch((err) => {
        if (!cancelled) {
          setDbError(
            err instanceof Error ? err.message : 'Futbol veritabanı yüklenemedi.'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [dbReloadTick]);

  const rawState = room.gameState as Partial<FootballPairState> | undefined;
  const state: FootballPairState = rawState?.phase
    ? {
        ...DEFAULT_STATE,
        ...(rawState as FootballPairState),
      }
    : {
        ...DEFAULT_STATE,
        mode:
          runtimeConfig.defaultModeId === 'grid-duel' ? 'grid-duel' : 'criteria-pair',
        leagueScope: (leagueScopeOpt?.defaultValue || 'mixed') as FootballLeagueScope,
        era: (eraOpt?.defaultValue || 'all') as FootballEra,
        difficulty: (difficultyOpt?.defaultValue || 'medium') as FootballDifficulty,
        totalRounds: Number(totalRoundsOpt?.defaultValue || 8),
        turnDurationSec: Number(turnDurationOpt?.defaultValue || 30),
        gridTurnDurationSec: Number(gridTurnDurationOpt?.defaultValue || 30),
        ...(rawState || {}),
      };

  const isSetupPhase = state.phase === 'setup';
  const rawMode: FootballMode =
    state.mode === 'grid-duel' ? 'grid-duel' : 'criteria-pair';
  const mode: FootballMode = isSetupPhase
    ? runtimeConfig.isModeSelectable(rawMode)
      ? rawMode
      : runtimeConfig.defaultModeId === 'grid-duel'
      ? 'grid-duel'
      : 'criteria-pair'
    : rawMode;

  const leagueScope: FootballLeagueScope = isSetupPhase
    ? ((leagueScopeOpt ? leagueScopeOpt.resolve(state.leagueScope) : state.leagueScope) as FootballLeagueScope)
    : state.leagueScope;
  const era: FootballEra = isSetupPhase
    ? ((eraOpt ? eraOpt.resolve(state.era) : state.era) as FootballEra)
    : state.era;
  const difficulty: FootballDifficulty = isSetupPhase
    ? ((difficultyOpt ? difficultyOpt.resolve(state.difficulty) : state.difficulty) as FootballDifficulty)
    : state.difficulty;
  const totalRounds = isSetupPhase
    ? Number(totalRoundsOpt ? totalRoundsOpt.resolve(state.totalRounds) : state.totalRounds)
    : state.totalRounds;
  const turnDurationSec = isSetupPhase
    ? Number(turnDurationOpt ? turnDurationOpt.resolve(state.turnDurationSec) : state.turnDurationSec)
    : state.turnDurationSec;
  const gridTurnDurationSec = isSetupPhase
    ? Number(
        gridTurnDurationOpt
          ? gridTurnDurationOpt.resolve(state.gridTurnDurationSec)
          : state.gridTurnDurationSec
      )
    : state.gridTurnDurationSec;

  const players = useMemo(() => Object.values(room.players || {}), [room.players]);
  const activePlayerSet = useMemo(() => new Set(players.map((p) => p.uid)), [players]);
  const isActivePlayer = Boolean(room.players?.[uid]);
  const isMarathonActive = room.marathon?.status === 'ACTIVE';

  const busyRef = useRef(false);
  const timeoutLockRef = useRef('');
  const prevPhaseRef = useRef(state.phase);
  const stateRef = useRef(state);
  const playersRef = useRef(players);
  const dbRef = useRef(db);

  stateRef.current = state;
  playersRef.current = players;
  dbRef.current = db;

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  }

  // Faz geçişlerinde yerel seçili hücre / hata temizliği ve bitiş sesi
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;
    if (prev !== 'finished' && state.phase === 'finished') {
      sound.win();
    }
    if (state.phase !== 'grid_playing') {
      setSelectedCellIdx(null);
    }
    setActionError('');
  }, [state.phase, state.currentIndex, state.activeTurnUid, state.overtime?.round]);

  // Canlı geri sayım sayacı (Kriter Çifti question, 3x3 grid_playing, overtime)
  const activeDurationSec =
    state.phase === 'question'
      ? Math.max(10, state.turnDurationSec || turnDurationSec)
      : state.phase === 'grid_playing'
      ? Math.max(10, state.gridTurnDurationSec || gridTurnDurationSec)
      : state.phase === 'overtime'
      ? Math.max(10, overtimeDurationSec)
      : 0;

  useEffect(() => {
    if (
      state.phase !== 'question' &&
      state.phase !== 'grid_playing' &&
      state.phase !== 'overtime'
    ) {
      setTimeLeft(0);
      return;
    }

    const tick = () => {
      const now = Date.now();
      let remaining = activeDurationSec;

      if (state.phase === 'question' && state.questionStartedAt > 0) {
        remaining = Math.max(
          0,
          Math.ceil(activeDurationSec - (now - state.questionStartedAt) / 1000)
        );
      } else if (state.phase === 'grid_playing' && state.turnStartedAt > 0) {
        remaining = Math.max(
          0,
          Math.ceil(activeDurationSec - (now - state.turnStartedAt) / 1000)
        );
      } else if (state.phase === 'overtime' && state.overtime?.endsAt) {
        remaining = Math.max(0, Math.ceil((state.overtime.endsAt - now) / 1000));
      }

      setTimeLeft(remaining);

      if (remaining <= 0 && isHost) {
        const key = `${state.phase}:${state.roundId}:${state.currentIndex}:${state.turnStartedAt}:${state.overtime?.round || 0}`;
        if (timeoutLockRef.current !== key) {
          timeoutLockRef.current = key;
          if (state.phase === 'question') {
            void handleRevealCriteriaRound(true);
          } else if (state.phase === 'grid_playing') {
            void handleGridTimeout();
          } else if (state.phase === 'overtime') {
            void handleResolveOvertime(true);
          }
        }
      }
    };

    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [
    state.phase,
    state.roundId,
    state.currentIndex,
    state.questionStartedAt,
    state.turnStartedAt,
    state.overtime?.round,
    state.overtime?.endsAt,
    activeDurationSec,
    isHost,
  ]);

  // 3x3 Izgara: Sıradaki oyuncu odadan ayrılırsa veya bir takım tamamen düşerse host otomatik kurtarır
  useEffect(() => {
    if (!isHost || state.phase !== 'grid_playing') return;
    const xAlive = state.teamXPlayers.filter((id) => activePlayerSet.has(id));
    const oAlive = state.teamOPlayers.filter((id) => activePlayerSet.has(id));

    if (xAlive.length === 0 && oAlive.length > 0) {
      const { scores, outcome } = buildGridOutcome(
        'O',
        state.teamXPlayers,
        state.teamOPlayers,
        state.gridCells,
        'Rakip takım odadan ayrıldı'
      );
      void updateGameState({
        ...state,
        phase: 'finished',
        winnerTeam: 'O',
        finishReason: 'opponent_left',
        scores,
        outcome,
      });
      return;
    }

    if (oAlive.length === 0 && xAlive.length > 0) {
      const { scores, outcome } = buildGridOutcome(
        'X',
        state.teamXPlayers,
        state.teamOPlayers,
        state.gridCells,
        'Rakip takım odadan ayrıldı'
      );
      void updateGameState({
        ...state,
        phase: 'finished',
        winnerTeam: 'X',
        finishReason: 'opponent_left',
        scores,
        outcome,
      });
      return;
    }

    if (state.activeTurnUid && !activePlayerSet.has(state.activeTurnUid)) {
      const teamList = state.activeTeam === 'X' ? state.teamXPlayers : state.teamOPlayers;
      const curCursor =
        state.activeTeam === 'X' ? state.teamXTurnCursor : state.teamOTurnCursor;
      const next = getNextConnectedTeamPlayer(teamList, curCursor, activePlayerSet);
      if (next) {
        void updateGameState({
          ...state,
          activeTurnUid: next.uid,
          ...(state.activeTeam === 'X'
            ? { teamXTurnCursor: next.nextCursor }
            : { teamOTurnCursor: next.nextCursor }),
          turnStartedAt: Date.now(),
          lastMoveNote: '⚡ Sıradaki oyuncu ayrıldığı için sıra takım arkadaşına devredildi.',
        });
      }
    }
  }, [
    isHost,
    state.phase,
    state.activeTurnUid,
    state.activeTeam,
    state.teamXPlayers,
    state.teamOPlayers,
    activePlayerSet,
  ]);

  // Mod 1 Reveal otomatik geçiş zamanlayıcısı (host)
  useEffect(() => {
    if (!isHost || state.phase !== 'reveal' || revealDurationSec <= 0) return;
    const t = setTimeout(() => {
      void handleNextCriteriaRound();
    }, revealDurationSec * 1000);
    return () => clearTimeout(t);
  }, [isHost, state.phase, state.currentIndex, revealDurationSec]);

  // Overtime: her iki takım da cevabını kilitlediyse anında çöz
  useEffect(() => {
    if (!isHost || state.phase !== 'overtime' || !state.overtime) return;
    const ans = state.overtime.answers || {};
    if (ans.X && ans.O) {
      const timer = setTimeout(() => {
        void handleResolveOvertime(false);
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [isHost, state.phase, state.overtime?.round, state.overtime?.answers?.X, state.overtime?.answers?.O]);

  // --- OYUNU BAŞLAT ---
  async function handleStartGame() {
    if (!isHost || busyRef.current) return;
    const indexed = dbRef.current;
    if (!indexed) {
      setActionError('Futbol veritabanı henüz yükleniyor, birkaç saniye bekle.');
      return;
    }
    if (resolvedGame?.status === 'hidden' && !showDraftModes) {
      setActionError('Bu oyun şu an kullanıma kapalı.');
      return;
    }
    if (!runtimeConfig.hasPlayableMode) {
      setActionError(runtimeConfig.maintenanceBannerMessage || 'Bu oyun şu an bakımda.');
      return;
    }

    const activePlayers = playersRef.current;
    const chosenMode: FootballMode = runtimeConfig.isModeSelectable(mode)
      ? mode
      : runtimeConfig.defaultModeId === 'grid-duel'
      ? 'grid-duel'
      : 'criteria-pair';

    if (chosenMode === 'grid-duel' && (activePlayers.length < 2 || activePlayers.length > 8)) {
      setActionError('3×3 Futbol Izgarası 2–8 oyuncuyla oynanır.');
      return;
    }

    const chosenScope = (
      leagueScopeOpt ? leagueScopeOpt.resolve(leagueScope) : leagueScope
    ) as FootballLeagueScope;
    const chosenEra = (eraOpt ? eraOpt.resolve(era) : era) as FootballEra;
    const chosenDiff = (
      difficultyOpt ? difficultyOpt.resolve(difficulty) : difficulty
    ) as FootballDifficulty;
    const chosenRounds = Number(
      totalRoundsOpt ? totalRoundsOpt.resolve(totalRounds) : totalRounds
    );
    const chosenTurnDur = Number(
      turnDurationOpt ? turnDurationOpt.resolve(turnDurationSec) : turnDurationSec
    );
    const chosenGridDur = Number(
      gridTurnDurationOpt
        ? gridTurnDurationOpt.resolve(gridTurnDurationSec)
        : gridTurnDurationSec
    );

    busyRef.current = true;
    setActionError('');
    timeoutLockRef.current = '';

    try {
      const now = Date.now();
      const roundId = `fp_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const initialScores: Record<string, number> = {};
      activePlayers.forEach((p) => {
        initialScores[p.uid] = 0;
      });
      const snapshot = buildGameSnapshot('football-pair', chosenMode);
      sound.swoosh();

      if (chosenMode === 'criteria-pair') {
        const questions = generateCriteriaQuestions(indexed, {
          count: chosenRounds,
          leagueScope: chosenScope,
          era: chosenEra,
          difficulty: chosenDiff,
        });
        if (questions.length === 0) {
          throw new Error('Seçilen filtreler için uygun soru üretilemedi.');
        }

        await updateGameState({
          ...DEFAULT_STATE,
          phase: 'question',
          mode: 'criteria-pair',
          leagueScope: chosenScope,
          era: chosenEra,
          difficulty: chosenDiff,
          totalRounds: questions.length,
          turnDurationSec: chosenTurnDur,
          gridTurnDurationSec: chosenGridDur,
          roundId,
          questions,
          currentIndex: 0,
          questionStartedAt: now,
          answers: {},
          revealEntries: {},
          popularExamples: [],
          scores: initialScores,
          briefingPassed: true,
          configSnapshot: snapshot,
        });
      } else {
        const board = generateGridBoard(indexed, {
          leagueScope: chosenScope,
          era: chosenEra,
          difficulty: chosenDiff,
        });
        const orderedUids = [...activePlayers]
          .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0))
          .map((p) => p.uid);
        const { teamXPlayers, teamOPlayers } = buildBalancedTeams(orderedUids);
        const firstUid = teamXPlayers[0] || orderedUids[0];

        await updateGameState({
          ...DEFAULT_STATE,
          phase: 'grid_playing',
          mode: 'grid-duel',
          leagueScope: chosenScope,
          era: chosenEra,
          difficulty: chosenDiff,
          totalRounds: 9,
          turnDurationSec: chosenTurnDur,
          gridTurnDurationSec: chosenGridDur,
          roundId,
          rowCriteria: board.rowCriteria,
          colCriteria: board.colCriteria,
          gridCells: board.cells,
          usedPlayerIds: [],
          teamXPlayers,
          teamOPlayers,
          teamXTurnCursor: teamXPlayers.length > 1 ? 1 : 0,
          teamOTurnCursor: 0,
          activeTeam: 'X',
          activeTurnUid: firstUid,
          turnStartedAt: now,
          consecutiveMisses: 0,
          lastMoveNote: '⚽ Maç başladı! İlk hamle 🔴 Kırmızı (X) tarafında.',
          winningLine: [],
          winnerTeam: '',
          finishReason: '',
          overtime: null,
          scores: initialScores,
          teamMoveTimeSumMs: { X: 0, O: 0 },
          teamMoveCount: { X: 0, O: 0 },
          briefingPassed: true,
          configSnapshot: snapshot,
        });
      }
    } catch (err) {
      console.error('FootballPair start failed:', err);
      setActionError(
        err instanceof Error ? err.message : 'Oyun başlatılamadı, tekrar dene.'
      );
    } finally {
      busyRef.current = false;
    }
  }

  // --- MOD 1: CEVAP SEÇ / DEĞİŞTİR ---
  async function handleSelectCriteriaAnswer(entity: PickedEntity) {
    const latest = stateRef.current;
    if (!isActivePlayer || latest.phase !== 'question' || submitting) return;
    setSubmitting(true);
    try {
      sound.select();
      await patchGameState(`answers.${uid}`, {
        entityId: entity.id,
        entityName: entity.name,
        submittedAt: Date.now(),
      });
    } catch (err) {
      console.error('Criteria answer patch failed:', err);
      setActionError('Cevabın gönderilemedi, tekrar dene.');
    } finally {
      setSubmitting(false);
    }
  }

  // --- MOD 1: CEVABI AÇIKLA (Host, tüm aktif oyuncular seçmeden kilitli!) ---
  async function handleRevealCriteriaRound(force = false) {
    const latest = stateRef.current;
    const indexed = dbRef.current;
    const activePlayers = playersRef.current;
    if (!isHost || latest.phase !== 'question' || !indexed || busyRef.current) return;

    const everyoneAnswered =
      activePlayers.length > 0 &&
      activePlayers.every((p) => Boolean(latest.answers?.[p.uid]?.entityId));
    if (!force && !everyoneAnswered) return;

    const currentQuestion = latest.questions[latest.currentIndex];
    if (!currentQuestion) return;

    busyRef.current = true;
    try {
      const revealEntries = computeCriteriaRoundScoring({
        indexed,
        question: currentQuestion,
        playerUids: activePlayers.map((p) => p.uid),
        answers: latest.answers || {},
        questionStartedAt: latest.questionStartedAt || Date.now(),
        turnDurationSec: latest.turnDurationSec || turnDurationSec,
        basePoints: baseCorrectPoints,
        uniqueBonus: uniqueBonusPoints,
        speedBonusMax,
      });

      const nextScores: Record<string, number> = { ...(latest.scores || {}) };
      activePlayers.forEach((p) => {
        nextScores[p.uid] =
          (nextScores[p.uid] || 0) + (revealEntries[p.uid]?.totalPoints || 0);
      });

      const popularExamples = getPopularAnswersForQuestion(indexed, currentQuestion, 6);
      sound.swoosh();

      await updateGameState({
        ...latest,
        phase: 'reveal',
        revealEntries,
        popularExamples,
        scores: nextScores,
      });
    } catch (err) {
      console.error('Reveal criteria round failed:', err);
    } finally {
      busyRef.current = false;
    }
  }

  // --- MOD 1: SONRAKİ TUR VEYA FİNAL ---
  async function handleNextCriteriaRound() {
    const latest = stateRef.current;
    if (!isHost || latest.phase !== 'reveal' || busyRef.current) return;
    busyRef.current = true;

    try {
      const nextIdx = latest.currentIndex + 1;
      if (nextIdx >= latest.questions.length) {
        const finalScores = latest.scores || {};
        const maxScore = Math.max(
          0,
          ...playersRef.current.map((p) => Number(finalScores[p.uid] || 0))
        );
        const winnerUids =
          maxScore > 0
            ? playersRef.current
                .filter((p) => Number(finalScores[p.uid] || 0) === maxScore)
                .map((p) => p.uid)
            : [];

        await updateGameState({
          ...latest,
          phase: 'finished',
          outcome: {
            outcomeType: 'ranked',
            winnerUids,
            scores: finalScores,
            summaryLabel: `Kriter Çifti tamamlandı (${latest.questions.length} tur)`,
          },
        });
      } else {
        if (promoteWaitingSpectators) {
          await promoteWaitingSpectators();
        }
        timeoutLockRef.current = '';
        sound.swoosh();
        await updateGameState({
          ...latest,
          phase: 'question',
          currentIndex: nextIdx,
          questionStartedAt: Date.now(),
          answers: {},
          revealEntries: {},
          popularExamples: [],
        });
      }
    } catch (err) {
      console.error('Next criteria round failed:', err);
    } finally {
      busyRef.current = false;
    }
  }

  // --- MOD 2: 3x3 HÜCRE HAMLESİ (ATOMİK FIRESTORE TRANSACTION) ---
  async function handleSubmitGridMove(cellIndex: number, entity: PickedEntity) {
    const indexed = dbRef.current;
    if (!indexed || !isActivePlayer || submitting) return;

    setSubmitting(true);
    setActionError('');

    try {
      const roomDocRef = doc(firestoreDb, 'rooms', room.roomCode);
      const outcomeSoundRef: { kind: 'correct' | 'wrong' | 'win' | null; msg?: string } = {
        kind: null,
      };

      await runTransaction(firestoreDb, async (tx) => {
        const snap = await tx.get(roomDocRef);
        if (!snap.exists()) return;
        const roomData = snap.data() as {
          players?: Record<string, { uid: string; name: string }>;
          gameState?: FootballPairState;
        };
        const gs = roomData.gameState;
        if (!gs || gs.phase !== 'grid_playing') return;
        if (gs.activeTurnUid !== uid) {
          outcomeSoundRef.msg = 'Şu an hamle sırası sende değil!';
          return;
        }
        const cell = gs.gridCells?.[cellIndex];
        if (!cell || cell.owner !== null) {
          outcomeSoundRef.msg = 'Bu hücre zaten dolu!';
          return;
        }

        const rowCrit = gs.rowCriteria?.[cell.row];
        const colCrit = gs.colCriteria?.[cell.col];
        if (!rowCrit || !colCrit) return;

        const check = validateGridCellAnswer(
          indexed,
          rowCrit,
          colCrit,
          entity.id,
          gs.usedPlayerIds || []
        );

        if (check.reason === 'duplicate') {
          outcomeSoundRef.msg = 'Bu futbolcu bu maçta zaten kullanıldı, başka bir futbolcu seç!';
          return;
        }

        const now = Date.now();
        const actorName = roomData.players?.[uid]?.name || 'Oyuncu';
        const curTeam: GridTeamId = gs.activeTeam === 'O' ? 'O' : 'X';
        const nextTeam: GridTeamId = curTeam === 'X' ? 'O' : 'X';
        const livePlayerSet = new Set(Object.keys(roomData.players || {}));
        const nextTeamList = nextTeam === 'X' ? gs.teamXPlayers : gs.teamOPlayers;
        const nextTeamCursor =
          nextTeam === 'X' ? gs.teamXTurnCursor || 0 : gs.teamOTurnCursor || 0;
        const nextActor = getNextConnectedTeamPlayer(
          nextTeamList,
          nextTeamCursor,
          livePlayerSet
        );

        const moveElapsedMs = Math.max(500, now - (gs.turnStartedAt || now));
        const nextMoveTimeSum = {
          X: Number(gs.teamMoveTimeSumMs?.X || 0) + (curTeam === 'X' ? moveElapsedMs : 0),
          O: Number(gs.teamMoveTimeSumMs?.O || 0) + (curTeam === 'O' ? moveElapsedMs : 0),
        };
        const nextMoveCount = {
          X: Number(gs.teamMoveCount?.X || 0) + (curTeam === 'X' ? 1 : 0),
          O: Number(gs.teamMoveCount?.O || 0) + (curTeam === 'O' ? 1 : 0),
        };

        const nextCells = gs.gridCells.map((c) => ({ ...c }));
        let nextUsed = [...(gs.usedPlayerIds || [])];
        let nextMisses = gs.consecutiveMisses || 0;
        let note = '';

        if (check.valid) {
          nextCells[cellIndex] = {
            ...cell,
            owner: curTeam,
            playerId: entity.id,
            playerName: check.playerName,
            proof: check.proof,
            claimedByUid: uid,
            claimedAt: now,
          };
          nextUsed = [...nextUsed, entity.id];
          nextMisses = 0;
          note = `✅ ${actorName} (${curTeam}): ${check.playerName} ile [${rowCrit.label} × ${colCrit.label}] hücresini aldı!`;
          outcomeSoundRef.kind = 'correct';
        } else {
          nextMisses += 1;
          note = `❌ ${actorName} (${curTeam}): ${check.playerName || entity.name} bu hücreye uymuyor — sıra ${nextTeam === 'X' ? '🔴 Kırmızı (X)' : '🔵 Mavi (O)'} tarafında!`;
          outcomeSoundRef.kind = 'wrong';
        }

        // 1. 3'lü kazanma kontrolü
        const lineCheck = checkGridWinner(nextCells);
        if (lineCheck.winner) {
          const { scores, outcome } = buildGridOutcome(
            lineCheck.winner,
            gs.teamXPlayers,
            gs.teamOPlayers,
            nextCells,
            '3’lü seriyle zafer'
          );
          outcomeSoundRef.kind = 'win';
          tx.update(roomDocRef, {
            gameState: toServerTimestamps({
              ...gs,
              phase: 'finished',
              gridCells: nextCells,
              usedPlayerIds: nextUsed,
              consecutiveMisses: nextMisses,
              lastMoveNote: note,
              winningLine: lineCheck.winningLine,
              winnerTeam: lineCheck.winner,
              finishReason: 'line_win',
              scores,
              teamMoveTimeSumMs: nextMoveTimeSum,
              teamMoveCount: nextMoveCount,
              outcome,
            }),
          });
          return;
        }

        // 2. 9 hücre doldu mu veya art arda hata limiti doldu mu?
        const counts = countGridCellsByTeam(nextCells);
        const boardEnded =
          counts.empty === 0 || nextMisses >= maxConsecutiveMisses;

        if (boardEnded) {
          if (counts.X !== counts.O) {
            const majorityWinner: GridTeamId = counts.X > counts.O ? 'X' : 'O';
            const reasonTxt =
              counts.empty === 0
                ? 'Tahta doldu — hücre üstünlüğü'
                : 'Art arda hata limiti — hücre üstünlüğü';
            const { scores, outcome } = buildGridOutcome(
              majorityWinner,
              gs.teamXPlayers,
              gs.teamOPlayers,
              nextCells,
              reasonTxt
            );
            outcomeSoundRef.kind = 'win';
            tx.update(roomDocRef, {
              gameState: toServerTimestamps({
                ...gs,
                phase: 'finished',
                gridCells: nextCells,
                usedPlayerIds: nextUsed,
                consecutiveMisses: nextMisses,
                lastMoveNote: note,
                winningLine: [],
                winnerTeam: majorityWinner,
                finishReason: counts.empty === 0 ? 'board_full' : 'miss_limit',
                scores,
                teamMoveTimeSumMs: nextMoveTimeSum,
                teamMoveCount: nextMoveCount,
                outcome,
              }),
            });
            return;
          }

          // Hücreler EŞİT -> ⚡ ANİ ÖLÜM UZATMASI (SUDDEN DEATH)
          const otQ = generateOvertimeChallenge(indexed, {
            leagueScope: gs.leagueScope,
            era: gs.era,
            usedPlayerIds: nextUsed,
          });
          tx.update(roomDocRef, {
            gameState: toServerTimestamps({
              ...gs,
              phase: 'overtime',
              gridCells: nextCells,
              usedPlayerIds: nextUsed,
              consecutiveMisses: nextMisses,
              lastMoveNote: `⚡ Eşitlik (${counts.X}–${counts.O})! Ani Ölüm Uzatması başlıyor!`,
              overtime: {
                round: 1,
                question: otQ,
                startedAt: now,
                endsAt: now + overtimeDurationSec * 1000,
                answers: {},
              },
              teamMoveTimeSumMs: nextMoveTimeSum,
              teamMoveCount: nextMoveCount,
            }),
          });
          return;
        }

        // 3. Normal sıra geçişi
        tx.update(roomDocRef, {
          gameState: toServerTimestamps({
            ...gs,
            gridCells: nextCells,
            usedPlayerIds: nextUsed,
            consecutiveMisses: nextMisses,
            activeTeam: nextTeam,
            activeTurnUid: nextActor?.uid || gs.activeTurnUid,
            ...(nextTeam === 'X'
              ? { teamXTurnCursor: nextActor?.nextCursor ?? gs.teamXTurnCursor }
              : { teamOTurnCursor: nextActor?.nextCursor ?? gs.teamOTurnCursor }),
            turnStartedAt: now,
            lastMoveNote: note,
            teamMoveTimeSumMs: nextMoveTimeSum,
            teamMoveCount: nextMoveCount,
          }),
        });
      });

      if (outcomeSoundRef.msg) {
        setActionError(outcomeSoundRef.msg);
        sound.wrong();
      } else if (outcomeSoundRef.kind === 'correct') {
        sound.correct(1);
        setSelectedCellIdx(null);
      } else if (outcomeSoundRef.kind === 'wrong') {
        sound.wrong();
        setSelectedCellIdx(null);
      }
    } catch (err) {
      console.error('Grid move transaction failed:', err);
      setActionError('Hamle işlenemedi, tekrar dene.');
    } finally {
      setSubmitting(false);
    }
  }

  // --- MOD 2: SÜRE DOLUMU (Host atomik transaction) ---
  async function handleGridTimeout() {
    const indexed = dbRef.current;
    if (!isHost || !indexed || busyRef.current) return;
    busyRef.current = true;
    try {
      const roomDocRef = doc(firestoreDb, 'rooms', room.roomCode);
      await runTransaction(firestoreDb, async (tx) => {
        const snap = await tx.get(roomDocRef);
        if (!snap.exists()) return;
        const roomData = snap.data() as {
          players?: Record<string, { uid: string; name: string }>;
          gameState?: FootballPairState;
        };
        const gs = roomData.gameState;
        if (!gs || gs.phase !== 'grid_playing') return;

        const now = Date.now();
        const durMs = Math.max(10, gs.gridTurnDurationSec || gridTurnDurationSec) * 1000;
        if (now - (gs.turnStartedAt || 0) < durMs - 400) return;

        const curTeam: GridTeamId = gs.activeTeam === 'O' ? 'O' : 'X';
        const nextTeam: GridTeamId = curTeam === 'X' ? 'O' : 'X';
        const nextMisses = (gs.consecutiveMisses || 0) + 1;
        const actorName = roomData.players?.[gs.activeTurnUid]?.name || 'Oyuncu';
        const note = `⏱️ ${actorName} (${curTeam}) süresi doldu — sıra ${nextTeam === 'X' ? '🔴 Kırmızı (X)' : '🔵 Mavi (O)'} tarafında!`;

        const counts = countGridCellsByTeam(gs.gridCells || []);
        if (nextMisses >= maxConsecutiveMisses) {
          if (counts.X !== counts.O) {
            const majorityWinner: GridTeamId = counts.X > counts.O ? 'X' : 'O';
            const { scores, outcome } = buildGridOutcome(
              majorityWinner,
              gs.teamXPlayers,
              gs.teamOPlayers,
              gs.gridCells,
              'Art arda pas/hata limiti — hücre üstünlüğü'
            );
            tx.update(roomDocRef, {
              gameState: toServerTimestamps({
                ...gs,
                phase: 'finished',
                consecutiveMisses: nextMisses,
                lastMoveNote: note,
                winnerTeam: majorityWinner,
                finishReason: 'miss_limit',
                scores,
                outcome,
              }),
            });
            return;
          }

          const otQ = generateOvertimeChallenge(indexed, {
            leagueScope: gs.leagueScope,
            era: gs.era,
            usedPlayerIds: gs.usedPlayerIds || [],
          });
          tx.update(roomDocRef, {
            gameState: toServerTimestamps({
              ...gs,
              phase: 'overtime',
              consecutiveMisses: nextMisses,
              lastMoveNote: `⚡ Eşitlik (${counts.X}–${counts.O})! Ani Ölüm Uzatması başlıyor!`,
              overtime: {
                round: 1,
                question: otQ,
                startedAt: now,
                endsAt: now + overtimeDurationSec * 1000,
                answers: {},
              },
            }),
          });
          return;
        }

        const livePlayerSet = new Set(Object.keys(roomData.players || {}));
        const nextTeamList = nextTeam === 'X' ? gs.teamXPlayers : gs.teamOPlayers;
        const nextCursor =
          nextTeam === 'X' ? gs.teamXTurnCursor || 0 : gs.teamOTurnCursor || 0;
        const nextActor = getNextConnectedTeamPlayer(
          nextTeamList,
          nextCursor,
          livePlayerSet
        );

        tx.update(roomDocRef, {
          gameState: toServerTimestamps({
            ...gs,
            consecutiveMisses: nextMisses,
            activeTeam: nextTeam,
            activeTurnUid: nextActor?.uid || gs.activeTurnUid,
            ...(nextTeam === 'X'
              ? { teamXTurnCursor: nextActor?.nextCursor ?? gs.teamXTurnCursor }
              : { teamOTurnCursor: nextActor?.nextCursor ?? gs.teamOTurnCursor }),
            turnStartedAt: now,
            lastMoveNote: note,
          }),
        });
      });
    } catch (err) {
      console.error('Grid timeout transaction failed:', err);
    } finally {
      busyRef.current = false;
    }
  }

  // --- MOD 2: ANİ ÖLÜM UZATMASI CEVAP GÖNDER ---
  async function handleSubmitOvertimeAnswer(entity: PickedEntity) {
    const latest = stateRef.current;
    const indexed = dbRef.current;
    if (!indexed || !isActivePlayer || latest.phase !== 'overtime' || !latest.overtime || submitting) {
      return;
    }

    const myTeam: GridTeamId | null = latest.teamXPlayers.includes(uid)
      ? 'X'
      : latest.teamOPlayers.includes(uid)
      ? 'O'
      : null;
    if (!myTeam) return;

    if ((latest.usedPlayerIds || []).includes(entity.id)) {
      setActionError('Bu futbolcu maçta zaten kullanıldı, başka bir futbolcu seç!');
      sound.wrong();
      return;
    }

    setSubmitting(true);
    setActionError('');
    try {
      const check = validateCriteriaAnswer(indexed, latest.overtime.question, entity.id);
      const roomDocRef = doc(firestoreDb, 'rooms', room.roomCode);

      await runTransaction(firestoreDb, async (tx) => {
        const snap = await tx.get(roomDocRef);
        if (!snap.exists()) return;
        const gs = (snap.data() as { gameState?: FootballPairState }).gameState;
        if (!gs || gs.phase !== 'overtime' || !gs.overtime) return;
        if (gs.overtime.answers?.[myTeam]) return; // Takım zaten kilitlemiş

        const payload: OvertimeAnswer = {
          team: myTeam,
          uid,
          playerId: entity.id,
          playerName: check.entityName || entity.name,
          valid: check.valid,
          proof: check.proof,
          submittedAt: Date.now(),
        };

        tx.update(roomDocRef, {
          gameState: toServerTimestamps({
            ...gs,
            overtime: {
              ...gs.overtime,
              answers: {
                ...(gs.overtime.answers || {}),
                [myTeam]: payload,
              },
            },
          }),
        });
      });
      sound.select();
    } catch (err) {
      console.error('Overtime submit failed:', err);
      setActionError('Uzatma cevabı gönderilemedi, tekrar dene.');
    } finally {
      setSubmitting(false);
    }
  }

  // --- MOD 2: ANİ ÖLÜM UZATMASI ÇÖZÜMLE ---
  async function handleResolveOvertime(forceTimeout = false) {
    const latest = stateRef.current;
    const indexed = dbRef.current;
    if (!isHost || !indexed || latest.phase !== 'overtime' || !latest.overtime || busyRef.current) {
      return;
    }
    const ansX = latest.overtime.answers?.X;
    const ansO = latest.overtime.answers?.O;
    if (!forceTimeout && (!ansX || !ansO)) return;

    busyRef.current = true;
    try {
      const xValid = Boolean(ansX?.valid);
      const oValid = Boolean(ansO?.valid);
      let winner: GridTeamId | null = null;
      let reasonLabel = '';

      if (xValid && !oValid) {
        winner = 'X';
        reasonLabel = `⚡ Ani Ölüm Uzatması (${ansX!.playerName})`;
      } else if (oValid && !xValid) {
        winner = 'O';
        reasonLabel = `⚡ Ani Ölüm Uzatması (${ansO!.playerName})`;
      } else if (xValid && oValid) {
        winner = (ansX!.submittedAt || 0) <= (ansO!.submittedAt || 0) ? 'X' : 'O';
        const winAns = winner === 'X' ? ansX! : ansO!;
        reasonLabel = `⚡ Ani Ölüm Hız Zaferi (${winAns.playerName})`;
      }

      if (winner) {
        const { scores, outcome } = buildGridOutcome(
          winner,
          latest.teamXPlayers,
          latest.teamOPlayers,
          latest.gridCells,
          reasonLabel
        );
        await updateGameState({
          ...latest,
          phase: 'finished',
          winnerTeam: winner,
          finishReason: 'overtime_win',
          lastMoveNote: reasonLabel,
          scores,
          outcome,
        });
        return;
      }

      // İkisi de bilemedi: 3. uzatma turuna kadar yeni soru, sonrasında ortalama hamle hızı tiebreaker
      if (latest.overtime.round < 3) {
        const now = Date.now();
        const nextQ = generateOvertimeChallenge(indexed, {
          leagueScope: latest.leagueScope,
          era: latest.era,
          usedPlayerIds: latest.usedPlayerIds || [],
        });
        timeoutLockRef.current = '';
        await updateGameState({
          ...latest,
          lastMoveNote: `⚡ ${latest.overtime.round}. uzatma turunda kazanan çıkmadı — yeni kriter geliyor!`,
          overtime: {
            round: latest.overtime.round + 1,
            question: nextQ,
            startedAt: now,
            endsAt: now + overtimeDurationSec * 1000,
            answers: {},
          },
        });
      } else {
        const avgX =
          (latest.teamMoveTimeSumMs?.X || 0) / Math.max(1, latest.teamMoveCount?.X || 1);
        const avgO =
          (latest.teamMoveTimeSumMs?.O || 0) / Math.max(1, latest.teamMoveCount?.O || 1);
        const speedWinner: GridTeamId = avgX <= avgO ? 'X' : 'O';
        const { scores, outcome } = buildGridOutcome(
          speedWinner,
          latest.teamXPlayers,
          latest.teamOPlayers,
          latest.gridCells,
          '⚡ Ortalama hamle hızı tiebreaker'
        );
        await updateGameState({
          ...latest,
          phase: 'finished',
          winnerTeam: speedWinner,
          finishReason: 'overtime_speed_tiebreak',
          scores,
          outcome,
        });
      }
    } catch (err) {
      console.error('Resolve overtime failed:', err);
    } finally {
      busyRef.current = false;
    }
  }

  // --- YÜKLENİYOR / HATA / GİZLİ KORUMA ---
  if (resolvedGame?.status === 'hidden' && !showDraftModes) {
    return (
      <div className="p-6 rounded-3xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center space-y-3">
        <div className="text-3xl">🛠️</div>
        <h3 className="text-lg font-black text-zinc-900 dark:text-white">
          Bu oyun şu an kullanıma kapalı
        </h3>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Oyun hazır olduğunda vitrinde yerini alacaktır.
        </p>
        {isHost && (
          <button
            type="button"
            onClick={() => void updateRoomStatus('LOBBY')}
            className="px-5 py-2.5 rounded-full bg-indigo-600 text-white text-xs font-extrabold cursor-pointer"
          >
            Lobiye Dön
          </button>
        )}
      </div>
    );
  }

  if (dbError) {
    return (
      <div className="p-6 rounded-3xl bg-rose-500/10 border border-rose-400/40 text-center space-y-3">
        <div className="text-3xl">⚽</div>
        <div className="text-sm font-black text-rose-900 dark:text-rose-200">{dbError}</div>
        <button
          type="button"
          onClick={() => setDbReloadTick((t) => t + 1)}
          className="px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer"
        >
          Tekrar Dene
        </button>
      </div>
    );
  }

  if (!db) {
    return (
      <div className="p-8 rounded-3xl bg-zinc-100/80 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 text-center space-y-3 animate-pulse">
        <div className="text-4xl">⚽</div>
        <div className="text-sm font-extrabold text-zinc-800 dark:text-zinc-200">
          Futbol arşivi hazırlanıyor...
        </div>
        <div className="text-xs text-zinc-500 dark:text-zinc-400">
          Binlerce resmi kariyer kaydı belleğe alınıyor
        </div>
      </div>
    );
  }

  const TopBar = (
    <div className="flex items-center justify-between pb-3 mb-4 border-b border-zinc-200 dark:border-zinc-800/90">
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
          {mode === 'grid-duel' ? '3×3 Izgara' : 'Puanın'}
        </span>
        {mode === 'criteria-pair' && (
          <AnimatedScoreBadge score={state.scores?.[uid] || 0} accent="emerald" />
        )}
      </div>
      <button
        type="button"
        onClick={toggleMute}
        className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200 transition cursor-pointer"
      >
        {muted ? '🔇 Ses Kapalı' : '🔊 Ses Açık'}
      </button>
    </div>
  );

  // =========================================================================
  // 1. CANLI KURULUM EKRANI (SETUP)
  // =========================================================================
  if (state.phase === 'setup') {
    const gridCountInvalid = mode === 'grid-duel' && (players.length < 2 || players.length > 8);
    const canEditScope = leagueScopeOpt?.allowHostOverride !== false;
    const canEditEra = eraOpt?.allowHostOverride !== false;
    const canEditDiff = difficultyOpt?.allowHostOverride !== false;
    const canEditRounds = totalRoundsOpt?.allowHostOverride !== false;
    const canEditDur = turnDurationOpt?.allowHostOverride !== false;
    const canEditGridDur = gridTurnDurationOpt?.allowHostOverride !== false;

    const scopeLabel = (s: FootballLeagueScope) =>
      s === 'super-lig' ? '🇹🇷 Süper Lig Ağırlıklı' : s === 'top-5' ? '🌍 5 Büyük Lig' : '⚡ Karışık';
    const eraLabel = (e: FootballEra) => (e === 'active' ? '⚡ Güncel / Aktif' : '🏆 Efsaneler Dahil');
    const diffLabel = (d: FootballDifficulty) =>
      d === 'easy' ? '🌱 Kolay' : d === 'hard' ? '🔥 Zor' : '⚡ Orta';

    return (
      <div className="space-y-5 animate-fade-in-up">
        <div className="flex justify-between items-center gap-2">
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Futbol Bilgisi & Taktik
            </span>
            <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
              ⚽ Futbolcu Çifti
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!isHost && (
              <span className="hidden sm:inline-flex text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-400/35">
                👀 Canlı İzleme
              </span>
            )}
            <button
              type="button"
              onClick={toggleMute}
              className="text-xs font-bold px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              {muted ? '🔇' : '🔊'}
            </button>
          </div>
        </div>

        <p className="text-zinc-700 dark:text-zinc-300 text-sm font-medium leading-relaxed">
          {db.raw.meta.playerCount.toLocaleString('tr-TR')} doğrulanmış futbolcu ve{' '}
          {db.raw.meta.clubCount} kulüp kaydıyla sıfır tartışma! İster <b>Kriter Çifti</b> ile benzersiz cevap avına çık, ister <b>3×3 Futbol Izgarası</b>nda taktik düelloya gir.
        </p>

        {actionError && (
          <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold animate-shake">
            {actionError}
          </div>
        )}

        {!runtimeConfig.hasPlayableMode && (
          <ModeMaintenanceBanner message={runtimeConfig.maintenanceBannerMessage} />
        )}

        {/* ALT MOD SEÇİCİ */}
        {runtimeConfig.visibleModes.length > 0 && (
          <div className="space-y-2">
            <SetupModeSelector
              modes={runtimeConfig.visibleModes}
              selectedModeId={mode}
              isHost={isHost}
              accent="emerald"
              onSelect={(nextModeId) => {
                setActionError('');
                sound.select();
                void patchGameState('mode', nextModeId);
              }}
            />
            {gridCountInvalid && (
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 px-1">
                ⚠️ 3×3 Futbol Izgarası 2–8 oyuncuyla oynanır (odada şu an {players.length} kişi var).
              </p>
            )}
          </div>
        )}

        {/* LİG KAPSAMI */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              Lig Kapsamı
            </label>
            {!canEditScope && <LockedOptionBadge />}
          </div>
          <div
            className="grid gap-2"
            style={{
              gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, leagueScopeOptions.length))}, minmax(0, 1fr))`,
            }}
          >
            {leagueScopeOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={!isHost || !canEditScope}
                onClick={() => {
                  if (!isHost || !canEditScope) return;
                  sound.select();
                  void patchGameState('leagueScope', opt);
                }}
                className={`py-2.5 px-2 rounded-2xl font-extrabold text-xs border transition ${
                  isHost && canEditScope ? 'bento-press cursor-pointer' : 'cursor-default'
                } ${
                  leagueScope === opt
                    ? 'bg-emerald-600 dark:bg-emerald-500 border-emerald-700 dark:border-emerald-400 text-white dark:text-zinc-950 shadow-[0_3px_0_#065f46]'
                    : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                }`}
              >
                {scopeLabel(opt)}
              </button>
            ))}
          </div>
        </div>

        {/* DÖNEM & ZORLUK */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Dönem
              </label>
              {!canEditEra && <LockedOptionBadge />}
            </div>
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${Math.min(2, Math.max(1, eraOptions.length))}, minmax(0, 1fr))`,
              }}
            >
              {eraOptions.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  disabled={!isHost || !canEditEra}
                  onClick={() => {
                    if (!isHost || !canEditEra) return;
                    sound.select();
                    void patchGameState('era', opt);
                  }}
                  className={`py-2.5 px-2 rounded-full font-extrabold text-xs border transition ${
                    isHost && canEditEra ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    era === opt
                      ? 'bg-emerald-600 dark:bg-emerald-500 border-emerald-700 dark:border-emerald-400 text-white dark:text-zinc-950 shadow-[0_3px_0_#065f46]'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {eraLabel(opt)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                Zorluk
              </label>
              {!canEditDiff && <LockedOptionBadge />}
            </div>
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, difficultyOptions.length))}, minmax(0, 1fr))`,
              }}
            >
              {difficultyOptions.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  disabled={!isHost || !canEditDiff}
                  onClick={() => {
                    if (!isHost || !canEditDiff) return;
                    sound.select();
                    void patchGameState('difficulty', opt);
                  }}
                  className={`py-2.5 px-2 rounded-full font-extrabold text-xs border transition ${
                    isHost && canEditDiff ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    difficulty === opt
                      ? 'bg-emerald-600 dark:bg-emerald-500 border-emerald-700 dark:border-emerald-400 text-white dark:text-zinc-950 shadow-[0_3px_0_#065f46]'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {diffLabel(opt)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* MODA ÖZEL TUR / SÜRE AYARLARI */}
        {mode === 'criteria-pair' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                  Tur Sayısı
                </label>
                {!canEditRounds && <LockedOptionBadge />}
              </div>
              <div
                className="grid gap-2"
                style={{
                  gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, totalRoundsOptions.length))}, minmax(0, 1fr))`,
                }}
              >
                {totalRoundsOptions.map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={!isHost || !canEditRounds}
                    onClick={() => {
                      if (!isHost || !canEditRounds) return;
                      sound.select();
                      void patchGameState('totalRounds', n);
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-xs border transition ${
                      isHost && canEditRounds ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      totalRounds === n
                        ? 'bg-emerald-600 dark:bg-emerald-500 border-emerald-700 dark:border-emerald-400 text-white dark:text-zinc-950 shadow-[0_3px_0_#065f46]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    {n} Tur
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                  ⏱️ Tur Süresi
                </label>
                {!canEditDur && <LockedOptionBadge />}
              </div>
              <div
                className="grid gap-2"
                style={{
                  gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, turnDurationOptions.length))}, minmax(0, 1fr))`,
                }}
              >
                {turnDurationOptions.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={!isHost || !canEditDur}
                    onClick={() => {
                      if (!isHost || !canEditDur) return;
                      sound.select();
                      void patchGameState('turnDurationSec', sec);
                    }}
                    className={`py-2.5 rounded-full font-extrabold text-xs border transition ${
                      isHost && canEditDur ? 'bento-press cursor-pointer' : 'cursor-default'
                    } ${
                      turnDurationSec === sec
                        ? 'bg-emerald-600 dark:bg-emerald-500 border-emerald-700 dark:border-emerald-400 text-white dark:text-zinc-950 shadow-[0_3px_0_#065f46]'
                        : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                    }`}
                  >
                    {sec} sn
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                ⏱️ 3×3 Hamle Süresi
              </label>
              {!canEditGridDur && <LockedOptionBadge />}
            </div>
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, gridTurnDurationOptions.length))}, minmax(0, 1fr))`,
              }}
            >
              {gridTurnDurationOptions.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={!isHost || !canEditGridDur}
                  onClick={() => {
                    if (!isHost || !canEditGridDur) return;
                    sound.select();
                    void patchGameState('gridTurnDurationSec', sec);
                  }}
                  className={`py-2.5 rounded-full font-extrabold text-xs border transition ${
                    isHost && canEditGridDur ? 'bento-press cursor-pointer' : 'cursor-default'
                  } ${
                    gridTurnDurationSec === sec
                      ? 'bg-emerald-600 dark:bg-emerald-500 border-emerald-700 dark:border-emerald-400 text-white dark:text-zinc-950 shadow-[0_3px_0_#065f46]'
                      : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                  }`}
                >
                  {sec} sn
                </button>
              ))}
            </div>
            <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              {players.length === 2
                ? '⚔️ 2 oyuncu: 1v1 (🔴 X vs 🔵 O) düello!'
                : `⚔️ ${players.length} oyuncu: Otomatik dengeli 2 takım (🔴 Kırmızı X vs 🔵 Mavi O)!`}
            </p>
          </div>
        )}

        {isHost ? (
          <button
            type="button"
            disabled={
              !runtimeConfig.hasPlayableMode ||
              !runtimeConfig.isModeSelectable(mode) ||
              gridCountInvalid
            }
            onClick={() => void handleStartGame()}
            className="w-full py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-500 dark:hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-white dark:text-zinc-950 shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
          >
            {mode === 'grid-duel' ? '3×3 Sahaya Çık →' : 'Maçı Başlat →'}
          </button>
        ) : (
          <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-400/35 text-center text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200 animate-pulse">
            👀 Oda kurucusu maç ayarlarını yapıyor — birazdan başlama düdüğü çalacak...
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 2. MOD 1 — KRİTER ÇİFTİ (SORU & AÇIKLAMA)
  // =========================================================================
  if (state.phase === 'question' || state.phase === 'reveal') {
    const q = state.questions[state.currentIndex];
    if (!q) return null;

    const mySub = state.answers?.[uid];
    const answeredCount = players.filter((p) => Boolean(state.answers?.[p.uid]?.entityId)).length;
    const allAnswered = players.length > 0 && answeredCount === players.length;
    const progressPct =
      state.phase === 'question'
        ? Math.min(100, Math.max(0, (timeLeft / Math.max(1, activeDurationSec)) * 100))
        : 0;

    return (
      <div className="space-y-4 animate-fade-in-up">
        {TopBar}

        {/* ÜST BİLGİ & SÜRE */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-extrabold text-xs border border-emerald-500/30">
              🎯 Tur {state.currentIndex + 1} / {state.questions.length}
            </span>
            {state.phase === 'question' && (
              <span
                className={`font-mono font-black text-xs px-3 py-1 rounded-full border ${
                  timeLeft <= 7
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40 animate-pulse'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700'
                }`}
              >
                ⏱️ {timeLeft} sn
              </span>
            )}
          </div>
          {state.phase === 'question' && (
            <div className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  timeLeft <= 7 ? 'bg-rose-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>

        {/* KRİTER ÇİFTİ KARTI */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-emerald-500/10 via-white to-sky-500/10 dark:from-emerald-500/12 dark:via-[#18181b] dark:to-sky-500/12 border border-emerald-400/35 space-y-3 text-center">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            {q.type === 'players_common_club'
              ? '🏟️ 2 Futbolcu → Ortak Kulüp Bul'
              : q.type === 'club_country'
              ? '🌍 Kulüp + Ülke → Futbolcu Bul'
              : '🤝 İki Kulüpte de Oynamış Futbolcu Bul'}
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-2 sm:gap-3">
            <div
              title={q.leftLabel}
              className="h-auto min-h-[76px] w-full min-w-0 p-2.5 sm:p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 flex flex-col items-center justify-center text-center"
            >
              <div className="text-[10px] font-bold uppercase text-zinc-400">
                {q.leftSub || 'Kriter 1'}
              </div>
              <div
                className={`${getCriteriaLabelSizeClass(q.leftLabel)} font-black text-zinc-900 dark:text-white break-words [overflow-wrap:anywhere] leading-tight text-center w-full mt-0.5`}
              >
                {q.leftLabel}
              </div>
            </div>
            <span className="self-center shrink-0 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-emerald-600 text-white font-black text-sm flex items-center justify-center shadow-sm">
              ×
            </span>
            <div
              title={q.rightLabel}
              className="h-auto min-h-[76px] w-full min-w-0 p-2.5 sm:p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 flex flex-col items-center justify-center text-center"
            >
              <div className="text-[10px] font-bold uppercase text-zinc-400">
                {q.rightSub || 'Kriter 2'}
              </div>
              <div
                className={`${getCriteriaLabelSizeClass(q.rightLabel)} font-black text-zinc-900 dark:text-white break-words [overflow-wrap:anywhere] leading-tight text-center w-full mt-0.5`}
              >
                {q.rightLabel}
              </div>
            </div>
          </div>
        </div>

        {actionError && (
          <div className="p-3 rounded-2xl bg-rose-500/12 border border-rose-400/40 text-rose-800 dark:text-rose-200 text-xs font-bold">
            {actionError}
          </div>
        )}

        {/* SORU AŞAMASI: AUTOCOMPLETE SEÇİCİ & HOST AÇIKLA KİLİDİ */}
        {state.phase === 'question' ? (
          <div className="space-y-4">
            {isActivePlayer ? (
              <EntityPicker
                db={db}
                mode={q.answerKind}
                disabled={submitting}
                selectedEntity={
                  mySub?.entityId
                    ? { id: mySub.entityId, name: mySub.entityName }
                    : null
                }
                placeholder={
                  q.answerKind === 'club'
                    ? 'Ortak Kulüp Ara... (ör. Galatasaray, Real Madrid)'
                    : 'Futbolcu Ara... (en az 2 harf yaz)'
                }
                onSelect={(entity) => void handleSelectCriteriaAnswer(entity)}
              />
            ) : (
              <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-400/35 text-center text-xs font-bold text-sky-900 dark:text-sky-200">
                🍿 Seyirci modundasın — oyuncular gizli seçimlerini yapıyor ({answeredCount}/{players.length})
              </div>
            )}

            {/* OYUNCU DURUM ÇİPLERİ (GİZLİ SEÇİM) */}
            <div className="flex flex-wrap gap-1.5">
              {players.map((p) => {
                const done = Boolean(state.answers?.[p.uid]?.entityId);
                return (
                  <span
                    key={p.uid}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      done
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
                        : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-500'
                    }`}
                  >
                    {done ? '✓' : '⏳'} {p.name}
                  </span>
                );
              })}
            </div>

            {isHost && (
              <button
                type="button"
                disabled={!allAnswered}
                onClick={() => void handleRevealCriteriaRound(false)}
                className="w-full py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-300 dark:disabled:bg-zinc-800 disabled:text-zinc-500 text-white font-display font-extrabold text-sm shadow-[0_4px_0_#065f46] disabled:shadow-none bento-press transition cursor-pointer disabled:cursor-not-allowed"
              >
                {allAnswered
                  ? '✨ Cevabı Açıkla'
                  : `Tüm oyuncuların cevap vermesi bekleniyor (${answeredCount}/${players.length})...`}
              </button>
            )}
          </div>
        ) : (
          /* AÇIKLAMA (REVEAL) EKRANI: KANITLI SONUÇLAR + POPÜLER ÖRNEKLER */
          <div className="space-y-4">
            <div className="space-y-2">
              {players.map((p) => {
                const entry = state.revealEntries?.[p.uid];
                const isValid = Boolean(entry?.valid);
                return (
                  <div
                    key={p.uid}
                    className={`p-3.5 rounded-2xl border space-y-1.5 ${
                      isValid
                        ? 'bg-emerald-500/10 border-emerald-500/40'
                        : 'bg-zinc-100/90 dark:bg-zinc-900/70 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                        <span className="font-extrabold text-sm text-zinc-900 dark:text-white break-words min-w-0">
                          {p.avatar || '🎮'} {p.name}
                          {p.uid === uid ? ' (Sen)' : ''}
                        </span>
                        <span
                          className={`text-xs font-black px-2 py-0.5 rounded-xl break-words max-w-full leading-snug ${
                            isValid
                              ? 'bg-emerald-500 text-zinc-950'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {entry?.entityName
                            ? `${isValid ? '✓' : '✕'} ${entry.entityName}`
                            : '— Cevap yok'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {entry?.isUnique && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-400/25 border border-amber-400/50 text-amber-900 dark:text-amber-200 text-[10px] font-black">
                            🌟 Benzersiz +{entry.uniqueBonus}
                          </span>
                        )}
                        {entry?.isDuplicate && (
                          <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/40 text-sky-800 dark:text-sky-200 text-[10px] font-black">
                            🤝 Pişti
                          </span>
                        )}
                        {entry && entry.speedBonus > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-800 dark:text-indigo-200 text-[10px] font-black">
                            ⚡ +{entry.speedBonus}
                          </span>
                        )}
                        <span className="font-mono font-black text-xs px-2.5 py-0.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white">
                          +{entry?.totalPoints || 0} pt
                        </span>
                      </div>
                    </div>

                    {entry?.proof && (
                      <div className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 min-w-0 break-words leading-snug">
                        📋 {entry.proof}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* POPÜLER DİĞER GEÇERLİ CEVAPLAR */}
            {state.popularExamples && state.popularExamples.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-zinc-100/90 dark:bg-[#1c1c21] border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  💡 Bu çift için diğer popüler cevaplar
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {state.popularExamples.map((ex) => (
                    <div
                      key={ex.id}
                      className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-xs min-w-0"
                    >
                      <div className="font-extrabold text-zinc-900 dark:text-white break-words leading-snug">
                        {ex.name}
                      </div>
                      <div className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 break-words leading-snug mt-0.5">
                        {ex.proof}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isHost ? (
              <button
                type="button"
                onClick={() => void handleNextCriteriaRound()}
                className="w-full py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-display font-extrabold text-sm shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
              >
                {state.currentIndex + 1 >= state.questions.length
                  ? '🏆 Sonuçları Gör →'
                  : 'Sonraki Tur →'}
              </button>
            ) : (
              <div className="text-center text-xs font-bold text-zinc-500 dark:text-zinc-400 animate-pulse">
                Sonraki tura geçiliyor...
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 3. MOD 2 — 3x3 FUTBOL IZGARASI (GRID_PLAYING & OVERTIME)
  // =========================================================================
  if (state.phase === 'grid_playing' || state.phase === 'overtime') {
    const counts = countGridCellsByTeam(state.gridCells);
    const isMyTurn = state.phase === 'grid_playing' && state.activeTurnUid === uid;
    const activeTurnPlayer = players.find((p) => p.uid === state.activeTurnUid);
    const myTeam: GridTeamId | null = state.teamXPlayers.includes(uid)
      ? 'X'
      : state.teamOPlayers.includes(uid)
      ? 'O'
      : null;

    const teamXNames = state.teamXPlayers
      .map((id) => players.find((p) => p.uid === id)?.name)
      .filter(Boolean)
      .join(', ');
    const teamONames = state.teamOPlayers
      .map((id) => players.find((p) => p.uid === id)?.name)
      .filter(Boolean)
      .join(', ');

    const selectedCell =
      selectedCellIdx !== null ? state.gridCells[selectedCellIdx] : null;
    const selectedRowCrit = selectedCell ? state.rowCriteria[selectedCell.row] : null;
    const selectedColCrit = selectedCell ? state.colCriteria[selectedCell.col] : null;

    return (
      <div className="space-y-4 animate-fade-in-up">
        {TopBar}

        {/* TAKIM SKOR KARTLARI */}
        <div className="grid grid-cols-2 gap-2.5">
          <div
            className={`p-3 rounded-2xl border-2 transition ${
              state.activeTeam === 'X' && state.phase === 'grid_playing'
                ? 'bg-rose-500/12 border-rose-500 shadow-sm'
                : 'bg-zinc-100/90 dark:bg-zinc-900/70 border-zinc-200 dark:border-zinc-800'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-black text-rose-700 dark:text-rose-300">
                🔴 Kırmızı (X)
              </span>
              <span className="font-mono font-black text-base text-zinc-900 dark:text-white">
                {counts.X}
              </span>
            </div>
            <div className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
              {teamXNames || '—'}
            </div>
          </div>

          <div
            className={`p-3 rounded-2xl border-2 transition ${
              state.activeTeam === 'O' && state.phase === 'grid_playing'
                ? 'bg-sky-500/12 border-sky-500 shadow-sm'
                : 'bg-zinc-100/90 dark:bg-zinc-900/70 border-zinc-200 dark:border-zinc-800'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-black text-sky-700 dark:text-sky-300">
                🔵 Mavi (O)
              </span>
              <span className="font-mono font-black text-base text-zinc-900 dark:text-white">
                {counts.O}
              </span>
            </div>
            <div className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
              {teamONames || '—'}
            </div>
          </div>
        </div>

        {/* SIRA & SÜRE ŞERİDİ */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
            {state.phase === 'overtime'
              ? `⚡ ANİ ÖLÜM UZATMASI (Tur ${state.overtime?.round || 1})`
              : isMyTurn
              ? `🎯 SIRA SENDE! (${state.activeTeam === 'X' ? '🔴 X' : '🔵 O'}) — Boş bir hücreye tıkla`
              : `⏳ Sıra: ${activeTurnPlayer?.name || 'Oyuncu'} (${state.activeTeam === 'X' ? '🔴 X' : '🔵 O'})`}
          </div>
          <span
            className={`font-mono font-black text-xs px-2.5 py-1 rounded-full border ${
              timeLeft <= 7
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300 animate-pulse'
                : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
            }`}
          >
            ⏱️ {timeLeft} sn
          </span>
        </div>

        {state.lastMoveNote && (
          <div className="px-3.5 py-2 rounded-xl bg-indigo-500/8 border border-indigo-400/25 text-xs font-bold text-indigo-900 dark:text-indigo-200">
            {state.lastMoveNote}
          </div>
        )}

        {actionError && (
          <div className="p-3 rounded-2xl bg-rose-500/12 border border-rose-400/40 text-rose-800 dark:text-rose-200 text-xs font-bold animate-shake">
            {actionError}
          </div>
        )}

        {/* ANİ ÖLÜM UZATMASI PANELİ */}
        {state.phase === 'overtime' && state.overtime ? (
          <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-amber-500/15 via-white to-rose-500/12 dark:from-amber-500/15 dark:via-[#18181b] dark:to-rose-500/15 border-2 border-amber-400/60 space-y-4">
            <div className="text-center space-y-1">
              <div className="text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                ⚡ Ani Ölüm Uzatması — İlk Doğru ve Hızlı Cevap Kazanır!
              </div>
              <div className="text-sm sm:text-lg font-black text-zinc-900 dark:text-white break-words leading-tight">
                {state.overtime.question.leftLabel} × {state.overtime.question.rightLabel}
              </div>
            </div>

            {myTeam && !state.overtime.answers?.[myTeam] ? (
              <EntityPicker
                db={db}
                mode="player"
                disabled={submitting}
                excludedIds={state.usedPlayerIds}
                autoFocus
                placeholder="Maçta kullanılmamış geçerli futbolcuyu seç..."
                onSelect={(entity) => void handleSubmitOvertimeAnswer(entity)}
              />
            ) : myTeam && state.overtime.answers?.[myTeam] ? (
              <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-center text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                ✓ Takımının cevabı kilitlendi: <b>{state.overtime.answers[myTeam].playerName}</b> — rakip bekleniyor...
              </div>
            ) : null}

            <div className="flex justify-center gap-3 text-xs font-bold">
              <span
                className={`px-3 py-1 rounded-full border ${
                  state.overtime.answers?.X
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-500'
                }`}
              >
                🔴 Kırmızı (X): {state.overtime.answers?.X ? '✓ Kilitlendi' : '⏳ Düşünüyor'}
              </span>
              <span
                className={`px-3 py-1 rounded-full border ${
                  state.overtime.answers?.O
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-500'
                }`}
              >
                🔵 Mavi (O): {state.overtime.answers?.O ? '✓ Kilitlendi' : '⏳ Düşünüyor'}
              </span>
            </div>
          </div>
        ) : (
          /* 3x3 FUTBOL IZGARASI TAHTASI */
          <div className="space-y-3 min-w-0">
            <div className="grid grid-cols-4 gap-1 sm:gap-2 w-full min-w-0">
              {/* Sol üst köşe */}
              <div className="rounded-xl sm:rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex flex-col items-center justify-center px-1 py-1.5 sm:p-2 text-center min-w-0 overflow-hidden">
                <span className="text-base sm:text-lg">⚽</span>
                <span className="text-[9px] font-black uppercase text-zinc-500">3×3</span>
              </div>

              {/* 3 SÜTUN BAŞLIĞI */}
              {state.colCriteria.map((col, cIdx) => (
                <div
                  key={`col_${cIdx}_${col.id}`}
                  title={col.label}
                  className="rounded-xl sm:rounded-2xl bg-zinc-900 dark:bg-zinc-800 text-white min-w-0 overflow-hidden px-1 py-1.5 sm:p-2 flex flex-col items-center justify-center text-center"
                >
                  <span className="text-sm sm:text-base leading-none shrink-0">{col.badge}</span>
                  <span className="text-[10px] sm:text-xs font-semibold leading-tight break-words [overflow-wrap:anywhere] text-center w-full mt-1">
                    {formatGridAxisLabel(col.label)}
                  </span>
                </div>
              ))}

              {/* 3 SATIR x (1 Başlık + 3 Hücre) */}
              {[0, 1, 2].map((rIdx) => {
                const rowCrit = state.rowCriteria[rIdx];
                return (
                  <div key={`row_group_${rIdx}`} className="contents">
                    <div
                      title={rowCrit?.label || ''}
                      className="rounded-xl sm:rounded-2xl bg-zinc-900 dark:bg-zinc-800 text-white min-w-0 overflow-hidden px-1 py-1.5 sm:p-2 flex flex-col items-center justify-center text-center"
                    >
                      <span className="text-sm sm:text-base leading-none shrink-0">
                        {rowCrit?.badge || '🏟️'}
                      </span>
                      <span className="text-[10px] sm:text-xs font-semibold leading-tight break-words [overflow-wrap:anywhere] text-center w-full mt-1">
                        {formatGridAxisLabel(rowCrit?.label || '')}
                      </span>
                    </div>

                    {[0, 1, 2].map((cIdx) => {
                      const cellIdx = rIdx * 3 + cIdx;
                      const cell = state.gridCells[cellIdx];
                      const isPicked = selectedCellIdx === cellIdx;
                      const isEmpty = !cell?.owner;
                      const canClick = isMyTurn && isEmpty && !submitting;

                      return (
                        <button
                          key={`cell_${cellIdx}`}
                          type="button"
                          disabled={!canClick}
                          title={
                            cell?.playerName
                              ? `${cell.playerName}${cell.proof ? ` — ${cell.proof}` : ''}`
                              : undefined
                          }
                          onClick={() => {
                            if (!canClick) return;
                            sound.select();
                            setActionError('');
                            setSelectedCellIdx(isPicked ? null : cellIdx);
                          }}
                          className={`min-h-[76px] sm:min-h-[92px] p-1 sm:p-2 rounded-xl sm:rounded-2xl border-2 flex flex-col items-center justify-center text-center transition min-w-0 overflow-hidden ${
                            cell?.owner === 'X'
                              ? 'bg-rose-500/18 border-rose-500 text-rose-950 dark:text-rose-100 cursor-default'
                              : cell?.owner === 'O'
                              ? 'bg-sky-500/18 border-sky-500 text-sky-950 dark:text-sky-100 cursor-default'
                              : isPicked
                              ? 'bg-emerald-500/20 border-emerald-500 ring-2 ring-emerald-400/50 cursor-pointer'
                              : canClick
                              ? 'bg-white dark:bg-[#1c1c21] border-zinc-300 dark:border-zinc-700 hover:border-emerald-500 cursor-pointer bento-press'
                              : 'bg-zinc-100/70 dark:bg-zinc-900/50 border-zinc-200 dark:border-zinc-800 cursor-default opacity-80'
                          }`}
                        >
                          {cell?.owner ? (
                            <>
                              <span
                                className={`text-[10px] sm:text-xs font-black px-1.5 py-0.5 rounded-md shrink-0 ${
                                  cell.owner === 'X'
                                    ? 'bg-rose-500 text-white'
                                    : 'bg-sky-500 text-white'
                                }`}
                              >
                                {cell.owner}
                              </span>
                              <span className="text-[10px] sm:text-xs font-extrabold leading-tight break-words [overflow-wrap:anywhere] line-clamp-2 text-center w-full mt-1">
                                {cell.playerName}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs font-extrabold text-zinc-400 dark:text-zinc-500">
                              {isPicked ? '✍️ Seç' : canClick ? '+' : '•'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* SEÇİLİ HÜCRE İÇİN AUTOCOMPLETE PANELİ */}
            {isMyTurn && selectedCell && selectedRowCrit && selectedColCrit && (
              <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-500/10 border-2 border-emerald-500/50 space-y-2.5 animate-fade-in-up min-w-0">
                <div className="flex items-start sm:items-center justify-between gap-2 min-w-0">
                  <div className="text-xs font-black text-emerald-950 dark:text-emerald-200 min-w-0 flex-1 break-words leading-snug">
                    🎯 Hücre: {selectedRowCrit.label} × {selectedColCrit.label}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCellIdx(null)}
                    className="text-xs font-bold text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    Kapat ✕
                  </button>
                </div>
                <EntityPicker
                  db={db}
                  mode="player"
                  disabled={submitting}
                  excludedIds={state.usedPlayerIds}
                  autoFocus
                  placeholder="Her iki kriteri sağlayan futbolcuyu ara..."
                  onSelect={(entity) => void handleSubmitGridMove(selectedCell.index, entity)}
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // 4. FİNAL PODYUMU (FINISHED)
  // =========================================================================
  const gridCounts = mode === 'grid-duel' ? countGridCellsByTeam(state.gridCells) : null;

  return (
    <div className="space-y-5 animate-fade-in-up">
      {mode === 'grid-duel' && state.winnerTeam && (
        <div
          className={`p-4 rounded-3xl border-2 text-center space-y-1.5 ${
            state.winnerTeam === 'X'
              ? 'bg-rose-500/12 border-rose-500/60 text-rose-950 dark:text-rose-100'
              : 'bg-sky-500/12 border-sky-500/60 text-sky-950 dark:text-sky-100'
          }`}
        >
          <div className="text-xl font-black">
            {state.winnerTeam === 'X' ? '🏆 🔴 Kırmızı (X) Kazandı!' : '🏆 🔵 Mavi (O) Kazandı!'}
          </div>
          {state.outcome?.summaryLabel && (
            <div className="text-xs font-bold opacity-85">{state.outcome.summaryLabel}</div>
          )}
        </div>
      )}

      {/* 3x3 FİNAL TAHTA ÖZETİ */}
      {mode === 'grid-duel' && state.gridCells.length === 9 && (
        <div className="grid grid-cols-3 gap-1.5 p-2.5 sm:p-3 rounded-2xl bg-zinc-100/90 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 min-w-0">
          {state.gridCells.map((c) => {
            const isWinCell = (state.winningLine || []).includes(c.index);
            return (
              <div
                key={c.index}
                title={c.owner ? `${c.owner}: ${c.playerName}${c.proof ? ` — ${c.proof}` : ''}` : undefined}
                className={`p-2 rounded-xl border text-center text-[10px] sm:text-[11px] min-w-0 overflow-hidden ${
                  isWinCell
                    ? 'bg-amber-400/25 border-amber-500 ring-2 ring-amber-400/40'
                    : c.owner === 'X'
                    ? 'bg-rose-500/12 border-rose-400/40'
                    : c.owner === 'O'
                    ? 'bg-sky-500/12 border-sky-400/40'
                    : 'bg-white/60 dark:bg-zinc-950/60 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <div className="font-black text-zinc-900 dark:text-white leading-tight break-words [overflow-wrap:anywhere] line-clamp-2">
                  {c.owner ? `${c.owner}: ${c.playerName}` : '—'}
                </div>
                {c.proof && (
                  <div className="text-[9px] text-zinc-500 dark:text-zinc-400 leading-tight break-words line-clamp-2 mt-0.5">
                    {c.proof}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <GamePodium
        subtitle={
          mode === 'grid-duel'
            ? `⚔️ 3×3 Futbol Izgarası • ${gridCounts ? `${gridCounts.X}–${gridCounts.O}` : ''}`
            : `🎯 Kriter Çifti • ${state.questions.length} Tur`
        }
        players={players}
        scores={state.scores || {}}
        accent="emerald"
      />

      {isMarathonActive ? (
        <p className="text-center text-xs font-bold text-amber-700 dark:text-amber-300 animate-pulse">
          🏆 Maraton puanları kaydediliyor...
        </p>
      ) : isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <button
            type="button"
            onClick={() => void handleStartGame()}
            className="py-3 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
          >
            Tekrar Oyna
          </button>
          <button
            type="button"
            onClick={() =>
              void updateGameState({
                ...DEFAULT_STATE,
                mode,
                leagueScope,
                era,
                difficulty,
                totalRounds,
                turnDurationSec,
                gridTurnDurationSec,
                briefingPassed: true,
              } as unknown as Record<string, unknown>)
            }
            className="py-3 px-4 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-display font-extrabold text-xs shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
          >
            Ayarları Değiştir
          </button>
          <button
            type="button"
            onClick={() => void updateRoomStatus('LOBBY')}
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
