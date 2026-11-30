interface Env {
  GEMINI_API_KEY: string;
}

interface GenerateRequest {
  systemPrompt: string;
  userPrompt: string;
}

const MODELS = ['gemini-3.8-flash', 'gemini-flash-latest'];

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

    let lastError = 'Gemini API yanıt vermedi.';
    let lastStatus = 500;

    for (const model of MODELS) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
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

        if (response.ok) {
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
          return new Response(rawText, {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        lastError = data.error?.message || 'Gemini API hatası';
        lastStatus = response.status;

        // 503 (yoğunluk) veya 429 (limit) değilse bu modeli tekrar deneme
        if (response.status !== 503 && response.status !== 429) break;

        await new Promise((r) => setTimeout(r, 1000));
      }
    }

    return new Response(JSON.stringify({ error: lastError }), {
      status: lastStatus,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};