import { useCallback, useEffect, useState } from 'react';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, ensureAuth } from './firebase';

export type PushPlatform = 'android' | 'ios' | 'desktop';

export interface PushSubscriptionDoc {
  id: string;
  uid: string | null;
  isRegistered?: boolean;
  playerName: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  platform: PushPlatform;
  userAgentShort: string;
  isAdminDevice: boolean;
  createdAt: number;
  updatedAt: number;
}

export type PushUiStatus =
  | 'unsupported'
  | 'ios-needs-pwa'
  | 'denied'
  | 'unsubscribed'
  | 'subscribed'
  | 'missing-vapid';

export interface SubscribePushResult {
  ok: boolean;
  subId?: string;
  error?: string;
  reason?: 'ios-needs-pwa' | 'denied' | 'unsupported' | 'missing-vapid' | 'failed';
}

const STORAGE_SUB_ID_KEY = 'gamehub_push_sub_id';

export function getVapidPublicKey(): string {
  const raw = import.meta.env.VITE_VAPID_PUBLIC_KEY;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function detectPushPlatform(): PushPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIos) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMedia =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standaloneMedia || navStandalone;
}

export function isIosSafariNotStandalone(): boolean {
  return detectPushPlatform() === 'ios' && !isStandaloneDisplayMode();
}

export function getUserAgentShort(): string {
  if (typeof navigator === 'undefined') return 'Bilinmiyor';
  const ua = navigator.userAgent || '';
  const platform = detectPushPlatform();

  let browser = 'Tarayıcı';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/CriOS\//i.test(ua) || /Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  if (platform === 'ios') {
    const dev = /iPad/i.test(ua) ? 'iPad' : 'iPhone';
    return `${dev} • ${isStandaloneDisplayMode() ? 'PWA' : browser}`.slice(0, 120);
  }
  if (platform === 'android') {
    return `Android • ${browser}${isStandaloneDisplayMode() ? ' PWA' : ''}`.slice(0, 120);
  }

  let os = 'Masaüstü';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';
  return `${os} • ${browser}`.slice(0, 120);
}

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    typeof crypto !== 'undefined' &&
    Boolean(crypto.subtle)
  );
}

export async function hashEndpointToSubId(endpoint: string): Promise<string> {
  const encoded = new TextEncoder().encode(endpoint.trim());
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

async function getReadyServiceWorker(): Promise<ServiceWorkerRegistration> {
  const existing =
    (await navigator.serviceWorker.getRegistration('/sw.js')) ||
    (await navigator.serviceWorker.getRegistration());
  if (!existing) {
    await navigator.serviceWorker.register('/sw.js');
  }
  return navigator.serviceWorker.ready;
}

export async function getCurrentBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg =
      (await navigator.serviceWorker.getRegistration('/sw.js')) ||
      (await navigator.serviceWorker.getRegistration());
    if (!reg || !reg.pushManager) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function getCurrentPushSubId(): Promise<string | null> {
  const sub = await getCurrentBrowserPushSubscription();
  if (!sub?.endpoint) return null;
  return hashEndpointToSubId(sub.endpoint);
}

function keysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function persistSubscriptionToFirestore(
  sub: PushSubscription,
  options: { playerName: string; isAdminDevice: boolean; isRegistered?: boolean }
): Promise<string> {
  const user = await ensureAuth();
  const p256dh = arrayBufferToBase64Url(sub.getKey('p256dh'));
  const authKey = arrayBufferToBase64Url(sub.getKey('auth'));
  if (!sub.endpoint || !p256dh || !authKey) {
    throw new Error('Tarayıcı bildirim anahtarları okunamadı.');
  }

  const subId = await hashEndpointToSubId(sub.endpoint);
  const now = Date.now();
  const cleanName = options.playerName.trim().slice(0, 80);
  const docRef = doc(db, 'push_subscriptions', subId);

  let createdAt = now;
  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      const prevCreated = existingSnap.data()?.createdAt;
      if (typeof prevCreated === 'number' && prevCreated > 0) {
        createdAt = prevCreated;
      }
    }
  } catch {
    // Mevcut doküman farklı bir UID'ye aitse aşağıda yazma/yenileme akışı devreye girer
  }

  const isRegistered =
    typeof options.isRegistered === 'boolean'
      ? options.isRegistered
      : Boolean(!user.isAnonymous && user.emailVerified);

  const payload = {
    uid: user.uid,
    isRegistered,
    playerName: cleanName,
    endpoint: sub.endpoint.slice(0, 2048),
    keys: {
      p256dh,
      auth: authKey,
    },
    platform: detectPushPlatform(),
    userAgentShort: getUserAgentShort(),
    isAdminDevice: Boolean(options.isAdminDevice),
    createdAt,
    updatedAt: now,
  };

  await setDoc(docRef, payload);

  try {
    localStorage.setItem(STORAGE_SUB_ID_KEY, subId);
  } catch {
    // ignore
  }

  return subId;
}

