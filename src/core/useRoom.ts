import { useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db, ensureAuth } from './firebase';
import type { Room } from './types';

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Karışan harfler (O,0,I,1) hariç
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function useRoom() {
  const [room, setRoom] = useState<Room | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Oda seçiliyse Firestore'dan canlı dinle
  useEffect(() => {
    if (!roomCode) return;
    const roomRef = doc(db, 'rooms', roomCode);
    const unsubscribe = onSnapshot(roomRef, (snap) => {
      if (snap.exists()) {
        setRoom(snap.data() as Room);
      } else {
        setRoom(null);
        setError('Oda bulunamadı veya kapatıldı.');
      }
    });
    return () => unsubscribe();
  }, [roomCode]);

  async function createRoom(playerName: string) {
    setLoading(true);
    setError(null);
    try {
      const user = await ensureAuth();
      setUid(user.uid);

      const code = generateRoomCode();
      const newRoom: Room = {
        roomCode: code,
        hostId: user.uid,
        gameId: 'test-game',
        status: 'LOBBY',
        createdAt: Date.now(),
        players: {
          [user.uid]: {
            uid: user.uid,
            name: playerName.trim(),
            score: 0,
            isReady: true,
          },
        },
        gameState: {},
      };

      await setDoc(doc(db, 'rooms', code), newRoom);
      setRoomCode(code);
    } catch (err) {
      setError('Oda oluşturulamadı: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function joinRoom(code: string, playerName: string) {
    setLoading(true);
    setError(null);
    try {
      const normalizedCode = code.trim().toUpperCase();
      const user = await ensureAuth();
      setUid(user.uid);

      const roomRef = doc(db, 'rooms', normalizedCode);
      const snap = await getDoc(roomRef);

      if (!snap.exists()) {
        setError('Bu koda ait bir oda bulunamadı.');
        setLoading(false);
        return;
      }

      await updateDoc(roomRef, {
        [`players.${user.uid}`]: {
          uid: user.uid,
          name: playerName.trim(),
          score: 0,
          isReady: true,
        },
      });

      setRoomCode(normalizedCode);
    } catch (err) {
      setError('Odaya katılınamadı: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function startGame(gameId: string) {
    if (!roomCode) return;
    await updateDoc(doc(db, 'rooms', roomCode), {
    gameId,
    status: 'PLAYING',
    gameState: {},
    });
}

  async function updateRoomStatus(status: Room['status']) {
    if (!roomCode) return;
    await updateDoc(doc(db, 'rooms', roomCode), { status });
  }

  async function updateGameState(patch: Record<string, unknown>) {
    if (!roomCode) return;
    const updates: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
      updates[`gameState.${key}`] = value;
    }
    await updateDoc(doc(db, 'rooms', roomCode), updates);
  }

  function leaveRoom() {
    setRoomCode(null);
    setRoom(null);
    setError(null);
  }

  async function patchGameState(path: string, value: unknown) {
    if (!room) return;
    const roomRef = doc(db, 'rooms', room.roomCode);
    await updateDoc(roomRef, {
      [`gameState.${path}`]: value,
    });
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