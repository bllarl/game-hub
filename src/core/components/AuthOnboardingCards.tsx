import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { AvatarConfig } from '../configSchema';
import {
  AppAuthError,
  formatFirebaseAuthError,
  isInAppBrowser,
  type AuthErrorInfo,
} from '../firebase';
import { sound } from '../sound';
import { useAuth } from '../useAuth';
import {
  formatFullTag,
  normalizeTag,
  normalizeUsername,
  suggestBaseUsername,
  validateTag,
  validateUsername,
} from '../userHandles';

function GoogleGIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29V6.62H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

/**
 * Zorunlu E-posta Doğrulama Kapısı (E-posta + Şifre ile kayıtlı ama emailVerified === false hesaplar)
 */
export function EmailVerificationCard() {
  const { firebaseUser, resendVerification, refreshVerification, logoutToGuest } = useAuth();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'error' | 'success' } | null>(
    null
  );

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldownSec]);

  async function handleCheckVerified() {
    if (checking) return;
    sound.select();
    setChecking(true);
    setNotice(null);
    try {
      const ok = await refreshVerification();
      if (!ok) {
        setNotice({
          text: 'E-postan henüz doğrulanmamış görünüyor. Gelen kutusu ve spam klasöründeki bağlantıya tıklayıp tekrar dene.',
          tone: 'info',
        });
      } else {
        sound.correct(1);
      }
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : 'Doğrulama durumu kontrol edilemedi.',
        tone: 'error',
      });
    } finally {
      setChecking(false);
    }
  }

  async function handleResend() {
    if (resending || cooldownSec > 0) return;
    sound.select();
    setResending(true);
    setNotice(null);
    try {
      await resendVerification();
      setCooldownSec(60);
      setNotice({
        text: 'Doğrulama e-postası tekrar gönderildi! Gelen kutunu ve spam klasörünü kontrol et.',
        tone: 'success',
      });
    } catch (err) {
      setNotice({
        text: err instanceof Error ? err.message : 'E-posta gönderilemedi.',
        tone: 'error',
      });
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="text-center space-y-2">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-500/15 border border-indigo-400/35 flex items-center justify-center text-3xl">
          📧
        </div>
        <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
          E-postanı Doğrula
        </h2>
        <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
          <b className="text-zinc-900 dark:text-white break-all">{firebaseUser?.email}</b> adresine
          bir doğrulama bağlantısı gönderdik. Devam etmek için bağlantıya tıkla; göremiyorsan{' '}
          <b>Spam / Gereksiz</b> klasörünü kontrol et.
        </p>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-2xl border text-xs font-bold ${
            notice.tone === 'error'
              ? 'bg-rose-100 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200'
              : notice.tone === 'success'
              ? 'bg-emerald-100 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-100 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="space-y-2.5">
        <button
          type="button"
          disabled={checking}
          onClick={() => void handleCheckVerified()}
          className="w-full py-3.5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 font-display font-extrabold text-zinc-950 text-sm shadow-[0_4px_0_#065f46] bento-press transition cursor-pointer"
        >
          {checking ? 'Kontrol ediliyor...' : '✅ Doğruladım, Devam Et'}
        </button>

        <button
          type="button"
          disabled={resending || cooldownSec > 0}
          onClick={() => void handleResend()}
          className="w-full py-2.5 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-50 border border-zinc-300 dark:border-zinc-700 text-xs font-extrabold text-zinc-800 dark:text-zinc-200 transition cursor-pointer"
        >
          {resending
            ? 'Gönderiliyor...'
            : cooldownSec > 0
            ? `🔄 Tekrar Gönder (${cooldownSec} sn)`
            : '🔄 Doğrulama Mailini Tekrar Gönder'}
        </button>

        <button
          type="button"
          onClick={() => {
            sound.select();
            void logoutToGuest();
          }}
          className="w-full py-2 text-xs font-bold text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition cursor-pointer"
        >
          ← Çıkış Yap / Misafir Devam Et
        </button>
      </div>
    </div>
  );
}

/**
 * İlk Giriş 1 Adımlık Hızlı Etiket (`isim#XXXX`) & Avatar Kurulum Kartı
 */
export function HandleSetupCard({
  activeAvatars,
  defaultAvatarEmoji,
  initialPlayerName,
  onCompleted,
}: {
  activeAvatars: AvatarConfig[];
  defaultAvatarEmoji: string;
  initialPlayerName: string;
  onCompleted?: (data: { displayName: string; avatarId: string }) => void;
}) {
  const {
    firebaseUser,
    checkHandleAvailability,
    findAvailableTagForUsername,
    completeProfileSetup,
    logoutToGuest,
  } = useAuth();

  const defaultDisplay =
    (firebaseUser?.displayName || '').trim().slice(0, 20) ||
    initialPlayerName.trim().slice(0, 20) ||
    (firebaseUser?.email ? firebaseUser.email.split('@')[0].slice(0, 20) : '') ||
    'Oyuncu';

  const [displayName, setDisplayName] = useState(defaultDisplay);
  const [username, setUsername] = useState(() =>
    suggestBaseUsername(firebaseUser?.displayName || initialPlayerName || firebaseUser?.email)
  );
  const [tag, setTag] = useState('');
  const [avatarId, setAvatarId] = useState(defaultAvatarEmoji);
  const [checking, setChecking] = useState(true);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // İlk açılışta hazır müsait 4 haneli kod öner
  useEffect(() => {
    let active = true;
    const base = suggestBaseUsername(
      firebaseUser?.displayName || initialPlayerName || firebaseUser?.email
    );
    setUsername(base);
    void findAvailableTagForUsername(base).then((suggestedTag) => {
      if (!active) return;
      setTag(suggestedTag);
      setAvailable(true);
      setChecking(false);
    });
    return () => {
      active = false;
    };
  }, [firebaseUser?.uid]);

  const uCheck = validateUsername(username);
  const tCheck = validateTag(tag);

  useEffect(() => {
    if (!uCheck.valid || !tCheck.valid) {
      setAvailable(null);
      setChecking(false);
      return;
    }

    let cancelled = false;
    setChecking(true);
    const timer = window.setTimeout(() => {
      void checkHandleAvailability(uCheck.normalized, tCheck.normalized)
        .then((ok) => {
          if (!cancelled) setAvailable(ok);
        })
        .catch(() => {
          if (!cancelled) setAvailable(null);
        })
        .finally(() => {
          if (!cancelled) setChecking(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [uCheck.valid, uCheck.normalized, tCheck.valid, tCheck.normalized, checkHandleAvailability]);

  async function handleReroll() {
    sound.select();
    setError(null);
    setChecking(true);
    try {
      const next = await findAvailableTagForUsername(uCheck.valid ? uCheck.normalized : 'oyuncu');
      setTag(next);
      setAvailable(true);
    } finally {
      setChecking(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (displayName.trim().length < 2) {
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
    if (available === false) {
      setError('Bu etiket alınmış. "🎲 Kodu Yenile" ile hemen yeni bir kod seçebilirsin.');
      return;
    }

    setSubmitting(true);
    try {
      await completeProfileSetup({
        displayName: displayName.trim(),
        username: uCheck.normalized,
        tag: tCheck.normalized,
        avatarId,
      });
      sound.correct(1);
      onCompleted?.({ displayName: displayName.trim(), avatarId });
    } catch (err) {
      sound.wrong();
      setError(err instanceof Error ? err.message : 'Profil tamamlanamadı.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="text-center space-y-1">
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold">
          ✨ Son 1 Adım
        </span>
        <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
          Oyuncu Etiketini Seç
        </h2>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Arkadaşların seni bu benzersiz etiketle tanıyacak. İstersen doğrudan onaylayıp başlayabilirsin!
        </p>
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold">
          ⚠️ {error}
        </div>
      )}

      {/* Önizleme Rozeti */}
      <div className="p-3 rounded-2xl bg-indigo-500/8 border border-indigo-400/35 flex items-center justify-center gap-2.5">
        <span className="text-2xl">{avatarId}</span>
        <div className="text-left min-w-0">
          <div className="text-sm font-black text-zinc-900 dark:text-white truncate">
            {displayName.trim() || 'Oyuncu'}
          </div>
          <div className="text-xs font-mono font-extrabold text-indigo-600 dark:text-indigo-400">
            {uCheck.normalized || 'oyuncu'}#{tCheck.normalized || '0000'}
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Görünen Adın
        </label>
        <input
          type="text"
          maxLength={20}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Örn: Bilal"
          className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/90 border border-zinc-300/80 dark:border-zinc-700 text-sm font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Kullanıcı Adı &amp; Kod
          </label>
          <button
            type="button"
            onClick={() => void handleReroll()}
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
            placeholder="bilal"
            className="flex-1 min-w-0 px-3 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/90 border border-zinc-300/80 dark:border-zinc-700 text-sm font-mono font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
          />
          <span className="text-base font-black text-zinc-400 shrink-0">#</span>
          <input
            type="text"
            inputMode="numeric"
            maxLength={4}
            value={tag}
            onChange={(e) => setTag(normalizeTag(e.target.value))}
            placeholder="5454"
            className="w-20 px-2.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/90 border border-zinc-300/80 dark:border-zinc-700 text-sm font-mono font-black text-center tracking-wider text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500 shrink-0"
          />
        </div>
        <div className="text-[11px] font-bold">
          {!uCheck.valid ? (
            <span className="text-rose-600 dark:text-rose-400">{uCheck.error}</span>
          ) : !tCheck.valid ? (
            <span className="text-rose-600 dark:text-rose-400">{tCheck.error}</span>
          ) : checking ? (
            <span className="text-indigo-600 dark:text-indigo-400">
              ⏳ Müsaitlik kontrol ediliyor...
            </span>
          ) : available === true ? (
            <span className="text-emerald-600 dark:text-emerald-400">
              ✓ {formatFullTag(uCheck.normalized, tCheck.normalized)} müsait!
            </span>
          ) : available === false ? (
            <span className="text-rose-600 dark:text-rose-400">
              ✕ Bu etiket kullanımda, farklı bir kod seç.
            </span>
          ) : null}
        </div>
      </div>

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
                    : 'bg-zinc-100/80 dark:bg-[#27272a]/80 border-zinc-200 dark:border-zinc-700/80 hover:border-zinc-400'
                }`}
              >
                {item.emoji}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting || checking || !uCheck.valid || !tCheck.valid || available === false}
        className="w-full py-3.5 rounded-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 font-display font-extrabold text-white text-sm shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
      >
        {submitting ? 'Kaydediliyor...' : 'Onayla ve Başla →'}
      </button>

      <button
        type="button"
        onClick={() => {
          sound.select();
          void logoutToGuest();
        }}
        className="w-full py-1.5 text-xs font-bold text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition cursor-pointer"
      >
        ← Farklı hesapla devam et / Misafir ol
      </button>
    </form>
  );
}

/**
 * Giriş Ekranı "👤 Hesapla Giriş" Sekmesi (Giriş Yap | Kayıt Ol | Şifremi Unuttum + Google)
 */
export function AccountLoginTab() {
  const {
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resetPassword,
    redirectError,
    clearRedirectError,
  } = useAuth();
  const [subMode, setSubMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<AuthErrorInfo | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const inAppBrowser = useMemo(() => isInAppBrowser(), []);
  const activeError = error || redirectError;

  async function handleGoogleClick() {
    if (googleBusy || busy) return;
    sound.select();
    setGoogleBusy(true);
    setError(null);
    setInfo(null);
    clearRedirectError();
    try {
      // İlk await doğrudan signInWithPopup/signInWithRedirect çağrısındadır (kullanıcı jesti korunur)
      await loginWithGoogle();
    } catch (err) {
      if (err instanceof AppAuthError) {
        setError({ message: err.message, code: err.code });
      } else {
        setError(formatFirebaseAuthError(err));
      }
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || googleBusy) return;
    setError(null);
    setInfo(null);
    clearRedirectError();

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError({ message: 'Lütfen geçerli bir e-posta adresi gir.', code: null });
      return;
    }

    if (subMode === 'reset') {
      setBusy(true);
      try {
        await resetPassword(cleanEmail);
        sound.correct(1);
        setInfo('Şifre sıfırlama bağlantısı e-posta adresine gönderildi. Spam klasörünü de kontrol et.');
      } catch (err) {
        setError({
          message: err instanceof Error ? err.message : 'Şifre sıfırlama maili gönderilemedi.',
          code: null,
        });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 6) {
      setError({ message: 'Şifren en az 6 karakter uzunluğunda olmalıdır.', code: null });
      return;
    }

    setBusy(true);
    try {
      sound.select();
      if (subMode === 'login') {
        await loginWithEmail(cleanEmail, password);
      } else {
        await registerWithEmail(cleanEmail, password, displayName);
      }
    } catch (err) {
      sound.wrong();
      setError({
        message: err instanceof Error ? err.message : 'İşlem tamamlanamadı.',
        code: null,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Alt Sekmeler: Giriş Yap / Kayıt Ol */}
      {subMode !== 'reset' ? (
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => {
              sound.select();
              setSubMode('login');
              setError(null);
              setInfo(null);
              clearRedirectError();
            }}
            className={`py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              subMode === 'login'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            👤 Giriş Yap
          </button>
          <button
            type="button"
            onClick={() => {
              sound.select();
              setSubMode('register');
              setError(null);
              setInfo(null);
              clearRedirectError();
            }}
            className={`py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              subMode === 'register'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            ✨ Kayıt Ol
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <span className="text-xs font-black text-zinc-800 dark:text-zinc-200">
            🔑 Şifre Sıfırlama
          </span>
          <button
            type="button"
            onClick={() => {
              sound.select();
              setSubMode('login');
              setError(null);
              setInfo(null);
              clearRedirectError();
            }}
            className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
          >
            ← Giriş Yap'a Dön
          </button>
        </div>
      )}

      {activeError && (
        <div className="p-3 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-xs font-bold animate-shake">
          <div>{activeError.message}</div>
          {activeError.code && (
            <div className="mt-1 text-[10px] font-mono opacity-75">
              Kod: {activeError.code}
            </div>
          )}
        </div>
      )}

      {info && (
        <div className="p-3 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold">
          ✅ {info}
        </div>
      )}

      {/* Tek Tık Google Butonu */}
      {subMode !== 'reset' && (
        <>
          <div className="space-y-1.5">
            <button
              type="button"
              disabled={googleBusy || busy}
              onClick={() => void handleGoogleClick()}
              className="w-full py-3 px-4 rounded-full bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-white font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-xs bento-press transition cursor-pointer disabled:opacity-50"
            >
              <GoogleGIcon />
              <span>{googleBusy ? 'Bağlanıyor...' : 'Google ile Devam Et'}</span>
            </button>

            {inAppBrowser && (
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 text-center leading-snug">
                Google girişi için sayfayı Chrome veya Safari'de açın.
              </p>
            )}
          </div>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
            <span className="px-3 text-[11px] font-semibold text-zinc-500 uppercase">
              veya e-posta ile
            </span>
            <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
          </div>
        </>
      )}

      {/* E-posta & Şifre Formu */}
      <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-3">
        {subMode === 'register' && (
          <div className="space-y-1">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Görünen Adın (Opsiyonel)
            </label>
            <input
              type="text"
              maxLength={20}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Örn: Bilal"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/90 border border-zinc-300/80 dark:border-zinc-700/80 text-sm font-semibold text-zinc-900 dark:text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        )}

        <div className="space-y-1">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            E-posta Adresi
          </label>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ornek@eposta.com"
            className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/90 border border-zinc-300/80 dark:border-zinc-700/80 text-sm font-semibold text-zinc-900 dark:text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        {subMode !== 'reset' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Şifre
              </label>
              {subMode === 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    sound.select();
                    setSubMode('reset');
                    setError(null);
                    setInfo(null);
                  }}
                  className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Şifremi Unuttum
                </button>
              )}
            </div>
            <input
              type="password"
              autoComplete={subMode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="En az 6 karakter"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100/90 dark:bg-[#27272a]/90 border border-zinc-300/80 dark:border-zinc-700/80 text-sm font-semibold text-zinc-900 dark:text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={busy || googleBusy}
          className="w-full py-3.5 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 disabled:opacity-45 font-display font-extrabold text-white text-sm tracking-wide shadow-[0_4px_0_#312e81] bento-press transition cursor-pointer"
        >
          {busy
            ? 'Lütfen bekle...'
            : subMode === 'login'
            ? 'Giriş Yap'
            : subMode === 'register'
            ? 'Hesap Oluştur'
            : 'Sıfırlama Bağlantısı Gönder'}
        </button>

        {subMode === 'register' && (
          <p className="text-[11px] text-center text-zinc-500 dark:text-zinc-400 leading-snug">
            Kayıt sonrası e-posta adresine tek tık doğrulama bağlantısı gönderilir.
          </p>
        )}
      </form>
    </div>
  );
}
