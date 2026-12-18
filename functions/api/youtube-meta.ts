const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

interface YoutubeOEmbedResponse {
  title?: unknown;
  author_name?: unknown;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  cacheControl: string
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
    },
  });
}

export const onRequestGet: PagesFunction = async (context) => {
  const url = new URL(context.request.url);
  const rawId = (url.searchParams.get('id') || '').trim();

  if (!YOUTUBE_ID_REGEX.test(rawId)) {
    return jsonResponse({ error: 'Geçersiz YouTube video kimliği.' }, 400, 'no-store');
  }

  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
    `https://www.youtube.com/watch?v=${rawId}`
  )}&format=json`;

  try {
    const res = await fetch(oembedUrl, {
      headers: {
        Accept: 'application/json',
      },
      cf: {
        cacheEverything: true,
        cacheTtl: 86400,
      },
    } as RequestInit);

    if (!res.ok) {
      return jsonResponse(
        { error: 'Video bilgisi alınamadı.', status: res.status },
        res.status === 404 || res.status === 401 || res.status === 403 ? 404 : 502,
        'no-store'
      );
    }

    const data = (await res.json()) as YoutubeOEmbedResponse;
    const title =
      typeof data.title === 'string' ? data.title.trim().replace(/\s+/g, ' ').slice(0, 120) : '';

    if (!title) {
      return jsonResponse({ error: 'Video başlığı bulunamadı.' }, 404, 'no-store');
    }

    const authorName =
      typeof data.author_name === 'string'
        ? data.author_name.trim().slice(0, 80)
        : undefined;

    return jsonResponse(
      {
        id: rawId,
        title,
        ...(authorName ? { authorName } : {}),
      },
      200,
      'public, max-age=86400'
    );
  } catch (err) {
    console.error('youtube-meta error:', err);
    return jsonResponse({ error: 'YouTube başlık servisine ulaşılamadı.' }, 502, 'no-store');
  }
};
