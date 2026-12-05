interface Env {
  GROQ_API_KEY: string;
  GROQ_MODEL?: string;
}

interface GenerateRequest {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  reasoningEffort?: 'low' | 'medium' | 'high';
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

const SENTENCE_KEYS = new Set([
  'question',
  'statement',
  'explanation',
  'prompt',
  'clue',
  'scenario',
  'hint',
  'description',
]);

const ENGLISH_STOPWORDS = new Set([
  'the', 'what', 'which', 'who', 'where', 'when', 'how', 'why',
  'is', 'are', 'was', 'were', 'does', 'did', 'has', 'have', 'had',
  'of', 'to', 'in', 'for', 'with', 'from', 'by', 'about', 'into',
  'that', 'this', 'these', 'those', 'their', 'there', 'they',
  'many', 'much', 'most', 'more', 'first', 'known', 'called',
  'between', 'during', 'before', 'after', 'under', 'over',
  'true', 'false', 'because', 'actually', 'however', 'world',
  'year', 'years', 'meters', 'kilometers', 'people', 'country',
  'born', 'founded', 'invented', 'released', 'located', 'written',
]);

const TURKISH_STOPWORDS = new Set([
  'bir', 've', 'bu', 'ile', 'için', 'olan', 'kaç', 'hangi', 'kim',
  'nerede', 'neden', 'nasıl', 'ne', 'zaman', 'yılında', 'olarak',
  'daha', 'en', 'ilk', 'son', 'da', 'de', 'mi', 'mı', 'mu', 'mü',
  'tarafından', 'bulunur', 'olmuştur', 'vardır', 'kaçtır', 'nedir',
  'hangisidir', 'değildir', 'gerçek', 'yanlış', 'doğru', 'ancak',
  'fakat', 'göre', 'üzerinde', 'altında', 'arasında', 'kadar',
  'sonra', 'önce', 'yıl', 'metre', 'kişi', 'adet', 'bölüm', 'ülke',
  'şehir', 'dünya', 'adı', 'kimdir', 'hangisi', 'olur',
]);

const ENGLISH_UNITS = new Set([
  'year', 'years', 'meter', 'meters', 'metres',
  'kilometer', 'kilometers', 'miles', 'feet', 'foot',
  'people', 'person', 'episodes', 'books', 'movies', 'days',
  'hours', 'minutes', 'seconds', 'degrees', 'percent', 'countries',
]);

const TURKISH_CHAR_REGEX = /[çğıöşüÇĞİÖŞÜ]/;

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

function looksLikeEnglishSentence(text: string): boolean {
  const words = text
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-zçğıöşü\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length < 4) return false;

  let enCount = 0;
  let trCount = 0;

  for (const w of words) {
    if (ENGLISH_STOPWORDS.has(w)) enCount++;
    if (TURKISH_STOPWORDS.has(w)) trCount++;
  }

  const hasTurkishChars = TURKISH_CHAR_REGEX.test(text);

  if (!hasTurkishChars && trCount === 0 && enCount >= 2) return true;
  if (trCount === 0 && enCount >= 3) return true;
  return false;
}

function hasEnglishLeakage(jsonStr: string): boolean {
  try {
    const parsed = JSON.parse(jsonStr) as unknown;
    let leaked = false;

    function walk(node: unknown, key?: string) {
      if (leaked || node === null || node === undefined) return;

      if (typeof node === 'string') {
        const trimmed = node.trim();
        if (!trimmed) return;

        if (key === 'unit' && ENGLISH_UNITS.has(trimmed.toLowerCase())) {
          leaked = true;
          return;
        }

        if (key && SENTENCE_KEYS.has(key) && looksLikeEnglishSentence(trimmed)) {
          leaked = true;
        }
        return;
      }

      if (Array.isArray(node)) {
        for (const item of node) {
          walk(item, key);
          if (leaked) return;
        }
        return;
      }

      if (typeof node === 'object') {
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          walk(v, k);
          if (leaked) return;
        }
      }
    }

    walk(parsed);
    return leaked;
  } catch {
    return false;
  }
}

async function callGroq(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  useJsonObjectMode: boolean,
  temperature: number,
  reasoningEffort: 'low' | 'medium' | 'high'
): Promise<{ ok: boolean; status: number; data: GroqResponse }> {
  const payload: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    reasoning_effort: reasoningEffort,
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
    signal: AbortSignal.timeout(25000),
  });

  const rawText = await response.text();
  let data: GroqResponse = {};
  try {
    data = JSON.parse(rawText) as GroqResponse;
  } catch {
    data = { error: { message: 'Groq yanıtı geçerli JSON değil.' } };
  }
  return { ok: response.ok, status: response.status, data };
}

