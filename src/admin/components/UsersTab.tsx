import { useMemo, useState } from 'react';
import type { UserProfile } from '../../core/types';

interface UsersTabProps {
  users: UserProfile[];
}

function formatDateTr(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

function formatRelativeActive(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return 'Bilinmiyor';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Az önce';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} sa önce`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} gün önce`;
  return formatDateTr(ms);
}

export function UsersTab({ users }: UsersTabProps) {
  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState<'all' | 'google' | 'password'>('all');

  const now = Date.now();
  const active24hCount = useMemo(
    () => users.filter((u) => u.lastSeenAt > 0 && now - u.lastSeenAt <= 24 * 60 * 60 * 1000).length,
    [users, now]
  );
  const googleCount = useMemo(
    () => users.filter((u) => u.providers.includes('google')).length,
    [users]
  );
  const passwordCount = useMemo(
    () => users.filter((u) => u.providers.includes('password')).length,
    [users]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    return users.filter((u) => {
      if (providerFilter === 'google' && !u.providers.includes('google')) return false;
      if (providerFilter === 'password' && !u.providers.includes('password')) return false;
      if (!q) return true;
      return (
        u.fullTagLower.includes(q) ||
        u.displayName.toLocaleLowerCase('tr-TR').includes(q) ||
        u.username.toLowerCase().includes(q)
      );
    });
  }, [users, search, providerFilter]);

  return (
    <div className="space-y-4">
      {/* ÖZET KARTLARI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
            <span>Toplam Kayıtlı Kullanıcı</span>
            <span>👥</span>
          </div>
          <div className="mt-1.5 text-2xl font-black font-mono text-zinc-900 dark:text-white">
            {users.length}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
            Doğrulanmış &amp; etiketli hesaplar
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
            <span>Son 24 Saat Aktif</span>
            <span>⚡</span>
          </div>
          <div className="mt-1.5 text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
            {active24hCount}
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
            {users.length > 0
              ? `Toplamın %${Math.round((active24hCount / users.length) * 100)}'i`
              : 'Henüz kayıtlı kullanıcı yok'}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-500 dark:text-zinc-400">
            <span>Google / E-posta Dağılımı</span>
            <span>🔐</span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2.5 font-mono">
            <span className="text-xl font-black text-indigo-600 dark:text-indigo-400">
              G: {googleCount}
            </span>
            <span className="text-zinc-400">•</span>
            <span className="text-xl font-black text-amber-600 dark:text-amber-400">
              ✉️ {passwordCount}
            </span>
          </div>
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-semibold mt-0.5">
            Misafir oturumları hariçtir
          </div>
        </div>
      </div>

      {/* ARAMA & FİLTRE ÇUBUĞU */}
      <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-zinc-900 dark:text-white">
              👥 Kayıtlı Oyuncular ({filtered.length})
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Görünen ad veya <span className="font-mono">isim#XXXX</span> etiketiyle anında arayın.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="İsim veya #etiket ara..."
              className="w-full sm:w-56 px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
            <div className="inline-flex p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0">
              {(
                [
                  ['all', 'Tümü'],
                  ['google', 'Google'],
                  ['password', 'E-posta'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setProviderFilter(id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                    providerFilter === id
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* KULLANICI LİSTESİ */}
        {filtered.length === 0 ? (
          <div className="py-10 text-center text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            {users.length === 0
              ? 'Henüz kayıtlı kullanıcı bulunmuyor.'
              : 'Arama kriterlerine uyan kayıtlı kullanıcı bulunamadı.'}
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((user) => {
              const isRecentlyActive =
                user.lastSeenAt > 0 && now - user.lastSeenAt <= 24 * 60 * 60 * 1000;
              return (
                <div
                  key={user.uid}
                  className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-2xl shrink-0">
                      {user.avatarId || '🦊'}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-black text-zinc-900 dark:text-white truncate">
                          {user.displayName}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-indigo-500/12 border border-indigo-400/35 text-indigo-700 dark:text-indigo-300 font-mono text-[11px] font-extrabold">
                          {user.fullTag}
                        </span>
                        {user.providers.includes('google') && (
                          <span className="px-2 py-0.5 rounded-full bg-sky-500/12 border border-sky-400/35 text-sky-700 dark:text-sky-300 text-[10px] font-extrabold">
                            Google
                          </span>
                        )}
                        {user.providers.includes('password') && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/12 border border-amber-400/35 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold">
                            ✉️ E-posta
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <span>Kayıt: {formatDateTr(user.createdAt)}</span>
                        <span className="font-mono text-[10px] opacity-75">
                          UID: {user.uid.slice(0, 10)}…
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center sm:flex-col sm:items-end justify-between gap-1 shrink-0 text-right">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                        isRecentlyActive
                          ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                          : 'bg-zinc-200/70 dark:bg-zinc-800 border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isRecentlyActive ? 'bg-emerald-500' : 'bg-zinc-400'
                        }`}
                      />
                      <span>{formatRelativeActive(user.lastSeenAt)}</span>
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      Son görülme: {formatDateTr(user.lastSeenAt)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
