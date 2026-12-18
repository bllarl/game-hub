import { useRef, useState, type ChangeEvent } from 'react';
import {
  getDefaultAvatars,
  getDefaultReactions,
  getReactionImageSrc,
  MAX_AVATARS_COUNT,
  MAX_REACTION_IMAGE_DATA_URL_CHARS,
  MAX_REACTIONS_COUNT,
  REACTION_SOUND_OPTIONS,
  type AvatarConfig,
  type GlobalAppConfig,
  type ReactionConfig,
} from '../../core/configSchema';
import { playReactionSound, type ReactionSoundEffect } from '../../core/sound';

interface AvatarsReactionsTabProps {
  draft: GlobalAppConfig;
  onChangeDraft: (updater: (prev: GlobalAppConfig) => GlobalAppConfig) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type SubSection = 'avatars' | 'reactions';
type NewReactionKind = 'emoji' | 'image';

interface CompressedReactionImage {
  dataUrl: string;
  kb: number;
  width: number;
  height: number;
  format: 'WebP' | 'PNG';
}

const STANDARD_REACTION_SIZE = 160;
const REACTION_SAFE_PADDING_RATIO = 0.08;
const MAX_TRIM_SCAN_EDGE = 1024;
const ALPHA_TRIM_THRESHOLD = 10;

function slugifyId(text: string, prefix: string): string {
  const trMap: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  const base = text
    .trim()
    .split('')
    .map((ch) => trMap[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  return base || `${prefix}_${Date.now().toString(36).slice(-5)}`;
}

function makeUniqueId(base: string, existingIds: Set<string>): string {
  if (!existingIds.has(base)) return base;
  let counter = 2;
  while (existingIds.has(`${base}_${counter}`)) {
    counter += 1;
  }
  return `${base}_${counter}`.slice(0, 48);
}

function formatDataUrlKb(dataUrl: string): number {
  return Number((dataUrl.length / 1024).toFixed(1));
}

function supportsCanvasWebp(): boolean {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    return canvas.toDataURL('image/webp', 0.8).startsWith('data:image/webp');
  } catch {
    return false;
  }
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Görsel okunamadı. Lütfen geçerli bir PNG, WebP veya JPG seçin.'));
    };
    img.src = objectUrl;
  });
}

interface TrimmedSource {
  canvas: HTMLCanvasElement;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
}

/**
 * Görseldeki şeffaf olmayan tüm piksellerin (alpha > 10) sıkı sınır kutusunu hesaplar
 * ve çevresindeki gereksiz şeffaf boşlukları otomatik kırpar (auto-trim).
 */
function extractTrimmedSource(img: HTMLImageElement): TrimmedSource {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const scanScale =
    Math.max(srcW, srcH) > MAX_TRIM_SCAN_EDGE
      ? MAX_TRIM_SCAN_EDGE / Math.max(srcW, srcH)
      : 1;
  const w = Math.max(1, Math.round(srcW * scanScale));
  const h = Math.max(1, Math.round(srcH * scanScale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Tarayıcı görsel işleme desteği kullanılamıyor.');
  }

  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  const pixels = ctx.getImageData(0, 0, w, h).data;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x++) {
      const alpha = pixels[rowOffset + x * 4 + 3];
      if (alpha > ALPHA_TRIM_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { canvas: work, cropX: 0, cropY: 0, cropW: w, cropH: h };
  }

  return {
    canvas: work,
    cropX: minX,
    cropY: minY,
    cropW: maxX - minX + 1,
    cropH: maxY - minY + 1,
  };
}

function renderNormalizedSquareCanvas(
  trimmed: TrimmedSource,
  canvasSize: number,
  mimeType: 'image/webp' | 'image/png',
  quality: number
): string {
  const size = Math.max(48, Math.round(canvasSize));
  const pad = Math.round(size * REACTION_SAFE_PADDING_RATIO);
  const inner = Math.max(1, size - pad * 2);

  const scale = Math.min(inner / trimmed.cropW, inner / trimmed.cropH);
  const drawW = Math.max(1, Math.round(trimmed.cropW * scale));
  const drawH = Math.max(1, Math.round(trimmed.cropH * scale));
  const drawX = Math.floor((size - drawW) / 2);
  const drawY = Math.floor((size - drawH) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tarayıcı görsel sıkıştırma desteği kullanılamıyor.');
  }

  // Şeffaflığı koru: arka plan doldurulmaz
  ctx.clearRect(0, 0, size, size);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    trimmed.canvas,
    trimmed.cropX,
    trimmed.cropY,
    trimmed.cropW,
    trimmed.cropH,
    drawX,
    drawY,
    drawW,
    drawH
  );

  return mimeType === 'image/webp'
    ? canvas.toDataURL('image/webp', quality)
    : canvas.toDataURL('image/png');
}

