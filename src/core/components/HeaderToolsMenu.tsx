import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PushUiStatus } from '../pushNotifications';
import { sound } from '../sound';
import type { ThemeMode } from '../theme';

interface HeaderToolsMenuProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  pushStatus: PushUiStatus;
  onOpenNotifications: () => void;
  version: string;
  updateAvailable: boolean;
  onOpenWhatsNew: () => void;
  onOpenFeedback?: () => void;
  profileSummary?: { avatar: string; displayName: string; fullTag: string } | null;
  onOpenProfile?: () => void;
  isAdmin?: boolean;
  onOpenAdminPanel?: () => void;
  onShareRoom?: () => void | Promise<void>;
  onLeaveRoom?: () => void | Promise<void>;
}

export function HeaderToolsMenu({
  theme,
  onToggleTheme,
  pushStatus,
  onOpenNotifications,
  version,
  updateAvailable,
  onOpenWhatsNew,
  onOpenFeedback,
  profileSummary,
  onOpenProfile,
  isAdmin = false,
  onOpenAdminPanel,
  onShareRoom,
  onLeaveRoom,
}: HeaderToolsMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; right: number }>({
    top: 64,
    right: 16,
  });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isSubscribed = pushStatus === 'subscribed';
  const isDenied = pushStatus === 'denied';

  function updatePosition() {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    setCoords({
      top: Math.round(rect.bottom + 8),
      right: Math.max(12, Math.round(window.innerWidth - rect.right)),
    });
  }

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.select();
        setOpen(false);
      }
    };
    const handleResizeOrScroll = () => updatePosition();

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('scroll', handleResizeOrScroll, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
    };
  }, [open]);

  function runAndClose(fn: () => void | Promise<void>) {
    setOpen(false);
    sound.select();
    void fn();
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          sound.select();
          if (!open) updatePosition();
          setOpen((prev) => !prev);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Menü ve ayarlar"
        title="Menü ve ayarlar"
        className={`relative w-9 h-9 rounded-full border flex items-center justify-center text-sm font-black shadow-sm bento-press transition cursor-pointer shrink-0 ${
          open
            ? 'bg-indigo-600 border-indigo-500 text-white'
            : 'bg-zinc-100/90 dark:bg-[#27272a]/90 hover:bg-zinc-200 dark:hover:bg-zinc-700 border-zinc-300/90 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-100'
        }`}
      >
        <span className="leading-none select-none">{open ? '✕' : '☰'}</span>
        {!open && (updateAvailable || isSubscribed || isDenied) && (
          <span
            className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-zinc-900 ${
              updateAvailable
                ? 'bg-indigo-500 animate-pulse'
                : isDenied
                ? 'bg-rose-500'
                : 'bg-emerald-500'
            }`}
          />
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ top: coords.top, right: coords.right }}
            className="fixed z-[95] w-64 max-w-[calc(100vw-24px)] max-h-[80dvh] overflow-y-auto rounded-2xl bg-white/98 dark:bg-[#16161d]/98 border border-zinc-200 dark:border-zinc-800 shadow-2xl backdrop-blur-md p-1.5 space-y-0.5 animate-pop-in"
          >
            {/* En Üstte Tek Satırlık Hızlı Erişim Araçları: Bildirimler + Tema */}
            <div className="grid grid-cols-2 gap-1.5 p-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => runAndClose(onOpenNotifications)}
                className="px-2.5 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-900 hover:bg-zinc-200/80 dark:hover:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-center gap-1.5 text-xs font-extrabold text-zinc-800 dark:text-zinc-100 transition cursor-pointer min-w-0"
              >
                <span className="relative text-sm leading-none shrink-0">
                  🔔
                  <span
                    className={`absolute -top-0.5 -right-1 w-2 h-2 rounded-full ${
                      isSubscribed
                        ? 'bg-emerald-500'
                        : isDenied
                        ? 'bg-rose-500'
                        : 'bg-zinc-400'
                    }`}
                  />
                </span>
                <span className="truncate">Bildirim</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => runAndClose(onToggleTheme)}
                className="px-2.5 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-900 hover:bg-zinc-200/80 dark:hover:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-center gap-1.5 text-xs font-extrabold text-zinc-800 dark:text-zinc-100 transition cursor-pointer min-w-0"
              >
                <span className="text-sm leading-none shrink-0">
                  {theme === 'dark' ? '☀️' : '🌙'}
                </span>
                <span className="truncate">
                  {theme === 'dark' ? 'Aydınlık' : 'Karanlık'}
                </span>
              </button>
            </div>

            <div className="my-1 border-t border-zinc-200/80 dark:border-zinc-800" />

            {/* Kayıtlı Kullanıcı Profili */}
            {profileSummary && onOpenProfile && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAndClose(onOpenProfile)}
                  className="w-full px-3 py-2.5 rounded-xl bg-indigo-500/8 hover:bg-indigo-500/15 flex items-center justify-between gap-2 text-xs font-bold text-zinc-900 dark:text-white transition cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="text-lg leading-none shrink-0">
                      {profileSummary.avatar}
                    </span>
                    <span className="min-w-0 text-left">
                      <span className="block font-extrabold truncate">
                        {profileSummary.displayName}
                      </span>
                      <span className="block text-[10px] font-mono font-bold text-indigo-600 dark:text-indigo-400 truncate">
                        {profileSummary.fullTag}
                      </span>
                    </span>
                  </span>
                  <span className="text-[10px] font-extrabold text-indigo-600 dark:text-indigo-400 shrink-0">
                    ⚙️ Profil
                  </span>
                </button>
                <div className="my-1 border-t border-zinc-200/80 dark:border-zinc-800" />
              </>
            )}

            {/* Oda Paylaşımı (Odadayken) */}
            {onShareRoom && (
              <button
                type="button"
                role="menuitem"
                onClick={() => runAndClose(onShareRoom)}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 flex items-center gap-2.5 text-xs font-bold text-zinc-800 dark:text-zinc-100 transition cursor-pointer"
              >
                <span className="text-base leading-none">📤</span>
                <span>Oda Linkini Paylaş</span>
              </button>
            )}

            {/* Yenilikler */}
            <button
              type="button"
              role="menuitem"
              onClick={() => runAndClose(onOpenWhatsNew)}
              className="w-full px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 flex items-center justify-between gap-2 text-xs font-bold text-zinc-800 dark:text-zinc-100 transition cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <span className="text-base leading-none">✨</span>
                <span>Yenilikler</span>
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-extrabold text-indigo-600 dark:text-indigo-400">
                {updateAvailable && (
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
                )}
                v{version}
              </span>
            </button>

            {/* Geri Bildirim & Fikir */}
            {onOpenFeedback && (
              <button
                type="button"
                role="menuitem"
                onClick={() => runAndClose(onOpenFeedback)}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 flex items-center gap-2.5 text-xs font-bold text-zinc-800 dark:text-zinc-100 transition cursor-pointer"
              >
                <span className="text-base leading-none">💬</span>
                <span>Geri Bildirim &amp; Fikir</span>
              </button>
            )}

            {/* Yalnızca doğrulanmış admin oturumunda görünür */}
            {isAdmin && onOpenAdminPanel && (
              <>
                <div className="my-1 border-t border-zinc-200/80 dark:border-zinc-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAndClose(onOpenAdminPanel)}
                  className="w-full px-3 py-2.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/20 flex items-center justify-between gap-2 text-xs font-extrabold text-indigo-700 dark:text-indigo-200 transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="text-base leading-none">🛡️</span>
                    <span>Yönetim Paneli</span>
                  </span>
                  <span className="text-[10px] opacity-75">→</span>
                </button>
              </>
            )}

            {/* Odadan Çık */}
            {onLeaveRoom && (
              <>
                <div className="my-1 border-t border-zinc-200/80 dark:border-zinc-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runAndClose(onLeaveRoom)}
                  className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-500/12 flex items-center gap-2.5 text-xs font-extrabold text-rose-600 dark:text-rose-400 transition cursor-pointer"
                >
                  <span className="text-base leading-none">🚪</span>
                  <span>Odadan Çık</span>
                </button>
              </>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
