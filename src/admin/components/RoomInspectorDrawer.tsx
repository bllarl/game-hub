import { useEffect, useMemo, useState } from 'react';
import {
  GAME_MODE_SCHEMAS,
  GAME_SETUP_OPTION_SCHEMAS,
  getNumParam,
} from '../../core/configSchema';
import type { Player, Room } from '../../core/types';
import { useAppConfig } from '../../core/useAppConfig';
import {
  deleteRoomByCodeAsAdmin,
  resetRoomToLobbyAsAdmin,
  subscribeToRoomDetail,
  type RoomDetailSnapshot,
} from '../adminService';
import {
  getPopularAnswersForQuestion,
  getPopularPlayersForGridCell,
  loadFootballDb,
  validateCriteriaAnswer,
  type IndexedFootballDb,
} from '../../games/football-pair/footballDb';
import type {
  CriteriaQuestion,
  GridAxisCriterion,
  GridCellState,
} from '../../games/football-pair/types';
import { fetchAllVakaCases } from '../../games/vaka-404/caseStore';
import { evaluateAllQuestionsConsensus } from '../../games/vaka-404/engine';
import type {
  FinalVotesMap,
  PinnedClueItem,
  VakaCase,
  VakaPublicFolderSlot,
} from '../../games/vaka-404/types';

