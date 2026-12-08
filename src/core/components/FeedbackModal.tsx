import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  compressScreenshotFile,
  detectFeedbackPlatform,
  detectIsStandalonePwa,
  formatKbLabel,
  getFeedbackCooldownRemainingSec,
  submitFeedbackReport,
  type CompressedScreenshot,
  type FeedbackLocation,
  type FeedbackType,
} from '../feedback';
import { sound } from '../sound';
import { useAppConfig } from '../useAppConfig';
import { GameIdeaWorkshop } from './GameIdeaWorkshop';

export interface FeedbackModalContextInput {
  appVersion: string;
  location: FeedbackLocation;
  roomCode?: string;
  activeGameId?: string;
  gamePhase?: string;
  playerRole: string;
  senderName: string;
  senderUid?: string;
}

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
  initialType?: FeedbackType;
  initialGameId?: string;
  autoContext: FeedbackModalContextInput;
  onSubmitted: (toastMessage: string) => void;
}

const MAX_TITLE_LEN = 120;
const MAX_DESC_LEN = 2000;

const CATEGORY_TABS: Array<{
  id: FeedbackType;
  icon: string;
  shortLabel: string;
  activeClass: string;
}> = [
  {
    id: 'bug',
    icon: '🐛',
    shortLabel: 'Hata / Bulgu',
    activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm',
  },
  {
    id: 'feature',
    icon: '✨',
    shortLabel: 'İyileştirme',
    activeClass: 'bg-indigo-600 text-white border-indigo-600 shadow-sm',
  },
  {
    id: 'idea',
    icon: '💡',
    shortLabel: 'Fikir Atölyesi',
    activeClass: 'bg-amber-500 text-zinc-950 border-amber-500 shadow-sm',
  },
];

const SUCCESS_TOAST_BY_TYPE: Record<'bug' | 'feature', string> = {
  bug: '🐛 Hata bildirimin iletildi, hemen inceleyeceğiz. Teşekkürler!',
  feature: '✨ Önerin ulaştı, değerlendirme listesine eklendi. Teşekkürler!',
};