/**
 * Özel reaksiyon görselini tarayıcıda <canvas> ile standart formata dönüştürür:
 * 1. alpha > 10 piksel sınır kutusu ile etraftaki boş şeffaf kenarları otomatik kırpar (auto-trim).
 * 2. Standart 160x160 şeffaf kare tuvale her kenardan %8 (12px) güvenli boşlukla ortalar.
 * 3. image/webp (destek yoksa image/png) ile kesinlikle <= 45 KB dataUrl olacak şekilde sıkıştırır.
 */
async function compressReactionImageFile(file: File): Promise<CompressedReactionImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Yalnızca görsel dosyaları (PNG, WebP, JPG, GIF) yükleyebilirsiniz.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Görsel dosyası çok büyük (maksimum 15 MB).');
  }

  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new Error('Görsel boyutları okunamadı.');
  }

  const trimmed = extractTrimmedSource(img);
  const preferredMime: 'image/webp' | 'image/png' = supportsCanvasWebp()
    ? 'image/webp'
    : 'image/png';

  let bestSize = STANDARD_REACTION_SIZE;
  let bestUrl = renderNormalizedSquareCanvas(trimmed, bestSize, preferredMime, 0.8);
  const effectiveMime: 'image/webp' | 'image/png' = bestUrl.startsWith('data:image/webp')
    ? 'image/webp'
    : 'image/png';

  // WebP destekliyse önce kaliteyi kademeli düşür (160x160 kare boyutu koruyarak)
  if (bestUrl.length > MAX_REACTION_IMAGE_DATA_URL_CHARS && effectiveMime === 'image/webp') {
    for (const q of [0.7, 0.6, 0.5, 0.4, 0.32]) {
      const candidate = renderNormalizedSquareCanvas(trimmed, bestSize, 'image/webp', q);
      bestUrl = candidate;
      if (candidate.length <= MAX_REACTION_IMAGE_DATA_URL_CHARS) break;
    }
  }

  // Hâlâ 45 KB üstündeyse aynı %8 kenar payı oranıyla kare tuval boyutunu kademeli küçült
  if (bestUrl.length > MAX_REACTION_IMAGE_DATA_URL_CHARS) {
    const sizeSteps = [144, 128, 112, 96, 80, 64];
    const qualitySteps = effectiveMime === 'image/webp' ? [0.72, 0.58, 0.44, 0.32] : [1];
    for (const size of sizeSteps) {
      for (const q of qualitySteps) {
        const candidate = renderNormalizedSquareCanvas(trimmed, size, effectiveMime, q);
        bestUrl = candidate;
        bestSize = size;
        if (candidate.length <= MAX_REACTION_IMAGE_DATA_URL_CHARS) break;
      }
      if (bestUrl.length <= MAX_REACTION_IMAGE_DATA_URL_CHARS) break;
    }
  }

  if (bestUrl.length > MAX_REACTION_IMAGE_DATA_URL_CHARS) {
    throw new Error(
      'Görsel 45 KB limitinin altına indirilemedi. Daha sade bir PNG veya WebP görseli deneyin.'
    );
  }

  return {
    dataUrl: bestUrl,
    kb: formatDataUrlKb(bestUrl),
    width: bestSize,
    height: bestSize,
    format: effectiveMime === 'image/webp' ? 'WebP' : 'PNG',
  };
}

