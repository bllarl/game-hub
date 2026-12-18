import { useEffect, useState } from 'react';
import type {
  AnnouncementType,
  CategoryConfig,
  FeatureFlagsConfig,
  GlobalAppConfig,
} from '../../core/configSchema';
import { MATCH_SUMMARY_TONE_OPTIONS } from '../../core/referee';
import type { GameCategory } from '../../core/types';
import {
  buildYoutubeEmbedUrl,
  extractYoutubeVideoId,
  fetchYoutubeVideoTitle,
} from '../../core/youtube';

interface SystemTabProps {
  draft: GlobalAppConfig;
  onChangeDraft: (updater: (prev: GlobalAppConfig) => GlobalAppConfig) => void;
}

const FEATURE_META: Array<{
  key: keyof FeatureFlagsConfig;
  icon: string;
  label: string;
  description: string;
}> = [
  {
    key: 'voiceChatEnabled',
    icon: '🎙️',
    label: 'Canlı Sesli Sohbet',
    description: 'Oda üst menüsündeki WebRTC ses odasını açar/kapatır.',
  },
  {
    key: 'marathonEnabled',
    icon: '🏆',
    label: 'Parti Maratonu',
    description: 'Lobideki çok oyunlu turnuva serisi kurulumunu kontrol eder.',
  },
  {
    key: 'gameIdeasEnabled',
    icon: '💬',
    label: 'Geri Bildirim & Fikir Sistemi',
    description: 'Menüdeki ve podyumlardaki hata bildirimi, iyileştirme ve oyun fikri giriş noktalarını kontrol eder.',
  },
  {
    key: 'matchSummaryEnabled',
    icon: '✨',
    label: 'Oyun Değerlendirmesi & Ünvanlar',
    description: 'Podyumda oyun sonu değerlendirmesi ve mini ünvanların üretilmesini kontrol eder.',
  },
  {
    key: 'shareCardEnabled',
    icon: '📸',
    label: 'Skor Kartı Paylaşımı',
    description: 'Podyum sonundaki PNG maç karnesi paylaşım butonunu açar/kapatır.',
  },
  {
    key: 'reactionsEnabled',
    icon: '😂',
    label: 'Anlık Tepki Emojileri',
    description: 'Sol alt köşedeki yüzen emoji tepki barını kontrol eder.',
  },
  {
    key: 'lobbyPresenceEnabled',
    icon: '⚡',
    label: 'Lobi Durum Rozetleri',
    description: 'Hazır / Çayda / Telefonda canlı oyuncu durum seçicisini kontrol eder.',
  },
];

const ANNOUNCEMENT_STYLES: Record<AnnouncementType, { label: string; box: string; icon: string }> = {
  info: {
    label: 'Bilgi',
    icon: '📢',
    box: 'bg-indigo-100/95 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-400/45 text-indigo-950 dark:text-indigo-100',
  },
  warning: {
    label: 'Uyarı',
    icon: '⚠️',
    box: 'bg-amber-100/95 dark:bg-amber-500/15 border-amber-400/70 dark:border-amber-400/45 text-amber-950 dark:text-amber-100',
  },
  event: {
    label: 'Etkinlik',
    icon: '🎉',
    box: 'bg-gradient-to-r from-fuchsia-500/15 via-indigo-500/15 to-emerald-500/15 border-fuchsia-400/60 dark:border-fuchsia-400/45 text-zinc-900 dark:text-white',
  },
};

