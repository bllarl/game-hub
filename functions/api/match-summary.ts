interface Env {
  GROQ_API_KEY: string;
  GROQ_MODEL?: string;
}

type RefereePersona = 'standard' | 'savage' | 'absurd';

interface MatchPlayerFact {
  uid: string;
  name: string;
  score: number;
  rank: number;
  trophies: number;
  winStreak: number;
  extra?: string;
}

interface MatchSummaryRequest {
  matchType?: 'single' | 'marathon';
  gameId?: string;
  gameName?: string;
  persona?: RefereePersona;
  unitLabel?: string;
  players?: MatchPlayerFact[];
  highlights?: string[];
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

function getPersonaInstruction(persona: RefereePersona): string {
  if (persona === 'savage') {
    return `KARAKTERİN: "Acımasız / Laf Sokan Hakem" (🌶️)
- Keskin dilli, iğneleyici, komik şekilde laf sokan bir televizyon yarışma jüri üyesi gibi konuş.
- Kazananı abartılı övüp geride kalanlara tatlı-sert şakacı taşlamalar yap; kıl payı kaybedenle veya 0 puan alanla esprili dalga geç.
- SINIR: Asla küfür, hakaret, aşağılama veya kırıcı/toksik dil kullanma. Arkadaş masasında herkesi kahkahaya boğacak zekice bir "roast" dozunda kal.`;
  }

  if (persona === 'absurd') {
    return `KARAKTERİN: "Absürt Hakem" (🌀)
- Sürreal benzetmeler yapan, kaotik ama çok eğlenceli bir paralel evren spikeri gibi konuş.
- Maç skorlarını uzay, zaman yolculuğu, mutfak eşyaları veya absürt komplo teorileri gibi beklenmedik imgelerle harmanla.
- Ünvanlar yaratıcı, tuhaf ve kahkaha attıran ifadeler olsun (ör. "Kuantum Blöfçüsü", "Yerçekimsiz Şampiyon", "Kozmik Sabotajcı").`;
  }

  return `KARAKTERİN: "Standart Hakem" (🎙️)
- Enerjik, samimi, akıcı ve esprili bir Türk parti oyunu sunucusu gibi konuş.
- Kazananı coşkuyla kutla, rekabetin heyecanını vurgula ve her oyuncuya maçtaki rolüne yakışan pozitif-esprili bir mini ünvan ver.`;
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

    const body = (await context.request.json()) as MatchSummaryRequest;
    const persona: RefereePersona =
      body.persona === 'savage' || body.persona === 'absurd'
        ? body.persona
        : 'standard';
    const players = Array.isArray(body.players) ? body.players.slice(0, 12) : [];
    const highlights = Array.isArray(body.highlights)
      ? body.highlights.slice(0, 8)
      : [];
    const gameName = (body.gameName || 'Parti Oyunu').slice(0, 80);
    const unitLabel = (body.unitLabel || 'puan').slice(0, 16);
    const matchType = body.matchType === 'marathon' ? 'marathon' : 'single';

    if (players.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Oyuncu listesi boş.' }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    const personaInstruction = getPersonaInstruction(persona);

    const systemPrompt = `Sen Game Hub çok oyunculu parti oyunu platformunun yapay zeka hakemisin.
${personaInstruction}

KESİN KURALLAR:
1. Çıktıdaki TÜM metinler İSTİSNASIZ %100 doğal, akıcı ve doğru TÜRKÇE olmalıdır. Tek bir İngilizce cümle veya kelime sızıntısı olmasın.
2. YALNIZCA verilen maç verilerine dayan. Verilmeyen skorlar, turlar veya olaylar uydurma.
3. "commentary": Skorlara, puan farkına ve maç özetine göre TAM 2 cümlelik esprili maç yorumu yaz (maksimum 260 karakter). Oyuncu isimlerini doğru kullan.
4. "titles": Verilen her oyuncu için (her "uid" tam olarak 1 kez yer alacak) BENZERSİZ bir mini ünvan üret:
   - "uid": Oyuncunun birebir aynı uid değeri.
   - "emoji": Ünvana uyan tek bir emoji.
   - "title": 2 ila 4 kelimelik akılda kalıcı Türkçe mini ünvan (ör. "Günün Blöfçüsü", "Son Saniye Kahramanı", "Mayın Mıknatısı", "Demir Kalkan"). İki oyuncuya aynı ünvanı verme.
   - "reason": 4 ila 9 kelimelik kısa Türkçe esprili gerekçe.
5. String değerlerin içinde çift tırnak (") kullanma, gerekirse tek tırnak (') kullan.
6. Yanıtın SADECE geçerli ve eksiksiz bir JSON objesi olsun.`;

    const userPrompt = `Maç Türü: ${matchType === 'marathon' ? 'Parti Maratonu Finali' : 'Tekli Oyun'}
Oyun: ${gameName}
Puan Birimi: ${unitLabel}
Öne Çıkan Gerçekler:
${highlights.length > 0 ? highlights.map((h) => `- ${h}`).join('\n') : '- Standart maç tamamlandı.'}

Sıralı Oyuncular (JSON):
${JSON.stringify(players)}

SADECE şu JSON şemasıyla yanıt ver:
{
  "commentary": "İki cümlelik Türkçe hakem yorumu.",
  "titles": [
    { "uid": "oyuncu_uid", "emoji": "🏆", "title": "Mini Ünvan", "reason": "Kısa esprili gerekçe." }
  ]
}`;

    const model = context.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    const temperature = persona === 'absurd' ? 0.95 : persona === 'savage' ? 0.85 : 0.75;

    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature,
        reasoning_effort: 'low',
        max_completion_tokens: 1400,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    const groqData = (await groqRes.json()) as GroqResponse;
    const rawContent = groqData.choices?.[0]?.message?.content;
    const validJson =
      extractValidJson(rawContent) ||
      extractValidJson(groqData.error?.failed_generation);

    if (!validJson) {
      return new Response(
        JSON.stringify({
          error: groqData.error?.message || 'AI maç özeti üretilemedi.',
        }),
        {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(validJson, {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message || 'Sunucu hatası' }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
};