interface RoomInspectorDrawerProps {
  roomCode: string | null;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

const CODE_PEG_VISUALS = [
  { name: 'Kırmızı Daire', shape: '●', cls: 'bg-rose-500 text-white border-rose-700' },
  { name: 'Mavi Kare', shape: '■', cls: 'bg-sky-500 text-white border-sky-700' },
  { name: 'Yeşil Üçgen', shape: '▲', cls: 'bg-emerald-500 text-zinc-950 border-emerald-700' },
  { name: 'Sarı Yıldız', shape: '★', cls: 'bg-amber-400 text-zinc-950 border-amber-600' },
  { name: 'Mor Elmas', shape: '◆', cls: 'bg-violet-500 text-white border-violet-700' },
  { name: 'Turuncu Altıgen', shape: '⬡', cls: 'bg-orange-500 text-zinc-950 border-orange-700' },
];

const PRESENCE_BADGE: Record<string, { icon: string; label: string; cls: string }> = {
  ready: {
    icon: '⚡',
    label: 'Hazır',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  tea: {
    icon: '☕',
    label: 'Çayda',
    cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
  },
  phone: {
    icon: '📞',
    label: 'Telefonda',
    cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  },
};

const PHASE_LABELS: Record<string, string> = {
  setup: 'Kurulum',
  loading: 'Hazırlanıyor',
  spinning: 'Harf Çarkı',
  writing: 'Yazma Aşaması',
  evaluating: 'Hakem Değerlendiriyor',
  round_result: 'Tur Sonucu',
  question: 'Soru Aktif',
  reveal: 'Cevap Açıklandı',
  action: 'Hamle Seçimi',
  setting: 'Şifre Kuruluyor',
  playing: 'Oynanıyor',
  turn_reveal: 'Tur Özeti',
  round_over: 'Tur Bitti',
  tie_ready: 'Uzatma Hazırlığı',
  grid_playing: '3×3 Izgara Aktif',
  overtime: '⚡ Ani Ölüm Uzatması',
  finished: 'Maç Bitti',
};

const ISIM_SEHIR_CATS = [
  { key: 'isim', label: 'İsim' },
  { key: 'sehir', label: 'Şehir' },
  { key: 'hayvan', label: 'Hayvan' },
  { key: 'bitki', label: 'Bitki' },
  { key: 'esya', label: 'Eşya' },
  { key: 'unlu', label: 'Ünlü' },
] as const;

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function formatAgo(ts: number | undefined, nowMs: number): { label: string; online: boolean } {
  if (!ts || ts <= 0) return { label: 'Bilinmiyor', online: false };
  const sec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (sec < 18) return { label: `${sec} sn önce • Çevrimiçi`, online: true };
  if (sec < 60) return { label: `${sec} sn önce • Gecikmeli`, online: false };
  const min = Math.floor(sec / 60);
  if (min < 60) return { label: `${min} dk önce`, online: false };
  const hr = Math.floor(min / 60);
  return { label: `${hr} sa önce`, online: false };
}

function formatSecClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  if (s < 60) return `${s} sn`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

function getLiveCountdown(
  gameId: string,
  gs: Record<string, unknown>,
  nowMs: number
): number | null {
  const phase = String(gs.phase || '');
  const snapshotParams = asRecord(asRecord(gs.configSnapshot).params);

  if (typeof gs.roundEndsAt === 'number' && gs.roundEndsAt > 0) {
    if (
      phase === 'writing' ||
      phase === 'playing' ||
      phase === 'setting'
    ) {
      return Math.max(0, Math.ceil((gs.roundEndsAt - nowMs) / 1000));
    }
  }

  if (phase === 'question' && typeof gs.questionStartedAt === 'number' && gs.questionStartedAt > 0) {
    const defaultDur = gameId === 'true-or-bluff' ? 15 : gameId === 'football-pair' ? 30 : 20;
    const stateDur = Number(gs.questionDurationSec || gs.turnDurationSec);
    const dur =
      Number.isFinite(stateDur) && stateDur > 0
        ? stateDur
        : getNumParam(snapshotParams as Record<string, number>, 'questionDurationSec', defaultDur);
    return Math.max(0, Math.ceil(dur - (nowMs - gs.questionStartedAt) / 1000));
  }

  if (phase === 'grid_playing' && typeof gs.turnStartedAt === 'number' && gs.turnStartedAt > 0) {
    const dur = Number(gs.gridTurnDurationSec || 30);
    return Math.max(0, Math.ceil(dur - (nowMs - gs.turnStartedAt) / 1000));
  }

  if (phase === 'overtime') {
    const ot = asRecord(gs.overtime);
    if (typeof ot.endsAt === 'number' && ot.endsAt > 0) {
      return Math.max(0, Math.ceil((ot.endsAt - nowMs) / 1000));
    }
  }

  if (phase === 'action' && typeof gs.phaseStartedAt === 'number' && gs.phaseStartedAt > 0) {
    const dur = getNumParam(snapshotParams as Record<string, number>, 'actionDurationSec', 20);
    return Math.max(0, Math.ceil(dur - (nowMs - gs.phaseStartedAt) / 1000));
  }

  if (phase === 'playing' && typeof gs.endsAt === 'number' && gs.endsAt > 0) {
    return Math.max(0, Math.ceil((gs.endsAt - nowMs) / 1000));
  }

  if (phase === 'playing' && typeof gs.turnStartedAt === 'number' && gs.turnStartedAt > 0) {
    const defaultDur = gameId === 'hot-cold' ? 12 : 15;
    const dur = getNumParam(snapshotParams as Record<string, number>, 'turnDurationSec', defaultDur);
    return Math.max(0, Math.ceil(dur - (nowMs - gs.turnStartedAt) / 1000));
  }

  return null;
}

function getProgressLabel(gameId: string, gs: Record<string, unknown>): string | null {
  if (
    gameId === 'everything-quiz' ||
    gameId === 'closest-guess' ||
    gameId === 'true-or-bluff' ||
    gameId === 'flag-quiz'
  ) {
    const idx = Number(gs.currentIndex ?? 0);
    const total = Number(gs.roundEndIndex || gs.mainQuestionCount || 0);
    if (total > 0 && gs.phase && gs.phase !== 'setup') {
      return `${Math.min(idx + 1, total)} / ${total}`;
    }
  }
  if (gameId === 'isim-sehir' || gameId === 'hot-cold' || gameId === 'box-duel') {
    const cur = Number(gs.currentRound || 0);
    const total = Number(gs.totalRounds || 0);
    if (total > 0 && cur > 0 && gs.phase && gs.phase !== 'setup') {
      return `Tur ${cur} / ${total}`;
    }
  }
  if (gameId === 'memory-match') {
    const cards = Array.isArray(gs.cards) ? (gs.cards as Array<{ matchedBy: string | null }>) : [];
    if (cards.length > 0) {
      const matchedPairs = cards.filter((c) => c?.matchedBy !== null).length / 2;
      return `${matchedPairs} / ${cards.length / 2} Çift`;
    }
  }
  if (gameId === 'code-breaker') {
    if (gs.mode === 'duel' && gs.phase && gs.phase !== 'setup') {
      return `Düello Tur ${Number(gs.duelTurn || 0) + 1} / 2`;
    }
    if (gs.mode === 'race' && gs.phase && gs.phase !== 'setup') {
      const dur = Number(gs.roundDurationSec || 180);
      return `Ortak Kasa (${Number(gs.codeLength || 4)} hane • ${Math.round(dur / 60)} dk)`;
    }
  }
  if (gameId === 'operation-zero') {
    const mods = Array.isArray(gs.moduleStates)
      ? (gs.moduleStates as Array<{ solved?: boolean }>)
      : [];
    if (mods.length > 0 && gs.phase && gs.phase !== 'setup') {
      const solvedCount = mods.filter((m) => Boolean(m?.solved)).length;
      return `${solvedCount} / ${mods.length} Modül`;
    }
  }
  if (gameId === 'football-pair' && gs.phase && gs.phase !== 'setup') {
    if (gs.mode === 'grid-duel') {
      const cells = Array.isArray(gs.gridCells)
        ? (gs.gridCells as Array<{ owner?: string | null }>)
        : [];
      const x = cells.filter((c) => c?.owner === 'X').length;
      const o = cells.filter((c) => c?.owner === 'O').length;
      return gs.phase === 'overtime' ? `⚡ Uzatma (${x}–${o})` : `3×3 (${x}–${o})`;
    }
    const qs = Array.isArray(gs.questions) ? gs.questions : [];
    if (qs.length > 0) {
      return `Tur ${Math.min(Number(gs.currentIndex || 0) + 1, qs.length)} / ${qs.length}`;
    }
  }
  if (gameId === 'vaka-404' && gs.phase && gs.phase !== 'setup') {
    const title = typeof gs.caseTitle === 'string' ? gs.caseTitle : 'Vaka';
    const pinned = Array.isArray(gs.pinnedClues) ? gs.pinnedClues.length : 0;
    return `${title} • 📌 ${pinned}`;
  }
  return null;
}

function hasPlayerActedInCurrentTurn(
  room: Room,
  uid: string
): { applicable: boolean; acted: boolean; label: string } {
  const gs = asRecord(room.gameState);
  const phase = String(gs.phase || '');
  const gameId = room.gameId;

  if (room.status !== 'PLAYING' || !phase) {
    if (room.status === 'PLAYING' && !gs.briefingPassed) {
      const readyMap = asRecord(gs.readyPlayers);
      const isReady = Boolean(readyMap[uid]);
      return { applicable: true, acted: isReady, label: isReady ? 'Hazır' : 'Bekliyor' };
    }
    return { applicable: false, acted: false, label: '' };
  }

  if (
    (gameId === 'everything-quiz' ||
      gameId === 'closest-guess' ||
      gameId === 'true-or-bluff' ||
      gameId === 'flag-quiz') &&
    (phase === 'question' || phase === 'reveal')
  ) {
    const answers = asRecord(gs.answers);
    const acted = answers[uid] !== undefined;
    return { applicable: true, acted, label: acted ? 'Gönderdi' : 'Bekliyor' };
  }

  if (gameId === 'isim-sehir' && (phase === 'writing' || phase === 'evaluating')) {
    const subs = asRecord(gs.submissions);
    const acted = subs[uid] !== undefined;
    return { applicable: true, acted, label: acted ? 'Gönderdi' : 'Yazıyor' };
  }

  if (gameId === 'box-duel' && (phase === 'action' || phase === 'reveal')) {
    const actions = asRecord(gs.actions);
    const acted = actions[uid] !== undefined;
    return { applicable: true, acted, label: acted ? 'Seçti' : 'Bekliyor' };
  }

  if (gameId === 'code-breaker' && phase === 'playing') {
    const progress = asRecord(asRecord(gs.progress)[uid]);
    const st = String(progress.status || '');
    const count = Number(progress.attemptsCount || 0);
    if (st === 'cracked') return { applicable: true, acted: true, label: `Çözdü (${count})` };
    if (st === 'failed') return { applicable: true, acted: true, label: `Bitti (${count})` };
    return { applicable: true, acted: count > 0, label: `${count} deneme` };
  }

  if ((gameId === 'hot-cold' || gameId === 'memory-match') && phase === 'playing') {
    const turnOrder = Array.isArray(gs.turnOrder) ? (gs.turnOrder as string[]) : [];
    const activeUid = turnOrder[Number(gs.turnIndex || 0)];
    if (activeUid === uid) {
      return { applicable: true, acted: false, label: 'Sıra Onda' };
    }
    return { applicable: true, acted: true, label: 'Sıra Bekliyor' };
  }

  if (gameId === 'operation-zero' && (phase === 'playing' || phase === 'finished')) {
    if (gs.technicianUid === uid) {
      return { applicable: true, acted: true, label: '🔧 Teknisyen' };
    }
    return { applicable: true, acted: true, label: '📘 Uzman' };
  }

  if (gameId === 'football-pair') {
    if (phase === 'question' || phase === 'reveal') {
      const ans = asRecord(asRecord(gs.answers)[uid]);
      const acted = Boolean(ans.entityId);
      return { applicable: true, acted, label: acted ? 'Seçti' : 'Düşünüyor' };
    }
    if (phase === 'grid_playing') {
      const isTurn = gs.activeTurnUid === uid;
      const teamX = Array.isArray(gs.teamXPlayers) ? (gs.teamXPlayers as string[]) : [];
      const tag = teamX.includes(uid) ? '🔴 X' : '🔵 O';
      return {
        applicable: true,
        acted: !isTurn,
        label: isTurn ? `${tag} • Sıra Onda` : tag,
      };
    }
  }

  if (gameId === 'vaka-404' && phase === 'playing') {
    const votes = asRecord(gs.votes);
    const cVoted = Boolean(asRecord(votes.culprit)[uid]);
    const eVoted = Boolean(asRecord(votes.evidence)[uid]);
    const mVoted = Boolean(asRecord(votes.motive)[uid]);
    const count = (cVoted ? 1 : 0) + (eVoted ? 1 : 0) + (mVoted ? 1 : 0);
    return {
      applicable: true,
      acted: count === 3,
      label: count === 3 ? '3/3 Oy Verdi' : `Final Oyu ${count}/3`,
    };
  }

  return { applicable: false, acted: false, label: '' };
}

function PegRow({ code, size = 'md' }: { code: number[]; size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'w-7 h-7 text-xs rounded-lg' : 'w-9 h-9 text-sm rounded-xl';
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {code.map((pegId, i) => {
        const peg = CODE_PEG_VISUALS[pegId] || CODE_PEG_VISUALS[0];
        return (
          <span
            key={i}
            title={peg.name}
            className={`inline-flex items-center justify-center border-2 font-black select-none shadow-xs ${dim} ${peg.cls}`}
          >
            {peg.shape}
          </span>
        );
      })}
    </div>
  );
}

export function RoomInspectorDrawer({
  roomCode,
  onClose,
  onNotify,
}: RoomInspectorDrawerProps) {
  const { config: appConfig, getResolvedGame } = useAppConfig();
  const [detail, setDetail] = useState<RoomDetailSnapshot>({
    room: null,
    exists: true,
    loading: true,
    secrets: {},
    secretsError: null,
    lastSyncedAt: Date.now(),
  });
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [techOpen, setTechOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'reset' | 'delete' | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [footballDb, setFootballDb] = useState<IndexedFootballDb | null>(null);
  const [vakaCases, setVakaCases] = useState<VakaCase[] | null>(null);

  // Canlı oda + gizli kasa dinleyicisi (çekmece kapanınca temiz unsubscribe)
  useEffect(() => {
    if (!roomCode) return;
    setDetail({
      room: null,
      exists: true,
      loading: true,
      secrets: {},
      secretsError: null,
      lastSyncedAt: Date.now(),
    });
    setConfirmAction(null);
    setTechOpen(false);

    const unsub = subscribeToRoomDetail(
      roomCode,
      (snap) => setDetail(snap),
      () => onNotify(`${roomCode} odası dinlenirken hata oluştu.`, 'error')
    );

    return () => unsub();
  }, [roomCode]);

  // Canlı geri sayım & bağlantı tazeliği için 1 sn saat
  useEffect(() => {
    if (!roomCode) return;
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [roomCode]);

  // ESC ile kapat
  useEffect(() => {
    if (!roomCode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [roomCode, onClose]);

  const room = detail.room;

  // Yalnızca football-pair odası incelenirken futbol veritabanını lazily yükle
  useEffect(() => {
    if (room?.gameId !== 'football-pair' || footballDb) return;
    let cancelled = false;
    loadFootballDb()
      .then((loaded) => {
        if (!cancelled) setFootballDb(loaded);
      })
      .catch(() => {
        // sessizce atla
      });
    return () => {
      cancelled = true;
    };
  }, [room?.gameId, footballDb]);

  // Yalnızca vaka-404 odası incelenirken vaka kütüphanesini lazily yükle
  useEffect(() => {
    if (room?.gameId !== 'vaka-404' || vakaCases) return;
    let cancelled = false;
    fetchAllVakaCases()
      .then((loaded) => {
        if (!cancelled) setVakaCases(loaded);
      })
      .catch(() => {
        // sessizce atla
      });
    return () => {
      cancelled = true;
    };
  }, [room?.gameId, vakaCases]);

  const gs = useMemo(() => asRecord(room?.gameState), [room?.gameState]);
  const players = useMemo(() => Object.values(room?.players || {}), [room?.players]);
  const spectators = useMemo(() => Object.values(room?.spectators || {}), [room?.spectators]);
  const memberUids = useMemo(
    () => [...players, ...spectators].map((m) => m.uid).filter(Boolean),
    [players, spectators]
  );

  if (!roomCode) return null;

  const resolvedGame = room?.gameId ? getResolvedGame(room.gameId) : undefined;
  const scoresMap = asRecord(gs.scores);
  const phase = String(gs.phase || '');
  const phaseLabel =
    room?.status === 'PLAYING' && !phase && !gs.briefingPassed
      ? 'Hazır / Kurallar Ekranı'
      : PHASE_LABELS[phase] || (phase ? phase : 'Lobi');
  const countdownSec = room ? getLiveCountdown(room.gameId, gs, nowMs) : null;
  const progressLabel = room ? getProgressLabel(room.gameId, gs) : null;

  const sortedPlayers = [...players].sort(
    (a, b) =>
      Number(scoresMap[b.uid] || 0) - Number(scoresMap[a.uid] || 0) ||
      (a.joinedAt || 0) - (b.joinedAt || 0)
  );

  const playerNameByUid = (targetUid: string): string => {
    const found =
      room?.players?.[targetUid] || room?.spectators?.[targetUid];
    return found ? `${found.avatar || '🎮'} ${found.name}` : targetUid.slice(0, 6);
  };

  async function handleCopyRoomCode() {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore
    }
  }

  async function handleCopyRawJson() {
    try {
      const payload = JSON.stringify(
        {
          roomCode,
          status: room?.status,
          gameId: room?.gameId,
          gameState: room?.gameState || {},
          secrets: detail.secrets,
        },
        null,
        2
      );
      await navigator.clipboard.writeText(payload);
      setCopiedJson(true);
      onNotify('Ham gameState & secrets JSON panoya kopyalandı.', 'success');
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      onNotify('Panoya kopyalanamadı.', 'error');
    }
  }

  async function handleResetToLobby() {
    if (!roomCode || actionBusy) return;
    setActionBusy(true);
    try {
      await resetRoomToLobbyAsAdmin(roomCode, memberUids);
      setConfirmAction(null);
      onNotify(`${roomCode} odası güvenli şekilde lobiye döndürüldü.`, 'success');
    } catch {
      onNotify('Oda lobiye döndürülemedi.', 'error');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDeleteRoom() {
    if (!roomCode || actionBusy) return;
    setActionBusy(true);
    try {
      await deleteRoomByCodeAsAdmin(roomCode, memberUids);
      setConfirmAction(null);
      onNotify(`${roomCode} odası kalıcı olarak silindi.`, 'success');
      onClose();
    } catch {
      onNotify('Oda silinemedi.', 'error');
    } finally {
      setActionBusy(false);
    }
  }

  // --- BÖLÜM 3: OYUNA ÖZEL CANLI AKIŞ RENDERER ---
  function renderGameLiveFeed() {
    if (!room || room.status !== 'PLAYING') {
      return (
        <div className="p-5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 text-center space-y-1">
          <div className="text-2xl">🛋️</div>
          <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
            Oda şu an lobide veya oyun seçiyor
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Bir oyun başladığında sorular, cevaplar ve hamleler burada anlık görünecek.
          </div>
        </div>
      );
    }

    if (!phase && !gs.briefingPassed) {
      const readyMap = asRecord(gs.readyPlayers);
      const readyCount = players.filter((p) => Boolean(readyMap[p.uid])).length;
      return (
        <div className="p-4 rounded-2xl bg-indigo-500/8 border border-indigo-400/30 space-y-2">
          <div className="text-xs font-extrabold text-indigo-800 dark:text-indigo-200">
            📖 Kurallar & Hazır Ekranı ({readyCount}/{players.length} hazır)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {players.map((p) => (
              <span
                key={p.uid}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  readyMap[p.uid]
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-500'
                }`}
              >
                {readyMap[p.uid] ? '✓' : '⏳'} {p.name}
              </span>
            ))}
          </div>
        </div>
      );
    }

    if (phase === 'setup') {
      return (
        <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
          <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
            ⚙️ Oyun Kurulum Aşamasında
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Oda kurucusu mod, konu, zorluk veya tur ayarlarını seçiyor.
          </p>
        </div>
      );
    }

    const gameId = room.gameId;

    // 1. EVERYTHING-QUIZ
    if (gameId === 'everything-quiz') {
      const questions = Array.isArray(gs.questions)
        ? (gs.questions as Array<{
            question: string;
            options: string[];
            correctIndex: number;
            explanation?: string;
          }>)
        : [];
      const curIdx = Number(gs.currentIndex || 0);
      const q = questions[curIdx];
      const answers = asRecord(gs.answers);
      const answerTimes = asRecord(gs.answerTimes);
      const qStart = Number(gs.questionStartedAt || 0);

      if (!q) {
        return <FallbackGameView gs={gs} />;
      }

      return (
        <div className="space-y-3">
          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
              <span>Konu: <b className="text-zinc-800 dark:text-zinc-200">{String(gs.topic || '—')}</b></span>
              <span>Zorluk: <b>{String(gs.difficulty || 'medium')}</b></span>
            </div>
            <div className="text-sm font-black text-zinc-900 dark:text-white leading-snug">
              {q.question}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
              {(q.options || []).map((opt, idx) => {
                const isCorrect = idx === q.correctIndex;
                return (
                  <div
                    key={idx}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                      isCorrect
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-900 dark:text-emerald-200'
                        : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <span className="font-mono font-black">{OPTION_LETTERS[idx] || idx}.</span>
                    <span className="flex-1 min-w-0">{opt}</span>
                    {isCorrect && <span className="text-[10px] font-black shrink-0">✓ DOĞRU</span>}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Anlık Oyuncu Seçimleri
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {players.map((p) => {
                const pick = answers[p.uid];
                const hasPick = typeof pick === 'number';
                const isRight = hasPick && pick === q.correctIndex;
                const ansTs = Number(answerTimes[p.uid] || 0);
                const respSec =
                  ansTs > 0 && qStart > 0 ? Math.max(0, (ansTs - qStart) / 1000).toFixed(1) : null;
                return (
                  <div
                    key={p.uid}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-bold text-zinc-900 dark:text-white truncate">
                      {p.avatar || '🎮'} {p.name}
                    </span>
                    {hasPick ? (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                          isRight
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {OPTION_LETTERS[pick] || pick} {isRight ? '✓' : '✕'}
                        {respSec ? ` • ${respSec}s` : ''}
                      </span>
                    ) : (
                      <span className="text-[11px] text-zinc-400 shrink-0">⏳ Bekliyor</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    // 2. FLAG-QUIZ
    if (gameId === 'flag-quiz') {
      const questions = Array.isArray(gs.questions)
        ? (gs.questions as Array<{
            code: string;
            name: string;
            options: string[];
            correctIndex: number;
          }>)
        : [];
      const curIdx = Number(gs.currentIndex || 0);
      const q = questions[curIdx];
      const answers = asRecord(gs.answers);
      const qStart = Number(gs.questionStartedAt || 0);

      if (!q) return <FallbackGameView gs={gs} />;

      return (
        <div className="space-y-3">
          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row gap-4 items-center">
            <img
              src={`https://flagcdn.com/w160/${q.code.toLowerCase()}.png`}
              alt={q.name}
              className="w-28 h-20 object-contain rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 p-1 shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-2 w-full">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                  ✓ Doğru Ülke: {q.name} ({q.code.toUpperCase()})
                </span>
                <span className="text-[11px] font-bold text-zinc-500">
                  Zorluk: {String(gs.difficulty || 'medium')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(q.options || []).map((opt, idx) => (
                  <div
                    key={idx}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold truncate ${
                      idx === q.correctIndex
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-900 dark:text-emerald-200'
                        : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {OPTION_LETTERS[idx]}. {opt}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {players.map((p) => {
              const ans = asRecord(answers[p.uid]);
              const hasPick = typeof ans.optionIndex === 'number';
              const idx = Number(ans.optionIndex);
              const isRight = hasPick && idx === q.correctIndex;
              const ansAt = Number(ans.answeredAt || ans.submittedAt || 0);
              const respSec =
                ansAt > 0 && qStart > 0 ? Math.max(0, (ansAt - qStart) / 1000).toFixed(1) : null;
              return (
                <div
                  key={p.uid}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-bold text-zinc-900 dark:text-white truncate">
                    {p.avatar || '🎮'} {p.name}
                  </span>
                  {hasPick ? (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                        isRight
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {OPTION_LETTERS[idx]} {isRight ? '✓' : '✕'}
                      {respSec ? ` • ${respSec}s` : ''}
                    </span>
                  ) : (
                    <span className="text-[11px] text-zinc-400 shrink-0">⏳ Bekliyor</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // 3. TRUE-OR-BLUFF
    if (gameId === 'true-or-bluff') {
      const items = Array.isArray(gs.items)
        ? (gs.items as Array<{ statement: string; isTrue: boolean; explanation?: string }>)
        : [];
      const curIdx = Number(gs.currentIndex || 0);
      const item = items[curIdx];
      const answers = asRecord(gs.answers);
      const answerTimes = asRecord(gs.answerTimes);
      const qStart = Number(gs.questionStartedAt || 0);

      if (!item) return <FallbackGameView gs={gs} />;

      return (
        <div className="space-y-3">
          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-zinc-500">
                Konu: {String(gs.topic || '—')}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-black border ${
                  item.isTrue
                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/45 text-rose-700 dark:text-rose-300'
                }`}
              >
                {item.isTrue ? '✅ GERÇEK' : '🎭 BLÖF'}
              </span>
            </div>
            <div className="text-sm font-black text-zinc-900 dark:text-white leading-snug">
              “{item.statement}”
            </div>
            {item.explanation && (
              <p className="text-xs text-zinc-600 dark:text-zinc-400">{item.explanation}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {players.map((p) => {
              const pick = answers[p.uid];
              const hasPick = typeof pick === 'boolean';
              const isRight = hasPick && pick === item.isTrue;
              const ansTs = Number(answerTimes[p.uid] || 0);
              const respSec =
                ansTs > 0 && qStart > 0 ? Math.max(0, (ansTs - qStart) / 1000).toFixed(1) : null;
              return (
                <div
                  key={p.uid}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-bold text-zinc-900 dark:text-white truncate">
                    {p.avatar || '🎮'} {p.name}
                  </span>
                  {hasPick ? (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                        isRight
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {pick ? 'Gerçek' : 'Blöf'} {isRight ? '✓' : '✕'}
                      {respSec ? ` • ${respSec}s` : ''}
                    </span>
                  ) : (
                    <span className="text-[11px] text-zinc-400 shrink-0">⏳ Bekliyor</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // 4. CLOSEST-GUESS
    if (gameId === 'closest-guess') {
      const questions = Array.isArray(gs.questions)
        ? (gs.questions as Array<{
            question: string;
            answer: number;
            unit?: string;
            explanation?: string;
          }>)
        : [];
      const curIdx = Number(gs.currentIndex || 0);
      const q = questions[curIdx];
      const answers = asRecord(gs.answers);
      const roundPts = asRecord(gs.roundPoints);

      if (!q) return <FallbackGameView gs={gs} />;

      return (
        <div className="space-y-3">
          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="text-sm font-black text-zinc-900 dark:text-white leading-snug">
              {q.question}
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/45 text-emerald-800 dark:text-emerald-200 text-xs font-black font-mono">
              <span>🎯 Gerçek Cevap:</span>
              <span>
                {Number(q.answer).toLocaleString('tr-TR')} {q.unit || ''}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            {players.map((p) => {
              const g = asRecord(answers[p.uid]);
              const hasGuess = typeof g.value === 'number' && Number.isFinite(g.value);
              const val = Number(g.value);
              const diff = hasGuess ? Math.abs(val - q.answer) : null;
              const earned = Number(roundPts[p.uid] || 0);
              return (
                <div
                  key={p.uid}
                  className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-bold text-zinc-900 dark:text-white truncate">
                    {p.avatar || '🎮'} {p.name}
                  </span>
                  {hasGuess ? (
                    <div className="flex items-center gap-2 font-mono shrink-0">
                      <span className="font-black text-zinc-900 dark:text-white">
                        {val.toLocaleString('tr-TR')}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                        Δ {diff?.toLocaleString('tr-TR')}
                      </span>
                      {earned > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-black text-[11px]">
                          +{earned}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] text-zinc-400">⏳ Tahmin bekleniyor</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // 5. ISIM-SEHIR
    if (gameId === 'isim-sehir') {
      const letter = String(gs.currentLetter || '?');
      const submissions = asRecord(gs.submissions);
      const roundResults = asRecord(gs.roundResults);
      const roundTotals = asRecord(gs.roundTotals);
      const appeals = Object.values(asRecord(gs.appeals));

      return (
        <div className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/40 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-2xl bg-amber-500 text-zinc-950 font-black text-2xl flex items-center justify-center shadow-xs">
                {letter}
              </span>
              <div>
                <div className="text-xs font-black text-zinc-900 dark:text-white">
                  Aktif Harf: {letter} • Tur {Number(gs.currentRound || 1)}/{Number(gs.totalRounds || 5)}
                </div>
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                  {gs.hurryBy
                    ? `⚡ ${String(gs.hurryBy)} 6/6 bitirdi — son saniyeler!`
                    : `Hakem modu: ${String(gs.judgeMode || 'ai')}`}
                </div>
              </div>
            </div>
            {appeals.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold">
                ⚖️ {appeals.length} İtiraz
              </span>
            )}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead>
                <tr className="bg-zinc-100 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                  <th className="p-2 font-extrabold">Oyuncu</th>
                  {ISIM_SEHIR_CATS.map((c) => (
                    <th key={c.key} className="p-2 font-extrabold">
                      {c.label}
                    </th>
                  ))}
                  <th className="p-2 font-extrabold text-right">Tur</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800 bg-white dark:bg-[#141418]">
                {players.map((p) => {
                  const sub = asRecord(submissions[p.uid]);
                  const resRow = asRecord(roundResults[p.uid]);
                  const hasRes = Object.keys(resRow).length > 0;
                  return (
                    <tr key={p.uid}>
                      <td className="p-2 font-bold text-zinc-900 dark:text-white whitespace-nowrap">
                        {p.name}
                      </td>
                      {ISIM_SEHIR_CATS.map((c) => {
                        const cell = asRecord(resRow[c.key]);
                        const text = hasRes ? String(cell.answer || '') : String(sub[c.key] || '');
                        const pts = Number(cell.points || 0);
                        const isDup = Boolean(cell.isDuplicate);
                        return (
                          <td key={c.key} className="p-2 align-top">
                            <div className="font-semibold text-zinc-800 dark:text-zinc-200">
                              {text || '—'}
                            </div>
                            {hasRes && (
                              <span
                                className={`inline-block mt-0.5 px-1.5 py-0.2 rounded font-mono font-black text-[10px] ${
                                  pts > 0 && !isDup
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : pts > 0 && isDup
                                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-300'
                                }`}
                              >
                                +{pts}
                                {isDup ? ' Pişti' : ''}
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="p-2 text-right font-mono font-black text-indigo-600 dark:text-indigo-300">
                        {hasRes ? `+${Number(roundTotals[p.uid] || 0)}` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // 6. CODE-BREAKER
    if (gameId === 'code-breaker') {
      const mode = String(gs.mode || 'race');
      const maxAttempts = Number(gs.maxAttempts || 8);
      const roundDurationSec = Number(gs.roundDurationSec || 180);
      const progressMap = asRecord(gs.progress);
      const breakdownsMap = asRecord(gs.scoreBreakdowns);
      const firstCrackerUid = String(gs.firstCrackerUid || '');
      const revealedCode = Array.isArray(gs.revealedCode) ? (gs.revealedCode as number[]) : [];
      const secretEntries = Object.entries(detail.secrets || {});
      const firstSecretWithCode = secretEntries.find(([, s]) =>
        Array.isArray(s.targetCode) && (s.targetCode as unknown[]).length > 0
      );
      const liveTargetCode: number[] = firstSecretWithCode
        ? (firstSecretWithCode[1].targetCode as number[])
        : revealedCode;
      const duelOrder = Array.isArray(gs.duelOrder) ? (gs.duelOrder as string[]) : [];
      const duelTurn = Number(gs.duelTurn || 0);
      const crackedCount = players.filter(
        (p) => String(asRecord(progressMap[p.uid]).status || '') === 'cracked'
      ).length;
      const doneCount = players.filter((p) => {
        const st = String(asRecord(progressMap[p.uid]).status || '');
        return st === 'cracked' || st === 'failed';
      }).length;

      return (
        <div className="space-y-3">
          <div className="p-4 rounded-2xl bg-violet-500/10 border border-violet-400/40 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-violet-900 dark:text-violet-200">
                🔐 Gizli Hedef Şifre ({mode === 'duel' ? '2 Kişilik Düello' : 'Ortak Kasa Yarışı'})
              </span>
              <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                {Boolean(gs.allowRepeats) ? 'Tekrarlı Renk Açık' : 'Tekrarsız'} • Maks. {maxAttempts} hak • {roundDurationSec} sn
              </span>
            </div>

            {liveTargetCode.length > 0 ? (
              <PegRow code={liveTargetCode} />
            ) : (
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                {detail.secretsError || 'Gizli şifre henüz belirlenmedi veya temizlendi.'}
              </div>
            )}

            {mode === 'race' && (
              <div className="text-[11px] font-bold text-zinc-700 dark:text-zinc-300 flex flex-wrap gap-2 pt-0.5">
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  ✅ Kıran: {crackedCount}/{players.length}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                  🏁 Tamamlayan: {doneCount}/{players.length}
                </span>
              </div>
            )}

            {mode === 'duel' && duelOrder.length === 2 && (
              <div className="text-[11px] font-bold text-zinc-700 dark:text-zinc-300 flex flex-wrap gap-3 pt-1">
                <span>🔒 Şifreyi Kuran: {playerNameByUid(duelOrder[duelTurn])}</span>
                <span>🔎 Çözen: {playerNameByUid(duelOrder[1 - duelTurn])}</span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            {players.map((p) => {
              const prog = asRecord(progressMap[p.uid]);
              const bd = asRecord(breakdownsMap[p.uid]);
              const count = Number(prog.attemptsCount || 0);
              const bestExact = Number(prog.bestExact || 0);
              const bestMisplaced = Number(prog.bestMisplaced || 0);
              const elapsedSec =
                typeof prog.elapsedSec === 'number'
                  ? prog.elapsedSec
                  : typeof bd.elapsedSec === 'number'
                  ? bd.elapsedSec
                  : null;
              const st = String(prog.status || 'playing');
              const bdTotal = typeof bd.total === 'number' ? bd.total : null;
              const bdPartial = typeof bd.partialBonus === 'number' ? bd.partialBonus : 0;

              return (
                <div
                  key={p.uid}
                  className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                      <span>
                        {p.avatar || '🎮'} {p.name}
                      </span>
                      {firstCrackerUid === p.uid && (
                        <span className="px-1.5 py-0.2 rounded-full bg-amber-400/25 text-amber-800 dark:text-amber-200 text-[10px] font-black">
                          🥇 İlk Kıran
                        </span>
                      )}
                    </div>
                    {bdTotal !== null && (
                      <div className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {st === 'cracked'
                          ? `${Number(bd.base || 0)} + ${Number(bd.remainingBonus || 0)} hak + ${Number(bd.speedBonus || 0)}⚡${
                              Number(bd.firstCrackBonus || 0) > 0
                                ? ` + ${Number(bd.firstCrackBonus)}🥇`
                                : ''
                            } = ${bdTotal} pt`
                          : bdPartial > 0
                          ? `En yakın tahmin: +${bdPartial} pt`
                          : '0 pt'}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                    <span className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 font-bold">
                      Deneme: {count}/{maxAttempts}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                      🎯 {bestExact}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 font-bold">
                      🔄 {bestMisplaced}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-extrabold ${
                        st === 'cracked'
                          ? 'bg-emerald-500 text-zinc-950'
                          : st === 'failed'
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                      }`}
                    >
                      {st === 'cracked'
                        ? `✅ Kırdı${elapsedSec !== null ? ` (${elapsedSec} sn)` : ''}`
                        : st === 'failed'
                        ? 'Bitti'
                        : 'Çözüyor'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // 7. BOX-DUEL
    if (gameId === 'box-duel') {
      const boxes = asRecord(gs.boxes);
      const actions = asRecord(gs.actions);
      const shieldsLeft = asRecord(gs.shieldsLeft);
      const logs = Array.isArray(gs.roundLogs)
        ? (gs.roundLogs as Array<{ text: string; tone?: string }>)
        : [];

      return (
        <div className="space-y-3">
          <div className="space-y-2">
            {players.map((p) => {
              const box = asRecord(boxes[p.uid]);
              const act = asRecord(actions[p.uid]);
              const actType = String(act.type || '');
              const targetUid = String(act.targetUid || '');
              const shields = Number(shieldsLeft[p.uid] ?? 0);

              const actionText =
                actType === 'shield'
                  ? '🛡️ Kalkan'
                  : actType === 'peace'
                  ? '🤝 Barışçıl'
                  : actType === 'swap'
                  ? `🥷 Takas → ${targetUid ? playerNameByUid(targetUid) : '?'}`
                  : '⏳ Seçim bekliyor';

              return (
                <div
                  key={p.uid}
                  className="p-3 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-zinc-900 dark:text-white truncate">
                      {p.avatar || '🎮'} {p.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-extrabold">
                      🛡️ {shields}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {box.label ? (
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold border ${
                          box.type === 'bomb'
                            ? 'bg-rose-500/15 border-rose-400/50 text-rose-700 dark:text-rose-300'
                            : box.type === 'jackpot'
                            ? 'bg-amber-500/15 border-amber-400/50 text-amber-800 dark:text-amber-300'
                            : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                        }`}
                      >
                        {String(box.icon || '📦')} {String(box.label)}
                      </span>
                    ) : null}
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                      {actionText}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {logs.length > 0 && (
            <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                Tur Olay Günlüğü
              </div>
              {logs.map((l, i) => (
                <div key={i} className="text-xs text-zinc-700 dark:text-zinc-300">
                  {l.text}
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // 8. HOT-COLD
    if (gameId === 'hot-cold') {
      const mode = String(gs.mode || 'grid');
      const turnOrder = Array.isArray(gs.turnOrder) ? (gs.turnOrder as string[]) : [];
      const activeUid = turnOrder[Number(gs.turnIndex || 0)] || '';
      const mineCells = Array.isArray(gs.mineCells) ? (gs.mineCells as number[]) : [];
      const openedCells = asRecord(gs.openedCells);
      const history = Array.isArray(gs.history)
        ? (gs.history as Array<{ name: string; type: string; value?: number }>)
        : [];

      return (
        <div className="space-y-3">
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-400/40 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black text-rose-900 dark:text-rose-200">
              <span>
                {mode === 'grid'
                  ? `💣 Gizli Mayın Hücreleri: ${mineCells.map((m) => `#${m}`).join(', ') || '—'}`
                  : `💣 Gizli Mayın Sayısı: ${Number(gs.mine || 0)} (Aralık: ${Number(gs.minBound || 1)}–${Number(gs.maxBound || 100)})`}
              </span>
              <span>Yön: {Number(gs.turnDirection || 1) === 1 ? '↻ İleri' : '↺ Ters'}</span>
            </div>
            <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300 flex flex-wrap gap-3">
              <span>🎯 Sıradaki: {activeUid ? playerNameByUid(activeUid) : '—'}</span>
              {mode === 'grid' && (
                <span>
                  Açılan Güvenli Kutu: {Object.keys(openedCells).length} /{' '}
                  {Math.max(0, Number(gs.maxRange || 25) - mineCells.length)}
                </span>
              )}
            </div>
          </div>

          {history.length > 0 && (
            <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                Son Hamleler
              </div>
              {history.slice(0, 6).map((h, i) => (
                <div key={i} className="text-xs text-zinc-700 dark:text-zinc-300 flex justify-between">
                  <span>
                    <b>{h.name}</b> • {h.type}
                    {typeof h.value === 'number' ? ` (#${h.value})` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    // 9. MEMORY-MATCH
    if (gameId === 'memory-match') {
      const cards = Array.isArray(gs.cards)
        ? (gs.cards as Array<{ id: number; icon: string; matchedBy: string | null }>)
        : [];
      const flipped = Array.isArray(gs.flippedIndices) ? (gs.flippedIndices as number[]) : [];
      const turnOrder = Array.isArray(gs.turnOrder) ? (gs.turnOrder as string[]) : [];
      const activeUid = turnOrder[Number(gs.turnIndex || 0)] || '';
      const cols = Math.min(8, Math.max(3, Number(gs.cols || 4)));

      return (
        <div className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-400/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-sky-900 dark:text-sky-200">
              🎯 Sıradaki: {activeUid ? playerNameByUid(activeUid) : '—'}
            </span>
            <span className="font-bold text-zinc-700 dark:text-zinc-300">
              🔥 Seri: {Number(gs.streak || 0)} • {String(gs.lastEvent || '')}
            </span>
          </div>

          {cards.length > 0 && (
            <div
              className="grid gap-1.5 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800"
              style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
            >
              {cards.map((c, idx) => {
                const isFlipped = flipped.includes(idx);
                const isMatched = c.matchedBy !== null;
                return (
                  <div
                    key={c.id ?? idx}
                    title={
                      isMatched
                        ? `Eşleşti: ${playerNameByUid(c.matchedBy || '')}`
                        : isFlipped
                        ? 'Şu an açık'
                        : 'Kapalı (Admin önizleme)'
                    }
                    className={`h-9 rounded-lg border flex items-center justify-center text-base select-none ${
                      isFlipped
                        ? 'bg-amber-400/25 border-amber-500 ring-1 ring-amber-400'
                        : isMatched
                        ? 'bg-emerald-500/15 border-emerald-500/40 opacity-60'
                        : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 opacity-85'
                    }`}
                  >
                    {c.icon}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    // 10. OPERATION-ZERO (Asimetrik Co-op Cihaz Çözme)
    if (gameId === 'operation-zero') {
      const techUid = String(gs.technicianUid || '');
      const manualRevision = String(gs.manualRevision || '');
      const assignmentsMap = asRecord(gs.expertAssignments);
      const techSecret = asRecord(detail.secrets[techUid]);
      const device = asRecord(techSecret.device);
      const indicator = asRecord(device.indicator);
      const secretModules = Array.isArray(techSecret.modules)
        ? (techSecret.modules as Array<{
            id: string;
            type: string;
            title: string;
            icon: string;
            solutionText: string;
          }>)
        : [];
      const finalModules = Array.isArray(gs.finalModules)
        ? (gs.finalModules as Array<{
            id: string;
            type: string;
            title: string;
            icon: string;
            solved: boolean;
            solutionText: string;
          }>)
        : [];
      const moduleStates = Array.isArray(gs.moduleStates)
        ? (gs.moduleStates as Array<{
            id: string;
            type: string;
            title: string;
            icon: string;
            solved: boolean;
            strikes?: number;
          }>)
        : [];

      const secretById = new Map(secretModules.map((m) => [m.id, m]));
      const finalById = new Map(finalModules.map((m) => [m.id, m]));
      const strikes = Number(gs.strikes || 0);
      const maxStrikes = Number(gs.maxStrikes || 3);
      const experts = players.filter((p) => p.uid !== techUid);
      const modShortName: Record<string, string> = {
        wires: '🔌 Kablo',
        keypad: '🔣 Sembol',
        button: '🔴 Buton',
        cipher: '🔐 Şifre',
        signal: '📡 Sinyal',
      };

      return (
        <div className="space-y-3">
          {/* Rol Dağılımı, Dinamik Kılavuz Revizyonu, Hata ve Cihaz Bilgileri */}
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-400/40 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-black text-rose-900 dark:text-rose-200">
                  🔧 Teknisyen: {techUid ? playerNameByUid(techUid) : '—'}
                </span>
                {manualRevision && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 font-mono text-[10px] font-black text-amber-900 dark:text-amber-200">
                    Kılavuz Rev. {manualRevision}
                  </span>
                )}
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/45 font-mono font-black text-rose-800 dark:text-rose-200">
                ❌ Hata: {strikes} / {maxStrikes}
              </span>
            </div>

            {experts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-bold text-zinc-500 dark:text-zinc-400">
                  📘 İzole Uzman Kılavuzları:
                </span>
                {experts.map((ex) => {
                  const exSecret = asRecord(detail.secrets[ex.uid]);
                  const fromSecret = Array.isArray(exSecret.assignedModuleTypes)
                    ? (exSecret.assignedModuleTypes as string[])
                    : [];
                  const fromState = Array.isArray(assignmentsMap[ex.uid])
                    ? (assignmentsMap[ex.uid] as string[])
                    : [];
                  const assigned = fromSecret.length > 0 ? fromSecret : fromState;
                  return (
                    <span
                      key={ex.uid}
                      className="px-2.5 py-0.5 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-bold text-zinc-800 dark:text-zinc-200"
                    >
                      {ex.avatar || '📘'} {ex.name}
                      {assigned.length > 0
                        ? ` → ${assigned.map((t) => modShortName[t] || t).join(', ')}`
                        : ' (atanmadı)'}
                    </span>
                  );
                })}
              </div>
            )}

            {typeof device.serial === 'string' && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono font-bold text-zinc-800 dark:text-zinc-200">
                <span className="px-2 py-0.5 rounded-lg bg-white/80 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  Seri: {device.serial} ({device.serialLastDigitOdd ? 'Tek' : 'Çift'})
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-white/80 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  🔋 {Number(device.batteries || 0)} Pil
                </span>
                {typeof indicator.label === 'string' && (
                  <span className="px-2 py-0.5 rounded-lg bg-white/80 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                    {indicator.lit ? '🟡' : '⚫'} {indicator.label}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Modül Durumları + Admin İçin Dinamik Gerçek Çözümler */}
          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              🧩 Dinamik Modüller & Gerçek Çözümler (Yalnızca Admin Görür)
            </div>
            {moduleStates.length === 0 ? (
              <FallbackGameView gs={gs} />
            ) : (
              moduleStates.map((mod) => {
                const solutionText =
                  secretById.get(mod.id)?.solutionText ||
                  finalById.get(mod.id)?.solutionText ||
                  'Gizli çözüm verisi bekleniyor.';
                return (
                  <div
                    key={mod.id}
                    className={`p-3 rounded-xl border space-y-1 text-xs ${
                      mod.solved
                        ? 'bg-emerald-500/10 border-emerald-500/40'
                        : 'bg-white dark:bg-zinc-900/80 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-zinc-900 dark:text-white">
                        {mod.icon} {mod.title}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {Number(mod.strikes || 0) > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 font-mono text-[10px] font-black">
                            {mod.strikes} hata
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                            mod.solved
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {mod.solved ? '✓ Çözüldü' : '⏳ Bekliyor'}
                        </span>
                      </div>
                    </div>
                    <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                      🔑 {solutionText}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {detail.secretsError && (
            <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/40 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
              ⚠️ {detail.secretsError}
            </div>
          )}
        </div>
      );
    }

    // 11. FOOTBALL-PAIR (FUTBOLCU ÇİFTİ)
    if (gameId === 'football-pair') {
      const fpMode = String(gs.mode || 'criteria-pair');

      if (fpMode === 'grid-duel') {
        const rowCriteria = Array.isArray(gs.rowCriteria)
          ? (gs.rowCriteria as GridAxisCriterion[])
          : [];
        const colCriteria = Array.isArray(gs.colCriteria)
          ? (gs.colCriteria as GridAxisCriterion[])
          : [];
        const cells = Array.isArray(gs.gridCells) ? (gs.gridCells as GridCellState[]) : [];
        const ot = asRecord(gs.overtime);
        const otQuestion = ot.question as CriteriaQuestion | undefined;

        return (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-emerald-700 dark:text-emerald-300">
                ⚔️ 3×3 Futbol Izgarası • {String(gs.leagueScope || 'mixed')} / {String(gs.difficulty || 'medium')}
              </span>
              {typeof gs.lastMoveNote === 'string' && gs.lastMoveNote && (
                <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                  {gs.lastMoveNote}
                </span>
              )}
            </div>

            {phase === 'overtime' && otQuestion && (
              <div className="p-3 rounded-2xl bg-amber-500/12 border border-amber-400/45 space-y-1.5 text-xs">
                <div className="font-black text-amber-900 dark:text-amber-200">
                  ⚡ Ani Ölüm Uzatması (Tur {Number(ot.round || 1)}): {otQuestion.leftLabel} × {otQuestion.rightLabel}
                </div>
                {footballDb && (
                  <div className="text-[11px] text-zinc-700 dark:text-zinc-300">
                    Popüler cevaplar:{' '}
                    {getPopularAnswersForQuestion(footballDb, otQuestion, 4)
                      .map((x) => x.name)
                      .join(', ')}
                  </div>
                )}
              </div>
            )}

            {cells.length === 9 && rowCriteria.length === 3 && colCriteria.length === 3 && (
              <div className="grid grid-cols-4 gap-1.5 text-[11px]">
                <div className="p-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 font-black text-center flex items-center justify-center">
                  ⚽ 3×3
                </div>
                {colCriteria.map((col, idx) => (
                  <div
                    key={`insp_col_${idx}`}
                    className="p-2 rounded-xl bg-zinc-900 text-white font-extrabold text-center truncate"
                  >
                    {col.badge} {col.label}
                  </div>
                ))}
                {[0, 1, 2].map((rIdx) => (
                  <div key={`insp_row_${rIdx}`} className="contents">
                    <div className="p-2 rounded-xl bg-zinc-900 text-white font-extrabold text-center flex items-center justify-center truncate">
                      {rowCriteria[rIdx].badge} {rowCriteria[rIdx].label}
                    </div>
                    {[0, 1, 2].map((cIdx) => {
                      const cell = cells[rIdx * 3 + cIdx];
                      const hints =
                        !cell?.owner && footballDb
                          ? getPopularPlayersForGridCell(
                              footballDb,
                              rowCriteria[rIdx],
                              colCriteria[cIdx],
                              2
                            ).map((p) => p.name)
                          : [];
                      return (
                        <div
                          key={`insp_cell_${rIdx}_${cIdx}`}
                          className={`p-2 rounded-xl border text-center ${
                            cell?.owner === 'X'
                              ? 'bg-rose-500/15 border-rose-500/45 text-rose-900 dark:text-rose-200'
                              : cell?.owner === 'O'
                              ? 'bg-sky-500/15 border-sky-500/45 text-sky-900 dark:text-sky-200'
                              : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-500'
                          }`}
                        >
                          {cell?.owner ? (
                            <div className="font-black truncate">
                              {cell.owner}: {cell.playerName}
                            </div>
                          ) : (
                            <div className="text-[10px] leading-tight">
                              {hints.length > 0 ? hints.join(', ') : 'Boş'}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      }

      // Mod 1: Kriter Çifti
      const questions = Array.isArray(gs.questions) ? (gs.questions as CriteriaQuestion[]) : [];
      const curQ = questions[Number(gs.currentIndex || 0)];
      const answers = asRecord(gs.answers);
      if (!curQ) return <FallbackGameView gs={gs} />;

      const popular = footballDb ? getPopularAnswersForQuestion(footballDb, curQ, 5) : [];
      const validPickCounts = new Map<string, number>();
      players.forEach((p) => {
        const sub = asRecord(answers[p.uid]);
        const eid = String(sub.entityId || '');
        if (eid && footballDb && validateCriteriaAnswer(footballDb, curQ, eid).valid) {
          validPickCounts.set(eid, (validPickCounts.get(eid) || 0) + 1);
        }
      });

      return (
        <div className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-zinc-500">
              <span>🎯 Kriter Çifti ({curQ.type})</span>
              <span>{curQ.validCount} doğrulanmış cevap</span>
            </div>
            <div className="text-sm font-black text-zinc-900 dark:text-white">
              {curQ.leftLabel} × {curQ.rightLabel}
            </div>
            {popular.length > 0 && (
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                💡 Popüler geçerli cevaplar: {popular.map((x) => x.name).join(', ')}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {players.map((p) => {
              const sub = asRecord(answers[p.uid]);
              const eid = String(sub.entityId || '');
              const ename = String(sub.entityName || '');
              const check =
                eid && footballDb ? validateCriteriaAnswer(footballDb, curQ, eid) : null;
              const isDup = Boolean(check?.valid && (validPickCounts.get(eid) || 0) > 1);
              return (
                <div
                  key={p.uid}
                  className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-bold text-zinc-900 dark:text-white truncate">
                    {p.avatar || '🎮'} {p.name}
                  </span>
                  {eid ? (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                        check
                          ? check.valid
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                      }`}
                    >
                      {ename} {check ? (check.valid ? (isDup ? '🤝' : '🌟') : '✕') : ''}
                    </span>
                  ) : (
                    <span className="text-[11px] text-zinc-400 shrink-0">⏳ Bekliyor</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (gameId === 'vaka-404') {
      const activeCaseId = String(gs.activeCaseId || '');
      const fullCase = vakaCases?.find((c) => c.id === activeCaseId) || null;
      const folderSlots = Array.isArray(gs.folderSlots)
        ? (gs.folderSlots as VakaPublicFolderSlot[])
        : [];
      const pinnedClues = Array.isArray(gs.pinnedClues)
        ? (gs.pinnedClues as PinnedClueItem[])
        : [];
      const votesObj = asRecord(gs.votes);
      const votes: FinalVotesMap = {
        culprit: asRecord(votesObj.culprit) as Record<string, string>,
        evidence: asRecord(votesObj.evidence) as Record<string, string>,
        motive: asRecord(votesObj.motive) as Record<string, string>,
      };
      const consensus = evaluateAllQuestionsConsensus(
        votes,
        players.map((p) => p.uid)
      );
      const culprit = fullCase?.suspects.find((s) => s.id === fullCase.questions.culpritId);
      const correctEvidence = fullCase?.questions.evidenceOptions.find(
        (e) => e.id === fullCase.questions.correctEvidenceId
      );
      const correctMotive = fullCase?.questions.motiveOptions.find(
        (m) => m.id === fullCase.questions.correctMotiveId
      );
      const playerNameByUid = new Map(players.map((p) => [p.uid, `${p.avatar || '🕵️'} ${p.name}`]));

      return (
        <div className="space-y-3 text-xs">
          {/* Aktif Vaka & Gerçek Çözüm (Admin Spoiler) */}
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/40 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-black text-zinc-900 dark:text-white">
                🔎 {String(gs.caseTitle || 'Vaka Seçiliyor')}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-900/10 dark:bg-white/10 text-zinc-700 dark:text-zinc-200">
                İpucu: {Number(gs.hintsUsed || 0)}/{Number(gs.maxHints ?? 2)}
              </span>
            </div>
            {fullCase ? (
              <div className="space-y-1 text-[11px]">
                <div>
                  <strong className="text-rose-700 dark:text-rose-300">Gerçek Fail:</strong>{' '}
                  {culprit ? `${culprit.avatarEmoji} ${culprit.name} (${culprit.role})` : '-'}
                </div>
                <div>
                  <strong className="text-amber-800 dark:text-amber-300">Kritik Delil:</strong>{' '}
                  {correctEvidence?.label || '-'}
                </div>
                <div>
                  <strong className="text-indigo-700 dark:text-indigo-300">Motivasyon:</strong>{' '}
                  {correctMotive?.label || '-'}
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-zinc-500">Vaka detayı yükleniyor...</div>
            )}
          </div>

          {/* Klasör Sahiplik Haritası */}
          {folderSlots.length > 0 && (
            <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
              <div className="font-extrabold text-zinc-700 dark:text-zinc-300">
                📂 Klasör Dağılımı ({folderSlots.length} slot)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {folderSlots.map((sl) => (
                  <div
                    key={sl.slotId}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2"
                  >
                    <span className="font-bold truncate">
                      {sl.icon} {sl.title}
                      {sl.partLabel ? ` (${sl.partLabel})` : ''}
                    </span>
                    <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 shrink-0">
                      {playerNameByUid.get(sl.ownerUid) || '⚠️ Ayrıldı'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Final 3 Soru Canlı Uzlaşma Durumu */}
          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
            <div className="font-extrabold text-zinc-700 dark:text-zinc-300">
              ⚖️ Final Uzlaşma Durumu ({consensus.allUnanimous ? '✅ Teslime Hazır' : '⏳ Sürüyor'})
            </div>
            {[
              { label: '1) Fail', st: consensus.culprit },
              { label: '2) Kesin Delil', st: consensus.evidence },
              { label: '3) Motivasyon', st: consensus.motive },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800"
              >
                <span className="font-bold">{row.label}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                    row.st.isUnanimous
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {row.st.isUnanimous
                    ? `✅ Uzlaşıldı (${row.st.totalActive}/${row.st.totalActive})`
                    : `⚠️ ${row.st.topChoiceCount}/${row.st.totalActive} (Oy: ${row.st.votedCount})`}
                </span>
              </div>
            ))}
          </div>

          {/* Ortak Panoya Sabitlenen İpuçları */}
          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
            <div className="font-extrabold text-zinc-700 dark:text-zinc-300">
              📌 Ortak Pano ({pinnedClues.length} kart)
            </div>
            {pinnedClues.length === 0 ? (
              <div className="text-[11px] text-zinc-500">Henüz panoya sabitlenen kart yok.</div>
            ) : (
              <div className="space-y-1.5">
                {pinnedClues.map((p) => (
                  <div
                    key={p.clueId}
                    className={`p-2 rounded-lg border text-[11px] ${
                      p.isContradiction
                        ? 'bg-rose-500/10 border-rose-400/45'
                        : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-bold mb-0.5">
                      <span>
                        {p.folderIcon} {p.folderTitle} {p.isContradiction ? '• ⚠️ ÇELİŞKİ' : ''}
                      </span>
                      <span className="text-[10px] text-zinc-400">📌 {p.pinnedByName}</span>
                    </div>
                    <div className="text-zinc-700 dark:text-zinc-300">{p.text}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    return <FallbackGameView gs={gs} />;
  }

  const voicePeers = Object.values(room?.voicePeers || {});
  const voiceSignalsCount = Object.keys(room?.voiceSignals || {}).length;
  const configSnapshot = asRecord(gs.configSnapshot);
  const snapshotParams = asRecord(configSnapshot.params);
  const snapshotModes = asRecord(configSnapshot.modes);
  const snapshotSetupOptions = asRecord(configSnapshot.setupOptions);
  const snapshotSelectedModeId = String(
    configSnapshot.selectedModeId || gs.mode || gs.modeId || (room?.gameId === 'flag-quiz' ? gs.difficulty : '') || ''
  );
  const modeSchemasForRoom = room?.gameId ? GAME_MODE_SCHEMAS[room.gameId] || [] : [];
  const setupSchemasForRoom = room?.gameId ? GAME_SETUP_OPTION_SCHEMAS[room.gameId] || [] : [];
  const lockedSnapshotOptions = Object.entries(snapshotSetupOptions)
    .map(([key, raw]) => {
      const cfg = asRecord(raw);
      const schema = setupSchemasForRoom.find((s) => s.key === key);
      return {
        key,
        label: schema?.label || key,
        allowHostOverride: cfg.allowHostOverride !== false,
        defaultValue: cfg.defaultValue,
        options: Array.isArray(cfg.options) ? cfg.options : [],
      };
    })
    .filter((item) => !item.allowHostOverride);
  const hasSnapshotContent =
    Object.keys(snapshotParams).length > 0 ||
    Object.keys(snapshotModes).length > 0 ||
    Object.keys(snapshotSetupOptions).length > 0 ||
    Boolean(snapshotSelectedModeId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Canlı Oda İzleyici: ${roomCode}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end animate-fade-in-up"
    >
      <div className="w-full lg:max-w-3xl h-full bg-zinc-100 dark:bg-[#0d0d11] border-l border-zinc-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden">
        {/* SABİT ÜST BAŞLIK */}
        <div className="shrink-0 px-4 sm:px-6 py-4 bg-white dark:bg-[#131318] border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => void handleCopyRoomCode()}
              title="Oda kodunu kopyala"
              className="px-3 py-1.5 rounded-xl bg-indigo-500/12 hover:bg-indigo-500/20 border border-indigo-400/40 font-mono font-black text-sm text-indigo-700 dark:text-indigo-300 tracking-wider cursor-pointer shrink-0"
            >
              {roomCode} {copiedCode ? '✓' : '📋'}
            </button>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase tracking-wider shrink-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              CANLI
            </span>

            {room && (
              <span className="hidden sm:inline text-xs font-extrabold text-zinc-700 dark:text-zinc-300 truncate">
                {resolvedGame ? `${resolvedGame.icon} ${resolvedGame.name}` : 'Lobi'}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="İzleyiciyi kapat"
            className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 font-black flex items-center justify-center transition cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* KAYDIRILABİLİR İÇERİK */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {detail.loading ? (
            <div className="py-16 text-center text-xs font-bold text-zinc-500 animate-pulse">
              Canlı oda verisi yükleniyor...
            </div>
          ) : !detail.exists || !room ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 text-center space-y-2">
              <div className="text-3xl">💨</div>
              <div className="text-sm font-black text-zinc-900 dark:text-white">
                Bu oda artık mevcut değil
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Tüm oyuncular ayrıldığı için veya temizlendiği için oda kapatılmış.
              </div>
            </div>
          ) : (
            <>
              {/* 1. ÜST ÖZET & CANLI DURUM */}
              <section className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-xl shrink-0">
                      {resolvedGame?.icon || '🏠'}
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-base font-black text-zinc-900 dark:text-white truncate">
                        {resolvedGame?.name || 'Oda Lobisi'}
                      </h2>
                      <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                          {room.status}
                        </span>
                        <span>•</span>
                        <span>Faz: {phaseLabel}</span>
                        {progressLabel && (
                          <>
                            <span>•</span>
                            <span className="font-bold text-zinc-800 dark:text-zinc-200">
                              {progressLabel}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {countdownSec !== null && (
                      <span
                        className={`px-3 py-1 rounded-full font-mono font-black text-xs border ${
                          countdownSec <= 5
                            ? 'bg-rose-500/15 border-rose-500/45 text-rose-700 dark:text-rose-300 animate-pulse'
                            : 'bg-indigo-500/12 border-indigo-400/35 text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        ⏱️ {formatSecClock(countdownSec)}
                      </span>
                    )}
                    {room.marathon && (
                      <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/45 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold">
                        🏆 Maraton ({room.marathon.currentIndex + 1}/{room.marathon.queue.length})
                      </span>
                    )}
                  </div>
                </div>
              </section>

              {/* 2. OYUNCULAR & ANLIK TABLO */}
              <section className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    👥 Oyuncular ({players.length})
                    {spectators.length > 0 ? ` • 🍿 Seyirciler (${spectators.length})` : ''}
                  </h3>
                  <span className="text-[11px] text-zinc-400 font-mono">
                    Ton: {appConfig.room.matchSummaryTone}
                  </span>
                </div>

                <div className="space-y-2">
                  {sortedPlayers.map((p: Player) => {
                    const isHostPlayer = p.uid === room.hostId;
                    const presence = PRESENCE_BADGE[p.presenceStatus || 'ready'] || PRESENCE_BADGE.ready;
                    const conn = formatAgo(p.lastSeen, nowMs);
                    const matchScore = Number(scoresMap[p.uid] || 0);
                    const actedInfo = hasPlayerActedInCurrentTurn(room, p.uid);

                    return (
                      <div
                        key={p.uid}
                        className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/90 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-base shrink-0">
                            {p.avatar || '🎮'}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-extrabold text-zinc-900 dark:text-white truncate">
                                {p.name}
                              </span>
                              {isHostPlayer && (
                                <span className="text-[10px] font-black px-1.5 py-0.2 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-400/35">
                                  👑 Host
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full border ${presence.cls}`}
                              >
                                {presence.icon} {presence.label}
                              </span>
                            </div>
                            <div className="text-[11px] flex flex-wrap items-center gap-2 text-zinc-500 dark:text-zinc-400">
                              <span className={conn.online ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                                {conn.online ? '●' : '○'} {conn.label}
                              </span>
                              {(p.trophies || 0) > 0 && <span>🏆 {p.trophies}</span>}
                              {(p.winStreak || 0) >= 2 && <span>🔥 {p.winStreak} Seri</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                          {actedInfo.applicable && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                actedInfo.acted
                                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/15 border-amber-500/35 text-amber-800 dark:text-amber-300'
                              }`}
                            >
                              {actedInfo.acted ? '✅' : '⏳'} {actedInfo.label}
                            </span>
                          )}
                          {room.status === 'PLAYING' && (
                            <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono font-black text-xs text-zinc-900 dark:text-white">
                              {matchScore} pt
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {spectators.length > 0 && (
                  <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-zinc-500">🍿 Seyirciler:</span>
                    {spectators.map((s) => (
                      <span
                        key={s.uid}
                        className="px-2.5 py-0.5 rounded-full bg-sky-500/10 border border-sky-400/30 text-[11px] font-bold text-sky-800 dark:text-sky-200"
                      >
                        {s.avatar || '🍿'} {s.name}
                        {s.wantsToJoin ? ' (🎮 Katılmak istiyor)' : ''}
                      </span>
                    ))}
                  </div>
                )}
              </section>

              {/* 3. ANLIK CEVAPLAR & OYUN İÇİ CANLI AKIŞ */}
              <section className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  ⚡ Anlık Oyun Akışı & Cevaplar
                </h3>
                {renderGameLiveFeed()}
              </section>

              {/* 4. TEKNİK DETAYLAR & HATA AYIKLAMA (AKORDEON) */}
              <section className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setTechOpen((prev) => !prev)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-xs font-extrabold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900/50 transition cursor-pointer"
                >
                  <span>🛠️ Teknik Detaylar & Hata Ayıklama (Ses, Snapshot, Ham JSON)</span>
                  <span>{techOpen ? '▲' : '▼'}</span>
                </button>

                {techOpen && (
                  <div className="p-4 pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
                    {/* Sesli Sohbet Özeti */}
                    <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-1.5 text-xs">
                      <div className="font-extrabold text-zinc-900 dark:text-white">
                        🎙️ Sesli Sohbet ({voicePeers.length} katılımcı • {voiceSignalsCount} WebRTC çifti)
                      </div>
                      {voicePeers.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {voicePeers.map((vp) => (
                            <span
                              key={vp.uid}
                              className="px-2 py-0.5 rounded-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-[11px] font-semibold"
                            >
                              {vp.muted ? '🔇' : '🎙️'} {playerNameByUid(vp.uid)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[11px] text-zinc-500">Ses odasında kimse yok.</div>
                      )}
                    </div>

                    {/* configSnapshot Özeti */}
                    <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-extrabold text-zinc-900 dark:text-white">
                          🔒 Kilitli Maç Yapılandırması (configSnapshot)
                        </div>
                        {typeof configSnapshot.schemaVersion === 'number' && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold">
                            v{configSnapshot.schemaVersion}
                          </span>
                        )}
                      </div>

                      {hasSnapshotContent ? (
                        <div className="space-y-2.5">
                          {/* Seçili Mod ve Mod Durumları */}
                          {(snapshotSelectedModeId || Object.keys(snapshotModes).length > 0) && (
                            <div className="space-y-1">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                                🧩 Aktif Mod & Modül Durumu
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {snapshotSelectedModeId && (
                                  <span className="px-2.5 py-0.5 rounded-lg bg-indigo-600 text-white font-bold text-[11px]">
                                    Seçili Mod:{' '}
                                    {modeSchemasForRoom.find((m) => m.id === snapshotSelectedModeId)
                                      ?.label || snapshotSelectedModeId}
                                  </span>
                                )}
                                {Object.entries(snapshotModes).map(([mId, rawMode]) => {
                                  const mObj = asRecord(rawMode);
                                  const st = String(mObj.status || 'active');
                                  const schema = modeSchemasForRoom.find((m) => m.id === mId);
                                  const badgeCls =
                                    st === 'active'
                                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                                      : st === 'coming_soon'
                                      ? 'bg-violet-500/15 border-violet-500/35 text-violet-800 dark:text-violet-200'
                                      : st === 'maintenance'
                                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-800 dark:text-amber-200'
                                      : 'bg-zinc-200/80 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-500';
                                  return (
                                    <span
                                      key={mId}
                                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${badgeCls}`}
                                    >
                                      {schema?.icon ? `${schema.icon} ` : ''}
                                      {schema?.label || mId}: {st}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Host Kilitli Ayarlar */}
                          {lockedSnapshotOptions.length > 0 && (
                            <div className="space-y-1">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                                🔒 Host Kilitli Sabit Ayarlar ({lockedSnapshotOptions.length})
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {lockedSnapshotOptions.map((item) => (
                                  <span
                                    key={item.key}
                                    className="px-2.5 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-900 dark:text-amber-200 text-[11px] font-bold"
                                  >
                                    🔒 {item.label}:{' '}
                                    <b className="font-mono">{String(item.defaultValue)}</b>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Dondurulmuş Mekanik Parametreleri */}
                          {Object.keys(snapshotParams).length > 0 && (
                            <div className="space-y-1">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                                ⚙️ Mekanik Parametreleri
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {Object.entries(snapshotParams).map(([k, v]) => (
                                  <span
                                    key={k}
                                    className="px-2 py-0.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 font-mono text-[11px]"
                                  >
                                    {k}: <b>{String(v)}</b>
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-zinc-500">
                          Aktif maç snapshot'ı yok (oda lobide veya varsayılan parametrelerle).
                        </div>
                      )}
                    </div>

                    {/* Ham JSON */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500">
                          Ham gameState & secrets JSON
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyRawJson()}
                          className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-extrabold transition cursor-pointer"
                        >
                          {copiedJson ? '✓ Kopyalandı' : '📋 JSON Kopyala'}
                        </button>
                      </div>
                      <pre className="p-3 rounded-xl bg-zinc-950 text-emerald-300 font-mono text-[11px] overflow-x-auto max-h-72 border border-zinc-800">
                        {JSON.stringify(
                          {
                            gameState: room.gameState || {},
                            secrets: detail.secrets,
                          },
                          null,
                          2
                        )}
                      </pre>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* ALT GÜVENLİ YÖNETİCİ AKSİYON ÇUBUĞU (ÇİFT ONAYLI) */}
        {room && (
          <div className="shrink-0 px-4 sm:px-6 py-3.5 bg-white dark:bg-[#131318] border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            {confirmAction === null ? (
              <>
                <button
                  type="button"
                  disabled={room.status === 'LOBBY' || actionBusy}
                  onClick={() => setConfirmAction('reset')}
                  className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-900 dark:text-amber-200 text-xs font-extrabold disabled:opacity-40 transition cursor-pointer"
                >
                  🏠 Odayı Lobiye Döndür
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setConfirmAction('delete')}
                  className="px-3.5 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-400/40 text-rose-700 dark:text-rose-300 text-xs font-extrabold transition cursor-pointer"
                >
                  🗑️ Odayı Sil
                </button>
              </>
            ) : (
              <div className="w-full flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                  {confirmAction === 'reset'
                    ? `${roomCode} odasındaki aktif maçı bitirip lobiye döndürmek istiyor musunuz?`
                    : `${roomCode} odasını kalıcı olarak silmek istiyor musunuz?`}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => setConfirmAction(null)}
                    className="px-3 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() =>
                      void (confirmAction === 'reset'
                        ? handleResetToLobby()
                        : handleDeleteRoom())
                    }
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50 ${
                      confirmAction === 'reset'
                        ? 'bg-amber-600 hover:bg-amber-500'
                        : 'bg-rose-600 hover:bg-rose-500'
                    }`}
                  >
                    {actionBusy ? 'İşleniyor...' : 'Evet, Onayla'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FallbackGameView({ gs }: { gs: Record<string, unknown> }) {
  const entries = Object.entries(gs).filter(
    ([k]) => k !== 'configSnapshot' && k !== 'matchSummary'
  );
  if (entries.length === 0) {
    return (
      <div className="text-xs text-zinc-500 dark:text-zinc-400">
        Görüntülenecek aktif oyun verisi yok.
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {entries.slice(0, 12).map(([k, v]) => (
        <div
          key={k}
          className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 text-xs"
        >
          <div className="text-[10px] font-mono font-bold text-zinc-400">{k}</div>
          <div className="font-bold text-zinc-800 dark:text-zinc-200 truncate">
            {typeof v === 'object' ? JSON.stringify(v) : String(v)}
          </div>
        </div>
      ))}
    </div>
  );
}
