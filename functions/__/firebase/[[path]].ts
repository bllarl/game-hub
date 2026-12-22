const UPSTREAM_ORIGIN = 'https://game-hub-c02c1.firebaseapp.com';

const STRIP_REQUEST_HEADERS = [
  'host',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-for',
  'origin',
  'cf-connecting-ip',
  'cf-ipcountry',
  'cf-ray',
  'cf-visitor',
];

export const onRequest: PagesFunction = async ({ request }) => {
  const incomingUrl = new URL(request.url);
  const targetUrl = `${UPSTREAM_ORIGIN}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers(request.headers);
  for (const name of STRIP_REQUEST_HEADERS) {
    headers.delete(name);
  }

  const method = request.method.toUpperCase();
  const body = method === 'GET' || method === 'HEAD' ? undefined : request.body;

  const upstream = await fetch(targetUrl, {
    method,
    headers,
    body,
    redirect: 'manual',
  });

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers,
  });
};
