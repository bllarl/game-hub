import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  linkWithRedirect,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInAnonymously,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const ROOT_ADMIN_EMAIL = 'bllarl54@gmail.com';

const DEFAULT_AUTH_DOMAIN = 'game-hub-c02c1.firebaseapp.com';

function resolveAuthDomain(): string {
  if (typeof window === 'undefined') return DEFAULT_AUTH_DOMAIN;
  const hostname = window.location.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.pages.dev')
  ) {
    return DEFAULT_AUTH_DOMAIN;
  }
  return window.location.hostname;
}

const resolvedAuthDomain = resolveAuthDomain();

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: resolvedAuthDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Oturum kalıcılığını yalnızca uygulama açılışında tek seferlik yerel depolamaya sabitle.
// Tıklama handler'larında kesinlikle await edilmez (kullanıcı jestini korumak için).
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Bazı kısıtlı gizli sekme ortamlarında fallback oturum kalıcılığı devralır
});

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface AuthErrorInfo {
  message: string;
  code: string | null;
}

export class AppAuthError extends Error {
  readonly code: string | null;

  constructor(message: string, code: string | null = null) {
    super(message);
    this.name = 'AppAuthError';
    this.code = code;
  }
}

export interface RedirectConsumeResult {
  user: User | null;
  error: AuthErrorInfo | null;
}

let pendingAuthPromise: Promise<User> | null = null;
let redirectResultPromise: Promise<RedirectConsumeResult> | null = null;

/**
 * iOS Ana Ekrana Ekle (standalone PWA) modunu tespit eder.
 * Yalnızca bu modda açılır pencere güvenilmez olduğundan same-origin redirect tercih edilir.
 */
export function isIosStandalonePwa(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const navStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const mediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  return navStandalone || mediaStandalone;
}

/**
 * Instagram, Facebook, WhatsApp, Line vb. gömülü uygulama içi tarayıcıları tespit eder.
 */
export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Instagram|FBAN|FBAV|FB_IAB|FBIOS|WhatsApp|Line\/|MicroMessenger|Snapchat|TikTok|BytedanceWebview|Twitter|LinkedInApp|\bwv\)/i.test(
    ua
  );
}

export function extractFirebaseErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code || '');
  }
  return '';
}

/**
 * Tüm Firebase Auth hata kodlarını anlaşılır, doğal Türkçe mesajlara çevirir.
 */
export function mapFirebaseAuthError(err: unknown): string {
  const code = extractFirebaseErrorCode(err);
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-posta adresi veya şifre hatalı. Kontrol edip tekrar dene.';
    case 'auth/invalid-email':
      return 'Geçerli bir e-posta adresi yazmalısın.';
    case 'auth/email-already-in-use':
      return 'Bu e-posta adresi zaten kayıtlı. Giriş Yap sekmesinden devam edebilirsin.';
    case 'auth/credential-already-in-use':
      return 'Bu hesap zaten başka bir profille ilişkili. Doğrudan o hesapla giriş yapılıyor.';
    case 'auth/weak-password':
      return 'Şifren en az 6 karakter uzunluğunda olmalıdır.';
    case 'auth/too-many-requests':
      return 'Çok fazla deneme yapıldı. Lütfen biraz bekleyip tekrar dene.';
    case 'auth/popup-closed-by-user':
      return 'Giriş penceresi kapatıldı. Hazır olduğunda tekrar deneyebilirsin.';
    case 'auth/cancelled-popup-request':
      return 'Önceki giriş isteği iptal edildi, lütfen tekrar tıkla.';
    case 'auth/popup-blocked':
      return 'Tarayıcı açılır pencereyi engelledi, yönlendirme ile devam ediliyor...';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Bu ortamda açılır pencere desteklenmiyor, yönlendirme ile devam ediliyor...';
    case 'auth/unauthorized-domain':
      return 'Bu alan adı Google girişi için yetkilendirilmemiş.';
    case 'auth/web-storage-unsupported':
      return 'Tarayıcı depolama alanı kapalı. Gizli modu kapatıp veya çerezlere izin verip tekrar dene.';
    case 'auth/missing-initial-state':
      return 'Tarayıcı oturum bilgisi korunamadı. Sayfayı Chrome veya Safari\'de açıp tekrar dene.';
    case 'auth/network-request-failed':
      return 'İnternet bağlantısı kurulamadı. Bağlantını kontrol edip tekrar dene.';
    case 'auth/user-disabled':
      return 'Bu hesap şu an devre dışı bırakılmış.';
    case 'auth/account-exists-with-different-credential':
      return 'Bu e-posta adresi farklı bir giriş yöntemiyle kayıtlı. Diğer yöntemle giriş yapmayı dene.';
    case 'auth/requires-recent-login':
      return 'Güvenlik için bu işlemden önce yeniden giriş yapman gerekiyor.';
    case 'auth/operation-not-allowed':
      return 'Bu giriş yöntemi şu an aktif değil.';
    default:
      if (err instanceof Error && err.message && !err.message.includes('Firebase:')) {
        return err.message;
      }
      return 'Giriş işlemi tamamlanamadı. Lütfen tekrar dene.';
  }
}

