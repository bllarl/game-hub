interface TurnEnv {
  CF_TURN_KEY_ID?: string;
  CF_TURN_API_TOKEN?: string;
}

interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const FALLBACK_STUN_SERVERS: IceServerEntry[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

// Chrome/Chromium port 53'ü güvenli olmayan port (ERR_UNSAFE_PORT) olarak reddeder
function sanitizeIceServers(servers: IceServerEntry[]): IceServerEntry[] {
  const cleaned: IceServerEntry[] = [];
  for (const server of servers) {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
    const safeUrls = urls.filter(
      (u) => typeof u === 'string' && !u.includes(':53?') && !u.endsWith(':53')
    );
    if (safeUrls.length === 0) continue;
    cleaned.push({
      ...server,
      urls: safeUrls.length === 1 ? safeUrls[0] : safeUrls,
    });
  }
  return cleaned;
}

export const onRequestPost: PagesFunction<TurnEnv> = async (context) => {
  const keyId = context.env.CF_TURN_KEY_ID?.trim();
  const apiToken = context.env.CF_TURN_API_TOKEN?.trim();

  // TURN anahtarları henüz tanımlı değilse ücretsiz STUN listesine sessizce düş
  if (!keyId || !apiToken) {
    return new Response(
      JSON.stringify({
        iceServers: FALLBACK_STUN_SERVERS,
        turnEnabled: false,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const verifiedUid =
    typeof context.data?.uid === 'string' && context.data.uid
      ? context.data.uid.slice(0, 64)
      : 'guest';

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ttl: 3600,
          customIdentifier: verifiedUid,
        }),
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      throw new Error(`Cloudflare TURN API HTTP ${res.status}`);
    }

    const data = (await res.json()) as { iceServers?: IceServerEntry[] };
    const rawServers = Array.isArray(data.iceServers) ? data.iceServers : [];
    const safeServers = sanitizeIceServers(rawServers);

    if (safeServers.length === 0) {
      throw new Error('Empty ICE server list from Cloudflare TURN');
    }

    return new Response(
      JSON.stringify({
        iceServers: safeServers,
        turnEnabled: true,
        ttl: 3600,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (err) {
    console.warn('TURN credentials fallback to STUN:', err);
    return new Response(
      JSON.stringify({
        iceServers: FALLBACK_STUN_SERVERS,
        turnEnabled: false,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }
    );
  } finally {
    clearTimeout(timeoutId);
  }
};
