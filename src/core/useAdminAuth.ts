import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  consumeGoogleRedirectResult,
  db,
  ROOT_ADMIN_EMAIL,
  type AuthErrorInfo,
} from './firebase';

export interface AdminAuthState {
  user: User | null;
  checking: boolean;
  isGoogleSignedIn: boolean;
  isRootAdmin: boolean;
  isAdmin: boolean;
  email: string | null;
  redirectError: AuthErrorInfo | null;
}

/**
 * Salt-okunur, deterministik admin yetki değerlendiricisi:
 * Yetki YALNIZCA doğrulanmış e-posta + (ROOT_ADMIN_EMAIL veya config/admins.emails listesi) üzerinden verilir.
 * Normal Google veya E-posta kullanıcıları kesinlikle `isAdmin: false` alır.
 */
export function evaluateAdminAccess(input: {
  isAnonymous: boolean;
  email: string | null | undefined;
  emailVerified: boolean;
  adminEmails: string[];
}): { isRootAdmin: boolean; isAdmin: boolean } {
  if (input.isAnonymous || !input.emailVerified || !input.email) {
    return { isRootAdmin: false, isAdmin: false };
  }
  const normalized = input.email.trim().toLowerCase();
  if (!normalized) {
    return { isRootAdmin: false, isAdmin: false };
  }
  const isRootAdmin = normalized === ROOT_ADMIN_EMAIL.toLowerCase();
  if (isRootAdmin) {
    return { isRootAdmin: true, isAdmin: true };
  }
  const allowed = input.adminEmails.some(
    (e) => typeof e === 'string' && e.trim().toLowerCase() === normalized
  );
  return { isRootAdmin: false, isAdmin: allowed };
}

export function useAdminAuth(consumeRedirect = false): AdminAuthState {
  const [state, setState] = useState<AdminAuthState>({
    user: auth.currentUser,
    checking: true,
    isGoogleSignedIn: false,
    isRootAdmin: false,
    isAdmin: false,
    email: auth.currentUser?.email ?? null,
    redirectError: null,
  });

  useEffect(() => {
    let active = true;
    let redirectDone = !consumeRedirect;
    let latestRedirectError: AuthErrorInfo | null = null;
    let latestUser: User | null | undefined = undefined;

    const evaluateUser = async (user: User | null) => {
      if (!active || !redirectDone) return;

      if (!user || user.isAnonymous || !user.email || !user.emailVerified) {
        setState({
          user,
          checking: false,
          isGoogleSignedIn: Boolean(user && !user.isAnonymous),
          isRootAdmin: false,
          isAdmin: false,
          email: user?.email ?? null,
          redirectError: latestRedirectError,
        });
        return;
      }

      const normalizedEmail = user.email.trim().toLowerCase();
      const rootMatch = normalizedEmail === ROOT_ADMIN_EMAIL.toLowerCase();

      if (rootMatch) {
        setState({
          user,
          checking: false,
          isGoogleSignedIn: true,
          isRootAdmin: true,
          isAdmin: true,
          email: normalizedEmail,
          redirectError: null,
        });
        return;
      }

      setState((prev) => ({
        ...prev,
        user,
        checking: true,
        isGoogleSignedIn: true,
        email: normalizedEmail,
        redirectError: null,
      }));

      try {
        const snap = await getDoc(doc(db, 'config', 'admins'));
        if (!active) return;
        const emails = Array.isArray(snap.data()?.emails)
          ? (snap.data()?.emails as unknown[])
              .filter((e): e is string => typeof e === 'string')
              .map((e) => e.trim().toLowerCase())
          : [];
        const allowed = emails.includes(normalizedEmail);
        setState({
          user,
          checking: false,
          isGoogleSignedIn: true,
          isRootAdmin: false,
          isAdmin: allowed,
          email: normalizedEmail,
          redirectError: null,
        });
      } catch {
        // Yetkisiz Google hesabı veya ağ hatası: sessizce misafir olarak davran
        if (!active) return;
        setState({
          user,
          checking: false,
          isGoogleSignedIn: true,
          isRootAdmin: false,
          isAdmin: false,
          email: normalizedEmail,
          redirectError: null,
        });
      }
    };

    if (consumeRedirect) {
      void consumeGoogleRedirectResult().then((res) => {
        if (!active) return;
        redirectDone = true;
        if (res.user) {
          latestRedirectError = null;
          latestUser = res.user;
          void evaluateUser(res.user);
        } else {
          latestRedirectError = res.error;
          if (latestUser !== undefined) {
            void evaluateUser(latestUser);
          } else {
            void evaluateUser(auth.currentUser);
          }
        }
      });
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!active) return;
      latestUser = user;
      void evaluateUser(user);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [consumeRedirect]);

  return state;
}
