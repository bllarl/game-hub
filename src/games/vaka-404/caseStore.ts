import { BUILTIN_VAKA_CASES } from './cases';
import { validateVakaCase } from './validator';
import type { VakaCase } from './types';

const PLAYED_CASES_STORAGE_KEY = 'gamehub_vaka404_played';

export function getPlayedVakaIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PLAYED_CASES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string' && id.length > 0)
      : [];
  } catch {
    return [];
  }
}

export function setPlayedVakaIds(caseIds: string[]): string[] {
  const unique = Array.from(
    new Set(
      caseIds
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim())
    )
  ).slice(-200);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PLAYED_CASES_STORAGE_KEY, JSON.stringify(unique));
    } catch {
      // ignore
    }
  }
  return unique;
}

export function markVakaAsPlayed(caseId: string): void {
  if (typeof window === 'undefined' || !caseId) return;
  try {
    const cur = getPlayedVakaIds();
    if (cur.includes(caseId)) return;
    const next = [...cur.slice(-199), caseId];
    localStorage.setItem(PLAYED_CASES_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(
      new CustomEvent('gamehub:vaka-played', { detail: { caseId, playedIds: next } })
    );
  } catch {
    // ignore
  }
}

/**
 * Yerleşik 5 vaka ile Firestore `vaka_cases` dokümanlarını birleştirir.
 * Aynı ID varsa Firestore'daki güncel durum/içerik yerleşik kaydın üzerine uygulanır.
 */
export function mergeVakaCases(remoteCases: VakaCase[]): VakaCase[] {
  const map = new Map<string, VakaCase>();
  BUILTIN_VAKA_CASES.forEach((c) => {
    map.set(c.id, { ...c, isBuiltIn: true, status: c.status || 'active' });
  });

  remoteCases.forEach((rc) => {
    const check = validateVakaCase(rc);
    if (!check.valid || !check.normalized) return;
    const prev = map.get(check.normalized.id);
    map.set(check.normalized.id, {
      ...check.normalized,
      isBuiltIn: prev ? true : Boolean(check.normalized.isBuiltIn),
    });
  });

  return Array.from(map.values()).sort((a, b) => {
    // Yeni eklenen özel vakalar üstte veya tarihe göre düzenli
    if (Boolean(a.isBuiltIn) !== Boolean(b.isBuiltIn)) {
      return a.isBuiltIn ? 1 : -1;
    }
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

let cachedRemoteCases: VakaCase[] | null = null;

export async function fetchAllVakaCases(forceRefresh = false): Promise<VakaCase[]> {
  if (cachedRemoteCases && !forceRefresh) {
    return mergeVakaCases(cachedRemoteCases);
  }
  try {
    const [{ collection, getDocs }, { db }] = await Promise.all([
      import('firebase/firestore'),
      import('../../core/firebase'),
    ]);
    const snap = await getDocs(collection(db, 'vaka_cases'));
    const remote: VakaCase[] = [];
    snap.forEach((docSnap) => {
      const check = validateVakaCase({ id: docSnap.id, ...docSnap.data() });
      if (check.valid && check.normalized) {
        remote.push(check.normalized);
      }
    });
    cachedRemoteCases = remote;
    return mergeVakaCases(remote);
  } catch {
    return mergeVakaCases(cachedRemoteCases || []);
  }
}

export function invalidateVakaCaseCache(): void {
  cachedRemoteCases = null;
}
