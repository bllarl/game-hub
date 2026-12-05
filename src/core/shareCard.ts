import { CURRENT_VERSION } from './changelog';
import { getRefereePersonaMeta } from './referee';
import type {
  GameOutcome,
  MatchSummaryState,
  PlayerMiniTitle,
  RefereePersona,
} from './types';

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;

export interface ShareCardPlayer {
  uid: string;
  name: string;
  avatar?: string;
  score: number;
  trophies?: number;
  winStreak?: number;
}

export interface ShareCardInput {
  roomCode: string;
  matchType: 'single' | 'marathon';
  matchTitle: string;
  subtitle?: string;
  unitLabel?: string;
  players: ShareCardPlayer[];
  outcome?: GameOutcome | null;
  summary?: MatchSummaryState | null;
  persona?: RefereePersona;
  marathonGames?: string[];
  createdAt?: Date;
}

export interface GeneratedShareCard {
  blob: Blob;
  file: File;
  fileName: string;
}

export type ShareScorecardResult =
  | { outcome: 'shared'; fileName: string }
  | { outcome: 'downloaded'; fileName: string }
  | { outcome: 'cancelled'; fileName: string };

const DISPLAY_FONT = "'Outfit', 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";
const BODY_FONT = "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif";
const EMOJI_FONT = "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";

const PERSONA_PALETTES: Record<
  RefereePersona,
  {
    stripeStart: string;
    stripeEnd: string;
    pillBg: string;
    pillBorder: string;
    pillText: string;
    glow: string;
  }
> = {
  standard: {
    stripeStart: '#6366f1',
    stripeEnd: '#22d3ee',
    pillBg: 'rgba(99, 102, 241, 0.22)',
    pillBorder: 'rgba(129, 140, 248, 0.5)',
    pillText: '#c7d2fe',
    glow: 'rgba(99, 102, 241, 0.16)',
  },
  savage: {
    stripeStart: '#f43f5e',
    stripeEnd: '#fb923c',
    pillBg: 'rgba(244, 63, 94, 0.22)',
    pillBorder: 'rgba(251, 113, 133, 0.5)',
    pillText: '#fecdd3',
    glow: 'rgba(244, 63, 94, 0.16)',
  },
  absurd: {
    stripeStart: '#a855f7',
    stripeEnd: '#f59e0b',
    pillBg: 'rgba(168, 85, 247, 0.22)',
    pillBorder: 'rgba(192, 132, 252, 0.5)',
    pillText: '#e9d5ff',
    glow: 'rgba(168, 85, 247, 0.16)',
  },
};

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number | [number, number, number, number]
): void {
  const [tl, tr, br, bl] =
    typeof radius === 'number' ? [radius, radius, radius, radius] : radius;

  const rTL = Math.min(tl, width / 2, height / 2);
  const rTR = Math.min(tr, width / 2, height / 2);
  const rBR = Math.min(br, width / 2, height / 2);
  const rBL = Math.min(bl, width / 2, height / 2);

  ctx.beginPath();
  ctx.moveTo(x + rTL, y);
  ctx.lineTo(x + width - rTR, y);
  if (rTR > 0) ctx.quadraticCurveTo(x + width, y, x + width, y + rTR);
  ctx.lineTo(x + width, y + height - rBR);
  if (rBR > 0) ctx.quadraticCurveTo(x + width, y + height, x + width - rBR, y + height);
  ctx.lineTo(x + rBL, y + height);
  if (rBL > 0) ctx.quadraticCurveTo(x, y + height, x, y + height - rBL);
  ctx.lineTo(x, y + rTL);
  if (rTL > 0) ctx.quadraticCurveTo(x, y, x + rTL, y);
  ctx.closePath();
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = text.trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;

  const ellipsis = '…';
  let low = 0;
  let high = clean.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${clean.slice(0, mid).trimEnd()}${ellipsis}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low > 0 ? `${clean.slice(0, low).trimEnd()}${ellipsis}` : ellipsis;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized || maxLines <= 0) return [];

  const words = normalized.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const testLine = current ? `${current} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      current = testLine;
      continue;
    }

    if (current) {
      lines.push(current);
      if (lines.length === maxLines) {
        const remaining = [lines.pop() || '', ...words.slice(i)].join(' ');
        lines.push(fitText(ctx, remaining, maxWidth));
        return lines;
      }
      current = word;
    } else {
      lines.push(fitText(ctx, word, maxWidth));
      if (lines.length === maxLines) return lines;
      current = '';
    }
  }

  if (current) {
    if (lines.length === maxLines) {
      const last = `${lines.pop() || ''} ${current}`;
      lines.push(fitText(ctx, last, maxWidth));
    } else {
      lines.push(fitText(ctx, current, maxWidth));
    }
  }

  return lines.slice(0, maxLines);
}

function fitFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  weight: number,
  family: string
): number {
  let size = maxSize;
  while (size > minSize) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) {
      return size;
    }
    size -= 2;
  }
  return minSize;
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    text: string;
    font: string;
    bg: string;
    border?: string;
    color: string;
    paddingX: number;
    height: number;
    maxWidth?: number;
  }
): number {
  ctx.save();
  ctx.font = opts.font;
  const maxTextW = opts.maxWidth
    ? Math.max(24, opts.maxWidth - opts.paddingX * 2)
    : undefined;
  const label = maxTextW ? fitText(ctx, opts.text, maxTextW) : opts.text;
  const textWidth = ctx.measureText(label).width;
  const width = Math.min(
    opts.maxWidth ?? Infinity,
    Math.ceil(textWidth + opts.paddingX * 2)
  );

  drawRoundedRectPath(ctx, opts.x, opts.y, width, opts.height, opts.height / 2);
  ctx.fillStyle = opts.bg;
  ctx.fill();
  if (opts.border) {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.fillStyle = opts.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, opts.x + width / 2, opts.y + opts.height / 2 + 1);
  ctx.restore();
  return width;
}

function slugifyFilePart(value: string): string {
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
  const replaced = value
    .split('')
    .map((ch) => trMap[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);

  return replaced || 'mac';
}

function formatDateTr(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}.${month}.${year}`;
}

