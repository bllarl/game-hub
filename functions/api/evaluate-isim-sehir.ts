interface JudgeEntry {
  id: string;
  category: string;
  answer: string;
}

interface JudgeResult {
  id: string;
  valid: boolean;
  normalizedKey: string;
  reason: string;
}

export async function onRequestPost(context: {
  request: Request;
  env: Record<string, string | undefined>;
}) {
  try {
    const apiKey = context.env.GROQ_API_KEY;
    if (!apiKey) {
      return new Response(JSON.stringify({ error: 'GROQ_API_KEY missing' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const body = (await context.request.json()) as {
      letter?: string;
      entries?: JudgeEntry[];
    };

    const letter = body.letter || '';
    const entries = Array.isArray(body.entries) ? body.entries : [];

    if (entries.length === 0) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const systemPrompt = `Sen Türkçe "İsim Şehir" oyununun adil ve dikkatli hakemisin. Sadece istenen JSON formatında yanıt ver.`;

    const userPrompt = `Bu turun harfi: "${letter}"

Aşağıdaki JSON dizisindeki her cevabı değerlendir:
${JSON.stringify(entries)}

Kurallar:
1. Cevap Türkçe kurallarına göre "${letter}" harfiyle başlamalıdır (I ve İ farklı harflerdir; Ö/O, Ü/U, Ç/C, Ş/S farklıdır).
2. Cevap gerçekten ilgili kategoriye uymalıdır:
   - İsim: Gerçek insan adı (Türkçe veya bilinen yabancı isimler kabul).
   - Şehir: Türkiye'den veya dünyadan gerçek bir şehir/il (ülke veya şehir olmayan ilçe/kasaba adlarını reddet).
   - Hayvan: Gerçek bir hayvan türü.
   - Bitki: Gerçek bir bitki, çiçek, ağaç, meyve veya sebze.
   - Eşya: Somut, günlük hayatta veya mesleklerde kullanılan gerçek bir nesne/eşya.
   - Ünlü: Gerçek bir ünlü kişi (sanatçı, sporcu, bilim insanı, tarihî figür vb. - ad veya soyad baş harfi "${letter}" ise kabul).
3. Küçük yazım hatalarını tolere et ama uydurma, anlamsız veya yanlış kategorideki kelimeleri reddet.
4. "normalizedKey": Aynı cevabı farklı yazan oyuncuları yakalamak için standart küçük harfli Türkçe anahtar üret (ör. "Atatürk" ve "Mustafa Kemal Atatürk" -> "mustafa kemal atatürk", "Aslan" ve "Arslan" -> "aslan"). Geçersiz cevaplarda boş string ver.
5. "reason": Çok kısa (maks 4-5 kelime) Türkçe gerekçe yaz (ör. "Geçerli", "Ülke adı, şehir değil", "Gerçek hayvan değil").

SADECE şu JSON şemasıyla yanıt ver:
{
  "results": [
    { "id": "...", "valid": true, "normalizedKey": "...", "reason": "..." }
  ]
}`;

    const model = context.env.GROQ_MODEL || 'openai/gpt-oss-120b';

    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        reasoning_effort: 'low',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      return new Response(JSON.stringify({ error: 'Groq error', detail: errText }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const groqData = (await groqRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };

    const rawContent = groqData.choices?.[0]?.message?.content || '{}';
    const cleanJson = rawContent.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleanJson) as { results?: JudgeResult[] };

    return new Response(JSON.stringify({ results: parsed.results || [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'Evaluation failed', detail: String(err) }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}