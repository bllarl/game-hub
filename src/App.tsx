import { useEffect, useState } from 'react';
import { applyTheme, getInitialTheme, type ThemeMode } from './core/theme';
import { useRoom } from './core/useRoom';
import { GAME_REGISTRY, getGameById } from './games/registry';

const GAME_CARD_THEMES = [
  {
    badge: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border-indigo-400/40',
    glow: 'hover:border-indigo-400/70',
    btn: 'bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 text-white shadow-[0_4px_0_#312e81]',
  },
  {
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 border-emerald-400/40',
    glow: 'hover:border-emerald-400/70',
    btn: 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-[0_4px_0_#065f46]',
  },
  {
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-200 border-amber-400/40',
    glow: 'hover:border-amber-400/70',
    btn: 'bg-amber-500 hover:bg-amber-400 text-zinc-950 shadow-[0_4px_0_#9a3412]',
  },
  {
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-200 border-sky-400/40',
    glow: 'hover:border-sky-400/70',
    btn: 'bg-sky-500 hover:bg-sky-400 text-zinc-950 shadow-[0_4px_0_#0369a1]',
  },
  {
    badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-200 border-violet-400/40',
    glow: 'hover:border-violet-400/70',
    btn: 'bg-violet-600 hover:bg-violet-500 dark:bg-violet-500 dark:hover:bg-violet-400 text-white shadow-[0_4px_0_#4c1d95]',
  },
];

function ThemeToggleButton({
  theme,
  onToggle,
}: {
  theme: ThemeMode;
  onToggle: () => void;
}) {
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'Aydınlık temaya geç' : 'Karanlık temaya geç'}
      title={isDark ? 'Aydınlık Tema' : 'Karanlık Tema'}
      className="group relative inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-zinc-100 dark:bg-[#27272a] hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300/90 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-100 text-xs font-bold shadow-sm bento-press cursor-pointer"
    >
      <span
        key={theme}
        className="text-sm leading-none animate-theme-icon select-none"
      >
        {isDark ? '☀️' : '🌙'}
      </span>
      <span className="hidden sm:inline">
        {isDark ? 'Aydınlık' : 'Karanlık'}
      </span>
    </button>
  );
}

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

  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [playerName, setPlayerName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  function handleToggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  function handleCopyCode(code: string) {
    navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  // --- 1. EKRAN: GİRİŞ (ODA KUR / KATIL) ---
  if (!room || !uid) {
    return (
      <div className="theme-transition min-h-screen bg-zinc-100 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-7 space-y-6 shadow-xl dark:shadow-2xl animate-fade-in-up">
          <div className="flex justify-end">
            <ThemeToggleButton theme={theme} onToggle={handleToggleTheme} />
          </div>

          <div className="text-center space-y-2 -mt-2">
            <h1 className="text-3xl font-black tracking-tight text-zinc-900 dark:text-white">
              🎮 Game Hub
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Arkadaşlarınla anında odaya gir ve yarış
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-200 text-sm animate-pop-in">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Oyuncu Adın
            </label>
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Örn: Bilal"
              className="w-full p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300/80 dark:border-zinc-700/80 text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 transition"
            />
          </div>

          <button
            onClick={() => createRoom(playerName)}
            disabled={loading || !playerName.trim()}
            className="w-full py-3.5 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-white shadow-[0_4px_0_#312e81] bento-press transition"
          >
            {loading ? 'Oda Hazırlanıyor...' : 'Yeni Oda Kur'}
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
            <span className="px-3 text-xs font-semibold text-zinc-400 dark:text-zinc-500 uppercase">
              veya odaya katıl
            </span>
            <div className="flex-grow border-t border-zinc-200 dark:border-zinc-800" />
          </div>

          <div className="flex gap-2.5">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="KOD"
              maxLength={4}
              className="w-32 p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300/80 dark:border-zinc-700/80 text-zinc-900 dark:text-white uppercase tracking-[0.25em] text-center font-mono font-extrabold placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400 transition"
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
    <div className="theme-transition min-h-screen bg-zinc-100 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 p-4 sm:p-6 flex justify-center">
      <div className="w-full max-w-3xl space-y-5">
        {/* ÜST MENÜ */}
        <header className="flex flex-wrap justify-between items-center gap-3 bg-white dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800/90 rounded-full px-5 py-2.5 shadow-md dark:shadow-lg">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 hidden sm:inline">
              Oda Kodu
            </span>
            <button
              type="button"
              onClick={() => handleCopyCode(room.roomCode)}
              title="Kodu kopyala"
              className="inline-flex items-center gap-2 text-base font-mono font-extrabold tracking-widest text-indigo-700 dark:text-indigo-300 bg-indigo-500/10 dark:bg-indigo-500/15 hover:bg-indigo-500/20 border border-indigo-500/30 dark:border-indigo-400/30 px-3.5 py-1 rounded-full transition"
            >
              <span>{room.roomCode}</span>
              <span className="text-xs font-sans font-semibold text-indigo-600 dark:text-indigo-200">
                {copied ? '✓ Kopyalandı' : '📋'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggleButton theme={theme} onToggle={handleToggleTheme} />

            {isHost && room.status === 'PLAYING' && (
              <button
                onClick={() => updateRoomStatus('LOBBY')}
                className="text-xs sm:text-sm px-4 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-300/80 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 font-semibold transition"
              >
                ← Lobiye Dön
              </button>
            )}
            <button
              onClick={leaveRoom}
              className="text-xs sm:text-sm px-4 py-1.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-600 dark:text-rose-300 font-semibold transition"
            >
              Odadan Çık
            </button>
          </div>
        </header>

        {/* --- 2. EKRAN: AKTİF OYUN --- */}
        {room.status === 'PLAYING' && activeGame ? (
          <main className="bg-white dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-7 shadow-xl dark:shadow-2xl animate-fade-in-up">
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
          <main className="space-y-5 animate-fade-in-up">
            {/* Oyuncular */}
            <section className="bg-white dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-6 space-y-3.5 shadow-md dark:shadow-xl">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
                  Odadaki Oyuncular ({players.length})
                </h2>
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  ● Canlı Bağlı
                </span>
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
                          ? 'bg-indigo-500/10 dark:bg-indigo-500/15 border-indigo-500/40 text-zinc-900 dark:text-white'
                          : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-200 dark:border-zinc-700/80 text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      <span className="w-7 h-7 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-xs font-extrabold text-indigo-600 dark:text-indigo-300">
                        {initial}
                      </span>
                      <span>{p.name}</span>
                      {p.uid === room.hostId && (
                        <span className="text-[11px] font-bold bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full">
                          👑 Host
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Oyun Kartları */}
            <section className="bg-white dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-6 space-y-4 shadow-md dark:shadow-xl">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white">
                    Oyun Seç
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Modu seç ve arkadaşlarınla hemen başla
                  </p>
                </div>
                {!isHost && (
                  <span className="text-xs px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 animate-pulse">
                    Host'un oyun başlatması bekleniyor...
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {GAME_REGISTRY.map((game, index) => {
                  const themeStyle = GAME_CARD_THEMES[index % GAME_CARD_THEMES.length];
                  const canStart = players.length >= game.minPlayers;

                  return (
                    <div
                      key={game.id}
                      className={`group rounded-3xl bg-zinc-50 dark:bg-[#27272a]/80 border border-zinc-200/90 dark:border-zinc-700/70 ${themeStyle.glow} p-5 flex flex-col justify-between gap-4 transition duration-200`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${themeStyle.badge}`}
                          >
                            Min. {game.minPlayers} Oyuncu
                          </span>
                        </div>
                        <h3 className="text-lg font-extrabold text-zinc-900 dark:text-white tracking-tight">
                          {game.name}
                        </h3>
                        <p className="text-xs text-zinc-600 dark:text-zinc-300/90 leading-relaxed">
                          {game.description}
                        </p>
                      </div>

                      {isHost && (
                        <button
                          onClick={() => startGame(game.id)}
                          disabled={!canStart}
                          className={`w-full py-2.5 px-4 rounded-full font-extrabold text-xs tracking-wide transition bento-press disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none ${themeStyle.btn}`}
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