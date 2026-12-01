interface Env {
  GROQ_API_KEY: string;
}

interface GenerateRequest {
  systemPrompt: string;
  userPrompt: string;
}

interface GroqResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  error?: {
    message?: string;
    code?: string;
    failed_generation?: string;
  };
}

function extractValidJson(raw?: string): string | null {
  if (!raw) return null;

  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    JSON.parse(cleaned);
    return cleaned;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const slice = cleaned.slice(start, end + 1);
      try {
        JSON.parse(slice);
        return slice;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callGroq(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
  useJsonObjectMode: boolean,
  temperature: number
): Promise<{ ok: boolean; status: number; data: GroqResponse }> {
  const payload: Record<string, unknown> = {
    model: 'openai/gpt-oss-120b',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    reasoning_effort: 'low',
    max_completion_tokens: 8192,
    temperature,
  };

  if (useJsonObjectMode) {
    payload.response_format = { type: 'json_object' };
  }

  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json()) as GroqResponse;
  return { ok: response.ok, status: response.status, data };
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const apiKey = context.env.GROQ_API_KEY;
    if (!apiKey) {
      return new Response(JSON.stringify({ error: 'GROQ_API_KEY tanımlı değil.' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const body = (await context.request.json()) as GenerateRequest;

    const safeSystemPrompt = `${body.systemPrompt}

ÖNEMLİ JSON KURALI: Yanıtın SADECE geçerli ve eksiksiz bir JSON objesi olmalıdır. String değerlerin içinde asla çift tırnak (") kullanma, alıntı gerekirse tek tırnak (') kullan. Markdown kod bloğu veya ekstra açıklama yazma.`;

    // 1. Deneme: Katı json_object modu + düşük reasoning
    const first = await callGroq(apiKey, safeSystemPrompt, body.userPrompt, true, 0.65);

    if (first.ok) {
      const valid = extractValidJson(first.data.choices?.[0]?.message?.content);
      if (valid) {
        return new Response(valid, {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    const isJsonValidationError =
      first.data.error?.code === 'json_validate_failed' ||
      String(first.data.error?.message || '').includes('Failed to validate JSON');

    if (isJsonValidationError) {
      // 2. Kurtarma: Groq'un döndürdüğü failed_generation zaten kurtarılabilir JSON ise direkt dön
      const salvaged = extractValidJson(first.data.error?.failed_generation);
      if (salvaged) {
        return new Response(salvaged, {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // 3. Kurtarma: json_object kısıtı olmadan tek seferlik yedek istek
      const fallback = await callGroq(apiKey, safeSystemPrompt, body.userPrompt, false, 0.5);
      if (fallback.ok) {
        const validFallback = extractValidJson(fallback.data.choices?.[0]?.message?.content);
        if (validFallback) {
          return new Response(validFallback, {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      return new Response(
        JSON.stringify({
          error: fallback.data.error?.message || 'AI geçerli JSON üretemedi, lütfen tekrar dene.',
        }),
        {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(
      JSON.stringify({ error: first.data.error?.message || 'Groq API hatası' }),
      {
        status: first.status,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};