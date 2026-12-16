import { useEffect, useMemo, useState } from 'react';
import {
  EMPTY_FOOTBALL_PATCHES,
  loadFootballDb,
  searchClubs,
  searchPlayers,
  type IndexedFootballDb,
} from '../../games/football-pair/footballDb';
import type {
  FootballClub,
  FootballPatchDoc,
  FootballPlayer,
} from '../../games/football-pair/types';
import { saveFootballPatches, subscribeFootballPatches } from '../adminService';

interface FootballPatchesPanelProps {
  adminEmail: string;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function FootballPatchesPanel({
  adminEmail,
  onNotify,
}: FootballPatchesPanelProps) {
  const [db, setDb] = useState<IndexedFootballDb | null>(null);
  const [dbError, setDbError] = useState('');
  const [patches, setPatches] = useState<FootballPatchDoc>({ ...EMPTY_FOOTBALL_PATCHES });
  const [saving, setSaving] = useState(false);

  // 1) Mevcut oyuncuya kulüp dönemi / aktiflik yaması
  const [playerQuery, setPlayerQuery] = useState('');
  const [selectedPlayer, setSelectedPlayer] = useState<FootballPlayer | null>(null);
  const [clubQuery, setClubQuery] = useState('');
  const [selectedClub, setSelectedClub] = useState<FootballClub | null>(null);
  const [stintFrom, setStintFrom] = useState(2025);
  const [stintTo, setStintTo] = useState(2026);
  const [stintApps, setStintApps] = useState(1);

  // 2) Yeni futbolcu ekleme formu
  const [newName, setNewName] = useState('');
  const [newAliases, setNewAliases] = useState('');
  const [newBirthYear, setNewBirthYear] = useState(2000);
  const [newNat, setNewNat] = useState('TR');
  const [newActive, setNewActive] = useState(true);
  const [newFame, setNewFame] = useState(72);
  const [newClubId, setNewClubId] = useState('');
  const [newFrom, setNewFrom] = useState(2024);
  const [newTo, setNewTo] = useState(2026);
  const [newApps, setNewApps] = useState(10);

  useEffect(() => {
    let cancelled = false;
    loadFootballDb(true)
      .then((loaded) => {
        if (!cancelled) {
          setDb(loaded);
          if (!newClubId && loaded.raw.clubs[0]) {
            setNewClubId(loaded.raw.clubs[0].id);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setDbError(err instanceof Error ? err.message : 'Veritabanı yüklenemedi.');
        }
      });

    const unsub = subscribeFootballPatches(
      (nextPatches) => setPatches(nextPatches),
      () => onNotify('Futbol yamaları dinlenirken hata oluştu.', 'error')
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  const playerHits = useMemo(() => {
    if (!db || playerQuery.trim().length < 2) return [];
    return searchPlayers(db, playerQuery, 6);
  }, [db, playerQuery]);

  const clubHits = useMemo(() => {
    if (!db || clubQuery.trim().length < 1) return [];
    return searchClubs(db, clubQuery, 6);
  }, [db, clubQuery]);

  async function persistPatches(next: FootballPatchDoc, successMsg: string) {
    setSaving(true);
    try {
      await saveFootballPatches(next, adminEmail);
      const reloaded = await loadFootballDb(true);
      setDb(reloaded);
      onNotify(successMsg, 'success');
    } catch (err) {
      console.error('Save football patches error:', err);
      onNotify('Futbol yaması kaydedilemedi (Firestore rules kontrol edin).', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddStintPatch() {
    if (!selectedPlayer || !selectedClub || stintApps < 1) return;
    const next: FootballPatchDoc = {
      ...patches,
      stintPatches: [
        ...patches.stintPatches,
        {
          id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          playerId: selectedPlayer.id,
          clubId: selectedClub.id,
          from: Math.min(stintFrom, stintTo),
          to: Math.max(stintFrom, stintTo),
          apps: Math.max(1, Math.round(stintApps)),
          createdAt: Date.now(),
          createdBy: adminEmail,
        },
      ],
    };
    await persistPatches(
      next,
      `${selectedPlayer.name} → ${selectedClub.name} dönemi canlıya eklendi.`
    );
    setSelectedClub(null);
    setClubQuery('');
  }

  async function handleTogglePlayerActive(player: FootballPlayer, nextActive: boolean) {
    const next: FootballPatchDoc = {
      ...patches,
      playerUpdates: {
        ...patches.playerUpdates,
        [player.id]: {
          ...(patches.playerUpdates[player.id] || { playerId: player.id }),
          playerId: player.id,
          active: nextActive,
          updatedAt: Date.now(),
          updatedBy: adminEmail,
        },
      },
    };
    await persistPatches(
      next,
      `${player.name} durumu "${nextActive ? 'Aktif' : 'Emekli'}" olarak güncellendi.`
    );
  }

  async function handleAddNewPlayer(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName || !newClubId || newApps < 1) return;
    const aliases = newAliases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const next: FootballPatchDoc = {
      ...patches,
      addedPlayers: [
        ...patches.addedPlayers,
        {
          id: `patch_p_${Date.now()}`,
          name: cleanName,
          ...(aliases.length > 0 ? { aliases } : {}),
          birthYear: newBirthYear,
          nationality: newNat,
          active: newActive,
          fameScore: Math.max(20, Math.min(99, newFame)),
          clubs: [
            {
              clubId: newClubId,
              from: Math.min(newFrom, newTo),
              to: Math.max(newFrom, newTo),
              apps: Math.max(1, Math.round(newApps)),
            },
          ],
          createdAt: Date.now(),
          createdBy: adminEmail,
        },
      ],
    };
    await persistPatches(next, `${cleanName} veritabanı yamasına eklendi.`);
    setNewName('');
    setNewAliases('');
  }

  async function handleDeleteStintPatch(patchId: string) {
    const next: FootballPatchDoc = {
      ...patches,
      stintPatches: patches.stintPatches.filter((s) => s.id !== patchId),
    };
    await persistPatches(next, 'Kulüp dönemi yaması silindi.');
  }

  async function handleDeleteAddedPlayer(playerId: string) {
    const next: FootballPatchDoc = {
      ...patches,
      addedPlayers: patches.addedPlayers.filter((p) => p.id !== playerId),
    };
    await persistPatches(next, 'Eklenen futbolcu yaması silindi.');
  }

  async function handleDeletePlayerUpdate(playerId: string) {
    const rest = { ...patches.playerUpdates };
    delete rest[playerId];
    await persistPatches({ ...patches, playerUpdates: rest }, 'Profil güncelleme yaması silindi.');
  }

  if (dbError) {
    return (
      <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-400/40 text-xs font-bold text-rose-700 dark:text-rose-200">
        {dbError}
      </div>
    );
  }

  if (!db) {
    return (
      <div className="p-6 text-center text-xs font-bold text-zinc-500 animate-pulse">
        Futbol veritabanı yükleniyor...
      </div>
    );
  }

  const totalPatchCount =
    patches.stintPatches.length +
    patches.addedPlayers.length +
    Object.keys(patches.playerUpdates).length;

  return (
    <div className="space-y-4">
      {/* VERİTABANI META KARTI */}
      <div className="p-4 rounded-2xl bg-emerald-500/8 border border-emerald-500/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
            ⚽ Doğrulanmış Futbol Veritabanı & Canlı Yama Katmanı
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-zinc-950 text-[10px] font-black">
            Sezon {db.raw.meta.season}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="p-2 rounded-xl bg-white/80 dark:bg-zinc-950/60 border border-emerald-500/20">
            <div className="text-[10px] text-zinc-500">Futbolcu</div>
            <div className="font-mono font-black text-zinc-900 dark:text-white">
              {db.raw.meta.playerCount.toLocaleString('tr-TR')}
            </div>
          </div>
          <div className="p-2 rounded-xl bg-white/80 dark:bg-zinc-950/60 border border-emerald-500/20">
            <div className="text-[10px] text-zinc-500">Kulüp</div>
            <div className="font-mono font-black text-zinc-900 dark:text-white">
              {db.raw.meta.clubCount}
            </div>
          </div>
          <div className="p-2 rounded-xl bg-white/80 dark:bg-zinc-950/60 border border-emerald-500/20">
            <div className="text-[10px] text-zinc-500">Canlı Yama</div>
            <div className="font-mono font-black text-indigo-600 dark:text-indigo-300">
              {totalPatchCount}
            </div>
          </div>
          <div className="p-2 rounded-xl bg-white/80 dark:bg-zinc-950/60 border border-emerald-500/20">
            <div className="text-[10px] text-zinc-500">Derleme</div>
            <div className="font-mono font-bold text-[11px] text-zinc-800 dark:text-zinc-200 truncate">
              {db.raw.meta.builtAt.slice(0, 10)}
            </div>
          </div>
        </div>
      </div>

      {/* 1. MEVCUT FUTBOLCUYA TRANSFER / KULÜP DÖNEMİ EKLE */}
      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-3">
        <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
          🔄 Mevcut Futbolcuya Kulüp Dönemi Ekle / Aktiflik Düzenle
        </div>

        <div className="space-y-1.5">
          <input
            type="text"
            value={playerQuery}
            onChange={(e) => setPlayerQuery(e.target.value)}
            placeholder="Futbolcu ara... (ör. Osimhen, Icardi, Arda Güler)"
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
          />
          {playerHits.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {playerHits.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPlayer(p);
                    setPlayerQuery('');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 hover:border-indigo-500 text-xs font-bold text-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  {p.name} ({p.birthYear || '?'})
                </button>
              ))}
            </div>
          )}
        </div>

        {selectedPlayer && (
          <div className="p-3 rounded-xl bg-white dark:bg-zinc-950 border border-indigo-400/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-zinc-900 dark:text-white">
                  {selectedPlayer.name} ({selectedPlayer.nationality})
                </div>
                <div className="text-[11px] text-zinc-500">
                  Mevcut kulüpler:{' '}
                  {selectedPlayer.clubs
                    .map((c) => `${db.clubById.get(c.clubId)?.name || c.clubId} (${c.apps})`)
                    .join(', ')}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void handleTogglePlayerActive(selectedPlayer, !selectedPlayer.active)
                  }
                  className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer"
                >
                  {selectedPlayer.active ? '✅ Aktif → Emekli Yap' : '🏛️ Emekli → Aktif Yap'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPlayer(null)}
                  className="text-xs font-bold text-zinc-400 hover:text-zinc-700 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-5 space-y-1">
                <label className="block text-[10px] font-bold text-zinc-500">Kulüp Ara</label>
                <input
                  type="text"
                  value={selectedClub ? selectedClub.name : clubQuery}
                  onChange={(e) => {
                    setSelectedClub(null);
                    setClubQuery(e.target.value);
                  }}
                  placeholder="Kulüp adı..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white"
                />
                {!selectedClub && clubHits.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {clubHits.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedClub(c);
                          setClubQuery('');
                        }}
                        className="px-2 py-0.5 rounded-md bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold cursor-pointer"
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-[10px] font-bold text-zinc-500">Başlangıç</label>
                <input
                  type="number"
                  min={1980}
                  max={2035}
                  value={stintFrom}
                  onChange={(e) => setStintFrom(Number(e.target.value) || 2025)}
                  className="w-full px-2 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-mono font-bold text-zinc-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-[10px] font-bold text-zinc-500">Bitiş</label>
                <input
                  type="number"
                  min={1980}
                  max={2035}
                  value={stintTo}
                  onChange={(e) => setStintTo(Number(e.target.value) || 2026)}
                  className="w-full px-2 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-mono font-bold text-zinc-900 dark:text-white"
                />
              </div>
              <div className="sm:col-span-3 flex items-end gap-1.5">
                <div className="flex-1 space-y-1">
                  <label className="block text-[10px] font-bold text-zinc-500">Maç (≥1)</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    value={stintApps}
                    onChange={(e) => setStintApps(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-2 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-mono font-bold text-zinc-900 dark:text-white"
                  />
                </div>
                <button
                  type="button"
                  disabled={!selectedClub || saving}
                  onClick={() => void handleAddStintPatch()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer shrink-0"
                >
                  + Ekle
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. YENİ FUTBOLCU EKLE */}
      <form
        onSubmit={(e) => void handleAddNewPlayer(e)}
        className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-3"
      >
        <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
          ➕ Yeni Futbolcu Tanımla (Canlı Yama)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ad Soyad"
            className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white"
          />
          <input
            type="text"
            value={newAliases}
            onChange={(e) => setNewAliases(e.target.value)}
            placeholder="Takma adlar (virgülle, opsiyonel)"
            className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white"
          />
          <select
            value={newNat}
            onChange={(e) => setNewNat(e.target.value)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white"
          >
            {db.raw.countries.map((co) => (
              <option key={co.code} value={co.code}>
                {co.flag} {co.name} ({co.code})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
          <div className="col-span-2 space-y-1">
            <label className="block text-[10px] font-bold text-zinc-500">Kulüp</label>
            <select
              value={newClubId}
              onChange={(e) => setNewClubId(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white"
            >
              {db.raw.clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[10px] font-bold text-zinc-500">Doğum</label>
            <input
              type="number"
              min={1950}
              max={2012}
              value={newBirthYear}
              onChange={(e) => setNewBirthYear(Number(e.target.value) || 2000)}
              className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-mono font-bold text-zinc-900 dark:text-white"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[10px] font-bold text-zinc-500">Yıllar</label>
            <div className="flex gap-1">
              <input
                type="number"
                value={newFrom}
                onChange={(e) => setNewFrom(Number(e.target.value) || 2024)}
                className="w-full px-1.5 py-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono font-bold text-zinc-900 dark:text-white"
              />
              <input
                type="number"
                value={newTo}
                onChange={(e) => setNewTo(Number(e.target.value) || 2026)}
                className="w-full px-1.5 py-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono font-bold text-zinc-900 dark:text-white"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-[10px] font-bold text-zinc-500">Maç / Puan</label>
            <div className="flex gap-1">
              <input
                type="number"
                min={1}
                value={newApps}
                onChange={(e) => setNewApps(Math.max(1, Number(e.target.value) || 1))}
                title="Resmi maç sayısı"
                className="w-full px-1.5 py-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono font-bold text-zinc-900 dark:text-white"
              />
              <input
                type="number"
                min={20}
                max={99}
                value={newFame}
                onChange={(e) => setNewFame(Number(e.target.value) || 70)}
                title="Popülerlik (20-99)"
                className="w-full px-1.5 py-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono font-bold text-zinc-900 dark:text-white"
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-600 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newActive}
                onChange={(e) => setNewActive(e.target.checked)}
                className="accent-indigo-600"
              />
              Aktif
            </label>
            <button
              type="submit"
              disabled={saving || !newName.trim()}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
            >
              Kaydet
            </button>
          </div>
        </div>
      </form>

      {/* 3. AKTİF YAMALAR LİSTESİ */}
      <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
        <div className="text-xs font-extrabold text-zinc-900 dark:text-white">
          📋 Kayıtlı Canlı Yamalar ({totalPatchCount})
        </div>

        {totalPatchCount === 0 ? (
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            Henüz eklenmiş canlı futbol yaması yok.
          </div>
        ) : (
          <div className="space-y-1.5">
            {patches.stintPatches.map((st) => (
              <div
                key={st.id}
                className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
              >
                <span className="truncate font-semibold text-zinc-800 dark:text-zinc-200">
                  🔄 <b>{db.playerById.get(st.playerId)?.name || st.playerId}</b> →{' '}
                  {db.clubById.get(st.clubId)?.name || st.clubId} ({st.from}–{st.to}, {st.apps} maç)
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeleteStintPatch(st.id)}
                  className="px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 text-[11px] font-bold cursor-pointer shrink-0"
                >
                  Sil
                </button>
              </div>
            ))}

            {patches.addedPlayers.map((ap) => (
              <div
                key={ap.id}
                className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
              >
                <span className="truncate font-semibold text-zinc-800 dark:text-zinc-200">
                  ➕ <b>{ap.name}</b> ({ap.nationality}, {ap.birthYear}) •{' '}
                  {ap.clubs
                    .map((c) => `${db.clubById.get(c.clubId)?.name || c.clubId} (${c.apps})`)
                    .join(', ')}
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeleteAddedPlayer(ap.id)}
                  className="px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 text-[11px] font-bold cursor-pointer shrink-0"
                >
                  Sil
                </button>
              </div>
            ))}

            {Object.values(patches.playerUpdates).map((pu) => (
              <div
                key={pu.playerId}
                className="px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs"
              >
                <span className="truncate font-semibold text-zinc-800 dark:text-zinc-200">
                  ✏️ <b>{db.playerById.get(pu.playerId)?.name || pu.playerId}</b> —{' '}
                  {typeof pu.active === 'boolean' ? (pu.active ? 'Aktif' : 'Emekli') : 'Güncellendi'}
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeletePlayerUpdate(pu.playerId)}
                  className="px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 text-[11px] font-bold cursor-pointer shrink-0"
                >
                  Sil
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
