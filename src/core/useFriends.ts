import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  buildPairId,
  canSendFriendRequest,
  canSendRoomInvite,
  getInviteCooldownRemainingMs,
  JOIN_REQUEST_TTL_MS,
  normalizeFriendJoinPolicy,
  parseAddFriendTag,
  ROOM_INVITE_TTL_MS,
} from './socialRules';
import type {
  FriendshipDoc,
  FriendshipStatus,
  JoinRequestDoc,
  Room,
  RoomInviteDoc,
  UserPresenceState,
  UserProfile,
} from './types';
import { useAuth } from './useAuth';

export type SocialPushType = 'friend_request' | 'room_invite' | 'join_request';

export interface SocialPushPayload {
  type: SocialPushType;
  targetUid: string;
  senderName: string;
  senderFullTag?: string;
  roomCode?: string;
  gameName?: string;
}

export async function sendSocialPushNotification(
  payload: SocialPushPayload
): Promise<void> {
  try {
    const current = auth.currentUser;
    if (!current || current.isAnonymous || !current.emailVerified) return;
    const token = await current.getIdToken();
    await fetch('/api/social-push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    // Bildirim teslimatı yardımcı kanaldır; uygulama içi akışı asla engellemez
  }
}

export interface PendingOutgoingJoinRequest {
  roomCode: string;
  hostUid: string;
  hostName: string;
  requestedAt: number;
  expiresAt: number;
}

export interface SocialBannerNotice {
  id: string;
  kind: 'info' | 'success' | 'error';
  text: string;
}

function parsePublicUserDoc(uid: string, raw: Record<string, unknown>): UserProfile | null {
  const username = typeof raw.username === 'string' ? raw.username.trim() : '';
  const tag = typeof raw.tag === 'string' ? raw.tag.trim() : '';
  if (!username || !tag) return null;

  const fullTag =
    typeof raw.fullTag === 'string' && raw.fullTag.trim()
      ? raw.fullTag.trim()
      : `${username}#${tag}`;

  const privacyRaw =
    raw.privacy && typeof raw.privacy === 'object'
      ? (raw.privacy as Record<string, unknown>)
      : {};

  const presenceRaw =
    raw.presence && typeof raw.presence === 'object'
      ? (raw.presence as Record<string, unknown>)
      : null;

  const presence: UserPresenceState | undefined = presenceRaw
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
          presenceRaw.phase === 'lobby' || presenceRaw.phase === 'playing'
            ? presenceRaw.phase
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
    providers: Array.isArray(raw.providers)
      ? raw.providers.filter((p): p is 'google' | 'password' => p === 'google' || p === 'password')
      : [],
    emailVerified: raw.emailVerified === true,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
    lastSeenAt: typeof raw.lastSeenAt === 'number' ? raw.lastSeenAt : 0,
    privacy: {
      allowFriendRequests:
        typeof privacyRaw.allowFriendRequests === 'boolean'
          ? privacyRaw.allowFriendRequests
          : true,
      allowRoomInvites:
        typeof privacyRaw.allowRoomInvites === 'boolean'
          ? privacyRaw.allowRoomInvites
          : true,
      showOnlineStatus:
        typeof privacyRaw.showOnlineStatus === 'boolean'
          ? privacyRaw.showOnlineStatus
          : true,
      friendJoinPolicy: normalizeFriendJoinPolicy(privacyRaw.friendJoinPolicy),
    },
    ...(presence ? { presence } : {}),
  };
}

function parseFriendshipDoc(id: string, raw: Record<string, unknown>): FriendshipDoc | null {
  if (!Array.isArray(raw.users) || raw.users.length !== 2) return null;
  const u0 = typeof raw.users[0] === 'string' ? raw.users[0] : '';
  const u1 = typeof raw.users[1] === 'string' ? raw.users[1] : '';
  if (!u0 || !u1) return null;
  const status = raw.status;
  if (status !== 'pending' && status !== 'accepted' && status !== 'blocked') return null;

  return {
    id,
    users: [u0, u1],
    status,
    requesterUid: typeof raw.requesterUid === 'string' ? raw.requesterUid : u0,
    blockedBy: typeof raw.blockedBy === 'string' ? raw.blockedBy : null,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
  };
}