function resolveHeroSubtitle(input: ShareCardInput, playerCount: number): string {
  const outcomeSummary = input.outcome?.summaryLabel?.trim();
  if (outcomeSummary) {
    return outcomeSummary;
  }

  const rawSub = (input.subtitle || '').trim();
  const rawTitle = (input.matchTitle || '').trim();

  if (!rawSub) {
    if (input.outcome?.outcomeType === 'coop') {
      return `${playerCount} Kişilik İş Birliği Görevi`;
    }
    if (input.outcome?.outcomeType === 'faction') {
      return `${playerCount} Kişilik Taraf Mücadelesi`;
    }
    return input.matchType === 'marathon'
      ? `${playerCount} Oyunculu Turnuva Finali`
      : `${playerCount} Oyunculu Parti Maçı`;
  }

  const normSub = rawSub.toLocaleLowerCase('tr-TR');
  const normTitle = rawTitle.toLocaleLowerCase('tr-TR');
  if (normSub === normTitle) {
    return `${playerCount} Oyunculu Parti Maçı`;
  }

  return rawSub;
}

async function waitForFontsQuickly(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  if (document.fonts.status === 'loaded') return;
  await Promise.race([
    document.fonts.ready.then(() => undefined).catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, 250)),
  ]);
}

function drawBackgroundAndFrame(ctx: CanvasRenderingContext2D): void {
  const W = SHARE_CARD_WIDTH;
  const H = SHARE_CARD_HEIGHT;

  // Ana derin gece gradyanı
  const bgGrad = ctx.createLinearGradient(0, 0, W * 0.25, H);
  bgGrad.addColorStop(0, '#090913');
  bgGrad.addColorStop(0.45, '#111124');
  bgGrad.addColorStop(1, '#08080e');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Altın üst sol spot ışığı
  const goldGlow = ctx.createRadialGradient(210, 180, 20, 210, 180, 560);
  goldGlow.addColorStop(0, 'rgba(245, 158, 11, 0.28)');
  goldGlow.addColorStop(0.5, 'rgba(245, 158, 11, 0.08)');
  goldGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = goldGlow;
  ctx.fillRect(0, 0, W, H);

  // İndigo üst sağ spot ışığı
  const indigoGlow = ctx.createRadialGradient(900, 250, 20, 900, 250, 520);
  indigoGlow.addColorStop(0, 'rgba(99, 102, 241, 0.24)');
  indigoGlow.addColorStop(0.55, 'rgba(139, 92, 246, 0.08)');
  indigoGlow.addColorStop(1, 'rgba(99, 102, 241, 0)');
  ctx.fillStyle = indigoGlow;
  ctx.fillRect(0, 0, W, H);

  // Alt sıcak altın parlama
  const bottomGlow = ctx.createRadialGradient(W / 2, H - 180, 40, W / 2, H - 180, 620);
  bottomGlow.addColorStop(0, 'rgba(234, 179, 8, 0.14)');
  bottomGlow.addColorStop(1, 'rgba(234, 179, 8, 0)');
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(0, 0, W, H);

  // İnce arcade nokta dokusu
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  const step = 30;
  for (let y = 18; y < H; y += step) {
    for (let x = 18; x < W; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Köşelerde zarif parti konfeti parçacıkları (metin alanlarından uzak)
  const confettiPieces = [
    { x: 96, y: 196, w: 14, h: 6, rot: -0.45, color: 'rgba(251, 191, 36, 0.55)' },
    { x: 142, y: 248, w: 8, h: 8, rot: 0.2, color: 'rgba(129, 140, 248, 0.45)' },
    { x: 964, y: 184, w: 14, h: 6, rot: 0.55, color: 'rgba(251, 191, 36, 0.55)' },
    { x: 920, y: 242, w: 9, h: 9, rot: -0.3, color: 'rgba(244, 114, 182, 0.45)' },
    { x: 112, y: 390, w: 12, h: 5, rot: 0.8, color: 'rgba(52, 211, 153, 0.4)' },
    { x: 970, y: 404, w: 12, h: 5, rot: -0.7, color: 'rgba(251, 146, 60, 0.45)' },
    { x: 86, y: 710, w: 7, h: 7, rot: 0.1, color: 'rgba(251, 191, 36, 0.35)' },
    { x: 992, y: 700, w: 7, h: 7, rot: 0.4, color: 'rgba(129, 140, 248, 0.35)' },
  ];
  ctx.save();
  for (const p of confettiPieces) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    drawRoundedRectPath(ctx, -p.w / 2, -p.h / 2, p.w, p.h, 3);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Dış cam çerçeve
  const frameX = 34;
  const frameY = 34;
  const frameW = W - 68;
  const frameH = H - 68;

  ctx.save();
  drawRoundedRectPath(ctx, frameX, frameY, frameW, frameH, 44);
  ctx.fillStyle = 'rgba(18, 18, 28, 0.72)';
  ctx.fill();

  // Üst altın şerit (çerçeve içine kırpılmış)
  ctx.save();
  ctx.clip();
  const topBarGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY);
  topBarGrad.addColorStop(0, '#f59e0b');
  topBarGrad.addColorStop(0.35, '#fde047');
  topBarGrad.addColorStop(0.7, '#f97316');
  topBarGrad.addColorStop(1, '#6366f1');
  ctx.fillStyle = topBarGrad;
  ctx.fillRect(frameX, frameY, frameW, 9);
  ctx.restore();

  // Çerçeve altın-indigo kenarlık
  const borderGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
  borderGrad.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
  borderGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)');
  borderGrad.addColorStop(1, 'rgba(129, 140, 248, 0.42)');
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, frameX, frameY, frameW, frameH, 44);
  ctx.stroke();
  ctx.restore();
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  input: ShareCardInput,
  dateLabel: string
): void {
  const leftX = 76;
  const topY = 74;

  // Game Hub logo kutusu
  ctx.save();
  const logoGrad = ctx.createLinearGradient(leftX, topY, leftX + 60, topY + 60);
  logoGrad.addColorStop(0, '#fbbf24');
  logoGrad.addColorStop(1, '#f97316');
  drawRoundedRectPath(ctx, leftX, topY, 60, 60, 18);
  ctx.fillStyle = logoGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = `32px ${EMOJI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🎮', leftX + 30, topY + 32);

  // GAME HUB başlığı + alt etiket
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 32px ${DISPLAY_FONT}`;
  ctx.fillText('GAME HUB', leftX + 76, topY + 31);

  ctx.fillStyle = '#fbbf24';
  ctx.font = `800 14px ${DISPLAY_FONT}`;
  ctx.fillText(
    input.matchType === 'marathon'
      ? 'PARTİ MARATONU KARNESİ'
      : 'RESMİ MAÇ KARNESİ',
    leftX + 77,
    topY + 53
  );
  ctx.restore();

  // Sağ üst: Oda Kodu rozeti + tarih
  const rightEdge = SHARE_CARD_WIDTH - 76;
  const codeText = (input.roomCode || 'ODA').toUpperCase();

  ctx.save();
  const pillW = 204;
  const pillH = 54;
  const pillX = rightEdge - pillW;
  const pillY = topY + 3;

  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 27);
  ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#a1a1aa';
  ctx.font = `800 13px ${DISPLAY_FONT}`;
  ctx.fillText('ODA', pillX + 20, pillY + pillH / 2 + 1);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#fde68a';
  ctx.font = `900 25px 'SFMono-Regular', Consolas, ${DISPLAY_FONT}`;
  ctx.fillText(`#${codeText}`, pillX + pillW - 20, pillY + pillH / 2 + 1);

  // Tarih damgası
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#71717a';
  ctx.font = `600 14px ${BODY_FONT}`;
  ctx.fillText(dateLabel, rightEdge - 8, pillY + pillH + 22);
  ctx.restore();
}

