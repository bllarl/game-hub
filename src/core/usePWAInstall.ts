import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type BrowserPlatform =
  | 'standalone'
  | 'in-app'
  | 'ios'
  | 'mi-browser'
  | 'android-chromium'
  | 'other';

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let wasInstalledInSession = false;
const promptListeners = new Set<() => void>();

function notifyPromptListeners() {
  promptListeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notifyPromptListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    wasInstalledInSession = true;
    notifyPromptListeners();
  });
}

function detectBrowserPlatform(): BrowserPlatform {
  if (typeof window === 'undefined') return 'other';

  const isStandalone =
    wasInstalledInSession ||
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);

  if (isStandalone) return 'standalone';

  const ua = window.navigator.userAgent || '';

  if (/Instagram|FBAN|FBAV|WhatsApp|Telegram|Line|Snapchat/i.test(ua)) {
    return 'in-app';
  }

  const isIpadOS =
    /Macintosh/i.test(ua) &&
    typeof window.navigator.maxTouchPoints === 'number' &&
    window.navigator.maxTouchPoints > 1;

  if (/iPad|iPhone|iPod/.test(ua) || isIpadOS) {
    return 'ios';
  }

  if (/MiuiBrowser|XiaoMi/i.test(ua)) {
    return 'mi-browser';
  }

  if (/Android/i.test(ua) && /Chrome|EdgA|SamsungBrowser/i.test(ua)) {
    return 'android-chromium';
  }

  return 'other';
}

export function usePWAInstall() {
  const [platform, setPlatform] = useState<BrowserPlatform>(() => detectBrowserPlatform());
  const [canNativePrompt, setCanNativePrompt] = useState<boolean>(() => Boolean(deferredPrompt));
  const [showManualGuide, setShowManualGuide] = useState<boolean>(false);

  useEffect(() => {
    const syncState = () => {
      setCanNativePrompt(Boolean(deferredPrompt));
      setPlatform(detectBrowserPlatform());
    };

    promptListeners.add(syncState);
    syncState();

    return () => {
      promptListeners.delete(syncState);
    };
  }, []);

  async function triggerInstall(): Promise<'accepted' | 'dismissed' | 'manual'> {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        deferredPrompt = null;
        if (choice.outcome === 'accepted') {
          wasInstalledInSession = true;
          setPlatform('standalone');
          setShowManualGuide(false);
          notifyPromptListeners();
          return 'accepted';
        }
        notifyPromptListeners();
        setShowManualGuide(true);
        return 'dismissed';
      } catch {
        deferredPrompt = null;
        notifyPromptListeners();
      }
    }

    setShowManualGuide((prev) => !prev);
    return 'manual';
  }

  return {
    platform,
    isStandalone: platform === 'standalone',
    canNativePrompt,
    showManualGuide,
    setShowManualGuide,
    triggerInstall,
  };
}