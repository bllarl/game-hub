import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { syncedNow } from './core/clock';
import { playReactionSound, sound } from './core/sound';
import { applyTheme, getInitialTheme, type ThemeMode } from './core/theme';
import type {
  GameCategory,
  GameOutcome,
  GamePlugin,
  MatchSummaryState,
  Player,
  PlayerPresenceStatus,
  ReactionEvent,
  RoomStatus,
  UserProfile,
} from './core/types';
import {
  buildMarathonMatchFacts,
  buildSingleGameMatchFacts,
  fetchMatchSummary,
  resolveEffectiveSummaryPersona,
} from './core/referee';
import {
  MatchSummaryContext,
  type MatchSummaryContextValue,
} from './core/matchSummaryContext';
import {
  clearUrlQueryParams,
  getAddFriendTagFromUrl,
  getRoomCodeFromUrl,
  getSocialTabFromUrl,
  isInviteLinkFromUrl,
  useRoom,
} from './core/useRoom';
import { useAdminAuth } from './core/useAdminAuth';
import { useAuth } from './core/useAuth';
import { usePresence } from './core/usePresence';
import { useFriends } from './core/useFriends';
import { parseAddFriendTag } from './core/socialRules';
import {
  FriendsModal,
  type FriendsModalTab,
} from './core/components/FriendsModal';
import { useAppConfig, type ResolvedGamePlugin } from './core/useAppConfig';
import {
  getReactionImageSrc,
  resolveActiveAvatar,
  type AnnouncementConfig,
  type ReactionConfig,
} from './core/configSchema';
import { useAppUpdate } from './core/useAppUpdate';
import {
  syncPushSubscriptionMeta,
  usePushNotifications,
} from './core/pushNotifications';
import {
  PushNotificationControl,
  PushNotificationModal,
} from './core/components/PushNotificationControl';
import { HeaderToolsMenu } from './core/components/HeaderToolsMenu';
import {
  AccountLoginTab,
  EmailVerificationCard,
  HandleSetupCard,
} from './core/components/AuthOnboardingCards';
import { ProfileModal } from './core/components/ProfileModal';
import { WhatsNewModal } from './core/components/WhatsNewModal';
import { useVoiceChat } from './core/useVoiceChat';
import { useWakeLock } from './core/useWakeLock';
import {
  buildYoutubeEmbedUrl,
  extractYoutubeVideoId,
  fetchYoutubeVideoTitle,
} from './core/youtube';
import { GameErrorBoundary } from './core/components/GameErrorBoundary';
import {
  FeedbackModal,
  type FeedbackModalContextInput,
} from './core/components/FeedbackModal';
import type {
  FeedbackLocation,
  FeedbackOpenOptions,
  FeedbackType,
} from './core/feedback';
import { MarathonSetupPanel } from './core/components/MarathonSetupPanel';
import { MarathonProgressBar } from './core/components/MarathonProgressBar';
import { MarathonIntermission } from './core/components/MarathonIntermission';
import { MarathonPodium } from './core/components/MarathonPodium';

const CONFETTI_COLORS = [
  '#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7', '#f43f5e',
];

const STORAGE_NAME_KEY = 'gamehub_player_name';
const STORAGE_AVATAR_KEY = 'gamehub_player_avatar';
const STORAGE_SHOWCASE_VIEW_KEY = 'gamehub_showcase_view';
const PLAYER_STALE_MS = 16000;

type ShowcaseViewMode = 'grid' | 'list';

function LayoutGridIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect width="7" height="7" x="3" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="3" rx="1" />
      <rect width="7" height="7" x="14" y="14" rx="1" />
      <rect width="7" height="7" x="3" y="14" rx="1" />
    </svg>
  );
}

function ListIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
      <path d="M3 6h.01" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M8 6h13" />
    </svg>
  );
}

interface PresenceMeta {
  id: PlayerPresenceStatus;
  icon: string;
  label: string;
  badgeClass: string;
  activeBtnClass: string;
}

const PRESENCE_OPTIONS: PresenceMeta[] = [
  {
    id: 'ready',
    icon: '⚡',
    label: 'Hazır',
    badgeClass:
      'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-500/40',
    activeBtnClass:
      'bg-emerald-500 text-zinc-950 border-emerald-500 shadow-sm',
  },
  {
    id: 'tea',
    icon: '☕',
    label: 'Çayda',
    badgeClass:
      'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-500/45',
    activeBtnClass:
      'bg-amber-500 text-zinc-950 border-amber-500 shadow-sm',
  },
  {
    id: 'phone',
    icon: '📞',
    label: 'Telefonda',
    badgeClass:
      'bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-200 border-sky-300 dark:border-sky-500/45',
    activeBtnClass:
      'bg-sky-500 text-zinc-950 border-sky-500 shadow-sm',
  },
];

function getPresenceMeta(status?: PlayerPresenceStatus): PresenceMeta {
  return (
    PRESENCE_OPTIONS.find((item) => item.id === status) || PRESENCE_OPTIONS[0]
  );
}

function getDisplayGameTitle(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length > 1 && parts[0].length <= 4 && /[^\wçğıöşüÇĞİÖŞÜ]/.test(parts[0])) {
    return parts.slice(1).join(' ');
  }
  return name.trim();
}

function getPlayerPrestige(player: Player): {
  tier: 'champion' | 'streak' | 'none';
  crownIcon: string | null;
  avatarFrame: string;
  pillAccent: string;
  title: string;
} {
  const trophies = player.trophies || 0;
  const streak = player.winStreak || 0;

  if (trophies >= 3 || streak >= 3) {
    return {
      tier: 'champion',
      crownIcon: '👑',
      avatarFrame:
        'border-amber-400 ring-2 ring-amber-400/85 bg-gradient-to-br from-amber-100 via-yellow-50 to-amber-200 dark:from-amber-500/35 dark:via-yellow-500/20 dark:to-orange-500/30 shadow-[0_0_14px_rgba(245,158,11,0.55)]',
      pillAccent:
        'border-amber-400/75 bg-gradient-to-r from-amber-500/12 via-yellow-500/10 to-orange-500/12 shadow-[0_0_20px_-10px_rgba(245,158,11,0.5)]',
      title:
        streak >= 3
          ? `🔥 ${streak} Maçlık Yenilmezlik Serisi & Altın Taç!`
          : `👑 ${trophies} Kupa ile Oda Şampiyonu!`,
    };
  }

  if (streak >= 2) {
    return {
      tier: 'streak',
      crownIcon: '🔥',
      avatarFrame:
        'border-orange-400 ring-2 ring-orange-500/75 bg-gradient-to-br from-orange-100 to-amber-100 dark:from-orange-500/30 dark:to-amber-500/20 shadow-[0_0_12px_rgba(249,115,22,0.5)]',
      pillAccent:
        'border-orange-400/70 bg-orange-500/10 shadow-[0_0_18px_-10px_rgba(249,115,22,0.45)]',
      title: `🔥 ${streak} Oyun Üst Üste Galibiyet Serisi!`,
    };
  }

  return {
    tier: 'none',
    crownIcon: null,
    avatarFrame: '',
    pillAccent: '',
    title: '',
  };
}

function ReactionGlyph({
  emoji,
  reactionsByCode,
  size = 'bar',
}: {
  emoji: string;
  reactionsByCode: Map<string, ReactionConfig>;
  size?: 'bar' | 'overlay';
}) {
  const meta = reactionsByCode.get(emoji);
  const imageSrc = getReactionImageSrc(meta);
  if (imageSrc) {
    return (
      <img
        src={imageSrc}
        alt={meta?.label || 'Tepki'}
        className={
          size === 'overlay'
            ? 'w-10 h-10 sm:w-11 sm:h-11 object-contain block drop-shadow-md select-none shrink-0'
            : 'w-7 h-7 object-contain block select-none shrink-0'
        }
      />
    );
  }

  return (
    <span
      className={
        size === 'overlay'
          ? 'w-10 h-10 sm:w-11 sm:h-11 flex items-center justify-center text-[32px] sm:text-[36px] leading-none drop-shadow-md select-none shrink-0'
          : 'w-7 h-7 flex items-center justify-center text-[24px] leading-none select-none shrink-0'
      }
    >
      {meta?.icon || emoji}
    </span>
  );
}

interface GameVisualMeta {
  tag: string;
  duration: string;
  icon: string;
  accentBar: string;
  badge: string;
  glow: string;
  btn: string;
  ambientTop: string;
  ambientBottom: string;
}

