import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import {
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { Room, RoomStatus } from './types';

const STORAGE_ROOM_KEY = 'gamehub_active_room';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function getRoomCodeFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('room')?.trim().toUpperCase();
  return code && code.length === 4 ? code : null;
}

function setRoomCodeInUrl(code: string | null) {
  const url = new URL(window.location.href);
  if (code) {
    url.searchParams.set('room', code);
    sessionStorage.setItem(STORAGE_ROOM_KEY, code);
  } else {
    url.searchParams.delete('room');
    sessionStorage.removeItem(STORAGE_ROOM_KEY);
  }
  window.history.replaceState({}, '', url.pathname + url.search);
}

export function useRoom() {
  const [uid, setUid] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  // 1. Anonim oturum açma ve UID takibi
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        setUid(user.uid);
      } else {
        signInAnonymously(auth).catch((err) => {
          console.error('Anonymous auth error:', err);
          setError('Sunucuya bağlanılamadı. Lütfen sayfayı yenile.');
        });
      }
    });
    return () => unsubscribe();
  }, []);

  // 2. Sayfa yenilenince URL veya sessionStorage üzerinden odaya otomatik geri bağlan
  useEffect(() => {
    if (!uid || roomCode) return;

    const savedCode = getRoomCodeFromUrl() || sessionStorage.getItem(STORAGE_ROOM_KEY);
    if (!savedCode) return;

    let cancelled = false;

    async function tryReconnect(code: string) {
      try {
        const snap = await getDoc(doc(db, 'rooms', code));
        if (cancelled) return;

        if (!snap.exists()) {
          setRoomCodeInUrl(null);
          return;
        }

        const data = snap.data() as Room;
        if (data.players && uid && data.players[uid]) {
          setRoomCodeInUrl(code);
          setRoomCode(code);
        }
      } catch {
        // Sessizce giriş ekranında kal
      }
    }

    tryReconnect(savedCode);

    return () => {
      cancelled = true;
    };
  }, [uid, roomCode]);

  // 3. Aktif odayı gerçek zamanlı dinle
  useEffect(() => {
    if (!roomCode) {
      setRoom(null);
      return;
    }

    const roomRef = doc(db, 'rooms', roomCode);
    const unsubscribe = onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          setRoom(null);
          setRoomCode(null);
          setRoomCodeInUrl(null);
          return;
        }
        setRoom(snap.data() as Room);
      },
      (err) => {
        console.error('Room snapshot error:', err);
        setError('Oda bağlantısı koptu.');
      }
    );

    return () => unsubscribe();
  }, [roomCode]);

  // 4. Yeni oda kur
  async function createRoom(playerName: string) {
    const trimmed = playerName.trim();
    if (!uid || !trimmed) return;

    setLoading(true);
    setError(null);

    try {
      let code = generateRoomCode();
      let roomRef = doc(db, 'rooms', code);
      let existing = await getDoc(roomRef);

      let attempts = 0;
      while (existing.exists() && attempts < 5) {
        code = generateRoomCode();
        roomRef = doc(db, 'rooms', code);
        existing = await getDoc(roomRef);
        attempts++;
      }

      const newRoom: Room = {
        roomCode: code,
        hostId: uid,
        status: 'LOBBY',
        gameId: '',
        players: {
        [uid]: {
            uid,
            name: trimmed,
            score: 0,
            isReady: false,
        },
        },
        gameState: {},
        createdAt: Date.now(),
      };

      await setDoc(roomRef, newRoom);
      setRoomCodeInUrl(code);
      setRoomCode(code);
    } catch (err) {
      console.error('createRoom error:', err);
      setError('Oda oluşturulamadı. Tekrar dene.');
    } finally {
      setLoading(false);
    }
  }

  // 5. Mevcut odaya katıl
  async function joinRoom(codeInput: string, playerName: string) {
    const trimmedName = playerName.trim();
    const normalizedCode = codeInput.trim().toUpperCase();
    if (!uid || !trimmedName || normalizedCode.length !== 4) return;

    setLoading(true);
    setError(null);

    try {
      const roomRef = doc(db, 'rooms', normalizedCode);
      const snap = await getDoc(roomRef);

      if (!snap.exists()) {
        setError('Bu kodla bir oda bulunamadı.');
        return;
      }

      await updateDoc(roomRef, {
        [`players.${uid}`]: {
            uid,
            name: trimmedName,
            score: 0,
            isReady: false,
        },
  });

      setRoomCodeInUrl(normalizedCode);
      setRoomCode(normalizedCode);
    } catch (err) {
      console.error('joinRoom error:', err);
      setError('Odaya katılınamadı. Kodu kontrol et.');
    } finally {
      setLoading(false);
    }
  }

  // 6. Odadan çık (Host çıkarsa liderliği devret, oda boşalırsa sil)
  async function leaveRoom() {
    if (!room || !uid) {
      setRoom(null);
      setRoomCode(null);
      setRoomCodeInUrl(null);
      return;
    }

    const currentCode = room.roomCode;
    const roomRef = doc(db, 'rooms', currentCode);
    const remainingIds = Object.keys(room.players || {}).filter((id) => id !== uid);

    setRoom(null);
    setRoomCode(null);
    setRoomCodeInUrl(null);

    try {
      if (remainingIds.length === 0) {
        await deleteDoc(roomRef);
      } else {
        const updates: Record<string, unknown> = {
          [`players.${uid}`]: deleteField(),
        };
        if (room.hostId === uid) {
          updates.hostId = remainingIds[0];
        }
        await updateDoc(roomRef, updates);
      }
    } catch (err) {
      console.error('leaveRoom error:', err);
    }
  }

  // 7. Oyun seç ve bilgilendirme/hazır ekranına geç
  async function startGame(gameId: string) {
    if (!room) return;
    const roomRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomRef, {
      gameId,
      status: 'PLAYING',
      gameState: {},
    });
  }

  // 8. Tüm gameState nesnesini güncelle (faz geçişleri ve Host işlemleri için)
  async function updateGameState(newState: Record<string, unknown>) {
    if (!room) return;
    const roomRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomRef, {
      gameState: newState,
    });
  }

  // 9. Sadece ilgili alt alanı güncelle (eşzamanlı tıklama çakışmasını önler)
  async function patchGameState(path: string, value: unknown) {
    if (!room) return;
    const roomRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomRef, {
      [`gameState.${path}`]: value,
    });
  }

  // 10. Oda durumunu değiştir (Lobiye dönüşte gameState temizlenir)
  async function updateRoomStatus(status: RoomStatus) {
    if (!room) return;
    const roomRef = doc(db, 'rooms', room.roomCode);
    const payload: Record<string, unknown> = { status };
    if (status === 'LOBBY') {
      payload.gameState = {};
    }
    await updateDoc(roomRef, payload);
  }

  return {
    room,
    uid,
    error,
    loading,
    createRoom,
    joinRoom,
    leaveRoom,
    startGame,
    updateGameState,
    patchGameState,
    updateRoomStatus,
  };
}