export async function subscribeDeviceToPush(options: {
  playerName: string;
  isAdminDevice?: boolean;
  isRegistered?: boolean;
}): Promise<SubscribePushResult> {
  if (isIosSafariNotStandalone()) {
    return {
      ok: false,
      reason: 'ios-needs-pwa',
      error:
        "iPhone'da bildirim almak için alttaki Paylaş simgesine basıp 'Ana Ekrana Ekle' de, ardından ana ekrandaki ikondan aç.",
    };
  }

  if (!isWebPushSupported()) {
    return {
      ok: false,
      reason: 'unsupported',
      error: 'Bu tarayıcı anlık bildirimleri desteklemiyor.',
    };
  }

  const vapidPublicKey = getVapidPublicKey();
  if (!vapidPublicKey) {
    return {
      ok: false,
      reason: 'missing-vapid',
      error: 'Bildirim servisi şu an hazırlık aşamasında, birazdan tekrar dene.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      return {
        ok: false,
        reason: 'failed',
        error: 'Bildirim izni alınamadı, lütfen tekrar dene.',
      };
    }
  }

  if (permission !== 'granted') {
    return {
      ok: false,
      reason: 'denied',
      error:
        'Bildirim izni engellenmiş. Tarayıcının adres çubuğundaki site ayarlarından bildirimlere izin verebilirsin.',
    };
  }

  try {
    const reg = await getReadyServiceWorker();
    const expectedServerKey = urlBase64ToUint8Array(vapidPublicKey);

    let sub = await reg.pushManager.getSubscription();
    if (sub) {
      const existingServerKeyBuf = sub.options?.applicationServerKey;
      if (existingServerKeyBuf) {
        const existingBytes = new Uint8Array(existingServerKeyBuf);
        if (!keysEqual(existingBytes, expectedServerKey)) {
          await sub.unsubscribe().catch(() => {});
          sub = null;
        }
      }
    }

    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedServerKey,
      });
    }

    try {
      const subId = await persistSubscriptionToFirestore(sub, {
        playerName: options.playerName,
        isAdminDevice: Boolean(options.isAdminDevice),
        isRegistered: options.isRegistered,
      });
      return { ok: true, subId };
    } catch {
      // Eski anonim oturumdan kalma farklı UID çakışması varsa aboneliği tazeleyip bir kez daha kaydet
      await sub.unsubscribe().catch(() => {});
      const freshSub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedServerKey,
      });
      const subId = await persistSubscriptionToFirestore(freshSub, {
        playerName: options.playerName,
        isAdminDevice: Boolean(options.isAdminDevice),
        isRegistered: options.isRegistered,
      });
      return { ok: true, subId };
    }
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Bildirim aboneliği tamamlanamadı. Lütfen tekrar dene.';
    return { ok: false, reason: 'failed', error: message };
  }
}

export async function unsubscribeDeviceFromPush(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!isWebPushSupported()) return { ok: true };

  try {
    const sub = await getCurrentBrowserPushSubscription();
    const storedSubId = (() => {
      try {
        return localStorage.getItem(STORAGE_SUB_ID_KEY);
      } catch {
        return null;
      }
    })();

    let subId: string | null = storedSubId;
    if (sub?.endpoint) {
      subId = await hashEndpointToSubId(sub.endpoint);
      await sub.unsubscribe();
    }

    if (subId) {
      try {
        await ensureAuth();
        await deleteDoc(doc(db, 'push_subscriptions', subId));
      } catch {
        // Firestore kaydı zaten yoksa sessizce geç
      }
    }

    try {
      localStorage.removeItem(STORAGE_SUB_ID_KEY);
    } catch {
      // ignore
    }

    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Bildirimler kapatılamadı.',
    };
  }
}

/**
 * Cihaz zaten bildirimlere aboneyse oyuncu adını, UID ve kayıtlı durumunu sessizce günceller.
 */
