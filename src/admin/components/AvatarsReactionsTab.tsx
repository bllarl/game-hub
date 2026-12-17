import { useState } from 'react';
import {
  getDefaultAvatars,
  getDefaultReactions,
  REACTION_SOUND_OPTIONS,
  type AvatarConfig,
  type GlobalAppConfig,
  type ReactionConfig,
} from '../../core/configSchema';
import { playReactionSound, type ReactionSoundEffect } from '../../core/sound';

interface AvatarsReactionsTabProps {
  draft: GlobalAppConfig;
  onChangeDraft: (updater: (prev: GlobalAppConfig) => GlobalAppConfig) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type SubSection = 'avatars' | 'reactions';

export function AvatarsReactionsTab({
  draft,
  onChangeDraft,
  onNotify,
}: AvatarsReactionsTabProps) {
  const [section, setSection] = useState<SubSection>('avatars');

  const avatars = [...draft.avatars].sort((a, b) => a.sortOrder - b.sortOrder);
  const reactions = [...draft.reactions].sort((a, b) => a.sortOrder - b.sortOrder);
  const activeAvatarCount = avatars.filter((a) => a.status === 'active').length;
  const activeReactionCount = reactions.filter((r) => r.status === 'active').length;

  function updateAvatars(updater: (list: AvatarConfig[]) => AvatarConfig[]) {
    onChangeDraft((prev) => {
      const next = updater([...prev.avatars].sort((a, b) => a.sortOrder - b.sortOrder)).map(
        (item, idx) => ({ ...item, sortOrder: idx + 1 })
      );
      return { ...prev, avatars: next };
    });
  }

  function updateReactions(updater: (list: ReactionConfig[]) => ReactionConfig[]) {
    onChangeDraft((prev) => {
      const next = updater([...prev.reactions].sort((a, b) => a.sortOrder - b.sortOrder)).map(
        (item, idx) => ({ ...item, sortOrder: idx + 1 })
      );
      return { ...prev, reactions: next };
    });
  }

  function handleToggleAvatarStatus(id: string) {
    const target = avatars.find((a) => a.id === id);
    if (!target) return;
    if (target.status === 'active' && activeAvatarCount <= 1) {
      onNotify('En az 1 aktif avatar kalmalıdır.', 'info');
      return;
    }

    updateAvatars((list) => {
      const next = list.map((a) =>
        a.id === id
          ? {
              ...a,
              status: (a.status === 'active' ? 'hidden' : 'active') as 'active' | 'hidden',
              ...(a.status === 'active' ? { isDefault: undefined } : {}),
            }
          : a
      );
      const hasDefault = next.some((a) => a.status === 'active' && a.isDefault);
      if (!hasDefault) {
        const firstActive = next.find((a) => a.status === 'active');
        if (firstActive) firstActive.isDefault = true;
      }
      return next;
    });
  }

  function handleSetDefaultAvatar(id: string) {
    updateAvatars((list) =>
      list.map((a) => ({
        ...a,
        isDefault: a.id === id && a.status === 'active' ? true : undefined,
      }))
    );
  }

  function handleMoveAvatar(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= avatars.length) return;
    updateAvatars((list) => {
      const copy = [...list];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  }

  function handleToggleReactionStatus(id: string) {
    updateReactions((list) =>
      list.map((r) =>
        r.id === id
          ? {
              ...r,
              status: (r.status === 'active' ? 'hidden' : 'active') as 'active' | 'hidden',
            }
          : r
      )
    );
  }

  function handleMoveReaction(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= reactions.length) return;
    updateReactions((list) => {
      const copy = [...list];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  }

  return (
    <div className="space-y-4">
      {/* ÜST ÖZET & ALT SEKME SEÇİCİ */}
      <div className="p-4 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-black text-zinc-900 dark:text-white">
            🎭 Avatarlar & Reaksiyonlar Stüdyosu
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Giriş avatar havuzunu ve oda içi canlı tepki çubuğunu tek tıkla yönetin. Değişiklikler alttaki "Canlıya Kaydet" çubuğuyla anında yayınlanır.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setSection('avatars')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              section === 'avatars'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            🐵 Avatarlar ({activeAvatarCount}/{avatars.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('reactions')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              section === 'reactions'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
            }`}
          >
            ⚡ Reaksiyonlar ({activeReactionCount}/{reactions.length})
          </button>
        </div>
      </div>

      {/* 1. AVATARLAR YÖNETİMİ */}
      {section === 'avatars' && (
        <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Oyuncu Avatar Havuzu
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Gizli avatarlar giriş ekranında görünmez; eski 🐙 Ahtapot seçili kullanıcılar otomatik 🐵 Maymun avatarına geçirilir.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onChangeDraft((prev) => ({ ...prev, avatars: getDefaultAvatars() }));
                onNotify('Avatar listesi varsayılana sıfırlandı (taslakta).', 'info');
              }}
              className="px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer shrink-0"
            >
              ↺ Avatarları Sıfırla
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {avatars.map((item, idx) => {
              const isActive = item.status === 'active';
              return (
                <div
                  key={item.id}
                  className={`p-3 rounded-2xl border flex items-center gap-3 transition ${
                    isActive
                      ? 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800'
                      : 'bg-zinc-100/70 dark:bg-zinc-900/35 border-dashed border-zinc-300 dark:border-zinc-800 opacity-75'
                  }`}
                >
                  {/* Sıralama */}
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveAvatar(idx, -1)}
                      title="Yukarı taşı"
                      className="w-5 h-5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-30 text-[10px] font-black cursor-pointer"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === avatars.length - 1}
                      onClick={() => handleMoveAvatar(idx, 1)}
                      title="Aşağı taşı"
                      className="w-5 h-5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-30 text-[10px] font-black cursor-pointer"
                    >
                      ↓
                    </button>
                  </div>

                  {/* Emoji */}
                  <div className="w-11 h-11 rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-2xl shrink-0">
                    {item.emoji}
                  </div>

                  {/* İsim & Etiket */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={32}
                        value={item.label}
                        onChange={(e) =>
                          updateAvatars((list) =>
                            list.map((a) =>
                              a.id === item.id ? { ...a, label: e.target.value } : a
                            )
                          )
                        }
                        className="w-full min-w-0 px-2 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-extrabold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono text-zinc-400">{item.id}</span>
                      {item.id === 'monkey' && (
                        <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-black">
                          YENİ
                        </span>
                      )}
                      {item.id === 'octopus' && !isActive && (
                        <span className="px-1.5 py-0.2 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[9px] font-bold">
                          → Maymun'a yönlenir
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Kontroller */}
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleAvatarStatus(item.id)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition cursor-pointer ${
                        isActive
                          ? 'bg-emerald-500 text-zinc-950 border-emerald-500'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      {isActive ? '✅ Aktif' : '🙈 Gizli'}
                    </button>
                    <button
                      type="button"
                      disabled={!isActive || Boolean(item.isDefault)}
                      onClick={() => handleSetDefaultAvatar(item.id)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition ${
                        item.isDefault && isActive
                          ? 'bg-indigo-600 text-white border-indigo-600 cursor-default'
                          : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-indigo-400 disabled:opacity-35 cursor-pointer'
                      }`}
                    >
                      {item.isDefault && isActive ? '⭐ Varsayılan' : 'Varsayılan Yap'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. REAKSİYONLAR YÖNETİMİ */}
      {section === 'reactions' && (
        <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200/90 dark:border-zinc-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Oda İçi Canlı Tepki Çubuğu
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Aktif tepkilerin sırasını, adını ve ses efektini yönetin. Özel görsel tepkiler (Şapka, Maymun) şeffaf PNG sticker olarak görünür.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onChangeDraft((prev) => ({ ...prev, reactions: getDefaultReactions() }));
                onNotify('Reaksiyon listesi varsayılana sıfırlandı (taslakta).', 'info');
              }}
              className="px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer shrink-0"
            >
              ↺ Reaksiyonları Sıfırla
            </button>
          </div>

          {/* CANLI ÇUBUK ÖNİZLEMESİ */}
          <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              👀 Oyuncu Tepki Çubuğu Önizlemesi
            </span>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white dark:bg-[#18181b] border border-zinc-200 dark:border-zinc-700 shadow-sm">
              {reactions
                .filter((r) => r.status === 'active')
                .map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    title={`${r.label} (sesi dinle)`}
                    onClick={() => playReactionSound(r.sound)}
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
                  >
                    {r.assetPath ? (
                      <img
                        src={r.assetPath}
                        alt={r.label}
                        className="w-6 h-6 object-contain"
                      />
                    ) : (
                      <span className="text-base leading-none">{r.icon}</span>
                    )}
                  </button>
                ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {reactions.map((item, idx) => {
              const isActive = item.status === 'active';
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                    isActive
                      ? 'bg-zinc-50 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800'
                      : 'bg-zinc-100/70 dark:bg-zinc-900/35 border-dashed border-zinc-300 dark:border-zinc-800 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {/* Sıralama */}
                    <div className="flex flex-col gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveReaction(idx, -1)}
                        title="Yukarı taşı"
                        className="w-5 h-5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-30 text-[10px] font-black cursor-pointer"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === reactions.length - 1}
                        onClick={() => handleMoveReaction(idx, 1)}
                        title="Aşağı taşı"
                        className="w-5 h-5 rounded bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 disabled:opacity-30 text-[10px] font-black cursor-pointer"
                      >
                        ↓
                      </button>
                    </div>

                    {/* Önizleme Kartı */}
                    <div className="w-12 h-12 rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0 overflow-hidden">
                      {item.assetPath ? (
                        <img
                          src={item.assetPath}
                          alt={item.label}
                          className="w-10 h-10 object-contain"
                        />
                      ) : (
                        <span className="text-2xl leading-none">{item.icon}</span>
                      )}
                    </div>

                    {/* İsim & Meta */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={32}
                          value={item.label}
                          onChange={(e) =>
                            updateReactions((list) =>
                              list.map((r) =>
                                r.id === item.id ? { ...r, label: e.target.value } : r
                              )
                            )
                          }
                          className="w-full max-w-[200px] px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-extrabold text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                        />
                        {item.id === 'monkey' && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-[10px] font-black shrink-0">
                            YENİ
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-zinc-400">
                        <span>Kod: {item.code}</span>
                        {item.assetPath && <span>• Görsel: {item.assetPath}</span>}
                      </div>
                    </div>
                  </div>

                  {/* Ses & Durum Kontrolleri */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={item.sound || 'default'}
                      onChange={(e) =>
                        updateReactions((list) =>
                          list.map((r) =>
                            r.id === item.id
                              ? { ...r, sound: e.target.value as ReactionSoundEffect }
                              : r
                          )
                        )
                      }
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      {REACTION_SOUND_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => playReactionSound(item.sound)}
                      title="Sesi test et"
                      className="px-2.5 py-1.5 rounded-xl bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[11px] font-extrabold transition cursor-pointer"
                    >
                      🔊
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleReactionStatus(item.id)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                        isActive
                          ? 'bg-emerald-500 text-zinc-950 border-emerald-500'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      {isActive ? '✅ Aktif' : '🙈 Gizli'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