export function SystemTab({ draft, onChangeDraft }: SystemTabProps) {
  const categories = Object.values(draft.categories).sort((a, b) => a.sortOrder - b.sortOrder);

  function toggleFeature(key: keyof FeatureFlagsConfig) {
    onChangeDraft((prev) => ({
      ...prev,
      features: {
        ...prev.features,
        [key]: !prev.features[key],
      },
    }));
  }

  function updateCategory(catId: GameCategory, patch: Partial<CategoryConfig>) {
    onChangeDraft((prev) => ({
      ...prev,
      categories: {
        ...prev.categories,
        [catId]: {
          ...prev.categories[catId],
          ...patch,
        },
      },
    }));
  }

  function toggleMarathonPreset(preset: 3 | 5) {
    onChangeDraft((prev) => {
      const current = prev.room.marathonPresets;
      const has = current.includes(preset);
      if (has && current.length <= 1) return prev;
      const next = has
        ? current.filter((n) => n !== preset)
        : [...current, preset].sort((a, b) => a - b);
      return {
        ...prev,
        room: {
          ...prev.room,
          marathonPresets: next,
        },
      };
    });
  }

  const ann = draft.announcement;
  const annMeta = ANNOUNCEMENT_STYLES[ann.type];
  const musicUrlTrimmed = ann.musicYoutubeUrl.trim();
  const musicVideoId = extractYoutubeVideoId(musicUrlTrimmed);
  const musicPreviewEmbedUrl = buildYoutubeEmbedUrl(musicVideoId, { autoplay: false });
  const hasMusicInput = musicUrlTrimmed.length > 0;
  const isMusicReadyForPlayers = Boolean(ann.musicEnabled && musicVideoId);
  const [fetchingMusicTitle, setFetchingMusicTitle] = useState(false);
  const [musicTitleFetchError, setMusicTitleFetchError] = useState(false);

  async function runFetchYoutubeTitle(
    videoId: string,
    options?: { signal?: AbortSignal; forceRefresh?: boolean }
  ) {
    setFetchingMusicTitle(true);
    setMusicTitleFetchError(false);
    try {
      const fetchedTitle = await fetchYoutubeVideoTitle(videoId, options);
      if (options?.signal?.aborted) return;
      if (fetchedTitle) {
        setMusicTitleFetchError(false);
        onChangeDraft((prev) => {
          if (prev.announcement.musicAutoTitle === fetchedTitle) return prev;
          return {
            ...prev,
            announcement: {
              ...prev.announcement,
              musicAutoTitle: fetchedTitle,
            },
          };
        });
      } else {
        setMusicTitleFetchError(true);
      }
    } finally {
      if (!options?.signal?.aborted) {
        setFetchingMusicTitle(false);
      }
    }
  }

  // Geçerli YouTube linki girildiğinde resmi video başlığını otomatik çek ve musicAutoTitle'a kaydet
  useEffect(() => {
    if (!musicVideoId) {
      setFetchingMusicTitle(false);
      setMusicTitleFetchError(false);
      if (ann.musicAutoTitle) {
        onChangeDraft((prev) =>
          prev.announcement.musicAutoTitle
            ? {
                ...prev,
                announcement: {
                  ...prev.announcement,
                  musicAutoTitle: '',
                },
              }
            : prev
        );
      }
      return;
    }

    const controller = new AbortController();
    void runFetchYoutubeTitle(musicVideoId, { signal: controller.signal });
    return () => controller.abort();
  }, [musicVideoId]);

  const currentHeadingInput = ann.musicHeading ?? ann.musicTitle ?? '';
  const resolvedPreviewHeading = currentHeadingInput.trim() || 'Müzik';
  const resolvedPreviewTrackTitle =
    (ann.musicTrackTitle || '').trim() ||
    (ann.musicAutoTitle || '').trim() ||
    'İsimsiz Parça';

  return (
    <div className="space-y-5">
      {/* 1. DUYURU BANDI + CANLI ÖNİZLEME */}
      <section className="p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-zinc-900 dark:text-white">
              📢 Canlı Duyuru Bandı
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Giriş ve lobi ekranının en üstünde tüm oyunculara anında gösterilir.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={ann.enabled}
            onClick={() =>
              onChangeDraft((prev) => ({
                ...prev,
                announcement: { ...prev.announcement, enabled: !prev.announcement.enabled },
              }))
            }
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold border transition cursor-pointer ${
              ann.enabled
                ? 'bg-emerald-500 text-zinc-950 border-emerald-500'
                : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700'
            }`}
          >
            <span>{ann.enabled ? '● Yayında' : '○ Kapalı'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4 space-y-1.5">
            <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
              Duyuru Tipi
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['info', 'warning', 'event'] as AnnouncementType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() =>
                    onChangeDraft((prev) => ({
                      ...prev,
                      announcement: { ...prev.announcement, type: t },
                    }))
                  }
                  className={`py-2 px-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    ann.type === t
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {ANNOUNCEMENT_STYLES[t].icon} {ANNOUNCEMENT_STYLES[t].label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                Duyuru Metni
              </label>
              <span className="text-[10px] font-mono text-zinc-400">{ann.text.length}/280</span>
            </div>
            <input
              type="text"
              maxLength={280}
              value={ann.text}
              onChange={(e) =>
                onChangeDraft((prev) => ({
                  ...prev,
                  announcement: { ...prev.announcement, text: e.target.value },
                }))
              }
              placeholder="Örn: Bu akşam yeni Şifre Avcısı turnuvası başlıyor!"
              className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="lg:col-span-2 flex items-end">
            <label className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 cursor-pointer">
              <span className="text-xs font-bold text-zinc-700 dark:text-zinc-200">Kapatılabilir</span>
              <input
                type="checkbox"
                checked={ann.dismissible}
                onChange={(e) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    announcement: { ...prev.announcement, dismissible: e.target.checked },
                  }))
                }
                className="w-4 h-4 accent-indigo-600 cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Canlı Önizleme Kutusu */}
        <div className="space-y-2 pt-1">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
            Canlı Önizleme (Bağımsız Şeritler)
          </div>
          <div
            className={`px-4 py-3 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-between gap-2.5 ${annMeta.box} ${
              !ann.enabled ? 'opacity-50' : ''
            }`}
          >
            <span className="flex items-center gap-2 min-w-0 flex-1">
              <span className="shrink-0">{annMeta.icon}</span>
              <span className="truncate">
                {ann.text.trim() || 'Duyuru metni buraya canlı olarak yansır...'}
              </span>
            </span>
            {ann.dismissible && (
              <span className="px-2 py-0.5 rounded-full bg-black/10 dark:bg-white/10 text-[11px] font-black shrink-0">
                ✕
              </span>
            )}
          </div>

          {ann.musicEnabled && musicVideoId && (
            <div className="px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-bold space-y-1.5 bg-gradient-to-r from-fuchsia-500/12 via-indigo-500/12 to-cyan-500/12 border-fuchsia-400/50 dark:border-fuchsia-400/40 text-zinc-900 dark:text-white">
              <div className="flex items-center justify-between gap-2.5 min-w-0">
                <span className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="shrink-0">🎵</span>
                  <span className="truncate font-extrabold">
                    {resolvedPreviewHeading}
                  </span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fuchsia-600/15 dark:bg-fuchsia-400/20 border border-fuchsia-500/35 text-[11px] font-extrabold">
                    ▶️ Dinle
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-black/10 dark:bg-white/10 text-[11px] font-black shrink-0">
                    ✕
                  </span>
                </div>
              </div>
              <div className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 truncate">
                Açıldığında oynatıcı yanında: <b>{resolvedPreviewTrackTitle}</b>
              </div>
            </div>
          )}
        </div>

        {/* 1B. 🎵 MÜZİK (YOUTUBE) */}
        <div className="pt-4 mt-2 border-t border-zinc-200/80 dark:border-zinc-800 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-1.5">
                <span>🎵</span>
                <span>Müzik (YouTube)</span>
              </h4>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Oyunculara ayrı kapatılabilir kompakt YouTube müzik barı sunar. Sayfa açılınca kendiliğinden çalmaz; oyuncu tıklayınca açılır.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ann.musicEnabled}
              onClick={() =>
                onChangeDraft((prev) => ({
                  ...prev,
                  announcement: {
                    ...prev.announcement,
                    musicEnabled: !prev.announcement.musicEnabled,
                  },
                }))
              }
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold border transition cursor-pointer ${
                ann.musicEnabled
                  ? 'bg-emerald-500 text-zinc-950 border-emerald-500'
                  : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700'
              }`}
            >
              <span>{ann.musicEnabled ? '● Aktif' : '○ Pasif'}</span>
            </button>
          </div>

          <div className="px-3.5 py-2.5 rounded-xl bg-indigo-500/10 border border-indigo-400/35 text-xs font-bold text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
            <span>ℹ️</span>
            <span>Duyuru ve müzik birbirinden bağımsız çalışır; ikisi de açıksa ikisi birden gösterilir.</span>
          </div>

          {/* YOUTUBE LİNKİ + BAŞLIĞI ÇEK */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                YouTube Linki
              </label>
              {hasMusicInput && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                    musicVideoId
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35'
                  }`}
                >
                  {musicVideoId
                    ? `✅ Geçerli YouTube videosu (${musicVideoId})`
                    : '⚠️ Geçerli bir YouTube linki girin'}
                </span>
              )}
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                type="url"
                maxLength={300}
                value={ann.musicYoutubeUrl}
                onChange={(e) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    announcement: {
                      ...prev.announcement,
                      musicYoutubeUrl: e.target.value,
                    },
                  }))
                }
                placeholder="https://www.youtube.com/watch?v=... veya https://youtu.be/..."
                className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
              {musicVideoId && (
                <button
                  type="button"
                  disabled={fetchingMusicTitle}
                  onClick={() =>
                    void runFetchYoutubeTitle(musicVideoId, { forceRefresh: true })
                  }
                  className="px-3 py-2 rounded-xl bg-indigo-600/12 hover:bg-indigo-600/20 disabled:opacity-50 border border-indigo-400/40 text-xs font-extrabold text-indigo-700 dark:text-indigo-300 cursor-pointer shrink-0 whitespace-nowrap transition"
                >
                  {fetchingMusicTitle ? '⏳ Çekiliyor...' : '🔄 Başlığı Çek'}
                </button>
              )}
              {hasMusicInput && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft((prev) => ({
                      ...prev,
                      announcement: {
                        ...prev.announcement,
                        musicYoutubeUrl: '',
                        musicAutoTitle: '',
                      },
                    }))
                  }
                  className="px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-600 dark:text-zinc-300 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  ✕ Temizle
                </button>
              )}
            </div>
            <div className="text-[10px] text-zinc-400">
              watch?v=, youtu.be/, music.youtube.com, embed/, shorts/ ve live/ bağlantıları desteklenir.
            </div>
          </div>

          {/* İKİ AYRI GİRİŞ ALANI: 1) ÜST BAŞLIK, 2) ŞARKI / VİDEO İSMİ */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* 1. ÜST BAŞLIK */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                  Üst Başlık
                </label>
                <span className="text-[10px] font-mono text-zinc-400">
                  {currentHeadingInput.length}/80
                </span>
              </div>
              <input
                type="text"
                maxLength={80}
                value={currentHeadingInput}
                onChange={(e) => {
                  const val = e.target.value;
                  onChangeDraft((prev) => ({
                    ...prev,
                    announcement: {
                      ...prev.announcement,
                      musicHeading: val,
                      musicTitle: val,
                    },
                  }));
                }}
                placeholder="Kartın üst satırında görünecek başlık (örn. Gecenin Parçası)"
                className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                Kartın üst satırında görünecek başlık (örn. Gecenin Parçası). Boş bırakırsan sade "Müzik" yazar.
              </div>
            </div>

            {/* 2. ŞARKI / VİDEO İSMİ (OPSİYONEL) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                  Şarkı / Video İsmi (Opsiyonel)
                </label>
                <span className="text-[10px] font-mono text-zinc-400">
                  {(ann.musicTrackTitle || '').length}/120
                </span>
              </div>
              <input
                type="text"
                maxLength={120}
                value={ann.musicTrackTitle || ''}
                onChange={(e) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    announcement: {
                      ...prev.announcement,
                      musicTrackTitle: e.target.value,
                    },
                  }))
                }
                placeholder="Boş bırakırsan YouTube video başlığı otomatik gösterilir"
                className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug space-y-1">
                <div>
                  Boş bırakırsan YouTube video başlığı otomatik gösterilir; çekilemezse veya değiştirmek istersen buraya yaz.
                </div>
                {musicVideoId && (
                  <div className="font-bold">
                    {fetchingMusicTitle ? (
                      <span className="text-indigo-600 dark:text-indigo-400">
                        ⏳ YouTube başlığı çekiliyor...
                      </span>
                    ) : ann.musicAutoTitle?.trim() ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        ✅ YouTube başlığı:{' '}
                        <span className="text-zinc-900 dark:text-white">
                          {ann.musicAutoTitle.trim()}
                        </span>
                      </span>
                    ) : musicTitleFetchError ? (
                      <span className="text-amber-700 dark:text-amber-300">
                        ⚠️ YouTube başlığı çekilemedi — yukarıya elle yazabilir veya "🔄 Başlığı Çek" ile tekrar deneyebilirsin.
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Canlı Embed Önizleme (Kaydetmeden önce telif / embed testi) */}
          {musicPreviewEmbedUrl && (
            <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-zinc-700 dark:text-zinc-200">
                  ▶️ Canlı Embed Test Oynatıcısı
                </span>
                <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                  {isMusicReadyForPlayers
                    ? '🟢 Kaydedildiğinde oyuncularda görünecek'
                    : '⚪ Test amaçlı önizleme — oynatarak embed iznini kontrol edebilirsin'}
                </span>
              </div>
              <div className="w-full max-w-[320px] aspect-video rounded-xl overflow-hidden bg-black border border-zinc-300 dark:border-zinc-700 shadow-xs">
                <iframe
                  src={musicPreviewEmbedUrl}
                  title={resolvedPreviewTrackTitle}
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen={false}
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="w-full h-full border-0"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. ÖZELLİK ANAHTARLARI */}
      <section className="p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
        <div>
          <h3 className="text-base font-black text-zinc-900 dark:text-white">
            🎚️ Platform Özellik Anahtarları
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Modülleri kod değişikliği yapmadan anlık olarak devreye alın veya kapatın.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {FEATURE_META.map((item) => {
            const enabled = draft.features[item.key];
            return (
              <div
                key={item.key}
                className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-base shrink-0">
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      {item.description}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => toggleFeature(item.key)}
                  className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                    enabled ? 'bg-indigo-600' : 'bg-zinc-300 dark:bg-zinc-700'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2B. OYUN DEĞERLENDİRME TONU */}
      <section className="p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-zinc-900 dark:text-white">
              ✨ Oyun Değerlendirme Tonu
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Maç ve maraton sonundaki değerlendirme metinlerinin üslubunu belirler (oyunculara ton adı gösterilmez).
            </p>
          </div>
          {!draft.features.matchSummaryEnabled && (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/40">
              ⚠️ Değerlendirme özelliği şu an kapalı
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {MATCH_SUMMARY_TONE_OPTIONS.map((opt) => {
            const active = draft.room.matchSummaryTone === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    room: { ...prev.room, matchSummaryTone: opt.id },
                  }))
                }
                className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  active
                    ? opt.activeClass
                    : 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400/70 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                    <span className="text-base">{opt.icon}</span>
                    <span>{opt.label}</span>
                  </span>
                  {active && (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                      Aktif
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                  {opt.tagline}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. ODA & VİTRİN LİMİTLERİ */}
      <section className="p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
        <div>
          <h3 className="text-base font-black text-zinc-900 dark:text-white">
            🏠 Oda & Vitrin Parametreleri
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Oda kapasitesi, otomatik kurucu devir eşiği, YENİ rozeti adedi ve maraton serileri.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                Oda Maksimum Oyuncu
              </span>
              <span className="text-xs font-mono font-black text-indigo-600 dark:text-indigo-300">
                {draft.room.maxPlayersPerRoom} kişi
              </span>
            </div>
            <input
              type="range"
              min={4}
              max={20}
              step={1}
              value={draft.room.maxPlayersPerRoom}
              onChange={(e) =>
                onChangeDraft((prev) => ({
                  ...prev,
                  room: { ...prev.room, maxPlayersPerRoom: Number(e.target.value) },
                }))
              }
              className="w-full accent-indigo-600 cursor-pointer"
            />
          </div>

          <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                Otomatik Host Devir Süresi
              </span>
              <span className="text-xs font-mono font-black text-indigo-600 dark:text-indigo-300">
                {draft.room.hostTimeoutSec} sn
              </span>
            </div>
            <input
              type="range"
              min={8}
              max={60}
              step={1}
              value={draft.room.hostTimeoutSec}
              onChange={(e) =>
                onChangeDraft((prev) => ({
                  ...prev,
                  room: { ...prev.room, hostTimeoutSec: Number(e.target.value) },
                }))
              }
              className="w-full accent-indigo-600 cursor-pointer"
            />
          </div>

          <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                Vitrin ✨ YENİ Rozeti Sayısı
              </span>
              <span className="text-xs font-mono font-black text-amber-600 dark:text-amber-300">
                Son {draft.room.newBadgeCount} oyun
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={6}
              step={1}
              value={draft.room.newBadgeCount}
              onChange={(e) =>
                onChangeDraft((prev) => ({
                  ...prev,
                  room: { ...prev.room, newBadgeCount: Number(e.target.value) },
                }))
              }
              className="w-full accent-amber-500 cursor-pointer"
            />
          </div>

          <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
              Maraton Seri Seçenekleri
            </div>
            <div className="flex items-center gap-2">
              {([3, 5] as const).map((len) => {
                const active = draft.room.marathonPresets.includes(len);
                return (
                  <button
                    key={len}
                    type="button"
                    onClick={() => toggleMarathonPreset(len)}
                    className={`flex-1 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-zinc-950 border-amber-500'
                        : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-500'
                    }`}
                  >
                    {active ? '✓ ' : ''}
                    {len} Oyunluk Seri
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 4. KATEGORİ YÖNETİCİSİ */}
      <section className="p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
        <div>
          <h3 className="text-base font-black text-zinc-900 dark:text-white">
            🗂️ Vitrin Kategorileri
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Kategori başlığı, ikonu, sırası ve görünürlüğünü canlı olarak yönetin.
          </p>
        </div>

        <div className="space-y-2.5">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
            >
              <div className="sm:col-span-2 flex items-center gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={cat.icon}
                  onChange={(e) => updateCategory(cat.id, { icon: e.target.value })}
                  className="w-12 px-2 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-center text-base"
                />
                <span className="text-[11px] font-mono text-zinc-400">{cat.id}</span>
              </div>

              <div className="sm:col-span-5">
                <input
                  type="text"
                  maxLength={40}
                  value={cat.label}
                  onChange={(e) => updateCategory(cat.id, { label: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white"
                />
              </div>

              <div className="sm:col-span-2 flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-zinc-400">Sıra:</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={cat.sortOrder}
                  onChange={(e) =>
                    updateCategory(cat.id, {
                      sortOrder: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-14 px-2 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs font-mono font-bold text-zinc-900 dark:text-white"
                />
              </div>

              <div className="sm:col-span-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => updateCategory(cat.id, { visible: !cat.visible })}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    cat.visible
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35'
                      : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-500 border-zinc-300 dark:border-zinc-700'
                  }`}
                >
                  {cat.visible ? '👁️ Görünür' : '🙈 Gizli'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
