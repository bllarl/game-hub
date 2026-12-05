import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from './firebase';

export interface PrivateSecretResult<T> {
  secret: T | null;
  loading: boolean;
  error: string | null;
}

/**
 * Aktif oyuncunun yalnızca kendi `rooms/{roomCode}/secrets/{uid}` dokümanını
 * gerçek zamanlı dinleyen tipli hook.
 */
export function usePrivateSecret<T = Record<string, unknown>>(
  roomCode: string | null | undefined,
  uid: string | null | undefined
): PrivateSecretResult<T> {
  const [secret, setSecret] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(roomCode && uid));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!roomCode || !uid) {
      setSecret(null);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    const secretDocRef = doc(db, 'rooms', roomCode, 'secrets', uid);
    const unsubscribe = onSnapshot(
      secretDocRef,
      (snap) => {
        if (!snap.exists()) {
          setSecret(null);
        } else {
          setSecret(snap.data() as T);
        }
        setLoading(false);
      },
      (err) => {
        console.warn('usePrivateSecret snapshot error:', err);
        setSecret(null);
        setLoading(false);
        setError('Gizli oyuncu bilgisi okunamadı.');
      }
    );

    return () => unsubscribe();
  }, [roomCode, uid]);

  return { secret, loading, error };
}
