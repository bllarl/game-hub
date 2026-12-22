import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  setDoc,
} from 'firebase/firestore';
import {
  AppAuthError,
  auth,
  consumeGoogleRedirectResult,
  db,
  formatFirebaseAuthError,
  mapFirebaseAuthError,
  registerWithEmailPassword,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmailPassword,
  signInWithGoogle,
  type AuthErrorInfo,
} from './firebase';
import { detachPushSubscriptionFromUser } from './pushNotifications';
import { getMuted, setMuted } from './sound';
import { getInitialTheme, type ThemeMode } from './theme';
import type {
  AuthProviderKind,
  UserPrivacySettings,
  UserPrivateSync,
  UserProfile,
} from './types';
import {
  buildHandleKey,
  formatFullTag,
  generateRandomTag,
  validateTag,
  validateUsername,
} from './userHandles';
import {
  getPlayedVakaIds,
  setPlayedVakaIds,
} from '../games/vaka-404/caseStore';

export type AuthStatus =
  | 'loading'
  | 'guest'
  | 'unverified_email'
  | 'needs_handle'
  | 'registered';

export const DEFAULT_USER_PRIVACY: UserPrivacySettings = {
  allowFriendRequests: true,
  allowRoomInvites: true,
  showOnlineStatus: true,
  friendJoinPolicy: 'ask',
};

export interface AuthContextValue {
  firebaseUser: User | null;
  authLoading: boolean;
  redirectChecking: boolean;
  redirectError: AuthErrorInfo | null;
  clearRedirectError: () => void;
  status: AuthStatus;
  isRegistered: boolean;
  profile: UserProfile | null;
  privateSync: UserPrivateSync | null;
  providers: AuthProviderKind[];
  loginWithGoogle: (options?: { linkGuestAccount?: boolean }) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<{ verificationSent: boolean; switchedToExisting: boolean }>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshVerification: () => Promise<boolean>;
  checkHandleAvailability: (username: string, tag: string) => Promise<boolean>;
  findAvailableTagForUsername: (username: string) => Promise<string>;
  completeProfileSetup: (input: {
    displayName: string;
    username: string;
    tag: string;
    avatarId: string;
  }) => Promise<void>;
  updateUserProfile: (input: {
    displayName: string;
    username: string;
    tag: string;
    avatarId: string;
    privacy: UserPrivacySettings;
  }) => Promise<void>;
  syncPreferencesToCloud: (
    patch: Partial<
      Pick<
        UserPrivateSync,
        'theme' | 'soundEnabled' | 'preferredAvatarId' | 'vaka404PlayedIds'
      >
    >
  ) => Promise<void>;
  logoutToGuest: () => Promise<void>;
}

function extractProviders(user: User | null): AuthProviderKind[] {
  if (!user || user.isAnonymous) return [];
  const set = new Set<AuthProviderKind>();
  (user.providerData || []).forEach((p) => {
    if (p?.providerId === 'google.com') set.add('google');
    else if (p?.providerId === 'password') set.add('password');
  });
  return Array.from(set);
}

