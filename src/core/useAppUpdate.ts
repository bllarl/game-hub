import { useCallback, useEffect, useState } from 'react';
import { CURRENT_VERSION } from './changelog';

export type NotifPermissionState = NotificationPermission | 'unsupported';

const STORAGE_VERSION_KEY = 'gamehub_seen_version';

function getInitialNotifPermission(): NotifPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function useAppUpdate() {
  const [showWhatsNew, setShowWhatsNew] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_VERSION_KEY) !== CURRENT_VERSION;
    } catch {
      return false;
    }
  });

  const [updateAvailable, setUpdateAvailable] = useState<boolean>(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotifPermissionState>(() =>
    getInitialNotifPermission()
  );

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    let cancelled = false;

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg || cancelled) return;

        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
          setUpdateAvailable(true);
        }

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;

          newWorker.addEventListener('statechange', () => {
            if (
              newWorker.state === 'installed' &&
              navigator.serviceWorker.controller &&
              !cancelled
            ) {
              setWaitingWorker(newWorker);
              setUpdateAvailable(true);
            }
          });
        });
      })
      .catch(() => {});

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  const openWhatsNew = useCallback(() => {
    setShowWhatsNew(true);
  }, []);

  const dismissWhatsNew = useCallback(() => {
    setShowWhatsNew(false);
    try {
      localStorage.setItem(STORAGE_VERSION_KEY, CURRENT_VERSION);
    } catch {
      // ignore
    }
  }, []);

  const applyUpdate = useCallback(() => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  }, [waitingWorker]);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifPermission('unsupported');
      return;
    }

    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);

      if (result === 'granted') {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (reg && 'showNotification' in reg) {
          await reg.showNotification('🎮 Game Hub', {
            body: 'Bildirimler etkinleştirildi! Yeni sürümlerden anında haberdar olacaksın.',
          });
        }
      }
    } catch {
      setNotifPermission(getInitialNotifPermission());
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