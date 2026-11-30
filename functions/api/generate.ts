interface Env {
  GEMINI_API_KEY: string;
}

interface GenerateRequest {
  systemPrompt: string;
  userPrompt: string;
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const apiKey = context.env.GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(JSON.stringify({ error: 'GEMINI_API_KEY tanımlı değil.' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const body = (await context.request.json()) as GenerateRequest;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: body.systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: body.userPrompt }],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.8,
          },
        }),
      }
    );

    const data = (await response.json()) as any;

    if (!response.ok) {
      return new Response(JSON.stringify({ error: data.error?.message || 'Gemini API hatası' }), {
        status: response.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';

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