const FALLBACK_THEMES: GameVisualMeta[] = [
  {
    tag: 'Parti Oyunu',
    duration: '~5 dk',
    icon: '🎮',
    accentBar: 'from-indigo-500 via-violet-500 to-cyan-400',
    badge: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border-indigo-400/40',
    glow: 'hover:border-indigo-400/75 hover:shadow-[0_14px_34px_-16px_rgba(99,102,241,0.45)]',
    btn: 'bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white shadow-[0_4px_0_#312e81]',
    ambientTop: 'bg-indigo-500/20 dark:bg-indigo-500/20',
    ambientBottom: 'bg-cyan-400/20 dark:bg-violet-500/20',
  },
  {
    tag: 'Parti Oyunu',
    duration: '~5 dk',
    icon: '⚡',
    accentBar: 'from-emerald-400 via-teal-500 to-cyan-400',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 border-emerald-400/40',
    glow: 'hover:border-emerald-400/75 hover:shadow-[0_14px_34px_-16px_rgba(16,185,129,0.45)]',
    btn: 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-[0_4px_0_#065f46]',
    ambientTop: 'bg-emerald-500/20 dark:bg-emerald-500/20',
    ambientBottom: 'bg-teal-400/20 dark:bg-cyan-500/15',
  },
  {
    tag: 'Parti Oyunu',
    duration: '~5 dk',
    icon: '🔥',
    accentBar: 'from-amber-400 via-orange-500 to-rose-500',
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/40',
    glow: 'hover:border-amber-400/75 hover:shadow-[0_14px_34px_-16px_rgba(245,158,11,0.45)]',
    btn: 'bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-[0_4px_0_#9a3412]',
    ambientTop: 'bg-amber-500/20 dark:bg-amber-500/20',
    ambientBottom: 'bg-rose-400/20 dark:bg-orange-500/20',
  },
  {
    tag: 'Parti Oyunu',
    duration: '~4 dk',
    icon: '🎲',
    accentBar: 'from-sky-400 via-blue-500 to-indigo-500',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-200 border-sky-400/40',
    glow: 'hover:border-sky-400/75 hover:shadow-[0_14px_34px_-16px_rgba(14,165,233,0.45)]',
    btn: 'bg-sky-500 hover:bg-sky-400 text-zinc-950 shadow-[0_4px_0_#0369a1]',
    ambientTop: 'bg-sky-500/20 dark:bg-sky-500/20',
    ambientBottom: 'bg-indigo-400/20 dark:bg-blue-500/20',
  },
  {
    tag: 'Parti Oyunu',
    duration: '~5 dk',
    icon: '✨',
    accentBar: 'from-violet-500 via-fuchsia-500 to-pink-500',
    badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-200 border-violet-400/40',
    glow: 'hover:border-violet-400/75 hover:shadow-[0_14px_34px_-16px_rgba(139,92,246,0.45)]',
    btn: 'bg-violet-600 hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-400 text-white shadow-[0_4px_0_#4c1d95]',
    ambientTop: 'bg-violet-500/20 dark:bg-violet-500/20',
    ambientBottom: 'bg-fuchsia-400/20 dark:bg-pink-500/15',
  },
];

function getGameMeta(
  game?: GamePlugin | ResolvedGamePlugin,
  fallbackIndex = 0
): GameVisualMeta {
  const resolved = game as ResolvedGamePlugin | undefined;
  const applyOverrides = (meta: GameVisualMeta): GameVisualMeta => ({
    ...meta,
    icon: resolved?.icon || meta.icon,
    tag: resolved?.tagLabel || meta.tag,
  });

  if (!game) {
    return {
      ...FALLBACK_THEMES[0],
      ambientTop: 'bg-indigo-500/20 dark:bg-indigo-600/20',
      ambientBottom: 'bg-emerald-400/20 dark:bg-violet-600/20',
    };
  }

  const key = `${game.id} ${game.name}`.toLocaleLowerCase('tr-TR');

  if (key.includes('everything') || key.includes('konu sende') || key.includes('🎯')) {
    return applyOverrides({
      ...FALLBACK_THEMES[0],
      tag: 'Bilgi Yarışması',
      duration: '~5 dk',
      icon: '🎯',
    });
  }

  if (key.includes('closest') || key.includes('tam isabet') || key.includes('📏')) {
    return applyOverrides({
      ...FALLBACK_THEMES[1],
      tag: 'Sayısal Tahmin',
      duration: '~5 dk',
      icon: '📏',
    });
  }

  if (key.includes('bluff') || key.includes('blöf') || key.includes('🎭')) {
    return applyOverrides({
      ...FALLBACK_THEMES[2],
      tag: 'Sezgi & Blöf',
      duration: '~4 dk',
      icon: '🎭',
    });
  }

  if (key.includes('isim-sehir') || key.includes('isim şehir') || key.includes('📝')) {
    return applyOverrides({
      tag: 'Kelime Yarışı',
      duration: '~6 dk',
      icon: '📝',
      accentBar: 'from-amber-400 via-yellow-400 to-orange-500',
      badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/45',
      glow: 'hover:border-amber-400/80 hover:shadow-[0_14px_34px_-16px_rgba(245,158,11,0.45)]',
      btn: 'bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-[0_4px_0_#9a3412]',
      ambientTop: 'bg-amber-400/25 dark:bg-amber-500/20',
      ambientBottom: 'bg-orange-400/20 dark:bg-orange-600/18',
    });
  }

  if (key.includes('operation-zero') || key.includes('operasyon')) {
    return applyOverrides({
      tag: 'Asimetrik Co-op',
      duration: '~4 dk',
      icon: '💣',
      accentBar: 'from-rose-600 via-amber-500 to-emerald-500',
      badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-200 border-rose-400/45',
      glow: 'hover:border-rose-400/80 hover:shadow-[0_14px_34px_-16px_rgba(244,63,94,0.45)]',
      btn: 'bg-rose-600 hover:bg-rose-500 text-white shadow-[0_4px_0_#881337]',
      ambientTop: 'bg-rose-500/20 dark:bg-rose-600/22',
      ambientBottom: 'bg-amber-400/20 dark:bg-emerald-500/18',
    });
  }

  if (key.includes('mayın') || key.includes('mine') || key.includes('💣')) {
    return applyOverrides({
      tag: 'Sabotaj',
      duration: '~3 dk',
      icon: '💣',
      accentBar: 'from-rose-500 via-red-500 to-orange-500',
      badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-200 border-rose-400/45',
      glow: 'hover:border-rose-400/80 hover:shadow-[0_14px_34px_-16px_rgba(244,63,94,0.45)]',
      btn: 'bg-rose-500 hover:bg-rose-400 text-white shadow-[0_4px_0_#881337]',
      ambientTop: 'bg-rose-500/20 dark:bg-rose-600/20',
      ambientBottom: 'bg-orange-400/20 dark:bg-amber-600/15',
    });
  }

  if (key.includes('kutu') || key.includes('box') || key.includes('👀')) {
    return applyOverrides({
      ...FALLBACK_THEMES[4],
      tag: 'Blöf & Strateji',
      duration: '~5 dk',
      icon: '👀',
    });
  }

  if (key.includes('flag') || key.includes('bayrak') || key.includes('🏁')) {
    return applyOverrides({
      tag: 'Bayrak Yarışı',
      duration: '~4 dk',
      icon: '🏁',
      accentBar: 'from-sky-500 via-cyan-500 to-emerald-400',
      badge: 'bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-400/45',
      glow: 'hover:border-sky-400/80 hover:shadow-[0_14px_34px_-16px_rgba(14,165,233,0.45)]',
      btn: 'bg-sky-500 hover:bg-sky-400 text-zinc-950 shadow-[0_4px_0_#0369a1]',
      ambientTop: 'bg-sky-500/20 dark:bg-sky-500/20',
      ambientBottom: 'bg-emerald-400/20 dark:bg-cyan-500/18',
    });
  }

  if (key.includes('code-breaker') || key.includes('şifre avcısı') || key.includes('🔐')) {
    return applyOverrides({
      tag: 'Mantık & Şifre',
      duration: '~4 dk',
      icon: '🔐',
      accentBar: 'from-violet-500 via-cyan-500 to-emerald-400',
      badge: 'bg-violet-500/15 text-violet-800 dark:text-violet-200 border-violet-400/45',
      glow: 'hover:border-violet-400/80 hover:shadow-[0_14px_34px_-16px_rgba(139,92,246,0.45)]',
      btn: 'bg-violet-600 hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-400 text-white shadow-[0_4px_0_#4c1d95]',
      ambientTop: 'bg-violet-500/20 dark:bg-violet-500/20',
      ambientBottom: 'bg-cyan-400/20 dark:bg-emerald-500/18',
    });
  }

  if (key.includes('football-pair') || key.includes('futbolcu') || key.includes('⚽')) {
    return applyOverrides({
      tag: 'Futbol Düellosu',
      duration: '~5 dk',
      icon: '⚽',
      accentBar: 'from-emerald-500 via-teal-500 to-lime-400',
      badge: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-400/45',
      glow: 'hover:border-emerald-400/80 hover:shadow-[0_14px_34px_-16px_rgba(16,185,129,0.45)]',
      btn: 'bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-zinc-950 shadow-[0_4px_0_#065f46]',
      ambientTop: 'bg-emerald-500/20 dark:bg-emerald-500/20',
      ambientBottom: 'bg-lime-400/18 dark:bg-teal-500/18',
    });
  }

  if (key.includes('vaka-404') || key.includes('vaka 404') || key.includes('🔎')) {
    return applyOverrides({
      tag: 'Dedektiflik Co-op',
      duration: '~10 dk',
      icon: '🔎',
      accentBar: 'from-amber-500 via-orange-500 to-indigo-500',
      badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-400/45',
      glow: 'hover:border-amber-400/80 hover:shadow-[0_14px_34px_-16px_rgba(245,158,11,0.45)]',
      btn: 'bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-[0_4px_0_#b45309]',
      ambientTop: 'bg-amber-500/20 dark:bg-amber-500/20',
      ambientBottom: 'bg-indigo-500/18 dark:bg-indigo-500/20',
    });
  }

  if (key.includes('eşini') || key.includes('memory') || key.includes('🃏')) {
    return applyOverrides({
      ...FALLBACK_THEMES[3],
      tag: 'Hafıza',
      duration: '~4 dk',
      icon: '🃏',
    });
  }

  const base = FALLBACK_THEMES[fallbackIndex % FALLBACK_THEMES.length];
  const leadingToken = game.name.trim().split(/\s+/)[0];
  return applyOverrides({
    ...base,
    icon: leadingToken && leadingToken.length <= 4 ? leadingToken : base.icon,
  });
}

function MarqueeText({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [overflowing, setOverflowing] = useState(false);
  const [durationSec, setDurationSec] = useState(14);

  useLayoutEffect(() => {
    const checkOverflow = () => {
      const container = containerRef.current;
      const measure = measureRef.current;
      if (!container || !measure) return;
      const cw = container.clientWidth;
      const sw = measure.scrollWidth;
      const isOver = cw > 0 && sw > cw + 2;
      setOverflowing(isOver);
      if (isOver) {
        setDurationSec(Math.max(9, Math.min(34, Math.round((sw + 44) / 36))));
      }
    };

    checkOverflow();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(checkOverflow);
      ro.observe(containerRef.current);
    }
    window.addEventListener('resize', checkOverflow);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', checkOverflow);
    };
  }, [text]);

  return (
    <div
      ref={containerRef}
      title={text}
      className={`relative min-w-0 flex-1 overflow-hidden ${
        overflowing ? 'marquee-container marquee-mask' : ''
      } ${className}`}
    >
      {/* Gerçek metin genişliğini ölçmek için gizli tek satır referansı */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap"
      >
        {text}
      </span>

      {overflowing ? (
        <div
          className="marquee-track whitespace-nowrap"
          style={{ '--marquee-duration': `${durationSec}s` } as CSSProperties}
        >
          <span className="pr-10">{text}</span>
          <span aria-hidden="true" className="pr-10">
            {text}
          </span>
        </div>
      ) : (
        <span className="block whitespace-nowrap">{text}</span>
      )}
    </div>
  );
}

function AnnouncementBanner({
  announcement,
  dismissedAnnouncementKey,
  onDismissAnnouncement,
  dismissedMusicKey,
  onDismissMusic,
  voiceActive = false,
}: {
  announcement: AnnouncementConfig;
  dismissedAnnouncementKey: string;
  onDismissAnnouncement: (key: string) => void;
  dismissedMusicKey: string;
  onDismissMusic: (key: string) => void;
  voiceActive?: boolean;
}) {
  const [musicOpen, setMusicOpen] = useState(false);
  const [fetchedTrackTitle, setFetchedTrackTitle] = useState<string | null>(null);
  const prevVoiceActiveRef = useRef<boolean>(voiceActive);

  const cleanText = announcement.text.trim();
  const annKey = `${announcement.type}:${cleanText}`;
  const showAnnouncement = Boolean(
    announcement.enabled && cleanText && dismissedAnnouncementKey !== annKey
  );

  const videoId = announcement.musicEnabled
    ? extractYoutubeVideoId(announcement.musicYoutubeUrl)
    : null;
  const embedUrl = buildYoutubeEmbedUrl(videoId, { autoplay: true });

  // 1. Üst satır başlığı (geriye uyumluluk için musicHeading yoksa eski musicTitle'a bakar; yoksa "Müzik")
  const resolvedMusicHeading =
    (announcement.musicHeading || announcement.musicTitle || '').trim() || 'Müzik';

  // 2. Alt oynatıcı yanındaki gerçek şarkı/video ismi (asla üst başlık veya duyuru başlığına düşmez!)
  const manualTrackTitle = (announcement.musicTrackTitle || '').trim();
  const savedAutoTitle = (announcement.musicAutoTitle || '').trim();

  const musicKey = videoId ? `${videoId}:${resolvedMusicHeading}:${manualTrackTitle}` : '';
  const showMusicBar = Boolean(videoId && embedUrl && dismissedMusicKey !== musicKey);

  // Şarkı ismi elle yazılmadıysa ve kayıtlı YouTube başlığı yoksa anlık çek (API + noembed yedeği)
  useEffect(() => {
    setFetchedTrackTitle(null);
    if (!showMusicBar || !videoId || manualTrackTitle || savedAutoTitle) {
      return;
    }

    const controller = new AbortController();
    void fetchYoutubeVideoTitle(videoId, { signal: controller.signal }).then((title) => {
      if (!controller.signal.aborted && title) {
        setFetchedTrackTitle(title);
      }
    });
    return () => controller.abort();
  }, [showMusicBar, videoId, manualTrackTitle, savedAutoTitle]);

  const resolvedTrackTitle =
    manualTrackTitle || savedAutoTitle || fetchedTrackTitle || 'İsimsiz Parça';

  // Müzik barı kapanırsa, pasifleşirse veya link değişirse YouTube iframe'ini anında kapat
  useEffect(() => {
    if (!showMusicBar) {
      setMusicOpen(false);
    }
  }, [showMusicBar, videoId]);

  // Sesli sohbete (WebRTC) bağlanınca açık olan müziği otomatik kapat
  useEffect(() => {
    if (voiceActive && !prevVoiceActiveRef.current) {
      setMusicOpen(false);
    }
    prevVoiceActiveRef.current = voiceActive;
  }, [voiceActive]);

  if (!showAnnouncement && !showMusicBar) return null;

  const styleMap = {
    info: {
      icon: '📢',
      cls: 'bg-indigo-100/95 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-400/45 text-indigo-950 dark:text-indigo-100',
    },
    warning: {
      icon: '⚠️',
      cls: 'bg-amber-100/95 dark:bg-amber-500/15 border-amber-400/70 dark:border-amber-400/45 text-amber-950 dark:text-amber-100',
    },
    event: {
      icon: '🎉',
      cls: 'bg-gradient-to-r from-fuchsia-500/15 via-indigo-500/15 to-emerald-500/15 border-fuchsia-400/60 dark:border-fuchsia-400/45 text-zinc-900 dark:text-white',
    },
  };
  const meta = styleMap[announcement.type] || styleMap.info;

  return (
    <div className="space-y-2">
      {/* 1. BAĞIMSIZ DUYURU ŞERİDİ */}
      {showAnnouncement && (
        <div
          className={`p-3 sm:px-4 rounded-2xl border backdrop-blur-md text-xs sm:text-sm font-bold animate-pop-in ${meta.cls}`}
        >
          <div className="flex items-start justify-between gap-2 min-w-0">
            <span className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
              <span className="shrink-0 mt-0.5 sm:mt-0">{meta.icon}</span>
              <span className="min-w-0 leading-snug break-words">{cleanText}</span>
            </span>

            {announcement.dismissible && (
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  onDismissAnnouncement(annKey);
                }}
                aria-label="Duyuruyu kapat"
                title="Duyuruyu kapat"
                className="px-2 py-0.5 rounded-full bg-black/10 dark:bg-white/10 hover:bg-black/15 dark:hover:bg-white/20 text-xs font-black cursor-pointer shrink-0"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. BAĞIMSIZ MÜZİK BARI */}
      {showMusicBar && embedUrl && (
        <div className="p-3 sm:px-4 rounded-2xl border backdrop-blur-md text-xs sm:text-sm font-bold space-y-2.5 animate-pop-in bg-gradient-to-r from-fuchsia-500/12 via-indigo-500/12 to-cyan-500/12 border-fuchsia-400/50 dark:border-fuchsia-400/40 text-zinc-900 dark:text-white">
          {/* ÜST SATIR: Yalnızca Üst Başlık + [▶ Dinle / ⏹ Durdur] + [✕] */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="shrink-0 text-sm">🎵</span>
              <MarqueeText
                text={resolvedMusicHeading}
                className="font-extrabold text-xs sm:text-sm"
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  setMusicOpen((prev) => !prev);
                }}
                aria-expanded={musicOpen}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] sm:text-xs font-extrabold transition cursor-pointer whitespace-nowrap ${
                  musicOpen
                    ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 border-transparent shadow-xs'
                    : 'bg-fuchsia-600/15 hover:bg-fuchsia-600/25 dark:bg-fuchsia-400/20 dark:hover:bg-fuchsia-400/30 border-fuchsia-500/35 text-zinc-900 dark:text-white'
                }`}
              >
                <span>{musicOpen ? '⏹' : '▶️'}</span>
                <span>{musicOpen ? 'Durdur' : 'Dinle'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  sound.select();
                  setMusicOpen(false);
                  onDismissMusic(musicKey);
                }}
                aria-label="Müzik barını kapat"
                title="Müzik barını kapat"
                className="px-2 py-0.5 rounded-full bg-black/10 dark:bg-white/10 hover:bg-black/15 dark:hover:bg-white/20 text-xs font-black cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>
          </div>

          {/* ALT SATIR (OYNATICI AÇIKKEN): Solda kompakt YouTube oynatıcı, sağda Şimdi Çalıyor + Şarkı / Video İsmi */}
          {musicOpen && (
            <div className="pt-2.5 border-t border-black/10 dark:border-white/15 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 min-w-0">
              <div className="w-full sm:w-[180px] h-[102px] sm:h-[96px] rounded-xl overflow-hidden bg-black border border-black/15 dark:border-white/15 shrink-0 shadow-sm">
                <iframe
                  src={embedUrl}
                  title={resolvedTrackTitle}
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen={false}
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="w-full h-full border-0"
                />
              </div>

              <div className="flex flex-col justify-center gap-1 min-w-0 flex-1 py-0.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fuchsia-700 dark:text-fuchsia-300">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-fuchsia-500 dark:bg-fuchsia-400 animate-pulse shrink-0"
                  />
                  <span>Şimdi Çalıyor</span>
                </div>
                <MarqueeText
                  text={resolvedTrackTitle}
                  className="text-xs sm:text-sm font-extrabold text-zinc-900 dark:text-white"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface FloatingBubble extends ReactionEvent {
  leftPct: number;
}

function AmbientBackdrop({
  topClass,
  bottomClass,
  tension = false,
}: {
  topClass: string;
  bottomClass: string;
  tension?: boolean;
}) {
  return (
    <>
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute inset-0 bg-game-grid opacity-90" />
        <div
          className={`absolute -top-32 -left-24 w-[26rem] h-[26rem] sm:w-136 sm:h-[34rem] rounded-full blur-3xl transition-colors duration-700 animate-ambient-drift ${topClass}`}
        />
        <div
          className={`absolute -bottom-36 -right-24 w-[26rem] h-[26rem] sm:w-[34rem] sm:h-[34rem] rounded-full blur-3xl transition-colors duration-700 animate-ambient-drift-reverse ${bottomClass}`}
        />
      </div>

      {tension && (
        <div
          className="fixed inset-0 pointer-events-none z-30 animate-tension-vignette"
          style={{
            boxShadow: 'inset 0 0 90px rgba(244, 63, 94, 0.34)',
          }}
        />
      )}
    </>
  );
}

function PoweredByBadge({
  version,
  updateAvailable,
  onOpenWhatsNew,
}: {
  version: string;
  updateAvailable: boolean;
  onOpenWhatsNew: () => void;
}) {
  return (
    <div className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] right-3 sm:right-4 z-40 flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => {
          sound.select();
          onOpenWhatsNew();
        }}
        title="Sürüm notlarını ve yenilikleri gör"
        className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/90 dark:bg-[#18181b]/90 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 backdrop-blur-md border border-zinc-200 dark:border-zinc-800 hover:border-indigo-400/60 shadow-sm text-[11px] font-mono font-extrabold text-zinc-600 dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition cursor-pointer"
      >
        {updateAvailable && (
          <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
        )}
        <span>v{version}</span>
      </button>
      <div className="px-3 py-1.5 rounded-full bg-white/90 dark:bg-[#18181b]/90 backdrop-blur-md border border-zinc-200 dark:border-zinc-800 shadow-sm text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
        <span className="hidden sm:inline">Powered by </span>
        <a
          href="https://github.com/bllarl/game-hub"
          target="_blank"
          rel="noopener noreferrer"
          className="font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          Bilal Aral
        </a>
      </div>
    </div>
  );
}

function ThemeToggleButton({
  theme,
  onToggle,
  iconOnly = false,
  className = '',
}: {
  theme: ThemeMode;
  onToggle: () => void;
  iconOnly?: boolean;
  className?: string;
}) {
  const isDark = theme === 'dark';
  const hasCustomDisplay = /\b(hidden|flex|inline-flex|block|inline-block|grid)\b/.test(
    className
  );

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Aydınlık temaya geç' : 'Karanlık temaya geç'}
      title={isDark ? 'Aydınlık Tema' : 'Karanlık Tema'}
      className={`group relative ${
        hasCustomDisplay ? '' : 'inline-flex'
      } items-center justify-center gap-2 rounded-full bg-zinc-100/90 dark:bg-[#27272a]/90 hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300/90 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-100 text-xs font-bold shadow-sm bento-press cursor-pointer shrink-0 ${
        iconOnly ? 'w-8 h-8 sm:w-9 sm:h-9' : 'px-3.5 py-1.5'
      } ${className}`}
    >
      <span key={theme} className="text-sm leading-none animate-theme-icon select-none">
        {isDark ? '☀️' : '🌙'}
      </span>
      {!iconOnly && <span className="hidden sm:inline">{isDark ? 'Aydınlık' : 'Karanlık'}</span>}
    </button>
  );
}

function ConfettiOverlay({ active }: { active: boolean }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 42 }, (_, i) => ({
        id: i,
        left: (i * 2.4 + (i % 5) * 3.8) % 98,
        delay: (i % 9) * 0.13,
        duration: 2.2 + (i % 5) * 0.28,
        size: 7 + (i % 4) * 3,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        round: i % 3 === 0,
      })),
    []
  );

  if (!active) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="absolute top-0 animate-confetti-fall"
          style={{
            left: `${p.left}%`,
            width: `${p.size}px`,
            height: `${p.round ? p.size : p.size * 1.6}px`,
            backgroundColor: p.color,
            borderRadius: p.round ? '9999px' : '2px',
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
          }}
        />
      ))}
    </div>
  );
}

function ReactionDock({
  reactions,
  reactionsByCode,
  onReact,
  cooldown,
}: {
  reactions: ReactionConfig[];
  reactionsByCode: Map<string, ReactionConfig>;
  onReact: (emoji: string) => void;
  cooldown: boolean;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const dockRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleOutside = (event: PointerEvent) => {
      if (dockRef.current && !dockRef.current.contains(event.target as Node)) {
        setMobileOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [mobileOpen]);

  if (reactions.length === 0) return null;

  function handleMobilePick(emoji: string) {
    setMobileOpen(false);
    onReact(emoji);
  }

  return (
    <div
      ref={dockRef}
      className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-3 sm:left-4 z-40"
    >
      {/* MASAÜSTÜ: Her zaman açık şık bar */}
      <div className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-full bg-white/90 dark:bg-[#18181b]/90 backdrop-blur-md border border-zinc-200 dark:border-zinc-800 shadow-lg">
        {reactions.map((r) => (
          <button
            key={r.id}
            type="button"
            disabled={cooldown}
            onClick={() => onReact(r.code)}
            title={`${r.label} tepkisi gönder`}
            aria-label={`${r.label} tepkisi gönder`}
            className="w-10 h-10 p-1.5 rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:scale-110 active:scale-95 disabled:opacity-50 transition cursor-pointer select-none shrink-0"
          >
            <ReactionGlyph
              emoji={r.code}
              reactionsByCode={reactionsByCode}
              size="bar"
            />
          </button>
        ))}
      </div>

      {/* MOBİL: Kompakt tek yüzen buton + dışa tıklayınca kapanan açılır menü */}
      <div className="sm:hidden relative flex flex-col items-start gap-2">
        {mobileOpen && (
          <div className="flex items-center gap-1 px-2 py-1.5 max-w-[calc(100vw-1.5rem)] overflow-x-auto no-scrollbar rounded-full bg-white/95 dark:bg-[#18181b]/95 backdrop-blur-md border border-zinc-200 dark:border-zinc-700 shadow-xl animate-pop-in">
            {reactions.map((r) => (
              <button
                key={r.id}
                type="button"
                disabled={cooldown}
                onClick={() => handleMobilePick(r.code)}
                title={`${r.label} tepkisi gönder`}
                aria-label={`${r.label} tepkisi gönder`}
                className="w-10 h-10 p-1.5 rounded-full flex items-center justify-center active:scale-95 disabled:opacity-50 transition select-none shrink-0"
              >
                <ReactionGlyph
                  emoji={r.code}
                  reactionsByCode={reactionsByCode}
                  size="bar"
                />
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            sound.select();
            setMobileOpen((prev) => !prev);
          }}
          aria-label="Tepki gönder"
          className={`w-9 h-9 rounded-full flex items-center justify-center text-base border shadow-md backdrop-blur-md bento-press transition ${
            mobileOpen
              ? 'bg-indigo-600 border-indigo-500 text-white'
              : 'bg-white/90 dark:bg-[#18181b]/90 border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-white'
          }`}
        >
          {mobileOpen ? '✕' : '😊'}
        </button>
      </div>
    </div>
  );
}

export default function App({
  onOpenAdminPanel,
}: {
  onOpenAdminPanel?: () => void;
}) {
  const {
    config: appConfig,
    loaded: configLoaded,
    resolvedGames,
    visibleCategories,
    activeAvatars,
    defaultAvatarEmoji,
    activeReactions,
    allReactionsByCode,
    getResolvedGame,
    buildGameSnapshot,
    getNewestGameIds,
    getMarathonGames,
  } = useAppConfig();
  const adminAuth = useAdminAuth(false);
  const userAuth = useAuth();
  const [entryTab, setEntryTab] = useState<'guest' | 'account'>('guest');
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [friendsModal, setFriendsModal] = useState<{
    open: boolean;
    tab: FriendsModalTab;
  }>({ open: false, tab: 'friends' });
  const [createFriendsOnly, setCreateFriendsOnly] = useState(false);
  const [urlInviteFlag, setUrlInviteFlag] = useState<boolean>(() =>
    isInviteLinkFromUrl()
  );
  const [pendingAddTag, setPendingAddTag] = useState<string | null>(() => {
    const fromUrl = getAddFriendTagFromUrl();
    if (fromUrl) {
      try {
        sessionStorage.setItem('gamehub_pending_add_tag', fromUrl);
      } catch {
        // ignore
      }
      return fromUrl;
    }
    try {
      return sessionStorage.getItem('gamehub_pending_add_tag');
    } catch {
      return null;
    }
  });
  const [pendingAddTarget, setPendingAddTarget] = useState<UserProfile | null>(null);
  const [pendingAddError, setPendingAddError] = useState<string | null>(null);
  const [pendingAddLoading, setPendingAddLoading] = useState(false);
  const [showDraftGames, setShowDraftGames] = useState(false);
  const [comingSoonToast, setComingSoonToast] = useState<string | null>(null);
  const comingSoonToastTimerRef = useRef<number | null>(null);
  const maxRoomPlayers = appConfig.room.maxPlayersPerRoom;
  const marathonGames = useMemo(() => getMarathonGames(), [getMarathonGames]);

  const canStartGameById = (targetGameId: string): boolean => {
    const target = getResolvedGame(targetGameId);
    if (!target) return false;
    if (target.status === 'active') return true;
    if (
      (target.status === 'hidden' || target.status === 'coming_soon') &&
      adminAuth.isAdmin &&
      showDraftGames
    ) {
      return true;
    }
    return false;
  };

  const triggerComingSoonToast = (gameName: string, message?: string) => {
    sound.select();
    const cleanTitle = getDisplayGameTitle(gameName);
    const teaser = (message || '').trim();
    setComingSoonToast(
      teaser && teaser !== 'Çok yakında yayında!'
        ? `🚀 ${cleanTitle}: ${teaser}`
        : `🚀 ${cleanTitle} çok yakında yayında!`
    );
    if (comingSoonToastTimerRef.current) {
      window.clearTimeout(comingSoonToastTimerRef.current);
    }
    comingSoonToastTimerRef.current = window.setTimeout(() => {
      setComingSoonToast(null);
    }, 3200);
  };

  const {
    room,
    roomSyncMeta,
    uid,
    error,
    loading,
    hostMigrationNotice,
    clearHostMigrationNotice,
    createRoom,
    joinRoom,
    leaveRoom,
    kickPlayer,
    sendReaction,
    setPresenceStatus,
    syncPlayerAvatar,
    syncPlayerIdentity,
    setWantsToJoin,
    promoteWaitingSpectators,
    writePlayerSecrets,
    writePlayerSecret,
    clearPlayerSecrets,
    awardGameTrophies,
    startGame,
    updateGameState,
    patchGameState,
    updateRoomStatus,
    openMarathonSetup,
    updateMarathonDraft,
    cancelMarathonSetup,
    startMarathon,
    recordMarathonGameResult,
    advanceMarathonNextGame,
    swapUpcomingMarathonGame,
    skipMarathonGame,
    finishMarathonEarly,
    setMarathonMatchSummary,
    setRoomFriendsOnly,
  } = useRoom({
    maxPlayersPerRoom: maxRoomPlayers,
    hostTimeoutSec: appConfig.room.hostTimeoutSec,
    buildGameSnapshot,
    marathonEligibleGames: marathonGames,
    canStartGame: canStartGameById,
  });

  const {
    currentVersion,
    showWhatsNew,
    openWhatsNew,
    dismissWhatsNew,
    updateAvailable,
    applyUpdate,
  } = useAppUpdate();

  const {
    inVoice,
    isMuted: isVoiceMuted,
    joining: joiningVoice,
    voiceError,
    cgnatWarning,
    audioBlocked,
    speakingUids,
    voicePeersMap,
    activeVoiceCount,
    joinVoice,
    leaveVoice,
    toggleMute: toggleVoiceMute,
    unlockAudio,
    clearVoiceError,
  } = useVoiceChat(room, uid);

  useWakeLock(room?.status === 'PLAYING');
  usePresence(room);

  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [avatar, setAvatar] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_AVATAR_KEY);
      if (saved && saved.trim()) return saved.trim();
      return defaultAvatarEmoji;
    } catch {
      return defaultAvatarEmoji;
    }
  });

  // Canlı yapılandırma yüklendiğinde silinen/gizlenen avatarlar otomatik ilk aktif avatara geçer
  useEffect(() => {
    if (!configLoaded) return;
    const resolved = resolveActiveAvatar(appConfig.avatars, avatar);
    if (resolved !== avatar) {
      setAvatar(resolved);
    }
  }, [configLoaded, appConfig.avatars, avatar]);

  // Odadaki mevcut oyuncunun avatarı canlı listeden silindiyse güvenli fallback ile Firestore'da güncelle
  const myRoomAvatar = uid
    ? room?.players?.[uid]?.avatar || room?.spectators?.[uid]?.avatar || null
    : null;
  useEffect(() => {
    if (!configLoaded || !room || !uid || !myRoomAvatar) return;
    const resolved = resolveActiveAvatar(appConfig.avatars, myRoomAvatar);
    if (resolved !== myRoomAvatar) {
      void syncPlayerAvatar(resolved);
    }
  }, [configLoaded, room?.roomCode, uid, myRoomAvatar, appConfig.avatars]);

  const resolveDisplayAvatar = (raw?: string | null): string => {
    if (!configLoaded) return raw || defaultAvatarEmoji;
    return resolveActiveAvatar(appConfig.avatars, raw || null);
  };
  const [joinCode, setJoinCode] = useState<string>(() => getRoomCodeFromUrl() || '');
  const [copied, setCopied] = useState(false);
  const [feedbackModal, setFeedbackModal] = useState<{
    open: boolean;
    initialType: FeedbackType;
    initialGameId?: string;
  }>({ open: false, initialType: 'bug' });
  const [feedbackToast, setFeedbackToast] = useState<{
    id: number;
    message: string;
  } | null>(null);
  const [notifModalOpen, setNotifModalOpen] = useState(false);
  const [reactionCooldown, setReactionCooldown] = useState(false);
  const [bubbles, setBubbles] = useState<FloatingBubble[]>([]);
  const [showConfetti, setShowConfetti] = useState(false);
  const [lobbyNowMs, setLobbyNowMs] = useState(() => syncedNow());
  const [marathonRetryTick, setMarathonRetryTick] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<'all' | GameCategory>('all');
  const [groupFitOnly, setGroupFitOnly] = useState(false);
  const [showcaseView, setShowcaseView] = useState<ShowcaseViewMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SHOWCASE_VIEW_KEY);
      return saved === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [dismissedAnnouncementKey, setDismissedAnnouncementKey] = useState('');
  const [dismissedMusicKey, setDismissedMusicKey] = useState('');

  const seenReactionIdsRef = useRef<Set<string>>(new Set());
  const reactionInitializedRef = useRef<boolean>(false);
  const prevFinishedRef = useRef<boolean>(false);
  const trophyAwardedRef = useRef<string>('');
  const marathonCommitRef = useRef<string>('');
  const summaryRequestedRef = useRef<string>('');
  const activeSummaryKeyRef = useRef<string>('');
  const prevMarathonFinishedRef = useRef<boolean>(false);
  const prevRoomCodeRef = useRef<string | null>(null);
  const knownPlayerIdsRef = useRef<Set<string>>(new Set());
  const hydratedCloudSyncForUidRef = useRef<string | null>(null);

  // Kayıtlı hesap aktif olduğunda profil adı, avatarı ve bulut temasını senkronla
  useEffect(() => {
    if (!userAuth.isRegistered || !userAuth.profile) {
      hydratedCloudSyncForUidRef.current = null;
      return;
    }
    setPlayerName(userAuth.profile.displayName);
    const resolvedProfAvatar = resolveActiveAvatar(
      appConfig.avatars,
      userAuth.profile.avatarId
    );
    setAvatar(resolvedProfAvatar);
  }, [
    userAuth.isRegistered,
    userAuth.profile?.uid,
    userAuth.profile?.displayName,
    userAuth.profile?.avatarId,
    appConfig.avatars,
  ]);

  useEffect(() => {
    if (!userAuth.isRegistered || !userAuth.profile || !userAuth.privateSync) return;
    if (hydratedCloudSyncForUidRef.current === userAuth.profile.uid) return;
    hydratedCloudSyncForUidRef.current = userAuth.profile.uid;
    if (
      userAuth.privateSync.theme === 'dark' ||
      userAuth.privateSync.theme === 'light'
    ) {
      setTheme(userAuth.privateSync.theme);
    }
    if (userAuth.privateSync.preferredAvatarId) {
      const resolvedCloudAvatar = resolveActiveAvatar(
        appConfig.avatars,
        userAuth.privateSync.preferredAvatarId
      );
      setAvatar(resolvedCloudAvatar);
    }
  }, [
    userAuth.isRegistered,
    userAuth.profile?.uid,
    userAuth.privateSync?.theme,
    userAuth.privateSync?.preferredAvatarId,
    appConfig.avatars,
  ]);

  useEffect(() => {
    return () => {
      if (comingSoonToastTimerRef.current) {
        window.clearTimeout(comingSoonToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const effectiveDisplayName =
    userAuth.isRegistered && userAuth.profile
      ? userAuth.profile.displayName
      : playerName;
  const effectiveAvatar =
    userAuth.isRegistered && userAuth.profile
      ? resolveDisplayAvatar(userAuth.profile.avatarId)
      : avatar;

  const push = usePushNotifications({
    playerName: effectiveDisplayName,
    isAdminDevice: adminAuth.isAdmin,
    isRegistered: userAuth.isRegistered,
  });

  const getGameDisplayName = (gameId: string): string => {
    if (!gameId) return 'Lobi';
    const resolved = getResolvedGame(gameId);
    return resolved ? getDisplayGameTitle(resolved.name) : 'Oyun';
  };

  async function handleDirectJoinRoom(targetCode: string): Promise<boolean> {
    const cleanCode = targetCode.trim().toUpperCase();
    if (cleanCode.length !== 4) return false;
    if (room && room.roomCode === cleanCode) return true;

    if (inVoice) {
      await leaveVoice();
    }
    if (room) {
      await leaveRoom();
    }

    const identity =
      userAuth.isRegistered && userAuth.profile
        ? { isRegistered: true, fullTag: userAuth.profile.fullTag }
        : { isRegistered: false };

    const nameToUse =
      effectiveDisplayName.trim() || userAuth.profile?.displayName || 'Oyuncu';
    setJoinCode(cleanCode);
    return joinRoom(cleanCode, nameToUse, effectiveAvatar, identity);
  }

  const friends = useFriends({
    room,
    onAutoJoinRoom: handleDirectJoinRoom,
  });

  function clearPendingAddFlow() {
    setPendingAddTag(null);
    setPendingAddTarget(null);
    setPendingAddError(null);
    setPendingAddLoading(false);
    clearUrlQueryParams(['add']);
    try {
      sessionStorage.removeItem('gamehub_pending_add_tag');
    } catch {
      // ignore
    }
  }

  // `/?social=requests` linkinden veya bildirimden gelindiğinde Arkadaşlar modalını İstekler sekmesinde aç
  useEffect(() => {
    if (!userAuth.isRegistered || !userAuth.profile) return;
    const socialParam = getSocialTabFromUrl();
    if (socialParam === 'requests' || socialParam === 'friends' || socialParam === 'add') {
      setFriendsModal({ open: true, tab: socialParam });
      clearUrlQueryParams(['social']);
    }
  }, [userAuth.isRegistered, userAuth.profile?.uid]);

  // `/?add=isim-5454` arkadaş linkini kayıtlı kullanıcıda tek okumada çöz
  useEffect(() => {
    if (!pendingAddTag || !userAuth.isRegistered || !userAuth.profile) return;
    let cancelled = false;
    setPendingAddLoading(true);
    setPendingAddError(null);
    setPendingAddTarget(null);

    void friends.lookupUserByTag(pendingAddTag).then((res) => {
      if (cancelled) return;
      setPendingAddLoading(false);
      if (res.user) {
        setPendingAddTarget(res.user);
      } else {
        setPendingAddError(res.error || 'Oyuncu bulunamadı.');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [pendingAddTag, userAuth.isRegistered, userAuth.profile?.uid, friends.lookupUserByTag]);

  // Service Worker bildirim tıklamasında açık PWA penceresinde yönlendirme mesajını yakala
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | undefined;
      if (!data || data.type !== 'PUSH_NAVIGATE' || typeof data.url !== 'string') return;
      try {
        const parsed = new URL(data.url, window.location.origin);
        const social = parsed.searchParams.get('social');
        if (
          userAuth.isRegistered &&
          (social === 'requests' || social === 'friends' || social === 'add')
        ) {
          setFriendsModal({ open: true, tab: social });
        }
        const targetRoom = parsed.searchParams.get('room')?.trim().toUpperCase();
        const isInv = parsed.searchParams.get('invite') === '1';
        if (targetRoom && targetRoom.length === 4) {
          setJoinCode(targetRoom);
          setUrlInviteFlag(isInv);
          if (isInv && userAuth.isRegistered && userAuth.profile) {
            void handleDirectJoinRoom(targetRoom);
          }
        }
      } catch {
        // ignore invalid url
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, [userAuth.isRegistered, userAuth.profile?.uid, room?.roomCode]);

  const getFriendQuickAddState = (targetUid: string): 'add' | 'pending' | 'none' => {
    if (!userAuth.isRegistered || !userAuth.profile || !uid) return 'none';
    if (!targetUid || targetUid === uid) return 'none';
    const roomPlayer = room?.players?.[targetUid] || room?.spectators?.[targetUid];
    if (!roomPlayer?.isRegistered) return 'none';
    const rel = friends.relationByUid[targetUid];
    if (rel?.status === 'accepted' || rel?.status === 'blocked') return 'none';
    if (rel?.status === 'pending') return 'pending';
    return 'add';
  };

  const handleQuickAddFriend = (targetUid: string) => {
    void friends.sendFriendRequest(targetUid).then((res) => {
      if (res.ok) {
        sound.correct(1);
      } else {
        sound.wrong();
        showFeedbackToast(`⚠️ ${res.message}`);
      }
    });
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_NAME_KEY, playerName);
    } catch {
      // ignore
    }
  }, [playerName]);

  // Cihaz zaten push bildirimine aboneyse isim, UID ve kayıtlı durumunu sessizce güncelle
  useEffect(() => {
    if (!push.isSubscribed) return;
    const roomPlayerName =
      (uid && (room?.players?.[uid]?.name || room?.spectators?.[uid]?.name)) ||
      effectiveDisplayName;
    const timer = setTimeout(() => {
      void syncPushSubscriptionMeta({
        playerName: roomPlayerName,
        isAdminDevice: adminAuth.isAdmin,
        isRegistered: userAuth.isRegistered,
      });
    }, 900);
    return () => clearTimeout(timer);
  }, [
    push.isSubscribed,
    effectiveDisplayName,
    room?.roomCode,
    uid,
    adminAuth.isAdmin,
    userAuth.isRegistered,
  ]);

  useEffect(() => {
    if (!configLoaded) return;
    try {
      localStorage.setItem(STORAGE_AVATAR_KEY, avatar);
    } catch {
      // ignore
    }
  }, [avatar, configLoaded]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SHOWCASE_VIEW_KEY, showcaseView);
    } catch {
      // ignore
    }
  }, [showcaseView]);

  useEffect(() => {
    if (!room || room.status !== 'LOBBY') return;
    setLobbyNowMs(syncedNow());
    const interval = setInterval(() => setLobbyNowMs(syncedNow()), 5000);
    return () => clearInterval(interval);
  }, [room?.status]);

  useEffect(() => {
    if (hostMigrationNotice) {
      sound.select();
    }
  }, [hostMigrationNotice]);

  // --- YENİ OYUNCU KATILINCA KARŞILAMA SESİ ---
  useEffect(() => {
    if (!room) {
      prevRoomCodeRef.current = null;
      knownPlayerIdsRef.current.clear();
      return;
    }

    const currentIds = Object.keys(room.players || {});

    if (prevRoomCodeRef.current !== room.roomCode) {
      prevRoomCodeRef.current = room.roomCode;
      knownPlayerIdsRef.current = new Set(currentIds);
      return;
    }

    const someoneNewJoined = currentIds.some(
      (id) => id !== uid && !knownPlayerIdsRef.current.has(id)
    );
    if (someoneNewJoined) {
      sound.playerJoin();
    }
    knownPlayerIdsRef.current = new Set(currentIds);
  }, [room?.roomCode, room?.players, uid]);

  // --- ANLIK TEPKİ BALONLARINI DİNLE ---
  useEffect(() => {
    if (!room) {
      seenReactionIdsRef.current.clear();
      reactionInitializedRef.current = false;
      setBubbles([]);
      return;
    }

    const reactions = Object.values(room.reactions || {});

    if (!reactionInitializedRef.current) {
      reactions.forEach((r) => seenReactionIdsRef.current.add(r.id));
      reactionInitializedRef.current = true;
      return;
    }

    const fresh = reactions.filter((r) => !seenReactionIdsRef.current.has(r.id));
    if (fresh.length === 0) return;

    const otherFresh = fresh.filter((r) => r.senderUid !== uid);
    if (otherFresh.length > 0) {
      const latestOther = otherFresh[otherFresh.length - 1];
      const meta = allReactionsByCode.get(latestOther.emoji);
      playReactionSound(meta?.sound);
    }

    fresh.forEach((r) => {
      seenReactionIdsRef.current.add(r.id);
      const bubble: FloatingBubble = {
        ...r,
        leftPct: 22 + Math.floor(Math.random() * 56),
      };
      setBubbles((prev) => [...prev.slice(-10), bubble]);
      setTimeout(() => {
        setBubbles((prev) => prev.filter((item) => item.id !== r.id));
      }, 2700);
    });
  }, [room?.roomCode, room?.reactions, uid]);

  // --- OYUN SONU KONFETİSİ + OTOMATİK KUPA (🏆) & SERİ ÖDÜLLENDİRME ---
  const gs = (room?.gameState || {}) as {
    phase?: string;
    briefingPassed?: boolean;
    readyPlayers?: Record<string, boolean>;
    scores?: Record<string, number>;
    outcome?: GameOutcome;
    tiedPlayerIds?: string[];
    trophyAwarded?: boolean;
    matchSummary?: MatchSummaryState;
    technicianUid?: string;
    expertAssignments?: Record<string, unknown>;
  };

  const configuredSummaryTone = appConfig.room.matchSummaryTone;

  const marathon = room?.marathon;
  const isMarathonSetup = Boolean(room?.status === 'LOBBY' && marathon?.status === 'SETUP');
  const isMarathonActive = Boolean(marathon?.status === 'ACTIVE');
  const isMarathonScoring = Boolean(room?.status === 'SCORING' && marathon?.status === 'ACTIVE');
  const isMarathonFinished = Boolean(room?.status === 'FINISHED' && marathon?.status === 'FINISHED');

  const isFinished = Boolean(room?.status === 'PLAYING' && gs.phase === 'finished');
  const isTensionActive = Boolean(
    room?.status === 'PLAYING' &&
      !isFinished &&
      Array.isArray(gs.tiedPlayerIds) &&
      gs.tiedPlayerIds.length > 0
  );

  const rawActiveGame = room?.status === 'PLAYING' ? getResolvedGame(room.gameId) : undefined;
  const isActiveGameHiddenForUser = Boolean(
    rawActiveGame &&
      (rawActiveGame.status === 'hidden' || rawActiveGame.status === 'coming_soon') &&
      !(adminAuth.isAdmin && showDraftGames)
  );
  const activeGame = isActiveGameHiddenForUser ? undefined : rawActiveGame;
  const newestGameIds = useMemo(() => getNewestGameIds(), [getNewestGameIds]);

  const handleSafeStartGame = (targetGameId: string) => {
    const target = getResolvedGame(targetGameId);
    if (!target || target.status === 'maintenance') return;
    if (target.status === 'coming_soon' && !(adminAuth.isAdmin && showDraftGames)) {
      triggerComingSoonToast(target.name, target.comingSoonMessage);
      return;
    }
    if (target.status === 'hidden' && !(adminAuth.isAdmin && showDraftGames)) return;
    sound.swoosh();
    void startGame(targetGameId);
  };

  useEffect(() => {
    if (!room) {
      prevFinishedRef.current = false;
      trophyAwardedRef.current = '';
      marathonCommitRef.current = '';
      setShowConfetti(false);
      return;
    }

    if (isFinished && !prevFinishedRef.current) {
      prevFinishedRef.current = true;
      const isCoopDefeat =
        gs.outcome?.outcomeType === 'coop' &&
        (gs.outcome.winnerUids?.length || 0) === 0;

      if (!isMarathonActive && !isCoopDefeat) {
        setShowConfetti(true);
        sound.confetti();
        const timer = setTimeout(() => setShowConfetti(false), 3500);
        return () => clearTimeout(timer);
      }
    }

    if (!isFinished) {
      prevFinishedRef.current = false;
    }
  }, [isFinished, isMarathonActive, room?.roomCode]);

  const resolvedSingleOutcome = useMemo<GameOutcome | null>(() => {
    if (!room || !isFinished || isMarathonActive) return null;
    if (
      gs.outcome &&
      (gs.outcome.outcomeType === 'ranked' ||
        gs.outcome.outcomeType === 'faction' ||
        gs.outcome.outcomeType === 'coop') &&
      Array.isArray(gs.outcome.winnerUids)
    ) {
      return gs.outcome;
    }
    if (!gs.scores) return null;
    const activeIds = Object.keys(room.players || {});
    const scored = activeIds.map((id) => ({
      id,
      pts: Number(gs.scores?.[id] || 0),
    }));
    const maxPts = Math.max(0, ...scored.map((s) => s.pts));
    const winnerUids =
      maxPts > 0 ? scored.filter((s) => s.pts === maxPts).map((s) => s.id) : [];
    return {
      outcomeType: activeGame?.resultMode || 'ranked',
      winnerUids,
      scores: gs.scores,
    };
  }, [
    room?.players,
    isFinished,
    isMarathonActive,
    gs.outcome,
    gs.scores,
    activeGame?.resultMode,
  ]);

  // Tekli oyun sonunda kupa + galibiyet serisi ödüllendirme (host devrine ve faction/coop çoklu kazanana dayanıklı)
  useEffect(() => {
    if (
      !room ||
      !uid ||
      !isFinished ||
      isMarathonActive ||
      room.hostId !== uid ||
      gs.trophyAwarded ||
      !resolvedSingleOutcome
    ) {
      return;
    }

    const matchKey = `${room.roomCode}-${room.gameId}-${resolvedSingleOutcome.outcomeType}-${[
      ...resolvedSingleOutcome.winnerUids,
    ]
      .sort()
      .join(',')}-${JSON.stringify(resolvedSingleOutcome.scores || {})}`;
    if (trophyAwardedRef.current === matchKey) return;
    trophyAwardedRef.current = matchKey;

    const shouldAward =
      resolvedSingleOutcome.outcomeType === 'coop' ||
      resolvedSingleOutcome.outcomeType === 'faction' ||
      resolvedSingleOutcome.winnerUids.length > 0;

    if (shouldAward) {
      awardGameTrophies(resolvedSingleOutcome.winnerUids, resolvedSingleOutcome).catch(
        () => {
          trophyAwardedRef.current = '';
        }
      );
    }
  }, [
    isFinished,
    isMarathonActive,
    room?.roomCode,
    room?.gameId,
    room?.hostId,
    uid,
    gs.trophyAwarded,
    resolvedSingleOutcome,
  ]);

  // --- PARTİ MARATONU: OYUN BİTİŞİNİ DIŞ KATMAN SEVİYESİNDE YAKALA & ARA TABLOYA/PODYUMA GEÇİR ---
  // Otomatik host devrinde yeni host yetkiyi devraldığı anda da tetiklenir (transaction idempotent).
  useEffect(() => {
    if (
      !room ||
      !uid ||
      !isMarathonActive ||
      !marathon ||
      !isFinished ||
      !activeGame ||
      room.hostId !== uid
    ) {
      return;
    }

    const alreadyRecorded = (marathon.results || []).some(
      (r) => r.legIndex === marathon.currentIndex
    );
    if (alreadyRecorded) return;

    const commitKey = `${marathon.id}-${marathon.currentIndex}-${uid}`;
    if (marathonCommitRef.current === commitKey) return;
    marathonCommitRef.current = commitKey;

    recordMarathonGameResult(
      marathon.currentIndex,
      room.gameId,
      activeGame.name,
      gs.scores || {}
    ).catch((err) => {
      console.error('recordMarathonGameResult error:', err);
      marathonCommitRef.current = '';
      setTimeout(() => setMarathonRetryTick((t) => t + 1), 1500);
    });
  }, [
    room?.roomCode,
    room?.status,
    room?.hostId,
    room?.gameId,
    uid,
    isMarathonActive,
    marathon?.id,
    marathon?.currentIndex,
    marathon?.results?.length,
    isFinished,
    activeGame?.name,
    marathonRetryTick,
  ]);

  // --- PARTİ MARATONU FİNAL PODYUMU KONFETİSİ ---
  useEffect(() => {
    if (isMarathonFinished && !prevMarathonFinishedRef.current) {
      prevMarathonFinishedRef.current = true;
      setShowConfetti(true);
      sound.confetti();
      const timer = setTimeout(() => setShowConfetti(false), 4500);
      return () => clearTimeout(timer);
    }
    if (!isMarathonFinished) {
      prevMarathonFinishedRef.current = false;
    }
  }, [isMarathonFinished]);

  // --- HAKEM MAÇ ÖZETİ & MİNİ ÜNVANLAR (TEKLİ OYUN + MARATON FİNALİ) ---
  const singleMatchKey = useMemo(() => {
    if (!room || !isFinished || isMarathonActive || !activeGame) return '';
    const scoreSource = resolvedSingleOutcome?.scores || gs.scores || {};
    const scoreEntries = Object.keys(room.players || {})
      .sort()
      .map((id) => `${id}:${Number(scoreSource[id] || 0)}`)
      .join(',');
    const outcomePart = resolvedSingleOutcome
      ? `${resolvedSingleOutcome.outcomeType}:${[...resolvedSingleOutcome.winnerUids]
          .sort()
          .join(',')}:${resolvedSingleOutcome.summaryLabel || ''}`
      : '';
    return `single:${room.roomCode}:${room.gameId}:${outcomePart}:${scoreEntries}`;
  }, [
    room?.roomCode,
    room?.gameId,
    room?.players,
    isFinished,
    isMarathonActive,
    activeGame?.id,
    gs.scores,
    resolvedSingleOutcome,
  ]);

  const marathonMatchKey = useMemo(() => {
    if (!room || !isMarathonFinished || !marathon) return '';
    return `marathon:${room.roomCode}:${marathon.id}:${marathon.finishedAt || 0}`;
  }, [room?.roomCode, isMarathonFinished, marathon?.id, marathon?.finishedAt]);

  const currentMatchSummaryKey = isMarathonFinished
    ? marathonMatchKey
    : singleMatchKey;

  useEffect(() => {
    activeSummaryKeyRef.current = currentMatchSummaryKey;
  }, [currentMatchSummaryKey]);

  async function runMatchSummaryGeneration(force = false) {
    if (!room || !uid || room.hostId !== uid) return;
    if (!currentMatchSummaryKey) return;

    const targetMode: 'marathon' | 'single' = isMarathonFinished
      ? 'marathon'
      : 'single';
    const existing =
      targetMode === 'marathon' ? marathon?.matchSummary : gs.matchSummary;

    if (!force && existing && existing.matchKey === currentMatchSummaryKey) {
      if (existing.status === 'ready') return;
      if (
        existing.status === 'loading' &&
        Date.now() - (existing.generatedAt || 0) < 13000
      ) {
        return;
      }
    }

    const requestToken = `${currentMatchSummaryKey}:${force ? Date.now() : 'auto'}`;
    if (!force && summaryRequestedRef.current === requestToken) return;
    summaryRequestedRef.current = requestToken;

    const selectedPersona = resolveEffectiveSummaryPersona(configuredSummaryTone);
    const loadingPayload: MatchSummaryState = {
      matchKey: currentMatchSummaryKey,
      status: 'loading',
      persona: selectedPersona,
      commentary: '',
      titles: [],
      generatedAt: Date.now(),
    };

    try {
      if (targetMode === 'marathon') {
        if (!marathon) return;
        await setMarathonMatchSummary(loadingPayload);
        const facts = buildMarathonMatchFacts({
          marathon,
          playersMap: room.players || {},
          persona: selectedPersona,
        });
        const generated = await fetchMatchSummary(facts, currentMatchSummaryKey);
        if (activeSummaryKeyRef.current !== currentMatchSummaryKey) return;
        await setMarathonMatchSummary(generated);
      } else {
        if (!activeGame) return;
        await patchGameState('matchSummary', loadingPayload);
        const facts = buildSingleGameMatchFacts({
          game: activeGame,
          players: Object.values(room.players || {}),
          gameState: room.gameState || {},
          persona: selectedPersona,
        });
        const generated = await fetchMatchSummary(facts, currentMatchSummaryKey);
        if (activeSummaryKeyRef.current !== currentMatchSummaryKey) return;
        await patchGameState('matchSummary', generated);
      }
    } catch (err) {
      console.warn('Match summary write skipped:', err);
      summaryRequestedRef.current = '';
    }
  }

  useEffect(() => {
    if (!appConfig.features.matchSummaryEnabled) return;
    if (!room || !uid || room.hostId !== uid) return;
    if (!currentMatchSummaryKey) {
      summaryRequestedRef.current = '';
      return;
    }

    const existing = isMarathonFinished
      ? marathon?.matchSummary
      : gs.matchSummary;

    if (existing && existing.matchKey === currentMatchSummaryKey) {
      if (existing.status === 'ready') return;
      const elapsedMs = Date.now() - (existing.generatedAt || 0);
      if (existing.status === 'loading' && elapsedMs < 13000) {
        const retryTimer = setTimeout(() => {
          void runMatchSummaryGeneration(false);
        }, 13000 - elapsedMs + 250);
        return () => clearTimeout(retryTimer);
      }
    }

    void runMatchSummaryGeneration(false);
  }, [
    room?.roomCode,
    room?.hostId,
    uid,
    currentMatchSummaryKey,
    isMarathonFinished,
    marathon?.matchSummary?.matchKey,
    marathon?.matchSummary?.status,
    gs.matchSummary?.matchKey,
    gs.matchSummary?.status,
  ]);

  function handleToggleTheme() {
    sound.select();
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      if (userAuth.isRegistered) {
        void userAuth.syncPreferencesToCloud({ theme: next });
      }
      return next;
    });
  }

  async function handleAccountLogout() {
    if (inVoice) {
      await leaveVoice();
    }
    if (room) {
      await leaveRoom();
    }
    await userAuth.logoutToGuest();
  }

  const profileMenuSummary =
    userAuth.isRegistered && userAuth.profile
      ? {
          avatar: resolveDisplayAvatar(userAuth.profile.avatarId),
          displayName: userAuth.profile.displayName,
          fullTag: userAuth.profile.fullTag,
        }
      : null;

  function getInviteUrl(code: string): string {
    return `${window.location.origin}${window.location.pathname}?room=${code}&invite=1`;
  }

  function handleCopyInvite(code: string) {
    const inviteUrl = getInviteUrl(code);
    navigator.clipboard?.writeText(inviteUrl);
    sound.select();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleShareInvite(code: string) {
    const inviteUrl = getInviteUrl(code);
    const shareText = `🎮 Game Hub odama katıl! Kod: ${code}`;
    sound.select();

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Game Hub Daveti',
          text: shareText,
          url: inviteUrl,
        });
        return;
      } catch {
        return;
      }
    }

    const waUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${inviteUrl}`)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  }

  async function handleSendReaction(emoji: string) {
    if (reactionCooldown) return;
    setReactionCooldown(true);
    const meta = allReactionsByCode.get(emoji);
    playReactionSound(meta?.sound);
    try {
      await sendReaction(emoji);
    } finally {
      setTimeout(() => setReactionCooldown(false), 700);
    }
  }

  const activeAmbient =
    isMarathonScoring || isMarathonFinished
      ? {
          ...getGameMeta(undefined),
          ambientTop: 'bg-amber-400/25 dark:bg-amber-500/20',
          ambientBottom: 'bg-indigo-400/20 dark:bg-orange-500/20',
        }
      : getGameMeta(activeGame);

  function openFeedbackModal(options?: FeedbackOpenOptions) {
    if (!appConfig.features.gameIdeasEnabled) return;
    const defaultGameId =
      options?.initialGameId ??
      (room?.status === 'PLAYING' && room.gameId
        ? room.gameId
        : isMarathonFinished || isMarathonScoring
        ? 'marathon'
        : 'general');
    setFeedbackModal({
      open: true,
      initialType: options?.initialType ?? 'bug',
      initialGameId: defaultGameId,
    });
  }

  function showFeedbackToast(message: string) {
    const id = Date.now();
    setFeedbackToast({ id, message });
    setTimeout(() => {
      setFeedbackToast((prev) => (prev?.id === id ? null : prev));
    }, 4000);
  }

  const feedbackLocation: FeedbackLocation =
    !room || !uid
      ? 'home'
      : room.status === 'LOBBY'
      ? 'lobby'
      : isMarathonFinished || isFinished
      ? 'finished'
      : 'playing';

  const feedbackGamePhase = (() => {
    if (!room) return undefined;
    if (isMarathonFinished) return 'marathon_finished';
    if (isMarathonScoring) return 'marathon_scoring';
    if (room.status === 'PLAYING' && activeGame && !gs.phase && !gs.briefingPassed) {
      return 'briefing';
    }
    if (typeof gs.phase === 'string' && gs.phase) return gs.phase;
    return room.status.toLowerCase();
  })();

  const feedbackPlayerRole = (() => {
    if (!room || !uid) return 'guest';
    const isSpecNow = Boolean(room.spectators?.[uid] && !room.players?.[uid]);
    const baseRole = isSpecNow ? 'spectator' : room.hostId === uid ? 'host' : 'player';
    if (room.gameId === 'operation-zero' && room.status === 'PLAYING') {
      if (gs.technicianUid === uid) return `${baseRole}+technician`;
      if (gs.expertAssignments && uid in gs.expertAssignments) {
        return `${baseRole}+expert`;
      }
    }
    return baseRole;
  })();

  const feedbackAutoContext: FeedbackModalContextInput = {
    appVersion: currentVersion,
    location: feedbackLocation,
    roomCode: room?.roomCode || undefined,
    activeGameId:
      room?.status === 'PLAYING' && room.gameId
        ? room.gameId
        : isMarathonFinished || isMarathonScoring
        ? 'marathon'
        : undefined,
    gamePhase: feedbackGamePhase,
    playerRole: feedbackPlayerRole,
    senderName:
      (room &&
        uid &&
        (room.players?.[uid]?.name || room.spectators?.[uid]?.name)) ||
      playerName.trim() ||
      'Oyuncu',
    senderUid: uid || undefined,
  };

  // Hem giriş ekranında hem oda ekranında çalışan sürüm bildirimi, Yenilikler ve Geri Bildirim modalları
  const updateOverlays = (
    <>
      {updateAvailable && (
        <div className="fixed top-[calc(0.75rem+env(safe-area-inset-top))] inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-50 mx-auto max-w-md flex items-center justify-between gap-2.5 rounded-2xl sm:rounded-full border border-indigo-400/50 bg-zinc-900/95 px-3.5 sm:px-4 py-2 text-xs sm:text-sm text-white shadow-xl backdrop-blur-md">
          <span className="min-w-0 font-semibold leading-snug">
            Yeni Game Hub sürümü hazır!
          </span>
          <button
            type="button"
            onClick={applyUpdate}
            className="shrink-0 whitespace-nowrap rounded-full bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-400 transition cursor-pointer"
          >
            Güncelle
          </button>
        </div>
      )}

      {feedbackToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-[110] max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs sm:text-sm font-extrabold shadow-2xl border border-emerald-400/50 animate-pop-in text-center"
        >
          {feedbackToast.message}
        </div>
      )}

      {showWhatsNew && (
        <WhatsNewModal
          onClose={dismissWhatsNew}
          notifPermission={
            push.isSubscribed
              ? 'granted'
              : push.status === 'denied'
              ? 'denied'
              : push.status === 'unsubscribed'
              ? 'default'
              : 'unsupported'
          }
          onRequestNotifications={async () => {
            await push.subscribe();
          }}
        />
      )}

      <PushNotificationModal
        open={notifModalOpen}
        onClose={() => setNotifModalOpen(false)}
        status={push.status}
        busy={push.busy}
        errorMessage={push.errorMessage}
        onSubscribe={push.subscribe}
        onUnsubscribe={push.unsubscribe}
      />

      {appConfig.features.gameIdeasEnabled && (
        <FeedbackModal
          open={feedbackModal.open}
          onClose={() =>
            setFeedbackModal((prev) => ({ ...prev, open: false }))
          }
          initialType={feedbackModal.initialType}
          initialGameId={feedbackModal.initialGameId}
          autoContext={feedbackAutoContext}
          onSubmitted={showFeedbackToast}
        />
      )}

      {userAuth.isRegistered && userAuth.profile && (
        <ProfileModal
          open={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
          activeAvatars={activeAvatars}
          inActiveRoom={Boolean(room)}
          onProfileSaved={async (updated) => {
            setPlayerName(updated.displayName);
            setAvatar(updated.avatarId);
            if (room) {
              await syncPlayerIdentity({
                name: updated.displayName,
                avatar: updated.avatarId,
                isRegistered: true,
                fullTag: updated.fullTag,
              });
            }
          }}
          onConfirmLogout={handleAccountLogout}
        />
      )}

      {userAuth.isRegistered && userAuth.profile && (
        <FriendsModal
          open={friendsModal.open}
          initialTab={friendsModal.tab}
          onClose={() => setFriendsModal((prev) => ({ ...prev, open: false }))}
          myProfile={userAuth.profile}
          currentRoom={room}
          nowTick={friends.nowTick}
          resolveAvatar={resolveDisplayAvatar}
          getGameName={getGameDisplayName}
          acceptedFriends={friends.acceptedFriends}
          incomingFriendRequests={friends.incomingFriendRequests}
          outgoingFriendRequests={friends.outgoingFriendRequests}
          blockedUsers={friends.blockedUsers}
          incomingRoomInvites={friends.incomingRoomInvites}
          relationByUid={friends.relationByUid}
          getInviteCooldownSeconds={friends.getInviteCooldownSeconds}
          onLookupByTag={friends.lookupUserByTag}
          onSendFriendRequest={friends.sendFriendRequest}
          onAcceptFriendRequest={friends.acceptFriendRequest}
          onDeclineOrCancelFriendRequest={friends.declineOrCancelFriendRequest}
          onRemoveFriend={friends.removeFriend}
          onBlockUser={friends.blockUser}
          onUnblockUser={friends.unblockUser}
          onSendRoomInvite={friends.sendRoomInvite}
          onAcceptRoomInvite={friends.acceptRoomInvite}
          onDeclineRoomInvite={friends.declineRoomInvite}
          onDirectJoinRoom={async (code) => {
            await handleDirectJoinRoom(code);
          }}
          onRequestJoinLobby={friends.requestJoinFriendLobby}
        />
      )}

      {/* CANLI SOSYAL BİLDİRİM KARTLARI (ODA DAVETİ / HOST KATILIM İSTEĞİ / BEKLEME DURUMU / BİLDİRİM) */}
      {(friends.visibleToastInvites.length > 0 ||
        friends.incomingJoinRequests.length > 0 ||
        friends.pendingJoinRequest ||
        friends.notice) && (
        <div className="fixed top-[calc(0.75rem+env(safe-area-inset-top))] inset-x-3 sm:inset-x-auto sm:right-4 z-[95] flex flex-col gap-2 w-auto sm:w-[360px] max-w-[calc(100vw-1.5rem)] pointer-events-none">
          {/* Bekleyen Lobi Katılım İsteği (İsteyen Taraf) */}
          {friends.pendingJoinRequest && (
            <div className="pointer-events-auto p-3.5 rounded-2xl bg-zinc-900/95 text-white border border-indigo-400/50 shadow-2xl backdrop-blur-md flex items-center justify-between gap-2.5 animate-fade-in-up">
              <div className="min-w-0">
                <div className="text-xs font-extrabold truncate">
                  ⏳ {friends.pendingJoinRequest.hostName} onayı bekleniyor...
                </div>
                <div className="text-[11px] text-zinc-300 font-mono">
                  Oda: {friends.pendingJoinRequest.roomCode}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  void friends.cancelPendingJoinRequest();
                }}
                className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-[11px] font-extrabold shrink-0 cursor-pointer"
              >
                İptal
              </button>
            </div>
          )}

          {/* Gelen Lobi Katılım İstekleri (Host'a) */}
          {friends.incomingJoinRequests.slice(0, 2).map((req) => (
            <div
              key={req.uid}
              className="pointer-events-auto p-3.5 rounded-2xl bg-white/95 dark:bg-zinc-900/95 text-zinc-900 dark:text-white border border-emerald-400/60 shadow-2xl backdrop-blur-md space-y-2.5 animate-fade-in-up"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-lg shrink-0">
                  {resolveDisplayAvatar(req.avatarId)}
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-black truncate">
                    🚪 {req.displayName}{' '}
                    {req.fullTag && (
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        ({req.fullTag})
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300">
                    odana katılmak istiyor
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    sound.correct(1);
                    void friends.approveJoinRequest(req);
                  }}
                  className="flex-1 py-1.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold cursor-pointer"
                >
                  ✅ Kabul Et
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    void friends.declineJoinRequest(req);
                  }}
                  className="py-1.5 px-3 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-rose-500/20 hover:text-rose-600 text-xs font-extrabold cursor-pointer"
                >
                  ❌ Reddet
                </button>
              </div>
            </div>
          ))}

          {/* Gelen Oda Davetleri */}
          {friends.visibleToastInvites.slice(0, 2).map((inv) => (
            <div
              key={inv.id}
              className="pointer-events-auto p-3.5 rounded-2xl bg-white/95 dark:bg-zinc-900/95 text-zinc-900 dark:text-white border border-indigo-400/60 shadow-2xl backdrop-blur-md space-y-2.5 animate-fade-in-up"
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/40 flex items-center justify-center text-lg shrink-0">
                    {resolveDisplayAvatar(inv.fromAvatar)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-black truncate">
                      🎮 {inv.fromName} seni{' '}
                      <span className="font-mono text-indigo-600 dark:text-indigo-300">
                        {inv.roomCode}
                      </span>{' '}
                      odasına davet etti
                    </div>
                    {inv.gameId && (
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        Oyun: {getGameDisplayName(inv.gameId)}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => friends.dismissInviteToast(inv.id)}
                  aria-label="Kapat"
                  className="w-6 h-6 rounded-full hover:bg-zinc-200 dark:hover:bg-zinc-800 text-[10px] font-black shrink-0 cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    sound.swoosh();
                    void friends.acceptRoomInvite(inv);
                  }}
                  className="flex-1 py-1.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-extrabold cursor-pointer"
                >
                  Katıl
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    void friends.declineRoomInvite(inv.id);
                  }}
                  className="py-1.5 px-3 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-extrabold cursor-pointer"
                >
                  Reddet
                </button>
              </div>
            </div>
          ))}

          {/* Sosyal Geri Bildirim Toast'ı */}
          {friends.notice && (
            <div
              role="status"
              aria-live="polite"
              className={`pointer-events-auto px-3.5 py-2.5 rounded-2xl border shadow-xl backdrop-blur-md text-xs font-extrabold flex items-center justify-between gap-2 animate-fade-in-up ${
                friends.notice.kind === 'error'
                  ? 'bg-rose-600 text-white border-rose-400/50'
                  : friends.notice.kind === 'success'
                  ? 'bg-emerald-600 text-white border-emerald-400/50'
                  : 'bg-zinc-900/95 text-white border-zinc-700'
              }`}
            >
              <span className="min-w-0 leading-snug">{friends.notice.text}</span>
              <button
                type="button"
                onClick={friends.clearNotice}
                aria-label="Kapat"
                className="text-[11px] font-black px-1.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 shrink-0 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {/* `/?add=isim-5454` PAYLAŞILABİLİR ARKADAŞ LİNKİ ONAY KARTI (Kayıtlı kullanıcı için) */}
      {pendingAddTag && userAuth.isRegistered && userAuth.profile && (
        <div className="fixed inset-0 z-[108] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in-up">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#141418] border border-indigo-400/50 p-5 shadow-2xl space-y-4 text-zinc-900 dark:text-zinc-100">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                👥 Arkadaşlık Daveti
              </span>
              <button
                type="button"
                onClick={clearPendingAddFlow}
                aria-label="Kapat"
                className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs font-black cursor-pointer"
              >
                ✕
              </button>
            </div>

            {pendingAddLoading ? (
              <div className="py-6 text-center text-xs font-bold text-zinc-500">
                ⏳ Oyuncu profili yükleniyor...
              </div>
            ) : pendingAddError || !pendingAddTarget ? (
              <div className="space-y-3">
                <div className="p-3 rounded-2xl bg-rose-500/12 border border-rose-400/40 text-xs font-bold text-rose-700 dark:text-rose-200">
                  ⚠️ {pendingAddError || 'Oyuncu bulunamadı.'}
                </div>
                <button
                  type="button"
                  onClick={clearPendingAddFlow}
                  className="w-full py-2.5 rounded-2xl bg-zinc-200 dark:bg-zinc-800 text-xs font-extrabold cursor-pointer"
                >
                  Kapat
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-indigo-500/8 border border-indigo-400/35 flex items-center gap-3">
                  <span className="w-12 h-12 rounded-2xl bg-white dark:bg-zinc-900 border border-indigo-400/40 flex items-center justify-center text-2xl shrink-0">
                    {resolveDisplayAvatar(pendingAddTarget.avatarId)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-black truncate">
                      {pendingAddTarget.displayName}
                    </div>
                    <div className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 truncate">
                      {pendingAddTarget.fullTag}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await friends.sendFriendRequest(pendingAddTarget.uid);
                      if (res.ok) {
                        sound.correct(1);
                        clearPendingAddFlow();
                      } else {
                        sound.wrong();
                        setPendingAddError(res.message);
                      }
                    }}
                    className="flex-1 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold cursor-pointer"
                  >
                    ➕ Arkadaşlık İsteği Gönder
                  </button>
                  <button
                    type="button"
                    onClick={clearPendingAddFlow}
                    className="px-4 py-2.5 rounded-2xl bg-zinc-200 dark:bg-zinc-800 text-xs font-extrabold cursor-pointer"
                  >
                    Vazgeç
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );

  // --- 1. EKRAN: GİRİŞ (OTOMATİK OTURUM / E-POSTA DOĞRULAMA / ETİKET / MİSAFİR & HESAP) ---
  if (!room || !uid) {
    const hasPrefilledInvite = joinCode.trim().length === 4;
    const roomIdentityPayload =
      userAuth.isRegistered && userAuth.profile
        ? { isRegistered: true, fullTag: userAuth.profile.fullTag }
        : { isRegistered: false };

    return (
      <div className="theme-transition relative min-h-screen bg-zinc-100 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] overflow-x-hidden">
        <AmbientBackdrop
          topClass={activeAmbient.ambientTop}
          bottomClass={activeAmbient.ambientBottom}
        />

        <div className="relative z-10 w-full max-w-md space-y-3 animate-fade-in-up">
          <AnnouncementBanner
            announcement={appConfig.announcement}
            dismissedAnnouncementKey={dismissedAnnouncementKey}
            onDismissAnnouncement={setDismissedAnnouncementKey}
            dismissedMusicKey={dismissedMusicKey}
            onDismissMusic={setDismissedMusicKey}
          />
        <div className="w-full game-surface border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-indigo-500/10 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-400/30 truncate">
              ● Parti Platformu
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {userAuth.isRegistered && userAuth.profile && (
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setFriendsModal({ open: true, tab: friends.badgeCount > 0 ? 'requests' : 'friends' });
                  }}
                  title="Arkadaşlar ve Davetler"
                  aria-label="Arkadaşlar ve Davetler"
                  className="relative w-8 h-8 rounded-full bg-indigo-500/12 hover:bg-indigo-500/22 border border-indigo-400/35 text-sm flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <span>👥</span>
                  {friends.badgeCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center leading-none shadow-sm">
                      {friends.badgeCount > 9 ? '9+' : friends.badgeCount}
                    </span>
                  )}
                </button>
              )}
              <PushNotificationControl
                status={push.status}
                onOpen={() => {
                  push.clearError();
                  setNotifModalOpen(true);
                }}
                iconOnly
              />
              <ThemeToggleButton theme={theme} onToggle={handleToggleTheme} iconOnly />
              <HeaderToolsMenu
                theme={theme}
                onToggleTheme={handleToggleTheme}
                pushStatus={push.status}
                onOpenNotifications={() => {
                  push.clearError();
                  setNotifModalOpen(true);
                }}
                version={currentVersion}
                updateAvailable={updateAvailable}
                onOpenWhatsNew={openWhatsNew}
                onOpenFeedback={
                  appConfig.features.gameIdeasEnabled
                    ? () =>
                        openFeedbackModal({
                          initialType: 'bug',
                          initialGameId: 'general',
                        })
                    : undefined
                }
                profileSummary={profileMenuSummary}
                onOpenProfile={
                  profileMenuSummary ? () => setProfileModalOpen(true) : undefined
                }
                isAdmin={adminAuth.isAdmin}
                onOpenAdminPanel={onOpenAdminPanel}
              />
            </div>
          </div>

          {userAuth.authLoading ? (
            <div className="py-12 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-3xl bg-indigo-500/15 border border-indigo-400/35 flex items-center justify-center text-3xl animate-pulse">
                🎮
              </div>
              <div className="text-sm font-extrabold text-zinc-700 dark:text-zinc-300">
                Oturum kontrol ediliyor...
              </div>
            </div>
          ) : userAuth.status === 'unverified_email' ? (
            <EmailVerificationCard />
          ) : userAuth.status === 'needs_handle' ? (
            <HandleSetupCard
              activeAvatars={activeAvatars}
              defaultAvatarEmoji={defaultAvatarEmoji}
              initialPlayerName={playerName}
              onCompleted={({ displayName: nextName, avatarId: nextAvatar }) => {
                setPlayerName(nextName);
                setAvatar(nextAvatar);
              }}
            />
          ) : userAuth.status === 'registered' && userAuth.profile ? (
            /* KAYITLI HESAP AKTİF GÖRÜNÜMÜ (OTOMATİK OTURUM DAHİL — GİRİŞ SEKMELERİ GÖSTERİLMEZ) */
            <>
              <div className="text-center space-y-1.5 pt-0.5">
                <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
                  🎮 Game Hub
                </h1>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {hasPrefilledInvite
                    ? urlInviteFlag
                      ? `${joinCode} odasına davet edildin! Doğrudan katılabilirsin.`
                      : `${joinCode} odasına davet edildin! Hemen katıl.`
                    : 'Arkadaşlarınla anında odaya gir ve yarış'}
                </p>
              </div>

              {error && (
                <div className="p-3.5 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-sm animate-shake">
                  {error}
                </div>
              )}

              {/* Aktif Profil Rozeti Kartı */}
              <div className="p-3.5 rounded-2xl bg-indigo-500/8 dark:bg-indigo-500/12 border border-indigo-400/35 flex items-center justify-between gap-2.5 min-w-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-white dark:bg-zinc-900 border border-indigo-400/45 flex items-center justify-center text-2xl shrink-0 shadow-xs">
                    {effectiveAvatar}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-zinc-900 dark:text-white truncate">
                      {userAuth.profile.displayName}
                    </div>
                    <div className="text-xs font-mono font-extrabold text-indigo-600 dark:text-indigo-400 truncate">
                      {userAuth.profile.fullTag}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      sound.select();
                      setProfileModalOpen(true);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-zinc-900 hover:bg-indigo-50 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-extrabold text-zinc-800 dark:text-zinc-100 transition cursor-pointer whitespace-nowrap"
                  >
                    ⚙️ Profil
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sound.select();
                      void handleAccountLogout();
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/35 text-xs font-extrabold text-rose-600 dark:text-rose-300 transition cursor-pointer whitespace-nowrap"
                  >
                    Çıkış
                  </button>
                </div>
              </div>

              {/* Sadece Arkadaşlar Oda Kilidi Tercihi */}
              <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200">
                <span className="flex items-center gap-2 min-w-0">
                  <span>🔒</span>
                  <span className="truncate">Sadece Arkadaşlar Katılabilsin</span>
                </span>
                <input
                  type="checkbox"
                  checked={createFriendsOnly}
                  onChange={(e) => {
                    sound.select();
                    setCreateFriendsOnly(e.target.checked);
                  }}
                  className="w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                />
              </label>

              <button
                onClick={() => {
                  sound.select();
                  void createRoom(effectiveDisplayName, effectiveAvatar, {
                    ...roomIdentityPayload,
                    friendsOnly: createFriendsOnly,
                  });
                }}
                disabled={loading || !effectiveDisplayName.trim()}
                className="w-full py-3.5 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-white tracking-wide shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
              >
                {loading ? 'Oda Hazırlanıyor...' : 'Yeni Oda Kur'}
              </button>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
                <span className="px-3 text-xs font-semibold text-zinc-500 uppercase">
                  veya odaya katıl
                </span>
                <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
              </div>

              <div className="flex gap-2.5">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="KOD"
                  maxLength={4}
                  className="w-32 p-3.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/90 border border-zinc-300/80 dark:border-zinc-700/80 text-zinc-900 dark:text-white uppercase tracking-[0.25em] text-center font-mono font-extrabold placeholder-zinc-500 focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400 transition"
                />
                <button
                  onClick={() => {
                    sound.select();
                    void joinRoom(
                      joinCode,
                      effectiveDisplayName,
                      effectiveAvatar,
                      roomIdentityPayload
                    );
                  }}
                  disabled={
                    loading || !effectiveDisplayName.trim() || joinCode.trim().length < 4
                  }
                  className="flex-1 py-3.5 px-5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-zinc-950 tracking-wide shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
                >
                  Katıl
                </button>
              </div>
            </>
          ) : (
            /* MİSAFİR / ÇIKIŞ DURUMU: 2'Lİ SEKME (⚡ MİSAFİR | 👤 HESAPLA GİRİŞ) */
            <>
              <div className="text-center space-y-1.5 pt-0.5">
                <h1 className="text-4xl font-black tracking-tight text-zinc-900 dark:text-white">
                  🎮 Game Hub
                </h1>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">
                  {hasPrefilledInvite
                    ? `${joinCode} odasına davet edildin! Adını yazıp hemen katıl.`
                    : 'Arkadaşlarınla anında odaya gir ve yarış'}
                </p>
              </div>

              {/* Misafirde `/?add=isim-5454` arkadaş linki bilgilendirmesi */}
              {pendingAddTag && (
                <div className="p-3 rounded-2xl bg-indigo-500/12 border border-indigo-400/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0 font-bold text-indigo-900 dark:text-indigo-200">
                    👥{' '}
                    <span className="font-mono">
                      {parseAddFriendTag(pendingAddTag)?.fullTag || pendingAddTag}
                    </span>{' '}
                    arkadaş linkine tıkladın! Eklemek için hesabınla giriş yap.
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        sound.select();
                        setEntryTab('account');
                      }}
                      className="px-2.5 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-extrabold cursor-pointer"
                    >
                      Hesapla Giriş
                    </button>
                    <button
                      type="button"
                      onClick={clearPendingAddFlow}
                      aria-label="Kapat"
                      className="w-6 h-6 rounded-full bg-zinc-200 dark:bg-zinc-800 text-[10px] font-black cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}

              {/* Ana 2'li Sekme */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setEntryTab('guest');
                  }}
                  className={`py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    entryTab === 'guest'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  ⚡ Misafir
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setEntryTab('account');
                  }}
                  className={`py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    entryTab === 'account'
                      ? 'bg-white dark:bg-zinc-800 text-indigo-700 dark:text-indigo-300 shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  👤 Hesapla Giriş
                </button>
              </div>

              {entryTab === 'account' ? (
                <AccountLoginTab />
              ) : (
                <>
                  {error && (
                    <div className="p-3.5 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-sm animate-shake">
                      {error}
                    </div>
                  )}

                  {/* AVATAR SEÇİCİ */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                      Avatarını Seç
                    </label>
                    <div className="grid grid-cols-5 gap-2">
                      {activeAvatars.map((item) => {
                        const selected = avatar === item.emoji;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            title={item.label}
                            aria-label={item.label}
                            onClick={() => {
                              setAvatar(item.emoji);
                              sound.select();
                            }}
                            className={`h-11 rounded-2xl border text-xl flex items-center justify-center transition bento-press cursor-pointer ${
                              selected
                                ? 'bg-indigo-100 dark:bg-indigo-500/25 border-indigo-500 ring-2 ring-indigo-500/30 scale-105 shadow-sm'
                                : 'bg-zinc-100/80 dark:bg-[#27272a]/80 border-zinc-200 dark:border-zinc-700/80 hover:border-zinc-400'
                            }`}
                          >
                            {item.emoji}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                      Oyuncu Adın
                    </label>
                    <input
                      type="text"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Örn: Bilal"
                      maxLength={20}
                      className="w-full p-3.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/90 border border-zinc-300/80 dark:border-zinc-700/80 text-zinc-900 dark:text-white font-semibold placeholder-zinc-500 focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 transition"
                    />
                  </div>

                  <button
                    onClick={() => {
                      sound.select();
                      void createRoom(playerName, avatar, roomIdentityPayload);
                    }}
                    disabled={loading || !playerName.trim()}
                    className="w-full py-3.5 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-white tracking-wide shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
                  >
                    {loading ? 'Oda Hazırlanıyor...' : 'Yeni Oda Kur'}
                  </button>

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
                    <span className="px-3 text-xs font-semibold text-zinc-500 uppercase">
                      veya odaya katıl
                    </span>
                    <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
                  </div>

                  <div className="flex gap-2.5">
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="KOD"
                      maxLength={4}
                      className="w-32 p-3.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/90 border border-zinc-300/80 dark:border-zinc-700/80 text-zinc-900 dark:text-white uppercase tracking-[0.25em] text-center font-mono font-extrabold placeholder-zinc-500 focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400 transition"
                    />
                    <button
                      onClick={() => {
                        sound.select();
                        void joinRoom(joinCode, playerName, avatar, roomIdentityPayload);
                      }}
                      disabled={loading || !playerName.trim() || joinCode.trim().length < 4}
                      className="flex-1 py-3.5 px-5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed font-display font-extrabold text-zinc-950 tracking-wide shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
                    >
                      Katıl
                    </button>
                  </div>

                  <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400 leading-snug pt-0.5">
                    Misafir olarak hemen oynayabilirsin; sıralamalar ve profil kaydı için{' '}
                    <button
                      type="button"
                      onClick={() => {
                        sound.select();
                        setEntryTab('account');
                      }}
                      className="font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      hesapla giriş yap
                    </button>
                    .
                  </p>
                </>
              )}
            </>
          )}
        </div>
        </div>

        <PoweredByBadge
          version={currentVersion}
          updateAvailable={updateAvailable}
          onOpenWhatsNew={openWhatsNew}
        />
        {updateOverlays}
      </div>
    );
  }

  const isHost = room.hostId === uid;
  const players = Object.values(room.players || {});
  const spectators = Object.values(room.spectators || {});
  const isSpectator = Boolean(room.spectators?.[uid] && !room.players?.[uid]);

  const sortedLobbyPlayers = [...players].sort(
    (a, b) =>
      (b.trophies || 0) - (a.trophies || 0) ||
      (b.winStreak || 0) - (a.winStreak || 0)
  );

  const showBriefing = Boolean(
    room.status === 'PLAYING' && activeGame && !gs.phase && !gs.briefingPassed
  );
  const readyMap = gs.readyPlayers || {};
  const amIReady = Boolean(readyMap[uid]);
  const allReady = players.length > 0 && players.every((p) => Boolean(readyMap[p.uid]));

  function handleToggleReady() {
    if (!uid || isSpectator) return;
    sound.select();
    patchGameState(`readyPlayers.${uid}`, !amIReady);
  }

  function handlePassBriefing() {
    if (!isHost || !allReady) return;
    sound.swoosh();
    updateGameState({
      briefingPassed: true,
    });
  }

  // Mini oyunların içindeki "Lobiye Dön" çağrılarını maraton aktifken ara tabloya/podyuma yönlendir
  async function handleGameUpdateRoomStatus(nextStatus: RoomStatus) {
    if (isMarathonActive && marathon && nextStatus === 'LOBBY') {
      if (!isHost) return;
      if (gs.phase === 'finished' && activeGame) {
        await recordMarathonGameResult(
          marathon.currentIndex,
          room.gameId,
          activeGame.name,
          gs.scores || {}
        );
        return;
      }
      await finishMarathonEarly();
      return;
    }
    await updateRoomStatus(nextStatus);
  }

  const activeMatchSummary = isMarathonFinished
    ? marathon?.matchSummary?.matchKey === marathonMatchKey
      ? marathon.matchSummary
      : null
    : isFinished && !isMarathonActive
    ? gs.matchSummary?.matchKey === singleMatchKey
      ? gs.matchSummary
      : null
    : null;

  const matchSummaryContextValue: MatchSummaryContextValue = {
    enabled: Boolean(
      appConfig.features.matchSummaryEnabled &&
        (isMarathonFinished || (isFinished && !isMarathonActive))
    ),
    summary: activeMatchSummary,
    persona: activeMatchSummary?.persona || 'standard',
    isHost: isHost && !isSpectator,
    onRegenerate:
      isHost && !isSpectator
        ? () => {
            void runMatchSummaryGeneration(true);
          }
        : undefined,
    roomCode: room.roomCode,
    activeGameId: isMarathonFinished
      ? 'marathon'
      : activeGame?.id || room.gameId || 'general',
    matchType: isMarathonFinished ? 'marathon' : 'single',
    matchTitle: isMarathonFinished
      ? `🏆 Parti Maratonu (${marathon?.results?.length || marathon?.length || 0} Oyun)`
      : activeGame?.name || 'Game Hub',
    playersByUid: room.players || {},
    marathonGames:
      isMarathonFinished && marathon
        ? (marathon.results || []).map((r) => r.gameName).filter(Boolean)
        : undefined,
    outcome: isMarathonFinished ? null : resolvedSingleOutcome,
    onOpenFeedback: appConfig.features.gameIdeasEnabled
      ? openFeedbackModal
      : undefined,
    getFriendQuickAddState,
    onQuickAddFriend: handleQuickAddFriend,
  };

  return (
    <MatchSummaryContext.Provider value={matchSummaryContextValue}>
    <div className="theme-transition relative min-h-screen bg-zinc-100 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 p-4 sm:p-6 pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:pb-24 flex justify-center overflow-x-hidden">
      <AmbientBackdrop
        topClass={activeAmbient.ambientTop}
        bottomClass={activeAmbient.ambientBottom}
        tension={isTensionActive}
      />

      <ConfettiOverlay active={showConfetti} />

      {/* YUKARI SÜZÜLEN ANLIK TEPKİ BALONLARI */}
      {appConfig.features.reactionsEnabled && (
        <div className="fixed inset-x-0 bottom-16 pointer-events-none z-50 h-60 overflow-hidden">
          {bubbles.map((b) => (
            <div
              key={b.id}
              style={{ left: `${b.leftPct}%` }}
              className="absolute bottom-0 -translate-x-1/2 animate-reaction-float flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 dark:bg-zinc-900/95 border border-zinc-200 dark:border-zinc-700 shadow-lg max-w-[85vw]"
            >
              <span className="flex items-center justify-center shrink-0">
                <ReactionGlyph
                  emoji={b.emoji}
                  reactionsByCode={allReactionsByCode}
                  size="overlay"
                />
              </span>
              <span className="text-[11px] font-extrabold text-zinc-800 dark:text-zinc-200 truncate max-w-[140px]">
                {resolveDisplayAvatar(b.senderAvatar)} {b.senderName}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="relative z-10 w-full max-w-3xl space-y-5">
        {/* ÜST MENÜ — Tek satır, taşmasız, dar mobil ekranlarda (360px+) çakışmasız */}
        <header className="flex items-center justify-between gap-1.5 sm:gap-2 px-2 sm:px-3.5 py-1.5 sm:py-2 rounded-full bg-white/85 dark:bg-zinc-900/85 border border-zinc-200/80 dark:border-zinc-800/90 backdrop-blur-md shadow-sm min-w-0">
          {/* SOL: Oda Kodu + Paylaş + (geniş ekranda aktif oyun adı) */}
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => handleCopyInvite(room.roomCode)}
              title="Davet bağlantısını kopyala"
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-full bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/35 text-indigo-700 dark:text-indigo-200 font-mono font-black text-[11px] sm:text-sm tracking-wider transition cursor-pointer shrink-0"
            >
              <span>{room.roomCode}</span>
              <span className="text-[11px] sm:text-xs">{copied ? '✓' : '🔗'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShareInvite(room.roomCode)}
              title="Davet linkini paylaş"
              aria-label="Davet linkini paylaş"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-700 dark:text-emerald-300 flex items-center justify-center text-xs sm:text-sm transition cursor-pointer shrink-0"
            >
              📤
            </button>

            {userAuth.isRegistered && userAuth.profile && (
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  setFriendsModal({ open: true, tab: 'friends' });
                }}
                title="Arkadaşlarını bu odaya davet et"
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-full bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/35 text-violet-700 dark:text-violet-200 text-[11px] font-extrabold whitespace-nowrap transition cursor-pointer shrink-0"
              >
                <span>📨</span>
                <span className="hidden md:inline">Arkadaş Davet Et</span>
              </button>
            )}

            {room.status === 'PLAYING' && activeGame && (
              <span className="hidden md:inline-block text-xs font-extrabold text-zinc-600 dark:text-zinc-300 truncate max-w-[160px] pl-1">
                {activeGame.name}
              </span>
            )}
          </div>

          {/* SAĞ: Kritik aksiyonlar (Lobiye Dön + Sesli Sohbet) + Masaüstü kısayollar (lg+) + Tekli Araçlar Menüsü */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {isHost && room.status === 'PLAYING' && !isMarathonActive && (
              <button
                type="button"
                onClick={() => {
                  sound.swoosh();
                  updateRoomStatus('LOBBY');
                }}
                title="Odayı lobiye döndür"
                className="inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-full bg-zinc-100/90 dark:bg-zinc-800/90 hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300/80 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 text-[11px] sm:text-xs font-extrabold whitespace-nowrap transition cursor-pointer shrink-0"
              >
                <span>←</span>
                <span>Lobi</span>
              </button>
            )}

            {(appConfig.features.voiceChatEnabled || inVoice) &&
              (!inVoice ? (
                <button
                  type="button"
                  disabled={joiningVoice}
                  onClick={() => {
                    sound.select();
                    void joinVoice();
                  }}
                  title="Canlı sesli sohbete katıl"
                  aria-label="Sesli sohbete katıl"
                  className="inline-flex items-center justify-center gap-1 sm:gap-1.5 text-xs font-bold px-2 sm:px-3 py-1.5 rounded-full bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-700 dark:text-indigo-300 disabled:opacity-50 whitespace-nowrap transition cursor-pointer shrink-0"
                >
                  <span>🎙️</span>
                  <span className="hidden sm:inline">
                    {joiningVoice ? 'Bağlanıyor...' : 'Sese Katıl'}
                  </span>
                  {activeVoiceCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-emerald-500 text-zinc-950 font-mono text-[10px] font-black">
                      {activeVoiceCount}
                    </span>
                  )}
                </button>
              ) : (
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      sound.select();
                      void toggleVoiceMute();
                    }}
                    title={isVoiceMuted ? 'Mikrofonu Aç' : 'Mikrofonu Kapat'}
                    aria-label={isVoiceMuted ? 'Mikrofonu Aç' : 'Mikrofonu Kapat'}
                    className={`inline-flex items-center justify-center gap-1 text-xs font-extrabold px-1.5 sm:px-2.5 py-1 rounded-full transition cursor-pointer shrink-0 ${
                      isVoiceMuted
                        ? 'bg-rose-500 text-white'
                        : 'bg-emerald-500 text-zinc-950'
                    }`}
                  >
                    <span>{isVoiceMuted ? '🔇' : '🎙️'}</span>
                    <span className="hidden sm:inline">
                      {isVoiceMuted ? 'Kapalı' : 'Açık'}
                    </span>
                  </button>
                  <span
                    title="Sesteki kişi sayısı"
                    className="px-1 sm:px-1.5 text-[10px] sm:text-[11px] font-mono font-extrabold text-emerald-800 dark:text-emerald-200 whitespace-nowrap shrink-0"
                  >
                    🎧{activeVoiceCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      sound.select();
                      void leaveVoice();
                    }}
                    title="Sesli sohbetten ayrıl"
                    aria-label="Sesli sohbetten ayrıl"
                    className="w-6 h-6 rounded-full text-xs font-extrabold text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 flex items-center justify-center transition cursor-pointer shrink-0"
                  >
                    ✕
                  </button>
                </div>
              ))}

            {/* Kayıtlı kullanıcı sosyal kısayolu (👥 + rozet) */}
            {userAuth.isRegistered && userAuth.profile && (
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  setFriendsModal({
                    open: true,
                    tab: friends.badgeCount > 0 ? 'requests' : 'friends',
                  });
                }}
                title="Arkadaşlar ve Davetler"
                aria-label="Arkadaşlar ve Davetler"
                className="relative w-8 h-8 rounded-full bg-indigo-500/12 hover:bg-indigo-500/22 border border-indigo-400/35 text-sm flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <span>👥</span>
                {friends.badgeCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center leading-none shadow-sm">
                    {friends.badgeCount > 9 ? '9+' : friends.badgeCount}
                  </span>
                )}
              </button>
            )}

            {/* Kayıtlı kullanıcı profil kısayolu (sm+ üst barda, mobilde ☰ menüsünde) */}
            {profileMenuSummary && (
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  setProfileModalOpen(true);
                }}
                title={`Profilim (${profileMenuSummary.fullTag})`}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/12 hover:bg-indigo-500/20 border border-indigo-400/35 text-xs font-extrabold text-indigo-800 dark:text-indigo-200 transition cursor-pointer shrink-0 max-w-[160px]"
              >
                <span className="shrink-0">{profileMenuSummary.avatar}</span>
                <span className="font-mono text-[11px] truncate">
                  {profileMenuSummary.fullTag}
                </span>
              </button>
            )}

            {/* Yalnızca geniş masaüstünde (lg+) hızlı bildirim ve tema ikonları; mobilde ☰ menüsünde yer alır */}
            <PushNotificationControl
              status={push.status}
              onOpen={() => {
                push.clearError();
                setNotifModalOpen(true);
              }}
              iconOnly
              className="hidden lg:inline-flex"
            />
            <ThemeToggleButton
              theme={theme}
              onToggle={handleToggleTheme}
              iconOnly
              className="hidden lg:inline-flex"
            />

            {/* Tekli Araçlar Menüsü (Profil, Bildirimler, Tema, Yenilikler, Fikir, [Admin Panel], Odadan Çık) */}
            <HeaderToolsMenu
              theme={theme}
              onToggleTheme={handleToggleTheme}
              pushStatus={push.status}
              onOpenNotifications={() => {
                push.clearError();
                setNotifModalOpen(true);
              }}
              version={currentVersion}
              updateAvailable={updateAvailable}
              onOpenWhatsNew={openWhatsNew}
              onOpenFeedback={
                appConfig.features.gameIdeasEnabled
                  ? () => openFeedbackModal()
                  : undefined
              }
              profileSummary={profileMenuSummary}
              onOpenProfile={
                profileMenuSummary ? () => setProfileModalOpen(true) : undefined
              }
              isAdmin={adminAuth.isAdmin}
              onOpenAdminPanel={onOpenAdminPanel}
              onLeaveRoom={async () => {
                if (inVoice) {
                  await leaveVoice();
                }
                await leaveRoom();
              }}
            />
          </div>
        </header>

        {/* CANLI DUYURU & MÜZİK BANDI */}
        <AnnouncementBanner
          announcement={appConfig.announcement}
          dismissedAnnouncementKey={dismissedAnnouncementKey}
          onDismissAnnouncement={setDismissedAnnouncementKey}
          dismissedMusicKey={dismissedMusicKey}
          onDismissMusic={setDismissedMusicKey}
          voiceActive={inVoice || joiningVoice}
        />

        {/* YAKINDA OYUN BİLGİLENDİRME TOAST'I */}
        {comingSoonToast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 w-[min(92vw,420px)] px-4 py-3 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 text-white border border-violet-300/45 shadow-2xl flex items-center justify-between gap-2.5 text-xs sm:text-sm font-extrabold animate-pop-in"
          >
            <span className="min-w-0 leading-snug">{comingSoonToast}</span>
            <button
              type="button"
              onClick={() => setComingSoonToast(null)}
              aria-label="Bildirimi kapat"
              className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-black shrink-0 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* OTOMATİK HOST DEVRİ BİLDİRİMİ */}
        {hostMigrationNotice && (
          <div className="p-3 rounded-2xl bg-indigo-100/95 dark:bg-indigo-500/15 border border-indigo-300 dark:border-indigo-400/45 text-indigo-900 dark:text-indigo-200 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 animate-pop-in">
            <span>{hostMigrationNotice}</span>
            <button
              type="button"
              onClick={clearHostMigrationNotice}
              className="px-2 py-0.5 rounded-full bg-indigo-500/20 hover:bg-indigo-500/30 font-black cursor-pointer shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        {/* SES ODASI BİLDİRİM / UYARI BANDI */}
        {voiceError && (
          <div className="p-3 rounded-2xl bg-rose-100/95 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center justify-between gap-2 animate-pop-in">
            <span>🎙️ {voiceError}</span>
            <button
              type="button"
              onClick={clearVoiceError}
              className="px-2 py-0.5 rounded-full bg-rose-500/20 hover:bg-rose-500/30 font-black cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {inVoice && audioBlocked && (
          <button
            type="button"
            onClick={() => {
              sound.select();
              void unlockAudio();
            }}
            className="w-full text-left p-3 rounded-2xl bg-indigo-100/95 dark:bg-indigo-500/20 border border-indigo-400/60 text-indigo-950 dark:text-indigo-100 text-xs font-bold flex items-center justify-between gap-2 animate-pop-in cursor-pointer"
          >
            <span>🔊 Tarayıcı yeni katılan oyuncuların sesini otomatik oynatmayı engelledi. Herkesi duymak için buraya dokun.</span>
            <span className="shrink-0 px-2.5 py-1 rounded-full bg-indigo-600 text-white text-[11px] font-black">
              Sesi Aç
            </span>
          </button>
        )}

        {inVoice && cgnatWarning && (
          <div className="p-3 rounded-2xl bg-amber-100/95 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-900 dark:text-amber-200 text-xs font-semibold animate-pop-in">
            ⚠️ İki taraf da mobil veride (4.5G/5G) olduğunda operatör engeli nedeniyle ses kurulamayabilir; Wi-Fi ağına geçince otomatik bağlanır.
          </div>
        )}

        {/* SEYİRCİ MODU BİLDİRİMİ & SONRADAN KATILIM (DROP-IN) */}
        {isSpectator && (() => {
          const canDropIn =
            room.status === 'PLAYING' &&
            Boolean(activeGame?.supportsDropIn) &&
            !isFinished &&
            players.length < maxRoomPlayers;
          const myWantsToJoin = Boolean(room.spectators?.[uid]?.wantsToJoin);

          return (
            <div className="p-3.5 rounded-2xl bg-sky-100/90 dark:bg-sky-500/15 backdrop-blur-md border border-sky-300 dark:border-sky-400/40 text-sky-900 dark:text-sky-200 text-xs sm:text-sm font-bold flex flex-wrap items-center justify-between gap-2.5 animate-pop-in">
              <span className="flex-1 min-w-[200px]">
                {players.length >= maxRoomPlayers
                  ? `🍿 Oda şu an dolu (${maxRoomPlayers}/${maxRoomPlayers}) — Seyirci Modundasın; yer açılınca otomatik katılacaksın!`
                  : canDropIn && myWantsToJoin
                  ? '🎮 Sıraya girdin! Yeni tur başlar başlamaz otomatik olarak oyuna katılacaksın.'
                  : canDropIn
                  ? '🍿 Seyirci Modundasın — İstersen bir sonraki turdan itibaren hemen masaya katılabilirsin!'
                  : isMarathonActive
                  ? '🍿 Seyirci Modundasın — Bu maraton oyunu bitince ara tabloda otomatik oyuncu olarak katılacaksın! Sol alttan tepki gönderebilirsin.'
                  : '🍿 Seyirci Modundasın — Bu oyun bitip lobiye dönüldüğünde otomatik katılacaksın! Sol alttan tepki gönderebilirsin.'}
              </span>
              {canDropIn && (
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    void setWantsToJoin(!myWantsToJoin);
                  }}
                  className={`shrink-0 px-4 py-2 rounded-full text-xs font-display font-extrabold bento-press transition cursor-pointer ${
                    myWantsToJoin
                      ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950 shadow-[0_3px_0_#92400e]'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-[0_3px_0_#065f46]'
                  }`}
                >
                  {myWantsToJoin
                    ? '⏳ Yeni turda oyundasın (İptal)'
                    : '🎮 Sonraki Tura Katıl'}
                </button>
              )}
            </div>
          );
        })()}

        {/* AKTİF MARATON İLERLEME ŞERİDİ (Oyun & Briefing üstünde) */}
        {room.status === 'PLAYING' && isMarathonActive && marathon && (
          <MarathonProgressBar
            marathon={marathon}
            isHost={isHost && !isSpectator}
            onSkipGame={() => {
              void skipMarathonGame();
            }}
            onFinishEarly={() => {
              void finishMarathonEarly();
            }}
          />
        )}

        {/* --- 2A. EKRAN: MARATON ARA TABLOSU (SCORING) --- */}
        {isMarathonScoring && marathon ? (
          <MarathonIntermission
            marathon={marathon}
            players={players}
            uid={uid}
            isHost={isHost && !isSpectator}
            onNextGame={() => {
              void advanceMarathonNextGame();
            }}
            onSwapUpcoming={(newGameId) => {
              void swapUpcomingMarathonGame(newGameId);
            }}
            onSkipUpcoming={() => {
              void skipMarathonGame();
            }}
            onFinishEarly={() => {
              void finishMarathonEarly();
            }}
          />
        ) : isMarathonFinished && marathon ? (
          /* --- 2B. EKRAN: MARATON GENEL ŞAMPİYONLUK PODYUMU (FINISHED) --- */
          <MarathonPodium
            marathon={marathon}
            isHost={isHost && !isSpectator}
            onNewMarathon={(len) => {
              void openMarathonSetup(len);
            }}
            onReturnToLobby={() => {
              void updateRoomStatus('LOBBY');
            }}
          />
        ) : showBriefing && activeGame ? (
          <main className="game-surface border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl overflow-hidden animate-fade-in-up">
            <div className={`h-1.5 w-full bg-gradient-to-r ${activeAmbient.accentBar}`} />
            <div className="p-6 sm:p-7 space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      Nasıl Oynanır?
                    </span>
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${activeAmbient.badge}`}>
                      {activeAmbient.tag} • {activeAmbient.duration}
                    </span>
                  </div>
                  <h2 className="text-3xl font-black text-zinc-900 dark:text-white">
                    {activeGame.name}
                  </h2>
                  <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    {activeGame.description}
                  </p>
                </div>
                <div className="hidden sm:flex w-16 h-16 rounded-2xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 items-center justify-center text-3xl shrink-0">
                  {activeAmbient.icon}
                </div>
              </div>

              {activeGame.howToPlay && activeGame.howToPlay.length > 0 && (
                <ul className="space-y-2.5 p-4 rounded-2xl bg-zinc-100/85 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80">
                  {activeGame.howToPlay.map((line, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200"
                    >
                      <span className="w-5 h-5 rounded-full bg-indigo-600 dark:bg-indigo-500 text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                        {i + 1}
                      </span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="space-y-3">
                <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  Hazır Durumu ({players.filter((p) => readyMap[p.uid]).length} / {players.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {players.map((p) => {
                    const isReady = Boolean(readyMap[p.uid]);
                    const prestige = getPlayerPrestige(p);
                    return (
                      <span
                        key={p.uid}
                        title={prestige.title || undefined}
                        className={`inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-1.5 rounded-full border transition ${
                          isReady
                            ? 'bg-emerald-100 dark:bg-emerald-500/20 border-emerald-400 text-emerald-800 dark:text-emerald-300'
                            : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {prestige.crownIcon && <span>{prestige.crownIcon}</span>}
                        <span>{resolveDisplayAvatar(p.avatar)}</span>
                        <span>
                          {isReady ? '✓ Hazır' : '⏳ Bekleniyor'} • {p.name}
                        </span>
                        {(() => {
                        const addState = getFriendQuickAddState(p.uid);
                        if (addState === 'add') {
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                sound.select();
                                handleQuickAddFriend(p.uid);
                              }}
                              title={`${p.name} oyuncusunu arkadaş ekle`}
                              aria-label={`${p.name} oyuncusunu arkadaş ekle`}
                              className="w-5 h-5 rounded-full bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-700 dark:text-indigo-200 text-[10px] font-black flex items-center justify-center transition cursor-pointer"
                            >
                              ➕
                            </button>
                          );
                        }
                        if (addState === 'pending') {
                          return (
                            <span
                              title="Arkadaşlık isteği bekliyor"
                              className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            >
                              ⏳
                            </span>
                          );
                        }
                        return null;
                      })()}

                      {isHost && p.uid !== uid && (
                          <button
                            type="button"
                            onClick={() => kickPlayer(p.uid)}
                            title={`${p.name} oyuncusunu çıkar`}
                            className="ml-1 text-rose-500 hover:text-rose-700 dark:hover:text-rose-300 font-black cursor-pointer"
                          >
                            ✕
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>

              {!isSpectator && (
                <div className="flex flex-wrap justify-between items-center gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  <button
                    onClick={handleToggleReady}
                    className={`px-6 py-3 rounded-full font-display font-extrabold text-sm bento-press transition cursor-pointer ${
                      amIReady
                        ? 'bg-zinc-200 dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-[0_4px_0_#a1a1aa] dark:shadow-[0_4px_0_#27272a]'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-[0_4px_0_#065f46]'
                    }`}
                  >
                    {amIReady ? '✓ Hazırım (İptal Et)' : 'Hazırım!'}
                  </button>

                  {isHost && (
                    <button
                      onClick={handlePassBriefing}
                      disabled={!allReady}
                      className="px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed text-white font-display font-extrabold text-sm shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
                    >
                      {allReady ? 'Oyunu Başlat →' : 'Herkesin Hazır Olması Bekleniyor...'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </main>
        ) : room.status === 'PLAYING' && activeGame ? (
          /* --- 2C. EKRAN: AKTİF OYUN (Seyirciye salt okunur; maratonda bitiş anında ara tabloya köprü) --- */
          isMarathonActive && isFinished ? (
            <main className="game-surface border border-amber-400/50 dark:border-amber-500/40 rounded-3xl overflow-hidden animate-fade-in-up">
              <div className="h-1.5 w-full bg-gradient-to-r from-amber-400 via-orange-500 to-indigo-500" />
              <div className="p-8 sm:p-10 text-center space-y-3">
                <div className="inline-flex w-16 h-16 rounded-3xl bg-amber-500/15 border border-amber-400/40 items-center justify-center text-4xl animate-bounce">
                  🏆
                </div>
                <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
                  {activeGame.name} Tamamlandı!
                </h2>
                <p className="text-sm font-semibold text-zinc-600 dark:text-zinc-400">
                  Maraton puanları hesaplanıyor ve ara tabloya geçiliyor...
                </p>
              </div>
            </main>
          ) : (
            <main
              className={`game-surface border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl overflow-hidden animate-fade-in-up ${
                isSpectator ? 'pointer-events-none select-none opacity-95' : ''
              }`}
            >
              <div className={`h-1.5 w-full bg-gradient-to-r ${activeAmbient.accentBar}`} />
              <div className="p-5 sm:p-7">
                <GameErrorBoundary
                  resetKey={`${room.roomCode}:${room.gameId}:${room.status}`}
                  isHost={isHost && !isSpectator}
                  onReturnToLobby={() => {
                    void handleGameUpdateRoomStatus('LOBBY');
                  }}
                >
                  <Suspense
                    fallback={
                      <div className="py-12 text-center space-y-3 animate-fade-in-up">
                        <div className="inline-flex w-14 h-14 rounded-3xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-200 dark:border-zinc-700 items-center justify-center text-3xl animate-bounce">
                          {activeAmbient.icon}
                        </div>
                        <p className="text-sm font-bold text-zinc-600 dark:text-zinc-400">
                          {activeGame.name} yükleniyor...
                        </p>
                      </div>
                    }
                  >
                    <activeGame.component
                      room={room}
                      uid={uid}
                      isHost={isHost && !isSpectator}
                      showDraftModes={adminAuth.isAdmin && showDraftGames}
                      roomSyncMeta={roomSyncMeta}
                      updateGameState={updateGameState}
                      patchGameState={patchGameState}
                      updateRoomStatus={handleGameUpdateRoomStatus}
                      writePlayerSecrets={writePlayerSecrets}
                      writePlayerSecret={writePlayerSecret}
                      clearPlayerSecrets={clearPlayerSecrets}
                      promoteWaitingSpectators={promoteWaitingSpectators}
                    />
                  </Suspense>
                </GameErrorBoundary>
              </div>
            </main>
          )
        ) : (
          /* --- 3. EKRAN: LOBİ & OYUN VİTRİNİ --- */
          <main className="space-y-5 animate-fade-in-up">
            <section className="game-surface border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-6 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h2 className="text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                    Odadaki Oyuncular ({players.length}/{maxRoomPlayers})
                  </h2>
                  {players.length >= maxRoomPlayers && (
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/40">
                      Oda dolu ({maxRoomPlayers}/{maxRoomPlayers})
                    </span>
                  )}
                  {room.friendsOnly && (
                    <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/45">
                      🔒 Sadece Arkadaşlar
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {userAuth.isRegistered && userAuth.profile && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.select();
                        setFriendsModal({ open: true, tab: 'friends' });
                      }}
                      className="px-2.5 py-1 rounded-full bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/35 text-violet-700 dark:text-violet-200 text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap"
                    >
                      📨 Arkadaş Davet Et
                    </button>
                  )}
                  {isHost && userAuth.isRegistered && userAuth.profile && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.select();
                        void setRoomFriendsOnly(!room.friendsOnly);
                      }}
                      title="Odaya sadece arkadaşların ve davetlilerin katılmasını sınırla"
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap ${
                        room.friendsOnly
                          ? 'bg-amber-500 text-zinc-950 border-amber-500 shadow-xs'
                          : 'bg-zinc-100 dark:bg-zinc-800/90 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      {room.friendsOnly ? '🔒 Sadece Arkadaşlar: Açık' : '🔓 Sadece Arkadaşlar'}
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-semibold shrink-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Canlı Bağlı
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                {sortedLobbyPlayers.map((p, idx) => {
                  const isMe = p.uid === uid;
                  const trophies = p.trophies || 0;
                  const winStreak = p.winStreak || 0;
                  const prestige = getPlayerPrestige(p);
                  const presence = getPresenceMeta(p.presenceStatus);
                  const peerVoice = voicePeersMap[p.uid];
                  const isTalking = Boolean(peerVoice && !peerVoice.muted && speakingUids[p.uid]);
                  const isStale =
                    !isMe &&
                    typeof p.lastSeen === 'number' &&
                    lobbyNowMs - p.lastSeen > PLAYER_STALE_MS;

                  const pillStyle = isStale
                    ? 'opacity-60 bg-zinc-100/70 dark:bg-[#27272a]/50 border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400'
                    : prestige.tier !== 'none'
                    ? `${prestige.pillAccent} text-zinc-900 dark:text-white`
                    : isMe
                    ? 'bg-indigo-500/12 dark:bg-indigo-500/18 border-indigo-500/45 text-zinc-900 dark:text-white'
                    : 'bg-zinc-100/90 dark:bg-[#27272a]/90 border-zinc-200 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200';

                  const avatarRingStyle = isTalking
                    ? 'bg-white dark:bg-zinc-900 border-emerald-500 ring-2 ring-emerald-500/75 scale-110'
                    : prestige.tier !== 'none'
                    ? prestige.avatarFrame
                    : peerVoice
                    ? 'bg-white dark:bg-zinc-900 border-indigo-400/70'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700';

                  return (
                    <div
                      key={p.uid}
                      title={prestige.title || undefined}
                      style={{ animationDelay: `${idx * 35}ms` }}
                      className={`animate-pop-in pl-1.5 pr-2.5 sm:pr-3 py-1.5 ${
                        isMe ? 'rounded-2xl sm:rounded-full' : 'rounded-full'
                      } border text-sm font-semibold flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full transition ${pillStyle}`}
                    >
                      <span
                        className={`relative w-7 h-7 rounded-full border flex items-center justify-center text-base leading-none shadow-sm transition-all shrink-0 ${avatarRingStyle}`}
                      >
                        {prestige.crownIcon && (
                          <span
                            aria-hidden="true"
                            className="absolute -top-2 -left-1.5 text-[11px] leading-none drop-shadow select-none"
                          >
                            {prestige.crownIcon}
                          </span>
                        )}
                        {resolveDisplayAvatar(p.avatar)}
                        {peerVoice && (
                          <span className="absolute -bottom-1 -right-1 text-[9px] leading-none bg-zinc-900 text-white rounded-full px-0.5">
                            {peerVoice.muted ? '🔇' : '🎙️'}
                          </span>
                        )}
                      </span>
                      <span className="truncate max-w-[140px] sm:max-w-[200px]">{p.name}</span>
                      {p.isRegistered && p.fullTag && (
                        <span
                          title={`Kayıtlı oyuncu: ${p.fullTag}`}
                          className="text-[10px] font-mono font-bold text-indigo-600/90 dark:text-indigo-300/90 truncate max-w-[120px]"
                        >
                          {p.fullTag}
                        </span>
                      )}

                      {isStale && (
                        <span
                          title="Bağlantı sinyali gecikiyor"
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400"
                        >
                          💤
                        </span>
                      )}

                      {appConfig.features.lobbyPresenceEnabled && !isMe && (
                        <span
                          title={`Durum: ${presence.label}`}
                          className={`text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full border ${presence.badgeClass}`}
                        >
                          {presence.icon} {presence.label}
                        </span>
                      )}

                      {winStreak >= 2 && (
                        <span
                          title={`${winStreak} maç üst üste galibiyet serisi!`}
                          className="text-[11px] font-black bg-orange-100 dark:bg-orange-500/25 text-orange-800 dark:text-orange-200 border border-orange-400/60 px-2 py-0.5 rounded-full font-mono"
                        >
                          🔥 {winStreak} Seri
                        </span>
                      )}

                      {trophies > 0 && (
                        <span
                          title="Bu odada kazanılan oyun sayısı"
                          className="text-[11px] font-black bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-400/50 px-2 py-0.5 rounded-full font-mono"
                        >
                          🏆 {trophies}
                        </span>
                      )}

                      {p.uid === room.hostId && (
                        <span className="text-[11px] font-bold bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-300 border border-indigo-500/30 px-2 py-0.5 rounded-full">
                          👑 Host
                        </span>
                      )}

                      {appConfig.features.lobbyPresenceEnabled && isMe && (
                        <div
                          role="group"
                          aria-label="Lobi durumun"
                          className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-white/80 dark:bg-zinc-900/80 border border-zinc-200/90 dark:border-zinc-700/80"
                        >
                          {PRESENCE_OPTIONS.map((opt) => {
                            const active = presence.id === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  if (active) return;
                                  sound.select();
                                  void setPresenceStatus(opt.id);
                                }}
                                className={`px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold border transition cursor-pointer whitespace-nowrap ${
                                  active
                                    ? opt.activeBtnClass
                                    : 'border-transparent text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                                }`}
                              >
                                {opt.icon} {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {(() => {
                        const addState = getFriendQuickAddState(p.uid);
                        if (addState === 'add') {
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                sound.select();
                                handleQuickAddFriend(p.uid);
                              }}
                              title={`${p.name} oyuncusunu arkadaş ekle`}
                              aria-label={`${p.name} oyuncusunu arkadaş ekle`}
                              className="w-5 h-5 rounded-full bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-700 dark:text-indigo-200 text-[10px] font-black flex items-center justify-center transition cursor-pointer"
                            >
                              ➕
                            </button>
                          );
                        }
                        if (addState === 'pending') {
                          return (
                            <span
                              title="Arkadaşlık isteği bekliyor"
                              className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            >
                              ⏳
                            </span>
                          );
                        }
                        return null;
                      })()}

                      {isHost && p.uid !== uid && (
                        <button
                          type="button"
                          onClick={() => kickPlayer(p.uid)}
                          title={`${p.name} oyuncusunu odadan çıkar`}
                          className="w-5 h-5 rounded-full bg-rose-500/15 hover:bg-rose-500/30 text-rose-600 dark:text-rose-300 text-[10px] font-black flex items-center justify-center transition cursor-pointer"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {spectators.length > 0 && (
                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-bold">🍿 Seyirciler:</span>
                  {spectators.map((s) => (
                    <span
                      key={s.uid}
                      className="px-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-semibold"
                    >
                      {resolveDisplayAvatar(s.avatar)} {s.name}
                    </span>
                  ))}
                </div>
              )}
            </section>

            {isMarathonSetup && marathon ? (
              <MarathonSetupPanel
                marathon={marathon}
                playerCount={players.length}
                isHost={isHost}
                onUpdateDraft={(len, nextQueue) => {
                  void updateMarathonDraft(len, nextQueue);
                }}
                onCancel={() => {
                  void cancelMarathonSetup();
                }}
                onStart={() => {
                  void startMarathon();
                }}
              />
            ) : (
            <section className="game-surface border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-6 space-y-4">
              {/* PARTİ MARATONU ÖNE ÇIKAN BANNER */}
              {appConfig.features.marathonEnabled && marathonGames.length >= 3 && (
                <div className="relative overflow-hidden rounded-3xl border border-amber-400/55 dark:border-amber-500/40 bg-gradient-to-r from-amber-500/12 via-orange-500/10 to-indigo-500/12 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-2xl shrink-0">
                      🏆
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base sm:text-lg font-black text-zinc-900 dark:text-white">
                          Parti Maratonu
                        </h3>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500 text-zinc-950">
                          {appConfig.room.marathonPresets.join(' veya ')} Oyun
                        </span>
                      </div>
                      <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                        Art arda {appConfig.room.marathonPresets.join(' veya ')} benzersiz oyun seç, normalize puanlarla yarış ve finalde <b>+2 🏆</b> şampiyonluk kupasını kap!
                      </p>
                    </div>
                  </div>

                  {isHost ? (
                    <button
                      type="button"
                      disabled={players.length < 2}
                      onClick={() => {
                        sound.swoosh();
                        const initialLen =
                          appConfig.room.marathonPresets[0] === 5 ? 5 : 3;
                        void openMarathonSetup(initialLen);
                      }}
                      className="self-end sm:self-center shrink-0 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-45 disabled:cursor-not-allowed text-zinc-950 font-display font-extrabold text-xs shadow-[0_4px_0_#9a3412] disabled:shadow-none bento-press transition cursor-pointer"
                    >
                      {players.length < 2 ? 'En az 2 kişi gerekli' : 'Maraton Kur →'}
                    </button>
                  ) : (
                    <span className="self-start sm:self-center shrink-0 text-[11px] font-bold px-3 py-1 rounded-full bg-white/75 dark:bg-zinc-900/75 border border-amber-400/40 text-amber-900 dark:text-amber-200">
                      Turnuva Modu
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 w-full min-w-0">
                <div className="min-w-0">
                  <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
                    Oyun Vitrini
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Modu seç, kuralları gör ve herkes hazır olunca başla
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 max-w-full">
                  {!isHost && (
                    <span className="hidden sm:inline-flex text-xs font-semibold px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 animate-pulse">
                      Host'un oyun seçmesi bekleniyor...
                    </span>
                  )}
                  {adminAuth.isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        sound.select();
                        setShowDraftGames((prev) => !prev);
                      }}
                      aria-pressed={showDraftGames}
                      className={`shrink-0 inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-extrabold border transition cursor-pointer whitespace-nowrap bento-press ${
                        showDraftGames
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                          : 'bg-white/90 dark:bg-[#222227]/90 text-indigo-700 dark:text-indigo-300 border-indigo-400/50 hover:border-indigo-500'
                      }`}
                    >
                      <span>👁️</span>
                      <span className="sm:hidden">Taslaklar</span>
                      <span className="hidden sm:inline">Taslakları Göster</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      sound.select();
                      setGroupFitOnly((prev) => !prev);
                    }}
                    title={`${players.length} kişilik gruba uygun oyunları filtrele`}
                    aria-pressed={groupFitOnly}
                    className={`shrink-0 inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-extrabold border transition cursor-pointer whitespace-nowrap bento-press ${
                      groupFitOnly
                        ? 'bg-emerald-500 text-zinc-950 border-emerald-500 shadow-sm'
                        : 'bg-white/90 dark:bg-[#222227]/90 text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700 hover:border-emerald-400'
                    }`}
                  >
                    <span>👥</span>
                    <span>Gruba Uygun</span>
                  </button>

                  {/* GÖRÜNÜM SEÇİCİSİ: IZGARA (2'Lİ) / LİSTE (SIRALI) */}
                  <div
                    role="group"
                    aria-label="Oyun vitrini görünümü"
                    className="inline-flex items-center p-0.5 rounded-full bg-zinc-100/95 dark:bg-[#222227]/95 border border-zinc-300/90 dark:border-zinc-700/80 shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (showcaseView === 'grid') return;
                        sound.select();
                        setShowcaseView('grid');
                      }}
                      title="Izgara Görünümü (2'li)"
                      aria-label="Izgara Görünümü (2'li)"
                      aria-pressed={showcaseView === 'grid'}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap ${
                        showcaseView === 'grid'
                          ? 'bg-indigo-600 dark:bg-indigo-500 text-white shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      <LayoutGridIcon />
                      <span className="hidden sm:inline">Izgara</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (showcaseView === 'list') return;
                        sound.select();
                        setShowcaseView('list');
                      }}
                      title="Liste Görünümü (Sıralı)"
                      aria-label="Liste Görünümü (Sıralı)"
                      aria-pressed={showcaseView === 'list'}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap ${
                        showcaseView === 'list'
                          ? 'bg-indigo-600 dark:bg-indigo-500 text-white shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      <ListIcon />
                      <span className="hidden sm:inline">Liste</span>
                    </button>
                  </div>
                </div>
              </div>

              {!isHost && (
                <div className="sm:hidden">
                  <span className="inline-flex text-[11px] font-semibold px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 animate-pulse">
                    Host'un oyun seçmesi bekleniyor...
                  </span>
                </div>
              )}

              {/* KATEGORİ SEKMELERİ (Mobilde tam genişlik, tek satır, iki yönlü akıcı kaydırma) */}
              <div className="w-full min-w-0 -mx-0.5 px-0.5 flex flex-nowrap items-center gap-2 overflow-x-auto touch-pan-x no-scrollbar py-1">
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setSelectedCategory('all');
                  }}
                  className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-extrabold border transition cursor-pointer bento-press ${
                    selectedCategory === 'all'
                      ? 'bg-indigo-600 dark:bg-indigo-500 text-white border-indigo-600 dark:border-indigo-500 shadow-sm'
                      : 'bg-zinc-100/90 dark:bg-[#27272a]/90 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-indigo-400/60'
                  }`}
                >
                  <span>🎯</span>
                  <span>Tümü</span>
                </button>

                {visibleCategories.map((cat) => {
                  const active = selectedCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        sound.select();
                        setSelectedCategory(cat.id);
                      }}
                      className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-extrabold border transition cursor-pointer bento-press ${
                        active
                          ? 'bg-indigo-600 dark:bg-indigo-500 text-white border-indigo-600 dark:border-indigo-500 shadow-sm'
                          : 'bg-zinc-100/90 dark:bg-[#27272a]/90 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-indigo-400/60'
                      }`}
                    >
                      <span>{cat.icon}</span>
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              {(() => {
                const visibleCatSet = new Set(visibleCategories.map((c) => c.id));
                const showcaseGames = resolvedGames.filter((g) => {
                  if (g.status === 'hidden' && !(adminAuth.isAdmin && showDraftGames)) {
                    return false;
                  }
                  if (!visibleCatSet.has(g.category) && !(adminAuth.isAdmin && showDraftGames)) {
                    return false;
                  }
                  return true;
                });
                const categoryGames =
                  selectedCategory === 'all'
                    ? showcaseGames
                    : showcaseGames.filter((g) => g.category === selectedCategory);
                const filteredGames = groupFitOnly
                  ? categoryGames.filter(
                      (g) =>
                        players.length >= g.minPlayers &&
                        players.length <= g.maxPlayers
                    )
                  : categoryGames;

                if (selectedCategory === 'coop' && categoryGames.length === 0) {
                  return (
                    <div className="relative overflow-hidden rounded-3xl border border-teal-400/50 dark:border-teal-500/40 bg-gradient-to-br from-teal-500/12 via-emerald-500/8 to-indigo-500/12 p-6 sm:p-8 text-center space-y-3 animate-fade-in-up">
                      <div className="inline-flex w-14 h-14 rounded-2xl bg-teal-500/20 border border-teal-400/50 items-center justify-center text-3xl mx-auto">
                        🤝
                      </div>
                      <h3 className="text-lg sm:text-xl font-black text-zinc-900 dark:text-white">
                        Yakında: Ekipçe çözülen gizem ve iş birliği görevleri geliyor!
                      </h3>
                      <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 max-w-md mx-auto leading-relaxed">
                        Herkesin farklı ipucu gördüğü ortak operasyonlar ve birlikte çözülen vakalar çok yakında bu rafa eklenecek.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          sound.select();
                          setSelectedCategory('all');
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-teal-600 hover:bg-teal-500 text-white font-display font-extrabold text-xs shadow-[0_3px_0_#115e59] bento-press transition cursor-pointer"
                      >
                        🎯 Tüm Oyunlara Dön
                      </button>
                    </div>
                  );
                }

                if (filteredGames.length === 0) {
                  return (
                    <div className="rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-[#222227]/75 p-6 text-center space-y-3 animate-fade-in-up">
                      <div className="text-3xl">👥</div>
                      <p className="text-sm font-extrabold text-zinc-900 dark:text-white">
                        Şu anki {players.length} kişilik gruba uyan oyun bu sekmede yok.
                      </p>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        Arkadaşlarını davet edebilir veya filtreyi kapatıp tüm oyunlara göz atabilirsin.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2 pt-1">
                        {groupFitOnly && (
                          <button
                            type="button"
                            onClick={() => {
                              sound.select();
                              setGroupFitOnly(false);
                            }}
                            className="px-4 py-2 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-display font-extrabold text-xs transition cursor-pointer"
                          >
                            Gruba Uygun Filtresini Kapat
                          </button>
                        )}
                        {selectedCategory !== 'all' && (
                          <button
                            type="button"
                            onClick={() => {
                              sound.select();
                              setSelectedCategory('all');
                            }}
                            className="px-4 py-2 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white font-display font-extrabold text-xs transition cursor-pointer"
                          >
                            🎯 Tümünü Göster
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                if (showcaseView === 'list') {
                  return (
                    <div className="flex flex-col gap-2.5">
                      {filteredGames.map((game, index) => {
                        const meta = getGameMeta(game, index);
                        const catMeta = appConfig.categories[game.category];
                        const isMaintenance = game.status === 'maintenance';
                        const isComingSoon = game.status === 'coming_soon';
                        const isHiddenPreview = game.status === 'hidden';
                        const isAdminDraftTest = Boolean(adminAuth.isAdmin && showDraftGames);
                        const isComingSoonLocked = isComingSoon && !isAdminDraftTest;
                        const isNewGame =
                          !isMaintenance &&
                          !isComingSoon &&
                          !isHiddenPreview &&
                          newestGameIds.has(game.id);
                        const canStart =
                          !isMaintenance &&
                          !isComingSoonLocked &&
                          (!isHiddenPreview || isAdminDraftTest) &&
                          players.length >= game.minPlayers &&
                          players.length <= game.maxPlayers;
                        const displayTitle = getDisplayGameTitle(game.name);

                        return (
                          <div
                            key={game.id}
                            style={{ animationDelay: `${index * 25}ms` }}
                            onClick={() => {
                              if (isComingSoonLocked) {
                                triggerComingSoonToast(game.name, game.comingSoonMessage);
                              }
                            }}
                            className={`group relative overflow-hidden rounded-2xl border ${
                              isMaintenance
                                ? 'bg-white/90 dark:bg-[#222227]/90 border-amber-400/65 dark:border-amber-500/45 opacity-85'
                                : isComingSoon
                                ? 'bg-gradient-to-r from-violet-500/8 via-white/90 to-indigo-500/10 dark:from-violet-950/35 dark:via-[#222227]/90 dark:to-indigo-950/35 backdrop-blur-sm border-violet-400/70 dark:border-violet-500/50 cursor-pointer'
                                : isHiddenPreview
                                ? 'bg-white/90 dark:bg-[#222227]/90 border-dashed border-indigo-400/75 dark:border-indigo-500/60 opacity-85'
                                : isNewGame
                                ? 'bg-white/90 dark:bg-[#222227]/90 border-amber-400/75 dark:border-amber-400/55 ring-1 ring-amber-400/35 dark:ring-amber-400/25'
                                : 'bg-white/90 dark:bg-[#222227]/90 border-zinc-200/90 dark:border-zinc-700/75'
                            } ${isMaintenance || isComingSoonLocked ? '' : meta.glow} flex items-stretch transition duration-200 animate-fade-in-up min-w-0`}
                          >
                            {/* Sol dikey tema şeridi */}
                            <div
                              className={`w-1.5 shrink-0 bg-gradient-to-b ${
                                isComingSoon
                                  ? 'from-violet-500 via-fuchsia-500 to-indigo-500'
                                  : meta.accentBar
                              }`}
                            />

                            <div className="relative z-10 flex-1 min-w-0 p-3 sm:px-4 sm:py-3.5 flex items-center gap-3">
                              <span
                                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center text-xl sm:text-2xl shrink-0 ${
                                  isComingSoon
                                    ? 'bg-violet-500/12 dark:bg-violet-500/15 border-violet-400/45'
                                    : 'bg-zinc-100/95 dark:bg-zinc-800/90 border-zinc-200/80 dark:border-zinc-700/80'
                                }`}
                              >
                                {meta.icon}
                              </span>

                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  <h3 className="text-sm sm:text-base font-black text-zinc-900 dark:text-white tracking-tight leading-snug truncate max-w-full">
                                    {displayTitle}
                                  </h3>

                                  {isMaintenance && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black tracking-wide uppercase bg-amber-400 text-zinc-950 border border-amber-500/70 shadow-sm whitespace-nowrap">
                                      🛠️ Bakımda
                                    </span>
                                  )}
                                  {isComingSoon && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black tracking-wide uppercase bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 text-white border border-violet-400/50 shadow-sm whitespace-nowrap">
                                      🚀 Yakında
                                    </span>
                                  )}
                                  {isComingSoon && isAdminDraftTest && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black bg-indigo-600 text-white whitespace-nowrap">
                                      👁️ Test
                                    </span>
                                  )}
                                  {isHiddenPreview && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black tracking-wide uppercase bg-indigo-600 text-white shadow-sm whitespace-nowrap">
                                      🙈 Gizli
                                    </span>
                                  )}
                                  {isNewGame && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black tracking-wide uppercase bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 text-zinc-950 border border-amber-500/70 dark:border-amber-300/60 shadow-sm whitespace-nowrap">
                                      ✨ YENİ
                                    </span>
                                  )}
                                </div>

                                <p
                                  className={`text-[11px] sm:text-xs leading-snug line-clamp-1 sm:line-clamp-2 ${
                                    isMaintenance
                                      ? 'font-bold text-amber-800 dark:text-amber-300'
                                      : isComingSoon
                                      ? 'font-bold text-violet-700 dark:text-violet-300'
                                      : 'text-zinc-600 dark:text-zinc-300/90'
                                  }`}
                                >
                                  {isMaintenance
                                    ? game.maintenanceMessage
                                    : isComingSoon
                                    ? game.comingSoonMessage || 'Çok yakında yayında!'
                                    : game.description}
                                </p>

                                <div className="flex flex-wrap items-center gap-1.5 text-[10px] sm:text-[11px] font-bold text-zinc-500 dark:text-zinc-400 pt-0.5">
                                  <span
                                    className={`inline-flex items-center font-extrabold px-2 py-0.5 rounded-full border whitespace-nowrap ${meta.badge}`}
                                  >
                                    {catMeta ? `${catMeta.icon} ${catMeta.label}` : meta.tag}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-200/80 dark:border-zinc-700/70 whitespace-nowrap">
                                    👥 {game.minPlayers}–{game.maxPlayers} kişi • {meta.duration}
                                  </span>
                                </div>
                              </div>

                              {isHost && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    if (isComingSoonLocked) {
                                      e.stopPropagation();
                                      triggerComingSoonToast(game.name, game.comingSoonMessage);
                                      return;
                                    }
                                    if (!canStart) return;
                                    handleSafeStartGame(game.id);
                                  }}
                                  disabled={!canStart && !isComingSoonLocked}
                                  className={`shrink-0 py-2 sm:py-2.5 px-3 sm:px-4 rounded-full font-display font-extrabold text-[11px] sm:text-xs tracking-wide whitespace-nowrap transition ${
                                    isComingSoonLocked
                                      ? 'bg-violet-500/15 hover:bg-violet-500/25 text-violet-800 dark:text-violet-200 border border-violet-400/55 cursor-pointer'
                                      : `bento-press cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none ${meta.btn}`
                                  }`}
                                >
                                  {isMaintenance ? (
                                    <span>🛠️ Bakımda</span>
                                  ) : isComingSoonLocked ? (
                                    <span>🚀 Yakında</span>
                                  ) : !canStart ? (
                                    <span>
                                      {players.length > game.maxPlayers
                                        ? `Maks ${game.maxPlayers}`
                                        : `Min ${game.minPlayers}`}
                                    </span>
                                  ) : (
                                    <>
                                      <span className="sm:hidden">Seç →</span>
                                      <span className="hidden sm:inline">Oyunu Seç →</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
                    {filteredGames.map((game, index) => {
                      const meta = getGameMeta(game, index);
                      const isMaintenance = game.status === 'maintenance';
                      const isComingSoon = game.status === 'coming_soon';
                      const isHiddenPreview = game.status === 'hidden';
                      const isAdminDraftTest = Boolean(adminAuth.isAdmin && showDraftGames);
                      const isComingSoonLocked = isComingSoon && !isAdminDraftTest;
                      const isNewGame =
                        !isMaintenance &&
                        !isComingSoon &&
                        !isHiddenPreview &&
                        newestGameIds.has(game.id);
                      const canStart =
                        !isMaintenance &&
                        !isComingSoonLocked &&
                        (!isHiddenPreview || isAdminDraftTest) &&
                        players.length >= game.minPlayers &&
                        players.length <= game.maxPlayers;
                      const displayTitle = getDisplayGameTitle(game.name);

                      return (
                        <div
                          key={game.id}
                          style={{ animationDelay: `${index * 35}ms` }}
                          onClick={() => {
                            if (isComingSoonLocked) {
                              triggerComingSoonToast(game.name, game.comingSoonMessage);
                            }
                          }}
                          className={`group relative overflow-hidden rounded-2xl sm:rounded-3xl border ${
                            isMaintenance
                              ? 'bg-white/85 dark:bg-[#222227]/85 border-amber-400/65 dark:border-amber-500/45 opacity-85'
                              : isComingSoon
                              ? 'bg-gradient-to-br from-violet-500/10 via-white/90 to-indigo-500/10 dark:from-violet-950/35 dark:via-[#222227]/88 dark:to-indigo-950/35 backdrop-blur-sm border-violet-400/70 dark:border-violet-500/50 cursor-pointer'
                              : isHiddenPreview
                              ? 'bg-white/85 dark:bg-[#222227]/85 border-dashed border-indigo-400/75 dark:border-indigo-500/60 opacity-85'
                              : isNewGame
                              ? 'bg-white/85 dark:bg-[#222227]/85 border-amber-400/75 dark:border-amber-400/55 ring-1 ring-amber-400/35 dark:ring-amber-400/25'
                              : 'bg-white/85 dark:bg-[#222227]/85 border-zinc-200/90 dark:border-zinc-700/75'
                          } ${isMaintenance || isComingSoonLocked ? '' : meta.glow} flex flex-col justify-between transition duration-200 animate-fade-in-up min-w-0`}
                        >
                          {/* Üst parlak tema şeridi */}
                          <div
                            className={`h-1.5 w-full bg-gradient-to-r ${
                              isComingSoon
                                ? 'from-violet-500 via-fuchsia-500 to-indigo-500'
                                : meta.accentBar
                            }`}
                          />

                          {/* Sağ alt dev filigran ikonu */}
                          <span
                            aria-hidden="true"
                            className="pointer-events-none select-none absolute -bottom-3 -right-2 text-6xl sm:text-7xl opacity-[0.07] dark:opacity-[0.09] group-hover:scale-110 group-hover:-rotate-6 transition-transform duration-300"
                          >
                            {meta.icon}
                          </span>

                          <div className="relative z-10 p-3 sm:p-5 flex-1 flex flex-col justify-between gap-2.5 sm:gap-4 min-w-0">
                            <div className="space-y-1.5 sm:space-y-2.5 min-w-0">
                              <div className="flex items-start justify-between gap-1.5 min-w-0">
                                <span
                                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center text-lg sm:text-xl shrink-0 ${
                                    isComingSoon
                                      ? 'bg-violet-500/12 dark:bg-violet-500/15 border-violet-400/45'
                                      : 'bg-zinc-100/95 dark:bg-zinc-800/90 border-zinc-200/80 dark:border-zinc-700/80'
                                  }`}
                                >
                                  {meta.icon}
                                </span>
                                <div className="flex flex-wrap items-center justify-end gap-1 text-[10px] sm:text-[11px] font-bold text-zinc-500 dark:text-zinc-400 min-w-0">
                                  {isMaintenance && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black tracking-wide uppercase bg-amber-400 text-zinc-950 border border-amber-500/70 shadow-sm whitespace-nowrap">
                                      🛠️ Bakımda
                                    </span>
                                  )}
                                  {isComingSoon && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black tracking-wide uppercase bg-gradient-to-r from-violet-600 via-fuchsia-600 to-indigo-600 text-white border border-violet-400/50 shadow-sm whitespace-nowrap">
                                      🚀 Yakında
                                    </span>
                                  )}
                                  {isComingSoon && isAdminDraftTest && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black bg-indigo-600 text-white whitespace-nowrap">
                                      👁️ Test
                                    </span>
                                  )}
                                  {isHiddenPreview && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black tracking-wide uppercase bg-indigo-600 text-white shadow-sm whitespace-nowrap">
                                      🙈 Gizli
                                    </span>
                                  )}
                                  {isNewGame && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black tracking-wide uppercase bg-gradient-to-r from-amber-300 via-amber-400 to-orange-400 text-zinc-950 border border-amber-500/70 dark:border-amber-300/60 shadow-sm whitespace-nowrap">
                                      ✨ YENİ
                                    </span>
                                  )}
                                  <span
                                    className={`hidden sm:inline-flex font-extrabold px-2 py-0.5 rounded-full border ${meta.badge}`}
                                  >
                                    {meta.tag}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-200/80 dark:border-zinc-700/70 whitespace-nowrap">
                                    👥 {game.minPlayers}+ • {meta.duration}
                                  </span>
                                </div>
                              </div>

                              <h3 className="text-sm sm:text-xl font-black text-zinc-900 dark:text-white tracking-tight leading-snug truncate">
                                {displayTitle}
                              </h3>
                              <p
                                className={`text-[11px] sm:text-xs leading-snug sm:leading-relaxed line-clamp-2 ${
                                  isMaintenance
                                    ? 'font-bold text-amber-800 dark:text-amber-300'
                                    : isComingSoon
                                    ? 'font-bold text-violet-700 dark:text-violet-300'
                                    : 'text-zinc-600 dark:text-zinc-300/90 line-clamp-1 sm:line-clamp-2'
                                }`}
                              >
                                {isMaintenance
                                  ? game.maintenanceMessage
                                  : isComingSoon
                                  ? game.comingSoonMessage || 'Çok yakında yayında!'
                                  : game.description}
                              </p>
                            </div>

                            {isHost && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  if (isComingSoonLocked) {
                                    e.stopPropagation();
                                    triggerComingSoonToast(game.name, game.comingSoonMessage);
                                    return;
                                  }
                                  if (!canStart) return;
                                  handleSafeStartGame(game.id);
                                }}
                                disabled={!canStart && !isComingSoonLocked}
                                className={`w-full py-2 sm:py-2.5 px-2.5 sm:px-4 rounded-full font-display font-extrabold text-[11px] sm:text-xs tracking-wide transition ${
                                  isComingSoonLocked
                                    ? 'bg-violet-500/15 hover:bg-violet-500/25 text-violet-800 dark:text-violet-200 border border-violet-400/55 cursor-pointer'
                                    : `bento-press cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none ${meta.btn}`
                                }`}
                              >
                                {isMaintenance ? (
                                  <span>🛠️ Bakımda</span>
                                ) : isComingSoonLocked ? (
                                  <span>🚀 Yakında</span>
                                ) : !canStart ? (
                                  <>
                                    <span className="sm:hidden">Min {game.minPlayers} kişi</span>
                                    <span className="hidden sm:inline">
                                      En az {game.minPlayers} kişi gerekli
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span className="sm:hidden">Seç →</span>
                                    <span className="hidden sm:inline">Oyunu Seç →</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
              {/* GERİ BİLDİRİM & OYUN FİKRİ KARTI */}
              {appConfig.features.gameIdeasEnabled && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      sound.select();
                      openFeedbackModal({
                        initialType: 'idea',
                        initialGameId: 'general',
                      });
                    }}
                    className="group w-full text-left p-4 sm:p-5 rounded-3xl border-2 border-dashed border-indigo-400/55 dark:border-indigo-500/40 bg-gradient-to-r from-indigo-500/8 via-violet-500/8 to-amber-500/8 hover:from-indigo-500/15 hover:to-amber-500/15 hover:border-indigo-500 transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bento-press cursor-pointer"
                  >
                    <div className="flex items-start sm:items-center gap-3.5">
                      <div className="w-11 h-11 rounded-2xl bg-indigo-500/15 border border-indigo-400/35 flex items-center justify-center text-2xl shrink-0 group-hover:scale-110 transition-transform">
                        💡
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base sm:text-lg font-black text-zinc-900 dark:text-white">
                            Aradığın bir oyun mu var?
                          </h3>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                            Fikir Atölyesi &amp; Geri Bildirim
                          </span>
                        </div>
                        <p className="text-xs text-zinc-600 dark:text-zinc-300">
                          Aklındaki oyunu birkaç soruda birlikte şekillendirip gönder — ya da tek dokunuşla hata ve iyileştirme bildir!
                        </p>
                      </div>
                    </div>

                    <span className="self-end sm:self-center shrink-0 px-4 py-2 rounded-full bg-indigo-600 group-hover:bg-indigo-500 text-white font-display font-extrabold text-xs shadow-[0_3px_0_#312e81] transition">
                      Atölyeyi Aç →
                    </span>
                  </button>
                </div>
              )}
            </section>
            )}
          </main>
        )}
      </div>

      {appConfig.features.reactionsEnabled && (
        <ReactionDock
          reactions={activeReactions}
          reactionsByCode={allReactionsByCode}
          onReact={handleSendReaction}
          cooldown={reactionCooldown}
        />
      )}
      <PoweredByBadge
        version={currentVersion}
        updateAvailable={updateAvailable}
        onOpenWhatsNew={openWhatsNew}
      />
      {updateOverlays}
    </div>
    </MatchSummaryContext.Provider>
  );
}