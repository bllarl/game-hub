const STORAGE_KEY = 'gamehub_theme_mode';

export type ThemeMode = 'dark' | 'light';

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // depolama kapalıysa sessizce geç
  }
}

export function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // varsayılan karanlık temaya düş
  }
  return 'dark';
}