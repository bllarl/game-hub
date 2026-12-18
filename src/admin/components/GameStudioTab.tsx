import { useMemo, useState } from 'react';
import {
  buildDefaultGameConfig,
  CONFIG_PARAM_GROUPS,
  DEFAULT_COMING_SOON_MSG,
  DEFAULT_MODE_COMING_SOON_MSG,
  DEFAULT_MODE_MAINTENANCE_MSG,
  GAME_MODE_SCHEMAS,
  GAME_PARAM_SCHEMAS,
  GAME_SETUP_OPTION_SCHEMAS,
  getDefaultModesForGame,
  getDefaultParamsForGame,
  getDefaultSetupOptionsForGame,
  type ConfigParamDef,
  type GameConfigOverride,
  type GameModeOverride,
  type GameModeSchemaDef,
  type GameStatus,
  type GlobalAppConfig,
  type SetupOptionOverride,
  type SetupOptionSchemaDef,
  type SetupOptionValue,
} from '../../core/configSchema';
import type { GameCategory, GamePace } from '../../core/types';
import { FootballPatchesPanel } from './FootballPatchesPanel';
import { VakaLibraryPanel } from './VakaLibraryPanel';

interface GameStudioTabProps {
  draft: GlobalAppConfig;
  adminEmail: string;
  onChangeGame: (gameId: string, updater: (prev: GameConfigOverride) => GameConfigOverride) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type EditorSubTab = 'showcase' | 'modes' | 'setup' | 'mechanics' | 'football-patches' | 'vaka-library';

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
  coming_soon: {
    label: 'Yakında',
    short: 'Yakında',
    pill: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/35',
    activeBtn: 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white border-violet-600 shadow-xs',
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
    activeBtn:
      'bg-zinc-700 dark:bg-zinc-200 text-white dark:text-zinc-950 border-zinc-700 dark:border-zinc-200 shadow-xs',
  },
};

function formatOptionChipLabel(schema: SetupOptionSchemaDef, val: SetupOptionValue): string {
  const fromCatalog = schema.catalog?.find((c) => c.value === val);
  if (fromCatalog) return fromCatalog.label;
  if (schema.valueType === 'boolean') return val ? 'Açık' : 'Kapalı';
  if (schema.unit) return `${val} ${schema.unit}`;
  return String(val);
}