function parseRoomInviteDoc(id: string, raw: Record<string, unknown>): RoomInviteDoc | null {
  if (
    typeof raw.fromUid !== 'string' ||
    typeof raw.toUid !== 'string' ||
    typeof raw.roomCode !== 'string'
  ) {
    return null;
  }
  const status = raw.status;
  if (
    status !== 'pending' &&
    status !== 'accepted' &&
    status !== 'declined' &&
    status !== 'expired'
  ) {
    return null;
  }

  return {
    id,
    fromUid: raw.fromUid,
    fromName: typeof raw.fromName === 'string' ? raw.fromName : 'Oyuncu',
    fromFullTag: typeof raw.fromFullTag === 'string' ? raw.fromFullTag : '',
    fromAvatar: typeof raw.fromAvatar === 'string' ? raw.fromAvatar : '🦊',
    toUid: raw.toUid,
    roomCode: raw.roomCode.toUpperCase(),
    gameId: typeof raw.gameId === 'string' ? raw.gameId : '',
    status,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
    expiresAt: typeof raw.expiresAt === 'number' ? raw.expiresAt : 0,
  };
}

function parseJoinRequestDoc(raw: Record<string, unknown>): JoinRequestDoc | null {
  if (
    typeof raw.uid !== 'string' ||
    typeof raw.hostUid !== 'string' ||
    typeof raw.roomCode !== 'string'
  ) {
    return null;
  }
  const status = raw.status;
  if (status !== 'pending' && status !== 'approved' && status !== 'declined') return null;

  return {
    uid: raw.uid,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : 'Oyuncu',
    fullTag: typeof raw.fullTag === 'string' ? raw.fullTag : '',
    avatarId: typeof raw.avatarId === 'string' ? raw.avatarId : '🦊',
    hostUid: raw.hostUid,
    roomCode: raw.roomCode.toUpperCase(),
    status,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
    expiresAt: typeof raw.expiresAt === 'number' ? raw.expiresAt : 0,
  };
}

export interface UseFriendsOptions {
  room: Room | null;
  onAutoJoinRoom: (roomCode: string) => Promise<boolean> | void;
}

