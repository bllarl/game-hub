import { useCallback, useEffect, useRef, useState } from 'react';
import { CURRENT_VERSION } from './changelog';

const LAST_SEEN_KEY = 'gamehub_last_seen_version';

export type NotifPermission = NotificationPermission | 'unsupported';

function getNotificationPermission(): NotifPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function useAppUpdate() {
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotifPermission>(
    getNotificationPermission
  );

  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    try {
      const lastSeen = localStorage.getItem(LAST_SEEN_KEY);
      if (lastSeen !== CURRENT_VERSION) {
        setShowWhatsNew(true);
      }
    } catch {
      // localStorage erişilemezse geç
    }
  }, []);

  const notifyNewVersion = useCallback(async () => {
    if (getNotificationPermission() !== 'granted') return;

    const title = 'Game Hub güncellendi!';
    const options: NotificationOptions = {
      body: 'Yeni sürüm hazır. Güncellemek ve yenilikleri görmek için tıkla.',
      icon: '/icon-192.png',
      tag: 'gamehub-version-update',
    };

    try {
      if (registrationRef.current) {
        await registrationRef.current.showNotification(title, options);
      } else {
        new Notification(title, options);
      }
    } catch (err) {
      console.warn('Notification display skipped:', err);
    }
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    let intervalId: number | undefined;

    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        registrationRef.current = reg;

        if (reg.waiting) {
          waitingWorkerRef.current = reg.waiting;
          setUpdateAvailable(true);
        }

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;

          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              waitingWorkerRef.current = newWorker;
              setUpdateAvailable(true);
              void notifyNewVersion();
            }
          });
        });

        intervalId = window.setInterval(() => {
          reg.update().catch(() => {});
        }, 15 * 60 * 1000);
      })
      .catch((err) => {
        console.warn('Service Worker registration failed:', err);
      });

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      if (intervalId) window.clearInterval(intervalId);
    };
  }, [notifyNewVersion]);

  const dismissWhatsNew = useCallback(() => {
    setShowWhatsNew(false);
    try {
      localStorage.setItem(LAST_SEEN_KEY, CURRENT_VERSION);
    } catch {
      // ignore
    }
  }, []);

  const openWhatsNew = useCallback(() => {
    setShowWhatsNew(true);
  }, []);

  const applyUpdate = useCallback(() => {
    const waiting = waitingWorkerRef.current;
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  }, []);

  const requestNotificationPermission = useCallback(async () => {
    if (!('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      // ignore
    }
  }, []);

  return {
    currentVersion: CURRENT_VERSION,
    showWhatsNew,
    openWhatsNew,
    dismissWhatsNew,
    updateAvailable,
    applyUpdate,
    notifPermission,
    requestNotificationPermission,
  };
}