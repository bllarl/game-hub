const UPSTREAM_ORIGIN = 'https://game-hub-c0c21.firebaseapp.com';

export const onRequest: PagesFunction = async ({ request }) => {
  const incomingUrl = new URL(request.url);
  const targetUrl = `${UPSTREAM_ORIGIN}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers(request.headers);
  headers.delete('host');

  const method = request.method.toUpperCase();
  const body = method === 'GET' || method === 'HEAD' ? undefined : request.body;

  const upstreamRes = await fetch(targetUrl, {
    method,
    headers,
    body,
    redirect: 'manual',
  });

  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers: new Headers(upstreamRes.headers),
  });
};
