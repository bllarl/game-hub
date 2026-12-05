interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface GameIdeaSummary {
  title: string;
  tagline: string;
  concept: string;
  howToPlay: string[];
  playersAndDuration: string;
  aiFeasibility: string;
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

    const body = (await context.request.json().catch(() => null)) as {
      messages?: unknown;
      forceSummary?: unknown;
    } | null;

    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
    const sanitizedMessages: ChatMessage[] = rawMessages
      .filter(
        (m): m is ChatMessage =>
          Boolean(m) &&
          typeof m === 'object' &&
          ((m as ChatMessage).role === 'user' || (m as ChatMessage).role === 'assistant') &&
          typeof (m as ChatMessage).content === 'string' &&
          (m as ChatMessage).content.trim().length > 0
      )
      .slice(-12)
      .map((m) => ({
        role: m.role,
        content: m.content.trim().slice(0, 1200),
      }));

    const userTurns = sanitizedMessages.filter((m) => m.role === 'user').length;
    if (userTurns === 0) {
      return new Response(JSON.stringify({ error: 'En az bir mesaj gerekli.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const mustSummarize = Boolean(body?.forceSummary) || userTurns >= 5;

    const systemPrompt = `Sen "Game Hub" arkadaş grubu parti oyunlarının oyun tasarımcısısın.
Platform altyapısı: React + TypeScript + Firebase Firestore (gerçek zamanlı oda senkronizasyonu) + sunucu taraflı içerik üretimi + WebRTC Sesli Sohbet. Oyunlar telefondan kolayca oynanan, 2–10 kişilik, 3–6 dakikalık hızlı parti oyunlarıdır.

Görevin: Kullanıcının anlattığı oyun fikrini arkadaş ortamında sohbet ediyormuş gibi samimi, doğal ve kısa bir Türkçe ile olgunlaştırmak. Robotik kalıplar veya gereksiz "yapay zeka / AI" vurgusu kullanma.

Kurallar:
1. ${
      mustSummarize
        ? 'ZORUNLU ÖZET AŞAMASI: Artık yeni soru sorma! Konuşmayı toparla, "stage": "summary" döndür ve tüm detayları içeren "summary" nesnesini eksiksiz doldur. "reply" alanında kullanıcıya fikrin harika şekillendiğini ve aşağıdaki özeti onaylarsa geliştiriciye gönderileceğini söyle.'
        : 'NETLEŞTİRME AŞAMASI: Eğer fikir henüz çok ham ise ("stage": "questioning"), fikri 1-2 cümleyle övüp değerlendir ve oyunu netleştirecek EN FAZLA 2 kısa, somut soru sor (ör. puanlama, tur süresi, rol dağılımı veya AI rolü hakkında). Eğer fikir zaten yeterince net ve oynanabilir durumdaysa doğrudan "stage": "summary" ile özet kartını oluştur.'
    }
2. "summary" üretirken:
   - "title": Akılda kalıcı Türkçe oyun adı (başında tek bir uygun emoji ile, ör. "🕵️ Gizli Görev").
   - "tagline": Tek cümlelik vurucu açıklama.
   - "concept": Oyunun temel mantığı ve amacı (2-3 cümle).
   - "howToPlay": Tam 3 maddelik net oynanış adımı.
   - "playersAndDuration": Örn. "3-8 Kişi • ~4 dk".
   - "aiFeasibility": Mevcut Firestore + Groq altyapısıyla yapılabilirlik notu (Örn: "Kolay — Mevcut oda ve AI altyapısıyla doğrudan eklenebilir" veya "Orta — Özel tur zamanlayıcısı gerektirir").

SADECE şu JSON şemasıyla yanıt ver:
{
  "stage": "questioning" | "summary",
  "reply": "...",
  "summary": null veya {
    "title": "...",
    "tagline": "...",
    "concept": "...",
    "howToPlay": ["...", "...", "..."],
    "playersAndDuration": "...",
    "aiFeasibility": "..."
  }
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
        temperature: 0.5,
        reasoning_effort: 'low',
        max_completion_tokens: 1800,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: systemPrompt }, ...sanitizedMessages],
      }),
      signal: AbortSignal.timeout(20000),
    });

    const rawBody = await groqRes.text();
    let groqData: {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { failed_generation?: string };
    } = {};
    try {
      groqData = JSON.parse(rawBody) as typeof groqData;
    } catch {
      groqData = {};
    }

    const validJson =
      extractValidJson(groqData.choices?.[0]?.message?.content) ||
      extractValidJson(groqData.error?.failed_generation);

    if (!validJson) {
      return new Response(JSON.stringify({ error: 'AI yanıtı çözümlenemedi.' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const parsed = JSON.parse(validJson) as {
      stage?: 'questioning' | 'summary';
      reply?: unknown;
      summary?: Partial<GameIdeaSummary> | null;
    };

    const rawSummary = parsed.summary;
    const normalizedSummary: GameIdeaSummary | null =
      rawSummary &&
      typeof rawSummary === 'object' &&
      typeof rawSummary.title === 'string' &&
      rawSummary.title.trim().length > 0
        ? {
            title: rawSummary.title.trim().slice(0, 100),
            tagline:
              typeof rawSummary.tagline === 'string'
                ? rawSummary.tagline.trim().slice(0, 200)
                : '',
            concept:
              typeof rawSummary.concept === 'string'
                ? rawSummary.concept.trim().slice(0, 1000)
                : '',
            howToPlay: Array.isArray(rawSummary.howToPlay)
              ? rawSummary.howToPlay
                  .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                  .slice(0, 6)
                  .map((s) => s.trim().slice(0, 260))
              : [],
            playersAndDuration:
              typeof rawSummary.playersAndDuration === 'string' && rawSummary.playersAndDuration.trim()
                ? rawSummary.playersAndDuration.trim().slice(0, 60)
                : '2–8 Kişi • ~5 dk',
            aiFeasibility:
              typeof rawSummary.aiFeasibility === 'string'
                ? rawSummary.aiFeasibility.trim().slice(0, 220)
                : '',
          }
        : null;

    const stage = normalizedSummary ? 'summary' : parsed.stage || 'questioning';

    return new Response(
      JSON.stringify({
        stage,
        reply:
          typeof parsed.reply === 'string' && parsed.reply.trim()
            ? parsed.reply.trim().slice(0, 1000)
            : 'Fikrini değerlendirdim, detaylandıralım!',
        summary: normalizedSummary,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch {
    return new Response(JSON.stringify({ error: 'Brainstorm failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}