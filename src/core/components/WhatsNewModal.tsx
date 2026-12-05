import { useEffect } from 'react';
import { RELEASES } from '../changelog';
import { sound } from '../sound';
import { usePWAInstall, type BrowserPlatform } from '../usePWAInstall';
import type { NotifPermissionState } from '../useAppUpdate';

interface WhatsNewModalProps {
  onClose: () => void;
  notifPermission: NotifPermissionState;
  onRequestNotifications: () => Promise<void> | void;
}

function getManualInstallInstructions(platform: BrowserPlatform): {
  title: string;
  steps: string[];
} {
  if (platform === 'in-app') {
    return {
      title: 'Önce Ana Tarayıcıda Aç',
      steps: [
        'Sağ üst veya sağ alttaki üç nokta (⋮ / ⋯) menüsüne dokun.',
        '"Tarayıcıda Aç" (Chrome veya Safari) seçeneğine bas, ardından Ana Ekrana Ekle.',
      ],
    };
  }

  if (platform === 'ios') {
    return {
      title: 'iPhone / iPad Ana Ekrana Ekleme',
      steps: [
        'Alt çubuktaki Paylaş (📤) simgesine dokun.',
        'Listeyi aşağı kaydırıp "Ana Ekrana Ekle" seçeneğine bas.',
      ],
    };
  }

  if (platform === 'mi-browser') {
    return {
      title: 'Mi Tarayıcı Ana Ekrana Ekleme',
      steps: [
        'Sağ alttaki üç çizgi (≡) menüsüne dokun.',
        '"Ana ekrana ekle" veya "Kısayol ekle" seçeneğine bas.',
      ],
    };
  }

  return {
    title: 'Tarayıcıdan Ana Ekrana Ekleme',
    steps: [
      'Tarayıcının sağ üst veya sağ alt menüsünü (⋮ / ≡) aç.',
      '"Ana ekrana ekle" veya "Uygulamayı yükle" seçeneğine dokun.',
    ],
  };
}

export function WhatsNewModal({
  onClose,
  notifPermission,
  onRequestNotifications,
}: WhatsNewModalProps) {
  const {
    platform,
    isStandalone,
    canNativePrompt,
    showManualGuide,
    triggerInstall,
  } = usePWAInstall();

  const manualGuide = getManualInstallInstructions(platform);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.select();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Neler Yeni"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          sound.select();
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-fade-in-up"
    >
      <div className="w-full max-w-lg max-h-[88dvh] flex flex-col rounded-3xl bg-white dark:bg-[#16161d] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
        {/* Üst Başlık */}
        <div className="shrink-0 flex items-start justify-between gap-3 p-5 sm:p-6 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white">
              Neler Yeni?
            </h2>
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400 mt-0.5">
              Game Hub sürüm geçmişi ve uygulama ayarları
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.select();
              onClose();
            }}
            aria-label="Kapat"
            className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 font-bold flex items-center justify-center transition cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Kaydırılabilir Gövde (Kurulum + Bildirim + Sürüm Listesi) */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6 space-y-4">
        {/* Uygulama Kurulum & Bildirim Merkezi */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* ANA EKRANA EKLE BUTONU */}
            {isStandalone ? (
              <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 text-emerald-800 dark:text-emerald-300 text-xs font-extrabold flex items-center justify-center gap-1.5">
                <span>📲</span>
                <span>Uygulama Yüklü ✓</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  void triggerInstall();
                }}
                className="px-3.5 py-2.5 rounded-2xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/45 text-indigo-800 dark:text-indigo-200 text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <span>📲</span>
                <span>
                  {canNativePrompt ? 'Ana Ekrana Ekle' : 'Ana Ekrana Ekle (Nasıl?)'}
                </span>
              </button>
            )}

            {/* BİLDİRİM BUTONU / DURUMU */}
            {notifPermission === 'granted' ? (
              <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 text-emerald-800 dark:text-emerald-300 text-xs font-extrabold flex items-center justify-center gap-1.5">
                <span>🔔</span>
                <span>Bildirimler Açık ✓</span>
              </div>
            ) : notifPermission === 'default' ? (
              <button
                type="button"
                onClick={() => {
                  sound.select();
                  void onRequestNotifications();
                }}
                className="px-3.5 py-2.5 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-900 dark:text-amber-200 text-xs font-extrabold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <span>🔔</span>
                <span>Bildirimleri Etkinleştir</span>
              </button>
            ) : notifPermission === 'denied' ? (
              <div className="px-3.5 py-2.5 rounded-2xl bg-rose-500/12 border border-rose-400/40 text-rose-800 dark:text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5 text-center">
                <span>🔕</span>
                <span>Bildirim Engelli (Site Ayarından Aç)</span>
              </div>
            ) : (
              <div className="px-3.5 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800/90 border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-bold flex items-center justify-center gap-1.5 text-center">
                <span>ℹ️</span>
                <span>
                  {platform === 'ios'
                    ? 'Bildirim için önce Ana Ekrana Ekle'
                    : 'Bu tarayıcı bildirimi desteklemiyor'}
                </span>
              </div>
            )}
          </div>

          {/* MANUEL KURULUM REHBERİ (İptal edildiyse veya tarayıcı desteklemiyorsa açılır) */}
          {!isStandalone && showManualGuide && (
            <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-300/70 dark:border-indigo-500/35 space-y-1.5 animate-fade-in-up">
              <div className="text-xs font-black text-indigo-900 dark:text-indigo-200">
                📲 {manualGuide.title}
              </div>
              <ol className="list-decimal list-inside space-y-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                {manualGuide.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          )}
        </div>

        {/* Sürüm Listesi */}
        <div className="space-y-4">
          {RELEASES.map((rel, index) => (
            <div
              key={rel.version}
              className={`p-4 rounded-2xl border space-y-2.5 ${
                index === 0
                  ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-300/70 dark:border-indigo-500/35'
                  : 'bg-zinc-50 dark:bg-[#1e1e26] border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-black text-sm text-indigo-700 dark:text-indigo-300">
                    v{rel.version}
                  </span>
                  {index === 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-extrabold tracking-wider">
                      YENİ
                    </span>
                  )}
                </div>
                <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                  {rel.date}
                </span>
              </div>

              <h3 className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-white">
                {rel.title}
              </h3>

              <ul className="space-y-1.5 text-xs text-zinc-700 dark:text-zinc-300 list-disc list-inside">
                {rel.highlights.map((item, i) => (
                  <li key={i} className="leading-relaxed">
                    {item}
                  </li>
                ))}
                {rel.fixes?.map((fix, i) => (
                  <li key={`fix-${i}`} className="leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {fix}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        </div>

        {/* Alt Kapat Butonu */}
        <div className="shrink-0 p-4 sm:px-6 border-t border-zinc-200 dark:border-zinc-800 flex justify-end">
          <button
            type="button"
            onClick={() => {
              sound.select();
              onClose();
            }}
            className="w-full sm:w-auto px-6 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-display font-extrabold text-sm shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
          >
            Harika, Devam Et
          </button>
        </div>
      </div>
    </div>
  );
}