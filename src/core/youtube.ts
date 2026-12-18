const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/**
 * Geçerli bir YouTube URL'sinden 11 karakterlik video kimliğini güvenli biçimde ayrıştırır.
 * Desteklenen formatlar:
 * - youtube.com/watch?v=...
 * - music.youtube.com/watch?v=...
 * - youtu.be/...
 * - youtube.com/embed/... (ve youtube-nocookie.com/embed/...)
 * - youtube.com/shorts/...
 * - youtube.com/live/...
 * Geçersiz veya eşleşmeyen tüm girdilerde kesinlikle `null` döner.
 */
export function extractYoutubeVideoId(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return null;

  // Protokol yazılmadan yapıştırılan linkleri de güvenli biçimde parse et
  const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalizedUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  const pathSegments = parsed.pathname.split('/').filter(Boolean);
  let candidate: string | null = null;

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    candidate = pathSegments[0] ?? null;
  } else {
    const first = pathSegments[0]?.toLowerCase() ?? '';
    if (first === 'watch') {
      candidate = parsed.searchParams.get('v');
    } else if (first === 'embed' || first === 'shorts' || first === 'live') {
      candidate = pathSegments[1] ?? null;
    } else if (parsed.searchParams.has('v')) {
      candidate = parsed.searchParams.get('v');
    }
  }

  if (!candidate) return null;
  const cleanId = candidate.trim();
  return YOUTUBE_ID_REGEX.test(cleanId) ? cleanId : null;
}

/**
 * Doğrulanmış 11 karakterlik video ID'sinden gizlilik dostu `youtube-nocookie.com` embed URL'si üretir.
 * Ham URL asla kabul edilmez; ID geçersizse `null` döner.
 */
export function buildYoutubeEmbedUrl(
  videoId: string | null | undefined,
  options?: { autoplay?: boolean }
): string | null {
  if (!videoId || !YOUTUBE_ID_REGEX.test(videoId)) return null;
  const autoplay = options?.autoplay ? '1' : '0';
  return `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=${autoplay}&rel=0&modestbranding=1&playsinline=1`;
}

const youtubeTitleMemoryCache = new Map<string, string>();

function cleanFetchedTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 120);
}

/**
 * Videonun gerçek YouTube başlığını hem canlıda hem yerel geliştirmede (`npm run dev`) çeker:
 * 1. Önce `/api/youtube-meta?id=<videoId>` çağırır (`res.ok` ve JSON content-type doğrular;
 *    Vite dev server'ın HTML döndürdüğü durumları ayıklar).
 * 2. Başarısız olursa CORS destekli `https://noembed.com/embed?url=...` uç noktasına düşer.
 * Başarılı sonuçları oturum boyunca önbellekte tutar; hata/iptal durumunda `null` döner.
 */
export async function fetchYoutubeVideoTitle(
  videoId: string | null | undefined,
  signalOrOptions?: AbortSignal | { signal?: AbortSignal; forceRefresh?: boolean }
): Promise<string | null> {
  if (!videoId || !YOUTUBE_ID_REGEX.test(videoId)) return null;

  const signal =
    signalOrOptions instanceof AbortSignal
      ? signalOrOptions
      : signalOrOptions?.signal;
  const forceRefresh =
    signalOrOptions instanceof AbortSignal
      ? false
      : Boolean(signalOrOptions?.forceRefresh);

  if (!forceRefresh) {
    const cached = youtubeTitleMemoryCache.get(videoId);
    if (cached) return cached;
  }

  // 1. Öncelik: Cloudflare Pages Function (`/api/youtube-meta`)
  try {
    const res = await fetch(`/api/youtube-meta?id=${encodeURIComponent(videoId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as { title?: unknown };
      const title = cleanFetchedTitle(data?.title);
      if (title) {
        youtubeTitleMemoryCache.set(videoId, title);
        return title;
      }
    }
  } catch {
    if (signal?.aborted) return null;
  }

  if (signal?.aborted) return null;

  // 2. Yedek (yerel `npm run dev` veya API 404/HTML durumunda): CORS destekli noembed
  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const res = await fetch(
      `https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      }
    );
    if (res.ok) {
      const data = (await res.json()) as { title?: unknown; error?: unknown };
      if (!data?.error) {
        const title = cleanFetchedTitle(data?.title);
        if (title) {
          youtubeTitleMemoryCache.set(videoId, title);
          return title;
        }
      }
    }
  } catch {
    // Ağ hatası veya iptal — null dön
  }

  return null;
}
