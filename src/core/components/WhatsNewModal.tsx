import { RELEASES } from '../changelog';
import type { NotifPermission } from '../useAppUpdate';

interface WhatsNewModalProps {
  onClose: () => void;
  notifPermission: NotifPermission;
  onRequestNotifications: () => void;
}

export function WhatsNewModal({
  onClose,
  notifPermission,
  onRequestNotifications,
}: WhatsNewModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900 text-slate-100 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Neler Yeni?</h2>
            <p className="text-xs text-slate-400">Game Hub sürüm geçmişi ve güncelleme notları</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-sm text-slate-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Kapat"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {RELEASES.map((release, idx) => {
            const isLatest = idx === 0;
            return (
              <section
                key={release.version}
                className={`rounded-xl border p-4 ${
                  isLatest
                    ? 'border-indigo-500/40 bg-indigo-500/10'
                    : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                    v{release.version}
                  </span>
                  {isLatest && (
                    <span className="rounded-md bg-indigo-500 px-2 py-0.5 text-[11px] font-bold text-white">
                      YENİ
                    </span>
                  )}
                  <span className="ml-auto text-xs text-slate-400">{release.date}</span>
                </div>

                <h3 className="mb-2 text-sm font-semibold text-white">{release.title}</h3>

                <ul className="list-disc space-y-1.5 pl-4 text-sm text-slate-300">
                  {release.highlights.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>

                {release.fixes && release.fixes.length > 0 && (
                  <div className="mt-3 border-t border-white/10 pt-2.5">
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                      Düzeltmeler
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-slate-300">
                      {release.fixes.map((fix, i) => (
                        <li key={i}>{fix}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-slate-950/60 px-5 py-3.5">
          {notifPermission === 'default' ? (
            <button
              type="button"
              onClick={onRequestNotifications}
              className="rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-2 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25"
            >
              Yeni sürüm bildirimlerini aç
            </button>
          ) : notifPermission === 'granted' ? (
            <span className="text-xs text-emerald-400">Sürüm bildirimleri aktif</span>
          ) : (
            <span className="text-xs text-slate-500" />
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            Harika, Devam Et
          </button>
        </div>
      </div>
    </div>
  );
}