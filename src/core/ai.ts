export interface GenerateOptions {
  temperature?: number;
  reasoningEffort?: 'low' | 'medium' | 'high';
}

export async function generateGameContent<T>(
  systemPrompt: string,
  userPrompt: string,
  options?: GenerateOptions
): Promise<T> {
  const res = await fetch('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemPrompt,
      userPrompt,
      temperature: options?.temperature,
      reasoningEffort: options?.reasoningEffort,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'AI yanıtı alınamadı.');
  }

  return (await res.json()) as T;
}