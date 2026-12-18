import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  buildShareableFriendLink,
  formatPresenceBadge,
  normalizeFriendJoinPolicy,
} from '../socialRules';
import { sound } from '../sound';
import type {
  FriendshipDoc,
  Room,
  RoomInviteDoc,
  UserProfile,
} from '../types';

export type FriendsModalTab = 'friends' | 'requests' | 'add';

interface FriendListItem {
  friendship: FriendshipDoc;
  otherUid: string;
  user: UserProfile | null;
}

interface FriendsModalProps {
  open: boolean;
  initialTab?: FriendsModalTab;
  onClose: () => void;
  myProfile: UserProfile;
  currentRoom: Room | null;
  nowTick: number;
  resolveAvatar: (raw?: string | null) => string;
  getGameName: (gameId: string) => string;
  acceptedFriends: FriendListItem[];
  incomingFriendRequests: FriendListItem[];
  outgoingFriendRequests: FriendListItem[];
  blockedUsers: FriendListItem[];
  incomingRoomInvites: RoomInviteDoc[];
  relationByUid: Record<string, FriendshipDoc>;
  getInviteCooldownSeconds: (toUid: string, roomCode: string) => number;
  onLookupByTag: (
    rawTag: string
  ) => Promise<{ user: UserProfile | null; error?: string }>;
  onSendFriendRequest: (
    targetUid: string
  ) => Promise<{ ok: boolean; message: string }>;
  onAcceptFriendRequest: (pairId: string) => Promise<void>;
  onDeclineOrCancelFriendRequest: (pairId: string) => Promise<void>;
  onRemoveFriend: (pairId: string) => Promise<void>;
  onBlockUser: (targetUid: string) => Promise<void>;
  onUnblockUser: (pairId: string) => Promise<void>;
  onSendRoomInvite: (params: {
    toUid: string;
    roomCode: string;
    gameId: string;
    gameName: string;
  }) => Promise<{ ok: boolean; message: string }>;
  onAcceptRoomInvite: (invite: RoomInviteDoc) => Promise<void>;
  onDeclineRoomInvite: (inviteId: string) => Promise<void>;
  onDirectJoinRoom: (roomCode: string) => Promise<void>;
  onRequestJoinLobby: (params: {
    roomCode: string;
    hostUid: string;
    hostName: string;
  }) => Promise<{ ok: boolean; message: string }>;
}

