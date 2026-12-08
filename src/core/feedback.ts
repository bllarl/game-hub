import { addDoc, collection } from 'firebase/firestore';
import { db, ensureAuth } from './firebase';

export type FeedbackType = 'bug' | 'feature' | 'idea';
export type FeedbackStatus = 'new' | 'in_progress' | 'resolved' | 'archived';
export type FeedbackLocation = 'home' | 'lobby' | 'playing' | 'finished';
export type FeedbackPlatform = 'android' | 'ios' | 'desktop';

export interface FeedbackContextData {
  appVersion: string;
  screen: string;
  platform: FeedbackPlatform;
  isStandalonePwa: boolean;
  location: FeedbackLocation;
  roomCode?: string;
  activeGameId?: string;
  gamePhase?: string;
  playerRole: string;
  senderUid: string;
  senderName: string;
}

export interface IdeaChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface GameIdeaSummary {
  title: string;
  tagline: string;
  concept: string;
  howToPlay: string[];
  playersAndDuration: string;
  aiFeasibility: string;
}

export interface FeedbackOpenOptions {
  initialType?: FeedbackType;
  initialGameId?: string;
}

export interface CompressedScreenshot {
  dataUrl: string;
  byteSize: number;
  width: number;
  height: number;
  mimeType: 'image/webp' | 'image/jpeg';
}

export const FEEDBACK_COOLDOWN_MS = 30_000;
const FEEDBACK_COOLDOWN_KEY = 'gamehub_feedback_last_sent_at';

const MAX_LONG_EDGE = 1080;
const TARGET_DATA_URL_MAX_CHARS = 180 * 1024;
const HARD_DATA_URL_MAX_CHARS = 200_000;
const INITIAL_QUALITY = 0.72;

export function detectFeedbackPlatform(): FeedbackPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  const isIosUa = /iphone|ipad|ipod/i.test(ua);
  const isIpadOs =
    navigator.platform === 'MacIntel' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  if (isIosUa || isIpadOs) return 'ios';
  return 'desktop';
}

export function detectIsStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
    Boolean(nav.standalone)
  );
}

export function getFeedbackCooldownRemainingSec(): number {
  try {
    const raw = localStorage.getItem(FEEDBACK_COOLDOWN_KEY);
    if (!raw) return 0;
    const lastSent = Number(raw);
    if (!Number.isFinite(lastSent) || lastSent <= 0) return 0;
    const remainingMs = FEEDBACK_COOLDOWN_MS - (Date.now() - lastSent);
    return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
  } catch {
    return 0;
  }
}

export function markFeedbackSentNow(): void {
  try {
    localStorage.setItem(FEEDBACK_COOLDOWN_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
}

export function formatKbLabel(charsOrBytes: number): string {
  const kb = Math.max(1, Math.round(charsOrBytes / 1024));
  return `${kb} KB`;
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64Len = commaIdx >= 0 ? dataUrl.length - commaIdx - 1 : dataUrl.length;
  return Math.max(1, Math.round((base64Len * 3) / 4));
}

function supportsCanvasWebp(): boolean {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    const probe = canvas.toDataURL('image/webp', 0.7);
    return probe.startsWith('data:image/webp');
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
      reject(new Error('Görsel okunamadı. Lütfen geçerli bir ekran görüntüsü seç.'));
    };
    img.src = objectUrl;
  });
}

function renderResizedDataUrl(
  img: HTMLImageElement,
  width: number,
  height: number,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tarayıcı görsel işleme desteği kullanılamıyor.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(mimeType, quality);
}

/**
 * Seçilen ekran görüntüsünü istemci tarafında <canvas> ile yeniden boyutlandırıp sıkıştırır.
 * Maksimum uzun kenar 1080px, WebP (desteklenmiyorsa JPEG), başlangıç kalitesi 0.72.
 * Sonuç ~180 KB üzerindeyse kalite ve boyutu kademeli düşürerek kesinlikle 200 KB base64 altında tutar.
 */
export async function compressScreenshotFile(
  file: File
): Promise<CompressedScreenshot> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Yalnızca görsel dosyaları (PNG, JPG, WebP vb.) ekleyebilirsin.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Görsel dosyası çok büyük (maksimum 20 MB).');
  }

  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new Error('Görsel boyutları okunamadı.');
  }

  const longEdge = Math.max(srcW, srcH);
  const initialScale = longEdge > MAX_LONG_EDGE ? MAX_LONG_EDGE / longEdge : 1;
  const baseW = Math.max(1, Math.round(srcW * initialScale));
  const baseH = Math.max(1, Math.round(srcH * initialScale));

  const preferredMime: 'image/webp' | 'image/jpeg' = supportsCanvasWebp()
    ? 'image/webp'
    : 'image/jpeg';

  let bestUrl = renderResizedDataUrl(img, baseW, baseH, preferredMime, INITIAL_QUALITY);
  let bestW = baseW;
  let bestH = baseH;
  const effectiveMime: 'image/webp' | 'image/jpeg' = bestUrl.startsWith('data:image/webp')
    ? 'image/webp'
    : 'image/jpeg';

  if (bestUrl.length > TARGET_DATA_URL_MAX_CHARS) {
    const qualitySteps = [0.6, 0.5, 0.42, 0.34];
    for (const q of qualitySteps) {
      const candidate = renderResizedDataUrl(img, baseW, baseH, effectiveMime, q);
      bestUrl = candidate;
      if (candidate.length <= TARGET_DATA_URL_MAX_CHARS) {
        break;
      }
    }
  }

  if (bestUrl.length > TARGET_DATA_URL_MAX_CHARS) {
    const scaleSteps = [0.82, 0.68, 0.55, 0.44, 0.35, 0.28];
    for (const factor of scaleSteps) {
      const w = Math.max(160, Math.round(baseW * factor));
      const h = Math.max(160, Math.round(baseH * factor));
      for (const q of [0.56, 0.44, 0.34, 0.26]) {
        const candidate = renderResizedDataUrl(img, w, h, effectiveMime, q);
        bestUrl = candidate;
        bestW = w;
        bestH = h;
        if (candidate.length <= TARGET_DATA_URL_MAX_CHARS) {
          break;
        }
      }
      if (bestUrl.length <= TARGET_DATA_URL_MAX_CHARS) {
        break;
      }
    }
  }

  if (bestUrl.length >= HARD_DATA_URL_MAX_CHARS) {
    throw new Error('Görsel yeterince sıkıştırılamadı. Daha sade bir ekran görüntüsü dene.');
  }

  return {
    dataUrl: bestUrl,
    byteSize: estimateBase64Bytes(bestUrl),
    width: bestW,
    height: bestH,
    mimeType: effectiveMime,
  };
}

