const STORAGE_KEY = 'gamehub_theme_mode';

export type ThemeMode = 'dark' | 'light';

export function applyTheme(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = mode === 'dark';
  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', isDark ? '#09090b' : '#f4f4f5');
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