function parseUserProfile(uid: string, raw: Record<string, unknown>): UserProfile | null {
  const username = typeof raw.username === 'string' ? raw.username.trim() : '';
  const tag = typeof raw.tag === 'string' ? raw.tag.trim() : '';
  if (!username || !tag) return null;

  const fullTag =
    typeof raw.fullTag === 'string' && raw.fullTag.trim()
      ? raw.fullTag.trim()
      : formatFullTag(username, tag);
  const privacyRaw =
    raw.privacy && typeof raw.privacy === 'object'
      ? (raw.privacy as Record<string, unknown>)
      : {};
  const providersRaw = Array.isArray(raw.providers)
    ? raw.providers.filter(
        (p): p is AuthProviderKind => p === 'google' || p === 'password'
      )
    : [];

  const presenceRaw =
    raw.presence && typeof raw.presence === 'object'
      ? (raw.presence as Record<string, unknown>)
      : null;
  const parsedPresence = presenceRaw
    ? {
        roomCode:
          typeof presenceRaw.roomCode === 'string' && presenceRaw.roomCode.trim()
            ? presenceRaw.roomCode.trim().toUpperCase()
            : null,
        gameId:
          typeof presenceRaw.gameId === 'string' && presenceRaw.gameId.trim()
            ? presenceRaw.gameId.trim()
            : null,
        phase:
          presenceRaw.phase === 'lobby'
            ? ('lobby' as const)
            : presenceRaw.phase === 'playing'
            ? ('playing' as const)
            : null,
        ...(typeof presenceRaw.friendsOnly === 'boolean'
          ? { friendsOnly: presenceRaw.friendsOnly }
          : {}),
      }
    : undefined;

  return {
    uid,
    displayName:
      typeof raw.displayName === 'string' && raw.displayName.trim()
        ? raw.displayName.trim().slice(0, 24)
        : username,
    username,
    tag,
    fullTag,
    fullTagLower:
      typeof raw.fullTagLower === 'string' && raw.fullTagLower.trim()
        ? raw.fullTagLower.trim().toLowerCase()
        : fullTag.toLowerCase(),
    avatarId:
      typeof raw.avatarId === 'string' && raw.avatarId.trim()
        ? raw.avatarId.trim().slice(0, 16)
        : '🦊',
    providers: providersRaw,
    emailVerified: raw.emailVerified === true,
    createdAt: typeof raw.createdAt === 'number' && raw.createdAt > 0 ? raw.createdAt : Date.now(),
    lastSeenAt:
      typeof raw.lastSeenAt === 'number' && raw.lastSeenAt > 0 ? raw.lastSeenAt : Date.now(),
    privacy: {
      allowFriendRequests:
        typeof privacyRaw.allowFriendRequests === 'boolean'
          ? privacyRaw.allowFriendRequests
          : DEFAULT_USER_PRIVACY.allowFriendRequests,
      allowRoomInvites:
        typeof privacyRaw.allowRoomInvites === 'boolean'
          ? privacyRaw.allowRoomInvites
          : DEFAULT_USER_PRIVACY.allowRoomInvites,
      showOnlineStatus:
        typeof privacyRaw.showOnlineStatus === 'boolean'
          ? privacyRaw.showOnlineStatus
          : DEFAULT_USER_PRIVACY.showOnlineStatus,
      friendJoinPolicy:
        privacyRaw.friendJoinPolicy === 'direct' ? 'direct' : 'ask',
    },
    ...(parsedPresence ? { presence: parsedPresence } : {}),
  };
}

