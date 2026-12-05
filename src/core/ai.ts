import { getApiAuthHeaders } from './firebase';

export interface GenerateOptions {
  temperature?: number;
  reasoningEffort?: 'low' | 'medium' | 'high';
  signal?: AbortSignal;
  timeoutMs?: number;
}

export async function generateGameContent<T>(
  systemPrompt: string,
  userPrompt: string,
  options?: GenerateOptions
): Promise<T> {
  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? 28000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (options?.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const headers = await getApiAuthHeaders();
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        systemPrompt,
        userPrompt,
        temperature: options?.temperature,
        reasoningEffort: options?.reasoningEffort,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Sorular şu an hazırlanamadı, tekrar dene.');
    }

    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener('abort', onExternalAbort);
  }
}