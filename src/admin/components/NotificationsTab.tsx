import { useMemo, useState } from 'react';
import {
  usePushNotifications,
  type PushPlatform,
  type PushSubscriptionDoc,
} from '../../core/pushNotifications';
import {
  deletePushSubscriptionAsAdmin,
  deletePushSubscriptionsBatchAsAdmin,
  logPushSendAsAdmin,
  sendPushBatchAsAdmin,
  type AdminPushLog,
  type PushTargetMode,
  type SendPushBatchResponse,
} from '../adminService';

interface NotificationsTabProps {
  subscriptions: PushSubscriptionDoc[];
  logs: AdminPushLog[];
  adminEmail: string;
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

interface QuickTemplate {
  id: string;
  label: string;
  title: string;
  body: string;
  url?: string;
}

const QUICK_TEMPLATES: QuickTemplate[] = [
  {
    id: 'game-night',
    label: '🔥 Oyun gecesi başlıyor!',
    title: '🔥 Oyun gecesi başlıyor!',
    body: 'Ekip toplanıyor! Hemen masaya katıl, ilk tur başlamak üzere.',
    url: '/',
  },
  {
    id: 'new-game',
    label: '🎉 Yeni oyun yayında!',
    title: '🎉 Yeni oyun yayında!',
    body: "Game Hub'a yepyeni bir parti oyunu eklendi. Girip ilk deneyenlerden ol!",
    url: '/',
  },
  {
    id: 'join-room',
    label: '⚡ Odaya gelin, başlıyoruz!',
    title: '⚡ Odaya gelin, başlıyoruz!',
    body: 'Oda kuruldu, herkes hazır. Bildirime dokunup doğrudan masaya katıl!',
  },
];

const PLATFORM_META: Record<
  PushPlatform,
  { icon: string; label: string; badgeClass: string }
> = {
  android: {
    icon: '🤖',
    label: 'Android',
    badgeClass:
      'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-400/35',
  },
  ios: {
    icon: '🍎',
    label: 'iOS',
    badgeClass:
      'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-400/35',
  },
  desktop: {
    icon: '💻',
    label: 'Masaüstü',
    badgeClass:
      'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-400/35',
  },
};

function resolveTargetUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '/';
  if (/^[A-Za-z0-9]{4}$/.test(trimmed)) {
    return `/?room=${trimmed.toUpperCase()}`;
  }
  if (trimmed.startsWith('/')) return trimmed;
  if (trimmed.startsWith('?')) return `/${trimmed}`;
  try {
    const parsed = new URL(trimmed);
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || '/';
  } catch {
    return '/';
  }
}

