import { useEffect, useState } from 'react';
import type { PushUiStatus, SubscribePushResult } from '../pushNotifications';
import { sound } from '../sound';

interface PushNotificationControlProps {
  status: PushUiStatus;
  busy: boolean;
  errorMessage: string | null;
  onSubscribe: () => Promise<SubscribePushResult>;
  onUnsubscribe: () => Promise<{ ok: boolean; error?: string }>;
  onClearError: () => void;
  compact?: boolean;
}

export function PushNotificationControl({
  status,
  busy,
  errorMessage,
  onSubscribe,
  onUnsubscribe,
  onClearError,
  compact = false,
}: PushNotificationControlProps) {
  const [open, setOpen] = useState(false);
  const [justEnabled, setJustEnabled] = useState(false);

  const isSubscribed = status === 'subscribed';

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.select();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  async function handleEnable() {
    sound.select();
    const res = await onSubscribe();
    if (res.ok) {
      sound.confetti();
      setJustEnabled(true);
      setTimeout(() => setJustEnabled(false), 3200);
    }
  }

  async function handleDisable() {
    sound.select();
    await onUnsubscribe();
    setJustEnabled(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          sound.select();
          onClearError();
          setOpen(true);
        }}
        title={isSubscribed ? 'Bildirimler açık' : 'Oyun bildirimlerini aç'}
        aria-label="Bildirimler"
        className={`relative inline-flex items-center gap-1.5 rounded-full border text-xs font-bold shadow-sm bento-press transition cursor-pointer shrink-0 ${
          compact ? 'px-2.5 py-1.5' : 'px-3 py-1.5'
        } ${
          isSubscribed
            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
            : 'bg-zinc-100/90 dark:bg-[#27272a]/90 hover:bg-zinc-200 dark:hover:bg-zinc-700 border-zinc-300/90 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-100'
        }`}
      >
        <span className="text-sm leading-none select-none">🔔</span>
        <span className="hidden sm:inline">
          {isSubscribed ? 'Bildirimler' : 'Bildirimler'}
        </span>
        {isSubscribed && (
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Bildirim Ayarları"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              sound.select();
              setOpen(false);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in-up"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#16161d] border border-zinc-200 dark:border-zinc-800 shadow-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center text-xl border ${
                    isSubscribed
                      ? 'bg-emerald-500/15 border-emerald-500/35'
                      : 'bg-indigo-500/15 border-indigo-400/35'
                  }`}
                >
                  🔔
                </div>
                <div>
                  <h2 className="text-base font-black text-zinc-900 dark:text-white">
                    Oyun Bildirimleri
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Oyun gecelerinden ve yeni oyunlardan haberdar ol
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  setOpen(false);
                }}
                aria-label="Kapat"
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 font-bold flex items-center justify-center transition cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            {status === 'ios-needs-pwa' && (
              <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-300/70 dark:border-indigo-500/35 space-y-2 text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed">
                <div className="font-black text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                  <span>📲</span>
                  <span>iPhone / iPad İçin Kısa Adım</span>
                </div>
                <p>
                  iPhone&apos;da bildirim almak için alttaki <b>Paylaş (📤)</b> simgesine basıp{' '}
                  <b>&quot;Ana Ekrana Ekle&quot;</b> de, ardından ana ekrandaki Game Hub ikondan aç.
                </p>
              </div>
            )}

            {status === 'denied' && (
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/12 border border-rose-300/70 dark:border-rose-500/35 text-xs font-medium text-rose-800 dark:text-rose-200 leading-relaxed">
                🔕 Bildirim izni tarayıcı ayarlarından engellenmiş; adres çubuğundaki kilit/site ayarlarından bildirimlere izin verip sayfayı yenileyebilirsin.
              </div>
            )}

            {status === 'unsupported' && (
              <div className="p-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                ℹ️ Bu tarayıcı anlık bildirimleri desteklemiyor. Güncel Chrome, Safari veya Edge ile deneyebilirsin.
              </div>
            )}

            {status === 'missing-vapid' && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/35 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                ⏳ Bildirim servisi şu an hazırlık aşamasında. Kısa süre sonra buradan tek dokunuşla açabileceksin.
              </div>
            )}

            {status === 'unsubscribed' && (
              <div className="space-y-3">
                <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  Ekip toplandığında, yeni bir oyun eklendiğinde veya bir odaya davet edildiğinde anında haber al. İstediğin an tek dokunuşla kapatabilirsin.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleEnable()}
                  className="w-full py-3 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-display font-extrabold text-sm shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
                >
                  {busy ? 'Etkinleştiriliyor...' : '🔔 Bildirimleri Aç'}
                </button>
              </div>
            )}

            {status === 'subscribed' && (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                  <span>✅</span>
                  <span>
                    {justEnabled
                      ? 'Harika! Bildirimler bu cihazda etkinleştirildi.'
                      : 'Bildirimler bu cihazda aktif. Oyun gecelerinden anında haberdar olacaksın.'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisable()}
                  className="w-full py-2.5 px-4 rounded-2xl bg-zinc-100 dark:bg-zinc-900 hover:bg-rose-500/15 border border-zinc-200 dark:border-zinc-800 hover:border-rose-400/40 text-zinc-700 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-300 text-xs font-extrabold transition cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Kapatılıyor...' : '🔕 Bu Cihazda Bildirimleri Kapat'}
                </button>
              </div>
            )}

            {errorMessage && status !== 'ios-needs-pwa' && status !== 'denied' && (
              <div className="p-3 rounded-2xl bg-amber-500/12 border border-amber-400/40 text-xs font-bold text-amber-900 dark:text-amber-200">
                ⚠️ {errorMessage}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
