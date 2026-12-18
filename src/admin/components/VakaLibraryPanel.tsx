import { useEffect, useMemo, useState } from 'react';
import { BUILTIN_VAKA_CASES } from '../../games/vaka-404/cases';
import type { VakaCase, VakaCaseStatus, VakaDifficulty } from '../../games/vaka-404/types';
import { validateVakaCase } from '../../games/vaka-404/validator';
import {
  deleteVakaCaseAsAdmin,
  generateVakaCaseDraftAsAdmin,
  saveVakaCaseAsAdmin,
  subscribeVakaCases,
} from '../adminService';

interface VakaLibraryPanelProps {
  adminEmail: string;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type LibrarySection = 'list' | 'ai-draft' | 'json';

const THEME_PRESETS = [
  'Boğaz’da Yalı Daveti',
  'Tarihi Otelde Kayıp Elmas',
  'Üniversite Laboratuvarında Sabotaj',
  'Film Setinde Gizemli Kaza',
  'Lüks Yat Gezisinde Şantaj',
  'Antika Müzayedesinde Sahte Tablo',
];

const STATUS_META: Record<VakaCaseStatus, { label: string; activeBtn: string; pill: string }> = {
  active: {
    label: 'Aktif',
    activeBtn: 'bg-emerald-500 text-zinc-950 border-emerald-500',
    pill: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
  },
  maintenance: {
    label: 'Bakımda',
    activeBtn: 'bg-amber-400 text-zinc-950 border-amber-400',
    pill: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
  },
  hidden: {
    label: 'Gizli',
    activeBtn: 'bg-zinc-700 dark:bg-zinc-200 text-white dark:text-zinc-950 border-zinc-700',
    pill: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 border-zinc-400/35',
  },
};

const DIFF_LABEL: Record<VakaDifficulty, string> = {
  easy: '🌱 Kolay',
  medium: '⚡ Orta',
  hard: '🔥 Zor',
};

const SAMPLE_CASE_TEMPLATE: VakaCase = {
  id: 'vaka-ornek-taslak',
  title: 'Örnek Vaka Başlığı',
  subtitle: 'Tek cümlelik merak uyandıran alt başlık',
  difficulty: 'medium',
  estimatedMinutes: 10,
  themeTag: 'Gizem',
  isBuiltIn: false,
  status: 'active',
  summary:
    'Olayın geçtiği yer, zaman ve ana gizem hakkında 3-4 cümlelik net özet. Şüphelilerin aynı mekânda olduğu vurgulanır.',
  suspects: [
    { id: 's1', name: 'Şüpheli Bir', role: 'Rol 1', avatarEmoji: '🎭', shortBio: 'Kısa profil 1.' },
    { id: 's2', name: 'Şüpheli İki', role: 'Rol 2', avatarEmoji: '💼', shortBio: 'Kısa profil 2.' },
    { id: 's3', name: 'Şüpheli Üç', role: 'Rol 3', avatarEmoji: '🔑', shortBio: 'Kısa profil 3.' },
    { id: 's4', name: 'Şüpheli Dört', role: 'Rol 4', avatarEmoji: '📸', shortBio: 'Kısa profil 4.' },
  ],
  folders: [
    {
      id: 'f1',
      title: 'Kamera Kayıtları',
      icon: '📹',
      clues: [
        { id: 'f1_c1', timeTag: '21:00', subjectTag: 'Giriş', text: 'İlk kısa delil kartı metni burada yer alır.' },
        { id: 'f1_c2', timeTag: '21:15', subjectTag: 'Koridor', text: 'İkinci kısa delil kartı metni burada yer alır.' },
        { id: 'f1_c3', timeTag: '21:30', subjectTag: 'Kasa', text: 'Üçüncü kısa delil kartı metni burada yer alır.' },
        { id: 'f1_c4', timeTag: '21:45', subjectTag: 'Çıkış', text: 'Dördüncü kısa delil kartı metni burada yer alır.' },
      ],
    },
    {
      id: 'f2',
      title: 'İfade Tutanakları',
      icon: '🗣️',
      clues: [
        { id: 'f2_c1', subjectTag: 'Şüpheli 1', text: 'Birinci şüphelinin kısa zaman beyanı yer alır.' },
        { id: 'f2_c2', subjectTag: 'Şüpheli 2', text: 'İkinci şüphelinin kısa zaman beyanı yer alır.' },
        { id: 'f2_c3', subjectTag: 'Şüpheli 3', text: 'Üçüncü şüphelinin kısa zaman beyanı yer alır.' },
        { id: 'f2_c4', subjectTag: 'Şüpheli 4', text: 'Dördüncü şüphelinin kısa zaman beyanı yer alır.' },
      ],
    },
    {
      id: 'f3',
      title: 'Dijital & Telefon Kayıtları',
      icon: '📱',
      clues: [
        { id: 'f3_c1', timeTag: '21:10', subjectTag: 'Wi-Fi', text: 'Birinci dijital kayıt burada yer alır.' },
        { id: 'f3_c2', timeTag: '21:20', subjectTag: 'Mesaj', text: 'İkinci dijital kayıt burada yer alır.' },
        { id: 'f3_c3', timeTag: '21:35', subjectTag: 'Kart', text: 'Üçüncü dijital kayıt burada yer alır.' },
        { id: 'f3_c4', timeTag: '21:50', subjectTag: 'Arama', text: 'Dördüncü dijital kayıt burada yer alır.' },
      ],
    },
    {
      id: 'f4',
      title: 'Fiziksel Bulgular',
      icon: '🧪',
      clues: [
        { id: 'f4_c1', subjectTag: 'İz 1', text: 'Birinci fiziksel bulgu burada yer alır.' },
        { id: 'f4_c2', subjectTag: 'İz 2', text: 'İkinci fiziksel bulgu burada yer alır.' },
        { id: 'f4_c3', subjectTag: 'İz 3', text: 'Üçüncü fiziksel bulgu burada yer alır.' },
        { id: 'f4_c4', subjectTag: 'İz 4', text: 'Dördüncü fiziksel bulgu burada yer alır.' },
      ],
    },
  ],
  hints: [
    'Hafif yönlendirme yapan birinci yardımcı ipucu metni.',
    'Çelişen iki klasöre doğrudan işaret eden ikinci ipucu metni.',
  ],
  questions: {
    culpritId: 's2',
    evidenceOptions: [
      { id: 'e1', label: 'Birinci delil seçeneği' },
      { id: 'e2', label: 'Doğru kesin delil seçeneği' },
      { id: 'e3', label: 'Üçüncü delil seçeneği' },
      { id: 'e4', label: 'Dördüncü delil seçeneği' },
    ],
    correctEvidenceId: 'e2',
    motiveOptions: [
      { id: 'm1', label: 'Birinci motivasyon seçeneği' },
      { id: 'm2', label: 'İkinci motivasyon seçeneği' },
      { id: 'm3', label: 'Doğru motivasyon seçeneği' },
      { id: 'm4', label: 'Dördüncü motivasyon seçeneği' },
    ],
    correctMotiveId: 'm3',
  },
  resolutionStory: {
    keyContradiction: 'İki farklı klasördeki hangi kayıtların doğrudan çeliştiğini anlatan özet.',
    steps: [
      'Birinci kronolojik çözüm adımı.',
      'İkinci kronolojik çözüm adımı.',
      'Üçüncü kronolojik çözüm adımı.',
    ],
  },
};

export function VakaLibraryPanel({ adminEmail, onNotify }: VakaLibraryPanelProps) {
  const [section, setSection] = useState<LibrarySection>('list');
  const [cases, setCases] = useState<VakaCase[]>(BUILTIN_VAKA_CASES);
  const [remoteIds, setRemoteIds] = useState<Set<string>>(new Set());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // AI Taslak Üretici state
  const [aiTheme, setAiTheme] = useState<string>(THEME_PRESETS[0]);
  const [aiDifficulty, setAiDifficulty] = useState<VakaDifficulty>('medium');
  const [aiNotes, setAiNotes] = useState<string>('');
  const [generating, setGenerating] = useState<boolean>(false);
  const [draftJsonText, setDraftJsonText] = useState<string>('');
  const [draftModel, setDraftModel] = useState<string>('');
  const [publishingDraft, setPublishingDraft] = useState<boolean>(false);

  // JSON İçe / Dışa Aktar state
  const [importJsonText, setImportJsonText] = useState<string>('');
  const [savingImport, setSavingImport] = useState<boolean>(false);
  const [copiedTemplate, setCopiedTemplate] = useState<boolean>(false);

  useEffect(() => {
    const unsub = subscribeVakaCases(
      (merged, rIds) => {
        setCases(merged);
        setRemoteIds(rIds);
      },
      () => {
        onNotify('Vaka kütüphanesi dinlenirken hata oluştu.', 'error');
      }
    );
    return () => unsub();
  }, [onNotify]);

  // AI taslak canlı şema doğrulama
  const draftValidation = useMemo(() => {
    if (!draftJsonText.trim()) return null;
    try {
      const parsed = JSON.parse(draftJsonText) as unknown;
      return validateVakaCase(parsed);
    } catch {
      return {
        valid: false,
        errors: ['JSON sözdizimi hatası: Geçerli bir JSON nesnesi olmalı.'],
      };
    }
  }, [draftJsonText]);

  // JSON import canlı şema doğrulama
  const importValidation = useMemo(() => {
    if (!importJsonText.trim()) return null;
    try {
      const parsed = JSON.parse(importJsonText) as unknown;
      return validateVakaCase(parsed);
    } catch {
      return {
        valid: false,
        errors: ['JSON sözdizimi hatası: Geçerli bir JSON nesnesi olmalı.'],
      };
    }
  }, [importJsonText]);

  async function handleStatusChange(vaka: VakaCase, nextStatus: VakaCaseStatus) {
    setBusyId(vaka.id);
    try {
      await saveVakaCaseAsAdmin({ ...vaka, status: nextStatus }, adminEmail);
      onNotify(`"${vaka.title}" durumu "${STATUS_META[nextStatus].label}" yapıldı.`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Vaka durumu kaydedilemedi.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteCase(vaka: VakaCase) {
    setBusyId(vaka.id);
    try {
      await deleteVakaCaseAsAdmin(vaka.id);
      onNotify(
        vaka.isBuiltIn
          ? `"${vaka.title}" yerleşik varsayılan haline sıfırlandı.`
          : `"${vaka.title}" kütüphaneden silindi.`,
        'info'
      );
    } catch {
      onNotify('Vaka silinirken hata oluştu.', 'error');
    } finally {
      setBusyId(null);
    }
  }

  function handleLoadIntoEditor(vaka: VakaCase) {
    setImportJsonText(JSON.stringify(vaka, null, 2));
    setSection('json');
    onNotify(`"${vaka.title}" JSON editörüne yüklendi.`, 'info');
  }

  async function handleGenerateAiDraft() {
    if (generating) return;
    setGenerating(true);
    try {
      const res = await generateVakaCaseDraftAsAdmin({
        theme: aiTheme.trim() || THEME_PRESETS[0],
        difficulty: aiDifficulty,
        customNotes: aiNotes.trim(),
      });
      setDraftJsonText(JSON.stringify(res.caseDraft, null, 2));
      setDraftModel(res.model || '');
      onNotify('AI vaka taslağı oluşturuldu — inceleyip canlıya alabilirsin.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Vaka taslağı üretilemedi.',
        'error'
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handlePublishAiDraft() {
    if (!draftValidation?.valid || !draftValidation.normalized || publishingDraft) return;
    setPublishingDraft(true);
    try {
      const saved = await saveVakaCaseAsAdmin(
        { ...draftValidation.normalized, isBuiltIn: false, status: 'active' },
        adminEmail
      );
      onNotify(`"${saved.title}" canlıya alındı ve oyunculara açıldı!`, 'success');
      setDraftJsonText('');
      setSection('list');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Taslak kaydedilemedi.',
        'error'
      );
    } finally {
      setPublishingDraft(false);
    }
  }

  async function handleSaveImportedJson() {
    if (!importValidation?.valid || !importValidation.normalized || savingImport) return;
    setSavingImport(true);
    try {
      const saved = await saveVakaCaseAsAdmin(importValidation.normalized, adminEmail);
      onNotify(`"${saved.title}" Firestore vaka kütüphanesine kaydedildi.`, 'success');
      setSection('list');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Vaka kaydedilemedi.',
        'error'
      );
    } finally {
      setSavingImport(false);
    }
  }

  async function handleCopyTemplate() {
    const text = JSON.stringify(SAMPLE_CASE_TEMPLATE, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTemplate(true);
      setTimeout(() => setCopiedTemplate(false), 1800);
      onNotify('Örnek Vaka JSON şablonu panoya kopyalandı.', 'info');
    } catch {
      setImportJsonText(text);
      onNotify('Şablon doğrudan metin alanına yapıştırıldı.', 'info');
    }
  }

  const activeCount = cases.filter((c) => (c.status || 'active') === 'active').length;
  const customCount = cases.filter((c) => !c.isBuiltIn).length;

  return (
    <div className="space-y-4">
      {/* Üst İstatistik & Alt Bölüm Seçici */}
      <div className="p-3.5 rounded-2xl bg-amber-500/8 border border-amber-400/35 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-black text-zinc-900 dark:text-white">
            🗂️ Vaka 404 — Vaka Kütüphanesi
          </div>
          <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
            Toplam <strong>{cases.length}</strong> vaka •{' '}
            <strong className="text-emerald-600 dark:text-emerald-400">{activeCount} aktif</strong>{' '}
            • <strong>{customCount} özel</strong> (Firestore{' '}
            <code className="font-mono">vaka_cases</code>)
          </div>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 gap-1">
          {[
            { id: 'list' as LibrarySection, label: `📚 Kayıtlı (${cases.length})` },
            { id: 'ai-draft' as LibrarySection, label: '✨ AI Taslak Üretici' },
            { id: 'json' as LibrarySection, label: '📋 JSON İçe / Dışa' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                section === tab.id
                  ? 'bg-amber-500 text-zinc-950 shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. KAYITLI VAKALAR */}
      {section === 'list' && (
        <div className="space-y-2.5">
          {cases.map((vaka) => {
            const st: VakaCaseStatus = vaka.status || 'active';
            const isExpanded = expandedId === vaka.id;
            const isRemote = remoteIds.has(vaka.id);
            const culprit = vaka.suspects.find((s) => s.id === vaka.questions.culpritId);
            const evidence = vaka.questions.evidenceOptions.find(
              (e) => e.id === vaka.questions.correctEvidenceId
            );
            const motive = vaka.questions.motiveOptions.find(
              (m) => m.id === vaka.questions.correctMotiveId
            );
            const totalClues = vaka.folders.reduce((sum, f) => sum + f.clues.length, 0);

            return (
              <div
                key={vaka.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-black text-zinc-900 dark:text-white">
                        {vaka.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_META[st].pill}`}
                      >
                        {STATUS_META[st].label}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                        {DIFF_LABEL[vaka.difficulty]}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          vaka.isBuiltIn
                            ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                            : 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300'
                        }`}
                      >
                        {vaka.isBuiltIn ? 'Yerleşik' : 'Özel Vaka'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
                      {vaka.subtitle}
                    </p>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono">
                      ID: {vaka.id} • {vaka.folders.length} klasör • {totalClues} kart • ~
                      {vaka.estimatedMinutes} dk
                    </div>
                  </div>

                  {/* Aktif / Bakımda / Gizli */}
                  <div className="inline-flex p-0.5 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 shrink-0">
                    {(['active', 'maintenance', 'hidden'] as VakaCaseStatus[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        disabled={busyId === vaka.id}
                        onClick={() => void handleStatusChange(vaka, s)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition cursor-pointer ${
                          st === s
                            ? STATUS_META[s].activeBtn
                            : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        {STATUS_META[s].label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Aksiyon Çubuğu */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : vaka.id)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-amber-400 cursor-pointer"
                  >
                    {isExpanded ? '🙈 Çözümü Gizle' : '🕵️ Fail & Çözüm Önizleme'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadIntoEditor(vaka)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-indigo-400 cursor-pointer"
                  >
                    ✏️ JSON Düzenle
                  </button>
                  {isRemote && (
                    <button
                      type="button"
                      disabled={busyId === vaka.id}
                      onClick={() => void handleDeleteCase(vaka)}
                      className="ml-auto px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-500/12 border border-rose-500/35 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                    >
                      {vaka.isBuiltIn ? '↺ Varsayılana Sıfırla' : '🗑️ Sil'}
                    </button>
                  )}
                </div>

                {/* Genişletilmiş Fail / Çelişki / 4 Klasör Spoiler Önizlemesi */}
                {isExpanded && (
                  <div className="rounded-xl bg-white dark:bg-zinc-950 border border-amber-400/40 p-3 space-y-2.5 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-400/30">
                        <div className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-300">
                          Gerçek Fail
                        </div>
                        <div className="font-black text-zinc-900 dark:text-white mt-0.5">
                          {culprit ? `${culprit.avatarEmoji} ${culprit.name}` : '-'}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-400/30">
                        <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                          Kesin Delil
                        </div>
                        <div className="font-bold text-zinc-800 dark:text-zinc-200 mt-0.5">
                          {evidence?.label || '-'}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-indigo-500/10 border border-indigo-400/30">
                        <div className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
                          Motivasyon
                        </div>
                        <div className="font-bold text-zinc-800 dark:text-zinc-200 mt-0.5">
                          {motive?.label || '-'}
                        </div>
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                      <div className="font-extrabold text-amber-800 dark:text-amber-300 mb-1">
                        ⚡ Kritik Çelişki
                      </div>
                      <p className="text-zinc-700 dark:text-zinc-300 leading-relaxed">
                        {vaka.resolutionStory.keyContradiction}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {vaka.folders.map((f) => (
                        <div
                          key={f.id}
                          className="p-2 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
                        >
                          <div className="font-extrabold text-zinc-900 dark:text-white mb-1">
                            {f.icon} {f.title} ({f.clues.length} kart)
                          </div>
                          <ul className="space-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                            {f.clues.map((c) => (
                              <li key={c.id}>
                                {c.timeTag ? `[${c.timeTag}] ` : ''}
                                {c.text}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 2. ✨ AI VAKA TASLAK ÜRETİCİ */}
      {section === 'ai-draft' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              1. Tema & Zorluk Belirle
            </div>

            <div className="flex flex-wrap gap-1.5">
              {THEME_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAiTheme(preset)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                    aiTheme === preset
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-indigo-400'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                  Tema / Mekân
                </label>
                <input
                  type="text"
                  value={aiTheme}
                  onChange={(e) => setAiTheme(e.target.value)}
                  placeholder="Örn. Kapadokya Balon Turunda Kayıp Kasa"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                  Zorluk
                </label>
                <select
                  value={aiDifficulty}
                  onChange={(e) => setAiDifficulty(e.target.value as VakaDifficulty)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white"
                >
                  <option value="easy">🌱 Kolay</option>
                  <option value="medium">⚡ Orta</option>
                  <option value="hard">🔥 Zor</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                Opsiyonel Özel Notlar (Arkadaş isimleri, özel kurgu, ortam detayı...)
              </label>
              <textarea
                rows={2}
                value={aiNotes}
                onChange={(e) => setAiNotes(e.target.value)}
                placeholder="Örn. Şüphelilerden birinin adı Mert olsun, olay elektrik kesintisinde yaşansın."
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateAiDraft()}
              className="px-4 py-2.5 rounded-xl text-xs font-black bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white shadow-sm transition cursor-pointer"
            >
              {generating ? '⏳ Taslak Üretiliyor (10-20 sn)...' : '✨ Taslak Üret'}
            </button>
          </div>

          {/* Üretilen Taslak Önizleme & Canlıya Alma */}
          {draftJsonText && (
            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-zinc-900 dark:text-white">
                    2. Taslak Önizleme & Şema Doğrulama
                  </span>
                  {draftModel && (
                    <span className="text-[10px] font-mono text-zinc-400">{draftModel}</span>
                  )}
                </div>
                {draftValidation && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-black border ${
                      draftValidation.valid
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40'
                    }`}
                  >
                    {draftValidation.valid
                      ? '✅ Geçerli Vaka Şeması'
                      : `❌ ${draftValidation.errors.length} Hata`}
                  </span>
                )}
              </div>

              {draftValidation?.valid && draftValidation.normalized && (
                <div className="rounded-xl bg-amber-500/8 border border-amber-400/40 p-3 text-xs space-y-1.5">
                  <div className="font-black text-zinc-900 dark:text-white">
                    {draftValidation.normalized.title} — {draftValidation.normalized.subtitle}
                  </div>
                  <div className="text-zinc-700 dark:text-zinc-300">
                    <strong>Fail:</strong>{' '}
                    {
                      draftValidation.normalized.suspects.find(
                        (s) => s.id === draftValidation.normalized!.questions.culpritId
                      )?.name
                    }{' '}
                    • <strong>Klasörler:</strong>{' '}
                    {draftValidation.normalized.folders
                      .map((f) => `${f.icon} ${f.title} (${f.clues.length})`)
                      .join(', ')}
                  </div>
                  <div className="text-amber-900 dark:text-amber-200">
                    <strong>⚡ Çelişki:</strong>{' '}
                    {draftValidation.normalized.resolutionStory.keyContradiction}
                  </div>
                </div>
              )}

              {draftValidation && !draftValidation.valid && (
                <ul className="rounded-xl bg-rose-500/10 border border-rose-400/40 p-3 text-[11px] text-rose-700 dark:text-rose-300 space-y-1 list-disc list-inside">
                  {draftValidation.errors.slice(0, 8).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}

              <div>
                <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">
                  Ham JSON (istersen düzenleyip canlıya alabilirsin)
                </label>
                <textarea
                  rows={12}
                  value={draftJsonText}
                  onChange={(e) => setDraftJsonText(e.target.value)}
                  className="w-full p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDraftJsonText('')}
                  className="px-3 py-2 rounded-xl text-xs font-bold text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  Temizle
                </button>
                <button
                  type="button"
                  disabled={!draftValidation?.valid || publishingDraft}
                  onClick={() => void handlePublishAiDraft()}
                  className="px-4 py-2 rounded-xl text-xs font-black bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 shadow-sm cursor-pointer"
                >
                  {publishingDraft ? 'Kaydediliyor...' : '🚀 Canlıya Al'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. 📋 JSON İÇE / DIŞA AKTAR */}
      {section === 'json' && (
        <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-black text-zinc-900 dark:text-white">
              📋 Vaka JSON İçe / Dışa Aktar
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyTemplate()}
                className="px-3 py-1.5 rounded-xl text-[11px] font-extrabold bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-amber-400 cursor-pointer"
              >
                {copiedTemplate ? '✓ Kopyalandı!' : '📋 Örnek Şablonu Kopyala'}
              </button>
              <button
                type="button"
                onClick={() => setImportJsonText(JSON.stringify(SAMPLE_CASE_TEMPLATE, null, 2))}
                className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-indigo-400 cursor-pointer"
              >
                Şablonu Doldur
              </button>
            </div>
          </div>

          <textarea
            rows={14}
            value={importJsonText}
            onChange={(e) => setImportJsonText(e.target.value)}
            placeholder="VakaCase JSON nesnesini buraya yapıştır..."
            className="w-full p-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 font-mono text-[11px] text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
          />

          {importValidation && (
            <div
              className={`p-3 rounded-xl border text-xs ${
                importValidation.valid
                  ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/40 text-rose-700 dark:text-rose-300'
              }`}
            >
              {importValidation.valid && importValidation.normalized ? (
                <div className="font-bold">
                  ✅ Şema geçerli: <strong>{importValidation.normalized.title}</strong> (ID:{' '}
                  <code className="font-mono">{importValidation.normalized.id}</code>)
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="font-extrabold">
                    ❌ Şema Hatası ({importValidation.errors.length}):
                  </div>
                  <ul className="list-disc list-inside text-[11px] space-y-0.5">
                    {importValidation.errors.slice(0, 8).map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={!importValidation?.valid || savingImport}
              onClick={() => void handleSaveImportedJson()}
              className="px-4 py-2 rounded-xl text-xs font-black bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 shadow-sm cursor-pointer"
            >
              {savingImport ? 'Kaydediliyor...' : '💾 Vakayı Kaydet'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