export function AvatarsReactionsTab({
  draft,
  onChangeDraft,
  onNotify,
}: AvatarsReactionsTabProps) {
  const [section, setSection] = useState<SubSection>('avatars');

  // Yeni Avatar formu
  const [newAvatarEmoji, setNewAvatarEmoji] = useState('');
  const [newAvatarLabel, setNewAvatarLabel] = useState('');

  // Yeni Reaksiyon formu
  const [newReactionKind, setNewReactionKind] = useState<NewReactionKind>('emoji');
  const [newReactionEmoji, setNewReactionEmoji] = useState('');
  const [newReactionLabel, setNewReactionLabel] = useState('');
  const [newReactionSound, setNewReactionSound] = useState<ReactionSoundEffect>('default');
  const [newReactionImage, setNewReactionImage] = useState<CompressedReactionImage | null>(null);
  const [compressingNewImage, setCompressingNewImage] = useState(false);
  const [compressError, setCompressError] = useState<string | null>(null);
  const newImageInputRef = useRef<HTMLInputElement | null>(null);

  const avatars = [...draft.avatars].sort((a, b) => a.sortOrder - b.sortOrder);
  const reactions = [...draft.reactions].sort((a, b) => a.sortOrder - b.sortOrder);
  const activeAvatarCount = avatars.filter((a) => a.status === 'active').length;
  const activeReactionCount = reactions.filter((r) => r.status === 'active').length;
  const customImageTotalKb = Number(
    (
      reactions.reduce((sum, r) => sum + (r.imageDataUrl ? r.imageDataUrl.length : 0), 0) / 1024
    ).toFixed(1)
  );

  function updateAvatars(updater: (list: AvatarConfig[]) => AvatarConfig[]) {
    onChangeDraft((prev) => {
      const next = updater([...prev.avatars].sort((a, b) => a.sortOrder - b.sortOrder)).map(
        (item, idx) => ({ ...item, sortOrder: idx + 1 })
      );
      return { ...prev, avatars: next };
    });
  }

  function updateReactions(updater: (list: ReactionConfig[]) => ReactionConfig[]) {
    onChangeDraft((prev) => {
      const next = updater([...prev.reactions].sort((a, b) => a.sortOrder - b.sortOrder)).map(
        (item, idx) => ({ ...item, sortOrder: idx + 1 })
      );
      return { ...prev, reactions: next };
    });
  }

  // --- AVATAR İŞLEMLERİ ---

  function handleAddAvatar() {
    const emoji = newAvatarEmoji.trim().slice(0, 12);
    const label = newAvatarLabel.trim().slice(0, 32);
    if (!emoji) {
      onNotify('Lütfen yeni avatar için bir emoji girin.', 'info');
      return;
    }
    if (!label) {
      onNotify('Lütfen yeni avatar için bir isim girin.', 'info');
      return;
    }
    if (avatars.length >= MAX_AVATARS_COUNT) {
      onNotify(`En fazla ${MAX_AVATARS_COUNT} avatar eklenebilir.`, 'error');
      return;
    }
    if (avatars.some((a) => a.emoji === emoji)) {
      onNotify('Bu emoji zaten avatar listesinde mevcut.', 'info');
      return;
    }

    const existingIds = new Set(avatars.map((a) => a.id));
    const id = makeUniqueId(slugifyId(label, 'avatar'), existingIds);

    updateAvatars((list) => [
      ...list,
      {
        id,
        emoji,
        label,
        status: 'active',
        sortOrder: list.length + 1,
      },
    ]);

    setNewAvatarEmoji('');
    setNewAvatarLabel('');
    onNotify(`"${emoji} ${label}" avatarı taslağa eklendi.`, 'success');
  }

  function handleToggleAvatarStatus(id: string) {
    const target = avatars.find((a) => a.id === id);
    if (!target) return;
    if (target.status === 'active' && activeAvatarCount <= 1) {
      onNotify('En az 1 aktif avatar kalmalıdır.', 'info');
      return;
    }

    updateAvatars((list) => {
      const next = list.map((a) =>
        a.id === id
          ? {
              ...a,
              status: (a.status === 'active' ? 'hidden' : 'active') as 'active' | 'hidden',
              ...(a.status === 'active' ? { isDefault: undefined } : {}),
            }
          : a
      );
      const hasDefault = next.some((a) => a.status === 'active' && a.isDefault);
      if (!hasDefault) {
        const firstActive = next.find((a) => a.status === 'active');
        if (firstActive) firstActive.isDefault = true;
      }
      return next;
    });
  }

  function handleDeleteAvatar(id: string) {
    const target = avatars.find((a) => a.id === id);
    if (!target) return;
    if (target.status === 'active' && activeAvatarCount <= 1) {
      onNotify('Son aktif avatar silinemez. En az 1 aktif avatar kalmalıdır.', 'info');
      return;
    }
    if (avatars.length <= 1) {
      onNotify('En az 1 avatar kalmalıdır.', 'info');
      return;
    }

    updateAvatars((list) => {
      const next = list.filter((a) => a.id !== id);
      const hasActiveDefault = next.some((a) => a.status === 'active' && a.isDefault);
      if (!hasActiveDefault) {
        const firstActive = next.find((a) => a.status === 'active') || next[0];
        if (firstActive) {
          firstActive.status = 'active';
          firstActive.isDefault = true;
        }
      }
      return next;
    });
    onNotify(`"${target.emoji} ${target.label}" avatarı taslaktan silindi.`, 'info');
  }

  function handleSetDefaultAvatar(id: string) {
    updateAvatars((list) =>
      list.map((a) => ({
        ...a,
        isDefault: a.id === id && a.status === 'active' ? true : undefined,
      }))
    );
  }

  function handleMoveAvatar(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= avatars.length) return;
    updateAvatars((list) => {
      const copy = [...list];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  }

  // --- REAKSİYON İŞLEMLERİ ---

  async function handleSelectNewReactionFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCompressingNewImage(true);
    setCompressError(null);
    try {
      const compressed = await compressReactionImageFile(file);
      setNewReactionImage(compressed);
      if (!newReactionLabel.trim()) {
        const fileNameClean = file.name
          .replace(/\.[^.]+$/, '')
          .replace(/[-_]+/g, ' ')
          .trim()
          .slice(0, 32);
        if (fileNameClean) setNewReactionLabel(fileNameClean);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Görsel sıkıştırılamadı.';
      setCompressError(msg);
      onNotify(msg, 'error');
    } finally {
      setCompressingNewImage(false);
    }
  }

  async function handleReplaceReactionImage(
    reactionId: string,
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const compressed = await compressReactionImageFile(file);
      updateReactions((list) =>
        list.map((r) => {
          if (r.id !== reactionId) return r;
          const { assetPath: _removedAsset, ...rest } = r;
          void _removedAsset;
          return {
            ...rest,
            code: r.code.startsWith(':') ? r.code : `:${r.id}:`,
            imageDataUrl: compressed.dataUrl,
          };
        })
      );
      onNotify(`Reaksiyon görseli güncellendi (${compressed.kb} KB ${compressed.format}).`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Görsel sıkıştırılamadı.';
      onNotify(msg, 'error');
    }
  }

  function handleAddReaction() {
    if (reactions.length >= MAX_REACTIONS_COUNT) {
      onNotify(`En fazla ${MAX_REACTIONS_COUNT} reaksiyon eklenebilir.`, 'error');
      return;
    }

    const label = newReactionLabel.trim().slice(0, 32);
    if (!label) {
      onNotify('Lütfen yeni reaksiyon için bir etiket girin.', 'info');
      return;
    }

    const existingIds = new Set(reactions.map((r) => r.id));
    const existingCodes = new Set(reactions.map((r) => r.code));
    const id = makeUniqueId(slugifyId(label, 'react'), existingIds);

    if (newReactionKind === 'emoji') {
      const emoji = newReactionEmoji.trim().slice(0, 12);
      if (!emoji) {
        onNotify('Lütfen emoji reaksiyonu için bir emoji girin.', 'info');
        return;
      }
      const code = existingCodes.has(emoji) ? `:${id}:` : emoji;

      updateReactions((list) => [
        ...list,
        {
          id,
          code,
          label,
          icon: emoji,
          status: 'active',
          sound: newReactionSound,
          sortOrder: list.length + 1,
        },
      ]);

      setNewReactionEmoji('');
      setNewReactionLabel('');
      setNewReactionSound('default');
      onNotify(`"${emoji} ${label}" reaksiyonu taslağa eklendi.`, 'success');
      return;
    }

    if (!newReactionImage) {
      onNotify('Lütfen önce cihazınızdan bir görsel yükleyin.', 'info');
      return;
    }

    const code = makeUniqueId(id, existingIds) ? `:${id}:` : `:${id}_${Date.now().toString(36)}:`;
    updateReactions((list) => [
      ...list,
      {
        id,
        code: existingCodes.has(code) ? `:${id}_${list.length + 1}:` : code,
        label,
        icon: '🖼️',
        imageDataUrl: newReactionImage.dataUrl,
        status: 'active',
        sound: newReactionSound,
        sortOrder: list.length + 1,
      },
    ]);

    setNewReactionImage(null);
    setNewReactionLabel('');
    setNewReactionSound('default');
    setCompressError(null);
    onNotify(`"${label}" görsel reaksiyonu taslağa eklendi (${newReactionImage.kb} KB).`, 'success');
  }

  function handleToggleReactionStatus(id: string) {
    const target = reactions.find((r) => r.id === id);
    if (!target) return;
    if (target.status === 'active' && activeReactionCount <= 1) {
      onNotify('En az 1 aktif reaksiyon kalmalıdır.', 'info');
      return;
    }

    updateReactions((list) =>
      list.map((r) =>
        r.id === id
          ? {
              ...r,
              status: (r.status === 'active' ? 'hidden' : 'active') as 'active' | 'hidden',
            }
          : r
      )
    );
  }

  function handleDeleteReaction(id: string) {
    const target = reactions.find((r) => r.id === id);
    if (!target) return;
    if (target.status === 'active' && activeReactionCount <= 1) {
      onNotify('Son aktif reaksiyon silinemez. En az 1 aktif reaksiyon kalmalıdır.', 'info');
      return;
    }
    if (reactions.length <= 1) {
      onNotify('En az 1 reaksiyon kalmalıdır.', 'info');
      return;
    }

    updateReactions((list) => list.filter((r) => r.id !== id));
    onNotify(`"${target.label}" reaksiyonu taslaktan silindi.`, 'info');
  }

  function handleMoveReaction(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= reactions.length) return;
    updateReactions((list) => {
      const copy = [...list];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  }

  return (
    <div className="space-y-4">
      {/* ÜST ÖZET & ALT SEKME SEÇİCİ */}
      <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-zinc-900 dark:text-white">
            🎭 Avatarlar & Reaksiyonlar Stüdyosu
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Yeni avatar veya emoji/görsel reaksiyon ekleyin, düzenleyin, sıralayın veya silin. Değişiklikler alttaki "Canlıya Kaydet" çubuğuyla anında yayınlanır.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setSection('avatars')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              section === 'avatars'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            🐵 Avatarlar ({activeAvatarCount}/{avatars.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('reactions')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              section === 'reactions'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            ⚡ Reaksiyonlar ({activeReactionCount}/{reactions.length})
          </button>
        </div>
      </div>

      {/* 1. AVATARLAR YÖNETİMİ */}
      {section === 'avatars' && (
        <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Oyuncu Avatar Havuzu ({avatars.length}/{MAX_AVATARS_COUNT})
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Gizlenen veya silinen bir avatarı kullanan oyuncular otomatik olarak ilk aktif / varsayılan avatara geçirilir.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onChangeDraft((prev) => ({ ...prev, avatars: getDefaultAvatars() }));
                onNotify('Varsayılan avatarlar geri yüklendi (taslakta).', 'info');
              }}
              className="px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer shrink-0"
            >
              ↺ Varsayılanları Geri Yükle
            </button>
          </div>

          {/* YENİ AVATAR EKLEME FORMU */}
          <div className="p-3.5 rounded-2xl bg-indigo-500/6 dark:bg-indigo-500/10 border border-indigo-400/30 space-y-2.5">
            <div className="text-xs font-black text-indigo-800 dark:text-indigo-200">
              ➕ Yeni Avatar Ekle
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                maxLength={12}
                value={newAvatarEmoji}
                onChange={(e) => setNewAvatarEmoji(e.target.value)}
                placeholder="🦈"
                aria-label="Yeni avatar emojisi"
                className="w-full sm:w-20 px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-center text-xl focus:outline-none focus:border-indigo-500"
              />
              <input
                type="text"
                maxLength={32}
                value={newAvatarLabel}
                onChange={(e) => setNewAvatarLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddAvatar();
                  }
                }}
                placeholder="Avatar adı (örn. Köpekbalığı)"
                aria-label="Yeni avatar adı"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={handleAddAvatar}
                disabled={avatars.length >= MAX_AVATARS_COUNT}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold transition cursor-pointer shrink-0"
              >
                + Avatar Ekle
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {avatars.map((item, idx) => {
              const isActive = item.status === 'active';
              const isLastActive = isActive && activeAvatarCount <= 1;
              return (
                <div
                  key={item.id}
                  className={`p-3 rounded-2xl border flex items-center gap-2.5 transition ${
                    isActive
                      ? 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800'
                      : 'bg-zinc-100/70 dark:bg-zinc-900/35 border-dashed border-zinc-300 dark:border-zinc-800 opacity-75'
                  }`}
                >
                  {/* Sıralama */}
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveAvatar(idx, -1)}
                      title="Yukarı taşı"
                      className="w-5 h-5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-30 text-[10px] font-black cursor-pointer"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === avatars.length - 1}
                      onClick={() => handleMoveAvatar(idx, 1)}
                      title="Aşağı taşı"
                      className="w-5 h-5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-30 text-[10px] font-black cursor-pointer"
                    >
                      ↓
                    </button>
                  </div>

                  {/* Düzenlenebilir Emoji */}
                  <input
                    type="text"
                    maxLength={12}
                    value={item.emoji}
                    aria-label={`${item.label} emojisi`}
                    title="Emojiyi düzenle"
                    onChange={(e) => {
                      const val = e.target.value;
                      updateAvatars((list) =>
                        list.map((a) => (a.id === item.id ? { ...a, emoji: val } : a))
                      );
                    }}
                    className="w-11 h-11 rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-center text-2xl shrink-0 focus:outline-none focus:border-indigo-500"
                  />

                  {/* İsim & Etiket */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <input
                      type="text"
                      maxLength={32}
                      value={item.label}
                      onChange={(e) =>
                        updateAvatars((list) =>
                          list.map((a) =>
                            a.id === item.id ? { ...a, label: e.target.value } : a
                          )
                        )
                      }
                      className="w-full min-w-0 px-2 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-extrabold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono text-zinc-400 truncate max-w-[120px]">
                        {item.id}
                      </span>
                      {item.id === 'octopus' && !isActive && (
                        <span className="px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[9px] font-bold">
                          → Maymun'a yönlenir
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Kontroller */}
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleAvatarStatus(item.id)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition cursor-pointer ${
                          isActive
                            ? 'bg-emerald-500 text-zinc-950 border-emerald-500'
                            : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700'
                        }`}
                      >
                        {isActive ? '✅ Aktif' : '🙈 Gizli'}
                      </button>
                      <button
                        type="button"
                        disabled={isLastActive || avatars.length <= 1}
                        onClick={() => handleDeleteAvatar(item.id)}
                        title={isLastActive ? 'En az 1 aktif avatar kalmalıdır' : 'Avatarı sil'}
                        className="px-2 py-1 rounded-lg text-[10px] font-extrabold bg-rose-500/12 hover:bg-rose-500/22 text-rose-600 dark:text-rose-300 border border-rose-400/35 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                      >
                        🗑️
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={!isActive || Boolean(item.isDefault)}
                      onClick={() => handleSetDefaultAvatar(item.id)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition ${
                        item.isDefault && isActive
                          ? 'bg-indigo-600 text-white border-indigo-600 cursor-default'
                          : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-indigo-400 disabled:opacity-35 cursor-pointer'
                      }`}
                    >
                      {item.isDefault && isActive ? '⭐ Varsayılan' : 'Varsayılan Yap'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. REAKSİYONLAR YÖNETİMİ */}
      {section === 'reactions' && (
        <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Oda İçi Canlı Tepki Çubuğu ({reactions.length}/{MAX_REACTIONS_COUNT})
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Emoji veya özel şeffaf sticker görseli ekleyin. Tüm reaksiyonlar oyuncularda eşit boyutta görünür.
                {customImageTotalKb > 0 && (
                  <span className="ml-1.5 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    (Özel görsel toplamı: {customImageTotalKb} KB)
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onChangeDraft((prev) => ({ ...prev, reactions: getDefaultReactions() }));
                onNotify('Varsayılan reaksiyonlar geri yüklendi (taslakta).', 'info');
              }}
              className="px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer shrink-0"
            >
              ↺ Varsayılanları Geri Yükle
            </button>
          </div>

          {/* YENİ REAKSİYON EKLEME FORMU (2 TÜR: EMOJİ / ÖZEL GÖRSEL) */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-indigo-500/6 dark:bg-indigo-500/10 border border-indigo-400/30 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-black text-indigo-800 dark:text-indigo-200">
                ➕ Yeni Reaksiyon Ekle
              </div>
              <div className="inline-flex p-0.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setNewReactionKind('emoji');
                    setCompressError(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                    newReactionKind === 'emoji'
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  😀 Emoji Reaksiyonu
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewReactionKind('image');
                    setCompressError(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                    newReactionKind === 'image'
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  🖼️ Özel Görsel Reaksiyonu
                </button>
              </div>
            </div>

            {newReactionKind === 'emoji' ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  maxLength={12}
                  value={newReactionEmoji}
                  onChange={(e) => setNewReactionEmoji(e.target.value)}
                  placeholder="🤩"
                  aria-label="Yeni reaksiyon emojisi"
                  className="sm:col-span-2 px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-center text-xl focus:outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  maxLength={32}
                  value={newReactionLabel}
                  onChange={(e) => setNewReactionLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddReaction();
                    }
                  }}
                  placeholder="Etiket (örn. Efsane)"
                  aria-label="Yeni reaksiyon etiketi"
                  className="sm:col-span-4 px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
                <div className="sm:col-span-4 flex items-center gap-1.5">
                  <select
                    value={newReactionSound}
                    onChange={(e) => setNewReactionSound(e.target.value as ReactionSoundEffect)}
                    className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                  >
                    {REACTION_SOUND_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => playReactionSound(newReactionSound)}
                    title="Sesi test et"
                    className="px-2.5 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold cursor-pointer shrink-0"
                  >
                    🔊
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleAddReaction}
                  disabled={reactions.length >= MAX_REACTIONS_COUNT}
                  className="sm:col-span-2 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold transition cursor-pointer"
                >
                  + Ekle
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={newImageInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleSelectNewReactionFile(e)}
                    className="hidden"
                  />
                  <div className="w-12 h-12 rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0 overflow-hidden">
                    {newReactionImage ? (
                      <img
                        src={newReactionImage.dataUrl}
                        alt="Önizleme"
                        className="w-10 h-10 object-contain select-none"
                      />
                    ) : (
                      <span className="text-xl text-zinc-400">🖼️</span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={compressingNewImage}
                        onClick={() => newImageInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-extrabold text-zinc-800 dark:text-zinc-100 transition cursor-pointer"
                      >
                        {compressingNewImage
                          ? 'Sıkıştırılıyor...'
                          : newReactionImage
                          ? '🖼️ Görseli Değiştir'
                          : '📤 Cihazdan Görsel Seç'}
                      </button>
                      {newReactionImage && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono font-bold">
                          {newReactionImage.kb} KB • {newReactionImage.width}×{newReactionImage.height} • {newReactionImage.format}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      Boş şeffaf kenarlar otomatik kırpılır, 160×160 standart kare tuvale %8 kenar payıyla ortalanır ve ≤ 45 KB (WebP/PNG) sıkıştırılır.
                    </p>
                  </div>
                </div>

                {compressError && (
                  <div className="px-3 py-2 rounded-xl bg-rose-500/12 border border-rose-400/40 text-xs font-bold text-rose-700 dark:text-rose-300">
                    ⚠️ {compressError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    maxLength={32}
                    value={newReactionLabel}
                    onChange={(e) => setNewReactionLabel(e.target.value)}
                    placeholder="Görsel etiketi (örn. Kupa, Şef)"
                    aria-label="Görsel reaksiyon etiketi"
                    className="sm:col-span-5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                  <div className="sm:col-span-5 flex items-center gap-1.5">
                    <select
                      value={newReactionSound}
                      onChange={(e) =>
                        setNewReactionSound(e.target.value as ReactionSoundEffect)
                      }
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      {REACTION_SOUND_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => playReactionSound(newReactionSound)}
                      title="Sesi test et"
                      className="px-2.5 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold cursor-pointer shrink-0"
                    >
                      🔊
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddReaction}
                    disabled={!newReactionImage || reactions.length >= MAX_REACTIONS_COUNT}
                    className="sm:col-span-2 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold transition cursor-pointer"
                  >
                    + Ekle
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* CANLI ÇUBUK ÖNİZLEMESİ (OYUNCUYLA BİREBİR EŞİT BOYUTTA) */}
          <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              👀 Oyuncu Tepki Çubuğu Önizlemesi
            </span>
            <div className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white dark:bg-[#18181b] border border-zinc-200 dark:border-zinc-700 shadow-sm overflow-x-auto max-w-full">
              {reactions
                .filter((r) => r.status === 'active')
                .map((r) => {
                  const imgSrc = getReactionImageSrc(r);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      title={`${r.label} (sesi dinle)`}
                      onClick={() => playReactionSound(r.sound)}
                      className="w-10 h-10 p-1.5 rounded-full flex items-center justify-center shrink-0 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
                    >
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={r.label}
                          className="w-7 h-7 object-contain block select-none"
                        />
                      ) : (
                        <span className="w-7 h-7 flex items-center justify-center text-[24px] leading-none select-none">
                          {r.icon}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="space-y-2.5">
            {reactions.map((item, idx) => {
              const isActive = item.status === 'active';
              const isLastActive = isActive && activeReactionCount <= 1;
              const imgSrc = getReactionImageSrc(item);
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                    isActive
                      ? 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800'
                      : 'bg-zinc-100/70 dark:bg-zinc-900/35 border-dashed border-zinc-300 dark:border-zinc-800 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {/* Sıralama */}
                    <div className="flex flex-col gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveReaction(idx, -1)}
                        title="Yukarı taşı"
                        className="w-5 h-5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-30 text-[10px] font-black cursor-pointer"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === reactions.length - 1}
                        onClick={() => handleMoveReaction(idx, 1)}
                        title="Aşağı taşı"
                        className="w-5 h-5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-30 text-[10px] font-black cursor-pointer"
                      >
                        ↓
                      </button>
                    </div>

                    {/* Sabit Eşit Boyutlu Önizleme Kutusu (w-10 h-10 iç alan) */}
                    <div className="w-12 h-12 rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0 overflow-hidden">
                      {imgSrc ? (
                        <img
                          src={imgSrc}
                          alt={item.label}
                          className="w-10 h-10 object-contain select-none"
                        />
                      ) : (
                        <span className="w-10 h-10 flex items-center justify-center text-[32px] leading-none select-none">
                          {item.icon}
                        </span>
                      )}
                    </div>

                    {/* İsim, Emoji/Görsel Düzenleme & Meta */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!imgSrc && (
                          <input
                            type="text"
                            maxLength={12}
                            value={item.icon}
                            title="Emojiyi düzenle"
                            aria-label={`${item.label} emojisi`}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateReactions((list) =>
                                list.map((r) =>
                                  r.id === item.id
                                    ? {
                                        ...r,
                                        icon: val,
                                        code: r.code.startsWith(':')
                                          ? r.code
                                          : val.trim() || r.code,
                                      }
                                    : r
                                )
                              );
                            }}
                            className="w-11 px-1.5 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-center text-sm focus:outline-none focus:border-indigo-500 shrink-0"
                          />
                        )}
                        <input
                          type="text"
                          maxLength={32}
                          value={item.label}
                          onChange={(e) =>
                            updateReactions((list) =>
                              list.map((r) =>
                                r.id === item.id ? { ...r, label: e.target.value } : r
                              )
                            )
                          }
                          className="w-full max-w-[180px] px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-extrabold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                        />
                        {imgSrc && (
                          <label className="px-2 py-1 rounded-lg bg-zinc-200/80 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-[10px] font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer shrink-0">
                            🖼️ Değiştir
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => void handleReplaceReactionImage(item.id, e)}
                            />
                          </label>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-zinc-400">
                        <span>Kod: {item.code}</span>
                        {item.imageDataUrl ? (
                          <span className="text-indigo-500 dark:text-indigo-400">
                            • Özel Görsel ({formatDataUrlKb(item.imageDataUrl)} KB)
                          </span>
                        ) : item.assetPath ? (
                          <span>• Yerleşik Görsel: {item.assetPath}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Ses, Durum & Silme Kontrolleri */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <select
                      value={item.sound || 'default'}
                      onChange={(e) =>
                        updateReactions((list) =>
                          list.map((r) =>
                            r.id === item.id
                              ? { ...r, sound: e.target.value as ReactionSoundEffect }
                              : r
                          )
                        )
                      }
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      {REACTION_SOUND_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => playReactionSound(item.sound)}
                      title="Sesi test et"
                      className="px-2.5 py-1.5 rounded-xl bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold transition cursor-pointer"
                    >
                      🔊
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleReactionStatus(item.id)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                        isActive
                          ? 'bg-emerald-500 text-zinc-950 border-emerald-500'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      {isActive ? '✅ Aktif' : '🙈 Gizli'}
                    </button>

                    <button
                      type="button"
                      disabled={isLastActive || reactions.length <= 1}
                      onClick={() => handleDeleteReaction(item.id)}
                      title={
                        isLastActive
                          ? 'En az 1 aktif reaksiyon kalmalıdır'
                          : 'Reaksiyonu sil'
                      }
                      className="px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold bg-rose-500/12 hover:bg-rose-500/22 text-rose-600 dark:text-rose-300 border border-rose-400/35 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
