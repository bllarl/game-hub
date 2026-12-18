import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sound } from '../sound';
import type {
  FriendshipDoc,
  Player,
  PlayerPresenceStatus,
} from '../types';

export interface PresenceOptionItem {
  id: PlayerPresenceStatus;
  icon: string;
  label: string;
  activeBtnClass: string;
  badgeClass: string;
}

interface LobbyPlayerPopoverProps {
  player: Player;
  anchorEl: HTMLElement | null;
  myUid: string;
  hostId: string;
  isMe: boolean;
  isHost: boolean;
  isViewerRegistered: boolean;
  resolvedAvatar: string;
  presenceEnabled: boolean;
  presenceMeta: PresenceOptionItem;
  presenceOptions: PresenceOptionItem[];
  friendRelation?: FriendshipDoc;
  onClose: () => void;
  onChangeMyPresence: (status: PlayerPresenceStatus) => void;
  onQuickAddFriend: (targetUid: string) => void;
  onAcceptFriendRequest: (pairId: string) => void;
  onKickPlayer: (targetUid: string) => void;
}

const POPOVER_WIDTH_PX = 240; // w-60
const EDGE_MARGIN_PX = 12;

export function LobbyPlayerPopover({
  player,
  anchorEl,
  myUid,
  hostId,
  isMe,
  isHost,
  isViewerRegistered,
  resolvedAvatar,
  presenceEnabled,
  presenceMeta,
  presenceOptions,
  friendRelation,
  onClose,
  onChangeMyPresence,
  onQuickAddFriend,
  onAcceptFriendRequest,
  onKickPlayer,
}: LobbyPlayerPopoverProps) {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: 80,
    left: EDGE_MARGIN_PX,
    ready: false,
  });

  const updatePosition = () => {
    if (!anchorEl) return;
    const rect = anchorEl.getBoundingClientRect();
    const popEl = popoverRef.current;
    const popWidth = popEl?.offsetWidth || POPOVER_WIDTH_PX;
    const popHeight = popEl?.offsetHeight || 168;

    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Yatayda butona göre ortala, ekran kenarlarından taşmayacak şekilde kelepçele
    const centeredLeft = rect.left + rect.width / 2 - popWidth / 2;
    const clampedLeft = Math.max(
      EDGE_MARGIN_PX,
      Math.min(vw - popWidth - EDGE_MARGIN_PX, centeredLeft)
    );

    // Dikeyde butonun hemen altına aç; alta sığmıyorsa üstüne çevir ve kelepçele
    let top = rect.bottom + 8;
    if (top + popHeight > vh - EDGE_MARGIN_PX) {
      const aboveTop = rect.top - popHeight - 8;
      if (aboveTop >= EDGE_MARGIN_PX) {
        top = aboveTop;
      } else {
        top = Math.max(EDGE_MARGIN_PX, vh - popHeight - EDGE_MARGIN_PX);
      }
    }

    setCoords({
      top: Math.round(top),
      left: Math.round(clampedLeft),
      ready: true,
    });
  };

  useLayoutEffect(() => {
    updatePosition();
  }, [anchorEl, player.uid, friendRelation?.status, player.presenceStatus]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      // Başka bir oyuncu hapına tıklandıysa onun kendi click handler'ı geçiş yapar
      if (
        target instanceof Element &&
        target.closest('[data-lobby-player-chip="true"]')
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.select();
        onClose();
      }
    };

    const handleViewportChange = () => updatePosition();

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [anchorEl, onClose]);

  if (!anchorEl || typeof document === 'undefined') return null;

  const trophies = player.trophies || 0;
  const winStreak = player.winStreak || 0;
  const isPlayerHost = player.uid === hostId;

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`${player.name} oyuncu bilgisi`}
      style={{
        top: coords.top,
        left: coords.left,
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className="fixed z-[96] w-60 max-w-[calc(100vw-24px)] p-3 rounded-xl bg-white/98 dark:bg-[#16161d]/98 border border-zinc-200 dark:border-zinc-800 shadow-2xl backdrop-blur-md space-y-2.5 text-zinc-900 dark:text-zinc-100 animate-pop-in"
    >
      {/* Üst Kimlik Satırı */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-xl shrink-0">
          {resolvedAvatar}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-black truncate flex items-center gap-1">
            <span className="truncate">{player.name}</span>
            {isPlayerHost && (
              <span title="Oda Kurucusu" className="text-xs shrink-0">
                👑
              </span>
            )}
          </div>
          {player.isRegistered && player.fullTag ? (
            <div className="text-[11px] font-mono font-extrabold text-indigo-600 dark:text-indigo-400 truncate">
              {player.fullTag}
            </div>
          ) : (
            <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              Misafir oyuncu
            </div>
          )}
        </div>
      </div>

      {/* Rozetler (Durum / Kupa / Seri) */}
      {(trophies > 0 || winStreak >= 2 || (presenceEnabled && !isMe)) && (
        <div className="flex flex-wrap items-center gap-1">
          {presenceEnabled && !isMe && (
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${presenceMeta.badgeClass}`}
            >
              {presenceMeta.icon} {presenceMeta.label}
            </span>
          )}
          {winStreak >= 2 && (
            <span className="text-[10px] font-black bg-orange-100 dark:bg-orange-500/25 text-orange-800 dark:text-orange-200 border border-orange-400/60 px-2 py-0.5 rounded-full font-mono">
              🔥 {winStreak} Seri
            </span>
          )}
          {trophies > 0 && (
            <span className="text-[10px] font-black bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-400/50 px-2 py-0.5 rounded-full font-mono">
              🏆 {trophies}
            </span>
          )}
        </div>
      )}

      {/* Kendi kartım: Lobi durum seçici */}
      {isMe && presenceEnabled && (
        <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800 space-y-1.5">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Lobi Durumun
          </div>
          <div className="flex flex-wrap gap-1">
            {presenceOptions.map((opt) => {
              const active = presenceMeta.id === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    if (active) return;
                    sound.select();
                    onChangeMyPresence(opt.id);
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer whitespace-nowrap ${
                    active
                      ? opt.activeBtnClass
                      : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-800'
                  }`}
                >
                  {opt.icon} {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Diğer oyuncular: Arkadaşlık & Host Aksiyonları */}
      {!isMe &&
        ((isViewerRegistered && player.isRegistered) || isHost) && (
          <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800 space-y-1.5">
            {isViewerRegistered && player.isRegistered && (
              <>
                {friendRelation?.status === 'accepted' ? (
                  <div className="w-full py-1.5 px-2.5 rounded-lg bg-emerald-500/12 border border-emerald-400/40 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold text-center">
                    ✓ Arkadaşsınız
                  </div>
                ) : friendRelation?.status === 'pending' &&
                  friendRelation.requesterUid !== myUid ? (
                  <button
                    type="button"
                    onClick={() => {
                      sound.correct(1);
                      onAcceptFriendRequest(friendRelation.id);
                    }}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold transition cursor-pointer"
                  >
                    ✅ İsteği Kabul Et
                  </button>
                ) : friendRelation?.status === 'pending' ? (
                  <div className="w-full py-1.5 px-2.5 rounded-lg bg-amber-500/12 border border-amber-400/40 text-amber-800 dark:text-amber-300 text-xs font-extrabold text-center">
                    ⏳ İstek Gönderildi
                  </div>
                ) : friendRelation?.status === 'blocked' ? (
                  <div className="w-full py-1.5 px-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 text-xs font-bold text-center">
                    🚫 Engelli
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      sound.select();
                      onQuickAddFriend(player.uid);
                    }}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition cursor-pointer"
                  >
                    ➕ Arkadaş Ekle
                  </button>
                )}
              </>
            )}

            {isHost && (
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  onClose();
                  onKickPlayer(player.uid);
                }}
                className="w-full py-1.5 px-2.5 rounded-lg bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/35 text-rose-700 dark:text-rose-300 text-xs font-extrabold transition cursor-pointer"
              >
                ✕ Odadan Çıkar
              </button>
            )}
          </div>
        )}
    </div>,
    document.body
  );
}
