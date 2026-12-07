import { useMemo, useState } from 'react';
import {
  cleanupStaleRoomsAsAdmin,
  deleteGameIdeaAsAdmin,
  deleteRoomAsAdmin,
  updateGameIdeaAsAdmin,
  type AdminGameIdea,
  type GameIdeaStatus,
  type LiveRoomSummary,
} from '../adminService';

interface RoomsAndIdeasTabProps {
  rooms: LiveRoomSummary[];
  ideas: AdminGameIdea[];
  adminEmail: string;
  onInspectRoom: (roomCode: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const IDEA_STATUS_META: Record<GameIdeaStatus, { label: string; badge: string }> = {
  new: {
    label: 'Yeni',
    badge: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-400/35',
  },
  reviewed: {
    label: 'İncelendi',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-400/35',
  },
  planned: {
    label: 'Planlandı',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-400/35',
  },
  archived: {
    label: 'Arşiv',
    badge: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 border-zinc-400/35',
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

export function RoomsAndIdeasTab({
  rooms,
  ideas,
  adminEmail,
  onInspectRoom,
  onNotify,
}: RoomsAndIdeasTabProps) {
  const [section, setSection] = useState<'rooms' | 'ideas'>('rooms');
  const [cleaning, setCleaning] = useState(false);
  const [deletingRoom, setDeletingRoom] = useState<string | null>(null);
  const [confirmRoomCode, setConfirmRoomCode] = useState<string | null>(null);

  const [ideaFilter, setIdeaFilter] = useState<'all' | GameIdeaStatus>('all');
  const [expandedIdeaId, setExpandedIdeaId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, GameIdeaStatus>>({});
  const [savingIdeaId, setSavingIdeaId] = useState<string | null>(null);

  const filteredIdeas = useMemo(
    () =>
      ideaFilter === 'all' ? ideas : ideas.filter((idea) => idea.status === ideaFilter),
    [ideas, ideaFilter]
  );

  const newIdeasCount = ideas.filter((i) => i.status === 'new').length;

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

  async function handleSaveIdea(idea: AdminGameIdea) {
    setSavingIdeaId(idea.id);
    try {
      const nextStatus = statusDrafts[idea.id] ?? idea.status;
      const nextNote = noteDrafts[idea.id] ?? idea.adminNote ?? '';
      await updateGameIdeaAsAdmin(
        idea.id,
        { status: nextStatus, adminNote: nextNote },
        adminEmail
      );
      onNotify('Fikir durumu ve notu kaydedildi.', 'success');
    } catch {
      onNotify('Fikir güncellenemedi.', 'error');
    } finally {
      setSavingIdeaId(null);
    }
  }

  async function handleDeleteIdea(ideaId: string) {
    setSavingIdeaId(ideaId);
    try {
      await deleteGameIdeaAsAdmin(ideaId);
      onNotify('Fikir kaydı silindi.', 'info');
    } catch {
      onNotify('Fikir silinemedi.', 'error');
    } finally {
      setSavingIdeaId(null);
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
            onClick={() => setSection('ideas')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
              section === 'ideas'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            <span>💡 Fikir Kutusu ({ideas.length})</span>
            {newIdeasCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-zinc-950 font-mono text-[10px] font-black">
                {newIdeasCount}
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
                  room.lastActivityAt > 0 && Date.now() - room.lastActivityAt > 2 * 60 * 60 * 1000;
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
                            {room.spectatorCount > 0 ? ` (+${room.spectatorCount} seyirci)` : ''}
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

      {/* FİKİR KUTUSU */}
      {section === 'ideas' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'new', 'reviewed', 'planned', 'archived'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setIdeaFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                  ideaFilter === st
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-[#141418] border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {st === 'all' ? 'Tümü' : IDEA_STATUS_META[st].label}
              </button>
            ))}
          </div>

          {filteredIdeas.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 text-center space-y-1.5">
              <div className="text-3xl">💡</div>
              <div className="text-sm font-extrabold text-zinc-900 dark:text-white">
                Bu filtrede fikir önerisi yok
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredIdeas.map((idea) => {
                const expanded = expandedIdeaId === idea.id;
                const currentStatus = statusDrafts[idea.id] ?? idea.status;
                const currentNote = noteDrafts[idea.id] ?? idea.adminNote ?? '';
                const dirty =
                  currentStatus !== idea.status || currentNote !== (idea.adminNote || '');

                return (
                  <div
                    key={idea.id}
                    className="rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 overflow-hidden"
                  >
                    <div
                      onClick={() => setExpandedIdeaId(expanded ? null : idea.id)}
                      className="p-4 flex flex-wrap items-start justify-between gap-3 cursor-pointer hover:bg-zinc-50/70 dark:hover:bg-zinc-900/40 transition"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${IDEA_STATUS_META[idea.status].badge}`}
                          >
                            {IDEA_STATUS_META[idea.status].label}
                          </span>
                          <h4 className="text-sm font-black text-zinc-900 dark:text-white truncate">
                            {idea.summary?.title || 'Başlıksız Oyun Fikri'}
                          </h4>
                        </div>
                        {idea.summary?.tagline && (
                          <p className="text-xs text-zinc-600 dark:text-zinc-300">
                            {idea.summary.tagline}
                          </p>
                        )}
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex flex-wrap gap-x-2.5">
                          <span>👤 {idea.senderName}</span>
                          {idea.roomCode && <span>• Oda: {idea.roomCode}</span>}
                          <span>• 🕒 {formatRelativeTime(idea.createdAt)}</span>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
                        {expanded ? 'Daralt ▲' : 'Detay ▼'}
                      </span>
                    </div>

                    {expanded && (
                      <div className="p-4 pt-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/30 space-y-4">
                        {idea.summary?.concept && (
                          <p className="text-xs sm:text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                            {idea.summary.concept}
                          </p>
                        )}

                        {Array.isArray(idea.summary?.howToPlay) &&
                          idea.summary.howToPlay.length > 0 && (
                            <div className="p-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                                Nasıl Oynanır?
                              </div>
                              <ol className="list-decimal list-inside space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
                                {idea.summary.howToPlay.map((step, i) => (
                                  <li key={i}>{step}</li>
                                ))}
                              </ol>
                            </div>
                          )}

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
                          <div className="sm:col-span-4 space-y-1">
                            <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                              Durum
                            </label>
                            <select
                              value={currentStatus}
                              onChange={(e) =>
                                setStatusDrafts((prev) => ({
                                  ...prev,
                                  [idea.id]: e.target.value as GameIdeaStatus,
                                }))
                              }
                              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white"
                            >
                              <option value="new">Yeni</option>
                              <option value="reviewed">İncelendi</option>
                              <option value="planned">Planlandı</option>
                              <option value="archived">Arşiv</option>
                            </select>
                          </div>

                          <div className="sm:col-span-8 space-y-1">
                            <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                              Dahili Yönetici Notu
                            </label>
                            <textarea
                              rows={2}
                              maxLength={2000}
                              value={currentNote}
                              onChange={(e) =>
                                setNoteDrafts((prev) => ({
                                  ...prev,
                                  [idea.id]: e.target.value,
                                }))
                              }
                              placeholder="v2.6 yol haritasına eklenebilir..."
                              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white resize-none"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            disabled={savingIdeaId === idea.id}
                            onClick={() => void handleDeleteIdea(idea.id)}
                            className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-bold transition cursor-pointer"
                          >
                            Kaydı Sil
                          </button>

                          <button
                            type="button"
                            disabled={!dirty || savingIdeaId === idea.id}
                            onClick={() => void handleSaveIdea(idea)}
                            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold transition cursor-pointer"
                          >
                            {savingIdeaId === idea.id ? 'Kaydediliyor...' : '✓ Değişiklikleri Kaydet'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
