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
      letter?: unknown;
      entries?: unknown;
      persona?: unknown;
    } | null;

    const rawLetter = typeof body?.letter === 'string' ? body.letter.trim().normalize('NFC') : '';
    const letter = rawLetter.toLocaleUpperCase('tr-TR');
    if (!/^[A-ZÇĞİÖŞÜ]$/u.test(letter)) {
      return new Response(JSON.stringify({ error: 'Geçersiz harf.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const rawEntries = Array.isArray(body?.entries) ? body.entries : [];
    const entries: JudgeEntry[] = rawEntries
      .filter(
        (e): e is JudgeEntry =>
          Boolean(e) &&
          typeof e === 'object' &&
          typeof (e as JudgeEntry).id === 'string' &&
          typeof (e as JudgeEntry).category === 'string' &&
          typeof (e as JudgeEntry).answer === 'string'
      )
      .slice(0, 72)
      .map((e) => ({
        id: e.id.slice(0, 80),
        category: e.category.slice(0, 24),
        answer: e.answer.trim().slice(0, 40),
      }))
      .filter((e) => e.id.length > 0 && e.answer.length > 0);

    const persona =
      body?.persona === 'savage' || body?.persona === 'absurd'
        ? body.persona
        : 'standard';

    if (entries.length === 0) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const personaReasonRule =
      persona === 'savage'
        ? '5. "reason": Çok kısa (maks 5 kelime) ama tatlı-sert laf sokan, iğneleyici Türkçe gerekçe yaz (ör. geçerliyse "Şanslısın kabul ettim", "Zar zor kurtardın"; geçersizse "Bunu nereden uydurdun?", "Ülke o, şehir değil"). DOĞRULUK KARARINI (valid) KESİNLİKLE DEĞİŞTİRME, sadece üslubu sivri tut.'
        : persona === 'absurd'
        ? '5. "reason": Çok kısa (maks 5 kelime) sürreal/absürt mizahlı Türkçe gerekçe yaz (ör. geçerliyse "Kozmik konsey onayladı", "Paralel evrende de geçerli"; geçersizse "Uzaylılar bile kabul etmedi", "Bu hayvan henüz icat edilmedi"). DOĞRULUK KARARINI (valid) KESİNLİKLE DEĞİŞTİRME, sadece üslubu absürt tut.'
        : '5. "reason": Çok kısa (maks 4-5 kelime) Türkçe gerekçe yaz (ör. "Geçerli", "Ülke adı, şehir değil", "Gerçek hayvan değil").';

    const systemPrompt = `Sen Türkçe "İsim Şehir" oyununun adil, bilgili ve samimi hakemisin. Büyük/küçük harf yazımına takılma; gerçek ve kategoriye uyan cevapları kabul et. Gerekçeleri arkadaş masasında konuşuyormuş gibi kısa ve doğal Türkçe yaz; robotik kalıplar kullanma. Sadece istenen JSON formatında yanıt ver.`;

    const userPrompt = `Bu turun harfi: "${letter}"

Aşağıdaki JSON dizisindeki her cevabı değerlendir:
${JSON.stringify(entries)}

Kurallar:
1. BÜYÜK/KÜÇÜK HARF DUYARSIZLIĞI: Oyuncular hızlı yazdıkları için tamamen küçük harfle (ör. "tarkan", "istanbul", "aslan") veya tamamen büyük harfle (ör. "ANKARA") yazabilir. Büyük/küçük harf farkını KESİNLİKLE görmezden gel; baş harf kontrolünde Türkçe alfabe kurallarını uygula (küçük "i" -> büyük "İ", küçük "ı" -> büyük "I"; Ö/O, Ü/U, Ç/C, Ş/S farklı harflerdir).
2. Cevap "${letter}" harfiyle başlamalı ve ilgili kategoriye uymalıdır:
  - İsim: Gerçek insan adı (Türkçe veya bilinen yabancı isimler kabul).
  - Şehir: Türkiye'den veya dünyadan gerçek bir şehir/il (ülke adlarını reddet).
  - Hayvan: Gerçek bir hayvan türü.
  - Bitki: Gerçek bir bitki, çiçek, ağaç, meyve veya sebze.
  - Eşya: Somut, günlük hayatta veya mesleklerde kullanılan gerçek bir nesne/eşya.
  - Ünlü: Türkiye'den veya dünyadan gerçek bir ünlü kişi (müzisyen, şarkıcı, oyuncu, futbolcu/sporcu, YouTuber/yayıncı, yazar, bilim insanı, siyasetçi veya tarihî figür). Sadece adı, sadece soyadı veya sahne adı yazılmış olsa bile (ör. "Tarkan", "Hadise", "Messi", "Atatürk") adının, soyadının veya sahne adının baş harfi "${letter}" ise KESİNLİKLE KABUL ET. Gerçek bir tanınmış kişiyse tereddüt etmeden geçerli say.
3. Küçük yazım/harf hatalarını tolere et ama tamamen uydurma, anlamsız veya yanlış kategorideki kelimeleri reddet.
4. "normalizedKey": Aynı cevabı farklı büyük/küçük harfle veya kısa/uzun yazan oyuncuları eşleştirmek için standart küçük harfli Türkçe anahtar üret (ör. "Atatürk", "atatürk" ve "Mustafa Kemal Atatürk" -> "mustafa kemal atatürk", "Aslan" ve "aslan" -> "aslan"). Geçersiz cevaplarda boş string ver.
${personaReasonRule}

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
        reasoning_effort: 'medium',
        max_completion_tokens: 4096,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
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
      return new Response(JSON.stringify({ error: 'Groq evaluation error' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const parsed = JSON.parse(validJson) as { results?: unknown };
    const results = Array.isArray(parsed.results) ? (parsed.results as JudgeResult[]) : [];

    return new Response(JSON.stringify({ results }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Evaluation failed' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}