function drawMatchHero(
  ctx: CanvasRenderingContext2D,
  input: ShareCardInput,
  playerCount: number
): void {
  const centerX = SHARE_CARD_WIDTH / 2;

  // Üst altın kategori rozeti
  const outcomeType = input.outcome?.outcomeType;
  const eyebrow =
    input.matchType === 'marathon'
      ? '🏆 PARTİ MARATONU FİNALİ'
      : outcomeType === 'coop'
      ? '🤝 EKİP GÖREVİ SONUCU'
      : outcomeType === 'faction'
      ? '🕵️ TARAF MÜCADELESİ SONUCU'
      : '✨ ŞAMPİYONLUK PODYUMU';

  ctx.save();
  ctx.font = `800 16px ${DISPLAY_FONT}`;
  const eyebrowW = ctx.measureText(eyebrow).width + 40;
  drawPill(ctx, {
    x: centerX - eyebrowW / 2,
    y: 162,
    text: eyebrow,
    font: `800 16px ${DISPLAY_FONT}`,
    bg: 'rgba(245, 158, 11, 0.18)',
    border: 'rgba(251, 191, 36, 0.45)',
    color: '#fde68a',
    paddingX: 20,
    height: 36,
  });

  // Ana Oyun / Maraton Başlığı
  const titleText = (input.matchTitle || 'Game Hub').trim();
  const titleSize = fitFontSize(ctx, titleText, 900, 50, 34, 900, DISPLAY_FONT);
  ctx.font = `900 ${titleSize}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(245, 158, 11, 0.25)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(fitText(ctx, titleText, 900), centerX, 250);
  ctx.shadowBlur = 0;

  // Alt başlık
  const subtitle = resolveHeroSubtitle(input, playerCount);
  ctx.font = `600 22px ${BODY_FONT}`;
  ctx.fillStyle = '#d4d4d8';
  ctx.fillText(fitText(ctx, subtitle, 880), centerX, 286);

  // Altın merkezli ince ayırıcı çizgi
  const lineGrad = ctx.createLinearGradient(120, 310, SHARE_CARD_WIDTH - 120, 310);
  lineGrad.addColorStop(0, 'rgba(251, 191, 36, 0)');
  lineGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.42)');
  lineGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(120, 310);
  ctx.lineTo(SHARE_CARD_WIDTH - 120, 310);
  ctx.stroke();
  ctx.restore();
}

function drawPlayerPrestigeBadges(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  y: number,
  player: ShareCardPlayer
): void {
  const trophies = Number(player.trophies || 0);
  const streak = Number(player.winStreak || 0);
  const badges: Array<{ text: string; bg: string; border: string; color: string }> = [];

  if (trophies > 0) {
    badges.push({
      text: `🏆 ${trophies}`,
      bg: 'rgba(245, 158, 11, 0.22)',
      border: 'rgba(251, 191, 36, 0.55)',
      color: '#fde68a',
    });
  }
  if (streak >= 2) {
    badges.push({
      text: `🔥 ${streak} Seri`,
      bg: 'rgba(249, 115, 22, 0.24)',
      border: 'rgba(251, 146, 60, 0.55)',
      color: '#fed7aa',
    });
  }

  if (badges.length === 0) return;

  ctx.save();
  const font = `800 14px ${DISPLAY_FONT}`;
  ctx.font = font;
  const gap = 8;
  const widths = badges.map((b) => Math.ceil(ctx.measureText(b.text).width + 22));
  const totalW = widths.reduce((sum, w) => sum + w, 0) + gap * (badges.length - 1);
  let cursorX = centerX - totalW / 2;

  badges.forEach((b, idx) => {
    drawPill(ctx, {
      x: cursorX,
      y,
      text: b.text,
      font,
      bg: b.bg,
      border: b.border,
      color: b.color,
      paddingX: 11,
      height: 26,
    });
    cursorX += widths[idx] + gap;
  });
  ctx.restore();
}

function drawPodiumSection(
  ctx: CanvasRenderingContext2D,
  sortedPlayers: ShareCardPlayer[],
  unitLabel: string
): number {
  const first = sortedPlayers[0];
  const second = sortedPlayers[1];
  const third = sortedPlayers[2];
  const rest = sortedPlayers.slice(3);

  const podiumBottomY = 736;

  interface SlotSpec {
    player: ShareCardPlayer;
    rank: 1 | 2 | 3;
    centerX: number;
    barW: number;
    barH: number;
    avatarRadius: number;
    medal: string;
  }

  const slots: SlotSpec[] = [];
  if (second && third && first) {
    slots.push(
      {
        player: second,
        rank: 2,
        centerX: 242,
        barW: 248,
        barH: 130,
        avatarRadius: 44,
        medal: '🥈',
      },
      {
        player: first,
        rank: 1,
        centerX: 540,
        barW: 288,
        barH: 168,
        avatarRadius: 52,
        medal: '🥇',
      },
      {
        player: third,
        rank: 3,
        centerX: 838,
        barW: 248,
        barH: 104,
        avatarRadius: 44,
        medal: '🥉',
      }
    );
  } else if (first && second) {
    slots.push(
      {
        player: first,
        rank: 1,
        centerX: 390,
        barW: 286,
        barH: 168,
        avatarRadius: 52,
        medal: '🥇',
      },
      {
        player: second,
        rank: 2,
        centerX: 702,
        barW: 256,
        barH: 128,
        avatarRadius: 44,
        medal: '🥈',
      }
    );
  } else if (first) {
    slots.push({
      player: first,
      rank: 1,
      centerX: 540,
      barW: 310,
      barH: 168,
      avatarRadius: 54,
      medal: '🥇',
    });
  }

  // Önce 2. ve 3., sonra 1. çizilsin ki şampiyon halesi önde dursun
  const renderOrder = [...slots].sort((a, b) => b.rank - a.rank);

  for (const slot of renderOrder) {
    const isWinner = slot.rank === 1;
    const barX = slot.centerX - slot.barW / 2;
    const barY = podiumBottomY - slot.barH;

    // 1. Podyum basamağı
    ctx.save();
    if (isWinner) {
      ctx.shadowColor = 'rgba(245, 158, 11, 0.45)';
      ctx.shadowBlur = 34;
    }

    const barGrad = ctx.createLinearGradient(barX, barY, barX, podiumBottomY);
    if (slot.rank === 1) {
      barGrad.addColorStop(0, '#fde047');
      barGrad.addColorStop(0.42, '#f59e0b');
      barGrad.addColorStop(1, '#b45309');
    } else if (slot.rank === 2) {
      barGrad.addColorStop(0, '#cbd5e1');
      barGrad.addColorStop(0.45, '#64748b');
      barGrad.addColorStop(1, '#334155');
    } else {
      barGrad.addColorStop(0, '#fdba74');
      barGrad.addColorStop(0.45, '#c2410c');
      barGrad.addColorStop(1, '#7c2d12');
    }

    drawRoundedRectPath(ctx, barX, barY, slot.barW, slot.barH, [26, 26, 12, 12]);
    ctx.fillStyle = barGrad;
    ctx.fill();
    ctx.shadowBlur = 0;

    // Üst parlak cam yansıması
    ctx.strokeStyle =
      slot.rank === 1
        ? 'rgba(254, 249, 195, 0.85)'
        : slot.rank === 2
        ? 'rgba(241, 245, 249, 0.55)'
        : 'rgba(254, 215, 170, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Basamak içi: Madalya + Puan + Birim
    const textDark = slot.rank === 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `${isWinner ? 42 : 32}px ${EMOJI_FONT}`;
    ctx.fillText(slot.medal, slot.centerX, barY + (isWinner ? 38 : 30));

    ctx.fillStyle = textDark ? '#09090b' : '#ffffff';
    ctx.font = `900 ${isWinner ? 46 : 36}px ${DISPLAY_FONT}`;
    ctx.fillText(
      String(slot.player.score),
      slot.centerX,
      barY + (isWinner ? 96 : slot.rank === 2 ? 75 : 64)
    );

    ctx.fillStyle = textDark ? 'rgba(9, 9, 11, 0.72)' : 'rgba(255, 255, 255, 0.78)';
    ctx.font = `800 ${isWinner ? 15 : 13}px ${DISPLAY_FONT}`;
    ctx.fillText(
      unitLabel.toLocaleUpperCase('tr-TR'),
      slot.centerX,
      barY + (isWinner ? 134 : slot.rank === 2 ? 105 : 88)
    );
    ctx.restore();

    // 2. Kupa / Seri rozeti + Oyuncu adı + Avatar
    const hasPrestige =
      Number(slot.player.trophies || 0) > 0 || Number(slot.player.winStreak || 0) >= 2;
    const prestigeY = barY - 34;
    const nameY = hasPrestige ? prestigeY - 12 : barY - 16;
    const avatarCenterY = nameY - 32 - slot.avatarRadius;

    // Şampiyon arkası yumuşak altın hale
    if (isWinner) {
      const halo = ctx.createRadialGradient(
        slot.centerX,
        avatarCenterY,
        16,
        slot.centerX,
        avatarCenterY,
        118
      );
      halo.addColorStop(0, 'rgba(251, 191, 36, 0.45)');
      halo.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(slot.centerX, avatarCenterY, 118, 0, Math.PI * 2);
      ctx.fill();

      // Şampiyon tacı
      ctx.save();
      ctx.font = `44px ${EMOJI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👑', slot.centerX, avatarCenterY - slot.avatarRadius - 24);
      ctx.restore();
    }

    // Avatar çemberi
    ctx.save();
    ctx.beginPath();
    ctx.arc(slot.centerX, avatarCenterY, slot.avatarRadius, 0, Math.PI * 2);
    ctx.fillStyle = isWinner ? '#272013' : '#1e1e2c';
    ctx.fill();
    ctx.lineWidth = isWinner ? 5 : 3.5;
    ctx.strokeStyle =
      slot.rank === 1 ? '#fbbf24' : slot.rank === 2 ? '#cbd5e1' : '#fb923c';
    ctx.stroke();

    const avatarChar =
      slot.player.avatar?.trim() ||
      (slot.player.name?.trim()?.[0] || '🎮').toUpperCase();
    const isEmojiAvatar = /[^\w\s]/.test(avatarChar);
    ctx.font = isEmojiAvatar
      ? `${isWinner ? 54 : 44}px ${EMOJI_FONT}`
      : `900 ${isWinner ? 44 : 36}px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(avatarChar, slot.centerX, avatarCenterY + 3);
    ctx.restore();

    // Oyuncu adı
    ctx.save();
    ctx.font = `800 ${isWinner ? 28 : 23}px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(fitText(ctx, slot.player.name || 'Oyuncu', slot.barW - 10), slot.centerX, nameY);
    ctx.restore();

    // Kupa / Seri rozeti
    if (hasPrestige) {
      drawPlayerPrestigeBadges(ctx, slot.centerX, prestigeY, slot.player);
    }
  }

  // Podyum taban çizgisi
  ctx.save();
  const baseGrad = ctx.createLinearGradient(86, podiumBottomY, SHARE_CARD_WIDTH - 86, podiumBottomY);
  baseGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  baseGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.45)');
  baseGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.strokeStyle = baseGrad;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(86, podiumBottomY);
  ctx.lineTo(SHARE_CARD_WIDTH - 86, podiumBottomY);
  ctx.stroke();
  ctx.restore();

  // 4. ve sonrası için kompakt şerit
  if (rest.length > 0) {
    const stripY = podiumBottomY + 18;
    const shownRest = rest.slice(0, 3);
    const moreCount = rest.length - shownRest.length;
    const summaryParts = shownRest.map(
      (p, i) => `${i + 4}. ${p.avatar || '🎮'} ${p.name} (${p.score})`
    );
    if (moreCount > 0) {
      summaryParts.push(`+${moreCount} oyuncu`);
    }

    ctx.save();
    const stripText = summaryParts.join('   •   ');
    const stripW = 924;
    const stripX = (SHARE_CARD_WIDTH - stripW) / 2;
    drawRoundedRectPath(ctx, stripX, stripY, stripW, 42, 21);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `600 18px ${BODY_FONT}`;
    ctx.fillStyle = '#d4d4d8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fitText(ctx, stripText, stripW - 40), SHARE_CARD_WIDTH / 2, stripY + 22);
    ctx.restore();

    return stripY + 60;
  }

  return podiumBottomY + 26;
}

