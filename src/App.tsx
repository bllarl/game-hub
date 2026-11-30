import { useState } from 'react';
import { useRoom } from './core/useRoom';
import { GAME_REGISTRY, getGameById } from './games/registry';

const GAME_CARD_THEMES = [
  {
    badge: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30',
    glow: 'hover:border-indigo-400/60',
    btn: 'bg-indigo-500 hover:bg-indigo-400 text-white shadow-[0_4px_0_#312e81]',
    accentText: 'text-indigo-300',
  },
  {
    badge: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30',
    glow: 'hover:border-emerald-400/60',
    btn: 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-[0_4px_0_#065f46]',
    accentText: 'text-emerald-300',
  },
  {
    badge: 'bg-amber-500/20 text-amber-200 border-amber-400/30',
    glow: 'hover:border-amber-400/60',
    btn: 'bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-[0_4px_0_#9a3412]',
    accentText: 'text-amber-300',
  },
];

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
  const [copied, setCopied] = useState(false);

  function handleCopyCode(code: string) {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  // --- 1. EKRAN: GİRİŞ (ODA KUR / KATIL) ---
  if (!room || !uid) {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#18181b] border border-zinc-800/90 rounded-3xl p-7 space-y-6 shadow-2xl animate-fade-in-up">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-xs font-semibold tracking-wide">
              <span>MATERIAL BENTO</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <h1 className="text-3xl font-black tracking-tight text-white">🎮 Game Hub</h1>
            <p className="text-sm text-zinc-400">Arkadaşlarınla anında odaya gir ve yarış</p>
          </div>

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-sm animate-pop-in">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Oyuncu Adın
            </label>
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Örn: Bilal"
              className="w-full p-3.5 rounded-2xl bg-[#27272a] border border-zinc-700/80 text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 transition"
            />
          </div>

          <button
            onClick={() => createRoom(playerName)}
            disabled={loading || !playerName.trim()}
            className="w-full py-3.5 rounded-full bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-white shadow-[0_4px_0_#312e81] bento-press transition"
          >
            {loading ? 'Oda Hazırlanıyor...' : 'Yeni Oda Kur'}
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-zinc-800" />
            <span className="px-3 text-xs font-semibold text-zinc-500 uppercase">veya odaya katıl</span>
            <div className="flex-grow border-t border-zinc-800" />
          </div>

          <div className="flex gap-2.5">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="KOD"
              maxLength={4}
              className="w-32 p-3.5 rounded-2xl bg-[#27272a] border border-zinc-700/80 text-white uppercase tracking-[0.25em] text-center font-mono font-extrabold placeholder-zinc-500 focus:outline-none focus:border-emerald-400 transition"
            />
            <button
              onClick={() => joinRoom(joinCode, playerName)}
              disabled={loading || !playerName.trim() || joinCode.trim().length < 4}
              className="flex-1 py-3.5 px-5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-zinc-950 shadow-[0_4px_0_#065f46] bento-press transition"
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
    <div className="min-h-screen bg-[#09090b] text-zinc-100 p-4 sm:p-6 flex justify-center">
      <div className="w-full max-w-3xl space-y-5">
        {/* ÜST BAR (MATERIAL 3 PILL HEADER) */}
        <header className="flex flex-wrap justify-between items-center gap-3 bg-[#18181b] border border-zinc-800/90 rounded-full px-5 py-2.5 shadow-lg">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 hidden sm:inline">
              Oda Kodu
            </span>
            <button
              type="button"
              onClick={() => handleCopyCode(room.roomCode)}
              title="Kodu kopyala"
              className="inline-flex items-center gap-2 text-base font-mono font-extrabold tracking-widest text-indigo-300 bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/30 px-3.5 py-1 rounded-full transition"
            >
              <span>{room.roomCode}</span>
              <span className="text-xs font-sans font-semibold text-indigo-200">
                {copied ? '✓ Kopyalandı' : '📋'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {isHost && room.status === 'PLAYING' && (
              <button
                onClick={() => updateRoomStatus('LOBBY')}
                className="text-xs sm:text-sm px-4 py-1.5 rounded-full bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-semibold transition"
              >
                ← Lobiye Dön
              </button>
            )}
            <button
              onClick={leaveRoom}
              className="text-xs sm:text-sm px-4 py-1.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-semibold transition"
            >
              Odadan Çık
            </button>
          </div>
        </header>

        {/* --- 2. EKRAN: AKTİF OYUN --- */}
        {room.status === 'PLAYING' && activeGame ? (
          <main className="bg-[#18181b] border border-zinc-800/90 rounded-3xl p-5 sm:p-7 shadow-2xl animate-fade-in-up">
            <activeGame.component
              room={room}
              uid={uid}
              isHost={isHost}
              updateGameState={updateGameState}
              updateRoomStatus={updateRoomStatus}
            />
          </main>
        ) : (
          /* --- 3. EKRAN: LOBİ & BENTO OYUN SEÇİMİ --- */
          <main className="space-y-5 animate-fade-in-up">
            {/* Oyuncular */}
            <section className="bg-[#18181b] border border-zinc-800/90 rounded-3xl p-5 sm:p-6 space-y-3.5 shadow-xl">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
                  Odadaki Oyuncular ({players.length})
                </h2>
                <span className="text-xs text-emerald-400 font-medium">● Canlı Bağlı</span>
              </div>

              <div className="flex flex-wrap gap-2.5">
                {players.map((p) => {
                  const isMe = p.uid === uid;
                  const initial = (p.name?.trim()?.[0] || '?').toUpperCase();
                  return (
                    <div
                      key={p.uid}
                      className={`pl-1.5 pr-3.5 py-1.5 rounded-full border text-sm font-semibold flex items-center gap-2 transition ${
                        isMe
                          ? 'bg-indigo-500/15 border-indigo-400/40 text-white'
                          : 'bg-[#27272a] border-zinc-700/80 text-zinc-200'
                      }`}
                    >
                      <span className="w-7 h-7 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-xs font-extrabold text-indigo-300">
                        {initial}
                      </span>
                      <span>{p.name}</span>
                      {p.uid === room.hostId && (
                        <span className="text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30 px-2 py-0.5 rounded-full">
                          👑 Host
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Bento Oyun Kartları */}
            <section className="bg-[#18181b] border border-zinc-800/90 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xl">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <h2 className="text-xl font-extrabold text-white">Oyun Seç</h2>
                  <p className="text-xs text-zinc-400">Modu seç ve arkadaşlarınla hemen başla</p>
                </div>
                {!isHost && (
                  <span className="text-xs px-3 py-1.5 rounded-full bg-zinc-800 text-zinc-300 animate-pulse">
                    Host'un oyun başlatması bekleniyor...
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {GAME_REGISTRY.map((game, index) => {
                  const theme = GAME_CARD_THEMES[index % GAME_CARD_THEMES.length];
                  const canStart = players.length >= game.minPlayers;

                  return (
                    <div
                      key={game.id}
                      className={`group rounded-3xl bg-[#27272a]/80 border border-zinc-700/70 ${theme.glow} p-5 flex flex-col justify-between gap-4 transition duration-200`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${theme.badge}`}
                          >
                            Min. {game.minPlayers} Oyuncu
                          </span>
                        </div>
                        <h3 className="text-lg font-extrabold text-white tracking-tight">
                          {game.name}
                        </h3>
                        <p className="text-xs text-zinc-300/90 leading-relaxed">
                          {game.description}
                        </p>
                      </div>

                      {isHost && (
                        <button
                          onClick={() => startGame(game.id)}
                          disabled={!canStart}
                          className={`w-full py-2.5 px-4 rounded-full font-extrabold text-xs tracking-wide transition bento-press disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none ${theme.btn}`}
                        >
                          {!canStart ? `En az ${game.minPlayers} kişi gerekli` : 'Oyunu Başlat →'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </main>
        )}
      </div>
    </div>
  );
}