function formatDateTime(ts: number): string {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatRelativeTime(ts: number): string {
  if (!ts) return 'Bilinmiyor';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Az önce';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} sa önce`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} gün önce`;
  return formatDateTime(ts);
}

export function NotificationsTab({
  subscriptions,
  logs,
  adminEmail,
  onNotify,
}: NotificationsTabProps) {
  const adminFallbackName = adminEmail.split('@')[0] || 'Yönetici';
  const myPush = usePushNotifications({
    playerName: adminFallbackName,
    isAdminDevice: true,
  });

  const [title, setTitle] = useState('🔥 Oyun gecesi başlıyor!');
  const [body, setBody] = useState(
    'Ekip toplanıyor! Hemen masaya katıl, ilk tur başlamak üzere.'
  );
  const [targetInput, setTargetInput] = useState('');
  const [audienceMode, setAudienceMode] = useState<'all' | 'selected'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [platformFilter, setPlatformFilter] = useState<'all' | PushPlatform>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sending, setSending] = useState(false);
  const [testingSelf, setTestingSelf] = useState(false);
  const [confirmBroadcast, setConfirmBroadcast] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<
    (SendPushBatchResponse & { cleanedCount: number; mode: PushTargetMode }) | null
  >(null);

  const resolvedUrl = useMemo(() => resolveTargetUrlInput(targetInput), [targetInput]);

  const platformCounts = useMemo(() => {
    let android = 0;
    let ios = 0;
    let desktop = 0;
    for (const s of subscriptions) {
      if (s.platform === 'android') android += 1;
      else if (s.platform === 'ios') ios += 1;
      else desktop += 1;
    }
    return { android, ios, desktop };
  }, [subscriptions]);

  const validSelectedIds = useMemo(() => {
    const existingSet = new Set(subscriptions.map((s) => s.id));
    return selectedIds.filter((id) => existingSet.has(id));
  }, [selectedIds, subscriptions]);

  const filteredSubs = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return subscriptions.filter((s) => {
      if (platformFilter !== 'all' && s.platform !== platformFilter) return false;
      if (!q) return true;
      const hay = `${s.playerName} ${s.userAgentShort} ${s.platform} ${s.id}`.toLocaleLowerCase(
        'tr-TR'
      );
      return hay.includes(q);
    });
  }, [subscriptions, platformFilter, searchQuery]);

  const mySubscriptionDoc = useMemo(
    () => (myPush.subId ? subscriptions.find((s) => s.id === myPush.subId) || null : null),
    [myPush.subId, subscriptions]
  );

  const targetSubscriptions = useMemo(() => {
    if (audienceMode === 'selected') {
      const set = new Set(validSelectedIds);
      return subscriptions.filter((s) => set.has(s.id));
    }
    return subscriptions;
  }, [audienceMode, validSelectedIds, subscriptions]);

  function toggleSelect(id: string) {
    setConfirmBroadcast(false);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleSelectAllFiltered() {
    setConfirmBroadcast(false);
    const ids = filteredSubs.map((s) => s.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
    setAudienceMode('selected');
  }

  function handleClearSelection() {
    setConfirmBroadcast(false);
    setSelectedIds([]);
  }

  function applyTemplate(tpl: QuickTemplate) {
    setConfirmBroadcast(false);
    setTitle(tpl.title);
    setBody(tpl.body);
    if (tpl.url !== undefined) {
      setTargetInput(tpl.url === '/' ? '' : tpl.url);
    }
  }

  async function executeSend(
    targets: PushSubscriptionDoc[],
    mode: PushTargetMode
  ) {
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody) {
      onNotify('Başlık ve mesaj alanlarını doldurun.', 'error');
      return;
    }
    if (targets.length === 0) {
      onNotify('Gönderilecek hedef cihaz bulunamadı.', 'error');
      return;
    }

    const isTest = mode === 'test';
    if (isTest) setTestingSelf(true);
    else setSending(true);
    setConfirmBroadcast(false);

    try {
      const tag = `gamehub-${mode}-${Date.now()}`;
      const res = await sendPushBatchAsAdmin({
        title: cleanTitle,
        body: cleanBody,
        url: resolvedUrl,
        tag,
        subscriptions: targets,
      });

      let cleanedCount = 0;
      if (res.expiredIds.length > 0) {
        try {
          cleanedCount = await deletePushSubscriptionsBatchAsAdmin(res.expiredIds);
        } catch (cleanErr) {
          console.warn('Expired push subscriptions cleanup failed:', cleanErr);
        }
      }

      try {
        await logPushSendAsAdmin({
          title: cleanTitle,
          body: cleanBody,
          url: resolvedUrl,
          tag,
          targetMode: mode,
          targetCount: targets.length,
          sentCount: res.sentCount,
          failedCount: res.failedCount,
          expiredCleanedCount: cleanedCount,
          senderEmail: adminEmail,
        });
      } catch (logErr) {
        console.warn('Push log write failed:', logErr);
      }

      setLastResult({
        ...res,
        cleanedCount,
        mode,
      });

      if (res.sentCount > 0 && res.failedCount === 0) {
        onNotify(
          isTest
            ? 'Test bildirimi bu cihaza gönderildi!'
            : `${res.sentCount} cihaza bildirim başarıyla gönderildi!`,
          'success'
        );
      } else if (res.sentCount > 0) {
        onNotify(
          `${res.sentCount} cihaz başarılı, ${res.failedCount} başarısız${
            cleanedCount > 0 ? ` (${cleanedCount} eski kayıt temizlendi)` : ''
          }.`,
          'info'
        );
      } else {
        onNotify(
          `Gönderim başarısız (${res.failedCount} hata). Detayları aşağıdan kontrol edin.`,
          'error'
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Bildirim gönderilirken bir hata oluştu.';
      onNotify(msg, 'error');
    } finally {
      setSending(false);
      setTestingSelf(false);
    }
  }

  async function handleSubscribeAdminDevice() {
    const res = await myPush.subscribe();
    if (res.ok) {
      onNotify('Bu cihaz yönetici test cihazı olarak abone edildi!', 'success');
    } else if (res.error) {
      onNotify(res.error, 'error');
    }
  }

  async function handleDeleteSub(sub: PushSubscriptionDoc) {
    setDeletingId(sub.id);
    try {
      await deletePushSubscriptionAsAdmin(sub.id);
      setSelectedIds((prev) => prev.filter((id) => id !== sub.id));
      onNotify(
        `${sub.playerName || 'İsimsiz cihaz'} kaydı abonelik listesinden kaldırıldı.`,
        'info'
      );
    } catch (err: unknown) {
      onNotify(
        err instanceof Error ? err.message : 'Cihaz kaydı silinemedi.',
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  }

  const canSendMain =
    !sending &&
    !testingSelf &&
    title.trim().length > 0 &&
    body.trim().length > 0 &&
    targetSubscriptions.length > 0;

  return (
    <div className="space-y-5">
      {/* 1. ABONE ÖZETİ & PLATFORM DAĞILIMI */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
            <span>Toplam Abone Cihaz</span>
            <span>📣</span>
          </div>
          <div className="mt-1.5 text-2xl font-black font-mono text-zinc-900 dark:text-white">
            {subscriptions.length}
          </div>
          <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold mt-0.5">
            {logs.length} son gönderim kaydı
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
            <span>Android</span>
            <span>🤖</span>
          </div>
          <div className="mt-1.5 text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
            {platformCounts.android}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
            Chrome / PWA cihazları
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
            <span>iOS (iPhone / iPad)</span>
            <span>🍎</span>
          </div>
          <div className="mt-1.5 text-2xl font-black font-mono text-sky-600 dark:text-sky-400">
            {platformCounts.ios}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
            Ana Ekran PWA cihazları
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
            <span>Masaüstü</span>
            <span>💻</span>
          </div>
          <div className="mt-1.5 text-2xl font-black font-mono text-violet-600 dark:text-violet-400">
            {platformCounts.desktop}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
            Windows / macOS / Linux
          </div>
        </div>
      </section>

      {/* 2. BİLDİRİM OLUŞTURUCU + CANLI KİLİT EKRANI ÖNİZLEMESİ */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* SOL: FORM */}
        <div className="lg:col-span-7 p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-zinc-900 dark:text-white">
                ✉️ Yeni Bildirim Gönder
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Hazır şablon seç veya kendi duyurunu yazıp tek tıkla gönder.
              </p>
            </div>
          </div>

          {/* HIZLI ŞABLONLAR */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Hızlı Şablonlar
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-900 hover:bg-indigo-500/15 border border-zinc-200 dark:border-zinc-800 hover:border-indigo-400/50 text-xs font-bold text-zinc-700 dark:text-zinc-200 transition cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* BAŞLIK */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-zinc-700 dark:text-zinc-300">
              <label htmlFor="push-title">Başlık</label>
              <span className="font-mono text-[11px] text-zinc-400">
                {title.length}/120
              </span>
            </div>
            <input
              id="push-title"
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => {
                setConfirmBroadcast(false);
                setTitle(e.target.value);
              }}
              placeholder="Örn: 🔥 Oyun gecesi başlıyor!"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* MESAJ */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-zinc-700 dark:text-zinc-300">
              <label htmlFor="push-body">Mesaj</label>
              <span className="font-mono text-[11px] text-zinc-400">
                {body.length}/500
              </span>
            </div>
            <textarea
              id="push-body"
              rows={3}
              maxLength={500}
              value={body}
              onChange={(e) => {
                setConfirmBroadcast(false);
                setBody(e.target.value);
              }}
              placeholder="Oyuncuların telefonunda görünecek kısa ve samimi mesaj..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500 resize-y"
            />
          </div>

          {/* HEDEF ODA KODU / URL */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-300">
              <label htmlFor="push-url">Hedef Oda Kodu veya URL (Opsiyonel)</label>
              <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-400/30">
                {resolvedUrl}
              </span>
            </div>
            <input
              id="push-url"
              type="text"
              maxLength={200}
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              placeholder="Örn: ABCD (otomatik /?room=ABCD olur) veya boş bırak"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm font-mono text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* HEDEF KİTLE SEÇİMİ */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirmBroadcast(false);
                setAudienceMode('all');
              }}
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                audienceMode === 'all'
                  ? 'bg-indigo-600/12 border-indigo-500 text-zinc-900 dark:text-white'
                  : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <div className="text-xs font-extrabold">📢 Tüm Cihazlar</div>
              <div className="text-[11px] font-mono mt-0.5 opacity-80">
                {subscriptions.length} kayıtlı cihaz
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setConfirmBroadcast(false);
                setAudienceMode('selected');
              }}
              className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                audienceMode === 'selected'
                  ? 'bg-indigo-600/12 border-indigo-500 text-zinc-900 dark:text-white'
                  : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <div className="text-xs font-extrabold">☑️ Seçili Cihazlar</div>
              <div className="text-[11px] font-mono mt-0.5 opacity-80">
                {validSelectedIds.length} cihaz seçildi
              </div>
            </button>
          </div>

          {/* GÖNDERİM BUTONLARI */}
          <div className="pt-1 flex flex-wrap items-center gap-2.5">
            {!confirmBroadcast ? (
              <button
                type="button"
                disabled={!canSendMain}
                onClick={() => {
                  if (targetSubscriptions.length >= 2) {
                    setConfirmBroadcast(true);
                  } else {
                    void executeSend(targetSubscriptions, audienceMode);
                  }
                }}
                className="flex-1 min-w-[200px] py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white text-sm font-black shadow-sm transition cursor-pointer"
              >
                {sending
                  ? 'Gönderiliyor...'
                  : `🚀 Bildirimi Gönder (${targetSubscriptions.length} Cihaz)`}
              </button>
            ) : (
              <div className="flex-1 min-w-[220px] flex items-center gap-2 p-2 rounded-xl bg-amber-500/12 border border-amber-400/50">
                <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex-1 pl-1">
                  {targetSubscriptions.length} cihaza gönderilsin mi?
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmBroadcast(false)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => void executeSend(targetSubscriptions, audienceMode)}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black cursor-pointer"
                >
                  Evet, Gönder
                </button>
              </div>
            )}

            {/* KENDİME TEST GÖNDER / 1-TIK ABONE OL */}
            {mySubscriptionDoc ? (
              <button
                type="button"
                disabled={sending || testingSelf || !title.trim() || !body.trim()}
                onClick={() => void executeSend([mySubscriptionDoc], 'test')}
                className="py-3 px-4 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-black transition cursor-pointer disabled:opacity-45"
              >
                {testingSelf ? 'Test Gönderiliyor...' : '🧪 Kendime Test Gönder'}
              </button>
            ) : (
              <button
                type="button"
                disabled={myPush.busy || myPush.status === 'unsupported'}
                onClick={() => void handleSubscribeAdminDevice()}
                title="Test bildirimi almak için önce bu cihazı abone yap"
                className="py-3 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-800 dark:text-amber-200 text-xs font-black transition cursor-pointer disabled:opacity-45"
              >
                {myPush.busy ? 'Abone Ediliyor...' : '🔔 Bu Cihazı Abone Yap (Test)'}
              </button>
            )}
          </div>

          {!mySubscriptionDoc && myPush.errorMessage && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/40 text-xs font-semibold text-amber-900 dark:text-amber-200">
              ℹ️ {myPush.errorMessage}
            </div>
          )}

          {/* SON GÖNDERİM SONUÇ KARTI */}
          {lastResult && (
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
                <span className="text-zinc-900 dark:text-white">
                  {lastResult.mode === 'test' ? '🧪 Test Sonucu' : '📊 Son Gönderim Özeti'}
                </span>
                <div className="flex items-center gap-1.5 font-mono">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    ✓ {lastResult.sentCount}
                  </span>
                  {lastResult.failedCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300">
                      ✕ {lastResult.failedCount}
                    </span>
                  )}
                  {lastResult.cleanedCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300">
                      🧹 {lastResult.cleanedCount} temizlendi
                    </span>
                  )}
                </div>
              </div>
              {lastResult.errors.length > 0 && (
                <div className="space-y-1 max-h-28 overflow-y-auto text-[11px] font-mono text-rose-700 dark:text-rose-300">
                  {lastResult.errors.slice(0, 6).map((errItem, idx) => (
                    <div key={`${errItem.id}-${idx}`} className="truncate">
                      • [{errItem.status || 'ERR'}] {errItem.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* SAĞ: CANLI KİLİT EKRANI ÖNİZLEMESİ */}
        <div className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-zinc-900 dark:text-white">
                📱 Canlı Kilit Ekranı Önizlemesi
              </h2>
              <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                CANLI
              </span>
            </div>

            {/* TELEFON KİLİT EKRANI SİMÜLASYONU */}
            <div className="relative overflow-hidden rounded-3xl p-5 bg-gradient-to-br from-slate-900 via-indigo-950 to-zinc-950 border border-zinc-800 text-white shadow-xl space-y-5">
              <div className="text-center space-y-0.5 opacity-90 select-none">
                <div className="text-[11px] font-semibold tracking-wide text-indigo-200/80">
                  Game Hub • Kilit Ekranı
                </div>
                <div className="text-3xl font-black font-mono tracking-tight">
                  {new Date().toLocaleTimeString('tr-TR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>

              {/* BİLDİRİM KARTI */}
              <div className="p-3.5 rounded-2xl bg-white/14 backdrop-blur-md border border-white/20 shadow-lg flex items-start gap-3">
                <img
                  src="/icon-192.png"
                  alt="Game Hub"
                  className="w-10 h-10 rounded-xl shrink-0 shadow-sm"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-200">
                      GAME HUB
                    </span>
                    <span className="text-[10px] text-white/60">şimdi</span>
                  </div>
                  <div className="text-sm font-black text-white leading-snug break-words">
                    {title.trim() || 'Bildirim başlığı burada görünür'}
                  </div>
                  <div className="text-xs text-white/85 leading-relaxed break-words">
                    {body.trim() || 'Oyunculara göndermek istediğin mesaj metni burada görünür.'}
                  </div>
                  {resolvedUrl !== '/' && (
                    <div className="pt-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/35 border border-indigo-300/35 text-[10px] font-mono font-bold text-indigo-100">
                        🔗 {resolvedUrl}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
            <div className="font-extrabold text-zinc-800 dark:text-zinc-200">
              🧹 Otomatik Abone Temizliği Aktif
            </div>
            <p className="leading-relaxed">
              Bildirimi kapatan veya uygulamayı kaldıran cihazlardan gelen <code className="font-mono">404/410</code> yanıtları gönderim sonunda abonelik listesinden otomatik temizlenir.
            </p>
          </div>
        </div>
      </section>

      {/* 3. KAYITLI CİHAZLAR LİSTESİ */}
      <section className="p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-zinc-900 dark:text-white">
              📲 Kayıtlı Cihazlar ({filteredSubs.length}/{subscriptions.length})
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Seçili cihazlara özel bildirim göndermek için kutucukları işaretleyebilir veya eski kayıtları silebilirsiniz.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredSubs.length === 0}
              onClick={handleSelectAllFiltered}
              className="px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 transition cursor-pointer disabled:opacity-40"
            >
              ☑️ Görünenleri Seç
            </button>
            {validSelectedIds.length > 0 && (
              <button
                type="button"
                onClick={handleClearSelection}
                className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/35 text-xs font-bold text-rose-600 dark:text-rose-300 transition cursor-pointer"
              >
                Seçimi Temizle ({validSelectedIds.length})
              </button>
            )}
          </div>
        </div>

        {/* FİLTRE & ARAMA */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Oyuncu adı veya cihaz ara..."
            className="flex-1 min-w-[200px] px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
          />
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                ['all', 'Tümü'],
                ['android', '🤖 Android'],
                ['ios', '🍎 iOS'],
                ['desktop', '💻 Masaüstü'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPlatformFilter(id)}
                className={`px-3 py-1.5 rounded-full text-xs font-extrabold border transition cursor-pointer whitespace-nowrap ${
                  platformFilter === id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredSubs.length === 0 ? (
          <div className="py-10 text-center text-xs font-semibold text-zinc-500 dark:text-zinc-400 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border border-dashed border-zinc-300 dark:border-zinc-800">
            {subscriptions.length === 0
              ? 'Henüz bildirimlere abone olan cihaz yok. Oyuncular lobi üstündeki 🔔 butonundan abone olabilir.'
              : 'Filtreye uyan kayıtlı cihaz bulunamadı.'}
          </div>
        ) : (
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {filteredSubs.map((sub) => {
              const checked = validSelectedIds.includes(sub.id);
              const isMe = myPush.subId === sub.id;
              const pMeta = PLATFORM_META[sub.platform];
              return (
                <div
                  key={sub.id}
                  className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 transition ${
                    checked
                      ? 'bg-indigo-500/8 border-indigo-400/60'
                      : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(sub.id)}
                      className="w-4 h-4 rounded accent-indigo-600 shrink-0 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-black text-zinc-900 dark:text-white truncate">
                          {sub.playerName || 'İsimsiz Oyuncu'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${pMeta.badgeClass}`}
                        >
                          {pMeta.icon} {pMeta.label}
                        </span>
                        {sub.isAdminDevice && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-400/35">
                            🛡️ Yönetici
                          </span>
                        )}
                        {isMe && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/35">
                            Bu Cihaz
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                        <span className="truncate">{sub.userAgentShort || 'Tarayıcı'}</span>
                        <span>•</span>
                        <span>Son görülme: {formatRelativeTime(sub.updatedAt)}</span>
                      </div>
                    </div>
                  </label>

                  <button
                    type="button"
                    disabled={deletingId === sub.id}
                    onClick={() => void handleDeleteSub(sub)}
                    title="Bu cihaz kaydını sil"
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-rose-600 dark:text-rose-300 text-xs font-bold transition cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    {deletingId === sub.id ? '...' : '🗑️'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. SON GÖNDERİM GEÇMİŞİ (`push_logs`) */}
      <section className="p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-black text-zinc-900 dark:text-white">
              📜 Son Gönderim Geçmişi
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Son gönderilen toplu ve test bildirimlerinin teslimat kayıtları.
            </p>
          </div>
        </div>

        {logs.length === 0 ? (
          <div className="py-8 text-center text-xs font-semibold text-zinc-500 dark:text-zinc-400 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border border-dashed border-zinc-300 dark:border-zinc-800">
            Henüz gönderilmiş bildirim kaydı yok.
          </div>
        ) : (
          <div className="space-y-2">
            {logs.map((log) => (
              <div
                key={log.id}
                className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-black text-zinc-900 dark:text-white">
                      {log.title}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                      {log.targetMode === 'test'
                        ? '🧪 Test'
                        : log.targetMode === 'selected'
                        ? '☑️ Seçili'
                        : '📢 Tümü'}
                    </span>
                    {log.url && log.url !== '/' && (
                      <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold">
                        {log.url}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                    {log.body}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-500 flex flex-wrap items-center gap-x-2">
                    <span>{formatDateTime(log.createdAt)}</span>
                    <span>•</span>
                    <span className="font-mono">{log.senderEmail}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 font-mono text-xs font-black shrink-0">
                  <span
                    title="Başarıyla iletilen"
                    className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  >
                    ✓ {log.sentCount}
                  </span>
                  {log.failedCount > 0 && (
                    <span
                      title="Başarısız"
                      className="px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300"
                    >
                      ✕ {log.failedCount}
                    </span>
                  )}
                  {log.expiredCleanedCount > 0 && (
                    <span
                      title="Otomatik temizlenen eski abonelik"
                      className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300"
                    >
                      🧹 {log.expiredCleanedCount}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
