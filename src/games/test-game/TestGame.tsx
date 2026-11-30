import { useState } from 'react';
import { generateGameContent } from '../../core/ai';
import type { GameViewProps } from '../../core/types';

export function TestGame({ room, isHost, updateGameState }: GameViewProps) {
  const [busy, setBusy] = useState(false);
  const aiMessage = (room.gameState.aiMessage as string) || '';

  async function testGemini() {
    setBusy(true);
    try {
      const res = await generateGameContent<{ joke: string }>(
        'Kısa ve esprili Türkçe yanıtlar veren bir oyun sunucususun. Sadece {"joke": "..."} formatında JSON dön.',
        'Ofis molasında oyun oynayan arkadaşlara tek cümlelik komik bir açılış mesajı yaz.'
      );
      await updateGameState({ aiMessage: res.joke });
    } catch (err) {
      await updateGameState({ aiMessage: 'Hata: ' + (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginTop: 20, padding: 16, border: '1px solid #ccc', borderRadius: 8 }}>
      <h3>Altyapı & Gemini Test Modülü</h3>
      {isHost ? (
        <button onClick={testGemini} disabled={busy} style={{ padding: '10px 16px', cursor: 'pointer' }}>
          {busy ? 'Gemini düşünüyor...' : 'Gemini’den Mesaj Getir'}
        </button>
      ) : (
        <p>Oda kurucusunun testi başlatması bekleniyor...</p>
      )}
      {aiMessage && (
        <p style={{ marginTop: 16, fontSize: 18, fontWeight: 'bold' }}>🤖 {aiMessage}</p>
      )}
    </div>
  );
}