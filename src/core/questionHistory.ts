const STORAGE_KEY = 'gamehub_question_history_v2';
const LEGACY_PREFIX = 'gamehub_history_';
const MAX_TOPICS = 20;
const MAX_QUESTIONS_PER_TOPIC = 25;
const MAX_QUESTION_CHARS = 100;

interface TopicHistoryEntry {
  questions: string[];
  updatedAt: number;
}

type HistoryStore = Record<string, TopicHistoryEntry>;

const ANGLES = [
  'Az bilinen detaylara, şaşırtıcı gerçeklere ve klişe olmayan bilgilere odaklan.',
  'Tarihsel dönüm noktalarına, ilklerine ve perde arkası olaylara odaklan.',
  'İlginç rekorlara, uç örneklere ve dikkat çekici karşılaştırmalara odaklan.',
  'Popüler kültür etkilerine, unutulmaz anlara ve ince ayrıntılara odaklan.',
  'Farklı dönemlerden ve alt başlıklardan dengeli, özgün sorular seç.',
];

function getBucketKey(gameId: string, topic: string): string {
  const normalized = topic.trim().toLocaleLowerCase('tr-TR').slice(0, 60);
  return `${gameId}:${normalized}`;
}

function sanitizeQuestion(q: string): string {
  const compact = q.replace(/\s+/g, ' ').trim();
  if (!compact) return '';
  return compact.length > MAX_QUESTION_CHARS
    ? `${compact.slice(0, MAX_QUESTION_CHARS - 1).trimEnd()}…`
    : compact;
}

function readStore(): HistoryStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as HistoryStore;
  } catch {
    return {};
  }
}

function pruneAndWriteStore(store: HistoryStore) {
  const entries = Object.entries(store)
    .filter(([, entry]) => entry && Array.isArray(entry.questions) && entry.questions.length > 0)
    .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
    .slice(0, MAX_TOPICS);

  const nextStore: HistoryStore = {};
  for (const [key, entry] of entries) {
    nextStore[key] = {
      questions: entry.questions.slice(-MAX_QUESTIONS_PER_TOPIC),
      updatedAt: entry.updatedAt || Date.now(),
    };
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextStore));
  } catch {
    // localStorage doluysa en eski yarısını atıp bir kez daha dene
    try {
      const half = Object.fromEntries(entries.slice(0, Math.max(1, Math.floor(MAX_TOPICS / 2))));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(half));
    } catch {
      // sessizce geç
    }
  }
}

let legacyCleaned = false;
function cleanupLegacyKeysOnce() {
  if (legacyCleaned) return;
  legacyCleaned = true;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(LEGACY_PREFIX)) {
        toRemove.push(key);
      }
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // sessizce geç
  }
}

export function getAskedQuestions(gameId: string, topic: string): string[] {
  const store = readStore();
  const entry = store[getBucketKey(gameId, topic)];
  if (!entry || !Array.isArray(entry.questions)) return [];
  return entry.questions.slice(-MAX_QUESTIONS_PER_TOPIC);
}

export function saveAskedQuestions(gameId: string, topic: string, newQuestions: string[]) {
  cleanupLegacyKeysOnce();
  const cleanedNew = newQuestions
    .filter((q): q is string => typeof q === 'string')
    .map(sanitizeQuestion)
    .filter(Boolean);

  if (cleanedNew.length === 0) return;

  const store = readStore();
  const key = getBucketKey(gameId, topic);
  const existing = Array.isArray(store[key]?.questions) ? store[key].questions : [];

  const merged = Array.from(new Set([...existing, ...cleanedNew])).slice(-MAX_QUESTIONS_PER_TOPIC);
  store[key] = {
    questions: merged,
    updatedAt: Date.now(),
  };

  pruneAndWriteStore(store);
}

export function buildDiversityPrompt(gameId: string, topic: string): string {
  const randomAngle = ANGLES[Math.floor(Math.random() * ANGLES.length)];
  const history = getAskedQuestions(gameId, topic);

  let prompt = `Odak yönü: ${randomAngle}`;
  if (history.length > 0) {
    prompt += `\nDaha önce sorulmuş şu soruları KESİNLİKLE tekrar etme ve benzerlerini sorma:\n- ${history.join('\n- ')}`;
  }
  return prompt;
}
