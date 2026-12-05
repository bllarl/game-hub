export const onRequestGet: PagesFunction = async () => {
  return new Response(JSON.stringify({ now: Date.now() }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, max-age=0',
      'CDN-Cache-Control': 'no-store',
      Pragma: 'no-cache',
    },
  });
};