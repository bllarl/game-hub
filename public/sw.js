const SW_VERSION = '2.9.7';
const CACHE_NAME = 'gamehub-cache-v2.9.7';

self.addEventListener('install', () => {
  // Yeni sürüm algılandı, kullanıcı "Güncelle" diyene kadar bekle
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key !== CACHE_NAME)
              .map((key) => caches.delete(key))
          )
        )
        .catch(() => {}),
      self.clients.claim(),
    ])
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/__/')) return;
});

self.addEventListener('push', (event) => {
  let payload = {
    title: '🎮 Game Hub',
    body: 'Yeni bir bildirim var!',
    url: '/',
    tag: 'gamehub-push',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.title === 'string' && parsed.title.trim()) {
          payload.title = parsed.title.trim();
        }
        if (typeof parsed.body === 'string' && parsed.body.trim()) {
          payload.body = parsed.body.trim();
        }
        if (typeof parsed.url === 'string' && parsed.url.trim()) {
          payload.url = parsed.url.trim();
        }
        if (typeof parsed.tag === 'string' && parsed.tag.trim()) {
          payload.tag = parsed.tag.trim();
        }
      }
    } catch {
      try {
        const text = event.data.text();
        if (text && text.trim()) {
          payload.body = text.trim();
        }
      } catch {
        // Varsayılan payload ile devam et
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      vibrate: [120, 60, 120],
      tag: payload.tag,
      renotify: true,
      data: {
        url: payload.url || '/',
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl =
    (event.notification &&
      event.notification.data &&
      typeof event.notification.data.url === 'string' &&
      event.notification.data.url.trim()) ||
    '/';

  let targetUrl = self.location.origin + '/';
  try {
    const resolved = new URL(rawUrl, self.location.origin);
    if (resolved.origin === self.location.origin) {
      targetUrl = resolved.href;
    }
  } catch {
    targetUrl = self.location.origin + '/';
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        for (const client of clientList) {
          if (!client.url || !client.url.startsWith(self.location.origin)) {
            continue;
          }
          if ('focus' in client) {
            await client.focus();
          }
          if (client.url !== targetUrl) {
            let navigated = false;
            if ('navigate' in client) {
              try {
                await client.navigate(targetUrl);
                navigated = true;
              } catch {
                navigated = false;
              }
            }
            if (!navigated && 'postMessage' in client) {
              try {
                client.postMessage({ type: 'PUSH_NAVIGATE', url: targetUrl });
              } catch {
                // Yönlendirme desteklenmiyorsa mevcut pencerede kal
              }
            }
          }
          return client;
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
