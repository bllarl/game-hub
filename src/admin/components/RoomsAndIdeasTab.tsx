import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { FeedbackStatus, FeedbackType } from '../../core/feedback';
import { useAppConfig } from '../../core/useAppConfig';
import {
  cleanupStaleRoomsAsAdmin,
  deleteFeedbackItemAsAdmin,
  deleteRoomAsAdmin,
  updateFeedbackItemAsAdmin,
  type AdminFeedbackItem,
  type LiveRoomSummary,
} from '../adminService';

interface RoomsAndIdeasTabProps {
  rooms: LiveRoomSummary[];
  feedbackItems: AdminFeedbackItem[];
  initialSection?: 'rooms' | 'feedback';
  adminEmail: string;
  onInspectRoom: (roomCode: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const FEEDBACK_TYPE_META: Record<
  FeedbackType,
  { icon: string; label: string; shortLabel: string; badge: string }
> = {
  bug: {
    icon: '🐛',
    label: 'Hata / Bulgu',
    shortLabel: 'Hata',
    badge:
      'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-400/40',
  },
  feature: {
    icon: '✨',
    label: 'İyileştirme / İstek',
    shortLabel: 'İstek',
    badge:
      'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-400/40',
  },
  idea: {
    icon: '💡',
    label: 'Oyun Fikri',
    shortLabel: 'Oyun Fikri',
    badge:
      'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/45',
  },
};

const FEEDBACK_STATUS_META: Record<
  FeedbackStatus,
  { label: string; badge: string }
> = {
  new: {
    label: 'Yeni',
    badge:
      'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-400/35',
  },
  in_progress: {
    label: 'İnceleniyor',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-400/35',
  },
  resolved: {
    label: 'Çözüldü',
    badge:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/35',
  },
  archived: {
    label: 'Arşiv',
    badge:
      'bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 border-zinc-400/35',
  },
};

function formatRelativeTime(ts: number): string {
  if (!ts) return 'Bilinmiyor';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec} sn önce`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} sa önce`;
  return `${Math.floor(diffHr / 24)} gün önce`;
}

function formatFullDate(ts: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatPlatformTag(
  platform: 'android' | 'ios' | 'desktop',
  isStandalonePwa: boolean
): string {
  const base =
    platform === 'android'
      ? 'Android'
      : platform === 'ios'
      ? 'iOS'
      : 'Masaüstü';
  return isStandalonePwa ? `${base} PWA` : base;
}

function formatPlayerRole(role: string): string {
  if (!role) return '';
  const parts = role.split('+').map((part) => {
    switch (part) {
      case 'host':
        return 'Host';
      case 'player':
        return 'Oyuncu';
      case 'spectator':
        return 'Seyirci';
      case 'guest':
        return 'Misafir';
      case 'technician':
        return 'Teknisyen';
      case 'expert':
        return 'Uzman';
      default:
        return part;
    }
  });
  return parts.join(' • ');
}

function formatLocationLabel(location: string): string {
  switch (location) {
    case 'home':
      return 'Giriş';
    case 'lobby':
      return 'Lobi';
    case 'playing':
      return 'Oyun İçi';
    case 'finished':
      return 'Oyun Sonu';
    default:
      return location;
  }
}

export function RoomsAndIdeasTab({
  rooms,
  feedbackItems,
  initialSection = 'rooms',
  adminEmail,
  onInspectRoom,
  onNotify,
}: RoomsAndIdeasTabProps) {
  const { resolvedGames } = useAppConfig();

  const [section, setSection] = useState<'rooms' | 'feedback'>(initialSection);
  const [cleaning, setCleaning] = useState(false);
  const [deletingRoom, setDeletingRoom] = useState<string | null>(null);
  const [confirmRoomCode, setConfirmRoomCode] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<'all' | FeedbackType>('all');
  const [gameFilter, setGameFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<
    Record<string, FeedbackStatus>
  >({});
  const [savingItemKey, setSavingItemKey] = useState<string | null>(null);
  const [expandedTranscriptKeys, setExpandedTranscriptKeys] = useState<
    Record<string, boolean>
  >({});
  const [lightboxItem, setLightboxItem] = useState<AdminFeedbackItem | null>(
    null
  );

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // Lightbox ESC ile kapat
  useEffect(() => {
    if (!lightboxItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxItem]);

  const gameNameById = useMemo(() => {
    const map: Record<string, string> = {
      general: '🏠 Lobi / Genel',
      marathon: '🏆 Parti Maratonu',
    };
    resolvedGames.forEach((g) => {
      map[g.id] = g.name;
    });
    return map;
  }, [resolvedGames]);

  const liveRoomCodeSet = useMemo(
    () => new Set(rooms.map((r) => r.roomCode)),
    [rooms]
  );

  const filteredFeedback = useMemo(
    () =>
      feedbackItems.filter((item) => {
        if (typeFilter !== 'all' && item.type !== typeFilter) return false;
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (gameFilter !== 'all' && item.gameId !== gameFilter) return false;
        return true;
      }),
    [feedbackItems, typeFilter, statusFilter, gameFilter]
  );

  const openFeedbackCount = useMemo(
    () =>
      feedbackItems.filter(
        (i) => i.status === 'new' || i.status === 'in_progress'
      ).length,
    [feedbackItems]
  );

  const typeCounts = useMemo(
    () => ({
      bug: feedbackItems.filter((i) => i.type === 'bug').length,
      feature: feedbackItems.filter((i) => i.type === 'feature').length,
      idea: feedbackItems.filter((i) => i.type === 'idea').length,
    }),
    [feedbackItems]
  );

  async function handleCleanupStale() {
    setCleaning(true);
    try {
      const removed = await cleanupStaleRoomsAsAdmin(rooms);
      if (removed === 0) {
        onNotify('Temizlenecek eski veya takılı oda bulunamadı.', 'info');
      } else {
        onNotify(`${removed} eski/takılı oda temizlendi.`, 'success');
      }
    } catch {
      onNotify('Odalar temizlenirken bir hata oluştu.', 'error');
    } finally {
      setCleaning(false);
    }
  }

  async function handleDeleteRoom(room: LiveRoomSummary) {
    setDeletingRoom(room.roomCode);
    try {
      await deleteRoomAsAdmin(room);
      setConfirmRoomCode(null);
      onNotify(`${room.roomCode} odası kapatıldı.`, 'success');
    } catch {
      onNotify('Oda silinemedi.', 'error');
    } finally {
      setDeletingRoom(null);
    }
  }

  async function handleSaveFeedback(item: AdminFeedbackItem) {
    const key = `${item.sourceCollection}:${item.id}`;
    setSavingItemKey(key);
    try {
      const nextStatus = statusDrafts[key] ?? item.status;
      const nextNote = noteDrafts[key] ?? item.adminNote ?? '';
      await updateFeedbackItemAsAdmin(
        item,
        { status: nextStatus, adminNote: nextNote },
        adminEmail
      );
      onNotify('Kayıt durumu ve notu kaydedildi.', 'success');
    } catch {
      onNotify('Kayıt güncellenemedi.', 'error');
    } finally {
      setSavingItemKey(null);
    }
  }

  async function handleDeleteFeedback(item: AdminFeedbackItem) {
    const key = `${item.sourceCollection}:${item.id}`;
    setSavingItemKey(key);
    try {
      await deleteFeedbackItemAsAdmin(item);
      if (
        lightboxItem &&
        lightboxItem.id === item.id &&
        lightboxItem.sourceCollection === item.sourceCollection
      ) {
        setLightboxItem(null);
      }
      onNotify('Kayıt silindi.', 'info');
    } catch {
      onNotify('Kayıt silinemedi.', 'error');
    } finally {
      setSavingItemKey(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Alt Görünüm Seçici */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setSection('rooms')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              section === 'rooms'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            🏠 Canlı Odalar ({rooms.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('feedback')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
              section === 'feedback'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <span>📬 Geri Bildirimler &amp; Fikirler ({feedbackItems.length})</span>
            {openFeedbackCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-zinc-950 font-mono text-[10px] font-black">
                {openFeedbackCount}
              </span>
            )}
          </button>
        </div>

        {section === 'rooms' && (
          <button
            type="button"
            disabled={cleaning || rooms.length === 0}
            onClick={() => void handleCleanupStale()}
            className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-900 dark:text-amber-200 text-xs font-extrabold disabled:opacity-40 transition cursor-pointer"
          >
            {cleaning ? 'Temizleniyor...' : '🧹 Eski / Takılı Odaları Temizle'}
          </button>
        )}
      </div>

      {/* CANLI ODALAR */}
      {section === 'rooms' && (
        <div className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 overflow-hidden">
          {rooms.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="text-3xl">🌙</div>
              <div className="text-sm font-extrabold text-zinc-900 dark:text-white">
                Şu an aktif oda yok
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Yeni bir oda kurulduğunda burada canlı olarak listelenir.
              </div>
            </div>
          ) : (
            <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
              {rooms.map((room) => {
                const isStale =
                  room.lastActivityAt > 0 &&
                  Date.now() - room.lastActivityAt > 2 * 60 * 60 * 1000;
                const isConfirming = confirmRoomCode === room.roomCode;
                return (
                  <div
                    key={room.roomCode}
                    onClick={() => onInspectRoom(room.roomCode)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onInspectRoom(room.roomCode);
                      }
                    }}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/8 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="px-3 py-1.5 rounded-xl bg-indigo-500/12 border border-indigo-400/35 font-mono font-black text-sm text-indigo-700 dark:text-indigo-300 tracking-wider shrink-0">
                        {room.roomCode}
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-zinc-900 dark:text-white">
                            {room.gameId || 'Lobi'}
                          </span>
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                              room.status === 'PLAYING'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700'
                            }`}
                          >
                            {room.status}
                          </span>
                          {room.isMarathon && (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/40">
                              🏆 Maraton
                            </span>
                          )}
                          {isStale && (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-400/40">
                              💤 Eski
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap gap-x-2.5 gap-y-0.5">
                          <span>👑 {room.hostName}</span>
                          <span>•</span>
                          <span>
                            👥 {room.playerCount} oyuncu
                            {room.spectatorCount > 0
                              ? ` (+${room.spectatorCount} seyirci)`
                              : ''}
                          </span>
                          <span>•</span>
                          <span>⏱️ {formatRelativeTime(room.lastActivityAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1.5 self-end sm:self-center shrink-0"
                    >
                      <button
                        type="button"
                        onClick={() => onInspectRoom(room.roomCode)}
                        className="px-3 py-1.5 rounded-xl bg-indigo-500/12 hover:bg-indigo-500/20 border border-indigo-400/35 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold transition cursor-pointer"
                      >
                        👁️ Canlı İzle
                      </button>
                      {!isConfirming ? (
                        <button
                          type="button"
                          onClick={() => setConfirmRoomCode(room.roomCode)}
                          className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/35 text-rose-600 dark:text-rose-300 text-xs font-bold transition cursor-pointer"
                        >
                          Sil
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmRoomCode(null)}
                            className="px-2.5 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                          >
                            İptal
                          </button>
                          <button
                            type="button"
                            disabled={deletingRoom === room.roomCode}
                            onClick={() => void handleDeleteRoom(room)}
                            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                          >
                            {deletingRoom === room.roomCode ? '...' : 'Onayla'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* GELİŞMİŞ GERİ BİLDİRİMLER & FİKİRLER GELEN KUTUSU */}
      {section === 'feedback' && (
        <div className="space-y-4">
          {/* FİLTRE ÇUBUĞU */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-3">
            {/* Tür Filtresi + Oyun Filtresi */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `Tümü (${feedbackItems.length})` },
                    { id: 'bug', label: `🐛 Hata (${typeCounts.bug})` },
                    { id: 'feature', label: `✨ İstek (${typeCounts.feature})` },
                    { id: 'idea', label: `💡 Oyun Fikri (${typeCounts.idea})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTypeFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                      typeFilter === tab.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-indigo-400/60'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 min-w-[190px]">
                <label
                  htmlFor="admin-feedback-game-filter"
                  className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 shrink-0"
                >
                  Oyun:
                </label>
                <select
                  id="admin-feedback-game-filter"
                  value={gameFilter}
                  onChange={(e) => setGameFilter(e.target.value)}
                  className="flex-1 px-3 py-1.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white cursor-pointer"
                >
                  <option value="all">Tümü</option>
                  <option value="general">🏠 Lobi / Genel</option>
                  <option value="marathon">🏆 Parti Maratonu</option>
                  {resolvedGames.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Durum Filtresi */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/80">
              <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 mr-1">
                Durum:
              </span>
              {(['all', 'new', 'in_progress', 'resolved', 'archived'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                      statusFilter === st
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-zinc-900 dark:border-white'
                        : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
                    }`}
                  >
                    {st === 'all' ? 'Tümü' : FEEDBACK_STATUS_META[st].label}
                  </button>
                )
              )}
            </div>
          </div>

          {/* KAYIT LİSTESİ */}
          {filteredFeedback.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 text-center space-y-1.5">
              <div className="text-3xl">📬</div>
              <div className="text-sm font-extrabold text-zinc-900 dark:text-white">
                Bu filtrede geri bildirim veya fikir yok
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Filtreleri sıfırlayarak tüm kayıtları görebilirsin.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredFeedback.map((item) => {
                const key = `${item.sourceCollection}:${item.id}`;
                const typeMeta = FEEDBACK_TYPE_META[item.type];
                const statusMeta = FEEDBACK_STATUS_META[item.status];
                const gameLabel = gameNameById[item.gameId] || item.gameId;
                const currentStatus = statusDrafts[key] ?? item.status;
                const currentNote = noteDrafts[key] ?? item.adminNote ?? '';
                const dirty =
                  currentStatus !== item.status ||
                  currentNote !== (item.adminNote || '');
                const isSaving = savingItemKey === key;
                const ctx = item.context;
                const roomCode = ctx?.roomCode || item.roomCode;
                const roomIsLive = Boolean(roomCode && liveRoomCodeSet.has(roomCode));

                return (
                  <article
                    key={key}
                    className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 overflow-hidden shadow-xs"
                  >
                    {/* Üst İçerik */}
                    <div className="p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2.5">
                        <div className="space-y-1.5 min-w-0 flex-1">
                          {/* Rozetler: Tür, Oyun, Durum */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${typeMeta.badge}`}
                            >
                              {typeMeta.icon} {typeMeta.shortLabel}
                            </span>
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                              {gameLabel}
                            </span>
                            <span
                              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${statusMeta.badge}`}
                            >
                              {statusMeta.label}
                            </span>
                            {item.sourceCollection === 'game_ideas' && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-900 text-zinc-500 border border-zinc-200 dark:border-zinc-800">
                                Arşiv Fikir
                              </span>
                            )}
                          </div>

                          {/* Başlık */}
                          <h4 className="text-sm sm:text-base font-black text-zinc-900 dark:text-white leading-snug">
                            {item.title}
                          </h4>

                          {/* Gönderen & Tarih */}
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            <span className="font-bold text-zinc-700 dark:text-zinc-300">
                              👤 {item.senderName}
                            </span>
                            <span title={formatFullDate(item.createdAt)}>
                              🕒 {formatRelativeTime(item.createdAt)}
                              {item.createdAt ? ` (${formatFullDate(item.createdAt)})` : ''}
                            </span>
                          </div>
                        </div>

                        {/* Tek Tık Silme */}
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => void handleDeleteFeedback(item)}
                          title="Kaydı sil"
                          className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-rose-600 dark:text-rose-300 text-[11px] font-extrabold transition cursor-pointer shrink-0 disabled:opacity-40"
                        >
                          🗑️ Sil
                        </button>
                      </div>

                      {/* Açıklama + AI Atölye Özeti + Opsiyonel Ekran Görüntüsü Önizlemesi */}
                      <div className="flex flex-col sm:flex-row items-start gap-3">
                        <div className="flex-1 min-w-0 space-y-2.5">
                          {item.ideaSummary?.tagline && (
                            <p className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                              {item.ideaSummary.tagline}
                            </p>
                          )}

                          {item.ideaSummary?.playersAndDuration && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/12 border border-amber-400/35 text-[11px] font-extrabold text-amber-900 dark:text-amber-200">
                                👥 {item.ideaSummary.playersAndDuration}
                              </span>
                            </div>
                          )}

                          {item.description && (
                            <p className="text-xs sm:text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-line break-words">
                              {item.description}
                            </p>
                          )}

                          {Array.isArray(item.ideaSummary?.howToPlay) &&
                            item.ideaSummary.howToPlay.length > 0 && (
                              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                                <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                                  🕹️ Nasıl Oynanır?
                                </div>
                                <ol className="list-decimal list-inside space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
                                  {item.ideaSummary.howToPlay.map((step, idx) => (
                                    <li key={idx}>{step}</li>
                                  ))}
                                </ol>
                              </div>
                            )}

                          {item.ideaSummary?.aiFeasibility && (
                            <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                              ⚙️ Teknik Not: {item.ideaSummary.aiFeasibility}
                            </div>
                          )}

                          {Array.isArray(item.transcript) &&
                            item.transcript.length > 0 && (
                              <div className="pt-0.5 space-y-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedTranscriptKeys((prev) => ({
                                      ...prev,
                                      [key]: !prev[key],
                                    }))
                                  }
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200/80 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300 transition cursor-pointer"
                                >
                                  <span>💬</span>
                                  <span>
                                    Atölye Sohbet Dökümü ({item.transcript.length}{' '}
                                    mesaj)
                                  </span>
                                  <span>
                                    {expandedTranscriptKeys[key] ? '▲' : '▼'}
                                  </span>
                                </button>

                                {expandedTranscriptKeys[key] && (
                                  <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/75 border border-zinc-200 dark:border-zinc-800 space-y-2 max-h-72 overflow-y-auto">
                                    {item.transcript.map((msg, idx) => {
                                      const isUser = msg.role === 'user';
                                      return (
                                        <div
                                          key={idx}
                                          className={`p-2.5 rounded-xl text-xs leading-relaxed whitespace-pre-line break-words ${
                                            isUser
                                              ? 'bg-indigo-500/12 border border-indigo-400/25 text-zinc-900 dark:text-zinc-100'
                                              : 'bg-white dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                                          }`}
                                        >
                                          <div className="text-[10px] font-extrabold uppercase tracking-wider mb-0.5 opacity-75">
                                            {isUser
                                              ? `👤 ${item.senderName}`
                                              : '💡 Oyun Tasarımcısı'}
                                          </div>
                                          {msg.content}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}
                        </div>

                        {item.screenshotDataUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxItem(item)}
                            className="group relative shrink-0 rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-900 hover:border-indigo-400 transition cursor-pointer"
                            title="Ekran görüntüsünü büyüt"
                          >
                            <img
                              src={item.screenshotDataUrl}
                              alt={`${item.title} ekran görüntüsü`}
                              className="w-28 h-24 sm:w-32 sm:h-24 object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-bold">
                              🔍 Büyüt
                            </span>
                          </button>
                        )}
                      </div>

                      {/* TEKNİK BAĞLAM ÖZET ETİKETLERİ */}
                      {(ctx || roomCode) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {ctx?.appVersion && (
                            <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 font-mono text-[10px] font-bold text-zinc-700 dark:text-zinc-300">
                              v{ctx.appVersion}
                            </span>
                          )}
                          {ctx?.screen && (
                            <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 font-mono text-[10px] font-bold text-zinc-600 dark:text-zinc-300">
                              {ctx.screen.replace('x', '×')}
                            </span>
                          )}
                          {ctx?.platform && (
                            <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 text-[10px] font-bold text-zinc-600 dark:text-zinc-300">
                              {formatPlatformTag(ctx.platform, ctx.isStandalonePwa)}
                            </span>
                          )}
                          {ctx?.location && (
                            <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 text-[10px] font-bold text-zinc-600 dark:text-zinc-300">
                              Konum: {formatLocationLabel(ctx.location)}
                            </span>
                          )}
                          {roomCode &&
                            (roomIsLive ? (
                              <button
                                type="button"
                                onClick={() => onInspectRoom(roomCode)}
                                title="Aktif odayı canlı izle"
                                className="px-2 py-0.5 rounded-md bg-indigo-500/12 hover:bg-indigo-500/20 border border-indigo-400/35 font-mono text-[10px] font-extrabold text-indigo-700 dark:text-indigo-300 cursor-pointer transition"
                              >
                                Oda: {roomCode} 👁️
                              </button>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 font-mono text-[10px] font-bold text-zinc-600 dark:text-zinc-300">
                                Oda: {roomCode}
                              </span>
                            ))}
                          {ctx?.gamePhase && (
                            <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 font-mono text-[10px] font-bold text-zinc-600 dark:text-zinc-300">
                              Faz: {ctx.gamePhase}
                            </span>
                          )}
                          {ctx?.playerRole && (
                            <span className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 text-[10px] font-bold text-zinc-600 dark:text-zinc-300">
                              Rol: {formatPlayerRole(ctx.playerRole)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Alt Yönetim Çubuğu: Durum + Dahili Admin Notu + Kaydet */}
                    <div className="px-4 py-3 border-t border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/75 dark:bg-zinc-900/40 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-3 space-y-1">
                        <label className="block text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                          Durum
                        </label>
                        <select
                          value={currentStatus}
                          disabled={isSaving}
                          onChange={(e) =>
                            setStatusDrafts((prev) => ({
                              ...prev,
                              [key]: e.target.value as FeedbackStatus,
                            }))
                          }
                          className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white cursor-pointer"
                        >
                          <option value="new">Yeni</option>
                          <option value="in_progress">İnceleniyor</option>
                          <option value="resolved">Çözüldü</option>
                          <option value="archived">Arşiv</option>
                        </select>
                      </div>

                      <div className="sm:col-span-7 space-y-1">
                        <label className="block text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                          Dahili Not
                        </label>
                        <input
                          type="text"
                          maxLength={2000}
                          disabled={isSaving}
                          value={currentNote}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }
                          placeholder="İnceleme veya çözüm notu ekle..."
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white placeholder-zinc-400"
                        />
                      </div>

                      <div className="sm:col-span-2 flex justify-end">
                        <button
                          type="button"
                          disabled={!dirty || isSaving}
                          onClick={() => void handleSaveFeedback(item)}
                          className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
                        >
                          {isSaving ? '...' : '✓ Kaydet'}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* EKRAN GÖRÜNTÜSÜ LIGHTBOX (createPortal) */}
      {lightboxItem?.screenshotDataUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Ekran görüntüsü önizlemesi"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setLightboxItem(null);
              }
            }}
            className="fixed inset-0 z-[120] flex flex-col items-center justify-center p-4 bg-black/85 backdrop-blur-sm animate-fade-in-up"
          >
            <div className="w-full max-w-4xl flex items-center justify-between gap-3 mb-3 text-white">
              <div className="min-w-0">
                <div className="text-sm font-black truncate">
                  {FEEDBACK_TYPE_META[lightboxItem.type].icon} {lightboxItem.title}
                </div>
                <div className="text-[11px] text-zinc-300 truncate">
                  👤 {lightboxItem.senderName}
                  {lightboxItem.context?.screen
                    ? ` • ${lightboxItem.context.screen.replace('x', '×')}`
                    : ''}
                  {lightboxItem.context?.appVersion
                    ? ` • v${lightboxItem.context.appVersion}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Önizlemeyi kapat"
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white font-black flex items-center justify-center transition cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <img
              src={lightboxItem.screenshotDataUrl}
              alt={lightboxItem.title}
              className="max-w-[92vw] max-h-[80dvh] object-contain rounded-2xl border border-white/15 shadow-2xl bg-zinc-950"
            />
          </div>,
          document.body
        )}
    </div>
  );
}
