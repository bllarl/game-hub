import { lazy, Suspense, useEffect, useState } from 'react';
import { AppConfigProvider } from './core/useAppConfig';
import { AuthProvider } from './core/useAuth';
import App from './App';

const AdminDashboard = lazy(() => import('./admin/AdminDashboard'));

function isAdminPath(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '');
  return clean === '/admin' || clean.startsWith('/admin/');
}

export function AppRoot() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigateTo(nextPath: string) {
    if (window.location.pathname === nextPath) return;
    window.history.pushState({}, '', nextPath);
    setPathname(nextPath);
  }

  return (
    <AppConfigProvider>
      <AuthProvider>
        {isAdminPath(pathname) ? (
          <Suspense
            fallback={
              <div className="min-h-screen bg-zinc-100 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-6">
                <div className="text-xs font-bold text-zinc-500 dark:text-zinc-400 animate-pulse">
                  Yükleniyor...
                </div>
              </div>
            }
          >
            <AdminDashboard onNavigateLobby={() => navigateTo('/')} />
          </Suspense>
        ) : (
          <App onOpenAdminPanel={() => navigateTo('/admin')} />
        )}
      </AuthProvider>
    </AppConfigProvider>
  );
}
