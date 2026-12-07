import { useEffect, useMemo, useState } from 'react';
import type { Player } from '../../core/types';
import {
  KEYPAD_SYMBOLS,
  MODULE_META,
  STRIP_COLOR_META,
  formatPatternGlyphs,
  formatPatternWords,
} from './generator';
import type { DynamicManualBundle, ModuleType, StripColor } from './types';

interface ExpertManualViewProps {
  manual: DynamicManualBundle;
  assignedModuleTypes: ModuleType[];
  activeModuleTypes: ModuleType[];
  expertAssignments: Record<string, ModuleType[]>;
  playersByUid: Record<string, Player>;
  currentUid: string;
  totalExpertsCount: number;
}

const STRIP_ORDER: StripColor[] = ['blue', 'yellow', 'white', 'red'];

export function ExpertManualView({
  manual,
  assignedModuleTypes,
  activeModuleTypes,
  expertAssignments,
  playersByUid,
  currentUid,
  totalExpertsCount,
}: ExpertManualViewProps) {
  // Yalnızca bu uzmanın gizli dokümanında gerçek kural verisi bulunan sekmeler açılabilir
  const ownTabs = useMemo<ModuleType[]>(() => {
    const allowed: ModuleType[] = [];
    for (const modType of assignedModuleTypes) {
      if (manual[modType] && !allowed.includes(modType)) {
        allowed.push(modType);
      }
    }
    return allowed;
  }, [assignedModuleTypes, manual]);

  const ownTabSet = useMemo(() => new Set<ModuleType>(ownTabs), [ownTabs]);

  // Üst sekme listesinde maçtaki TÜM aktif modüller görünür (atanmayanlar kilitli/disabled)
  const displayTabs = useMemo<ModuleType[]>(() => {
    const source = activeModuleTypes.length > 0 ? activeModuleTypes : ownTabs;
    const unique: ModuleType[] = [];
    for (const t of source) {
      if (!unique.includes(t)) unique.push(t);
    }
    for (const t of ownTabs) {
      if (!unique.includes(t)) unique.push(t);
    }
    return unique;
  }, [activeModuleTypes, ownTabs]);

  // Her modül türü için atanan diğer uzman adlarını çöz (yalnızca açık atama haritasından)
  const ownersByModule = useMemo(() => {
    const map: Partial<Record<ModuleType, string[]>> = {};
    for (const [exUid, modList] of Object.entries(expertAssignments || {})) {
      if (!Array.isArray(modList)) continue;
      const player = playersByUid[exUid];
      if (!player) continue;
      for (const modType of modList) {
        if (!map[modType]) map[modType] = [];
        if (exUid !== currentUid && !map[modType]!.includes(player.name)) {
          map[modType]!.push(player.name);
        }
      }
    }
    return map;
  }, [expertAssignments, playersByUid, currentUid]);

  const [activeTab, setActiveTab] = useState<ModuleType>(() => ownTabs[0] || 'wires');
  const [cipherFilter, setCipherFilter] = useState('');

  // Sahipsiz kılavuz dağıtımı, devralma veya yeni maçta aktif sekme her zaman uzmanın kendi sekmesi olsun
  useEffect(() => {
    if (ownTabs.length > 0 && !ownTabSet.has(activeTab)) {
      setActiveTab(ownTabs[0]);
    }
  }, [ownTabs, ownTabSet, activeTab]);

  // Revizyon yenilendiğinde şifre filtresini temizle
  useEffect(() => {
    setCipherFilter('');
  }, [manual.revision]);

  const cipherCodes = manual.cipher?.validCodes || [];
  const filteredCipherCodes = useMemo(() => {
    const q = cipherFilter.trim().toUpperCase();
    if (!q) return cipherCodes;
    return cipherCodes.filter((code) => code.includes(q));
  }, [cipherFilter, cipherCodes]);

  if (ownTabs.length === 0) {
    return (
      <div className="p-6 rounded-3xl bg-white/95 dark:bg-[#141418]/95 border border-zinc-200 dark:border-zinc-800 text-center space-y-2">
        <div className="text-2xl animate-pulse">📘</div>
        <div className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
          Sana atanan kılavuz sayfaları hazırlanıyor...
        </div>
      </div>
    );
  }

  const isMultiExpert = totalExpertsCount >= 2;
  const safeActiveTab: ModuleType = ownTabSet.has(activeTab) ? activeTab : ownTabs[0];

  return (
    <div className="rounded-3xl bg-white/95 dark:bg-[#141418]/95 border border-zinc-200 dark:border-zinc-800 shadow-lg overflow-hidden">
      {/* ÜST KILAVUZ BAŞLIĞI & DİNAMİK REVİZYON KODU */}
      <div className="px-4 sm:px-5 py-3.5 bg-indigo-50/80 dark:bg-indigo-950/35 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-black text-zinc-900 dark:text-white flex flex-wrap items-center gap-2">
              <span>📘 Teknik Çözüm Kılavuzu</span>
              <span className="px-2 py-0.5 rounded-lg bg-amber-500/18 text-amber-900 dark:text-amber-200 border border-amber-400/50 font-mono text-[11px] font-black">
                Kılavuz Rev. {manual.revision}
              </span>
            </div>
            <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mt-0.5">
              {isMultiExpert
                ? `Yalnızca "Sende" yazan kılavuzları açabilirsin; kilitli sekmelerde kimin sorumlu olduğu görünür.`
                : 'Bu maça özel kurallar üretildi. Tüm aktif modül kılavuzları sende!'}
            </p>
          </div>

          <span className="px-2.5 py-1 rounded-full bg-indigo-600/15 text-indigo-700 dark:text-indigo-200 border border-indigo-400/40 text-[10px] font-extrabold uppercase tracking-wider shrink-0">
            {isMultiExpert
              ? `🔒 ${ownTabs.length}/${displayTabs.length} Sende`
              : `${ownTabs.length} Aktif Kılavuz`}
          </span>
        </div>

        {/* TÜM AKTİF MODÜL SEKMELERİ: Kendine atananlar tıklanabilir ("Sende"), diğerleri kilitli & disabled */}
        <div className="flex flex-wrap items-center gap-1.5">
          {displayTabs.map((modType) => {
            const meta = MODULE_META[modType];
            const isMine = ownTabSet.has(modType);
            const active = isMine && safeActiveTab === modType;
            const otherOwners = ownersByModule[modType] || [];
            const ownerLabel =
              otherOwners.length > 0 ? otherOwners.join(', ') : 'Devrediliyor...';

            if (!isMine) {
              return (
                <button
                  key={modType}
                  type="button"
                  disabled
                  aria-disabled="true"
                  title={`${meta.title} kılavuzu ${ownerLabel} sorumluluğunda`}
                  className="max-w-full px-3 py-1.5 rounded-full text-xs font-bold border bg-zinc-100/80 dark:bg-zinc-900/55 border-zinc-200/90 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 opacity-70 cursor-not-allowed flex items-center gap-1.5 select-none"
                >
                  <span className="shrink-0">🔒</span>
                  <span className="truncate">{meta.title}</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-zinc-200/90 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-[10px] font-extrabold truncate max-w-[120px] shrink-0">
                    {ownerLabel}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={modType}
                type="button"
                onClick={() => setActiveTab(modType)}
                className={`max-w-full px-3 py-1.5 rounded-full text-xs font-extrabold border transition flex items-center gap-1.5 cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-white dark:bg-zinc-900 border-indigo-300/80 dark:border-indigo-500/45 text-zinc-800 dark:text-zinc-100 hover:border-indigo-500'
                }`}
              >
                <span className="shrink-0">{meta.icon}</span>
                <span className="truncate">{meta.title}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-black shrink-0 ${
                    active
                      ? 'bg-amber-300 text-zinc-950'
                      : 'bg-amber-400/90 text-zinc-950'
                  }`}
                >
                  Sende
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SEKME İÇERİKLERİ (YALNIZCA UZMANIN KENDİ GİZLİ KILAVUZU) */}
      <div className="p-4 sm:p-5 space-y-4">
        {/* 1. KABLO DEVRESİ */}
        {safeActiveTab === 'wires' && manual.wires && (
          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/35 text-xs font-semibold text-amber-900 dark:text-amber-200">
              💡 Önce Teknisyenden <b>toplam kablo sayısını</b>, renkleri ve gerekirse{' '}
              <b>seri numarasının son rakamının tek/çift</b> olduğunu sor. Yukarıdan aşağıya{' '}
              <b>ilk uyan kural</b> geçerlidir.
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['4', '5', '6'] as const).map((countKey) => {
                const rules = manual.wires?.rulesByCount[countKey] || [];
                return (
                  <div
                    key={countKey}
                    className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2"
                  >
                    <div className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                      {countKey} Kablo Varsa
                    </div>
                    <ol className="list-decimal list-inside space-y-1.5 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                      {rules.map((rule, idx) => (
                        <li key={idx}>
                          <span>{rule.conditionText} → </span>
                          <b className="text-zinc-900 dark:text-white">{rule.actionText}</b>.
                        </li>
                      ))}
                    </ol>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. SEMBOL TUŞ TAKIMI */}
        {safeActiveTab === 'keypad' && manual.keypad && (
          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/35 text-xs font-semibold text-amber-900 dark:text-amber-200">
              💡 Teknisyenin ekranındaki <b>4 sembolün tamamını içeren tek sütunu</b> bul ve o
              sütundaki sırayla <b>yukarıdan aşağıya</b> basmasını söyle.
            </div>

            <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5">
              {manual.keypad.columns.map((colObj, colIdx) => (
                <div
                  key={colIdx}
                  className="rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 p-1.5 sm:p-2 space-y-1.5"
                >
                  <div className="text-center text-[10px] font-mono font-black uppercase text-indigo-600 dark:text-indigo-400">
                    S{colIdx + 1}
                  </div>
                  {(colObj?.symbols || []).map((symId) => {
                    const sym = KEYPAD_SYMBOLS[symId];
                    return (
                      <div
                        key={symId}
                        title={sym?.hint}
                        className="py-1.5 sm:py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex flex-col items-center justify-center text-center"
                      >
                        <span className="text-xl sm:text-2xl font-black leading-none text-zinc-900 dark:text-white">
                          {sym?.glyph || symId}
                        </span>
                        <span className="hidden sm:block text-[9px] font-semibold text-zinc-500 dark:text-zinc-400 mt-0.5 truncate max-w-full px-1">
                          {sym?.hint}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. GÜVENLİK BUTONU */}
        {safeActiveTab === 'button' && manual.button && (
          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/35 text-xs font-semibold text-amber-900 dark:text-amber-200">
              💡 Butonun <b>rengini ve yazısını</b>, gerekirse cihazdaki <b>pil sayısını</b> ve{' '}
              <b>yanan gösterge etiketini</b> sor. Yukarıdan aşağıya ilk uyan kural geçerlidir.
            </div>

            <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                1. Adım — Tek Tık mı, Basılı Tutma mı?
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">
                {manual.button.rules.map((rule, idx) => (
                  <li key={idx}>
                    <span>{rule.conditionText} → </span>
                    <b
                      className={
                        rule.action === 'tap'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-amber-700 dark:text-amber-300'
                      }
                    >
                      {rule.actionText}
                    </b>
                    .
                  </li>
                ))}
              </ol>
            </div>

            <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2.5">
              <div className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                2. Adım — Basılı Tutuluyorsa Şerit Rengine Göre Bırak
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-bold">
                {STRIP_ORDER.map((stripColor) => {
                  const meta = STRIP_COLOR_META[stripColor];
                  const digit = manual.button?.stripDigits[stripColor] || '1';
                  return (
                    <div
                      key={stripColor}
                      className={`p-2.5 rounded-xl border text-center ${meta.cardClass}`}
                    >
                      <div>
                        {meta.icon} {meta.label} Şerit
                      </div>
                      <div className="text-base font-mono font-black mt-0.5">
                        {digit} varken
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Bırakma rakamı geri sayım sayacının dakika veya saniye hanelerinin herhangi birinde
                görünüyorsa bırakmak geçerlidir.
              </p>
            </div>
          </div>
        )}

        {/* 4. ŞİFRE ÇARKI */}
        {safeActiveTab === 'cipher' && manual.cipher && (
          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/35 text-xs font-semibold text-amber-900 dark:text-amber-200">
              💡 Teknisyenden 1., 2. ve 3. sütundaki 5&apos;er harfi okumasını iste. Bu maça özel{' '}
              <b>{cipherCodes.length} geçerli koddan yalnızca 1 tanesi</b> o sütunlarla kurulabilir.
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={cipherFilter}
                onChange={(e) => setCipherFilter(e.target.value.slice(0, 3))}
                placeholder="Hızlı harf süz (ör. K veya OR)..."
                className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-mono font-bold uppercase text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
              {cipherFilter && (
                <button
                  type="button"
                  onClick={() => setCipherFilter('')}
                  className="px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-600 dark:text-zinc-300 cursor-pointer shrink-0"
                >
                  Temizle
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {filteredCipherCodes.map((code) => (
                <div
                  key={code}
                  className="py-2 px-2 rounded-xl bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 text-center font-mono text-sm font-black tracking-widest text-zinc-900 dark:text-white"
                >
                  {code}
                </div>
              ))}
            </div>
            {filteredCipherCodes.length === 0 && (
              <div className="text-center text-xs text-zinc-500 py-2">
                Bu harflerle eşleşen kod yok.
              </div>
            )}
          </div>
        )}

        {/* 5. SİNYAL / FREKANS */}
        {safeActiveTab === 'signal' && manual.signal && (
          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/35 text-xs font-semibold text-amber-900 dark:text-amber-200">
              💡 Teknisyen sinyal lambasının 4&apos;lü <b>Kısa (•)</b> / <b>Uzun (—)</b> yanış
              desenini söylesin; bu maça özel tablodan karşılık gelen <b>MHz</b> değerini ilet.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {manual.signal.entries.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-black text-amber-600 dark:text-amber-300 tracking-widest">
                        {formatPatternGlyphs(entry.pattern)}
                      </span>
                      <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                        {entry.callsign}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {formatPatternWords(entry.pattern)}
                    </div>
                  </div>

                  <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/40 font-mono text-xs font-black text-emerald-700 dark:text-emerald-300 shrink-0">
                    {entry.frequency} MHz
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
