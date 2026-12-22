import { useEffect, useMemo, useState } from 'react';
import type { GameConfigOverride, GlobalAppConfig } from '../core/configSchema';
import {
  formatFirebaseAuthError,
  isInAppBrowser,
  signInWithGoogle,
  signOutToGuest,
  type AuthErrorInfo,
} from '../core/firebase';
import { MATCH_SUMMARY_TONE_OPTIONS } from '../core/referee';
import { applyTheme, getInitialTheme, type ThemeMode } from '../core/theme';
import { useAdminAuth } from '../core/useAdminAuth';
import { useAppConfig } from '../core/useAppConfig';
import { extractYoutubeVideoId } from '../core/youtube';
import {
  saveGlobalConfig,
  subscribeAdminsList,
  subscribeFeedbackItems,
  subscribeLiveRooms,
  subscribePushLogs,
  subscribePushSubscriptions,
  subscribeRegisteredUsers,
  type AdminFeedbackItem,
  type AdminPushLog,
  type LiveRoomSummary,
} from './adminService';
import type { PushSubscriptionDoc } from '../core/pushNotifications';
import type { UserProfile } from '../core/types';
import { AdminsBackupTab } from './components/AdminsBackupTab';
import { AvatarsReactionsTab } from './components/AvatarsReactionsTab';
import { GameStudioTab } from './components/GameStudioTab';
import { NotificationsTab } from './components/NotificationsTab';
import { RoomInspectorDrawer } from './components/RoomInspectorDrawer';
import { RoomsAndIdeasTab } from './components/RoomsAndIdeasTab';
import { SystemTab } from './components/SystemTab';
import { UsersTab } from './components/UsersTab';

type AdminTabId =
  | 'overview'
  | 'users'
  | 'games'
  | 'avatars-reactions'
  | 'system'
  | 'notifications'
  | 'rooms'
  | 'admins';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface AdminDashboardProps {
  onNavigateLobby: () => void;
}

function stableSerialize(cfg: GlobalAppConfig): string {
  const { updatedAt: _uAt, updatedBy: _uBy, ...rest } = cfg;
  void _uAt;
  void _uBy;
  return JSON.stringify(rest);
}

