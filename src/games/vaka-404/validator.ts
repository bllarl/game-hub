import type {
  VakaCase,
  VakaCaseStatus,
  VakaClueCard,
  VakaDifficulty,
  VakaFolder,
  VakaSuspect,
} from './types';

export interface VakaValidationResult {
  valid: boolean;
  errors: string[];
  normalized?: VakaCase;
}

function hasNestedArrayOrInvalidNumber(value: unknown, path = 'vaka'): string | null {
  if (value === undefined) return `${path} alanında tanımsız (undefined) değer var.`;
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return `${path} alanında geçersiz sayısal değer (NaN/Infinity) var.`;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (Array.isArray(value[i])) {
        return `${path}[${i}] alanında Firestore ile uyumsuz iç içe dizi bulundu.`;
      }
      const err = hasNestedArrayOrInvalidNumber(value[i], `${path}[${i}]`);
      if (err) return err;
    }
    return null;
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      const err = hasNestedArrayOrInvalidNumber(v, `${path}.${k}`);
      if (err) return err;
    }
  }
  return null;
}

function asStr(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

export function validateVakaCase(input: unknown): VakaValidationResult {
  const errors: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['Vaka verisi geçerli bir JSON nesnesi olmalıdır.'] };
  }

  const structErr = hasNestedArrayOrInvalidNumber(input);
  if (structErr) {
    errors.push(structErr);
  }

  const raw = input as Record<string, unknown>;
  const id = asStr(raw.id);
  const title = asStr(raw.title);
  const subtitle = asStr(raw.subtitle);
  const summary = asStr(raw.summary);
  const themeTag = asStr(raw.themeTag) || 'Gizem';
  const difficulty: VakaDifficulty =
    raw.difficulty === 'easy' || raw.difficulty === 'medium' || raw.difficulty === 'hard'
      ? raw.difficulty
      : 'medium';

  if (!id || !/^[a-z0-9][a-z0-9_-]{1,78}$/i.test(id)) {
    errors.push('Vaka "id" alanı zorunludur (yalnızca harf, rakam, - ve _, 2–79 karakter).');
  }
  if (title.length < 3 || title.length > 120) {
    errors.push('Vaka başlığı ("title") 3–120 karakter arasında olmalıdır.');
  }
  if (summary.length < 20 || summary.length > 1200) {
    errors.push('Olay özeti ("summary") 20–1200 karakter arasında olmalıdır.');
  }
  if (raw.difficulty !== 'easy' && raw.difficulty !== 'medium' && raw.difficulty !== 'hard') {
    errors.push('Zorluk ("difficulty") alanı "easy", "medium" veya "hard" olmalıdır.');
  }

  const estimatedMinutes = Math.round(Number(raw.estimatedMinutes) || 10);
  if (estimatedMinutes < 3 || estimatedMinutes > 45) {
    errors.push('Tahmini süre ("estimatedMinutes") 3–45 dakika arasında olmalıdır.');
  }

  const status: VakaCaseStatus =
    raw.status === 'active' || raw.status === 'hidden' || raw.status === 'maintenance'
      ? raw.status
      : 'active';

  // 1. Şüpheliler (tam 4 adet)
  const rawSuspects = Array.isArray(raw.suspects) ? raw.suspects : [];
  const suspects: VakaSuspect[] = [];
  const suspectIds = new Set<string>();
  if (rawSuspects.length !== 4) {
    errors.push(`Tam olarak 4 şüpheli bulunmalıdır (mevcut: ${rawSuspects.length}).`);
  }
  rawSuspects.forEach((s, idx) => {
    const rec = asRecord(s);
    const sid = asStr(rec.id);
    const name = asStr(rec.name);
    const role = asStr(rec.role);
    const avatarEmoji = asStr(rec.avatarEmoji) || '🕵️';
    const shortBio = asStr(rec.shortBio);
    if (!sid) errors.push(`Şüpheli #${idx + 1} için "id" eksik.`);
    else if (suspectIds.has(sid)) errors.push(`Tekrarlanan şüpheli ID: "${sid}".`);
    else suspectIds.add(sid);
    if (!name) errors.push(`Şüpheli #${idx + 1} için "name" eksik.`);
    if (!role) errors.push(`Şüpheli #${idx + 1} için "role" eksik.`);
    if (!shortBio) errors.push(`Şüpheli #${idx + 1} için "shortBio" eksik.`);
    suspects.push({
      id: sid,
      name: name.slice(0, 60),
      role: role.slice(0, 60),
      avatarEmoji: avatarEmoji.slice(0, 8),
      shortBio: shortBio.slice(0, 180),
    });
  });

  // 2. Klasörler (tam 4 adet, her birinde 4–6 kısa delil kartı)
  const rawFolders = Array.isArray(raw.folders) ? raw.folders : [];
  const folders: VakaFolder[] = [];
  const folderIds = new Set<string>();
  const allClueIds = new Set<string>();
  if (rawFolders.length !== 4) {
    errors.push(`Tam olarak 4 delil klasörü bulunmalıdır (mevcut: ${rawFolders.length}).`);
  }
  rawFolders.forEach((f, fIdx) => {
    const rec = asRecord(f);
    const fid = asStr(rec.id);
    const fTitle = asStr(rec.title);
    const icon = asStr(rec.icon) || '📂';
    const rawClues = Array.isArray(rec.clues) ? rec.clues : [];
    if (!fid) errors.push(`Klasör #${fIdx + 1} için "id" eksik.`);
    else if (folderIds.has(fid)) errors.push(`Tekrarlanan klasör ID: "${fid}".`);
    else folderIds.add(fid);
    if (!fTitle) errors.push(`Klasör #${fIdx + 1} için "title" eksik.`);
    if (rawClues.length < 4 || rawClues.length > 6) {
      errors.push(
        `"${fTitle || `Klasör #${fIdx + 1}`}" içinde 4–6 delil kartı olmalıdır (mevcut: ${rawClues.length}).`
      );
    }

    const clues: VakaClueCard[] = [];
    rawClues.forEach((c, cIdx) => {
      const crec = asRecord(c);
      const cid = asStr(crec.id);
      const text = asStr(crec.text);
      const timeTag = asStr(crec.timeTag);
      const subjectTag = asStr(crec.subjectTag);
      if (!cid) errors.push(`Klasör #${fIdx + 1} delil #${cIdx + 1} için "id" eksik.`);
      else if (allClueIds.has(cid)) errors.push(`Tekrarlanan delil ID: "${cid}".`);
      else allClueIds.add(cid);
      if (text.length < 10) {
        errors.push(`Klasör #${fIdx + 1} delil #${cIdx + 1} metni çok kısa (en az 10 karakter).`);
      } else if (text.length > 320) {
        errors.push(`Klasör #${fIdx + 1} delil #${cIdx + 1} metni çok uzun (maks 320 karakter, 1–2 kısa cümle).`);
      }
      const card: VakaClueCard = { id: cid, text };
      if (timeTag) card.timeTag = timeTag.slice(0, 32);
      if (subjectTag) card.subjectTag = subjectTag.slice(0, 40);
      clues.push(card);
    });

    folders.push({
      id: fid,
      title: fTitle.slice(0, 60),
      icon: icon.slice(0, 8),
      clues,
    });
  });

  // 3. Kademeli İpuçları (tam 2 adet)
  const rawHints = Array.isArray(raw.hints) ? raw.hints : [];
  const hints = rawHints
    .map((h) => asStr(h))
    .filter((h) => h.length > 0)
    .slice(0, 2);
  if (hints.length !== 2) {
    errors.push(`Tam olarak 2 kademeli yardımcı ipucu ("hints") bulunmalıdır (mevcut: ${rawHints.length}).`);
  }

  // 4. Final Soruları & Referans ID Tutarlılığı
  const qRec = asRecord(raw.questions);
  const culpritId = asStr(qRec.culpritId);
  if (!culpritId || !suspectIds.has(culpritId)) {
    errors.push(`"questions.culpritId" ("${culpritId}") geçerli bir şüpheli ID'si ile eşleşmelidir.`);
  }

  const parseChoiceList = (
    listRaw: unknown,
    fieldLabel: string
  ): Array<{ id: string; label: string }> => {
    const arr = Array.isArray(listRaw) ? listRaw : [];
    if (arr.length !== 4) {
      errors.push(`"${fieldLabel}" tam olarak 4 seçenek içermelidir (mevcut: ${arr.length}).`);
    }
    const seen = new Set<string>();
    return arr.map((opt, idx) => {
      const o = asRecord(opt);
      const oid = asStr(o.id);
      const label = asStr(o.label);
      if (!oid) errors.push(`${fieldLabel} #${idx + 1} için "id" eksik.`);
      else if (seen.has(oid)) errors.push(`${fieldLabel} içinde tekrarlanan ID: "${oid}".`);
      else seen.add(oid);
      if (!label) errors.push(`${fieldLabel} #${idx + 1} için "label" eksik.`);
      return { id: oid, label: label.slice(0, 180) };
    });
  };

  const evidenceOptions = parseChoiceList(qRec.evidenceOptions, 'questions.evidenceOptions');
  const correctEvidenceId = asStr(qRec.correctEvidenceId);
  if (!correctEvidenceId || !evidenceOptions.some((o) => o.id === correctEvidenceId)) {
    errors.push(`"questions.correctEvidenceId" ("${correctEvidenceId}") evidenceOptions içinde bulunamadı.`);
  }

  const motiveOptions = parseChoiceList(qRec.motiveOptions, 'questions.motiveOptions');
  const correctMotiveId = asStr(qRec.correctMotiveId);
  if (!correctMotiveId || !motiveOptions.some((o) => o.id === correctMotiveId)) {
    errors.push(`"questions.correctMotiveId" ("${correctMotiveId}") motiveOptions içinde bulunamadı.`);
  }

  // 5. Çözüm Hikayesi
  const resRec = asRecord(raw.resolutionStory);
  const keyContradiction = asStr(resRec.keyContradiction);
  const steps = Array.isArray(resRec.steps)
    ? resRec.steps.map((s) => asStr(s)).filter((s) => s.length > 0)
    : [];
  if (keyContradiction.length < 15) {
    errors.push('"resolutionStory.keyContradiction" alanı en az 15 karakter olmalıdır.');
  }
  if (steps.length < 3 || steps.length > 6) {
    errors.push(`"resolutionStory.steps" 3–6 kısa adım içermelidir (mevcut: ${steps.length}).`);
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const normalized: VakaCase = {
    id,
    title: title.slice(0, 120),
    subtitle: (subtitle || themeTag).slice(0, 200),
    difficulty,
    estimatedMinutes,
    themeTag: themeTag.slice(0, 60),
    status,
    summary: summary.slice(0, 1200),
    suspects,
    folders,
    hints,
    questions: {
      culpritId,
      evidenceOptions,
      correctEvidenceId,
      motiveOptions,
      correctMotiveId,
    },
    resolutionStory: {
      keyContradiction: keyContradiction.slice(0, 400),
      steps: steps.map((s) => s.slice(0, 320)),
    },
  };

  if (typeof raw.isBuiltIn === 'boolean') normalized.isBuiltIn = raw.isBuiltIn;
  if (typeof raw.createdAt === 'number' && raw.createdAt > 0) normalized.createdAt = raw.createdAt;
  if (typeof raw.updatedAt === 'number' && raw.updatedAt > 0) normalized.updatedAt = raw.updatedAt;
  if (typeof raw.updatedBy === 'string' && raw.updatedBy.trim()) {
    normalized.updatedBy = raw.updatedBy.trim().slice(0, 120);
  }

  return { valid: true, errors: [], normalized };
}