export function FeedbackModal({
  open,
  onClose,
  initialType = 'bug',
  initialGameId,
  autoContext,
  onSubmitted,
}: FeedbackModalProps) {
  const { resolvedGames } = useAppConfig();

  const defaultGameId =
    initialGameId || autoContext.activeGameId || 'general';

  const [type, setType] = useState<FeedbackType>(initialType);
  const [gameId, setGameId] = useState<string>(defaultGameId);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [screenshot, setScreenshot] = useState<CompressedScreenshot | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [workshopBusy, setWorkshopBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState<number>(() =>
    getFeedbackCooldownRemainingSec()
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isBusy = submitting || workshopBusy;
  const isIdeaWorkshop = type === 'idea';

  // Modal her açıldığında başlangıç sekmesini ve oyun seçimini senkronize et
  useEffect(() => {
    if (!open) return;
    setType(initialType);
    setGameId(initialGameId || autoContext.activeGameId || 'general');
    setErrorMsg(null);
    setCooldownSec(getFeedbackCooldownRemainingSec());
  }, [open, initialType, initialGameId, autoContext.activeGameId]);

  // ESC ile kapat
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        sound.select();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isBusy, onClose]);

  // 30 sn bekleme sayacı
  useEffect(() => {
    if (!open || cooldownSec <= 0) return;
    const timer = setInterval(() => {
      setCooldownSec(getFeedbackCooldownRemainingSec());
    }, 1000);
    return () => clearInterval(timer);
  }, [open, cooldownSec]);

  if (!open || typeof document === 'undefined') return null;

  const visibleGames = resolvedGames.filter((g) => g.status !== 'hidden');

  const fieldCopy =
    type === 'bug'
      ? {
          gameLabel: 'İlgili Oyun / Alan',
          generalLabel: '🏠 Lobi / Genel',
          titleLabel: 'Kısa Başlık',
          titlePlaceholder: 'Örn: Tur bittiğinde skor tablosu güncellenmedi',
          descLabel: 'Detaylı Açıklama',
          descPlaceholder:
            'Tam olarak ne yapıyordun, ne olmasını bekledin ve ekranda ne oldu?',
          submitLabel: '🐛 Hata Bildirimini Gönder',
          submitBtnClass:
            'bg-rose-600 hover:bg-rose-500 text-white shadow-[0_4px_0_#881337]',
        }
      : {
          gameLabel: 'İlgili Oyun veya Alan',
          generalLabel: '✨ Genel / Vitrin',
          titleLabel: 'Öneri Başlığı',
          titlePlaceholder: 'Örn: Oyun sonu skor kartına tarih eklensin',
          descLabel: 'Öneri Açıklaması',
          descPlaceholder:
            'Nasıl bir yenilik veya iyileştirme oyunu daha keyifli hale getirir?',
          submitLabel: '✨ İyileştirme Önerisini Gönder',
          submitBtnClass:
            'bg-indigo-600 hover:bg-indigo-500 text-white shadow-[0_4px_0_#312e81]',
        };

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCompressing(true);
    setErrorMsg(null);
    try {
      const compressed = await compressScreenshotFile(file);
      setScreenshot(compressed);
      sound.select();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Görsel işlenirken bir sorun oluştu.';
      setErrorMsg(message);
      sound.wrong();
    } finally {
      setCompressing(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (type === 'idea' || submitting || compressing) return;

    const remaining = getFeedbackCooldownRemainingSec();
    if (remaining > 0) {
      setCooldownSec(remaining);
      setErrorMsg(
        `Çok hızlı gönderim yapıldı. Yeni bildirim için ${remaining} saniye bekle.`
      );
      return;
    }

    const cleanTitle = title.trim();
    const cleanDesc = description.trim();
    if (cleanTitle.length < 3) {
      setErrorMsg('Lütfen en az 3 karakterlik kısa bir başlık yaz.');
      return;
    }
    if (cleanDesc.length < 8) {
      setErrorMsg('Lütfen biraz daha detay ekle (en az 8 karakter).');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    sound.select();

    try {
      const screenStr = `${window.innerWidth}x${window.innerHeight}`;

      await submitFeedbackReport({
        type,
        gameId: gameId || 'general',
        title: cleanTitle,
        description: cleanDesc,
        screenshotDataUrl: screenshot?.dataUrl,
        context: {
          appVersion: autoContext.appVersion,
          screen: screenStr,
          platform: detectFeedbackPlatform(),
          isStandalonePwa: detectIsStandalonePwa(),
          location: autoContext.location,
          roomCode: autoContext.roomCode,
          activeGameId: autoContext.activeGameId,
          gamePhase: autoContext.gamePhase,
          playerRole: autoContext.playerRole,
          senderUid: autoContext.senderUid,
          senderName: autoContext.senderName,
        },
      });

      sound.correct(2);
      setTitle('');
      setDescription('');
      setScreenshot(null);
      setCooldownSec(getFeedbackCooldownRemainingSec());
      onSubmitted(SUCCESS_TOAST_BY_TYPE[type]);
      onClose();
    } catch (err) {
      console.error('Feedback submit error:', err);
      sound.wrong();
      setErrorMsg(
        'Gönderim sırasında bir bağlantı sorunu yaşandı. Lütfen birkaç saniye sonra tekrar dene.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Geri Bildirim ve Fikir"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          sound.select();
          onClose();
        }
      }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in-up"
    >
      <div
        className={`w-full flex flex-col overflow-hidden rounded-3xl bg-white dark:bg-[#16161d] border border-zinc-200 dark:border-zinc-800 shadow-2xl animate-pop-in transition-[max-width] duration-200 ${
          isIdeaWorkshop
            ? 'max-w-xl h-[82dvh] max-h-[720px]'
            : 'max-w-lg max-h-[85dvh]'
        }`}
      >
        {/* Üst Başlık (Sabit) */}
        <div className="shrink-0 px-4 sm:px-5 pt-4 pb-3 border-b border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-[#16161d]/95 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-zinc-900 dark:text-white tracking-tight">
                💬 Geri Bildirim &amp; Fikir
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                {isIdeaWorkshop
                  ? 'Aklındaki oyunu sohbet ederek tasarlayıp doğrudan gönder.'
                  : 'Hata bildir, iyileştirme öner veya Fikir Atölyesi’nde yeni oyun tasarla.'}
              </p>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                sound.select();
                onClose();
              }}
              aria-label="Kapat"
              className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 font-bold flex items-center justify-center transition cursor-pointer shrink-0 disabled:opacity-40"
            >
              ✕
            </button>
          </div>

          {/* 3 Kategori Seçici (Hap/Sekme) */}
          <div
            role="tablist"
            aria-label="Bildirim kategorisi"
            className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-zinc-100 dark:bg-zinc-900/90 border border-zinc-200/90 dark:border-zinc-800"
          >
            {CATEGORY_TABS.map((tab) => {
              const active = type === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    if (type === tab.id) return;
                    sound.select();
                    setType(tab.id);
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-1.5 sm:px-2 rounded-xl text-[11px] sm:text-xs font-extrabold border transition cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap min-w-0 ${
                    active
                      ? tab.activeClass
                      : 'border-transparent text-zinc-600 dark:text-zinc-300 hover:bg-white/70 dark:hover:bg-zinc-800/70'
                  }`}
                >
                  <span>{tab.icon}</span>
                  <span className="truncate">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. SEKME: ETKİLEŞİMLİ OYUN FİKRİ ATÖLYESİ (sekme değişiminde sohbet korunur) */}
        <div
          className={
            isIdeaWorkshop ? 'flex-1 min-h-0 flex flex-col' : 'hidden'
          }
        >
          <GameIdeaWorkshop
            autoContext={autoContext}
            onClose={onClose}
            onSubmitted={onSubmitted}
            onBusyChange={setWorkshopBusy}
          />
        </div>

        {/* 1. & 2. SEKME: KOMPAKT HATA / İYİLEŞTİRME FORMU */}
        {!isIdeaWorkshop && (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4"
          >
            {/* İlgili Oyun / Alan Seçici */}
            <div className="space-y-1.5">
              <label
                htmlFor="feedback-game-select"
                className="block text-xs font-extrabold text-zinc-700 dark:text-zinc-300"
              >
                {fieldCopy.gameLabel}
              </label>
              <select
                id="feedback-game-select"
                value={gameId}
                onChange={(e) => setGameId(e.target.value)}
                disabled={submitting}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#22222b] border border-zinc-300/90 dark:border-zinc-700/80 text-xs sm:text-sm font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500 transition cursor-pointer"
              >
                <option value="general">{fieldCopy.generalLabel}</option>
                <option value="marathon">🏆 Parti Maratonu</option>
                {visibleGames.map((game) => (
                  <option key={game.id} value={game.id}>
                    {game.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Başlık */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="feedback-title-input"
                  className="text-xs font-extrabold text-zinc-700 dark:text-zinc-300"
                >
                  {fieldCopy.titleLabel}
                </label>
                <span className="text-[10px] font-mono font-semibold text-zinc-400">
                  {title.length}/{MAX_TITLE_LEN}
                </span>
              </div>
              <input
                id="feedback-title-input"
                type="text"
                maxLength={MAX_TITLE_LEN}
                disabled={submitting}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={fieldCopy.titlePlaceholder}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#22222b] border border-zinc-300/90 dark:border-zinc-700/80 text-xs sm:text-sm font-semibold text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-indigo-500 transition disabled:opacity-50"
              />
            </div>

            {/* Detaylı Açıklama */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="feedback-desc-input"
                  className="text-xs font-extrabold text-zinc-700 dark:text-zinc-300"
                >
                  {fieldCopy.descLabel}
                </label>
                <span className="text-[10px] font-mono font-semibold text-zinc-400">
                  {description.length}/{MAX_DESC_LEN}
                </span>
              </div>
              <textarea
                id="feedback-desc-input"
                rows={4}
                maxLength={MAX_DESC_LEN}
                disabled={submitting}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={fieldCopy.descPlaceholder}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#22222b] border border-zinc-300/90 dark:border-zinc-700/80 text-xs sm:text-sm font-medium text-zinc-900 dark:text-white placeholder-zinc-400 focus:outline-none focus:border-indigo-500 resize-y min-h-[96px] transition disabled:opacity-50"
              />
            </div>

            {/* Opsiyonel Ekran Görüntüsü Ekleme */}
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />

              {!screenshot ? (
                <button
                  type="button"
                  disabled={compressing || submitting}
                  onClick={() => {
                    sound.select();
                    fileInputRef.current?.click();
                  }}
                  className="w-full py-2.5 px-3.5 rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-indigo-400 dark:hover:border-indigo-500/70 bg-zinc-50/80 dark:bg-zinc-900/50 hover:bg-indigo-50/50 dark:hover:bg-indigo-500/10 text-xs font-bold text-zinc-700 dark:text-zinc-300 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  <span className="text-base leading-none">📷</span>
                  <span>
                    {compressing
                      ? 'Ekran görüntüsü sıkıştırılıyor...'
                      : 'Ekran Görüntüsü Ekle (Opsiyonel)'}
                  </span>
                </button>
              ) : (
                <div className="p-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#22222b] border border-zinc-200 dark:border-zinc-700/80 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={screenshot.dataUrl}
                      alt="Ekran görüntüsü önizlemesi"
                      className="w-14 h-14 rounded-xl object-cover border border-zinc-300 dark:border-zinc-700 shrink-0 bg-zinc-200 dark:bg-zinc-800"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-extrabold text-zinc-900 dark:text-white truncate">
                        📷 Ekran görüntüsü hazır
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold">
                          {formatKbLabel(screenshot.byteSize)}
                        </span>
                        <span>
                          {screenshot.width}×{screenshot.height}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      sound.select();
                      setScreenshot(null);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-400/35 text-rose-600 dark:text-rose-300 text-xs font-extrabold transition cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    ✕ Kaldır
                  </button>
                </div>
              )}
            </div>

            {/* Hata Mesajı */}
            {errorMsg && (
              <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold animate-pop-in">
                ⚠️ {errorMsg}
              </div>
            )}

            {/* Gönder Butonu */}
            <button
              type="submit"
              disabled={
                submitting ||
                compressing ||
                cooldownSec > 0 ||
                !title.trim() ||
                !description.trim()
              }
              className={`w-full py-3 px-5 rounded-full font-display font-extrabold text-xs sm:text-sm bento-press transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed disabled:shadow-none ${fieldCopy.submitBtnClass}`}
            >
              {submitting
                ? 'Gönderiliyor...'
                : cooldownSec > 0
                ? `Yeni gönderim için bekle (${cooldownSec} sn)`
                : fieldCopy.submitLabel}
            </button>

            {/* Otomatik Teknik Bağlam Şeffaflık Satırı */}
            <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400 leading-snug pt-0.5">
              Hataları hızlı çözebilmek için ekran boyutu ve aktif oyun bilgisi otomatik eklenir.
            </p>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
