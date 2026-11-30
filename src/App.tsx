import { useState } from 'react';
import { useRoom } from './core/useRoom';
import { GAME_REGISTRY, getGameById } from './games/registry';

export default function App() {
  const {
    room,
    uid,
    error,
    loading,
    createRoom,
    joinRoom,
    leaveRoom,
    startGame,
    updateGameState,
    updateRoomStatus,
  } = useRoom();

  const [playerName, setPlayerName] = useState('');
  const [joinCode, setJoinCode] = useState('');

  // --- 1. EKRAN: GİRİŞ (ODA KUR / KATIL) ---
  if (!room || !uid) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6 shadow-xl">
          <div className="text-center space-y-1">
            <h1 className="text-3xl font-extrabold tracking-tight text-white">🎮 Game Hub</h1>
            <p className="text-sm text-slate-400">Arkadaşlarınla anında oyna</p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-500/20 border border-red-500/40 text-red-200 text-sm">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <label className="block text-sm font-medium text-slate-300">Adın</label>
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Örn: Bilal"
              className="w-full p-3 rounded-xl bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <button
            onClick={() => createRoom(playerName)}
            disabled={loading || !playerName.trim()}
            className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 font-semibold text-white transition"
          >
            {loading ? 'Hazırlanıyor...' : 'Yeni Oda Kur'}
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-800" />
            <span className="px-3 text-xs text-slate-500 uppercase">veya</span>
            <div className="flex-grow border-t border-slate-800" />
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Oda Kodu (4 Hane)"
              maxLength={4}
              className="flex-1 p-3 rounded-xl bg-slate-800 border border-slate-700 text-white uppercase tracking-widest text-center font-bold focus:outline-none focus:border-indigo-500"
            />
            <button
              onClick={() => joinRoom(joinCode, playerName)}
              disabled={loading || !playerName.trim() || joinCode.trim().length < 4}
              className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-semibold text-white transition"
            >
              Katıl
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isHost = room.hostId === uid;
  const players = Object.values(room.players || {});
  const activeGame = room.status === 'PLAYING' ? getGameById(room.gameId) : undefined;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 flex justify-center">
      <div className="w-full max-w-2xl space-y-5">
        {/* ÜST BAR */}
        <header className="flex justify-between items-center bg-slate-900 border border-slate-800 rounded-2xl px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400 uppercase">Oda Kodu</span>
            <span className="text-lg font-mono font-bold tracking-widest text-indigo-400 bg-indigo-500/10 px-3 py-1 rounded-lg">
              {room.roomCode}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {isHost && room.status === 'PLAYING' && (
              <button
                onClick={() => updateRoomStatus('LOBBY')}
                className="text-xs sm:text-sm px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition"
              >
                ← Lobiye Dön
              </button>
            )}
            <button
              onClick={leaveRoom}
              className="text-sm text-slate-400 hover:text-red-400 transition"
            >
              Odadan Çık
            </button>
          </div>
        </header>

        {/* --- 2. EKRAN: AKTİF OYUN --- */}
        {room.status === 'PLAYING' && activeGame ? (
          <main className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
            <activeGame.component
              room={room}
              uid={uid}
              isHost={isHost}
              updateGameState={updateGameState}
              updateRoomStatus={updateRoomStatus}
            />
          </main>
        ) : (
          /* --- 3. EKRAN: LOBİ & OYUN SEÇİMİ --- */
          <main className="space-y-5">
            {/* Oyuncular */}
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">
                Oyuncular ({players.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                {players.map((p) => (
                  <div
                    key={p.uid}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-sm font-medium text-white flex items-center gap-2"
                  >
                    <span>{p.name}</span>
                    {p.uid === room.hostId && (
                      <span className="text-xs bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded">
                        Host
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Oyun Listesi */}
            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-lg font-bold text-white">Oyun Seç</h2>
                {!isHost && (
                  <span className="text-xs text-slate-400">
                    Oda kurucusunun oyunu başlatması bekleniyor...
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3">
                {GAME_REGISTRY.map((game) => (
                  <div
                    key={game.id}
                    className="p-4 rounded-xl bg-slate-800/70 border border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <h3 className="font-bold text-white">{game.name}</h3>
                      <p className="text-sm text-slate-400">{game.description}</p>
                    </div>
                    {isHost && (
                      <button
                        onClick={() => startGame(game.id)}
                        disabled={players.length < game.minPlayers}
                        className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm shrink-0 transition"
                      >
                        {players.length < game.minPlayers
                          ? `En az ${game.minPlayers} kişi gerekli`
                          : 'Başlat'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </main>
        )}
      </div>
    </div>
  );
}