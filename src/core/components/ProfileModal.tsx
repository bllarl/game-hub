import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AvatarConfig } from '../configSchema';
import { sound } from '../sound';
import type { UserPrivacySettings } from '../types';
import { useAuth } from '../useAuth';
import {
  formatFullTag,
  normalizeTag,
  normalizeUsername,
  validateTag,
  validateUsername,
} from '../userHandles';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  activeAvatars: AvatarConfig[];
  inActiveRoom: boolean;
  onProfileSaved?: (updated: {
    displayName: string;
    avatarId: string;
    fullTag: string;
  }) => void | Promise<void>;
  onConfirmLogout: () => Promise<void>;
}

export function ProfileModal({
  open,
  onClose,
  activeAvatars,
  inActiveRoom,
  onProfileSaved,
  onConfirmLogout,
}: ProfileModalProps) {
  const {
    firebaseUser,
    profile,
    providers,
    checkHandleAvailability,
    findAvailableTagForUsername,
    updateUserProfile,
  } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [tag, setTag] = useState('');
  const [avatarId, setAvatarId] = useState('🦊');
  const [privacy, setPrivacy] = useState<UserPrivacySettings>({
    allowFriendRequests: true,
    allowRoomInvites: true,
    showOnlineStatus: true,
    friendJoinPolicy: 'ask',
  });

  const [checkingHandle, setCheckingHandle] = useState(false);
  const [handleAvailable, setHandleAvailable] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!open || !profile) return;
    setDisplayName(profile.displayName);
    setUsername(profile.username);
    setTag(profile.tag);
    setAvatarId(profile.avatarId);
    setPrivacy({ ...profile.privacy });
    setError(null);
    setSuccessMsg(null);
    setConfirmingLogout(false);
    setHandleAvailable(true);
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        sound.select();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const uCheck = validateUsername(username);
  const tCheck = validateTag(tag);
  const isSameHandle = Boolean(
    profile &&
      uCheck.valid &&
      tCheck.valid &&
      uCheck.normalized === profile.username &&
      tCheck.normalized === profile.tag
  );

  useEffect(() => {
    if (!open || !profile) return;
    if (!uCheck.valid || !tCheck.valid) {
      setHandleAvailable(null);
      setCheckingHandle(false);
      return;
    }
    if (isSameHandle) {
      setHandleAvailable(true);
      setCheckingHandle(false);
      return;
    }

    let cancelled = false;
    setCheckingHandle(true);
    const timer = window.setTimeout(() => {
      void checkHandleAvailability(uCheck.normalized, tCheck.normalized)
        .then((ok) => {
          if (!cancelled) setHandleAvailable(ok);
        })
        .catch(() => {
          if (!cancelled) setHandleAvailable(null);
        })
        .finally(() => {
          if (!cancelled) setCheckingHandle(false);
        });
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    open,
    profile,
    uCheck.valid,
    uCheck.normalized,
    tCheck.valid,
    tCheck.normalized,
    isSameHandle,
    checkHandleAvailability,
  ]);

  if (!open || !profile || typeof document === 'undefined') return null;

  async function handleRerollTag() {
    sound.select();
    setError(null);
    const targetUser = uCheck.valid ? uCheck.normalized : profile?.username || 'oyuncu';
    setCheckingHandle(true);
    try {
      const nextTag = await findAvailableTagForUsername(targetUser);
      setTag(nextTag);
      setHandleAvailable(true);
    } finally {
      setCheckingHandle(false);
    }
  }

  async function handleSave() {
    if (saving || !profile) return;
    setError(null);
    setSuccessMsg(null);

    const cleanName = displayName.trim();
    if (cleanName.length < 2) {
      setError('Görünen ad en az 2 karakter olmalıdır.');
      return;
    }
    if (!uCheck.valid) {
      setError(uCheck.error || 'Geçersiz kullanıcı adı.');
      return;
    }
    if (!tCheck.valid) {
      setError(tCheck.error || 'Etiket kodu 4 rakamdan oluşmalıdır.');
      return;
    }
    if (handleAvailable === false) {
      setError('Bu kullanıcı etiketi kullanımda. Farklı bir kod seç.');
      return;
    }

    setSaving(true);
    try {
      await updateUserProfile({
        displayName: cleanName,
        username: uCheck.normalized,
        tag: tCheck.normalized,
        avatarId,
        privacy,
      });
      const nextFullTag = formatFullTag(uCheck.normalized, tCheck.normalized);
      await onProfileSaved?.({
        displayName: cleanName,
        avatarId,
        fullTag: nextFullTag,
      });
      sound.correct(1);
      setSuccessMsg('Profilin kaydedildi ve bulutla eşitlendi!');
    } catch (err) {
      sound.wrong();
      setError(err instanceof Error ? err.message : 'Profil güncellenemedi.');
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoutClick() {
    if (inActiveRoom && !confirmingLogout) {
      sound.select();
      setConfirmingLogout(true);
      return;
    }
    setLoggingOut(true);
    try {
      sound.select();
      await onConfirmLogout();
      onClose();
    } finally {
      setLoggingOut(false);
      setConfirmingLogout(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in-up"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          sound.select();
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Profil Ayarları"
        className="w-full max-w-md max-h-[88dvh] flex flex-col rounded-3xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden text-zinc-900 dark:text-zinc-100"
      >
        {/* Üst Başlık */}
        <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-indigo-500/12 border border-indigo-400/35 flex items-center justify-center text-2xl shrink-0">
              {avatarId}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black truncate">{profile.displayName}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-mono font-extrabold text-indigo-600 dark:text-indigo-400">
                  {profile.fullTag}
                </span>
                <span className="px-1.5 py-0.2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold text-zinc-600 dark:text-zinc-300">
                  {providers.includes('google') ? 'Google' : 'E-posta'}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              sound.select();
              onClose();
            }}
            aria-label="Kapat"
            className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-black flex items-center justify-center cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Kaydırılabilir İçerik */}
        <div className="p-5 overflow-y-auto space-y-4">
          {firebaseUser?.email && (
            <div className="px-3 py-2 rounded-xl bg-zinc-100/80 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs">
              <span className="text-zinc-500 dark:text-zinc-400 font-semibold truncate">
                {firebaseUser.email}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold shrink-0">
                ✓ Doğrulandı
              </span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold">
              ⚠️ {error}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold">
              ✅ {successMsg}
            </div>
          )}

          {/* Görünen Ad */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Görünen Ad
            </label>
            <input
              type="text"
              maxLength={20}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-zinc-900 border border-zinc-300/80 dark:border-zinc-700 text-sm font-bold focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Oyuncu Etiketi (isim#XXXX) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Oyuncu Etiketin
              </label>
              <button
                type="button"
                onClick={() => void handleRerollTag()}
                className="px-2.5 py-1 rounded-full bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold cursor-pointer transition"
              >
                🎲 Kodu Yenile
              </button>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <input
                type="text"
                maxLength={16}
                value={username}
                onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                placeholder="kullanici_adi"
                className="flex-1 min-w-0 px-3 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-zinc-900 border border-zinc-300/80 dark:border-zinc-700 text-sm font-mono font-bold focus:outline-none focus:border-indigo-500"
              />
              <span className="text-base font-black text-zinc-400 shrink-0">#</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={tag}
                onChange={(e) => setTag(normalizeTag(e.target.value))}
                placeholder="5454"
                className="w-20 px-2.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-zinc-900 border border-zinc-300/80 dark:border-zinc-700 text-sm font-mono font-black text-center tracking-wider focus:outline-none focus:border-indigo-500 shrink-0"
              />
            </div>
            <div className="text-[11px] font-bold">
              {!uCheck.valid ? (
                <span className="text-rose-600 dark:text-rose-400">{uCheck.error}</span>
              ) : !tCheck.valid ? (
                <span className="text-rose-600 dark:text-rose-400">{tCheck.error}</span>
              ) : isSameHandle ? (
                <span className="text-zinc-500 dark:text-zinc-400">
                  Mevcut etiketin: <b className="font-mono">{profile.fullTag}</b>
                </span>
              ) : checkingHandle ? (
                <span className="text-indigo-600 dark:text-indigo-400">
                  ⏳ Müsaitlik kontrol ediliyor...
                </span>
              ) : handleAvailable === true ? (
                <span className="text-emerald-600 dark:text-emerald-400">
                  ✓ {formatFullTag(uCheck.normalized, tCheck.normalized)} müsait!
                </span>
              ) : handleAvailable === false ? (
                <span className="text-rose-600 dark:text-rose-400">
                  ✕ Bu etiket zaten alınmış, farklı bir kod seç.
                </span>
              ) : null}
            </div>
          </div>

          {/* Avatar Seçimi */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Avatarın
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {activeAvatars.map((item) => {
                const selected = avatarId === item.emoji;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={item.label}
                    onClick={() => {
                      sound.select();
                      setAvatarId(item.emoji);
                    }}
                    className={`h-10 rounded-xl border text-xl flex items-center justify-center transition cursor-pointer ${
                      selected
                        ? 'bg-indigo-100 dark:bg-indigo-500/25 border-indigo-500 ring-2 ring-indigo-500/30 scale-105'
                        : 'bg-zinc-100/80 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400'
                    }`}
                  >
                    {item.emoji}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Gizlilik Ayarları */}
          <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              🔒 Gizlilik Tercihleri
            </div>
            {(
              [
                ['allowFriendRequests', 'Arkadaşlık isteklerine izin ver'],
                ['allowRoomInvites', 'Oda davetlerine izin ver'],
                ['showOnlineStatus', 'Çevrimiçi durumumu göster'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-3 cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200"
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={privacy[key]}
                  onChange={(e) =>
                    setPrivacy((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                  className="w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                />
              </label>
            ))}

            {/* Lobideyken Arkadaşlarımın Katılımı */}
            <div className="pt-2.5 mt-1 border-t border-zinc-200/80 dark:border-zinc-800 space-y-2">
              <div className="text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300">
                Lobideyken Arkadaşlarımın Katılımı
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setPrivacy((prev) => ({ ...prev, friendJoinPolicy: 'ask' }));
                  }}
                  className={`text-left p-2.5 rounded-xl border transition cursor-pointer ${
                    privacy.friendJoinPolicy === 'ask'
                      ? 'bg-indigo-500/12 border-indigo-500 text-zinc-900 dark:text-white'
                      : 'bg-white/70 dark:bg-zinc-950/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                  }`}
                >
                  <div className="text-xs font-extrabold">
                    🙋 İzin İstesin (Önerilen)
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug mt-0.5">
                    Arkadaşların lobiden girmek isterse sana onay bildirimi gelir.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setPrivacy((prev) => ({ ...prev, friendJoinPolicy: 'direct' }));
                  }}
                  className={`text-left p-2.5 rounded-xl border transition cursor-pointer ${
                    privacy.friendJoinPolicy === 'direct'
                      ? 'bg-emerald-500/12 border-emerald-500 text-zinc-900 dark:text-white'
                      : 'bg-white/70 dark:bg-zinc-950/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                  }`}
                >
                  <div className="text-xs font-extrabold">
                    🚪 Doğrudan Girebilsin
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug mt-0.5">
                    Arkadaşların açık lobine onay beklemeden katılabilir.
                  </div>
                </button>
              </div>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug">
                Oda daveti veya davet linkiyle gelenler her zaman doğrudan katılır.
              </p>
            </div>
          </div>

          {/* Aktif Oda Çıkış Onayı */}
          {confirmingLogout && (
            <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-400/50 text-xs font-bold text-amber-900 dark:text-amber-200 space-y-2">
              <div>
                ⚠️ Şu an aktif bir odadasın. Oturumu kapatırsan odadan ayrılıp misafir moduna döneceksin.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => void handleLogoutClick()}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer"
                >
                  {loggingOut ? 'Çıkış yapılıyor...' : 'Evet, Odadan Ayrıl ve Çık'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingLogout(false)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold cursor-pointer"
                >
                  Vazgeç
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Alt Aksiyon Çubuğu */}
        <div className="px-5 py-3.5 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-2.5 shrink-0">
          <button
            type="button"
            disabled={loggingOut}
            onClick={() => void handleLogoutClick()}
            className="px-3.5 py-2.5 rounded-full bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/35 text-rose-600 dark:text-rose-300 text-xs font-extrabold transition cursor-pointer"
          >
            🚪 Oturumu Kapat
          </button>

          <button
            type="button"
            disabled={saving || checkingHandle || !uCheck.valid || !tCheck.valid || handleAvailable === false}
            onClick={() => void handleSave()}
            className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white text-xs font-display font-extrabold shadow-[0_3px_0_#312e81] bento-press transition cursor-pointer"
          >
            {saving ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