function drawTeamOutcomeSection(
  ctx: CanvasRenderingContext2D,
  players: ShareCardPlayer[],
  outcome: GameOutcome,
  unitLabel: string
): number {
  const cardX = 76;
  const cardW = SHARE_CARD_WIDTH - 152;
  const startY = 336;
  const winnerSet = new Set(outcome.winnerUids || []);
  const winners = players.filter((p) => winnerSet.has(p.uid));
  const others = players.filter((p) => !winnerSet.has(p.uid));
  const isCoop = outcome.outcomeType === 'coop';
  const isVictory = winners.length > 0;

  const headline =
    outcome.summaryLabel?.trim() ||
    (isCoop
      ? isVictory
        ? 'Ekip Görevi Başarıyla Tamamladı!'
        : 'Ekip Bu Turda Görevi Kaçırdı'
      : isVictory
      ? 'Kazanan Taraf Zafere Ulaştı!'
      : 'Maç Sonuçlandı');

  const showcased = isVictory ? winners : players;
  const visible = showcased.slice(0, 6);
  const hiddenCount = Math.max(0, showcased.length - visible.length);
  const cols = visible.length <= 2 ? Math.max(1, visible.length) : 3;
  const rows = Math.max(1, Math.ceil(visible.length / cols));
  const tileH = rows === 1 ? 156 : 124;
  const headerH = 114;
  const gridGap = 16;
  const contentH = headerH + rows * tileH + (rows - 1) * gridGap + 30;
  const cardH = Math.min(400, Math.max(296, contentH));

  ctx.save();
  drawRoundedRectPath(ctx, cardX, startY, cardW, cardH, 32);
  const panelGrad = ctx.createLinearGradient(cardX, startY, cardX + cardW, startY + cardH);
  if (isVictory) {
    panelGrad.addColorStop(0, 'rgba(245, 158, 11, 0.18)');
    panelGrad.addColorStop(0.5, 'rgba(24, 24, 38, 0.92)');
    panelGrad.addColorStop(1, 'rgba(16, 185, 129, 0.16)');
  } else {
    panelGrad.addColorStop(0, 'rgba(244, 63, 94, 0.18)');
    panelGrad.addColorStop(0.5, 'rgba(24, 24, 38, 0.92)');
    panelGrad.addColorStop(1, 'rgba(99, 102, 241, 0.14)');
  }
  ctx.fillStyle = panelGrad;
  ctx.fill();
  ctx.strokeStyle = isVictory
    ? 'rgba(251, 191, 36, 0.5)'
    : 'rgba(251, 113, 133, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Üst başlık
  const centerX = SHARE_CARD_WIDTH / 2;
  ctx.font = `40px ${EMOJI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isVictory ? (isCoop ? '🤝' : '👑') : '💥', centerX, startY + 42);

  ctx.font = `900 30px ${DISPLAY_FONT}`;
  ctx.fillStyle = isVictory ? '#fde68a' : '#fecdd3';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(fitText(ctx, headline, cardW - 72), centerX, startY + 96);

  // Kazanan / ekip kartları
  const gridPadX = 28;
  const gridW = cardW - gridPadX * 2;
  const tileW = (gridW - gridGap * (cols - 1)) / cols;
  const gridTopY = startY + headerH;

  visible.forEach((player, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const itemsInRow =
      row === rows - 1 && visible.length % cols !== 0 ? visible.length % cols : cols;
    const rowTotalW = itemsInRow * tileW + (itemsInRow - 1) * gridGap;
    const rowStartX = cardX + (cardW - rowTotalW) / 2;
    const x = rowStartX + col * (tileW + gridGap);
    const y = gridTopY + row * (tileH + gridGap);

    drawRoundedRectPath(ctx, x, y, tileW, tileH, 22);
    ctx.fillStyle = isVictory
      ? 'rgba(251, 191, 36, 0.11)'
      : 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.strokeStyle = isVictory
      ? 'rgba(251, 191, 36, 0.42)'
      : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const cx = x + tileW / 2;
    const avRadius = rows === 1 ? 30 : 24;
    const avY = y + (rows === 1 ? 46 : 36);

    ctx.beginPath();
    ctx.arc(cx, avY, avRadius, 0, Math.PI * 2);
    ctx.fillStyle = isVictory ? '#272013' : '#1e1e2c';
    ctx.fill();
    ctx.strokeStyle = isVictory ? '#fbbf24' : '#a1a1aa';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const avatarChar =
      player.avatar?.trim() || (player.name?.trim()?.[0] || '🎮').toUpperCase();
    ctx.font = `${rows === 1 ? 30 : 24}px ${EMOJI_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(avatarChar, cx, avY + 2);

    ctx.font = `800 ${rows === 1 ? 22 : 19}px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(
      fitText(ctx, player.name || 'Oyuncu', tileW - 24),
      cx,
      y + (rows === 1 ? 108 : 88)
    );

    const hasScore = Number(player.score || 0) > 0;
    const metaLine = hasScore
      ? `${player.score} ${unitLabel}`
      : isVictory
      ? `🏆 ${Math.max(1, Number(player.trophies || 0))} Kupa`
      : 'Takım Üyesi';
    ctx.font = `700 15px ${BODY_FONT}`;
    ctx.fillStyle = isVictory ? '#fde68a' : '#a1a1aa';
    ctx.fillText(fitText(ctx, metaLine, tileW - 24), cx, y + tileH - 18);
  });

  ctx.restore();

  let cursorY = startY + cardH + 18;

  // Diğer oyuncular veya taşan kazananlar şeridi
  const stripItems: string[] = [];
  if (hiddenCount > 0) {
    stripItems.push(`+${hiddenCount} kazanan daha`);
  }
  if (isVictory && others.length > 0) {
    const shownOthers = others.slice(0, 4).map((p) => `${p.avatar || '🎮'} ${p.name}`);
    const restOthers = others.length - shownOthers.length;
    stripItems.push(
      `Karşı Taraf: ${shownOthers.join(', ')}${restOthers > 0 ? ` +${restOthers}` : ''}`
    );
  }

  if (stripItems.length > 0) {
    const stripW = 924;
    const stripX = (SHARE_CARD_WIDTH - stripW) / 2;
    ctx.save();
    drawRoundedRectPath(ctx, stripX, cursorY, stripW, 42, 21);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `600 17px ${BODY_FONT}`;
    ctx.fillStyle = '#d4d4d8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      fitText(ctx, stripItems.join('   •   '), stripW - 40),
      SHARE_CARD_WIDTH / 2,
      cursorY + 22
    );
    ctx.restore();
    cursorY += 58;
  }

  return cursorY + 8;
}

function drawCommentarySection(
  ctx: CanvasRenderingContext2D,
  startY: number,
  summary: MatchSummaryState,
  persona: RefereePersona
): number {
  const cardX = 76;
  const cardW = SHARE_CARD_WIDTH - 152;
  const meta = getRefereePersonaMeta(summary.persona || persona);
  const palette = PERSONA_PALETTES[meta.id];

  ctx.save();
  ctx.font = `600 22px ${BODY_FONT}`;
  const quoteLines = wrapText(ctx, `“${summary.commentary.trim()}”`, cardW - 60, 4);
  const lineHeight = 31;
  const headerH = 54;
  const paddingBottom = 24;
  const cardH = Math.max(132, headerH + 14 + quoteLines.length * lineHeight + paddingBottom);

  // Kart arka planı
  drawRoundedRectPath(ctx, cardX, startY, cardW, cardH, 28);
  ctx.fillStyle = 'rgba(24, 24, 38, 0.9)';
  ctx.fill();

  // Sol vurgu çubuğu (kırpılmış)
  ctx.save();
  ctx.clip();
  const stripeGrad = ctx.createLinearGradient(cardX, startY, cardX, startY + cardH);
  stripeGrad.addColorStop(0, palette.stripeStart);
  stripeGrad.addColorStop(1, palette.stripeEnd);
  ctx.fillStyle = stripeGrad;
  ctx.fillRect(cardX, startY, 7, cardH);

  // Hafif sol üst renk parıltısı
  const innerGlow = ctx.createRadialGradient(cardX + 40, startY + 20, 10, cardX + 40, startY + 20, 280);
  innerGlow.addColorStop(0, palette.glow);
  innerGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = innerGlow;
  ctx.fillRect(cardX, startY, cardW, cardH);
  ctx.restore();

  // Kart kenarlığı
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1.5;
  drawRoundedRectPath(ctx, cardX, startY, cardW, cardH, 28);
  ctx.stroke();

  // Başlık satırı
  const headerY = startY + 22;
  ctx.font = `24px ${EMOJI_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(meta.icon, cardX + 28, headerY + 14);

  ctx.font = `800 20px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${meta.name} Yorumu`, cardX + 64, headerY + 14);

  const badgeFont = `800 13px ${DISPLAY_FONT}`;
  const badgeText = 'MAÇ ÖZETİ';
  ctx.font = badgeFont;
  const badgeW = Math.ceil(ctx.measureText(badgeText).width + 28);
  drawPill(ctx, {
    x: cardX + cardW - badgeW - 24,
    y: headerY,
    text: badgeText,
    font: badgeFont,
    bg: palette.pillBg,
    border: palette.pillBorder,
    color: palette.pillText,
    paddingX: 14,
    height: 28,
  });

  // Yorum satırları
  ctx.font = `600 22px ${BODY_FONT}`;
  ctx.fillStyle = '#f4f4f5';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const textStartY = startY + headerH + 30;
  quoteLines.forEach((line, idx) => {
    ctx.fillText(line, cardX + 30, textStartY + idx * lineHeight);
  });

  ctx.restore();
  return startY + cardH + 22;
}

function drawMiniTitlesSection(
  ctx: CanvasRenderingContext2D,
  startY: number,
  maxBottomY: number,
  titles: PlayerMiniTitle[],
  players: ShareCardPlayer[],
  persona: RefereePersona
): void {
  if (titles.length === 0) return;

  const availableH = maxBottomY - startY;
  if (availableH < 96) return;

  const palette = PERSONA_PALETTES[persona];
  const playerMap = new Map(players.map((p) => [p.uid, p]));
  const sectionX = 76;
  const sectionW = SHARE_CARD_WIDTH - 152;

  ctx.save();
  ctx.font = `800 15px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#fbbf24';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('🏅  GÜNÜN MİNİ ÜNVANLARI', sectionX + 4, startY + 16);

  const gridTop = startY + 30;
  const gridAvailH = maxBottomY - gridTop;
  const gapX = 16;
  const gapY = 14;
  const colW = (sectionW - gapX) / 2;

  // Alanına göre kaç satır sığacağını dinamik belirle (en fazla 3 satır = 6 oyuncu)
  const wantRows = Math.min(3, Math.ceil(titles.length / 2));
  let rows = wantRows;
  let cardH = Math.floor((gridAvailH - gapY * (rows - 1)) / rows);

  while (rows > 1 && cardH < 64) {
    rows -= 1;
    cardH = Math.floor((gridAvailH - gapY * (rows - 1)) / rows);
  }
  cardH = Math.min(cardH, 92);

  const maxCards = rows * 2;
  const visibleTitles = titles.slice(0, maxCards);
  const hiddenCount = Math.max(0, titles.length - visibleTitles.length);
  const showReason = cardH >= 72;

  if (hiddenCount > 0) {
    ctx.font = `700 13px ${BODY_FONT}`;
    ctx.fillStyle = '#a1a1aa';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`+${hiddenCount} oyuncu daha`, sectionX + sectionW - 4, startY + 16);
  }

  visibleTitles.forEach((award, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = sectionX + col * (colW + gapX);
    const y = gridTop + row * (cardH + gapY);

    const player = playerMap.get(award.uid);
    const playerName = player?.name || 'Oyuncu';
    const avatar = player?.avatar || (playerName.trim()?.[0] || '🎮').toUpperCase();

    drawRoundedRectPath(ctx, x, y, colW, cardH, 22);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Avatar çemberi
    const avRadius = showReason ? 22 : 19;
    const avCx = x + 16 + avRadius;
    const avCy = y + cardH / 2;

    ctx.beginPath();
    ctx.arc(avCx, avCy, avRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    ctx.font = `${showReason ? 22 : 19}px ${EMOJI_FONT}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(avatar, avCx, avCy + 1);

    // Sağ metin bloğu
    const textX = avCx + avRadius + 14;
    const textMaxW = x + colW - textX - 14;

    // Üst satır: İsim + Ünvan rozeti
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 17px ${DISPLAY_FONT}`;
    const nameStr = fitText(ctx, playerName, Math.min(130, textMaxW * 0.42));
    const nameW = ctx.measureText(nameStr).width;
    const row1Y = showReason ? y + Math.round(cardH * 0.34) : y + cardH / 2;

    ctx.fillStyle = '#ffffff';
    ctx.fillText(nameStr, textX, row1Y);

    const pillH = showReason ? 25 : 27;
    const pillX = textX + nameW + 10;
    const pillMaxW = Math.max(84, textMaxW - nameW - 10);
    drawPill(ctx, {
      x: pillX,
      y: row1Y - pillH / 2,
      text: `${award.emoji || '🏅'} ${award.title}`,
      font: `800 13px ${DISPLAY_FONT}`,
      bg: palette.pillBg,
      border: palette.pillBorder,
      color: palette.pillText,
      paddingX: 10,
      height: pillH,
      maxWidth: pillMaxW,
    });

    if (showReason && award.reason) {
      ctx.font = `500 14px ${BODY_FONT}`;
      ctx.fillStyle = '#a1a1aa';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(fitText(ctx, award.reason, textMaxW), textX, y + cardH - 14);
    }
  });

  ctx.restore();
}

function drawFallbackHighlightsSection(
  ctx: CanvasRenderingContext2D,
  startY: number,
  maxBottomY: number,
  input: ShareCardInput,
  sortedPlayers: ShareCardPlayer[],
  unitLabel: string
): void {
  const cardX = 76;
  const cardW = SHARE_CARD_WIDTH - 152;
  const availableH = maxBottomY - startY;
  if (availableH < 120) return;

  ctx.save();
  const games = (input.marathonGames || []).filter(Boolean);
  const cardH = Math.min(availableH, games.length > 0 ? 220 : 184);
  const y = startY + Math.max(0, Math.floor((availableH - cardH) / 2));

  drawRoundedRectPath(ctx, cardX, y, cardW, cardH, 28);
  ctx.fillStyle = 'rgba(24, 24, 38, 0.82)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (input.matchType === 'marathon' && games.length > 0) {
    ctx.font = `800 16px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`🏆  OYNANAN MARATON OYUNLARI (${games.length})`, SHARE_CARD_WIDTH / 2, y + 46);

    const lineText = games.map((g, i) => `${i + 1}. ${g}`).join('   •   ');
    ctx.font = `600 21px ${BODY_FONT}`;
    ctx.fillStyle = '#e4e4e7';
    const lines = wrapText(ctx, lineText, cardW - 80, 3);
    lines.forEach((line, idx) => {
      ctx.fillText(line, SHARE_CARD_WIDTH / 2, y + 92 + idx * 34);
    });
  } else {
    const leader = sortedPlayers[0];
    ctx.font = `800 16px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#fbbf24';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('✨  MAÇIN ÖZETİ', SHARE_CARD_WIDTH / 2, y + 48);

    const headline = input.outcome?.summaryLabel?.trim()
      ? input.outcome.summaryLabel.trim()
      : leader
      ? `${leader.avatar || '👑'} ${leader.name}, ${leader.score} ${unitLabel} ile podyumun zirvesine çıktı!`
      : 'Harika bir parti maçı tamamlandı!';
    ctx.font = `700 24px ${DISPLAY_FONT}`;
    ctx.fillStyle = '#ffffff';
    const lines = wrapText(ctx, headline, cardW - 80, 2);
    lines.forEach((line, idx) => {
      ctx.fillText(line, SHARE_CARD_WIDTH / 2, y + 96 + idx * 36);
    });
  }
  ctx.restore();
}

function drawFooter(ctx: CanvasRenderingContext2D, roomCode: string): void {
  const footerLineY = 1244;
  const textY = 1280;

  ctx.save();
  const lineGrad = ctx.createLinearGradient(76, footerLineY, SHARE_CARD_WIDTH - 76, footerLineY);
  lineGrad.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
  lineGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.35)');
  lineGrad.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(76, footerLineY);
  ctx.lineTo(SHARE_CARD_WIDTH - 76, footerLineY);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 20px ${DISPLAY_FONT}`;
  ctx.fillStyle = '#fde68a';
  ctx.fillText('🎮  game-hub.bllarl.com.tr', 76, textY);

  ctx.textAlign = 'right';
  ctx.font = `600 18px ${BODY_FONT}`;
  ctx.fillStyle = '#a1a1aa';
  ctx.fillText(
    `Oda #${(roomCode || 'HUB').toUpperCase()}  •  v${CURRENT_VERSION}`,
    SHARE_CARD_WIDTH - 76,
    textY
  );
  ctx.restore();
}