export function useFriends({ room, onAutoJoinRoom }: UseFriendsOptions) {
  const { firebaseUser, isRegistered, profile } = useAuth();
  const myUid =
    isRegistered && profile && firebaseUser && !firebaseUser.isAnonymous && firebaseUser.emailVerified
      ? firebaseUser.uid
      : null;

  const [friendships, setFriendships] = useState<FriendshipDoc[]>([]);
  const [userProfiles, setUserProfiles] = useState<Record<string, UserProfile>>({});
  const [rawRoomInvites, setRawRoomInvites] = useState<RoomInviteDoc[]>([]);
  const [rawJoinRequests, setRawJoinRequests] = useState<JoinRequestDoc[]>([]);
  const [pendingJoinRequest, setPendingJoinRequest] =
    useState<PendingOutgoingJoinRequest | null>(null);
  const [inviteSentAtMap, setInviteSentAtMap] = useState<Record<string, number>>({});
  const [dismissedInviteIds, setDismissedInviteIds] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<SocialBannerNotice | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const onAutoJoinRoomRef = useRef(onAutoJoinRoom);
  onAutoJoinRoomRef.current = onAutoJoinRoom;
  const noticeTimerRef = useRef<number | null>(null);

  const pushNotice = useCallback((kind: SocialBannerNotice['kind'], text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setNotice({ id, kind, text });
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice((prev) => (prev?.id === id ? null : prev));
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  // Süre sonu & çevrimiçi eşiği + 45 sn davet sayacı için 15 sn aralıkla tazele
  useEffect(() => {
    if (!myUid) return;
    const interval = window.setInterval(() => {
      setNowTick(Date.now());
    }, 15_000);
    return () => window.clearInterval(interval);
  }, [myUid]);

  // 1. Arkadaşlık kayıtlarını canlı dinle
  useEffect(() => {
    if (!myUid) {
      setFriendships([]);
      setUserProfiles({});
      return;
    }

    const q = query(
      collection(db, 'friendships'),
      where('users', 'array-contains', myUid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: FriendshipDoc[] = [];
        snap.forEach((docSnap) => {
          const parsed = parseFriendshipDoc(
            docSnap.id,
            docSnap.data() as Record<string, unknown>
          );
          if (parsed) list.push(parsed);
        });
        setFriendships(list);
      },
      () => {
        // İzin veya geçici ağ hatasında mevcut liste korunur
      }
    );

    return () => unsub();
  }, [myUid]);

  // 2. İlgili tüm diğer kullanıcıların `users/{otherUid}` dokümanlarını canlı dinle (canlı durum + ayarlar)
  const relatedOtherUidsKey = useMemo(() => {
    if (!myUid) return '';
    const set = new Set<string>();
    friendships.forEach((f) => {
      const other = f.users[0] === myUid ? f.users[1] : f.users[0];
      if (other && other !== myUid) set.add(other);
    });
    return Array.from(set).sort().join(',');
  }, [friendships, myUid]);

  useEffect(() => {
    if (!myUid || !relatedOtherUidsKey) {
      setUserProfiles({});
      return;
    }

    const uids = relatedOtherUidsKey.split(',').filter(Boolean);
    const unsubs = uids.map((otherUid) =>
      onSnapshot(
        doc(db, 'users', otherUid),
        (snap) => {
          if (!snap.exists()) return;
          const parsed = parsePublicUserDoc(
            otherUid,
            snap.data() as Record<string, unknown>
          );
          if (!parsed) return;
          setUserProfiles((prev) => ({ ...prev, [otherUid]: parsed }));
        },
        () => {}
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [myUid, relatedOtherUidsKey]);

  // 3. Bana gelen bekleyen oda davetlerini canlı dinle
  useEffect(() => {
    if (!myUid) {
      setRawRoomInvites([]);
      return;
    }

    const q = query(
      collection(db, 'room_invites'),
      where('toUid', '==', myUid),
      where('status', '==', 'pending')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: RoomInviteDoc[] = [];
        snap.forEach((docSnap) => {
          const parsed = parseRoomInviteDoc(
            docSnap.id,
            docSnap.data() as Record<string, unknown>
          );
          if (parsed) list.push(parsed);
        });
        list.sort((a, b) => b.createdAt - a.createdAt);
        setRawRoomInvites(list);
      },
      () => {}
    );

    return () => unsub();
  }, [myUid]);

  // 4. Oda sahibi isem gelen lobi katılım isteklerini canlı dinle
  const hostRoomCode =
    myUid && room && (room.hostId === myUid || room.hostUid === myUid)
      ? room.roomCode
      : null;

  useEffect(() => {
    if (!myUid || !hostRoomCode) {
      setRawJoinRequests([]);
      return;
    }

    const q = query(
      collection(db, 'rooms', hostRoomCode, 'join_requests'),
      where('status', '==', 'pending')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: JoinRequestDoc[] = [];
        snap.forEach((docSnap) => {
          const parsed = parseJoinRequestDoc(docSnap.data() as Record<string, unknown>);
          if (parsed) list.push(parsed);
        });
        list.sort((a, b) => b.createdAt - a.createdAt);
        setRawJoinRequests(list);
      },
      () => {}
    );

    return () => unsub();
  }, [myUid, hostRoomCode]);

  // 5. Kendi gönderdiğim lobi katılım isteğinin onayını canlı izle
  useEffect(() => {
    if (!myUid || !pendingJoinRequest) return;

    const reqRef = doc(
      db,
      'rooms',
      pendingJoinRequest.roomCode,
      'join_requests',
      myUid
    );

    const expiryDelay = Math.max(1000, pendingJoinRequest.expiresAt - Date.now());
    const expiryTimer = window.setTimeout(() => {
      setPendingJoinRequest(null);
      pushNotice('info', '⏳ Katılım isteği zaman aşımına uğradı.');
    }, expiryDelay);

    const unsub = onSnapshot(
      reqRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        if (data.status === 'approved') {
          const targetCode = pendingJoinRequest.roomCode;
          const hostName = pendingJoinRequest.hostName;
          setPendingJoinRequest(null);
          pushNotice('success', `✅ ${hostName} isteğini kabul etti, odaya bağlanılıyor...`);
          void onAutoJoinRoomRef.current(targetCode);
        } else if (data.status === 'declined') {
          const hostName = pendingJoinRequest.hostName;
          setPendingJoinRequest(null);
          pushNotice('info', `❌ ${hostName} şu an katılım isteğini kabul edemedi.`);
        }
      },
      () => {}
    );

    return () => {
      window.clearTimeout(expiryTimer);
      unsub();
    };
  }, [myUid, pendingJoinRequest, pushNotice]);

  // Türetilmiş listeler ve hızlı O(1) ilişkiler haritası
  const relationByUid = useMemo(() => {
    const map: Record<string, FriendshipDoc> = {};
    if (!myUid) return map;
    friendships.forEach((f) => {
      const other = f.users[0] === myUid ? f.users[1] : f.users[0];
      if (other) map[other] = f;
    });
    return map;
  }, [friendships, myUid]);

  const acceptedFriends = useMemo(() => {
    if (!myUid) return [];
    return friendships
      .filter((f) => f.status === 'accepted')
      .map((f) => {
        const otherUid = f.users[0] === myUid ? f.users[1] : f.users[0];
        return {
          friendship: f,
          otherUid,
          user: userProfiles[otherUid] || null,
        };
      });
  }, [friendships, myUid, userProfiles]);

  const incomingFriendRequests = useMemo(() => {
    if (!myUid) return [];
    return friendships
      .filter((f) => f.status === 'pending' && f.requesterUid !== myUid)
      .map((f) => {
        const otherUid = f.users[0] === myUid ? f.users[1] : f.users[0];
        return {
          friendship: f,
          otherUid,
          user: userProfiles[otherUid] || null,
        };
      })
      .sort((a, b) => b.friendship.createdAt - a.friendship.createdAt);
  }, [friendships, myUid, userProfiles]);

  const outgoingFriendRequests = useMemo(() => {
    if (!myUid) return [];
    return friendships
      .filter((f) => f.status === 'pending' && f.requesterUid === myUid)
      .map((f) => {
        const otherUid = f.users[0] === myUid ? f.users[1] : f.users[0];
        return {
          friendship: f,
          otherUid,
          user: userProfiles[otherUid] || null,
        };
      })
      .sort((a, b) => b.friendship.createdAt - a.friendship.createdAt);
  }, [friendships, myUid, userProfiles]);

  const blockedUsers = useMemo(() => {
    if (!myUid) return [];
    return friendships
      .filter((f) => f.status === 'blocked' && f.blockedBy === myUid)
      .map((f) => {
        const otherUid = f.users[0] === myUid ? f.users[1] : f.users[0];
        return {
          friendship: f,
          otherUid,
          user: userProfiles[otherUid] || null,
        };
      });
  }, [friendships, myUid, userProfiles]);

  const incomingRoomInvites = useMemo(() => {
    return rawRoomInvites.filter((inv) => {
      if (inv.expiresAt <= nowTick) return false;
      const rel = relationByUid[inv.fromUid];
      if (rel?.status === 'blocked') return false;
      // Zaten o odadaysak davet kartını gösterme
      if (room?.roomCode && room.roomCode === inv.roomCode) return false;
      return true;
    });
  }, [rawRoomInvites, nowTick, relationByUid, room?.roomCode]);

  const visibleToastInvites = useMemo(
    () => incomingRoomInvites.filter((inv) => !dismissedInviteIds[inv.id]),
    [incomingRoomInvites, dismissedInviteIds]
  );

  const incomingJoinRequests = useMemo(() => {
    return rawJoinRequests.filter((req) => {
      if (req.expiresAt <= nowTick) return false;
      if (room?.players?.[req.uid] || room?.spectators?.[req.uid]) return false;
      return true;
    });
  }, [rawJoinRequests, nowTick, room?.players, room?.spectators]);

  const badgeCount = incomingFriendRequests.length + incomingRoomInvites.length;

  // --- SOSYAL AKSİYONLAR ---

  const lookupUserByTag = useCallback(
    async (rawInput: string): Promise<{ user: UserProfile | null; error?: string }> => {
      const parsed = parseAddFriendTag(rawInput);
      if (!parsed) {
        return {
          user: null,
          error: 'Etiketi isim#5454 biçiminde yaz (en az 3 harf ve 4 rakam).',
        };
      }
      try {
        const handleSnap = await getDoc(doc(db, 'handles', parsed.handleKey));
        if (!handleSnap.exists()) {
          return { user: null, error: `${parsed.fullTag} etiketine sahip bir oyuncu bulunamadı.` };
        }
        const targetUid = String(handleSnap.data()?.uid || '').trim();
        if (!targetUid) {
          return { user: null, error: 'Oyuncu profili bulunamadı.' };
        }
        const userSnap = await getDoc(doc(db, 'users', targetUid));
        if (!userSnap.exists()) {
          return { user: null, error: 'Oyuncu profili bulunamadı.' };
        }
        const parsedUser = parsePublicUserDoc(
          targetUid,
          userSnap.data() as Record<string, unknown>
        );
        if (!parsedUser) {
          return { user: null, error: 'Oyuncu profili okunamadı.' };
        }
        return { user: parsedUser };
      } catch {
        return { user: null, error: 'Arama sırasında bir bağlantı hatası oluştu.' };
      }
    },
    []
  );

  const sendFriendRequest = useCallback(
    async (targetUid: string): Promise<{ ok: boolean; message: string }> => {
      if (!myUid || !profile) {
        return { ok: false, message: 'Arkadaş eklemek için doğrulanmış hesabınla giriş yapmalısın.' };
      }
      if (targetUid === myUid) {
        return { ok: false, message: 'Kendine arkadaşlık isteği gönderemezsin.' };
      }

      try {
        const pairId = buildPairId(myUid, targetUid);
        const [targetSnap, existingSnap] = await Promise.all([
          getDoc(doc(db, 'users', targetUid)),
          getDoc(doc(db, 'friendships', pairId)),
        ]);

        if (!targetSnap.exists()) {
          return { ok: false, message: 'Oyuncu hesabı bulunamadı.' };
        }
        const targetProfile = parsePublicUserDoc(
          targetUid,
          targetSnap.data() as Record<string, unknown>
        );
        if (!targetProfile) {
          return { ok: false, message: 'Oyuncu profili doğrulanamadı.' };
        }

        const existingData = existingSnap.exists()
          ? parseFriendshipDoc(pairId, existingSnap.data() as Record<string, unknown>)
          : null;

        const check = canSendFriendRequest({
          requesterUid: myUid,
          targetUid,
          targetAllowFriendRequests: targetProfile.privacy.allowFriendRequests,
          existingFriendship: existingData
            ? {
                status: existingData.status,
                requesterUid: existingData.requesterUid,
                blockedBy: existingData.blockedBy,
              }
            : null,
        });

        if (!check.allowed) {
          return { ok: false, message: check.reason || 'Arkadaşlık isteği gönderilemedi.' };
        }

        const now = Date.now();
        const sortedUsers = [myUid, targetUid].sort() as [string, string];
        await setDoc(doc(db, 'friendships', pairId), {
          users: sortedUsers,
          status: 'pending' as FriendshipStatus,
          requesterUid: myUid,
          blockedBy: null,
          createdAt: now,
          updatedAt: now,
        });

        void sendSocialPushNotification({
          type: 'friend_request',
          targetUid,
          senderName: profile.displayName,
          senderFullTag: profile.fullTag,
        });

        pushNotice('success', `✅ ${targetProfile.displayName} (${targetProfile.fullTag}) için arkadaşlık isteği gönderildi!`);
        return { ok: true, message: 'Arkadaşlık isteği gönderildi.' };
      } catch {
        return { ok: false, message: 'Arkadaşlık isteği gönderilemedi. Tekrar dene.' };
      }
    },
    [myUid, profile, pushNotice]
  );

  const acceptFriendRequest = useCallback(
    async (pairId: string) => {
      if (!myUid) return;
      try {
        await updateDoc(doc(db, 'friendships', pairId), {
          status: 'accepted',
          updatedAt: Date.now(),
        });
        pushNotice('success', '🎉 Artık arkadaşsınız!');
      } catch {
        pushNotice('error', 'İstek kabul edilemedi. Tekrar dene.');
      }
    },
    [myUid, pushNotice]
  );

  const declineOrCancelFriendRequest = useCallback(
    async (pairId: string) => {
      if (!myUid) return;
      try {
        await deleteDoc(doc(db, 'friendships', pairId));
      } catch {
        pushNotice('error', 'İşlem tamamlanamadı.');
      }
    },
    [myUid, pushNotice]
  );

  const removeFriend = useCallback(
    async (pairId: string) => {
      if (!myUid) return;
      try {
        await deleteDoc(doc(db, 'friendships', pairId));
        pushNotice('info', 'Arkadaş listesinden çıkarıldı.');
      } catch {
        pushNotice('error', 'Arkadaşlıktan çıkarılamadı.');
      }
    },
    [myUid, pushNotice]
  );

  const blockUser = useCallback(
    async (targetUid: string) => {
      if (!myUid || !targetUid || targetUid === myUid) return;
      try {
        const pairId = buildPairId(myUid, targetUid);
        const existing = relationByUid[targetUid];
        const now = Date.now();
        const sortedUsers = [myUid, targetUid].sort() as [string, string];
        await setDoc(doc(db, 'friendships', pairId), {
          users: sortedUsers,
          status: 'blocked' as FriendshipStatus,
          requesterUid: existing?.requesterUid || myUid,
          blockedBy: myUid,
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        });
        pushNotice('info', 'Kullanıcı engellendi.');
      } catch {
        pushNotice('error', 'Engelleme işlemi yapılamadı.');
      }
    },
    [myUid, relationByUid, pushNotice]
  );

  const unblockUser = useCallback(
    async (pairId: string) => {
      if (!myUid) return;
      try {
        await deleteDoc(doc(db, 'friendships', pairId));
        pushNotice('success', 'Engel kaldırıldı.');
      } catch {
        pushNotice('error', 'Engel kaldırılamadı.');
      }
    },
    [myUid, pushNotice]
  );

  const getInviteCooldownSeconds = useCallback(
    (toUid: string, roomCode: string): number => {
      const key = `${toUid}:${roomCode.toUpperCase()}`;
      const remaining = getInviteCooldownRemainingMs(inviteSentAtMap[key], nowTick);
      return Math.ceil(remaining / 1000);
    },
    [inviteSentAtMap, nowTick]
  );

  const sendRoomInvite = useCallback(
    async (params: {
      toUid: string;
      roomCode: string;
      gameId: string;
      gameName: string;
    }): Promise<{ ok: boolean; message: string }> => {
      if (!myUid || !profile) {
        return { ok: false, message: 'Davet göndermek için hesabınla giriş yapmalısın.' };
      }
      const code = params.roomCode.trim().toUpperCase();
      const cooldownKey = `${params.toUid}:${code}`;
      const now = Date.now();
      if (!canSendRoomInvite(inviteSentAtMap[cooldownKey], now)) {
        const sec = Math.ceil(
          getInviteCooldownRemainingMs(inviteSentAtMap[cooldownKey], now) / 1000
        );
        return { ok: false, message: `Tekrar davet için ${sec} sn bekle.` };
      }

      const rel = relationByUid[params.toUid];
      if (rel?.status === 'blocked') {
        return { ok: false, message: 'Engelli kullanıcıya davet gönderilemez.' };
      }

      const targetProfile = userProfiles[params.toUid];
      if (targetProfile && targetProfile.privacy.allowRoomInvites === false) {
        return { ok: false, message: 'Bu arkadaşın şu an oda davetlerini kapatmış.' };
      }

      try {
        // Davetli kullanıcıyı odanın `invitedUids` listesine ekle (kilitli/izinli odaya doğrudan girebilsin)
        await updateDoc(doc(db, 'rooms', code), {
          invitedUids: arrayUnion(params.toUid),
        }).catch(() => {});

        await addDoc(collection(db, 'room_invites'), {
          fromUid: myUid,
          fromName: profile.displayName,
          fromFullTag: profile.fullTag,
          fromAvatar: profile.avatarId,
          toUid: params.toUid,
          roomCode: code,
          gameId: params.gameId || '',
          status: 'pending',
          createdAt: now,
          expiresAt: now + ROOM_INVITE_TTL_MS,
        });

        setInviteSentAtMap((prev) => ({ ...prev, [cooldownKey]: now }));
        setNowTick(now);

        void sendSocialPushNotification({
          type: 'room_invite',
          targetUid: params.toUid,
          senderName: profile.displayName,
          senderFullTag: profile.fullTag,
          roomCode: code,
          gameName: params.gameName,
        });

        return { ok: true, message: 'Davet gönderildi!' };
      } catch {
        return { ok: false, message: 'Oda daveti gönderilemedi.' };
      }
    },
    [myUid, profile, inviteSentAtMap, relationByUid, userProfiles]
  );

  const acceptRoomInvite = useCallback(
    async (invite: RoomInviteDoc) => {
      if (!myUid) return;
      try {
        await updateDoc(doc(db, 'room_invites', invite.id), {
          status: 'accepted',
        }).catch(() => {});
        await onAutoJoinRoomRef.current(invite.roomCode);
      } catch {
        pushNotice('error', 'Odaya bağlanılamadı.');
      }
    },
    [myUid, pushNotice]
  );

  const declineRoomInvite = useCallback(
    async (inviteId: string) => {
      if (!myUid) return;
      setDismissedInviteIds((prev) => ({ ...prev, [inviteId]: true }));
      try {
        await updateDoc(doc(db, 'room_invites', inviteId), {
          status: 'declined',
        });
      } catch {
        // Zaten süresi dolmuş olabilir
      }
    },
    [myUid]
  );

  const requestJoinFriendLobby = useCallback(
    async (params: {
      roomCode: string;
      hostUid: string;
      hostName: string;
    }): Promise<{ ok: boolean; message: string }> => {
      if (!myUid || !profile) {
        return { ok: false, message: 'Katılım isteği göndermek için giriş yapmalısın.' };
      }
      const code = params.roomCode.trim().toUpperCase();
      const now = Date.now();
      const expiresAt = now + JOIN_REQUEST_TTL_MS;

      try {
        await setDoc(doc(db, 'rooms', code, 'join_requests', myUid), {
          uid: myUid,
          displayName: profile.displayName,
          fullTag: profile.fullTag,
          avatarId: profile.avatarId,
          hostUid: params.hostUid,
          roomCode: code,
          status: 'pending',
          createdAt: now,
          expiresAt,
        });

        setPendingJoinRequest({
          roomCode: code,
          hostUid: params.hostUid,
          hostName: params.hostName,
          requestedAt: now,
          expiresAt,
        });

        void sendSocialPushNotification({
          type: 'join_request',
          targetUid: params.hostUid,
          senderName: profile.displayName,
          senderFullTag: profile.fullTag,
          roomCode: code,
        });

        return { ok: true, message: `${params.hostName} için katılım isteği gönderildi.` };
      } catch {
        return { ok: false, message: 'Katılım isteği gönderilemedi.' };
      }
    },
    [myUid, profile]
  );

  const cancelPendingJoinRequest = useCallback(async () => {
    if (!myUid || !pendingJoinRequest) return;
    const req = pendingJoinRequest;
    setPendingJoinRequest(null);
    try {
      await deleteDoc(doc(db, 'rooms', req.roomCode, 'join_requests', myUid));
    } catch {
      // Zaten silinmiş olabilir
    }
  }, [myUid, pendingJoinRequest]);

  const approveJoinRequest = useCallback(
    async (req: JoinRequestDoc) => {
      if (!myUid) return;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'rooms', req.roomCode), {
          invitedUids: arrayUnion(req.uid),
        });
        batch.update(doc(db, 'rooms', req.roomCode, 'join_requests', req.uid), {
          status: 'approved',
        });
        await batch.commit();
        pushNotice('success', `✅ ${req.displayName} odaya davet edildi.`);
      } catch {
        pushNotice('error', 'Katılım isteği onaylanamadı.');
      }
    },
    [myUid, pushNotice]
  );

  const declineJoinRequest = useCallback(
    async (req: JoinRequestDoc) => {
      if (!myUid) return;
      try {
        await updateDoc(doc(db, 'rooms', req.roomCode, 'join_requests', req.uid), {
          status: 'declined',
        });
      } catch {
        pushNotice('error', 'İstek güncellenemedi.');
      }
    },
    [myUid, pushNotice]
  );

  return {
    isEnabled: Boolean(myUid),
    myUid,
    acceptedFriends,
    incomingFriendRequests,
    outgoingFriendRequests,
    blockedUsers,
    relationByUid,
    userProfiles,
    incomingRoomInvites,
    visibleToastInvites,
    incomingJoinRequests,
    pendingJoinRequest,
    badgeCount,
    nowTick,
    notice,
    clearNotice: () => setNotice(null),
    lookupUserByTag,
    sendFriendRequest,
    acceptFriendRequest,
    declineOrCancelFriendRequest,
    removeFriend,
    blockUser,
    unblockUser,
    sendRoomInvite,
    getInviteCooldownSeconds,
    acceptRoomInvite,
    declineRoomInvite,
    dismissInviteToast: (inviteId: string) =>
      setDismissedInviteIds((prev) => ({ ...prev, [inviteId]: true })),
    requestJoinFriendLobby,
    cancelPendingJoinRequest,
    approveJoinRequest,
    declineJoinRequest,
  };
}