export default function AdminDashboard({ onNavigateLobby }: AdminDashboardProps) {
  const authState = useAdminAuth(true);
  const { config: liveConfig, loaded: configLoaded } = useAppConfig();

  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [activeTab, setActiveTab] = useState<AdminTabId>('overview');
  const [draft, setDraft] = useState<GlobalAppConfig>(() => liveConfig);
  const [hasLocalEdits, setHasLocalEdits] = useState(false);
  const [saving, setSaving] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<AuthErrorInfo | null>(null);
  const inAppBrowser = useMemo(() => isInAppBrowser(), []);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [rooms, setRooms] = useState<LiveRoomSummary[]>([]);
  const [feedbackItems, setFeedbackItems] = useState<AdminFeedbackItem[]>([]);
  const [roomsTabSection, setRoomsTabSection] = useState<'rooms' | 'feedback'>('rooms');
  const [adminEmails, setAdminEmails] = useState<string[]>([]);
  const [pushSubscriptions, setPushSubscriptions] = useState<PushSubscriptionDoc[]>([]);
  const [pushLogs, setPushLogs] = useState<AdminPushLog[]>([]);
  const [registeredUsers, setRegisteredUsers] = useState<UserProfile[]>([]);
  const [inspectedRoomCode, setInspectedRoomCode] = useState<string | null>(null);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  // Canlı config güncellendiğinde kullanıcı taslakta değişiklik yapmadıysa taslağı senkronize et
  useEffect(() => {
    if (!hasLocalEdits && configLoaded) {
      setDraft(liveConfig);
    }
  }, [liveConfig, configLoaded, hasLocalEdits]);

  // Yalnızca doğrulanmış admin olduğunda odaları, geri bildirimleri, yetkili listesini ve push abonelerini canlı dinle
  useEffect(() => {
    if (!authState.isAdmin) {
      setRooms([]);
      setFeedbackItems([]);
      setAdminEmails([]);
      setPushSubscriptions([]);
      setPushLogs([]);
      setRegisteredUsers([]);
      return;
    }

    const unsubRooms = subscribeLiveRooms(setRooms);
    const unsubFeedback = subscribeFeedbackItems(setFeedbackItems);
    const unsubAdmins = subscribeAdminsList(setAdminEmails);
    const unsubPushSubs = subscribePushSubscriptions(setPushSubscriptions);
    const unsubPushLogs = subscribePushLogs(setPushLogs);
    const unsubUsers = subscribeRegisteredUsers(setRegisteredUsers);

    return () => {
      unsubRooms();
      unsubFeedback();
      unsubAdmins();
      unsubPushSubs();
      unsubPushLogs();
      unsubUsers();
    };
  }, [authState.isAdmin]);

  const hasUnsavedChanges = useMemo(
    () => stableSerialize(draft) !== stableSerialize(liveConfig),
    [draft, liveConfig]
  );

  function notify(message: string, tone: 'success' | 'error' | 'info' = 'success') {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3400);
  }

  function handleChangeDraft(updater: (prev: GlobalAppConfig) => GlobalAppConfig) {
    setHasLocalEdits(true);
    setDraft((prev) => updater(prev));
  }

  function handleChangeGame(
    gameId: string,
    updater: (prev: GameConfigOverride) => GameConfigOverride
  ) {
    setHasLocalEdits(true);
    setDraft((prev) => ({
      ...prev,
      games: {
        ...prev.games,
        [gameId]: updater(prev.games[gameId]),
      },
    }));
  }

  function handleReplaceDraft(next: GlobalAppConfig) {
    setHasLocalEdits(true);
    setDraft(next);
  }

  function handleDiscardDraft() {
    setDraft(liveConfig);
    setHasLocalEdits(false);
    notify('Kaydedilmemiş değişiklikler geri alındı.', 'info');
  }

  async function handleSaveToLive() {
    if (!authState.isAdmin || !authState.email || saving) return;
    setSaving(true);
    try {
      await saveGlobalConfig(draft, authState.email);
      setHasLocalEdits(false);
      notify('Tüm ayarlar canlıya kaydedildi ve oyunculara anında yansıdı!', 'success');
    } catch (err) {
      console.error('Save global config failed:', err);
      notify('Ayarlar kaydedilemedi. Yetkilerinizi ve bağlantınızı kontrol edin.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleGoogleLogin() {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    setAuthBusy(true);
    try {
      await signOutToGuest();
      onNavigateLobby();
    } finally {
      setAuthBusy(false);
    }
  }

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  // --- YÜKLENİYOR EKRANI ---
  if (authState.checking) {
    return (
      <div className="min-h-screen bg-zinc-100 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600/15 border border-indigo-500/35 flex items-center justify-center text-xl animate-pulse">
            🛡️
          </div>
          <p className="text-xs font-bold text-zinc-500 dark:text-zinc-400">
            Yetki doğrulanıyor...
          </p>
        </div>
      </div>
    );
  }

  // --- GİRİŞ / YETKİ KAPISI ---
  if (!authState.isAdmin) {
    return (
      <div className="min-h-screen bg-zinc-100 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl p-7 space-y-6">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-400/30">
              🛡️ Stüdyo Konsolu
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="px-3 py-1 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-bold cursor-pointer"
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-white">
              Game Hub Stüdyo
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Canlı yapılandırma, oyun dengeleri ve oda yönetimine erişmek için yetkili Google hesabınızla oturum açın.
            </p>
          </div>

          {authState.isGoogleSignedIn && !authState.isAdmin && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-xs font-bold text-rose-700 dark:text-rose-300 space-y-1">
              <div>⛔ Yetkisiz Hesap</div>
              <div className="font-normal opacity-90">
                <b>{authState.email}</b> hesabının yönetim yetkisi bulunmuyor. Farklı bir yetkili hesapla deneyin.
              </div>
            </div>
          )}

          {(authError || authState.redirectError) && (
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs font-bold text-amber-800 dark:text-amber-200">
              <div>{(authError || authState.redirectError)?.message}</div>
              {(authError || authState.redirectError)?.code && (
                <div className="mt-1 text-[10px] font-mono opacity-75">
                  Kod: {(authError || authState.redirectError)?.code}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleGoogleLogin()}
              className="w-full py-3 px-4 rounded-2xl bg-zinc-900 dark:bg-white hover:bg-zinc-800 dark:hover:bg-zinc-200 text-white dark:text-zinc-950 font-extrabold text-sm flex items-center justify-center gap-2.5 transition cursor-pointer disabled:opacity-50"
            >
              <span>🔐</span>
              <span>{authBusy ? 'Bağlanıyor...' : 'Google ile Devam Et'}</span>
            </button>

            {inAppBrowser && (
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 text-center leading-snug">
                Google girişi için sayfayı Chrome veya Safari'de açın.
              </p>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onNavigateLobby}
                className="flex-1 py-2.5 px-4 rounded-2xl bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-300 transition cursor-pointer"
              >
                ← Lobiye Dön
              </button>
              {authState.isGoogleSignedIn && (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleSignOut()}
                  className="py-2.5 px-4 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-xs font-bold text-rose-600 dark:text-rose-300 transition cursor-pointer"
                >
                  Çıkış Yap
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- CANLI METRİKLER ---
  const totalOnlinePlayers = rooms.reduce((sum, r) => sum + r.playerCount + r.spectatorCount, 0);
  const gameValues = Object.values(draft.games);
  const activeGamesCount = gameValues.filter((g) => g.status === 'active').length;
  const comingSoonGamesCount = gameValues.filter((g) => g.status === 'coming_soon').length;
  const maintenanceGamesCount = gameValues.filter((g) => g.status === 'maintenance').length;
  const hiddenGamesCount = gameValues.filter((g) => g.status === 'hidden').length;
  const pendingFeedbackCount = feedbackItems.filter(
    (i) => i.status === 'new' || i.status === 'in_progress'
  ).length;
  const openBugsCount = feedbackItems.filter(
    (i) => i.type === 'bug' && (i.status === 'new' || i.status === 'in_progress')
  ).length;

  const navItems: Array<{ id: AdminTabId; icon: string; label: string; badge?: number }> = [
    { id: 'overview', icon: '📊', label: 'Genel Bakış' },
    {
      id: 'users',
      icon: '👥',
      label: 'Kullanıcılar',
      badge: registeredUsers.length || undefined,
    },
    { id: 'games', icon: '🎮', label: 'Oyun Stüdyosu' },
    { id: 'avatars-reactions', icon: '🎭', label: 'Avatar & Reaksiyon' },
    { id: 'system', icon: '⚙️', label: 'Sistem & Duyuru' },
    {
      id: 'notifications',
      icon: '📣',
      label: 'Bildirimler',
      badge: pushSubscriptions.length || undefined,
    },
    {
      id: 'rooms',
      icon: '🏠',
      label: 'Odalar & Bildirimler',
      badge: pendingFeedbackCount || undefined,
    },
    { id: 'admins', icon: '🛡️', label: 'Yetkililer & Yedek' },
  ];

  const currentTabMeta = navItems.find((n) => n.id === activeTab) || navItems[0];

  return (
    <div className="min-h-screen bg-zinc-100 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 flex flex-col lg:flex-row">
      {/* MASAÜSTÜ SABİT SOL NAVİGASYON */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-[#101014] border-r border-zinc-200 dark:border-zinc-800/90 z-30">
        <div className="p-5 border-b border-zinc-200/80 dark:border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center text-lg shadow-md">
              🎮
            </div>
            <div>
              <div className="text-sm font-black tracking-tight text-zinc-900 dark:text-white">
                Game Hub Stüdyo
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Canlı Konfigürasyon
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-extrabold flex items-center justify-between gap-2 transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className="text-sm">{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                {item.badge ? (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-black ${
                      active
                        ? 'bg-white text-indigo-700'
                        : 'bg-amber-400 text-zinc-950'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-2.5">
          <div className="p-2.5 rounded-xl bg-zinc-100/90 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 space-y-0.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                {authState.isRootAdmin ? '👑 Root Yönetici' : '🛡️ Yönetici'}
              </span>
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
            </div>
            <div className="text-[11px] font-bold text-zinc-700 dark:text-zinc-300 truncate">
              {authState.email}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onNavigateLobby}
              className="py-2 px-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-[11px] font-extrabold text-zinc-700 dark:text-zinc-200 transition cursor-pointer"
            >
              ← Lobi
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="py-2 px-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-[11px] font-extrabold text-rose-600 dark:text-rose-300 transition cursor-pointer"
            >
              Çıkış
            </button>
          </div>
        </div>
      </aside>

      {/* ANA İÇERİK ALANI */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* ÜST HEADER */}
        <header className="sticky top-0 z-20 bg-white/90 dark:bg-[#101014]/90 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800/90 px-4 sm:px-6 py-3">
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-zinc-900 dark:text-white truncate">
                  {currentTabMeta.icon} {currentTabMeta.label}
                </h1>
                {hasUnsavedChanges && (
                  <span className="hidden sm:inline-flex text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/45">
                    Taslak Değişti
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                title={theme === 'dark' ? 'Aydınlık Tema' : 'Karanlık Tema'}
                className="px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-bold cursor-pointer"
              >
                {theme === 'dark' ? '☀️' : '🌙'}
              </button>

              <button
                type="button"
                onClick={onNavigateLobby}
                className="px-3.5 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold transition cursor-pointer"
              >
                ← Lobiye Dön
              </button>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="lg:hidden px-3 py-1.5 rounded-full bg-rose-500/10 border border-rose-400/30 text-rose-600 dark:text-rose-300 text-xs font-bold cursor-pointer"
              >
                Çıkış
              </button>
            </div>
          </div>

          {/* MOBİL KAYDIRILABİLİR ÜST SEKME ÇUBUĞU */}
          <div className="lg:hidden mt-2.5 -mx-1 px-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-extrabold border transition cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  <span>{item.icon}</span>
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-zinc-950 font-mono text-[10px] font-black">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </header>

        {/* GÖVDE */}
        <main className="flex-1 p-4 sm:p-6 pb-28">
          <div className="max-w-6xl mx-auto space-y-5">
            {/* CANLI ÖZET METRİK KARTLARI */}
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 shadow-xs">
                <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
                  <span>Aktif Odalar</span>
                  <span>🏠</span>
                </div>
                <div className="mt-1.5 text-2xl font-black font-mono text-zinc-900 dark:text-white">
                  {rooms.length}
                </div>
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                  {rooms.filter((r) => r.status === 'PLAYING').length} oda şu an oyunda
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className="text-left p-4 rounded-2xl bg-white dark:bg-[#141418] hover:border-indigo-400/60 border border-zinc-200/90 dark:border-zinc-800 shadow-xs transition cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
                  <span>Kayıtlı Kullanıcı</span>
                  <span>👥</span>
                </div>
                <div className="mt-1.5 text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400">
                  {registeredUsers.length}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
                  Kullanıcıları Gör →
                </div>
              </button>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 shadow-xs">
                <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
                  <span>Anlık Oyuncu</span>
                  <span>👥</span>
                </div>
                <div className="mt-1.5 text-2xl font-black font-mono text-zinc-900 dark:text-white">
                  {totalOnlinePlayers}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
                  Oda limiti: maks. {draft.room.maxPlayersPerRoom} kişi
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 shadow-xs">
                <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
                  <span>Oyun Vitrini</span>
                  <span>🎮</span>
                </div>
                <div className="mt-1.5 text-2xl font-black font-mono text-zinc-900 dark:text-white">
                  {activeGamesCount}
                  <span className="text-sm font-bold text-zinc-400">/{gameValues.length}</span>
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
                  {comingSoonGamesCount > 0 ? `${comingSoonGamesCount} yakında • ` : ''}
                  {maintenanceGamesCount} bakım • {hiddenGamesCount} gizli
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setRoomsTabSection('feedback');
                  setActiveTab('rooms');
                }}
                className="text-left p-4 rounded-2xl bg-white dark:bg-[#141418] hover:border-indigo-400/60 border border-zinc-200/90 dark:border-zinc-800 shadow-xs transition cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
                  <span>Açık Geri Bildirim</span>
                  <span>📬</span>
                </div>
                <div className="mt-1.5 text-2xl font-black font-mono text-zinc-900 dark:text-white">
                  {pendingFeedbackCount}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
                  {openBugsCount > 0
                    ? `${openBugsCount} açık hata • Toplam ${feedbackItems.length}`
                    : `Toplam ${feedbackItems.length} kayıt →`}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('notifications')}
                className="text-left p-4 rounded-2xl bg-white dark:bg-[#141418] hover:border-indigo-400/60 border border-zinc-200/90 dark:border-zinc-800 shadow-xs transition cursor-pointer col-span-2 sm:col-span-1"
              >
                <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
                  <span>Bildirim Abonesi</span>
                  <span>📣</span>
                </div>
                <div className="mt-1.5 text-2xl font-black font-mono text-indigo-600 dark:text-indigo-400">
                  {pushSubscriptions.length}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
                  Bildirim Merkezini Aç →
                </div>
              </button>
            </section>

            {/* SEKME İÇERİKLERİ */}
            {activeTab === 'overview' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Hızlı Sistem Anahtarları */}
                <div className="lg:col-span-7 p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-black text-zinc-900 dark:text-white">
                        ⚡ Hızlı Sistem Kontrolleri
                      </h2>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Kritik özellikleri tek dokunuşla açın veya kapatın.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('system')}
                      className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Tüm Ayarlar →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        ['voiceChatEnabled', '🎙️ Sesli Sohbet'],
                        ['marathonEnabled', '🏆 Parti Maratonu'],
                        ['gameIdeasEnabled', '💬 Geri Bildirim & Fikir'],
                        ['reactionsEnabled', '😂 Anlık Tepkiler'],
                        ['matchSummaryEnabled', '✨ Oyun Değerlendirmesi'],
                        ['shareCardEnabled', '📸 Skor Kartı'],
                      ] as const
                    ).map(([key, label]) => {
                      const on = draft.features[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() =>
                            handleChangeDraft((prev) => ({
                              ...prev,
                              features: { ...prev.features, [key]: !prev.features[key] },
                            }))
                          }
                          className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-extrabold transition cursor-pointer ${
                            on
                              ? 'bg-emerald-500/10 border-emerald-500/35 text-zinc-900 dark:text-white'
                              : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-500'
                          }`}
                        >
                          <span>{label}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              on
                                ? 'bg-emerald-500 text-zinc-950'
                                : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                            }`}
                          >
                            {on ? 'AÇIK' : 'KAPALI'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Hızlı Değerlendirme Tonu Seçici */}
                  <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                        ✨ Değerlendirme Tonu
                      </span>
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {MATCH_SUMMARY_TONE_OPTIONS.find(
                          (o) => o.id === draft.room.matchSummaryTone
                        )?.label || 'Karışık'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {MATCH_SUMMARY_TONE_OPTIONS.map((opt) => {
                        const active = draft.room.matchSummaryTone === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              handleChangeDraft((prev) => ({
                                ...prev,
                                room: { ...prev.room, matchSummaryTone: opt.id },
                              }))
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                              active
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:border-indigo-400'
                            }`}
                          >
                            {opt.icon} {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Duyuru Durumu */}
                  <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-zinc-900 dark:text-white flex flex-wrap items-center gap-1.5">
                        <span>
                          📢 Duyuru Bandı: {draft.announcement.enabled ? 'Yayında' : 'Kapalı'}
                        </span>
                        {draft.announcement.musicEnabled &&
                          extractYoutubeVideoId(draft.announcement.musicYoutubeUrl) && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-400/35">
                              🎵 Müzik Açık
                            </span>
                          )}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {draft.announcement.text.trim()
                          ? draft.announcement.text.trim()
                          : draft.announcement.musicEnabled &&
                            extractYoutubeVideoId(draft.announcement.musicYoutubeUrl)
                          ? `🎵 ${
                              (
                                draft.announcement.musicHeading ||
                                draft.announcement.musicTitle ||
                                ''
                              ).trim() || 'Müzik'
                            } — ${
                              (draft.announcement.musicTrackTitle || '').trim() ||
                              (draft.announcement.musicAutoTitle || '').trim() ||
                              'İsimsiz Parça'
                            }`
                          : 'Henüz duyuru metni girilmedi.'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('system')}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold shrink-0 cursor-pointer"
                    >
                      Düzenle
                    </button>
                  </div>
                </div>

                {/* Son Odalar & Hızlı Vitrin Özeti */}
                <div className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-black text-zinc-900 dark:text-white">
                      🏠 Son Aktif Odalar
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('rooms')}
                      className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Tümü ({rooms.length}) →
                    </button>
                  </div>

                  {rooms.length === 0 ? (
                    <div className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
                      Şu an açık oda yok.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {rooms.slice(0, 5).map((r) => (
                        <button
                          key={r.roomCode}
                          type="button"
                          onClick={() => setInspectedRoomCode(r.roomCode)}
                          className="w-full text-left p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 hover:bg-indigo-50/80 dark:hover:bg-indigo-500/10 border border-zinc-200 dark:border-zinc-800 hover:border-indigo-400/50 flex items-center justify-between gap-2 text-xs transition cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-black text-indigo-600 dark:text-indigo-400">
                              {r.roomCode}
                            </span>
                            <span className="font-bold text-zinc-800 dark:text-zinc-200 truncate">
                              {r.gameId || 'Lobi'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                              👥 {r.playerCount} • {r.status}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold">
                              👁️ İzle
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>Son yayınlayan:</span>
                    <span className="font-mono font-bold text-zinc-700 dark:text-zinc-300 truncate max-w-[180px]">
                      {liveConfig.updatedBy || 'Varsayılan şema'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'users' && <UsersTab users={registeredUsers} />}

            {activeTab === 'games' && (
              <GameStudioTab
                draft={draft}
                adminEmail={authState.email || ''}
                onChangeGame={handleChangeGame}
                onNotify={notify}
              />
            )}

            {activeTab === 'avatars-reactions' && (
              <AvatarsReactionsTab
                draft={draft}
                onChangeDraft={handleChangeDraft}
                onNotify={notify}
              />
            )}

            {activeTab === 'system' && (
              <SystemTab draft={draft} onChangeDraft={handleChangeDraft} />
            )}

            {activeTab === 'notifications' && (
              <NotificationsTab
                subscriptions={pushSubscriptions}
                logs={pushLogs}
                adminEmail={authState.email || ''}
                onNotify={notify}
              />
            )}

            {activeTab === 'rooms' && (
              <RoomsAndIdeasTab
                rooms={rooms}
                feedbackItems={feedbackItems}
                initialSection={roomsTabSection}
                adminEmail={authState.email || ''}
                onInspectRoom={(code) => setInspectedRoomCode(code)}
                onNotify={notify}
              />
            )}

            {activeTab === 'admins' && (
              <AdminsBackupTab
                draft={draft}
                isRootAdmin={authState.isRootAdmin}
                adminEmail={authState.email || ''}
                adminEmails={adminEmails}
                onReplaceDraft={handleReplaceDraft}
                onNotify={notify}
              />
            )}
          </div>
        </main>
      </div>

      {/* KAYDEDİLMEMİŞ DEĞİŞİKLİKLER YÜZEN ÇUBUĞU */}
      {hasUnsavedChanges && (
        <div className="fixed bottom-4 inset-x-3 lg:left-68 lg:right-6 z-40 flex justify-center pointer-events-none">
          <div className="pointer-events-auto w-full max-w-2xl px-4 py-3 rounded-2xl bg-zinc-900/95 dark:bg-zinc-950/95 text-white border border-indigo-500/50 shadow-2xl backdrop-blur-md flex flex-wrap items-center justify-between gap-3 animate-fade-in-up">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <span className="text-xs sm:text-sm font-bold truncate">
                Kaydedilmemiş değişiklikler var
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={handleDiscardDraft}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                Geri Al
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveToLive()}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black shadow-sm transition cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Kaydediliyor...' : '✨ Canlıya Kaydet'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CANLI ODA İZLEYİCİ ÇEKMECESİ */}
      <RoomInspectorDrawer
        roomCode={inspectedRoomCode}
        onClose={() => setInspectedRoomCode(null)}
        onNotify={notify}
      />

      {/* TOAST BİLDİRİMİ */}
      {toast && (
        <div className="fixed top-4 right-4 z-50 max-w-sm animate-pop-in">
          <div
            className={`px-4 py-3 rounded-2xl border shadow-xl text-xs sm:text-sm font-bold backdrop-blur-md ${
              toast.tone === 'success'
                ? 'bg-emerald-600 text-white border-emerald-400/50'
                : toast.tone === 'error'
                ? 'bg-rose-600 text-white border-rose-400/50'
                : 'bg-zinc-900 text-white border-zinc-700'
            }`}
          >
            {toast.message}
          </div>
        </div>
      )}
    </div>
  );
}
