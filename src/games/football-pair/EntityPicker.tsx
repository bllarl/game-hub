import { useEffect, useMemo, useRef, useState } from 'react';
import {
  searchClubs,
  searchPlayers,
  type IndexedFootballDb,
} from './footballDb';

export interface PickedEntity {
  id: string;
  name: string;
}

interface EntityPickerProps {
  db: IndexedFootballDb;
  mode: 'player' | 'club';
  disabled?: boolean;
  excludedIds?: string[];
  selectedEntity?: PickedEntity | null;
  placeholder?: string;
  autoFocus?: boolean;
  onSelect: (entity: PickedEntity) => void;
}

/**
 * Sıfır Haksızlık Autocomplete Seçici:
 * - Yalnızca ID tabanlı kesin seçim yapar (serbest metin doğrulaması yok).
 * - İpucu Gizliliği: Futbolcu önerilerinde YALNIZCA Ad Soyad (aynı isimde birden fazla
 *   futbolcu varsa parantez içinde sadece doğum yılı) gösterilir; kulüp, lig veya ülke ASLA gösterilmez.
 */
export function EntityPicker({
  db,
  mode,
  disabled = false,
  excludedIds = [],
  selectedEntity = null,
  placeholder,
  autoFocus = false,
  onSelect,
}: EntityPickerProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const excludedSet = useMemo(() => new Set(excludedIds), [excludedIds]);

  const results = useMemo(() => {
    const trimmed = query.trim();
    if (mode === 'player') {
      if (trimmed.length < 2) return [];
      return searchPlayers(db, trimmed, 8).map((p) => {
        const hasDupName = (db.duplicateNameCount.get(p.searchKey) || 0) > 1;
        const displayLabel =
          hasDupName && p.birthYear > 0 ? `${p.name} (${p.birthYear})` : p.name;
        return {
          id: p.id,
          name: p.name,
          displayLabel,
          used: excludedSet.has(p.id),
        };
      });
    }

    if (trimmed.length < 1) return [];
    return searchClubs(db, trimmed, 8).map((c) => ({
      id: c.id,
      name: c.name,
      displayLabel: c.name,
      used: excludedSet.has(c.id),
    }));
  }, [db, mode, query, excludedSet]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, mode]);

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputRef.current?.focus();
    }
  }, [autoFocus, disabled]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  function commitSelection(item: { id: string; name: string; used: boolean }) {
    if (disabled || item.used) return;
    onSelect({ id: item.id, name: item.name });
    setQuery('');
    setOpen(false);
  }

  const defaultPlaceholder =
    mode === 'club'
      ? 'Ortak Kulüp Ara... (ör. Galatasaray, Inter, Real Madrid)'
      : 'Futbolcu Ara... (en az 2 harf yaz)';

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-3.5 text-sm select-none">
          {mode === 'club' ? '🏟️' : '⚽'}
        </span>
        <input
          ref={inputRef}
          type="text"
          value={query}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!open || results.length === 0) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setHighlightIdx((prev) => (prev + 1) % results.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlightIdx((prev) => (prev - 1 + results.length) % results.length);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const chosen = results[highlightIdx];
              if (chosen && !chosen.used) {
                commitSelection(chosen);
              }
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder={placeholder || defaultPlaceholder}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="w-full min-w-0 pl-10 pr-10 py-3 rounded-2xl bg-white dark:bg-[#18181b] border-2 border-zinc-300 dark:border-zinc-700 focus:border-emerald-500 dark:focus:border-emerald-400 text-sm font-bold text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none transition disabled:opacity-50"
        />
        {query && !disabled && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Aramayı temizle"
            className="absolute right-3 w-6 h-6 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 text-xs font-black flex items-center justify-center cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>

      {selectedEntity && (
        <div className="mt-2 px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/35 text-emerald-900 dark:text-emerald-200 text-xs font-extrabold flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-2 min-w-0">
          <span className="min-w-0 flex-1 break-words leading-snug">
            ✓ Seçimin: <b>{selectedEntity.name}</b>
          </span>
          <span className="text-[10px] font-bold opacity-80 shrink-0">
            Süre bitene kadar değiştirebilirsin
          </span>
        </div>
      )}

      {open && !disabled && query.trim().length >= (mode === 'club' ? 1 : 2) && (
        <div
          role="listbox"
          className="absolute left-0 right-0 mt-1.5 z-40 rounded-2xl bg-white dark:bg-[#18181b] border border-zinc-300 dark:border-zinc-700 shadow-xl overflow-hidden max-h-64 overflow-y-auto"
        >
          {results.length === 0 ? (
            <div className="px-4 py-3 text-xs font-semibold text-zinc-500 dark:text-zinc-400 text-center">
              {mode === 'club'
                ? 'Eşleşen kulüp bulunamadı.'
                : 'Eşleşen futbolcu bulunamadı — farklı bir yazılış dene.'}
            </div>
          ) : (
            results.map((item, idx) => {
              const isHighlighted = idx === highlightIdx;
              const isSelected = selectedEntity?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  disabled={item.used}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitSelection(item);
                  }}
                  className={`w-full min-w-0 px-4 py-2.5 text-left text-sm font-bold flex items-center justify-between gap-2 border-b last:border-b-0 border-zinc-100 dark:border-zinc-800/80 transition ${
                    item.used
                      ? 'opacity-45 cursor-not-allowed bg-zinc-50 dark:bg-zinc-900/50 text-zinc-500'
                      : isHighlighted
                      ? 'bg-emerald-500/15 text-emerald-950 dark:text-emerald-100 cursor-pointer'
                      : 'text-zinc-900 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 cursor-pointer'
                  }`}
                >
                  <span className="min-w-0 flex-1 break-words leading-snug">{item.displayLabel}</span>
                  {item.used ? (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 shrink-0">
                      Kullanıldı
                    </span>
                  ) : isSelected ? (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500 text-zinc-950 shrink-0">
                      Seçili
                    </span>
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
