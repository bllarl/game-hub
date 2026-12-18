import { useRef, useState } from 'react';
import {
  buildDefaultGlobalConfig,
  mergeGlobalConfig,
  type GlobalAppConfig,
} from '../../core/configSchema';
import { ROOT_ADMIN_EMAIL } from '../../core/firebase';
import { saveAdminsList } from '../adminService';

interface AdminsBackupTabProps {
  draft: GlobalAppConfig;
  isRootAdmin: boolean;
  adminEmail: string;
  adminEmails: string[];
  onReplaceDraft: (next: GlobalAppConfig) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function AdminsBackupTab({
  draft,
  isRootAdmin,
  adminEmail,
  adminEmails,
  onReplaceDraft,
  onNotify,
}: AdminsBackupTabProps) {
  const [newEmail, setNewEmail] = useState('');
  const [savingAdmins, setSavingAdmins] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  async function handleAddAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (!isRootAdmin) return;
    const normalized = newEmail.trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      onNotify('Geçerli bir e-posta adresi girin.', 'error');
      return;
    }
    if (normalized === ROOT_ADMIN_EMAIL.toLowerCase()) {
      onNotify('Ana yönetici zaten tam yetkili.', 'info');
      return;
    }
    if (adminEmails.includes(normalized)) {
      onNotify('Bu e-posta zaten yetkili listesinde.', 'info');
      return;
    }

    setSavingAdmins(true);
    try {
      await saveAdminsList([...adminEmails, normalized], adminEmail);
      setNewEmail('');
      onNotify(`${normalized} yönetici listesine eklendi.`, 'success');
    } catch {
      onNotify('Yetkili listesi güncellenemedi.', 'error');
    } finally {
      setSavingAdmins(false);
    }
  }

  async function handleRemoveAdmin(email: string) {
    if (!isRootAdmin) return;
    setSavingAdmins(true);
    try {
      await saveAdminsList(
        adminEmails.filter((item) => item !== email),
        adminEmail
      );
      onNotify(`${email} yönetici listesinden çıkarıldı.`, 'info');
    } catch {
      onNotify('Yetkili çıkarılamadı.', 'error');
    } finally {
      setSavingAdmins(false);
    }
  }

  function handleExportJson() {
    const json = JSON.stringify(draft, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `game-hub-config-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Yapılandırma JSON olarak indirildi.', 'success');
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const merged = mergeGlobalConfig(parsed);
      onReplaceDraft(merged);
      onNotify(
        'JSON taslağa yüklendi. İnceledikten sonra "Canlıya Kaydet" ile yayınlayın.',
        'success'
      );
    } catch {
      onNotify('Geçersiz JSON dosyası.', 'error');
    }
  }

  function handleResetAllDraft() {
    onReplaceDraft(buildDefaultGlobalConfig());
    setConfirmReset(false);
    onNotify(
      'Tüm ayarlar varsayılana sıfırlandı (taslakta). Yayınlamak için "Canlıya Kaydet"e basın.',
      'info'
    );
  }

  return (
    <div className="space-y-5">
      {/* YETKİLİ YÖNETİCİLER */}
      <section className="p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
        <div>
          <h3 className="text-base font-black text-zinc-900 dark:text-white">
            🛡️ Yetkili Yönetici Hesapları
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Doğrulanmış Google e-postaları üzerinden erişim kontrolü yapılır. Yalnızca Ana Yönetici yeni yetkili ekleyebilir.
          </p>
        </div>

        <div className="space-y-2">
          {/* Root Admin */}
          <div className="p-3 rounded-xl bg-indigo-500/8 border border-indigo-400/35 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-full bg-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0">
                👑
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-zinc-900 dark:text-white truncate">
                  {ROOT_ADMIN_EMAIL}
                </div>
                <div className="text-[11px] text-indigo-700 dark:text-indigo-300 font-semibold">
                  Ana Yönetici (Değiştirilemez)
                </div>
              </div>
            </div>
            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-indigo-600 text-white shrink-0">
              ROOT
            </span>
          </div>

          {adminEmails.map((email) => (
            <div
              key={email}
              className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-black flex items-center justify-center shrink-0">
                  🛡️
                </span>
                <span className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                  {email}
                </span>
              </div>
              {isRootAdmin && (
                <button
                  type="button"
                  disabled={savingAdmins}
                  onClick={() => void handleRemoveAdmin(email)}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-bold transition cursor-pointer shrink-0"
                >
                  Kaldır
                </button>
              )}
            </div>
          ))}
        </div>

        {isRootAdmin && (
          <form onSubmit={handleAddAdmin} className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="yeni.yonetici@gmail.com"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={savingAdmins || !newEmail.trim()}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold transition cursor-pointer shrink-0"
            >
              {savingAdmins ? 'Kaydediliyor...' : '+ Yetkili Ekle'}
            </button>
          </form>
        )}
      </section>

      {/* YEDEKLEME & KURTARMA */}
      <section className="p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
        <div>
          <h3 className="text-base font-black text-zinc-900 dark:text-white">
            📦 Yedekleme, İçe Aktarım & Sıfırlama
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Tüm canlı yapılandırmayı JSON dosyası olarak yedekleyin, geri yükleyin veya fabrika ayarlarına döndürün.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 border border-zinc-200 dark:border-zinc-800 hover:border-indigo-400/50 text-left space-y-1 transition cursor-pointer"
          >
            <div className="text-lg">⬇️</div>
            <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
              JSON Dışa Aktar
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Mevcut yapılandırmayı indir
            </div>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 border border-zinc-200 dark:border-zinc-800 hover:border-emerald-400/50 text-left space-y-1 transition cursor-pointer"
          >
            <div className="text-lg">⬆️</div>
            <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
              JSON İçe Aktar
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Yedek dosyasından taslağa yükle
            </div>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="p-4 rounded-2xl bg-rose-500/8 hover:bg-rose-500/15 border border-rose-400/35 text-left space-y-1 transition cursor-pointer"
            >
              <div className="text-lg">↺</div>
              <div className="text-xs font-extrabold text-rose-700 dark:text-rose-300">
                Tümünü Varsayılana Sıfırla
              </div>
              <div className="text-[11px] text-rose-600/80 dark:text-rose-300/80">
                12 oyun + sistem ayarlarını sıfırla
              </div>
            </button>
          ) : (
            <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/50 space-y-2">
              <div className="text-xs font-extrabold text-rose-800 dark:text-rose-200">
                Emin misiniz?
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="flex-1 py-1.5 rounded-lg bg-white dark:bg-zinc-900 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={handleResetAllDraft}
                  className="flex-1 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer"
                >
                  Sıfırla
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