/**
 * Harici kütüphane kullanmadan 1080x1350 boyutunda PNG Maç Karnesi üretir.
 */
export async function generateMatchShareCard(
  input: ShareCardInput
): Promise<GeneratedShareCard> {
  await waitForFontsQuickly();

  const canvas = document.createElement('canvas');
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tarayıcı Canvas 2D bağlamını başlatamadı.');
  }

  const unitLabel = input.unitLabel || (input.matchType === 'marathon' ? 'MP' : 'puan');
  const sortedPlayers = [...input.players].sort((a, b) => b.score - a.score);
  const dateLabel = formatDateTr(input.createdAt || new Date());
  const effectivePersona = input.summary?.persona || input.persona || 'standard';

  drawBackgroundAndFrame(ctx);
  drawHeader(ctx, input, dateLabel);
  drawMatchHero(ctx, input, sortedPlayers.length);

  let cursorY =
    input.outcome &&
    (input.outcome.outcomeType === 'faction' || input.outcome.outcomeType === 'coop')
      ? drawTeamOutcomeSection(ctx, sortedPlayers, input.outcome, unitLabel)
      : drawPodiumSection(ctx, sortedPlayers, unitLabel);

  const hasReadySummary = Boolean(
    input.summary &&
      input.summary.status === 'ready' &&
      input.summary.commentary?.trim()
  );

  const footerTopLimit = 1226;

  if (hasReadySummary && input.summary) {
    cursorY = drawCommentarySection(ctx, cursorY, input.summary, effectivePersona);
    if (Array.isArray(input.summary.titles) && input.summary.titles.length > 0) {
      drawMiniTitlesSection(
        ctx,
        cursorY,
        footerTopLimit,
        input.summary.titles,
        sortedPlayers,
        effectivePersona
      );
    }
  } else {
    drawFallbackHighlightsSection(
      ctx,
      cursorY,
      footerTopLimit,
      input,
      sortedPlayers,
      unitLabel
    );
  }

  drawFooter(ctx, input.roomCode);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('PNG görseli oluşturulamadı.'));
      },
      'image/png',
      1
    );
  });

  const codeSlug = slugifyFilePart(input.roomCode || 'oda');
  const titleSlug = slugifyFilePart(input.matchTitle || 'mac-karnesi');
  const fileName = `game-hub-${titleSlug}-${codeSlug}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  return { blob, file, fileName };
}

function isMobileShareEnvironment(): boolean {
  if (typeof navigator === 'undefined') return false;
  const navWithUaData = navigator as Navigator & {
    userAgentData?: { mobile?: boolean };
  };
  if (typeof navWithUaData.userAgentData?.mobile === 'boolean') {
    return navWithUaData.userAgentData.mobile;
  }
  const ua = navigator.userAgent || '';
  const isIpadOS =
    /Macintosh/i.test(ua) &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || isIpadOS;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * PNG skor kartını üretir; mobilde Web Share API (WhatsApp / sistem paylaşım menüsü)
 * ile paylaşır, masaüstünde veya paylaşım desteklenmiyorsa PNG'yi otomatik indirir.
 */
export async function shareOrDownloadMatchCard(
  input: ShareCardInput
): Promise<ShareScorecardResult> {
  const { blob, file, fileName } = await generateMatchShareCard(input);

  const leader = [...input.players].sort((a, b) => b.score - a.score)[0];
  const unitLabel = input.unitLabel || (input.matchType === 'marathon' ? 'MP' : 'puan');
  const shareText = (() => {
    if (
      input.outcome &&
      (input.outcome.outcomeType === 'faction' || input.outcome.outcomeType === 'coop')
    ) {
      const winnerSet = new Set(input.outcome.winnerUids || []);
      const winners = input.players.filter((p) => winnerSet.has(p.uid));
      const summary = input.outcome.summaryLabel?.trim();
      if (summary) {
        return `🏆 Game Hub — ${input.matchTitle}: ${summary}`;
      }
      if (winners.length > 0) {
        return `🏆 Game Hub — ${input.matchTitle} sonucu! Kazananlar: ${winners
          .map((w) => `${w.avatar || '👑'} ${w.name}`)
          .join(', ')}`;
      }
      return `🏆 Game Hub — ${input.matchTitle} maç karnesi!`;
    }
    return leader
      ? `🏆 Game Hub — ${input.matchTitle} sonucu! Şampiyon: ${leader.avatar || '👑'} ${leader.name} (${leader.score} ${unitLabel})`
      : `🏆 Game Hub — ${input.matchTitle} maç karnesi!`;
  })();

  const canUseMobileNativeShare =
    isMobileShareEnvironment() &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    (() => {
      try {
        return navigator.canShare({ files: [file] });
      } catch {
        return false;
      }
    })();

  if (canUseMobileNativeShare) {
    try {
      await navigator.share({
        files: [file],
        title: `Game Hub — ${input.matchTitle}`,
        text: shareText,
      });
      return { outcome: 'shared', fileName };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { outcome: 'cancelled', fileName };
      }
      // Bazı mobil tarayıcılarda text+files kombinasyonu reddedilirse yalnızca dosya ile dene
      try {
        await navigator.share({ files: [file] });
        return { outcome: 'shared', fileName };
      } catch (retryErr) {
        if (retryErr instanceof DOMException && retryErr.name === 'AbortError') {
          return { outcome: 'cancelled', fileName };
        }
      }
    }
  }

  triggerBlobDownload(blob, fileName);
  return { outcome: 'downloaded', fileName };
}