async function ensureTurkishJson(
  apiKey: string,
  model: string,
  validJson: string
): Promise<string> {
  if (!hasEnglishLeakage(validJson)) {
    return validJson;
  }

  const translateSystem = `Sen profesyonel bir Türkçe oyun yerelleştirme editörüsün.
Verilen JSON içindeki tüm İngilizce metin değerlerini (sorular, ifadeler, açıklamalar, birimler ve İngilizce cevap cümleleri) doğal ve akıcı TÜRKÇE'ye çevir.
- JSON anahtar adlarını (key), sayısal (number) ve boolean değerleri ASLA değiştirme.
- Film/dizi/şarkı/marka gibi özel isimleri (ör. Star Wars, Breaking Bad, NBA) koruyabilirsin ama etrafındaki tüm cümleler ve birimler ("yıl", "metre", "kişi" vb.) %100 TÜRKÇE olmalı.
- Zaten Türkçe olan kısımları aynen bırak.
- String değerlerin içinde çift tırnak (") kullanma, gerekirse tek tırnak (') kullan.
- Yanıtın SADECE geçerli bir JSON objesi olsun.`;

  const translated = await callGroq(apiKey, model, translateSystem, validJson, true, 0.2, 'low');
  if (translated.ok) {
    const clean = extractValidJson(translated.data.choices?.[0]?.message?.content);
    if (clean) return clean;
  }

  return validJson;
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

    const model = context.env.GROQ_MODEL || 'openai/gpt-oss-120b';
    const body = (await context.request.json().catch(() => null)) as Partial<GenerateRequest> | null;
    const rawSystem = typeof body?.systemPrompt === 'string' ? body.systemPrompt.trim() : '';
    const rawUser = typeof body?.userPrompt === 'string' ? body.userPrompt.trim() : '';

    if (!rawSystem || !rawUser) {
      return new Response(JSON.stringify({ error: 'Geçersiz istek parametreleri.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const temperature =
      typeof body?.temperature === 'number' && Number.isFinite(body.temperature)
        ? Math.min(1.5, Math.max(0, body.temperature))
        : 0.7;
    const reasoningEffort: 'low' | 'medium' | 'high' =
      body?.reasoningEffort === 'medium' || body?.reasoningEffort === 'high'
        ? body.reasoningEffort
        : 'low';

    const safeSystemPrompt = `ZORUNLU DİL VE ÜSLUP KURALI: Çıktıdaki TÜM metin değerleri (soru, ifade, şık, açıklama, birim vb.) İSTİSNASIZ %100 doğal, samimi ve akıcı TÜRKÇE olmalıdır. Çeviri kokan, resmi veya robotik cümleler kurma; arkadaş masasında keyifle okunan doğal bir Türkçe kullan. Konu adı yabancı bir dilde olsa bile (ör. NBA, Formula 1, Star Wars, Anime) soruları, birimleri ("yıl", "metre", "kişi") ve açıklamaları KESİNLİKLE TÜRKÇE yaz; asla İngilizce cümle kurma.

${rawSystem.slice(0, 8000)}

ÖNEMLİ JSON KURALI: Yanıtın SADECE geçerli ve eksiksiz bir JSON objesi olmalıdır. String değerlerin içinde asla çift tırnak (") kullanma, alıntı gerekirse tek tırnak (') kullan. Markdown kod bloğu veya ekstra açıklama yazma.`;

    const safeUserPrompt = `${rawUser.slice(0, 8000)}

[KESİN KURAL: Tüm soru, ifade, şık, birim ve açıklamaları YALNIZCA TÜRKÇE üret. Tek bir cümle bile İngilizce olmasın.]`;

    const first = await callGroq(
      apiKey,
      model,
      safeSystemPrompt,
      safeUserPrompt,
      true,
      temperature,
      reasoningEffort
    );

    if (first.ok) {
      const valid = extractValidJson(first.data.choices?.[0]?.message?.content);
      if (valid) {
        const turkishJson = await ensureTurkishJson(apiKey, model, valid);
        return new Response(turkishJson, {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    const isJsonValidationError =
      first.ok ||
      first.data.error?.code === 'json_validate_failed' ||
      String(first.data.error?.message || '').includes('Failed to validate JSON');

    if (isJsonValidationError) {
      const salvaged = extractValidJson(first.data.error?.failed_generation);
      if (salvaged) {
        const turkishJson = await ensureTurkishJson(apiKey, model, salvaged);
        return new Response(turkishJson, {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const fallback = await callGroq(
        apiKey,
        model,
        safeSystemPrompt,
        safeUserPrompt,
        false,
        Math.min(temperature, 0.4),
        'low'
      );
      if (fallback.ok) {
        const validFallback = extractValidJson(fallback.data.choices?.[0]?.message?.content);
        if (validFallback) {
          const turkishJson = await ensureTurkishJson(apiKey, model, validFallback);
          return new Response(turkishJson, {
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
        status: first.status >= 400 ? first.status : 502,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message || 'Sunucu hatası' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};