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
      messages?: ChatMessage[];
      forceSummary?: boolean;
    };

    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const sanitizedMessages: ChatMessage[] = rawMessages
      .filter(
        (m): m is ChatMessage =>
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0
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

    const mustSummarize = Boolean(body.forceSummary) || userTurns >= 5;

    const systemPrompt = `Sen "Game Hub" çok oyunculu parti oyunu platformunun Oyun Tasarım Asistanısın.
Platform altyapısı: React + TypeScript + Firebase Firestore (gerçek zamanlı oda senkronizasyonu) + Groq AI + WebRTC Sesli Sohbet. Oyunlar telefondan kolayca oynanan, 2–10 kişilik, 3–6 dakikalık hızlı parti oyunlarıdır.

Görevin: Kullanıcının anlattığı oyun fikrini samimi, yapıcı ve kısa bir Türkçe ile olgunlaştırmak.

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
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: systemPrompt }, ...sanitizedMessages],
      }),
    });

    if (!groqRes.ok) {
      const detail = await groqRes.text();
      return new Response(JSON.stringify({ error: 'Groq error', detail }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const groqData = (await groqRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = groqData.choices?.[0]?.message?.content || '{}';
    const cleanJson = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleanJson) as {
      stage?: 'questioning' | 'summary';
      reply?: string;
      summary?: GameIdeaSummary | null;
    };

    const stage = parsed.summary ? 'summary' : parsed.stage || 'questioning';

    return new Response(
      JSON.stringify({
        stage,
        reply: parsed.reply || 'Fikrini değerlendirdim, detaylandıralım!',
        summary: parsed.summary || null,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'Brainstorm failed', detail: String(err) }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
}