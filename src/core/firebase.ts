import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInAnonymously,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

export const ROOT_ADMIN_EMAIL = 'bllarl54@gmail.com';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let pendingAuthPromise: Promise<User> | null = null;

/**
 * Aktif bir oturum (Google veya Anonim) varsa doğrudan onu döndürür;
 * Google oturumu asla anonim oturumla ezilmez.
 */
export async function ensureAuth(): Promise<User> {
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
 * Google ile giriş yapar; tarayıcı popup'ı engellerse otomatik signInWithRedirect yedeğine geçer.
 */
export async function signInWithGoogle(): Promise<User | null> {
  try {
    const credential = await signInWithPopup(auth, googleProvider);
    return credential.user;
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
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
 * Redirect dönüşünü sessizce tüketir (popup engellenmiş ortamlarda).
 */
export async function consumeGoogleRedirectResult(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch {
    return null;
  }
}

/**
 * Yönetici oturumundan çıkıp temiz bir anonim misafir oturumuna döner.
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