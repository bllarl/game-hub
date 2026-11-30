const MAX_HISTORY = 50;

const ANGLES = [
  'Az bilinen detaylara, şaşırtıcı gerçeklere ve klişe olmayan bilgilere odaklan.',
  'Tarihsel dönüm noktalarına, ilklerine ve perde arkası olaylara odaklan.',
  'İlginç rekorlara, uç örneklere ve dikkat çekici karşılaştırmalara odaklan.',
  'Popüler kültür etkilerine, unutulmaz anlara ve ince ayrıntılara odaklan.',
  'Farklı dönemlerden ve alt başlıklardan dengeli, özgün sorular seç.',
];

function getStorageKey(gameId: string, topic: string): string {
  const normalized = topic.trim().toLocaleLowerCase('tr-TR');
  return `gamehub_history_${gameId}_${normalized}`;
}

export function getAskedQuestions(gameId: string, topic: string): string[] {
  try {
    const raw = localStorage.getItem(getStorageKey(gameId, topic));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAskedQuestions(gameId: string, topic: string, newQuestions: string[]) {
  try {
    const existing = getAskedQuestions(gameId, topic);
    const merged = Array.from(new Set([...existing, ...newQuestions])).slice(-MAX_HISTORY);
    localStorage.setItem(getStorageKey(gameId, topic), JSON.stringify(merged));
  } catch {
    // localStorage doluysa veya kapalıysa sessizce geç
  }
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