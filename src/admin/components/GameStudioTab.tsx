import { useMemo, useState } from 'react';
import {
  buildDefaultGameConfig,
  GAME_PARAM_SCHEMAS,
  type ConfigParamDef,
  type GameConfigOverride,
  type GameStatus,
  type GlobalAppConfig,
} from '../../core/configSchema';
import type { GameCategory, GamePace } from '../../core/types';

interface GameStudioTabProps {
  draft: GlobalAppConfig;
  onChangeGame: (gameId: string, updater: (prev: GameConfigOverride) => GameConfigOverride) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type EditorSubTab = 'showcase' | 'rules' | 'mechanics';

const STATUS_META: Record<
  GameStatus,
  { label: string; short: string; pill: string; activeBtn: string }
> = {
  active: {
    label: 'Aktif',
    short: 'Aktif',
    pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    activeBtn: 'bg-emerald-500 text-zinc-950 border-emerald-500 shadow-xs',
  },
  maintenance: {
    label: 'Bakımda',
    short: 'Bakım',
    pill: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
    activeBtn: 'bg-amber-400 text-zinc-950 border-amber-400 shadow-xs',
  },
  hidden: {
    label: 'Gizli',
    short: 'Gizli',
    pill: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 border-zinc-400/35',
    activeBtn: 'bg-zinc-700 dark:bg-zinc-200 text-white dark:text-zinc-950 border-zinc-700 dark:border-zinc-200 shadow-xs',
  },
};

export function GameStudioTab({ draft, onChangeGame, onNotify }: GameStudioTabProps) {
  const gameEntries = useMemo(
    () =>
      Object.entries(draft.games).sort(
        ([, a], [, b]) => a.sortOrder - b.sortOrder || a.addedOrder - b.addedOrder
      ),
    [draft.games]
  );

  const [selectedId, setSelectedId] = useState<string>(() => gameEntries[0]?.[0] || 'everything-quiz');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | GameCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | GameStatus>('all');
  const [subTab, setSubTab] = useState<EditorSubTab>('showcase');
  const [newRuleText, setNewRuleText] = useState('');

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('tr-TR');
    return gameEntries.filter(([id, g]) => {
      if (catFilter !== 'all' && g.category !== catFilter) return false;
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (!q) return true;
      return (
        g.name.toLocaleLowerCase('tr-TR').includes(q) ||
        g.tagLabel.toLocaleLowerCase('tr-TR').includes(q) ||
        id.toLowerCase().includes(q)
      );
    });
  }, [gameEntries, search, catFilter, statusFilter]);

  const activeGameId = draft.games[selectedId] ? selectedId : gameEntries[0]?.[0];
  const activeGame = activeGameId ? draft.games[activeGameId] : undefined;
  const paramDefs: ConfigParamDef[] = activeGameId ? GAME_PARAM_SCHEMAS[activeGameId] || [] : [];
  const categories = Object.values(draft.categories).sort((a, b) => a.sortOrder - b.sortOrder);

  function updateField<K extends keyof GameConfigOverride>(
    gameId: string,
    key: K,
    value: GameConfigOverride[K]
  ) {
    onChangeGame(gameId, (prev) => ({ ...prev, [key]: value }));
  }

  function updateParam(gameId: string, paramKey: string, value: number | boolean | string) {
    onChangeGame(gameId, (prev) => ({
      ...prev,
      params: {
        ...prev.params,
        [paramKey]: value,
      },
    }));
  }

  function handleResetGame(gameId: string) {
    const defaults = buildDefaultGameConfig(gameId);
    onChangeGame(gameId, () => defaults);
    onNotify(`${defaults.name} varsayılan ayarlarına döndürüldü (taslakta).`, 'info');
  }

  function handleAddRule(gameId: string) {
    const trimmed = newRuleText.trim();
    if (!trimmed) return;
    onChangeGame(gameId, (prev) => ({
      ...prev,
      howToPlay: [...prev.howToPlay, trimmed.slice(0, 260)],
    }));
    setNewRuleText('');
  }

  function handleUpdateRule(gameId: string, index: number, text: string) {
    onChangeGame(gameId, (prev) => {
      const next = [...prev.howToPlay];
      next[index] = text;
      return { ...prev, howToPlay: next };
    });
  }

  function handleMoveRule(gameId: string, index: number, dir: -1 | 1) {
    onChangeGame(gameId, (prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.howToPlay.length) return prev;
      const next = [...prev.howToPlay];
      [next[index], next[target]] = [next[target], next[index]];
      return { ...prev, howToPlay: next };
    });
  }

  function handleRemoveRule(gameId: string, index: number) {
    onChangeGame(gameId, (prev) => ({
      ...prev,
      howToPlay: prev.howToPlay.filter((_, i) => i !== index),
    }));
  }

  return (
    <div className="space-y-4">
      {/* Üst Filtre Çubuğu */}
      <div className="p-3.5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1 min-w-0">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 text-sm">
            🔎
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Oyun adı, etiket veya ID ara..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:border-indigo-500 transition"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as 'all' | GameCategory)}
            className="px-3 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="all">Tüm Kategoriler</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.label}
              </option>
            ))}
          </select>

          <div className="inline-flex p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            {(['all', 'active', 'maintenance', 'hidden'] as const).map((st) => {
              const active = statusFilter === st;
              const label =
                st === 'all' ? 'Tümü' : STATUS_META[st].short;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Ana 2 Sütunlu Stüdyo Alanı */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Sol: Kompakt Oyun Kartları */}
        <div className="xl:col-span-5 space-y-2.5">
          {filteredEntries.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 text-center text-sm text-zinc-500">
              Filtreye uyan oyun bulunamadı.
            </div>
          ) : (
            filteredEntries.map(([id, game]) => {
              const isSelected = id === activeGameId;
              const cat = draft.categories[game.category];
              return (
                <div
                  key={id}
                  onClick={() => setSelectedId(id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(id);
                    }
                  }}
                  className={`p-3.5 rounded-2xl border transition cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-50/70 dark:bg-indigo-500/10 border-indigo-500/70 shadow-sm ring-1 ring-indigo-500/25'
                      : 'bg-white dark:bg-[#141418] border-zinc-200/90 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-xl shrink-0">
                        {game.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-extrabold text-sm text-zinc-900 dark:text-white truncate">
                            {game.name}
                          </span>
                          <span className="text-[10px] font-mono font-bold text-zinc-400 shrink-0">
                            #{game.sortOrder}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          <span>
                            {cat?.icon} {cat?.label}
                          </span>
                          <span>•</span>
                          <span>
                            👥 {game.minPlayers}–{game.maxPlayers}
                          </span>
                          {game.marathonEligible && (
                            <>
                              <span>•</span>
                              <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                🏆 Maraton
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Hızlı Durum Seçici */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0"
                    >
                      {(['active', 'maintenance', 'hidden'] as GameStatus[]).map((st) => {
                        const isCur = game.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => updateField(id, 'status', st)}
                            className={`px-2 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
                              isCur
                                ? STATUS_META[st].activeBtn
                                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                            }`}
                          >
                            {STATUS_META[st].short}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Sağ: Zengin 3 Alt Sekmeli Oyun Editörü */}
        {activeGameId && activeGame && (
          <div className="xl:col-span-7 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 overflow-hidden shadow-sm">
            {/* Editör Başlığı */}
            <div className="p-4 sm:p-5 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-12 h-12 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-2xl shadow-xs shrink-0">
                  {activeGame.icon}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-lg font-black text-zinc-900 dark:text-white truncate">
                      {activeGame.name}
                    </h3>
                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${STATUS_META[activeGame.status].pill}`}
                    >
                      {STATUS_META[activeGame.status].label}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                    ID: {activeGameId} • Eklenme Sırası: #{activeGame.addedOrder}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleResetGame(activeGameId)}
                className="px-3 py-1.5 rounded-xl bg-zinc-200/80 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 transition cursor-pointer shrink-0"
              >
                ↺ Varsayılana Sıfırla
              </button>
            </div>

            {/* 3 Alt Sekme */}
            <div className="px-4 sm:px-5 pt-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-1 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'showcase', label: '🎨 Vitrin & Durum' },
                  { id: 'rules', label: `📜 Kurallar (${activeGame.howToPlay.length})` },
                  { id: 'mechanics', label: `🎛️ Mekanik & Sayılar (${paramDefs.length})` },
                ] as const
              ).map((t) => {
                const active = subTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSubTab(t.id)}
                    className={`px-3.5 py-2.5 text-xs font-extrabold border-b-2 whitespace-nowrap transition cursor-pointer ${
                      active
                        ? 'border-indigo-600 dark:border-indigo-400 text-indigo-600 dark:text-indigo-300'
                        : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Alt Sekme İçeriği */}
            <div className="p-4 sm:p-5 space-y-5">
              {subTab === 'showcase' && (
                <div className="space-y-4">
                  {/* Durum & Bakım Mesajı */}
                  <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-3">
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Yayın Durumu
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['active', 'maintenance', 'hidden'] as GameStatus[]).map((st) => {
                        const isCur = activeGame.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => updateField(activeGameId, 'status', st)}
                            className={`py-2 px-3 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                              isCur
                                ? STATUS_META[st].activeBtn
                                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
                            }`}
                          >
                            {st === 'active'
                              ? '✅ Aktif'
                              : st === 'maintenance'
                              ? '🛠️ Bakımda'
                              : '🙈 Gizli'}
                          </button>
                        );
                      })}
                    </div>

                    {activeGame.status === 'maintenance' && (
                      <div className="space-y-1.5 pt-1">
                        <label className="block text-[11px] font-bold text-amber-700 dark:text-amber-300">
                          Bakım Mesajı (Oyunculara Gösterilir)
                        </label>
                        <input
                          type="text"
                          maxLength={200}
                          value={activeGame.maintenanceMessage}
                          onChange={(e) =>
                            updateField(activeGameId, 'maintenanceMessage', e.target.value)
                          }
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-amber-400/60 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    )}
                  </div>

                  {/* Kimlik Alanları */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        İkon
                      </label>
                      <input
                        type="text"
                        maxLength={8}
                        value={activeGame.icon}
                        onChange={(e) => updateField(activeGameId, 'icon', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-center text-lg focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-6 space-y-1">
                      <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        Oyun Adı
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={activeGame.name}
                        onChange={(e) => updateField(activeGameId, 'name', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="sm:col-span-4 space-y-1">
                      <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        Vitrin Etiketi
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={activeGame.tagLabel}
                        onChange={(e) => updateField(activeGameId, 'tagLabel', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                      Kısa Açıklama
                    </label>
                    <textarea
                      rows={2}
                      maxLength={240}
                      value={activeGame.description}
                      onChange={(e) => updateField(activeGameId, 'description', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500 resize-none"
                    />
                  </div>

                  {/* Kategori, Tempo, Sıralama, Kişi Sayısı */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        Kategori
                      </label>
                      <select
                        value={activeGame.category}
                        onChange={(e) =>
                          updateField(activeGameId, 'category', e.target.value as GameCategory)
                        }
                        className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.icon} {c.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        Oyun Temposu
                      </label>
                      <select
                        value={activeGame.pace}
                        onChange={(e) =>
                          updateField(activeGameId, 'pace', e.target.value as GamePace)
                        }
                        className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      >
                        <option value="quick">⚡ Hızlı (~3–6 dk)</option>
                        <option value="scenario">📖 Senaryo (~10–20 dk)</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        Vitrin Sırası
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={activeGame.sortOrder}
                        onChange={(e) =>
                          updateField(
                            activeGameId,
                            'sortOrder',
                            Math.max(1, Math.min(99, Number(e.target.value) || 1))
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-mono font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        Eklenme Sırası (YENİ)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={activeGame.addedOrder}
                        onChange={(e) =>
                          updateField(
                            activeGameId,
                            'addedOrder',
                            Math.max(1, Math.min(999, Number(e.target.value) || 1))
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-mono font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        Min. Oyuncu
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={20}
                        value={activeGame.minPlayers}
                        onChange={(e) => {
                          const minVal = Math.max(2, Math.min(20, Number(e.target.value) || 2));
                          onChangeGame(activeGameId, (prev) => ({
                            ...prev,
                            minPlayers: minVal,
                            maxPlayers: Math.max(minVal, prev.maxPlayers),
                          }));
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-mono font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        Maks. Oyuncu
                      </label>
                      <input
                        type="number"
                        min={activeGame.minPlayers}
                        max={20}
                        value={activeGame.maxPlayers}
                        onChange={(e) =>
                          updateField(
                            activeGameId,
                            'maxPlayers',
                            Math.max(
                              activeGame.minPlayers,
                              Math.min(20, Number(e.target.value) || activeGame.minPlayers)
                            )
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-mono font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  {/* Anahtarlar */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                      <div>
                        <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
                          🏆 Parti Maratonu Uygunluğu
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Maraton turnuva havuzunda yer alır
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={activeGame.marathonEligible}
                        onChange={(e) =>
                          updateField(activeGameId, 'marathonEligible', e.target.checked)
                        }
                        className="w-4 h-4 accent-indigo-600 cursor-pointer"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 cursor-pointer">
                      <div>
                        <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
                          🎮 Sonradan Katılım (Drop-in)
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Seyirciler sonraki turda oyuna girebilir
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={activeGame.supportsDropIn}
                        onChange={(e) =>
                          updateField(activeGameId, 'supportsDropIn', e.target.checked)
                        }
                        className="w-4 h-4 accent-indigo-600 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              )}

              {subTab === 'rules' && (
                <div className="space-y-3">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Oyun öncesi "Nasıl Oynanır?" ekranında oyunculara gösterilen maddeleri düzenleyin, sıralayın veya yeni madde ekleyin.
                  </p>

                  <div className="space-y-2.5">
                    {activeGame.howToPlay.map((line, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2 p-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800"
                      >
                        <span className="w-6 h-6 rounded-full bg-indigo-600 text-white font-mono font-black text-xs flex items-center justify-center shrink-0 mt-1">
                          {idx + 1}
                        </span>
                        <textarea
                          rows={2}
                          value={line}
                          maxLength={260}
                          onChange={(e) => handleUpdateRule(activeGameId, idx, e.target.value)}
                          className="flex-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500 resize-none"
                        />
                        <div className="flex flex-col gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveRule(activeGameId, idx, -1)}
                            title="Yukarı taşı"
                            className="w-6 h-6 rounded-lg bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-30 text-[11px] font-black cursor-pointer"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            disabled={idx === activeGame.howToPlay.length - 1}
                            onClick={() => handleMoveRule(activeGameId, idx, 1)}
                            title="Aşağı taşı"
                            className="w-6 h-6 rounded-lg bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-30 text-[11px] font-black cursor-pointer"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveRule(activeGameId, idx)}
                            title="Sil"
                            className="w-6 h-6 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 text-[11px] font-black cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={newRuleText}
                      maxLength={260}
                      onChange={(e) => setNewRuleText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddRule(activeGameId);
                        }
                      }}
                      placeholder="Yeni kural maddesi yazıp Enter'a basın..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      disabled={!newRuleText.trim()}
                      onClick={() => handleAddRule(activeGameId)}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold transition cursor-pointer shrink-0"
                    >
                      + Ekle
                    </button>
                  </div>
                </div>
              )}

              {subTab === 'mechanics' && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-indigo-500/8 border border-indigo-400/25 text-xs text-indigo-900 dark:text-indigo-200">
                    🛡️ <b>Aktif Maç Koruması:</b> Burada yapılan değişiklikler devam eden maçları etkilemez; yeni başlayan maçlar bu parametreleri anlık olarak dondurup kullanır.
                  </div>

                  <div className="space-y-3">
                    {paramDefs.map((def) => {
                      const val = activeGame.params[def.key] ?? def.defaultValue;

                      if (def.type === 'boolean') {
                        const checked = Boolean(val);
                        return (
                          <div
                            key={def.key}
                            className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-4"
                          >
                            <div className="space-y-0.5">
                              <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
                                {def.label}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                {def.description}
                              </div>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={checked}
                              onClick={() => updateParam(activeGameId, def.key, !checked)}
                              className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                                checked ? 'bg-indigo-600' : 'bg-zinc-300 dark:bg-zinc-700'
                              }`}
                            >
                              <span
                                className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                                  checked ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>
                        );
                      }

                      if (def.type === 'select' && def.options) {
                        return (
                          <div
                            key={def.key}
                            className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2.5"
                          >
                            <div>
                              <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
                                {def.label}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                {def.description}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {def.options.map((opt) => {
                                const isSel = String(val) === String(opt.value);
                                return (
                                  <button
                                    key={String(opt.value)}
                                    type="button"
                                    onClick={() => updateParam(activeGameId, def.key, opt.value)}
                                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                                      isSel
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-indigo-400'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      if (def.type === 'number') {
                        const numVal = Number(val);
                        const min = def.min ?? 0;
                        const max = def.max ?? 500;
                        const step = def.step ?? 1;
                        return (
                          <div
                            key={def.key}
                            className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
                                  {def.label}
                                </div>
                                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                  {def.description}
                                </div>
                              </div>
                              <div className="inline-flex items-center gap-1 shrink-0">
                                <input
                                  type="number"
                                  min={min}
                                  max={max}
                                  step={step}
                                  value={Number.isFinite(numVal) ? numVal : Number(def.defaultValue)}
                                  onChange={(e) => {
                                    const parsed = Number(e.target.value);
                                    if (!Number.isFinite(parsed)) return;
                                    updateParam(
                                      activeGameId,
                                      def.key,
                                      Math.min(max, Math.max(min, parsed))
                                    );
                                  }}
                                  className="w-20 px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 text-right font-mono font-extrabold text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                />
                                {def.unit && (
                                  <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 min-w-[26px]">
                                    {def.unit}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className="text-[10px] font-mono text-zinc-400">{min}</span>
                              <input
                                type="range"
                                min={min}
                                max={max}
                                step={step}
                                value={Number.isFinite(numVal) ? numVal : Number(def.defaultValue)}
                                onChange={(e) =>
                                  updateParam(activeGameId, def.key, Number(e.target.value))
                                }
                                className="flex-1 accent-indigo-600 cursor-pointer"
                              />
                              <span className="text-[10px] font-mono text-zinc-400">{max}</span>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={def.key}
                          className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-1.5"
                        >
                          <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
                            {def.label}
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {def.description}
                          </div>
                          <input
                            type="text"
                            value={String(val)}
                            onChange={(e) => updateParam(activeGameId, def.key, e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