export function GameStudioTab({ draft, adminEmail, onChangeGame, onNotify }: GameStudioTabProps) {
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
  const [customChipInputs, setCustomChipInputs] = useState<Record<string, string>>({});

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
  const modeSchemas: GameModeSchemaDef[] = activeGameId ? GAME_MODE_SCHEMAS[activeGameId] || [] : [];
  const setupSchemas: SetupOptionSchemaDef[] = activeGameId
    ? GAME_SETUP_OPTION_SCHEMAS[activeGameId] || []
    : [];
  const paramDefs: ConfigParamDef[] = activeGameId ? GAME_PARAM_SCHEMAS[activeGameId] || [] : [];
  const categories = Object.values(draft.categories).sort((a, b) => a.sortOrder - b.sortOrder);

  const mainModeSchemas = modeSchemas.filter((m) => m.kind !== 'module');
  const moduleSchemas = modeSchemas.filter((m) => m.kind === 'module');

  const activeMainModeCount = activeGame
    ? mainModeSchemas.filter((m) => (activeGame.modes?.[m.id]?.status || m.defaultStatus) === 'active')
        .length
    : 0;
  const activeModuleCount = activeGame
    ? moduleSchemas.filter((m) => (activeGame.modes?.[m.id]?.status || m.defaultStatus) === 'active')
        .length
    : 0;

  const lockedSetupCount = activeGame
    ? setupSchemas.filter((s) => activeGame.setupOptions?.[s.key]?.allowHostOverride === false).length
    : 0;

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

  function updateMode(
    gameId: string,
    modeId: string,
    updater: (cur: GameModeOverride, schema: GameModeSchemaDef) => GameModeOverride
  ) {
    const schema = (GAME_MODE_SCHEMAS[gameId] || []).find((m) => m.id === modeId);
    if (!schema) return;

    onChangeGame(gameId, (prev) => {
      const defaults = getDefaultModesForGame(gameId);
      const currentModes = { ...defaults, ...(prev.modes || {}) };
      const curMode = currentModes[modeId] || defaults[modeId];
      const nextMode = updater(curMode, schema);

      const nextModes: Record<string, GameModeOverride> = {
        ...currentModes,
        [modeId]: nextMode,
      };

      // Eğer varsayılan mod olarak işaretlendiyse diğer ana modların isDefault bayrağını kaldır
      if (schema.kind !== 'module' && nextMode.isDefault) {
        (GAME_MODE_SCHEMAS[gameId] || [])
          .filter((m) => m.kind !== 'module' && m.id !== modeId)
          .forEach((other) => {
            if (nextModes[other.id]) {
              nextModes[other.id] = { ...nextModes[other.id], isDefault: false };
            }
          });
      }

      // Eğer mevcut varsayılan mod artık aktif değilse, aktif olan ilk ana modu varsayılan yap
      if (schema.kind !== 'module') {
        const selectableSchemas = (GAME_MODE_SCHEMAS[gameId] || []).filter(
          (m) => m.kind !== 'module'
        );
        const activeSelectable = selectableSchemas.filter(
          (m) => nextModes[m.id]?.status === 'active'
        );
        const hasValidDefault = activeSelectable.some((m) => nextModes[m.id]?.isDefault);
        if (!hasValidDefault && activeSelectable.length > 0) {
          const fallbackId = activeSelectable[0].id;
          selectableSchemas.forEach((m) => {
            if (nextModes[m.id]) {
              nextModes[m.id] = { ...nextModes[m.id], isDefault: m.id === fallbackId };
            }
          });
        }
      }

      return { ...prev, modes: nextModes };
    });
  }

  function updateSetupOption(
    gameId: string,
    optionKey: string,
    updater: (cur: SetupOptionOverride, schema: SetupOptionSchemaDef) => SetupOptionOverride
  ) {
    const schema = (GAME_SETUP_OPTION_SCHEMAS[gameId] || []).find((s) => s.key === optionKey);
    if (!schema) return;

    onChangeGame(gameId, (prev) => {
      const defaults = getDefaultSetupOptionsForGame(gameId);
      const currentSetup = { ...defaults, ...(prev.setupOptions || {}) };
      const curOpt = currentSetup[optionKey] || defaults[optionKey];
      const nextOpt = updater(curOpt, schema);

      // En az 1 seçenek kalmalı ve defaultValue mutlaka aktif havuz içinde olmalı
      const safeOptions =
        nextOpt.options.length > 0 ? nextOpt.options : [...schema.defaultOptions];
      const safeDefault = safeOptions.includes(nextOpt.defaultValue)
        ? nextOpt.defaultValue
        : safeOptions[0];

      return {
        ...prev,
        setupOptions: {
          ...currentSetup,
          [optionKey]: {
            options: safeOptions,
            defaultValue: safeDefault,
            allowHostOverride: Boolean(nextOpt.allowHostOverride),
          },
        },
      };
    });
  }

  function toggleSetupOptionValue(
    gameId: string,
    schema: SetupOptionSchemaDef,
    val: SetupOptionValue
  ) {
    const curOpt =
      draft.games[gameId]?.setupOptions?.[schema.key] ||
      getDefaultSetupOptionsForGame(gameId)[schema.key];
    const exists = curOpt.options.includes(val);
    if (exists && curOpt.options.length <= 1) {
      onNotify('Seçenek havuzunda en az 1 değer kalmalıdır.', 'info');
      return;
    }

    updateSetupOption(gameId, schema.key, (cur) => {
      let nextList: SetupOptionValue[];
      if (cur.options.includes(val)) {
        nextList = cur.options.filter((item) => item !== val);
      } else {
        nextList = [...cur.options, val];
        if (schema.valueType === 'number') {
          nextList = [...nextList].sort((a, b) => Number(a) - Number(b));
        } else if (schema.catalog) {
          const order = schema.catalog.map((c) => c.value);
          nextList = [...nextList].sort((a, b) => order.indexOf(a) - order.indexOf(b));
        }
      }
      return {
        ...cur,
        options: nextList,
      };
    });
  }

  function handleAddCustomNumericChip(gameId: string, schema: SetupOptionSchemaDef) {
    const inputKey = `${gameId}:${schema.key}`;
    const raw = (customChipInputs[inputKey] || '').trim();
    const num = Math.round(Number(raw));
    if (!raw || !Number.isFinite(num)) {
      onNotify('Geçerli bir sayı girin.', 'error');
      return;
    }
    const min = schema.min ?? 1;
    const max = schema.max ?? 999;
    if (num < min || num > max) {
      onNotify(`Değer ${min} ile ${max} arasında olmalıdır.`, 'error');
      return;
    }

    updateSetupOption(gameId, schema.key, (cur) => {
      if (cur.options.includes(num)) return cur;
      const nextList = [...cur.options, num].sort((a, b) => Number(a) - Number(b));
      return {
        ...cur,
        options: nextList,
      };
    });
    setCustomChipInputs((prev) => ({ ...prev, [inputKey]: '' }));
  }

  function handleResetGame(gameId: string) {
    const defaults = buildDefaultGameConfig(gameId);
    onChangeGame(gameId, () => defaults);
    onNotify(`${defaults.name} tüm ayarları varsayılana döndürüldü (taslakta).`, 'info');
  }

  function handleResetSubTab(gameId: string, tab: EditorSubTab) {
    const defaults = buildDefaultGameConfig(gameId);
    if (tab === 'showcase') {
      onChangeGame(gameId, (prev) => ({
        ...prev,
        status: defaults.status,
        maintenanceMessage: defaults.maintenanceMessage,
        comingSoonMessage: defaults.comingSoonMessage || '',
        name: defaults.name,
        description: defaults.description,
        icon: defaults.icon,
        tagLabel: defaults.tagLabel,
        category: defaults.category,
        pace: defaults.pace,
        minPlayers: defaults.minPlayers,
        maxPlayers: defaults.maxPlayers,
        marathonEligible: defaults.marathonEligible,
        supportsDropIn: defaults.supportsDropIn,
        sortOrder: defaults.sortOrder,
        addedOrder: defaults.addedOrder,
        howToPlay: [...defaults.howToPlay],
      }));
      onNotify('Vitrin ve kurallar varsayılana sıfırlandı (taslakta).', 'info');
      return;
    }
    if (tab === 'modes') {
      onChangeGame(gameId, (prev) => ({
        ...prev,
        modes: getDefaultModesForGame(gameId),
      }));
      onNotify('Alt modlar varsayılana sıfırlandı (taslakta).', 'info');
      return;
    }
    if (tab === 'setup') {
      onChangeGame(gameId, (prev) => ({
        ...prev,
        setupOptions: getDefaultSetupOptionsForGame(gameId),
      }));
      onNotify('Kurulum seçenek havuzu ve host kilitleri varsayılana sıfırlandı (taslakta).', 'info');
      return;
    }
    onChangeGame(gameId, (prev) => ({
      ...prev,
      params: getDefaultParamsForGame(gameId),
    }));
    onNotify('Mekanik ve puanlama parametreleri varsayılana sıfırlandı (taslakta).', 'info');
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

  function renderModeCard(gameId: string, schema: GameModeSchemaDef) {
    if (!activeGame) return null;
    const isModule = schema.kind === 'module';
    const cur: GameModeOverride = activeGame.modes?.[schema.id] || {
      status: schema.defaultStatus,
      maintenanceMessage: DEFAULT_MODE_MAINTENANCE_MSG,
      comingSoonMessage: DEFAULT_MODE_COMING_SOON_MSG,
      isDefault: Boolean(schema.defaultIsDefault),
      minPlayers: schema.defaultMinPlayers,
      maxPlayers: schema.defaultMaxPlayers,
    };

    return (
      <div
        key={schema.id}
        className={`p-3.5 rounded-2xl border space-y-3 transition ${
          cur.status === 'active'
            ? 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800'
            : cur.status === 'coming_soon'
            ? 'bg-violet-500/6 border-violet-400/45'
            : cur.status === 'maintenance'
            ? 'bg-amber-500/5 border-amber-400/40'
            : 'bg-zinc-100/80 dark:bg-zinc-900/40 border-zinc-300/80 dark:border-zinc-800 opacity-85'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-lg shrink-0">
              {schema.icon}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs sm:text-sm font-extrabold text-zinc-900 dark:text-white">
                  {schema.label}
                </span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400">
                  {schema.id}
                </span>
                {!isModule && cur.isDefault && cur.status === 'active' && (
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-500/15 border border-indigo-400/40 text-indigo-700 dark:text-indigo-300">
                    ⭐ Varsayılan
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                {schema.description}
              </p>
            </div>
          </div>

          <div className="inline-flex flex-wrap p-0.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 shrink-0 self-start">
            {(['active', 'coming_soon', 'maintenance', 'hidden'] as GameStatus[]).map((st) => {
              const isCur = cur.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() =>
                    updateMode(gameId, schema.id, (prevMode) => ({
                      ...prevMode,
                      status: st,
                    }))
                  }
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition cursor-pointer ${
                    isCur
                      ? STATUS_META[st].activeBtn
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  {STATUS_META[st].short}
                </button>
              );
            })}
          </div>
        </div>

        {cur.status === 'coming_soon' && (
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-violet-700 dark:text-violet-300">
              Yakında Mesajı (Teaser — Kurulum Ekranında Gösterilir)
            </label>
            <input
              type="text"
              maxLength={200}
              value={cur.comingSoonMessage || ''}
              placeholder="Örn: Bu hafta sonu açılıyor! (Boşsa: Çok yakında yayında!)"
              onChange={(e) =>
                updateMode(gameId, schema.id, (prevMode) => ({
                  ...prevMode,
                  comingSoonMessage: e.target.value,
                }))
              }
              className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-violet-400/60 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-violet-500"
            />
          </div>
        )}

        {cur.status === 'maintenance' && (
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-amber-700 dark:text-amber-300">
              Bakım Mesajı (Kurulum Ekranında Gösterilir)
            </label>
            <input
              type="text"
              maxLength={200}
              value={cur.maintenanceMessage || ''}
              placeholder={DEFAULT_MODE_MAINTENANCE_MSG}
              onChange={(e) =>
                updateMode(gameId, schema.id, (prevMode) => ({
                  ...prevMode,
                  maintenanceMessage: e.target.value,
                }))
              }
              className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-amber-400/60 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-amber-500"
            />
          </div>
        )}

        {!isModule && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-200/70 dark:border-zinc-800/80">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <label className="inline-flex items-center gap-1.5 font-bold text-zinc-600 dark:text-zinc-400">
                <span>Min:</span>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={cur.minPlayers ?? schema.defaultMinPlayers}
                  onChange={(e) => {
                    const nextMin = Math.max(2, Math.min(20, Number(e.target.value) || 2));
                    updateMode(gameId, schema.id, (prevMode) => ({
                      ...prevMode,
                      minPlayers: nextMin,
                      maxPlayers: Math.max(nextMin, prevMode.maxPlayers ?? schema.defaultMaxPlayers),
                    }));
                  }}
                  className="w-14 px-2 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono font-bold text-zinc-900 dark:text-white text-center"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 font-bold text-zinc-600 dark:text-zinc-400">
                <span>Maks:</span>
                <input
                  type="number"
                  min={cur.minPlayers ?? schema.defaultMinPlayers}
                  max={20}
                  value={cur.maxPlayers ?? schema.defaultMaxPlayers}
                  onChange={(e) => {
                    const minBound = cur.minPlayers ?? schema.defaultMinPlayers;
                    const nextMax = Math.max(
                      minBound,
                      Math.min(20, Number(e.target.value) || minBound)
                    );
                    updateMode(gameId, schema.id, (prevMode) => ({
                      ...prevMode,
                      maxPlayers: nextMax,
                    }));
                  }}
                  className="w-14 px-2 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono font-bold text-zinc-900 dark:text-white text-center"
                />
              </label>
            </div>

            {mainModeSchemas.length > 1 && (
              <button
                type="button"
                disabled={cur.status !== 'active' || cur.isDefault}
                onClick={() =>
                  updateMode(gameId, schema.id, (prevMode) => ({
                    ...prevMode,
                    isDefault: true,
                  }))
                }
                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition ${
                  cur.isDefault && cur.status === 'active'
                    ? 'bg-indigo-600 text-white border-indigo-600 cursor-default'
                    : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-indigo-400 disabled:opacity-40 cursor-pointer'
                }`}
              >
                {cur.isDefault && cur.status === 'active'
                  ? '✓ Varsayılan Mod'
                  : '⭐ Varsayılan Yap'}
              </button>
            )}
          </div>
        )}
      </div>
    );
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

          <div className="inline-flex flex-wrap p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            {(['all', 'active', 'coming_soon', 'maintenance', 'hidden'] as const).map((st) => {
              const active = statusFilter === st;
              const label = st === 'all' ? 'Tümü' : STATUS_META[st].short;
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
              const gModeSchemas = GAME_MODE_SCHEMAS[id] || [];
              const nonActiveModes = gModeSchemas.filter(
                (m) => (game.modes?.[m.id]?.status || m.defaultStatus) !== 'active'
              ).length;
              const lockedOpts = (GAME_SETUP_OPTION_SCHEMAS[id] || []).filter(
                (s) => game.setupOptions?.[s.key]?.allowHostOverride === false
              ).length;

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
                          {lockedOpts > 0 && (
                            <>
                              <span>•</span>
                              <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                                🔒 {lockedOpts} kilit
                              </span>
                            </>
                          )}
                          {nonActiveModes > 0 && (
                            <>
                              <span>•</span>
                              <span className="text-amber-600 dark:text-amber-400 font-bold">
                                🧩 {nonActiveModes} pasif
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
                      {(['active', 'coming_soon', 'maintenance', 'hidden'] as GameStatus[]).map((st) => {
                        const isCur = game.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => updateField(id, 'status', st)}
                            className={`px-1.5 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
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

        {/* Sağ: 4 Alt Sekmeli Yükseltilmiş Oyun Editörü */}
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
                ↺ Oyunu Sıfırla
              </button>
            </div>

            {/* Alt Sekmeler (Futbolcu Çifti seçiliyken ek ⚽ Futbol Yaması sekmesi) */}
            <div className="px-3 sm:px-5 pt-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-1 overflow-x-auto no-scrollbar">
              {[
                { id: 'showcase' as EditorSubTab, label: '🏷️ Vitrin & Durum' },
                {
                  id: 'modes' as EditorSubTab,
                  label: `🧩 Alt Modlar (${modeSchemas.length})`,
                },
                {
                  id: 'setup' as EditorSubTab,
                  label: `🎛️ Kurulum Havuzu (${setupSchemas.length}${lockedSetupCount > 0 ? ` • 🔒${lockedSetupCount}` : ''})`,
                },
                {
                  id: 'mechanics' as EditorSubTab,
                  label: `⚙️ Mekanik & Puan (${paramDefs.length})`,
                },
                ...(activeGameId === 'football-pair'
                  ? [{ id: 'football-patches' as EditorSubTab, label: '⚽ Futbol Yaması' }]
                  : []),
                ...(activeGameId === 'vaka-404'
                  ? [{ id: 'vaka-library' as EditorSubTab, label: '🗂️ Vaka Kütüphanesi' }]
                  : []),
              ].map((t) => {
                const effectiveTab: EditorSubTab =
                  (subTab === 'football-patches' && activeGameId !== 'football-pair') ||
                  (subTab === 'vaka-library' && activeGameId !== 'vaka-404')
                    ? 'showcase'
                    : subTab;
                const active = effectiveTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSubTab(t.id)}
                    className={`px-3 py-2.5 text-xs font-extrabold border-b-2 whitespace-nowrap transition cursor-pointer ${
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
              {/* 1. VİTRİN & DURUM + NASIL OYNANIR */}
              {(subTab === 'showcase' ||
                (subTab === 'football-patches' && activeGameId !== 'football-pair')) && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Lobideki oyun kartı görünümü, durum kontrolü ve oyun kuralları.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleResetSubTab(activeGameId, 'showcase')}
                      className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-[11px] font-bold text-zinc-600 dark:text-zinc-300 transition cursor-pointer shrink-0"
                    >
                      ↺ Sekmeyi Sıfırla
                    </button>
                  </div>

                  {/* Durum & Bakım Mesajı */}
                  <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-3">
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Yayın Durumu
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(['active', 'coming_soon', 'maintenance', 'hidden'] as GameStatus[]).map((st) => {
                        const isCur = activeGame.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => updateField(activeGameId, 'status', st)}
                            className={`py-2 px-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                              isCur
                                ? STATUS_META[st].activeBtn
                                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
                            }`}
                          >
                            {st === 'active'
                              ? '🟢 Aktif'
                              : st === 'coming_soon'
                              ? '🚀 Yakında'
                              : st === 'maintenance'
                              ? '🛠️ Bakımda'
                              : '🙈 Gizli'}
                          </button>
                        );
                      })}
                    </div>

                    {activeGame.status === 'coming_soon' && (
                      <div className="space-y-1.5 pt-1">
                        <label className="block text-[11px] font-bold text-violet-700 dark:text-violet-300">
                          Yakında Mesajı (Teaser — Vitrin Kartında Gösterilir)
                        </label>
                        <input
                          type="text"
                          maxLength={200}
                          value={activeGame.comingSoonMessage || ''}
                          placeholder={`Örn: Bu hafta sonu açılıyor! (Varsayılan: ${DEFAULT_COMING_SOON_MSG})`}
                          onChange={(e) =>
                            updateField(activeGameId, 'comingSoonMessage', e.target.value)
                          }
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-violet-400/60 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-violet-500"
                        />
                      </div>
                    )}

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

                  {/* Nasıl Oynanır Maddeleri */}
                  <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        📜 Nasıl Oynanır? Maddeleri ({activeGame.howToPlay.length})
                      </span>
                    </div>

                    <div className="space-y-2">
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

                    <div className="flex items-center gap-2">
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
                        className="flex-1 px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        disabled={!newRuleText.trim()}
                        onClick={() => handleAddRule(activeGameId)}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold transition cursor-pointer shrink-0"
                      >
                        + Ekle
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. ALT MODLAR & VARYANTLAR */}
              {subTab === 'modes' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Her alt modu ayrı ayrı Aktif, Bakımda veya Gizli yapın. Gizli modlar oyunculara görünmez; Bakımda olanlar kilitli rozetle gösterilir.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleResetSubTab(activeGameId, 'modes')}
                      className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-[11px] font-bold text-zinc-600 dark:text-zinc-300 transition cursor-pointer shrink-0"
                    >
                      ↺ Modları Sıfırla
                    </button>
                  </div>

                  {activeMainModeCount === 0 && (
                    <div className="p-3.5 rounded-2xl bg-rose-500/12 border border-rose-400/50 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-start gap-2.5">
                      <span className="text-base shrink-0">⚠️</span>
                      <div>
                        <b>En az 1 aktif mod kalmalı!</b> Tüm alt modlar pasif veya bakımda bırakılırsa oyuncular kurulum ekranında bakım uyarısı görür ve maçı başlatamaz.
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {mainModeSchemas.map((schema) => renderModeCard(activeGameId, schema))}
                  </div>

                  {moduleSchemas.length > 0 && (
                    <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
                            💣 Cihaz Modülleri ({activeModuleCount}/{moduleSchemas.length} Aktif)
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            Yalnızca Aktif işaretli modüller operasyon üretiminde kullanılır. Seçilen modül adedi aktif modül sayısını aşarsa otomatik güvenli kırpma yapılır.
                          </p>
                        </div>
                      </div>

                      {activeModuleCount === 0 && (
                        <div className="p-3.5 rounded-2xl bg-rose-500/12 border border-rose-400/50 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-start gap-2.5">
                          <span className="text-base shrink-0">⚠️</span>
                          <div>
                            <b>En az 1 aktif cihaz modülü kalmalı!</b> Tüm modüller kapalıyken operasyon başlatılamaz.
                          </div>
                        </div>
                      )}

                      <div className="space-y-2.5">
                        {moduleSchemas.map((schema) => renderModeCard(activeGameId, schema))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 3. KURULUM & SEÇENEK HAVUZU + HOST KİLİDİ */}
              {subTab === 'setup' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Kurulum ekranında hosta sunulan seçenek havuzlarını ve varsayılanları yönetin. Host kilidi kapatılırsa oda kurucusu o ayarı değiştiremez.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleResetSubTab(activeGameId, 'setup')}
                      className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-[11px] font-bold text-zinc-600 dark:text-zinc-300 transition cursor-pointer shrink-0"
                    >
                      ↺ Havuzu Sıfırla
                    </button>
                  </div>

                  {setupSchemas.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-500">
                      Bu oyun için kurulum seçenek havuzu tanımlı değil.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {setupSchemas.map((schema) => {
                        const cur: SetupOptionOverride = activeGame.setupOptions?.[schema.key] || {
                          options: [...schema.defaultOptions],
                          defaultValue: schema.defaultValue,
                          allowHostOverride: schema.defaultAllowHostOverride,
                        };
                        const catalogValues = new Set((schema.catalog || []).map((c) => c.value));
                        const customChips = cur.options.filter((v) => !catalogValues.has(v));
                        const inputKey = `${activeGameId}:${schema.key}`;

                        return (
                          <div
                            key={schema.key}
                            className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-3"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs sm:text-sm font-extrabold text-zinc-900 dark:text-white">
                                    {schema.label}
                                  </span>
                                  {!cur.allowHostOverride && (
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-800 dark:text-amber-200">
                                      🔒 Host Kilitli
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                  {schema.description}
                                </p>
                              </div>

                              {/* Host Kilidi Anahtarı */}
                              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 cursor-pointer shrink-0 self-start">
                                <span className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
                                  {cur.allowHostOverride
                                    ? '🔓 Host Değiştirebilsin'
                                    : '🔒 Host Kilitli'}
                                </span>
                                <input
                                  type="checkbox"
                                  checked={cur.allowHostOverride}
                                  onChange={(e) =>
                                    updateSetupOption(activeGameId, schema.key, (prevOpt) => ({
                                      ...prevOpt,
                                      allowHostOverride: e.target.checked,
                                    }))
                                  }
                                  className="w-4 h-4 accent-indigo-600 cursor-pointer"
                                />
                              </label>
                            </div>

                            {/* Seçenek Havuzu Çipleri */}
                            <div className="space-y-2">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                                Aktif Seçenek Havuzu (En az 1 değer)
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {schema.catalog &&
                                  schema.catalog.map((choice) => {
                                    const active = cur.options.includes(choice.value);
                                    return (
                                      <button
                                        key={String(choice.value)}
                                        type="button"
                                        onClick={() =>
                                          toggleSetupOptionValue(
                                            activeGameId,
                                            schema,
                                            choice.value
                                          )
                                        }
                                        className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                                          active
                                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                            : 'bg-white dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:border-indigo-400'
                                        }`}
                                      >
                                        {active ? '✓ ' : '+ '}
                                        {choice.label}
                                      </button>
                                    );
                                  })}

                                {customChips.map((val) => (
                                  <span
                                    key={String(val)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-indigo-600 text-white border border-indigo-600 shadow-xs"
                                  >
                                    <span>{formatOptionChipLabel(schema, val)}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        toggleSetupOptionValue(activeGameId, schema, val)
                                      }
                                      title="Havuzdan çıkar"
                                      className="w-4 h-4 rounded-full bg-white/20 hover:bg-white/35 text-[10px] font-black flex items-center justify-center cursor-pointer"
                                    >
                                      ✕
                                    </button>
                                  </span>
                                ))}
                              </div>

                              {schema.allowCustomNumericChips && schema.valueType === 'number' && (
                                <div className="flex items-center gap-2 pt-1">
                                  <input
                                    type="number"
                                    min={schema.min}
                                    max={schema.max}
                                    step={schema.step ?? 1}
                                    value={customChipInputs[inputKey] || ''}
                                    onChange={(e) =>
                                      setCustomChipInputs((prev) => ({
                                        ...prev,
                                        [inputKey]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleAddCustomNumericChip(activeGameId, schema);
                                      }
                                    }}
                                    placeholder={`Özel değer (${schema.min ?? 1}–${schema.max ?? 100}${schema.unit ? ` ${schema.unit}` : ''})`}
                                    className="w-48 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-mono font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleAddCustomNumericChip(activeGameId, schema)
                                    }
                                    className="px-3 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-indigo-600 hover:text-white text-zinc-800 dark:text-zinc-200 text-xs font-extrabold transition cursor-pointer"
                                  >
                                    + Değer Ekle
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Varsayılan Seçili Değer */}
                            <div className="pt-2 border-t border-zinc-200/70 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                                {cur.allowHostOverride
                                  ? '⭐ Varsayılan Seçili Değer:'
                                  : '🔒 Zorunlu Sabit Değer:'}
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {cur.options.map((optVal) => {
                                  const isDef = cur.defaultValue === optVal;
                                  return (
                                    <button
                                      key={String(optVal)}
                                      type="button"
                                      onClick={() =>
                                        updateSetupOption(activeGameId, schema.key, (prevOpt) => ({
                                          ...prevOpt,
                                          defaultValue: optVal,
                                        }))
                                      }
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                                        isDef
                                          ? 'bg-emerald-500 text-zinc-950 border-emerald-500 shadow-xs'
                                          : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-emerald-400'
                                      }`}
                                    >
                                      {formatOptionChipLabel(schema, optVal)}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 4. MEKANİK & PUANLAMA (GRUPLANMIŞ) */}
              {subTab === 'mechanics' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex-1 min-w-[220px] p-3 rounded-xl bg-indigo-500/8 border border-indigo-400/25 text-xs text-indigo-900 dark:text-indigo-200">
                      🛡️ <b>Aktif Maç Koruması:</b> Burada yapılan değişiklikler devam eden maçları etkilemez; yeni başlayan maçlar tüm mod, kurulum ve mekanik ayarlarını anlık olarak dondurup kullanır.
                    </div>
                    <button
                      type="button"
                      onClick={() => handleResetSubTab(activeGameId, 'mechanics')}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-[11px] font-bold text-zinc-600 dark:text-zinc-300 transition cursor-pointer shrink-0"
                    >
                      ↺ Mekaniği Sıfırla
                    </button>
                  </div>

                  {paramDefs.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-500">
                      Bu oyun için ek iç mekanik parametresi yok.
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {CONFIG_PARAM_GROUPS.map((group) => {
                        const groupDefs = paramDefs.filter((d) => d.group === group.id);
                        if (groupDefs.length === 0) return null;

                        return (
                          <div key={group.id} className="space-y-2.5">
                            <div className="flex items-center gap-2 pb-1 border-b border-zinc-200 dark:border-zinc-800">
                              <span className="text-sm">{group.icon}</span>
                              <h4 className="text-xs font-extrabold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                                {group.label}
                              </h4>
                              <span className="text-[10px] font-mono text-zinc-400">
                                ({groupDefs.length})
                              </span>
                            </div>

                            <div className="space-y-2.5">
                              {groupDefs.map((def) => {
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
                                              onClick={() =>
                                                updateParam(activeGameId, def.key, opt.value)
                                              }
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
                                            value={
                                              Number.isFinite(numVal)
                                                ? numVal
                                                : Number(def.defaultValue)
                                            }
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
                                        <span className="text-[10px] font-mono text-zinc-400">
                                          {min}
                                        </span>
                                        <input
                                          type="range"
                                          min={min}
                                          max={max}
                                          step={step}
                                          value={
                                            Number.isFinite(numVal)
                                              ? numVal
                                              : Number(def.defaultValue)
                                          }
                                          onChange={(e) =>
                                            updateParam(activeGameId, def.key, Number(e.target.value))
                                          }
                                          className="flex-1 accent-indigo-600 cursor-pointer"
                                        />
                                        <span className="text-[10px] font-mono text-zinc-400">
                                          {max}
                                        </span>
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
                                      onChange={(e) =>
                                        updateParam(activeGameId, def.key, e.target.value)
                                      }
                                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* 5. FUTBOL VERİSİ YAMASI (YALNIZCA football-pair) */}
              {subTab === 'football-patches' && activeGameId === 'football-pair' && (
                <FootballPatchesPanel adminEmail={adminEmail} onNotify={onNotify} />
              )}

              {/* 6. VAKA KÜTÜPHANESİ & AI TASLAK ÜRETİCİ (YALNIZCA vaka-404) */}
              {subTab === 'vaka-library' && activeGameId === 'vaka-404' && (
                <VakaLibraryPanel adminEmail={adminEmail} onNotify={onNotify} />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