function parsePrivateSync(raw: Record<string, unknown> | undefined): UserPrivateSync | null {
  if (!raw) return null;
  const theme: ThemeMode = raw.theme === 'light' ? 'light' : 'dark';
  const soundEnabled = typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : !getMuted();
  const preferredAvatarId =
    typeof raw.preferredAvatarId === 'string' && raw.preferredAvatarId.trim()
      ? raw.preferredAvatarId.trim().slice(0, 16)
      : '';
  const vaka404PlayedIds = Array.isArray(raw.vaka404PlayedIds)
    ? Array.from(
        new Set(
          raw.vaka404PlayedIds
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .map((id) => id.trim())
        )
      ).slice(-200)
    : [];
  const updatedAt =
    typeof raw.updatedAt === 'number' && raw.updatedAt > 0 ? raw.updatedAt : Date.now();
  return {
    theme,
    soundEnabled,
    preferredAvatarId,
    vaka404PlayedIds,
    updatedAt,
  };
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [redirectChecking, setRedirectChecking] = useState(true);
  const [redirectError, setRedirectError] = useState<AuthErrorInfo | null>(null);
  const [emailVerifiedTick, setEmailVerifiedTick] = useState(0);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoadedForUid, setProfileLoadedForUid] = useState<string | null>(null);
  const [privateSync, setPrivateSync] = useState<UserPrivateSync | null>(null);

  const applyingCloudSoundRef = useRef(false);
  const vakaMergedForUidRef = useRef<string | null>(null);

  // 1. Firebase Auth durumunu ve mobil redirect sonucunu yarışsız şekilde dinle
  useEffect(() => {
    let mounted = true;

    void consumeGoogleRedirectResult().then((res) => {
      if (!mounted) return;
      if (res.user) {
        setFirebaseUser(res.user);
        setRedirectError(null);
      } else if (res.error) {
        setRedirectError(res.error);
      }
      setRedirectChecking(false);
    });

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!mounted) return;
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user || user.isAnonymous || !user.emailVerified) {
        setProfile(null);
        setPrivateSync(null);
        setProfileLoadedForUid(null);
        vakaMergedForUidRef.current = null;
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const isVerifiedAccount = Boolean(
    firebaseUser && !firebaseUser.isAnonymous && firebaseUser.emailVerified
  );
  const verifiedUid = isVerifiedAccount && firebaseUser ? firebaseUser.uid : null;

  // 2. Doğrulanmış kayıtlı hesaplar için `users/{uid}` dokümanını canlı dinle
  useEffect(() => {
    if (!verifiedUid) {
      setProfile(null);
      setProfileLoadedForUid(null);
      return;
    }

    const userRef = doc(db, 'users', verifiedUid);
    const unsub = onSnapshot(
      userRef,
      (snap) => {
        if (snap.exists()) {
          setProfile(parseUserProfile(verifiedUid, snap.data() as Record<string, unknown>));
        } else {
          setProfile(null);
        }
        setProfileLoadedForUid(verifiedUid);
      },
      () => {
        setProfile(null);
        setProfileLoadedForUid(verifiedUid);
      }
    );

    return () => unsub();
  }, [verifiedUid, emailVerifiedTick]);

  const status: AuthStatus = useMemo(() => {
    if (!authReady || redirectChecking) return 'loading';
    if (!firebaseUser || firebaseUser.isAnonymous) return 'guest';
    if (!firebaseUser.emailVerified) return 'unverified_email';
    if (profileLoadedForUid !== firebaseUser.uid) return 'loading';
    if (!profile) return 'needs_handle';
    return 'registered';
  }, [authReady, redirectChecking, firebaseUser, profileLoadedForUid, profile, emailVerifiedTick]);

  const authLoading = status === 'loading';
  const isRegistered = status === 'registered';
  const providers = useMemo(() => extractProviders(firebaseUser), [firebaseUser]);

  // 3. Kayıtlı hesap aktifken `users/{uid}/private/sync` bulut tercihlerini & Vaka 404 geçmişini eşitle
  useEffect(() => {
    if (!isRegistered || !verifiedUid) {
      setPrivateSync(null);
      return;
    }

    const syncRef = doc(db, 'users', verifiedUid, 'private', 'sync');
    const unsub = onSnapshot(
      syncRef,
      (snap) => {
        const cloud = snap.exists()
          ? parsePrivateSync(snap.data() as Record<string, unknown>)
          : null;

        const localPlayed = getPlayedVakaIds();
        const cloudPlayed = cloud?.vaka404PlayedIds || [];
        const mergedPlayed = Array.from(new Set([...localPlayed, ...cloudPlayed])).slice(-200);

        // Yerelde eksik olan bulut vakalarını localStorage'a yaz
        if (mergedPlayed.length !== localPlayed.length) {
          setPlayedVakaIds(mergedPlayed);
        }

        // Bulutta eksik olan yerel vakaları (veya ilk sync dokümanını) tek seferlik buluta yaz
        const needsCloudVakaWrite =
          !cloud || mergedPlayed.length !== cloudPlayed.length;
        if (needsCloudVakaWrite && vakaMergedForUidRef.current !== `${verifiedUid}:${mergedPlayed.length}`) {
          vakaMergedForUidRef.current = `${verifiedUid}:${mergedPlayed.length}`;
          const nextSync: UserPrivateSync = {
            theme: cloud?.theme || getInitialTheme(),
            soundEnabled:
              typeof cloud?.soundEnabled === 'boolean' ? cloud.soundEnabled : !getMuted(),
            preferredAvatarId: cloud?.preferredAvatarId || profile?.avatarId || '🦊',
            vaka404PlayedIds: mergedPlayed,
            updatedAt: Date.now(),
          };
          void setDoc(syncRef, nextSync, { merge: true }).catch(() => {});
          setPrivateSync(nextSync);
        } else if (cloud) {
          setPrivateSync({
            ...cloud,
            vaka404PlayedIds: mergedPlayed,
          });
        }

        // Bulut ses tercihini ilk yüklemede uygula
        if (cloud && typeof cloud.soundEnabled === 'boolean') {
          const desiredMuted = !cloud.soundEnabled;
          if (getMuted() !== desiredMuted) {
            applyingCloudSoundRef.current = true;
            setMuted(desiredMuted);
            applyingCloudSoundRef.current = false;
          }
        }
      },
      () => {
        // Ağ hatasında yerel tercihler korunur
      }
    );

    return () => unsub();
  }, [isRegistered, verifiedUid]);

  // 4. Canlı durum (`lastSeenAt` + `presence`) kota dostu `usePresence` kancası tarafından yönetilir.

  const syncPreferencesToCloud = useCallback(
    async (
      patch: Partial<
        Pick<
          UserPrivateSync,
          'theme' | 'soundEnabled' | 'preferredAvatarId' | 'vaka404PlayedIds'
        >
      >
    ) => {
      if (!isRegistered || !verifiedUid) return;
      const syncRef = doc(db, 'users', verifiedUid, 'private', 'sync');
      const base: UserPrivateSync = {
        theme: patch.theme ?? privateSync?.theme ?? getInitialTheme(),
        soundEnabled:
          typeof patch.soundEnabled === 'boolean'
            ? patch.soundEnabled
            : privateSync?.soundEnabled ?? !getMuted(),
        preferredAvatarId:
          patch.preferredAvatarId ??
          privateSync?.preferredAvatarId ??
          profile?.avatarId ??
          '🦊',
        vaka404PlayedIds:
          patch.vaka404PlayedIds ??
          Array.from(
            new Set([
              ...getPlayedVakaIds(),
              ...(privateSync?.vaka404PlayedIds || []),
            ])
          ).slice(-200),
        updatedAt: Date.now(),
      };
      try {
        await setDoc(syncRef, base, { merge: true });
      } catch {
        // Çevrimdışıysa yerel depolama zaten güncel
      }
    },
    [isRegistered, verifiedUid, privateSync, profile?.avatarId]
  );

  // 5. Oyun içi Vaka 404 tamamlanma ve ses değişikliklerini otomatik bulutla senkronla
  useEffect(() => {
    if (!isRegistered || !verifiedUid) return;

    const onVakaPlayed = (evt: Event) => {
      const detail = (evt as CustomEvent<{ playedIds?: string[] }>).detail;
      const nextIds = Array.isArray(detail?.playedIds)
        ? detail.playedIds
        : getPlayedVakaIds();
      void syncPreferencesToCloud({ vaka404PlayedIds: nextIds });
    };

    const onSoundChanged = (evt: Event) => {
      if (applyingCloudSoundRef.current) return;
      const detail = (evt as CustomEvent<{ muted?: boolean }>).detail;
      const muted = typeof detail?.muted === 'boolean' ? detail.muted : getMuted();
      void syncPreferencesToCloud({ soundEnabled: !muted });
    };

    window.addEventListener('gamehub:vaka-played', onVakaPlayed);
    window.addEventListener('gamehub:sound-changed', onSoundChanged);
    return () => {
      window.removeEventListener('gamehub:vaka-played', onVakaPlayed);
      window.removeEventListener('gamehub:sound-changed', onSoundChanged);
    };
  }, [isRegistered, verifiedUid, syncPreferencesToCloud]);

  // --- AUTH AKSIYONLARI ---

  const clearRedirectError = useCallback(() => {
    setRedirectError(null);
  }, []);

  const loginWithGoogle = useCallback(
    async (options?: { linkGuestAccount?: boolean }) => {
      setRedirectError(null);
      try {
        // signInWithGoogle çağrısı öncesinde HİÇBİR await yok: mobil kullanıcı jestini korur.
        await signInWithGoogle(options);
      } catch (err) {
        const info = formatFirebaseAuthError(err);
        throw new AppAuthError(info.message, info.code);
      }
    },
    []
  );

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    try {
      await signInWithEmailPassword(email, password);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  }, []);

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName?: string) => {
      try {
        const res = await registerWithEmailPassword(email, password, displayName);
        return {
          verificationSent: res.verificationSent,
          switchedToExisting: res.switchedToExisting,
        };
      } catch (err) {
        throw new Error(mapFirebaseAuthError(err));
      }
    },
    []
  );

  const resetPassword = useCallback(async (email: string) => {
    try {
      await sendPasswordReset(email);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  }, []);

  const resendVerification = useCallback(async () => {
    try {
      await resendVerificationEmail(auth.currentUser);
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  }, []);

  const refreshVerification = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current || current.isAnonymous) return false;
    await current.reload();
    if (current.emailVerified) {
      // Firestore güvenlik kurallarının yeni email_verified=true claim'ini görmesi için token'ı tazele
      await current.getIdToken(true);
      setFirebaseUser(auth.currentUser);
      setEmailVerifiedTick((t) => t + 1);
      return true;
    }
    return false;
  }, []);

  const checkHandleAvailability = useCallback(
    async (username: string, tag: string): Promise<boolean> => {
      const u = validateUsername(username);
      const t = validateTag(tag);
      if (!u.valid || !t.valid) return false;
      const key = buildHandleKey(u.normalized, t.normalized);
      const snap = await getDoc(doc(db, 'handles', key));
      if (!snap.exists()) return true;
      return Boolean(auth.currentUser && snap.data()?.uid === auth.currentUser.uid);
    },
    []
  );

  const findAvailableTagForUsername = useCallback(
    async (username: string): Promise<string> => {
      const u = validateUsername(username);
      const cleanUser = u.valid ? u.normalized : 'oyuncu';
      for (let i = 0; i < 12; i++) {
        const candidate = generateRandomTag();
        try {
          const snap = await getDoc(doc(db, 'handles', buildHandleKey(cleanUser, candidate)));
          if (!snap.exists()) return candidate;
        } catch {
          return candidate;
        }
      }
      return generateRandomTag();
    },
    []
  );

  const completeProfileSetup = useCallback(
    async (input: {
      displayName: string;
      username: string;
      tag: string;
      avatarId: string;
    }) => {
      const current = auth.currentUser;
      if (!current || current.isAnonymous || !current.emailVerified) {
        throw new Error('Profil oluşturmak için önce e-posta adresini doğrulamalısın.');
      }

      const cleanDisplay = input.displayName.trim().slice(0, 20);
      if (cleanDisplay.length < 2) {
        throw new Error('Görünen ad en az 2 karakter olmalıdır.');
      }
      const uCheck = validateUsername(input.username);
      if (!uCheck.valid) {
        throw new Error(uCheck.error || 'Geçersiz kullanıcı adı.');
      }
      const tCheck = validateTag(input.tag);
      if (!tCheck.valid) {
        throw new Error(tCheck.error || 'Geçersiz etiket kodu.');
      }

      const handleKey = buildHandleKey(uCheck.normalized, tCheck.normalized);
      const fullTag = formatFullTag(uCheck.normalized, tCheck.normalized);
      const avatarId = input.avatarId.trim().slice(0, 12) || '🦊';
      const now = Date.now();
      const userProviders = extractProviders(current);

      const handleRef = doc(db, 'handles', handleKey);
      const userRef = doc(db, 'users', current.uid);

      await runTransaction(db, async (tx) => {
        const [handleSnap, userSnap] = await Promise.all([
          tx.get(handleRef),
          tx.get(userRef),
        ]);

        if (handleSnap.exists() && handleSnap.data()?.uid !== current.uid) {
          throw new Error(
            `${fullTag} etiketi zaten alınmış. Farklı bir 4 haneli kod veya kullanıcı adı seç.`
          );
        }

        if (!userSnap.exists()) {
          tx.set(handleRef, {
            uid: current.uid,
            username: uCheck.normalized,
            tag: tCheck.normalized,
            fullTag,
            createdAt: now,
          });

          const newProfile: UserProfile = {
            uid: current.uid,
            displayName: cleanDisplay,
            username: uCheck.normalized,
            tag: tCheck.normalized,
            fullTag,
            fullTagLower: fullTag.toLowerCase(),
            avatarId,
            providers: userProviders.length > 0 ? userProviders : ['password'],
            emailVerified: true,
            createdAt: now,
            lastSeenAt: now,
            privacy: { ...DEFAULT_USER_PRIVACY },
          };

          tx.set(userRef, newProfile);
        }
      });

      // İlk bulut senkron dokümanını yerel tercihler ve Vaka 404 geçmişiyle başlat
      const syncRef = doc(db, 'users', current.uid, 'private', 'sync');
      const localPlayed = getPlayedVakaIds();
      const initialSync: UserPrivateSync = {
        theme: getInitialTheme(),
        soundEnabled: !getMuted(),
        preferredAvatarId: avatarId,
        vaka404PlayedIds: localPlayed,
        updatedAt: now,
      };
      await setDoc(syncRef, initialSync, { merge: true }).catch(() => {});
    },
    []
  );

  const updateUserProfile = useCallback(
    async (input: {
      displayName: string;
      username: string;
      tag: string;
      avatarId: string;
      privacy: UserPrivacySettings;
    }) => {
      const current = auth.currentUser;
      if (!current || current.isAnonymous || !current.emailVerified || !profile) {
        throw new Error('Profil güncellemek için doğrulanmış bir hesap gerekli.');
      }

      const cleanDisplay = input.displayName.trim().slice(0, 20);
      if (cleanDisplay.length < 2) {
        throw new Error('Görünen ad en az 2 karakter olmalıdır.');
      }
      const uCheck = validateUsername(input.username);
      if (!uCheck.valid) {
        throw new Error(uCheck.error || 'Geçersiz kullanıcı adı.');
      }
      const tCheck = validateTag(input.tag);
      if (!tCheck.valid) {
        throw new Error(tCheck.error || 'Geçersiz etiket kodu.');
      }

      const oldKey = buildHandleKey(profile.username, profile.tag);
      const newKey = buildHandleKey(uCheck.normalized, tCheck.normalized);
      const newFullTag = formatFullTag(uCheck.normalized, tCheck.normalized);
      const avatarId = input.avatarId.trim().slice(0, 12) || profile.avatarId || '🦊';
      const now = Date.now();

      const userRef = doc(db, 'users', current.uid);
      const oldHandleRef = doc(db, 'handles', oldKey);
      const newHandleRef = doc(db, 'handles', newKey);

      await runTransaction(db, async (tx) => {
        if (newKey !== oldKey) {
          const newHandleSnap = await tx.get(newHandleRef);
          if (newHandleSnap.exists() && newHandleSnap.data()?.uid !== current.uid) {
            throw new Error(
              `${newFullTag} etiketi zaten kullanımda. Başka bir kod veya kullanıcı adı dene.`
            );
          }
          tx.set(newHandleRef, {
            uid: current.uid,
            username: uCheck.normalized,
            tag: tCheck.normalized,
            fullTag: newFullTag,
            createdAt: now,
          });
          tx.delete(oldHandleRef);
        }

        tx.update(userRef, {
          displayName: cleanDisplay,
          username: uCheck.normalized,
          tag: tCheck.normalized,
          fullTag: newFullTag,
          fullTagLower: newFullTag.toLowerCase(),
          avatarId,
          lastSeenAt: now,
          privacy: {
            allowFriendRequests: Boolean(input.privacy.allowFriendRequests),
            allowRoomInvites: Boolean(input.privacy.allowRoomInvites),
            showOnlineStatus: Boolean(input.privacy.showOnlineStatus),
            friendJoinPolicy:
              input.privacy.friendJoinPolicy === 'direct' ? 'direct' : 'ask',
          },
        });
      });

      await syncPreferencesToCloud({ preferredAvatarId: avatarId });
    },
    [profile, syncPreferencesToCloud]
  );

  const logoutToGuest = useCallback(async () => {
    // Oturum kapanmadan önce cihaz push aboneliğini kullanıcıdan ayır (genel push açık kalır)
    await detachPushSubscriptionFromUser();
    await signOut(auth);
    setProfile(null);
    setPrivateSync(null);
    setProfileLoadedForUid(null);
    vakaMergedForUidRef.current = null;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      authLoading,
      redirectChecking,
      redirectError,
      clearRedirectError,
      status,
      isRegistered,
      profile,
      privateSync,
      providers,
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resetPassword,
      resendVerification,
      refreshVerification,
      checkHandleAvailability,
      findAvailableTagForUsername,
      completeProfileSetup,
      updateUserProfile,
      syncPreferencesToCloud,
      logoutToGuest,
    }),
    [
      firebaseUser,
      authLoading,
      redirectChecking,
      redirectError,
      clearRedirectError,
      status,
      isRegistered,
      profile,
      privateSync,
      providers,
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resetPassword,
      resendVerification,
      refreshVerification,
      checkHandleAvailability,
      findAvailableTagForUsername,
      completeProfileSetup,
      updateUserProfile,
      syncPreferencesToCloud,
      logoutToGuest,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