export function formatFirebaseAuthError(err: unknown): AuthErrorInfo {
  const code = extractFirebaseErrorCode(err) || null;
  return {
    message: mapFirebaseAuthError(err),
    code,
  };
}

/**
 * Redirect dönüşünü uygulama genelinde tek seferlik tüketir ve sonucu paylaşır.
 * Hataları asla sessizce yutmaz; `auth/credential-already-in-use` durumunda
 * `GoogleAuthProvider.credentialFromError` ile `signInWithCredential` dener.
 */
export function consumeGoogleRedirectResult(): Promise<RedirectConsumeResult> {
  if (!redirectResultPromise) {
    redirectResultPromise = (async (): Promise<RedirectConsumeResult> => {
      try {
        const result = await getRedirectResult(auth);
        return { user: result?.user ?? null, error: null };
      } catch (err: unknown) {
        const code = extractFirebaseErrorCode(err);
        if (
          code === 'auth/credential-already-in-use' ||
          code === 'auth/email-already-in-use'
        ) {
          try {
            const pendingCred = GoogleAuthProvider.credentialFromError(err as never);
            if (pendingCred) {
              const signedIn = await signInWithCredential(auth, pendingCred);
              return { user: signedIn.user, error: null };
            }
          } catch (fallbackErr: unknown) {
            return {
              user: null,
              error: formatFirebaseAuthError(fallbackErr),
            };
          }
        }
        return {
          user: null,
          error: formatFirebaseAuthError(err),
        };
      }
    })();
  }
  return redirectResultPromise;
}

/**
 * Aktif bir oturum (Kayıtlı hesap veya Anonim) varsa doğrudan onu döndürür;
 * Redirect sonucu tamamlanmadan asla anonim oturum yarışına girmez,
 * kayıtlı kullanıcı oturumu asla anonim oturumla ezilmez.
 */
export async function ensureAuth(): Promise<User> {
  await consumeGoogleRedirectResult();
  await auth.authStateReady();
  if (auth.currentUser) return auth.currentUser;
  if (!pendingAuthPromise) {
    pendingAuthPromise = signInAnonymously(auth)
      .then((credential) => credential.user)
      .finally(() => {
        pendingAuthPromise = null;
      });
  }
  return pendingAuthPromise;
}

/**
 * Google ile giriş yapar:
 * - Çağrı öncesinde HİÇBİR `await` bulunmaz; böylece iOS Safari ve Android Chrome'da
 *   kullanıcı jesti korunarak `signInWithPopup` doğrudan açılır.
 * - Normal "Giriş Yap" akışında misafir hesaba `linkWithPopup` zorlanmaz; doğrudan
 *   `signInWithPopup` kullanılır (`linkGuestAccount: true` yalnızca açık yükseltme içindir).
 * - Yalnızca gerçek popup engeli/desteksiz ortam (`auth/popup-blocked`,
 *   `auth/operation-not-supported-in-this-environment`) veya iOS standalone PWA modunda
 *   same-origin `signInWithRedirect` yedeğine düşer.
 */