export function FriendsModal({
  open,
  initialTab = 'friends',
  onClose,
  myProfile,
  currentRoom,
  nowTick,
  resolveAvatar,
  getGameName,
  acceptedFriends,
  incomingFriendRequests,
  outgoingFriendRequests,
  blockedUsers,
  incomingRoomInvites,
  relationByUid,
  getInviteCooldownSeconds,
  onLookupByTag,
  onSendFriendRequest,
  onAcceptFriendRequest,
  onDeclineOrCancelFriendRequest,
  onRemoveFriend,
  onBlockUser,
  onUnblockUser,
  onSendRoomInvite,
  onAcceptRoomInvite,
  onDeclineRoomInvite,
  onDirectJoinRoom,
  onRequestJoinLobby,
}: FriendsModalProps) {
  const [activeTab, setActiveTab] = useState<FriendsModalTab>(initialTab);
  const [menuOpenUid, setMenuOpenUid] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [foundUser, setFoundUser] = useState<UserProfile | null>(null);
  const [actionMsg, setActionMsg] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setMenuOpenUid(null);
    setActionMsg(null);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.select();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const sortedFriends = useMemo(() => {
    return acceptedFriends
      .map((item) => {
        const badge = item.user
          ? formatPresenceBadge(item.user, getGameName, nowTick)
          : {
              isOnline: false,
              isHidden: false,
              inLobby: false,
              inGame: false,
              roomCode: null,
              label: 'Çevrimdışı',
              dot: 'offline' as const,
              sortRank: 4,
            };
        return { ...item, badge };
      })
      .sort((a, b) => {
        if (a.badge.sortRank !== b.badge.sortRank) {
          return a.badge.sortRank - b.badge.sortRank;
        }
        const nameA = a.user?.displayName || a.otherUid;
        const nameB = b.user?.displayName || b.otherUid;
        return nameA.localeCompare(nameB, 'tr-TR');
      });
  }, [acceptedFriends, getGameName, nowTick]);

  const requestsTabCount =
    incomingFriendRequests.length + incomingRoomInvites.length;

  const shareLink = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://gamehub.pages.dev';
    return buildShareableFriendLink(origin, myProfile.fullTag);
  }, [myProfile.fullTag]);

  if (!open || typeof document === 'undefined') return null;

  async function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (searching) return;
    setSearchError(null);
    setActionMsg(null);
    setFoundUser(null);
    setSearching(true);
    try {
      const res = await onLookupByTag(searchInput);
      if (res.error || !res.user) {
        setSearchError(res.error || 'Oyuncu bulunamadı.');
      } else {
        setFoundUser(res.user);
      }
    } finally {
      setSearching(false);
    }
  }

  async function handleSendRequestToFound(targetUid: string) {
    if (busyUid) return;
    setBusyUid(targetUid);
    setActionMsg(null);
    try {
      const res = await onSendFriendRequest(targetUid);
      if (res.ok) {
        sound.correct(1);
        setActionMsg({ kind: 'ok', text: res.message });
      } else {
        sound.wrong();
        setActionMsg({ kind: 'err', text: res.message });
      }
    } finally {
      setBusyUid(null);
    }
  }

  async function handleInviteFriend(targetUid: string) {
    if (!currentRoom || busyUid) return;
    setBusyUid(targetUid);
    setActionMsg(null);
    try {
      const gameName = currentRoom.gameId ? getGameName(currentRoom.gameId) : 'Lobi';
      const res = await onSendRoomInvite({
        toUid: targetUid,
        roomCode: currentRoom.roomCode,
        gameId: currentRoom.gameId || '',
        gameName,
      });
      if (res.ok) {
        sound.correct(1);
      } else {
        sound.wrong();
        setActionMsg({ kind: 'err', text: res.message });
      }
    } finally {
      setBusyUid(null);
    }
  }

  function handleCopyMyLink() {
    navigator.clipboard?.writeText(shareLink);
    sound.select();
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[105] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in-up"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          sound.select();
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Arkadaşlar ve Davetler"
        className="w-full max-w-lg max-h-[88dvh] flex flex-col rounded-3xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden text-zinc-900 dark:text-zinc-100"
      >
        {/* Başlık */}
        <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-black flex items-center gap-2">
              <span>👥</span>
              <span className="truncate">Arkadaşlar &amp; Davetler</span>
            </h2>
            <p className="text-[11px] font-mono font-bold text-indigo-600 dark:text-indigo-400 truncate">
              Etiketin: {myProfile.fullTag}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.select();
              onClose();
            }}
            aria-label="Kapat"
            className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-black flex items-center justify-center cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* 3 Sekme */}
        <div className="px-4 pt-3 pb-2 shrink-0">
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                sound.select();
                setActiveTab('friends');
              }}
              className={`py-2 px-2 rounded-xl text-xs font-extrabold transition cursor-pointer truncate ${
                activeTab === 'friends'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              Arkadaşlar ({acceptedFriends.length})
            </button>
            <button
              type="button"
              onClick={() => {
                sound.select();
                setActiveTab('requests');
              }}
              className={`py-2 px-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1 min-w-0 ${
                activeTab === 'requests'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <span className="truncate">İstekler</span>
              {requestsTabCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black shrink-0">
                  {requestsTabCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                sound.select();
                setActiveTab('add');
              }}
              className={`py-2 px-2 rounded-xl text-xs font-extrabold transition cursor-pointer truncate ${
                activeTab === 'add'
                  ? 'bg-white dark:bg-zinc-800 text-indigo-700 dark:text-indigo-300 shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              ➕ Ekle
            </button>
          </div>
        </div>

        {/* Kaydırılabilir İçerik */}
        <div className="p-4 pt-2 overflow-y-auto space-y-3 flex-1 min-h-0">
          {actionMsg && (
            <div
              className={`p-3 rounded-2xl border text-xs font-bold ${
                actionMsg.kind === 'ok'
                  ? 'bg-emerald-500/12 border-emerald-400/40 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-500/12 border-rose-400/40 text-rose-800 dark:text-rose-200'
              }`}
            >
              {actionMsg.kind === 'ok' ? '✅ ' : '⚠️ '}
              {actionMsg.text}
            </div>
          )}

          {/* SEKME 1: ARKADAŞLARIM */}
          {activeTab === 'friends' && (
            <>
              {currentRoom && (
                <div className="px-3.5 py-2.5 rounded-2xl bg-indigo-500/10 border border-indigo-400/35 text-xs font-bold text-indigo-800 dark:text-indigo-200 flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate">
                    🎮 Şu an <b className="font-mono">{currentRoom.roomCode}</b> odasındasın
                  </span>
                  <span className="text-[11px] font-extrabold text-indigo-600 dark:text-indigo-300 shrink-0">
                    Tek tıkla davet et
                  </span>
                </div>
              )}

              {sortedFriends.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <div className="text-4xl">🤝</div>
                  <div className="text-sm font-black text-zinc-800 dark:text-zinc-100">
                    Henüz ekli arkadaşın yok
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto">
                    Etiketle arama yapabilir, profil linkini paylaşabilir veya aynı odadaki kayıtlı oyunculara tek tıkla istek atabilirsin.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      sound.select();
                      setActiveTab('add');
                    }}
                    className="px-4 py-2 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold cursor-pointer transition"
                  >
                    ➕ Arkadaş Ekle
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {sortedFriends.map(({ friendship, otherUid, user, badge }) => {
                    const alreadyInMyRoom = Boolean(
                      currentRoom &&
                        (currentRoom.players?.[otherUid] ||
                          currentRoom.spectators?.[otherUid])
                    );
                    const cooldownSec = currentRoom
                      ? getInviteCooldownSeconds(otherUid, currentRoom.roomCode)
                      : 0;
                    const friendJoinPolicy = normalizeFriendJoinPolicy(
                      user?.privacy?.friendJoinPolicy
                    );
                    const canJoinFriendLobby = Boolean(
                      badge.inLobby &&
                        badge.roomCode &&
                        !badge.isHidden &&
                        badge.roomCode !== currentRoom?.roomCode
                    );
                    const dotClass =
                      badge.dot === 'game'
                        ? 'bg-indigo-500'
                        : badge.dot === 'online'
                        ? 'bg-emerald-500'
                        : 'bg-zinc-400 dark:bg-zinc-600';

                    return (
                      <div
                        key={friendship.id}
                        className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/90 dark:border-zinc-800 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1 basis-[160px]">
                            <div className="relative w-10 h-10 rounded-2xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-xl shrink-0">
                              {resolveAvatar(user?.avatarId)}
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-zinc-900 ${dotClass}`}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-sm font-black truncate">
                                  {user?.displayName || 'Oyuncu'}
                                </span>
                                {user?.fullTag && (
                                  <span className="text-[11px] font-mono font-bold text-zinc-500 dark:text-zinc-400 truncate">
                                    {user.fullTag}
                                  </span>
                                )}
                              </div>
                              <div
                                className={`text-[11px] font-bold truncate ${
                                  badge.dot === 'game'
                                    ? 'text-indigo-600 dark:text-indigo-300'
                                    : badge.dot === 'online'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-zinc-500 dark:text-zinc-400'
                                }`}
                              >
                                {badge.dot === 'game'
                                  ? '🎮 '
                                  : badge.dot === 'online'
                                  ? '🟢 '
                                  : '⚫ '}
                                {badge.label}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 ml-auto shrink-0">
                            {canJoinFriendLobby && badge.roomCode && (
                              <button
                                type="button"
                                disabled={busyUid === otherUid}
                                onClick={async () => {
                                  sound.select();
                                  if (friendJoinPolicy === 'direct') {
                                    onClose();
                                    await onDirectJoinRoom(badge.roomCode!);
                                  } else {
                                    setBusyUid(otherUid);
                                    try {
                                      const res = await onRequestJoinLobby({
                                        roomCode: badge.roomCode!,
                                        hostUid: otherUid,
                                        hostName: user?.displayName || 'Arkadaşın',
                                      });
                                      if (res.ok) {
                                        onClose();
                                      } else {
                                        setActionMsg({ kind: 'err', text: res.message });
                                      }
                                    } finally {
                                      setBusyUid(null);
                                    }
                                  }
                                }}
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap cursor-pointer transition ${
                                  friendJoinPolicy === 'direct'
                                    ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                                    : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                                }`}
                              >
                                {friendJoinPolicy === 'direct'
                                  ? '🚪 Katıl'
                                  : '🙋 Katılma İsteği'}
                              </button>
                            )}

                            {currentRoom && !alreadyInMyRoom && (
                              <button
                                type="button"
                                disabled={cooldownSec > 0 || busyUid === otherUid}
                                onClick={() => void handleInviteFriend(otherUid)}
                                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold whitespace-nowrap transition ${
                                  cooldownSec > 0
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/40 cursor-default'
                                    : 'bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 border border-indigo-400/35 cursor-pointer'
                                }`}
                              >
                                {cooldownSec > 0
                                  ? `✓ Gönderildi (${cooldownSec}s)`
                                  : '📨 Davet Et'}
                              </button>
                            )}

                            {alreadyInMyRoom && (
                              <span className="px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold">
                                Odada
                              </span>
                            )}

                            <button
                              type="button"
                              aria-label="Arkadaş seçenekleri"
                              onClick={() => {
                                sound.select();
                                setMenuOpenUid((prev) =>
                                  prev === otherUid ? null : otherUid
                                );
                              }}
                              className="w-7 h-7 rounded-xl bg-zinc-200/70 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-black flex items-center justify-center cursor-pointer shrink-0"
                            >
                              ⋯
                            </button>
                          </div>
                        </div>

                        {menuOpenUid === otherUid && (
                          <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800 flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                sound.select();
                                setMenuOpenUid(null);
                                void onRemoveFriend(friendship.id);
                              }}
                              className="px-3 py-1 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-[11px] font-extrabold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                            >
                              Arkadaşlıktan Çıkar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                sound.select();
                                setMenuOpenUid(null);
                                void onBlockUser(otherUid);
                              }}
                              className="px-3 py-1 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-[11px] font-extrabold text-rose-700 dark:text-rose-300 cursor-pointer"
                            >
                              🚫 Engelle
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* SEKME 2: İSTEKLER & DAVETLER */}
          {activeTab === 'requests' && (
            <div className="space-y-4">
              {/* Gelen Oda Davetleri */}
              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  🎮 Gelen Oda Davetleri ({incomingRoomInvites.length})
                </div>
                {incomingRoomInvites.length === 0 ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 px-3 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200/70 dark:border-zinc-800">
                    Aktif oda davetin yok.
                  </p>
                ) : (
                  incomingRoomInvites.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-400/40 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-900 border border-indigo-400/40 flex items-center justify-center text-lg shrink-0">
                          {resolveAvatar(inv.fromAvatar)}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-black truncate">
                            {inv.fromName}{' '}
                            <span className="font-mono font-bold text-indigo-600 dark:text-indigo-300">
                              ({inv.roomCode})
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
                            {inv.gameId ? `${getGameName(inv.gameId)} odasına davet etti` : 'Odasına davet etti'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            sound.swoosh();
                            onClose();
                            await onAcceptRoomInvite(inv);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold cursor-pointer"
                        >
                          Doğrudan Katıl
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sound.select();
                            void onDeclineRoomInvite(inv.id);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-bold cursor-pointer"
                        >
                          Reddet
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Gelen Arkadaşlık İstekleri */}
              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  📥 Gelen Arkadaşlık İstekleri ({incomingFriendRequests.length})
                </div>
                {incomingFriendRequests.length === 0 ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 px-3 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200/70 dark:border-zinc-800">
                    Bekleyen arkadaşlık isteğin yok.
                  </p>
                ) : (
                  incomingFriendRequests.map(({ friendship, user }) => (
                    <div
                      key={friendship.id}
                      className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-lg shrink-0">
                          {resolveAvatar(user?.avatarId)}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-black truncate">
                            {user?.displayName || 'Oyuncu'}
                          </div>
                          {user?.fullTag && (
                            <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                              {user.fullTag}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            sound.correct(1);
                            void onAcceptFriendRequest(friendship.id);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold cursor-pointer"
                        >
                          Kabul Et
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sound.select();
                            void onDeclineOrCancelFriendRequest(friendship.id);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-bold cursor-pointer"
                        >
                          Reddet
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Gönderilen Arkadaşlık İstekleri */}
              {outgoingFriendRequests.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    📤 Gönderilen İstekler ({outgoingFriendRequests.length})
                  </div>
                  {outgoingFriendRequests.map(({ friendship, user }) => (
                    <div
                      key={friendship.id}
                      className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-base shrink-0">
                          {resolveAvatar(user?.avatarId)}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            {user?.displayName || 'Oyuncu'}
                          </div>
                          {user?.fullTag && (
                            <div className="text-[11px] font-mono text-zinc-500 truncate">
                              {user.fullTag}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          sound.select();
                          void onDeclineOrCancelFriendRequest(friendship.id);
                        }}
                        className="px-2.5 py-1 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-rose-500/20 hover:text-rose-600 text-[11px] font-extrabold cursor-pointer shrink-0"
                      >
                        İptal
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SEKME 3: ARKADAŞ EKLE */}
          {activeTab === 'add' && (
            <div className="space-y-4">
              <form onSubmit={handleSearchSubmit} className="space-y-2">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Oyuncu Etiketiyle Ara
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Örn: bilal#5454"
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-zinc-900 border border-zinc-300/80 dark:border-zinc-700 text-sm font-mono font-bold focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={searching || !searchInput.trim()}
                    className="px-4 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer shrink-0"
                  >
                    {searching ? '...' : '🔍 Ara'}
                  </button>
                </div>
              </form>

              {searchError && (
                <div className="p-3 rounded-2xl bg-rose-500/12 border border-rose-400/40 text-rose-700 dark:text-rose-200 text-xs font-bold">
                  ⚠️ {searchError}
                </div>
              )}

              {foundUser && (
                <div className="p-3.5 rounded-2xl bg-indigo-500/8 border border-indigo-400/35 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-10 h-10 rounded-2xl bg-white dark:bg-zinc-900 border border-indigo-400/40 flex items-center justify-center text-xl shrink-0">
                      {resolveAvatar(foundUser.avatarId)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-black truncate">
                        {foundUser.displayName}
                      </div>
                      <div className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 truncate">
                        {foundUser.fullTag}
                      </div>
                    </div>
                  </div>
                  {foundUser.uid === myProfile.uid ? (
                    <span className="text-xs font-bold text-zinc-500">Bu sensin!</span>
                  ) : relationByUid[foundUser.uid]?.status === 'accepted' ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold">
                      ✓ Zaten Arkadaşsınız
                    </span>
                  ) : relationByUid[foundUser.uid]?.status === 'pending' ? (
                    <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-xs font-extrabold">
                      ⏳ İstek Bekliyor
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyUid === foundUser.uid}
                      onClick={() => void handleSendRequestToFound(foundUser.uid)}
                      className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer shrink-0"
                    >
                      {busyUid === foundUser.uid ? 'Gönderiliyor...' : '➕ İstek Gönder'}
                    </button>
                  )}
                </div>
              )}

              {/* Paylaşılabilir Arkadaş Linki */}
              <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  🔗 Arkadaş Ekleme Linkin
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Bu linki arkadaşlarına gönder; tıklayanlar tek dokunuşla seni ekleyebilir.
                </p>
                <div className="flex items-center gap-2 min-w-0">
                  <div className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono text-zinc-600 dark:text-zinc-300 truncate">
                    {shareLink}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyMyLink}
                    className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold whitespace-nowrap cursor-pointer shrink-0"
                  >
                    {copiedLink ? '✓ Kopyalandı' : '📋 Kopyala'}
                  </button>
                </div>
              </div>

              {/* Engellenenler */}
              {blockedUsers.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    🚫 Engellenenler ({blockedUsers.length})
                  </div>
                  {blockedUsers.map(({ friendship, user }) => (
                    <div
                      key={friendship.id}
                      className="p-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-base">{resolveAvatar(user?.avatarId)}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            {user?.displayName || 'Kullanıcı'}
                          </div>
                          {user?.fullTag && (
                            <div className="text-[10px] font-mono text-zinc-500 truncate">
                              {user.fullTag}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          sound.select();
                          void onUnblockUser(friendship.id);
                        }}
                        className="px-2.5 py-1 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-[11px] font-extrabold cursor-pointer shrink-0"
                      >
                        Engeli Kaldır
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