export async function syncPushSubscriptionMeta(options: {
  playerName: string;
  isAdminDevice?: boolean;
  isRegistered?: boolean;
}): Promise<void> {
  if (!isWebPushSupported()) return;
  if (Notification.permission !== 'granted') return;

  try {
    const sub = await getCurrentBrowserPushSubscription();
    if (!sub?.endpoint) return;

    try {
      await persistSubscriptionToFirestore(sub, {
        playerName: options.playerName,
        isAdminDevice: Boolean(options.isAdminDevice),
        isRegistered: options.isRegistered,
      });
    } catch {
      // Farklı önceki anonim UID ile kayıtlıysa yeni kullanıcı adına aboneliği yenile
      const vapidPublicKey = getVapidPublicKey();
      if (!vapidPublicKey) return;
      const reg = await getReadyServiceWorker();
      await sub.unsubscribe().catch(() => {});
      const freshSub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
      await persistSubscriptionToFirestore(freshSub, {
        playerName: options.playerName,
        isAdminDevice: Boolean(options.isAdminDevice),
        isRegistered: options.isRegistered,
      });
    }
  } catch {
    // Sessiz arka plan senkronizasyonu: kullanıcı deneyimini bozma
  }
}

/**
 * Kullanıcı çıkış yaptığında cihazın mevcut Web Push aboneliğini genel duyurulara açık bırakıp
 * kullanıcı bağlantısını temizler (`uid: null`, `isRegistered: false`, `isAdminDevice: false`).
 * Oturum kapanmadan hemen önce çağrılmalıdır.
 */
export async function detachPushSubscriptionFromUser(): Promise<void> {
  if (!isWebPushSupported()) return;
  if (!auth.currentUser) return;

  try {
    const sub = await getCurrentBrowserPushSubscription();
    const subId = sub?.endpoint
      ? await hashEndpointToSubId(sub.endpoint)
      : (() => {
          try {
            return localStorage.getItem(STORAGE_SUB_ID_KEY);
          } catch {
            return null;
          }
        })();

    if (!subId) return;
    await updateDoc(doc(db, 'push_subscriptions', subId), {
      uid: null,
      isRegistered: false,
      isAdminDevice: false,
      updatedAt: Date.now(),
    });
  } catch {
    // Abonelik dokümanı yoksa veya erişim gerekmiyorsa sessizce geç
  }
}

export function usePushNotifications(options: {
  playerName: string;
  isAdminDevice?: boolean;
  isRegistered?: boolean;
}) {
  const [status, setStatus] = useState<PushUiStatus>(() => {
    if (isIosSafariNotStandalone()) return 'ios-needs-pwa';
    if (!isWebPushSupported()) return 'unsupported';
    if (!getVapidPublicKey()) return 'missing-vapid';
    if (Notification.permission === 'denied') return 'denied';
    return 'unsubscribed';
  });
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [subId, setSubId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (isIosSafariNotStandalone()) {
      setStatus('ios-needs-pwa');
      setPermission(
        typeof window !== 'undefined' && 'Notification' in window
          ? Notification.permission
          : 'unsupported'
      );
      setSubId(null);
      return;
    }

    if (!isWebPushSupported()) {
      setStatus('unsupported');
      setPermission('unsupported');
      setSubId(null);
      return;
    }

    const currentPerm = Notification.permission;
    setPermission(currentPerm);

    if (!getVapidPublicKey()) {
      setStatus('missing-vapid');
      setSubId(null);
      return;
    }

    if (currentPerm === 'denied') {
      setStatus('denied');
      setSubId(null);
      return;
    }

    const sub = await getCurrentBrowserPushSubscription();
    if (sub?.endpoint && currentPerm === 'granted') {
      const id = await hashEndpointToSubId(sub.endpoint);
      setSubId(id);
      setStatus('subscribed');
    } else {
      setSubId(null);
      setStatus('unsubscribed');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const subscribe = useCallback(async (): Promise<SubscribePushResult> => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const result = await subscribeDeviceToPush({
        playerName: options.playerName,
        isAdminDevice: options.isAdminDevice,
        isRegistered: options.isRegistered,
      });
      if (!result.ok && result.error) {
        setErrorMessage(result.error);
      }
      await refresh();
      return result;
    } finally {
      setBusy(false);
    }
  }, [options.playerName, options.isAdminDevice, options.isRegistered, refresh]);

  const unsubscribe = useCallback(async () => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const result = await unsubscribeDeviceFromPush();
      if (!result.ok && result.error) {
        setErrorMessage(result.error);
      }
      await refresh();
      return result;
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  const clearError = useCallback(() => setErrorMessage(null), []);

  return {
    status,
    permission,
    subId,
    isSubscribed: status === 'subscribed',
    isIosNeedsPwa: status === 'ios-needs-pwa',
    busy,
    errorMessage,
    subscribe,
    unsubscribe,
    refresh,
    clearError,
  };
}