export async function signInWithGoogle(options?: {
  linkGuestAccount?: boolean;
}): Promise<User | null> {
  const linkGuestAccount = options?.linkGuestAccount === true;
  const current = auth.currentUser;

  if (linkGuestAccount && current && current.isAnonymous) {
    if (isIosStandalonePwa()) {
      await linkWithRedirect(current, googleProvider);
      return null;
    }
    try {
      const linked = await linkWithPopup(current, googleProvider);
      return linked.user;
    } catch (err: unknown) {
      const code = extractFirebaseErrorCode(err);
      if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
        const pendingCred = GoogleAuthProvider.credentialFromError(err as never);
        if (pendingCred) {
          const signedIn = await signInWithCredential(auth, pendingCred);
          return signedIn.user;
        }
        throw err;
      }
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await linkWithRedirect(current, googleProvider);
        return null;
      }
      throw err;
    }
  }

  if (isIosStandalonePwa()) {
    await signInWithRedirect(auth, googleProvider);
    return null;
  }

  try {
    const credential = await signInWithPopup(auth, googleProvider);
    return credential.user;
  } catch (err: unknown) {
    const code = extractFirebaseErrorCode(err);
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

/**
 * E-posta + şifre ile yeni hesap oluşturur:
 * - Misafir oturumundaysa `linkWithCredential` ile mevcut UID'yi korumayı dener.
 * - Hesap zaten kayıtlıysa (`auth/credential-already-in-use`) aynı kimlik bilgileriyle
 *   mevcut hesaba geçiş yapar.
 * - E-posta henüz doğrulanmamışsa otomatik `sendEmailVerification` gönderir.
 */
export async function registerWithEmailPassword(
  emailInput: string,
  password: string,
  displayName?: string
): Promise<{ user: User; verificationSent: boolean; switchedToExisting: boolean }> {
  const email = emailInput.trim().toLowerCase();
  const cleanName = (displayName || '').trim().slice(0, 20);
  const current = auth.currentUser;

  let user: User;
  let switchedToExisting = false;

  if (current && current.isAnonymous) {
    const cred = EmailAuthProvider.credential(email, password);
    try {
      const linked = await linkWithCredential(current, cred);
      user = linked.user;
    } catch (err: unknown) {
      const code = extractFirebaseErrorCode(err);
      if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
        try {
          const existing = await signInWithEmailAndPassword(auth, email, password);
          user = existing.user;
          switchedToExisting = true;
        } catch (signInErr: unknown) {
          const signInCode = extractFirebaseErrorCode(signInErr);
          if (
            signInCode === 'auth/invalid-credential' ||
            signInCode === 'auth/wrong-password'
          ) {
            throw new Error(
              'Bu e-posta zaten kayıtlı. Şifreni kontrol edip Giriş Yap sekmesinden devam edebilirsin.'
            );
          }
          throw signInErr;
        }
      } else {
        throw err;
      }
    }
  } else {
    const created = await createUserWithEmailAndPassword(auth, email, password);
    user = created.user;
  }

  if (cleanName && !user.displayName) {
    try {
      await updateProfile(user, { displayName: cleanName });
    } catch {
      // Profil adı kaydı başarısız olursa kritik değil
    }
  }

  let verificationSent = false;
  if (!user.emailVerified) {
    try {
      await sendEmailVerification(user);
      verificationSent = true;
    } catch {
      // İstemci doğrulama ekranından tekrar gönderebilir
    }
  }

  return { user, verificationSent, switchedToExisting };
}

/**
 * E-posta + şifre ile mevcut hesaba giriş yapar.
 */
export async function signInWithEmailPassword(
  emailInput: string,
  password: string
): Promise<User> {
  const email = emailInput.trim().toLowerCase();
  const credential = await signInWithEmailAndPassword(auth, email, password);
  return credential.user;
}

/**
 * Şifre sıfırlama e-postası gönderir.
 */
export async function sendPasswordReset(emailInput: string): Promise<void> {
  const email = emailInput.trim().toLowerCase();
  await sendPasswordResetEmail(auth, email);
}

/**
 * Aktif kullanıcıya doğrulama e-postasını yeniden gönderir.
 */
export async function resendVerificationEmail(user?: User | null): Promise<void> {
  const target = user || auth.currentUser;
  if (!target || target.isAnonymous) {
    throw new Error('Doğrulama maili göndermek için aktif bir hesap gerekli.');
  }
  await sendEmailVerification(target);
}

/**
 * Kayıtlı/yönetici oturumundan çıkıp temiz bir anonim misafir oturumuna döner.
 */
export async function signOutToGuest(): Promise<User> {
  await signOut(auth);
  return ensureAuth();
}

export async function getApiAuthHeaders(
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const user = await ensureAuth();
  const idToken = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
    ...extra,
  };
}
