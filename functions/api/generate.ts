interface Env {
  GROQ_API_KEY: string;
}

interface GenerateRequest {
  systemPrompt: string;
  userPrompt: string;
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

    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: body.systemPrompt },
          { role: 'user', content: body.userPrompt },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.7,
      }),
    });

    const data = (await response.json()) as any;

    if (!response.ok) {
      return new Response(JSON.stringify({ error: data.error?.message || 'Groq API hatası' }), {
        status: response.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const rawText = data.choices?.[0]?.message?.content ?? '{}';

    return new Response(rawText, {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};