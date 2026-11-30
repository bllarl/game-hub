import { useState } from 'react';
import { useRoom } from './core/useRoom';
import { getGameById, GAMES } from './games/registry';

export default function App() {
  const { room, uid, error, loading, createRoom, joinRoom, leaveRoom, startGame, updateGameState } = useRoom();
  const [name, setName] = useState('');
  const [codeInput, setCodeInput] = useState('');

if (room && uid) {
  const players = Object.values(room.players);
  const isHost = room.hostId === uid;
  const activeGame = getGameById(room.gameId);

  return (
    <div style={{ maxWidth: 480, margin: '40px auto', fontFamily: 'sans-serif', padding: 16 }}>
      <h2>Oda Kodu: {room.roomCode}</h2>
      <p>Oyuncular: {players.map((p) => p.name + (p.uid === room.hostId ? ' 👑' : '')).join(', ')}</p>

      {room.status === 'LOBBY' && isHost && (
        <div style={{ marginTop: 20 }}>
          <h3>Oyun Seç ve Başlat</h3>
          {GAMES.map((game) => (
            <button
              key={game.id}
              onClick={() => startGame(game.id)}
              style={{ display: 'block', width: '100%', padding: 12, marginBottom: 8, cursor: 'pointer' }}
            >
              ▶ {game.name}
            </button>
          ))}
        </div>
      )}

      {room.status === 'LOBBY' && !isHost && (
        <p style={{ marginTop: 20 }}>Oda kurucusunun oyunu başlatması bekleniyor...</p>
      )}

      {room.status === 'PLAYING' && activeGame && (
        <activeGame.component
          room={room}
          uid={uid}
          isHost={isHost}
          updateGameState={updateGameState}
        />
      )}

      <button onClick={leaveRoom} style={{ marginTop: 24, padding: '8px 16px' }}>
        Odadan Çık
      </button>
    </div>
  );
}
  return (
    <div style={{ maxWidth: 400, margin: '40px auto', fontFamily: 'sans-serif', padding: 16 }}>
      <h1>Game Hub</h1>

      <input
        type="text"
        placeholder="Takma adın"
        value={name}
        onChange={(e) => setName(e.target.value)}
        style={{ width: '100%', padding: 10, marginBottom: 12, boxSizing: 'border-box' }}
      />

      <button
        disabled={!name.trim() || loading}
        onClick={() => createRoom(name)}
        style={{ width: '100%', padding: 10, marginBottom: 20, cursor: 'pointer' }}
      >
        Yeni Oda Kur
      </button>

      <hr />

      <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
        <input
          type="text"
          placeholder="4 Haneli Oda Kodu"
          maxLength={4}
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
          style={{ flex: 1, padding: 10 }}
        />
        <button
          disabled={!name.trim() || codeInput.length !== 4 || loading}
          onClick={() => joinRoom(codeInput, name)}
          style={{ padding: '10px 16px', cursor: 'pointer' }}
        >
          Katıl
        </button>
      </div>

      {error && <p style={{ color: 'red', marginTop: 12 }}>{error}</p>}
    </div>
  );
}