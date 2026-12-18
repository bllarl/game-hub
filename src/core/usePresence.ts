import { useEffect, useRef } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { Room, UserPresenceState } from './types';
import { useAuth } from './useAuth';

const HEARTBEAT_VISIBLE_INTERVAL_MS = 90_000; // 90 saniyede bir (sadece sekme açıkken)
const REFOCUS_MIN_GAP_MS = 60_000; // Tekrar odaklanınca son yazımdan >60 sn geçmişse 1 kez yaz

const EMPTY_PRESENCE: UserPresenceState = {
  roomCode: null,
  gameId: null,
  phase: null,
  friendsOnly: false,
};

function computeRoomPresence(
  room: Room | null,
  showOnlineStatus: boolean
): UserPresenceState {
  if (!room || !showOnlineStatus) {
    return EMPTY_PRESENCE;
  }
  const phase: 'lobby' | 'playing' =
    room.status === 'PLAYING' || room.status === 'SCORING' ? 'playing' : 'lobby';
  return {
    roomCode: room.roomCode,
    gameId: room.gameId ? room.gameId : null,
    phase,
    friendsOnly: Boolean(room.friendsOnly),
  };
}

/**
 * Kota dostu canlı durum (Presence) kancası:
 * - Yalnızca kayıtlı ve e-postası doğrulanmış kullanıcılar için çalışır.
 * - Sekme görünürken 90 sn'de bir `lastSeenAt` günceller (sekme gizliyken yazım yapmaz).
 * - Sekme tekrar odaklanınca son yazımdan >60 sn geçtiyse 1 kez yazar.
 * - Odaya giriş, faz değişimi (`lobby` ↔ `playing`) ve çıkışta `presence` alanını anlık günceller.
 */
export function usePresence(room: Room | null) {
  const { firebaseUser, isRegistered, profile } = useAuth();
  const uid =
    isRegistered && profile && firebaseUser && !firebaseUser.isAnonymous && firebaseUser.emailVerified
      ? firebaseUser.uid
      : null;

  const showOnlineStatus = profile?.privacy?.showOnlineStatus !== false;
  const lastWriteAtRef = useRef<number>(0);
  const lastPresenceKeyRef = useRef<string>('');

  // 1. 90 saniyelik görünürlük tabanlı seyrek nabız (heartbeat)
  useEffect(() => {
    if (!uid) {
      lastWriteAtRef.current = 0;
      lastPresenceKeyRef.current = '';
      return;
    }

    const writeHeartbeat = (force = false) => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      const now = Date.now();
      if (!force && now - lastWriteAtRef.current < REFOCUS_MIN_GAP_MS) {
        return;
      }
      lastWriteAtRef.current = now;
      void updateDoc(doc(db, 'users', uid), {
        lastSeenAt: now,
      }).catch(() => {
        // Ağ geçici kesilirse bir sonraki döngüde güncellenir
      });
    };

    // İlk açılışta 1 kez yaz
    writeHeartbeat(true);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        writeHeartbeat(true);
      }
    }, HEARTBEAT_VISIBLE_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const elapsed = Date.now() - lastWriteAtRef.current;
        if (elapsed >= REFOCUS_MIN_GAP_MS) {
          writeHeartbeat(true);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [uid]);

  // 2. Anlık oda durumu (`users/{uid}.presence`) güncellemesi + sayfa kapanışında temizleme
  const roomCode = room?.roomCode || null;
  const roomGameId = room?.gameId || null;
  const roomStatus = room?.status || null;
  const roomFriendsOnly = Boolean(room?.friendsOnly);

  useEffect(() => {
    if (!uid) return;

    const nextPresence = computeRoomPresence(
      roomCode
        ? ({
            roomCode,
            gameId: roomGameId || '',
            status: roomStatus || 'LOBBY',
            friendsOnly: roomFriendsOnly,
          } as Room)
        : null,
      showOnlineStatus
    );

    const presenceKey = JSON.stringify(nextPresence);
    if (presenceKey === lastPresenceKeyRef.current) return;
    lastPresenceKeyRef.current = presenceKey;

    const now = Date.now();
    lastWriteAtRef.current = now;
    void updateDoc(doc(db, 'users', uid), {
      presence: nextPresence,
      lastSeenAt: now,
    }).catch(() => {});
  }, [uid, roomCode, roomGameId, roomStatus, roomFriendsOnly, showOnlineStatus]);

  // 3. Sekme kapanırken (`pagehide`) veya bileşen ayrılırken oda durumunu temizle
  useEffect(() => {
    if (!uid) return;

    const clearPresence = () => {
      if (lastPresenceKeyRef.current === JSON.stringify(EMPTY_PRESENCE)) return;
      lastPresenceKeyRef.current = JSON.stringify(EMPTY_PRESENCE);
      void updateDoc(doc(db, 'users', uid), {
        presence: EMPTY_PRESENCE,
      }).catch(() => {});
    };

    window.addEventListener('pagehide', clearPresence);
    return () => {
      window.removeEventListener('pagehide', clearPresence);
    };
  }, [uid]);
}
