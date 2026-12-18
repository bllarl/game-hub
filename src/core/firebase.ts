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

const DEFAULT_AUTH_DOMAIN = 'game-hub-c0c21.firebaseapp.com';
const CUSTOM_AUTH_DOMAIN = (
  import.meta.env.VITE_CUSTOM_AUTH_DOMAIN || 'game-hub.bllarl.com.tr'
).trim();

const resolvedAuthDomain =
  typeof window !== 'undefined' &&
  CUSTOM_AUTH_DOMAIN &&
  window.location.hostname === CUSTOM_AUTH_DOMAIN
    ? CUSTOM_AUTH_DOMAIN
    : DEFAULT_AUTH_DOMAIN;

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

// Oturum kalıcılığını açıkça yerel depolamaya sabitle (PWA ve sayfa yenilemede otomatik aktif kalsın)
const persistenceReadyPromise = setPersistence(auth, browserLocalPersistence).catch(() => {
  // Bazı kısıtlı gizli sekme ortamlarında fallback oturum kalıcılığı devralır
});

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let pendingAuthPromise: Promise<User> | null = null;

function extractFirebaseErrorCode(err: unknown): string {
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

/**
 * Aktif bir oturum (Kayıtlı hesap veya Anonim) varsa doğrudan onu döndürür;
 * Kayıtlı kullanıcı oturumu asla anonim oturumla ezilmez.
 */
export async function ensureAuth(): Promise<User> {
  await persistenceReadyPromise;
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
 * Google ile giriş yapar (admin kapısı dahil):
 * - Misafir oturumu aktifse mevcut UID'yi koruyarak `linkWithPopup` dener.
 * - Hesap zaten kayıtlıysa (`auth/credential-already-in-use`) hata vermeden o mevcut hesaba geçer.
 * - Mobil PWA'da popup engellenirse güvenli `signInWithRedirect` yedeğine düşer.
 */
export async function signInWithGoogle(): Promise<User | null> {
  await persistenceReadyPromise;
  const current = auth.currentUser;

  if (current && current.isAnonymous) {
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
        const signedIn = await signInWithPopup(auth, googleProvider);
        return signedIn.user;
      }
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
  await persistenceReadyPromise;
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
  await persistenceReadyPromise;
  const email = emailInput.trim().toLowerCase();
  const credential = await signInWithEmailAndPassword(auth, email, password);
  return credential.user;
}

/**
 * Şifre sıfırlama e-postası gönderir.
 */
export async function sendPasswordReset(emailInput: string): Promise<void> {
  await persistenceReadyPromise;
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
 * Redirect dönüşünü sessizce tüketir (popup engellenmiş ortamlarda).
 */
export async function consumeGoogleRedirectResult(): Promise<User | null> {
  try {
    await persistenceReadyPromise;
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch {
    return null;
  }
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
