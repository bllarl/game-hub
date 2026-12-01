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

function PoweredByBadge() {
  return (
    <div className="fixed bottom-3 right-4 z-40 flex items-center gap-1.5">
      <span className="px-2.5 py-1.5 rounded-full bg-white/90 dark:bg-[#18181b]/90 backdrop-blur-md border border-zinc-200 dark:border-zinc-800 shadow-sm text-[11px] font-mono font-extrabold text-zinc-600 dark:text-zinc-400">
        v{__APP_VERSION__}
      </span>
      <div className="px-3.5 py-1.5 rounded-full bg-white/90 dark:bg-[#18181b]/90 backdrop-blur-md border border-zinc-200 dark:border-zinc-800 shadow-sm text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
        Powered by{' '}
        <a
          href="https://github.com/bllarl/game-hub"
          target="_blank"
          rel="noopener noreferrer"
          className="font-extrabold text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          Bilal Aral
        </a>
      </div>
    </div>
  );
}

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
      <span key={theme} className="text-sm leading-none animate-theme-icon select-none">
        {isDark ? '☀️' : '🌙'}
      </span>
      <span className="hidden sm:inline">{isDark ? 'Aydınlık' : 'Karanlık'}</span>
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
    patchGameState,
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
      <div className="theme-transition min-h-screen bg-zinc-100 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 flex items-center justify-center p-4 pb-16">
        <div className="w-full max-w-md bg-white dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-7 space-y-6 shadow-xl dark:shadow-2xl animate-fade-in-up">
          <div className="flex justify-end">
            <ThemeToggleButton theme={theme} onToggle={handleToggleTheme} />
          </div>

          <div className="text-center space-y-2 -mt-2">
            <h1 className="text-3xl font-black tracking-tight text-zinc-900 dark:text-white">
              🎮 Game Hub
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Arkadaşlarınla anında odaya gir ve yarış
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-100 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200 text-sm animate-pop-in">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              Oyuncu Adın
            </label>
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="Örn: Bilal"
              className="w-full p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300/80 dark:border-zinc-700/80 text-zinc-900 dark:text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 transition"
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
            <span className="px-3 text-xs font-semibold text-zinc-500 uppercase">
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
              className="w-32 p-3.5 rounded-2xl bg-zinc-100 dark:bg-[#27272a] border border-zinc-300/80 dark:border-zinc-700/80 text-zinc-900 dark:text-white uppercase tracking-[0.25em] text-center font-mono font-extrabold placeholder-zinc-500 focus:outline-none focus:border-emerald-500 dark:focus:border-emerald-400 transition"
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
        <PoweredByBadge />
      </div>
    );
  }

  const isHost = room.hostId === uid;
  const players = Object.values(room.players || {});
  const activeGame = room.status === 'PLAYING' ? getGameById(room.gameId) : undefined;

  const gs = (room.gameState || {}) as {
    phase?: string;
    briefingPassed?: boolean;
    readyPlayers?: Record<string, boolean>;
  };
  const showBriefing = Boolean(
    room.status === 'PLAYING' && activeGame && !gs.phase && !gs.briefingPassed
  );
  const readyMap = gs.readyPlayers || {};
  const amIReady = Boolean(readyMap[uid]);
  const allReady = players.length > 0 && players.every((p) => Boolean(readyMap[p.uid]));

  function handleToggleReady() {
    if (!uid) return;
    patchGameState(`readyPlayers.${uid}`, !amIReady);
  }

  function handlePassBriefing() {
    if (!isHost || !allReady) return;
    updateGameState({
      briefingPassed: true,
    });
  }

  return (
    <div className="theme-transition min-h-screen bg-zinc-100 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100 p-4 sm:p-6 pb-16 flex justify-center">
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

        {/* --- 2A. EKRAN: OYUN BİLGİLENDİRME & HAZIR ONAYI --- */}
        {showBriefing && activeGame ? (
          <main className="bg-white dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-6 sm:p-7 space-y-6 shadow-xl dark:shadow-2xl animate-fade-in-up">
            <div className="space-y-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Nasıl Oynanır?
              </span>
              <h2 className="text-2xl font-black text-zinc-900 dark:text-white">
                {activeGame.name}
              </h2>
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                {activeGame.description}
              </p>
            </div>

            {activeGame.howToPlay && activeGame.howToPlay.length > 0 && (
              <ul className="space-y-2.5 p-4 rounded-2xl bg-zinc-100 dark:bg-[#27272a]/70 border border-zinc-200 dark:border-zinc-700/80">
                {activeGame.howToPlay.map((line, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200"
                  >
                    <span className="w-5 h-5 rounded-full bg-indigo-600 dark:bg-indigo-500 text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-3">
              <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Hazır Durumu ({players.filter((p) => readyMap[p.uid]).length} / {players.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {players.map((p) => {
                  const isReady = Boolean(readyMap[p.uid]);
                  return (
                    <span
                      key={p.uid}
                      className={`text-xs font-bold px-3.5 py-1.5 rounded-full border transition ${
                        isReady
                          ? 'bg-emerald-100 dark:bg-emerald-500/20 border-emerald-400 text-emerald-800 dark:text-emerald-300'
                          : 'bg-zinc-100 dark:bg-[#27272a] border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {isReady ? '✓ Hazır' : '⏳ Bekleniyor'} • {p.name}
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap justify-between items-center gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                onClick={handleToggleReady}
                className={`px-6 py-3 rounded-full font-extrabold text-sm bento-press transition ${
                  amIReady
                    ? 'bg-zinc-200 dark:bg-zinc-700 text-zinc-900 dark:text-white shadow-[0_4px_0_#a1a1aa] dark:shadow-[0_4px_0_#27272a]'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-[0_4px_0_#065f46]'
                }`}
              >
                {amIReady ? '✓ Hazırım (İptal Et)' : 'Hazırım!'}
              </button>

              {isHost && (
                <button
                  onClick={handlePassBriefing}
                  disabled={!allReady}
                  className="px-6 py-3 rounded-full bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold text-sm shadow-[0_4px_0_#312e81] bento-press transition"
                >
                  {allReady ? 'Oyunu Başlat →' : 'Herkesin Hazır Olması Bekleniyor...'}
                </button>
              )}
            </div>
          </main>
        ) : room.status === 'PLAYING' && activeGame ? (
          /* --- 2B. EKRAN: AKTİF OYUN --- */
          <main className="bg-white dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-7 shadow-xl dark:shadow-2xl animate-fade-in-up">
            <activeGame.component
              room={room}
              uid={uid}
              isHost={isHost}
              updateGameState={updateGameState}
              patchGameState={patchGameState}
              updateRoomStatus={updateRoomStatus}
            />
          </main>
        ) : (
          /* --- 3. EKRAN: LOBİ & OYUN SEÇİMİ --- */
          <main className="space-y-5 animate-fade-in-up">
            <section className="bg-white dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-6 space-y-3.5 shadow-md dark:shadow-xl">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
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
                        <span className="text-[11px] font-bold bg-amber-500/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full">
                          👑 Host
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="bg-white dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800/90 rounded-3xl p-5 sm:p-6 space-y-4 shadow-md dark:shadow-xl">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div>
                  <h2 className="text-xl font-extrabold text-zinc-900 dark:text-white">
                    Oyun Seç
                  </h2>
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Modu seç, kuralları gör ve herkes hazır olunca başla
                  </p>
                </div>
                {!isHost && (
                  <span className="text-xs px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 animate-pulse">
                    Host'un oyun seçmesi bekleniyor...
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                        <p className="text-xs text-zinc-700 dark:text-zinc-300/90 leading-relaxed">
                          {game.description}
                        </p>
                      </div>

                      {isHost && (
                        <button
                          onClick={() => startGame(game.id)}
                          disabled={!canStart}
                          className={`w-full py-2.5 px-4 rounded-full font-extrabold text-xs tracking-wide transition bento-press disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none ${themeStyle.btn}`}
                        >
                          {!canStart ? `En az ${game.minPlayers} kişi gerekli` : 'Oyunu Seç →'}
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
      <PoweredByBadge />
    </div>
  );
}