function stripUndefinedShallow(
  obj: Record<string, unknown>
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  Object.entries(obj).forEach(([k, v]) => {
    if (v !== undefined) {
      clean[k] = v;
    }
  });
  return clean;
}

export interface SubmitFeedbackInput {
  type: FeedbackType;
  gameId: string;
  title: string;
  description: string;
  screenshotDataUrl?: string;
  ideaSummary?: GameIdeaSummary;
  transcript?: IdeaChatMessage[];
  skipCooldown?: boolean;
  context: Omit<FeedbackContextData, 'senderUid' | 'senderName'> & {
    senderName: string;
    senderUid?: string;
  };
}

export async function submitFeedbackReport(
  input: SubmitFeedbackInput
): Promise<string> {
  const user = await ensureAuth();
  const senderUid = user.uid;
  const cleanSenderName = (input.context.senderName || 'Oyuncu').trim().slice(0, 80) || 'Oyuncu';
  const cleanTitle = input.title.trim().slice(0, 120);
  const cleanDescription = input.description.trim().slice(0, 2500);
  const cleanGameId = (input.gameId || 'general').trim().slice(0, 64) || 'general';

  if (!cleanTitle || !cleanDescription) {
    throw new Error('Başlık ve açıklama alanları boş bırakılamaz.');
  }

  const contextPayload = stripUndefinedShallow({
    appVersion: (input.context.appVersion || '0.0.0').slice(0, 32),
    screen: (input.context.screen || '0x0').slice(0, 32),
    platform: input.context.platform,
    isStandalonePwa: Boolean(input.context.isStandalonePwa),
    location: input.context.location,
    roomCode: input.context.roomCode ? input.context.roomCode.trim().slice(0, 16) : undefined,
    activeGameId: input.context.activeGameId
      ? input.context.activeGameId.trim().slice(0, 64)
      : undefined,
    gamePhase: input.context.gamePhase
      ? input.context.gamePhase.trim().slice(0, 64)
      : undefined,
    playerRole: (input.context.playerRole || 'guest').slice(0, 40),
    senderUid,
    senderName: cleanSenderName,
  });

  const cleanIdeaSummary = input.ideaSummary
    ? stripUndefinedShallow({
        title: input.ideaSummary.title.trim().slice(0, 120),
        tagline: (input.ideaSummary.tagline || '').trim().slice(0, 300),
        concept: (input.ideaSummary.concept || '').trim().slice(0, 2000),
        howToPlay: Array.isArray(input.ideaSummary.howToPlay)
          ? input.ideaSummary.howToPlay
              .filter((s): s is string => typeof s === 'string' && Boolean(s.trim()))
              .slice(0, 10)
              .map((s) => s.trim().slice(0, 300))
          : [],
        playersAndDuration: (input.ideaSummary.playersAndDuration || '')
          .trim()
          .slice(0, 100),
        aiFeasibility: (input.ideaSummary.aiFeasibility || '').trim().slice(0, 400),
      })
    : undefined;

  const cleanTranscript =
    Array.isArray(input.transcript) && input.transcript.length > 0
      ? input.transcript
          .filter(
            (m): m is IdeaChatMessage =>
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string' &&
              Boolean(m.content.trim())
          )
          .slice(-40)
          .map((m) => ({
            role: m.role,
            content: m.content.trim().slice(0, 1200),
          }))
      : undefined;

  const payload = stripUndefinedShallow({
    type: input.type,
    gameId: cleanGameId,
    title: cleanTitle,
    description: cleanDescription,
    screenshotDataUrl:
      input.screenshotDataUrl && input.screenshotDataUrl.length < HARD_DATA_URL_MAX_CHARS
        ? input.screenshotDataUrl
        : undefined,
    ideaSummary: cleanIdeaSummary,
    transcript: cleanTranscript,
    context: contextPayload,
    senderUid,
    senderName: cleanSenderName,
    status: 'new',
    createdAt: Date.now(),
    createdAtIso: new Date().toISOString(),
  });

  const docRef = await addDoc(collection(db, 'feedback_reports'), payload);
  if (!input.skipCooldown) {
    markFeedbackSentNow();
  }
  return docRef.id;
}
