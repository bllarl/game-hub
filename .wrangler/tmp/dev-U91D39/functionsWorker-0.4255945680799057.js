var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// .wrangler/tmp/pages-yqeK32/functionsWorker-0.4255945680799057.mjs
var __defProp2 = Object.defineProperty;
var __name2 = /* @__PURE__ */ __name((target, value) => __defProp2(target, "name", { value, configurable: true }), "__name");
async function onRequestPost(context) {
  try {
    const apiKey = context.env.GROQ_API_KEY;
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "GROQ_API_KEY missing" }), {
        status: 500,
        headers: { "Content-Type": "application/json" }
      });
    }
    const body = await context.request.json();
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const sanitizedMessages = rawMessages.filter(
      (m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim().length > 0
    ).slice(-12).map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 1200)
    }));
    const userTurns = sanitizedMessages.filter((m) => m.role === "user").length;
    if (userTurns === 0) {
      return new Response(JSON.stringify({ error: "En az bir mesaj gerekli." }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }
    const mustSummarize = Boolean(body.forceSummary) || userTurns >= 5;
    const systemPrompt = `Sen "Game Hub" \xE7ok oyunculu parti oyunu platformunun Oyun Tasar\u0131m Asistan\u0131s\u0131n.
Platform altyap\u0131s\u0131: React + TypeScript + Firebase Firestore (ger\xE7ek zamanl\u0131 oda senkronizasyonu) + Groq AI + WebRTC Sesli Sohbet. Oyunlar telefondan kolayca oynanan, 2\u201310 ki\u015Filik, 3\u20136 dakikal\u0131k h\u0131zl\u0131 parti oyunlar\u0131d\u0131r.

G\xF6revin: Kullan\u0131c\u0131n\u0131n anlatt\u0131\u011F\u0131 oyun fikrini samimi, yap\u0131c\u0131 ve k\u0131sa bir T\xFCrk\xE7e ile olgunla\u015Ft\u0131rmak.

Kurallar:
1. ${mustSummarize ? 'ZORUNLU \xD6ZET A\u015EAMASI: Art\u0131k yeni soru sorma! Konu\u015Fmay\u0131 toparla, "stage": "summary" d\xF6nd\xFCr ve t\xFCm detaylar\u0131 i\xE7eren "summary" nesnesini eksiksiz doldur. "reply" alan\u0131nda kullan\u0131c\u0131ya fikrin harika \u015Fekillendi\u011Fini ve a\u015Fa\u011F\u0131daki \xF6zeti onaylarsa geli\u015Ftiriciye g\xF6nderilece\u011Fini s\xF6yle.' : 'NETLE\u015ET\u0130RME A\u015EAMASI: E\u011Fer fikir hen\xFCz \xE7ok ham ise ("stage": "questioning"), fikri 1-2 c\xFCmleyle \xF6v\xFCp de\u011Ferlendir ve oyunu netle\u015Ftirecek EN FAZLA 2 k\u0131sa, somut soru sor (\xF6r. puanlama, tur s\xFCresi, rol da\u011F\u0131l\u0131m\u0131 veya AI rol\xFC hakk\u0131nda). E\u011Fer fikir zaten yeterince net ve oynanabilir durumdaysa do\u011Frudan "stage": "summary" ile \xF6zet kart\u0131n\u0131 olu\u015Ftur.'}
2. "summary" \xFCretirken:
   - "title": Ak\u0131lda kal\u0131c\u0131 T\xFCrk\xE7e oyun ad\u0131 (ba\u015F\u0131nda tek bir uygun emoji ile, \xF6r. "\u{1F575}\uFE0F Gizli G\xF6rev").
   - "tagline": Tek c\xFCmlelik vurucu a\xE7\u0131klama.
   - "concept": Oyunun temel mant\u0131\u011F\u0131 ve amac\u0131 (2-3 c\xFCmle).
   - "howToPlay": Tam 3 maddelik net oynan\u0131\u015F ad\u0131m\u0131.
   - "playersAndDuration": \xD6rn. "3-8 Ki\u015Fi \u2022 ~4 dk".
   - "aiFeasibility": Mevcut Firestore + Groq altyap\u0131s\u0131yla yap\u0131labilirlik notu (\xD6rn: "Kolay \u2014 Mevcut oda ve AI altyap\u0131s\u0131yla do\u011Frudan eklenebilir" veya "Orta \u2014 \xD6zel tur zamanlay\u0131c\u0131s\u0131 gerektirir").

SADECE \u015Fu JSON \u015Femas\u0131yla yan\u0131t ver:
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
    const model = context.env.GROQ_MODEL || "openai/gpt-oss-120b";
    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.5,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: systemPrompt }, ...sanitizedMessages]
      })
    });
    if (!groqRes.ok) {
      const detail = await groqRes.text();
      return new Response(JSON.stringify({ error: "Groq error", detail }), {
        status: 502,
        headers: { "Content-Type": "application/json" }
      });
    }
    const groqData = await groqRes.json();
    const raw = groqData.choices?.[0]?.message?.content || "{}";
    const cleanJson = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleanJson);
    const stage = parsed.summary ? "summary" : parsed.stage || "questioning";
    return new Response(
      JSON.stringify({
        stage,
        reply: parsed.reply || "Fikrini de\u011Ferlendirdim, detayland\u0131ral\u0131m!",
        summary: parsed.summary || null
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" }
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: "Brainstorm failed", detail: String(err) }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
}
__name(onRequestPost, "onRequestPost");
__name2(onRequestPost, "onRequestPost");
async function onRequestPost2(context) {
  try {
    const apiKey = context.env.GROQ_API_KEY;
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "GROQ_API_KEY missing" }), {
        status: 500,
        headers: { "Content-Type": "application/json" }
      });
    }
    const body = await context.request.json();
    const letter = (body.letter || "").trim().toLocaleUpperCase("tr-TR");
    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (entries.length === 0) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    const systemPrompt = `Sen T\xFCrk\xE7e "\u0130sim \u015Eehir" oyununun adil, bilgili ve sa\u011Fduyulu hakemisin. B\xFCy\xFCk/k\xFC\xE7\xFCk harf yaz\u0131m\u0131na tak\u0131lma; ger\xE7ek ve kategoriye uyan cevaplar\u0131 kabul et. Sadece istenen JSON format\u0131nda yan\u0131t ver.`;
    const userPrompt = `Bu turun harfi: "${letter}"

A\u015Fa\u011F\u0131daki JSON dizisindeki her cevab\u0131 de\u011Ferlendir:
${JSON.stringify(entries)}

Kurallar:
1. B\xDCY\xDCK/K\xDC\xC7\xDCK HARF DUYARSIZLI\u011EI: Oyuncular h\u0131zl\u0131 yazd\u0131klar\u0131 i\xE7in tamamen k\xFC\xE7\xFCk harfle (\xF6r. "tarkan", "istanbul", "aslan") veya tamamen b\xFCy\xFCk harfle (\xF6r. "ANKARA") yazabilir. B\xFCy\xFCk/k\xFC\xE7\xFCk harf fark\u0131n\u0131 KES\u0130NL\u0130KLE g\xF6rmezden gel; ba\u015F harf kontrol\xFCnde T\xFCrk\xE7e alfabe kurallar\u0131n\u0131 uygula (k\xFC\xE7\xFCk "i" -> b\xFCy\xFCk "\u0130", k\xFC\xE7\xFCk "\u0131" -> b\xFCy\xFCk "I"; \xD6/O, \xDC/U, \xC7/C, \u015E/S farkl\u0131 harflerdir).
2. Cevap "${letter}" harfiyle ba\u015Flamal\u0131 ve ilgili kategoriye uymal\u0131d\u0131r:
  - \u0130sim: Ger\xE7ek insan ad\u0131 (T\xFCrk\xE7e veya bilinen yabanc\u0131 isimler kabul).
  - \u015Eehir: T\xFCrkiye'den veya d\xFCnyadan ger\xE7ek bir \u015Fehir/il (\xFClke adlar\u0131n\u0131 reddet).
  - Hayvan: Ger\xE7ek bir hayvan t\xFCr\xFC.
  - Bitki: Ger\xE7ek bir bitki, \xE7i\xE7ek, a\u011Fa\xE7, meyve veya sebze.
  - E\u015Fya: Somut, g\xFCnl\xFCk hayatta veya mesleklerde kullan\u0131lan ger\xE7ek bir nesne/e\u015Fya.
  - \xDCnl\xFC: T\xFCrkiye'den veya d\xFCnyadan ger\xE7ek bir \xFCnl\xFC ki\u015Fi (m\xFCzisyen, \u015Fark\u0131c\u0131, oyuncu, futbolcu/sporcu, YouTuber/yay\u0131nc\u0131, yazar, bilim insan\u0131, siyaset\xE7i veya tarih\xEE fig\xFCr). Sadece ad\u0131, sadece soyad\u0131 veya sahne ad\u0131 yaz\u0131lm\u0131\u015F olsa bile (\xF6r. "Tarkan", "Hadise", "Messi", "Atat\xFCrk") ad\u0131n\u0131n, soyad\u0131n\u0131n veya sahne ad\u0131n\u0131n ba\u015F harfi "${letter}" ise KES\u0130NL\u0130KLE KABUL ET. Ger\xE7ek bir tan\u0131nm\u0131\u015F ki\u015Fiyse teredd\xFCt etmeden ge\xE7erli say.
3. K\xFC\xE7\xFCk yaz\u0131m/harf hatalar\u0131n\u0131 tolere et ama tamamen uydurma, anlams\u0131z veya yanl\u0131\u015F kategorideki kelimeleri reddet.
4. "normalizedKey": Ayn\u0131 cevab\u0131 farkl\u0131 b\xFCy\xFCk/k\xFC\xE7\xFCk harfle veya k\u0131sa/uzun yazan oyuncular\u0131 e\u015Fle\u015Ftirmek i\xE7in standart k\xFC\xE7\xFCk harfli T\xFCrk\xE7e anahtar \xFCret (\xF6r. "Atat\xFCrk", "atat\xFCrk" ve "Mustafa Kemal Atat\xFCrk" -> "mustafa kemal atat\xFCrk", "Aslan" ve "aslan" -> "aslan"). Ge\xE7ersiz cevaplarda bo\u015F string ver.
5. "reason": \xC7ok k\u0131sa (maks 4-5 kelime) T\xFCrk\xE7e gerek\xE7e yaz (\xF6r. "Ge\xE7erli", "\xDClke ad\u0131, \u015Fehir de\u011Fil", "Ger\xE7ek hayvan de\u011Fil").

SADECE \u015Fu JSON \u015Femas\u0131yla yan\u0131t ver:
{
  "results": [
    { "id": "...", "valid": true, "normalizedKey": "...", "reason": "..." }
  ]
}`;
    const model = context.env.GROQ_MODEL || "openai/gpt-oss-120b";
    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        reasoning_effort: "medium",
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ]
      })
    });
    if (!groqRes.ok) {
      const errText = await groqRes.text();
      return new Response(JSON.stringify({ error: "Groq error", detail: errText }), {
        status: 502,
        headers: { "Content-Type": "application/json" }
      });
    }
    const groqData = await groqRes.json();
    const rawContent = groqData.choices?.[0]?.message?.content || "{}";
    const cleanJson = rawContent.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleanJson);
    return new Response(JSON.stringify({ results: parsed.results || [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: "Evaluation failed", detail: String(err) }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
}
__name(onRequestPost2, "onRequestPost2");
__name2(onRequestPost2, "onRequestPost");
var SENTENCE_KEYS = /* @__PURE__ */ new Set([
  "question",
  "statement",
  "explanation",
  "prompt",
  "clue",
  "scenario",
  "hint",
  "description"
]);
var ENGLISH_STOPWORDS = /* @__PURE__ */ new Set([
  "the",
  "what",
  "which",
  "who",
  "where",
  "when",
  "how",
  "why",
  "is",
  "are",
  "was",
  "were",
  "does",
  "did",
  "has",
  "have",
  "had",
  "of",
  "to",
  "in",
  "for",
  "with",
  "from",
  "by",
  "about",
  "into",
  "that",
  "this",
  "these",
  "those",
  "their",
  "there",
  "they",
  "many",
  "much",
  "most",
  "more",
  "first",
  "known",
  "called",
  "between",
  "during",
  "before",
  "after",
  "under",
  "over",
  "true",
  "false",
  "because",
  "actually",
  "however",
  "world",
  "year",
  "years",
  "meters",
  "kilometers",
  "people",
  "country",
  "born",
  "founded",
  "invented",
  "released",
  "located",
  "written"
]);
var TURKISH_STOPWORDS = /* @__PURE__ */ new Set([
  "bir",
  "ve",
  "bu",
  "ile",
  "i\xE7in",
  "olan",
  "ka\xE7",
  "hangi",
  "kim",
  "nerede",
  "neden",
  "nas\u0131l",
  "ne",
  "zaman",
  "y\u0131l\u0131nda",
  "olarak",
  "daha",
  "en",
  "ilk",
  "son",
  "da",
  "de",
  "mi",
  "m\u0131",
  "mu",
  "m\xFC",
  "taraf\u0131ndan",
  "bulunur",
  "olmu\u015Ftur",
  "vard\u0131r",
  "ka\xE7t\u0131r",
  "nedir",
  "hangisidir",
  "de\u011Fildir",
  "ger\xE7ek",
  "yanl\u0131\u015F",
  "do\u011Fru",
  "ancak",
  "fakat",
  "g\xF6re",
  "\xFCzerinde",
  "alt\u0131nda",
  "aras\u0131nda",
  "kadar",
  "sonra",
  "\xF6nce",
  "y\u0131l",
  "metre",
  "ki\u015Fi",
  "adet",
  "b\xF6l\xFCm",
  "\xFClke",
  "\u015Fehir",
  "d\xFCnya",
  "ad\u0131",
  "nedir",
  "kimdir",
  "hangisi",
  "olur"
]);
var ENGLISH_UNITS = /* @__PURE__ */ new Set([
  "year",
  "years",
  "meter",
  "meters",
  "metre",
  "metres",
  "kilometer",
  "kilometers",
  "miles",
  "feet",
  "foot",
  "people",
  "person",
  "episodes",
  "books",
  "movies",
  "days",
  "hours",
  "minutes",
  "seconds",
  "degrees",
  "percent",
  "countries"
]);
var TURKISH_CHAR_REGEX = /[çğıöşüÇĞİÖŞÜ]/;
function extractValidJson(raw) {
  if (!raw) return null;
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    JSON.parse(cleaned);
    return cleaned;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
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
__name(extractValidJson, "extractValidJson");
__name2(extractValidJson, "extractValidJson");
function looksLikeEnglishSentence(text) {
  const words = text.toLowerCase().replace(/[^a-zçğıöşü\s]/g, " ").split(/\s+/).filter(Boolean);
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
__name(looksLikeEnglishSentence, "looksLikeEnglishSentence");
__name2(looksLikeEnglishSentence, "looksLikeEnglishSentence");
function hasEnglishLeakage(jsonStr) {
  try {
    let walk = /* @__PURE__ */ __name(function(node, key) {
      if (leaked || node === null || node === void 0) return;
      if (typeof node === "string") {
        const trimmed = node.trim();
        if (!trimmed) return;
        if (key === "unit" && ENGLISH_UNITS.has(trimmed.toLowerCase())) {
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
      if (typeof node === "object") {
        for (const [k, v] of Object.entries(node)) {
          walk(v, k);
          if (leaked) return;
        }
      }
    }, "walk");
    __name2(walk, "walk");
    const parsed = JSON.parse(jsonStr);
    let leaked = false;
    walk(parsed);
    return leaked;
  } catch {
    return false;
  }
}
__name(hasEnglishLeakage, "hasEnglishLeakage");
__name2(hasEnglishLeakage, "hasEnglishLeakage");
async function callGroq(apiKey, systemPrompt, userPrompt, useJsonObjectMode, temperature, reasoningEffort) {
  const payload = {
    model: "openai/gpt-oss-120b",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ],
    reasoning_effort: reasoningEffort,
    max_completion_tokens: 8192,
    temperature
  };
  if (useJsonObjectMode) {
    payload.response_format = { type: "json_object" };
  }
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify(payload)
  });
  const data = await response.json();
  return { ok: response.ok, status: response.status, data };
}
__name(callGroq, "callGroq");
__name2(callGroq, "callGroq");
async function ensureTurkishJson(apiKey, validJson) {
  if (!hasEnglishLeakage(validJson)) {
    return validJson;
  }
  const translateSystem = `Sen profesyonel bir T\xFCrk\xE7e oyun yerelle\u015Ftirme edit\xF6r\xFCs\xFCn.
Verilen JSON i\xE7indeki t\xFCm \u0130ngilizce metin de\u011Ferlerini (sorular, ifadeler, a\xE7\u0131klamalar, birimler ve \u0130ngilizce cevap c\xFCmleleri) do\u011Fal ve ak\u0131c\u0131 T\xDCRK\xC7E'ye \xE7evir.
- JSON anahtar adlar\u0131n\u0131 (key), say\u0131sal (number) ve boolean de\u011Ferleri ASLA de\u011Fi\u015Ftirme.
- Film/dizi/\u015Fark\u0131/marka gibi \xF6zel isimleri (\xF6r. Star Wars, Breaking Bad, NBA) koruyabilirsin ama etraf\u0131ndaki t\xFCm c\xFCmleler ve birimler ("y\u0131l", "metre", "ki\u015Fi" vb.) %100 T\xDCRK\xC7E olmal\u0131.
- Zaten T\xFCrk\xE7e olan k\u0131s\u0131mlar\u0131 aynen b\u0131rak.
- String de\u011Ferlerin i\xE7inde \xE7ift t\u0131rnak (") kullanma, gerekirse tek t\u0131rnak (') kullan.
- Yan\u0131t\u0131n SADECE ge\xE7erli bir JSON objesi olsun.`;
  const translated = await callGroq(apiKey, translateSystem, validJson, true, 0.2, "low");
  if (translated.ok) {
    const clean = extractValidJson(translated.data.choices?.[0]?.message?.content);
    if (clean) return clean;
  }
  return validJson;
}
__name(ensureTurkishJson, "ensureTurkishJson");
__name2(ensureTurkishJson, "ensureTurkishJson");
var onRequestPost3 = /* @__PURE__ */ __name2(async (context) => {
  try {
    const apiKey = context.env.GROQ_API_KEY;
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "GROQ_API_KEY tan\u0131ml\u0131 de\u011Fil." }), {
        status: 500,
        headers: { "Content-Type": "application/json" }
      });
    }
    const body = await context.request.json();
    const temperature = typeof body.temperature === "number" ? body.temperature : 0.7;
    const reasoningEffort = body.reasoningEffort ?? "low";
    const safeSystemPrompt = `ZORUNLU D\u0130L KURALI: \xC7\u0131kt\u0131daki T\xDCM metin de\u011Ferleri (soru, ifade, \u015F\u0131k, a\xE7\u0131klama, birim vb.) \u0130ST\u0130SNASIZ %100 do\u011Fal ve ak\u0131c\u0131 T\xDCRK\xC7E olmal\u0131d\u0131r. Konu ad\u0131 yabanc\u0131 bir dilde olsa bile (\xF6r. NBA, Formula 1, Star Wars, Anime) sorular\u0131, birimleri ("y\u0131l", "metre", "ki\u015Fi") ve a\xE7\u0131klamalar\u0131 KES\u0130NL\u0130KLE T\xDCRK\xC7E yaz; asla \u0130ngilizce c\xFCmle kurma.

${body.systemPrompt}

\xD6NEML\u0130 JSON KURALI: Yan\u0131t\u0131n SADECE ge\xE7erli ve eksiksiz bir JSON objesi olmal\u0131d\u0131r. String de\u011Ferlerin i\xE7inde asla \xE7ift t\u0131rnak (") kullanma, al\u0131nt\u0131 gerekirse tek t\u0131rnak (') kullan. Markdown kod blo\u011Fu veya ekstra a\xE7\u0131klama yazma.`;
    const safeUserPrompt = `${body.userPrompt}

[KES\u0130N KURAL: T\xFCm soru, ifade, \u015F\u0131k, birim ve a\xE7\u0131klamalar\u0131 YALNIZCA T\xDCRK\xC7E \xFCret. Tek bir c\xFCmle bile \u0130ngilizce olmas\u0131n.]`;
    const first = await callGroq(
      apiKey,
      safeSystemPrompt,
      safeUserPrompt,
      true,
      temperature,
      reasoningEffort
    );
    if (first.ok) {
      const valid = extractValidJson(first.data.choices?.[0]?.message?.content);
      if (valid) {
        const turkishJson = await ensureTurkishJson(apiKey, valid);
        return new Response(turkishJson, {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
    }
    const isJsonValidationError = first.data.error?.code === "json_validate_failed" || String(first.data.error?.message || "").includes("Failed to validate JSON");
    if (isJsonValidationError) {
      const salvaged = extractValidJson(first.data.error?.failed_generation);
      if (salvaged) {
        const turkishJson = await ensureTurkishJson(apiKey, salvaged);
        return new Response(turkishJson, {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      const fallback = await callGroq(
        apiKey,
        safeSystemPrompt,
        safeUserPrompt,
        false,
        Math.min(temperature, 0.4),
        "low"
      );
      if (fallback.ok) {
        const validFallback = extractValidJson(fallback.data.choices?.[0]?.message?.content);
        if (validFallback) {
          const turkishJson = await ensureTurkishJson(apiKey, validFallback);
          return new Response(turkishJson, {
            status: 200,
            headers: { "Content-Type": "application/json" }
          });
        }
      }
      return new Response(
        JSON.stringify({
          error: fallback.data.error?.message || "AI ge\xE7erli JSON \xFCretemedi, l\xFCtfen tekrar dene."
        }),
        {
          status: 502,
          headers: { "Content-Type": "application/json" }
        }
      );
    }
    return new Response(
      JSON.stringify({ error: first.data.error?.message || "Groq API hatas\u0131" }),
      {
        status: first.status,
        headers: { "Content-Type": "application/json" }
      }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}, "onRequestPost");
function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
__name(escapeHtml, "escapeHtml");
__name2(escapeHtml, "escapeHtml");
async function onRequestPost4(context) {
  try {
    const body = await context.request.json();
    const summary = body.summary;
    if (!summary || !summary.title || !summary.concept) {
      return new Response(JSON.stringify({ error: "Eksik fikir \xF6zeti." }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      });
    }
    const senderName = (body.senderName || "Anonim Oyuncu").trim().slice(0, 40);
    const senderUid = (body.senderUid || "unknown").trim().slice(0, 64);
    const transcript = Array.isArray(body.transcript) ? body.transcript.slice(-10) : [];
    const resendKey = context.env.RESEND_API_KEY;
    const toEmail = context.env.FEEDBACK_TO_EMAIL;
    const fromEmail = context.env.FEEDBACK_FROM_EMAIL || "Game Hub Atolye <onboarding@resend.dev>";
    if (!resendKey || !toEmail) {
      return new Response(
        JSON.stringify({
          ok: true,
          emailSent: false,
          reason: "RESEND_API_KEY veya FEEDBACK_TO_EMAIL tan\u0131ml\u0131 de\u011Fil"
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }
      );
    }
    const dateStr = (/* @__PURE__ */ new Date()).toLocaleString("tr-TR", {
      timeZone: "Europe/Istanbul"
    });
    const subject = `[Game Hub Fikir] ${summary.title} \u2014 ${senderName}`;
    const howToPlayHtml = (summary.howToPlay || []).map((step) => `<li style="margin-bottom:6px;">${escapeHtml(step)}</li>`).join("");
    const transcriptHtml = transcript.map(
      (m) => `
        <div style="margin-bottom:8px;padding:8px 12px;border-radius:8px;background:${m.role === "user" ? "#eef2ff" : "#f4f4f5"};">
          <strong>${m.role === "user" ? escapeHtml(senderName) : "\u{1F916} AI Tasar\u0131mc\u0131"}:</strong>
          <span>${escapeHtml(m.content)}</span>
        </div>`
    ).join("");
    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:640px;margin:0 auto;color:#18181b;line-height:1.5;">
        <div style="background:#312e81;color:#fff;padding:20px 24px;border-radius:14px 14px 0 0;">
          <div style="font-size:12px;text-transform:uppercase;letter-spacing:1px;opacity:0.85;">Game Hub \u2022 Yeni Oyun \xD6nerisi</div>
          <h1 style="margin:6px 0 0;font-size:22px;">${escapeHtml(summary.title)}</h1>
          <p style="margin:4px 0 0;font-size:14px;opacity:0.9;">${escapeHtml(summary.tagline)}</p>
        </div>

        <div style="border:1px solid #e4e4e7;border-top:none;padding:20px 24px;border-radius:0 0 14px 14px;background:#ffffff;">
          <table style="width:100%;font-size:13px;margin-bottom:16px;border-collapse:collapse;">
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>G\xF6nderen:</strong></td>
              <td style="padding:4px 0;">${escapeHtml(senderName)} (<code>${escapeHtml(senderUid)}</code>)</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>Tarih:</strong></td>
              <td style="padding:4px 0;">${escapeHtml(dateStr)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>Ki\u015Fi & S\xFCre:</strong></td>
              <td style="padding:4px 0;">${escapeHtml(summary.playersAndDuration)}</td>
            </tr>
            <tr>
              <td style="padding:4px 0;color:#71717a;"><strong>AI Uygunluk:</strong></td>
              <td style="padding:4px 0;color:#059669;font-weight:600;">${escapeHtml(summary.aiFeasibility)}</td>
            </tr>
          </table>

          <h3 style="margin:16px 0 6px;font-size:15px;">\u{1F3AF} Konsept & Ama\xE7</h3>
          <p style="margin:0 0 14px;font-size:14px;color:#3f3f46;">${escapeHtml(summary.concept)}</p>

          <h3 style="margin:16px 0 6px;font-size:15px;">\u{1F579}\uFE0F Nas\u0131l Oynan\u0131r?</h3>
          <ol style="margin:0 0 18px;padding-left:20px;font-size:14px;color:#3f3f46;">
            ${howToPlayHtml}
          </ol>

          <hr style="border:none;border-top:1px solid #e4e4e7;margin:18px 0;" />

          <h4 style="margin:0 0 10px;font-size:13px;color:#71717a;text-transform:uppercase;">\u{1F4AC} AI Beyin F\u0131rt\u0131nas\u0131 D\xF6k\xFCm\xFC</h4>
          ${transcriptHtml}
        </div>
      </div>
    `;
    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendKey}`
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [toEmail],
        subject,
        html
      })
    });
    if (!resendRes.ok) {
      const errDetail = await resendRes.text();
      return new Response(
        JSON.stringify({ ok: false, emailSent: false, detail: errDetail }),
        {
          status: 502,
          headers: { "Content-Type": "application/json" }
        }
      );
    }
    return new Response(JSON.stringify({ ok: true, emailSent: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: "Submit idea failed", detail: String(err) }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
}
__name(onRequestPost4, "onRequestPost4");
__name2(onRequestPost4, "onRequestPost");
var onRequestGet = /* @__PURE__ */ __name2(async () => {
  return new Response(JSON.stringify({ now: Date.now() }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store, max-age=0"
    }
  });
}, "onRequestGet");
var routes = [
  {
    routePath: "/api/brainstorm-game",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost]
  },
  {
    routePath: "/api/evaluate-isim-sehir",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost2]
  },
  {
    routePath: "/api/generate",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost3]
  },
  {
    routePath: "/api/submit-game-idea",
    mountPath: "/api",
    method: "POST",
    middlewares: [],
    modules: [onRequestPost4]
  },
  {
    routePath: "/api/time",
    mountPath: "/api",
    method: "GET",
    middlewares: [],
    modules: [onRequestGet]
  }
];
function lexer(str) {
  var tokens = [];
  var i = 0;
  while (i < str.length) {
    var char = str[i];
    if (char === "*" || char === "+" || char === "?") {
      tokens.push({ type: "MODIFIER", index: i, value: str[i++] });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", index: i++, value: str[i++] });
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", index: i, value: str[i++] });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", index: i, value: str[i++] });
      continue;
    }
    if (char === ":") {
      var name = "";
      var j = i + 1;
      while (j < str.length) {
        var code = str.charCodeAt(j);
        if (
          // `0-9`
          code >= 48 && code <= 57 || // `A-Z`
          code >= 65 && code <= 90 || // `a-z`
          code >= 97 && code <= 122 || // `_`
          code === 95
        ) {
          name += str[j++];
          continue;
        }
        break;
      }
      if (!name)
        throw new TypeError("Missing parameter name at ".concat(i));
      tokens.push({ type: "NAME", index: i, value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      var count = 1;
      var pattern = "";
      var j = i + 1;
      if (str[j] === "?") {
        throw new TypeError('Pattern cannot start with "?" at '.concat(j));
      }
      while (j < str.length) {
        if (str[j] === "\\") {
          pattern += str[j++] + str[j++];
          continue;
        }
        if (str[j] === ")") {
          count--;
          if (count === 0) {
            j++;
            break;
          }
        } else if (str[j] === "(") {
          count++;
          if (str[j + 1] !== "?") {
            throw new TypeError("Capturing groups are not allowed at ".concat(j));
          }
        }
        pattern += str[j++];
      }
      if (count)
        throw new TypeError("Unbalanced pattern at ".concat(i));
      if (!pattern)
        throw new TypeError("Missing pattern at ".concat(i));
      tokens.push({ type: "PATTERN", index: i, value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", index: i, value: str[i++] });
  }
  tokens.push({ type: "END", index: i, value: "" });
  return tokens;
}
__name(lexer, "lexer");
__name2(lexer, "lexer");
function parse(str, options) {
  if (options === void 0) {
    options = {};
  }
  var tokens = lexer(str);
  var _a = options.prefixes, prefixes = _a === void 0 ? "./" : _a, _b = options.delimiter, delimiter = _b === void 0 ? "/#?" : _b;
  var result = [];
  var key = 0;
  var i = 0;
  var path = "";
  var tryConsume = /* @__PURE__ */ __name2(function(type) {
    if (i < tokens.length && tokens[i].type === type)
      return tokens[i++].value;
  }, "tryConsume");
  var mustConsume = /* @__PURE__ */ __name2(function(type) {
    var value2 = tryConsume(type);
    if (value2 !== void 0)
      return value2;
    var _a2 = tokens[i], nextType = _a2.type, index = _a2.index;
    throw new TypeError("Unexpected ".concat(nextType, " at ").concat(index, ", expected ").concat(type));
  }, "mustConsume");
  var consumeText = /* @__PURE__ */ __name2(function() {
    var result2 = "";
    var value2;
    while (value2 = tryConsume("CHAR") || tryConsume("ESCAPED_CHAR")) {
      result2 += value2;
    }
    return result2;
  }, "consumeText");
  var isSafe = /* @__PURE__ */ __name2(function(value2) {
    for (var _i = 0, delimiter_1 = delimiter; _i < delimiter_1.length; _i++) {
      var char2 = delimiter_1[_i];
      if (value2.indexOf(char2) > -1)
        return true;
    }
    return false;
  }, "isSafe");
  var safePattern = /* @__PURE__ */ __name2(function(prefix2) {
    var prev = result[result.length - 1];
    var prevText = prefix2 || (prev && typeof prev === "string" ? prev : "");
    if (prev && !prevText) {
      throw new TypeError('Must have text between two parameters, missing text after "'.concat(prev.name, '"'));
    }
    if (!prevText || isSafe(prevText))
      return "[^".concat(escapeString(delimiter), "]+?");
    return "(?:(?!".concat(escapeString(prevText), ")[^").concat(escapeString(delimiter), "])+?");
  }, "safePattern");
  while (i < tokens.length) {
    var char = tryConsume("CHAR");
    var name = tryConsume("NAME");
    var pattern = tryConsume("PATTERN");
    if (name || pattern) {
      var prefix = char || "";
      if (prefixes.indexOf(prefix) === -1) {
        path += prefix;
        prefix = "";
      }
      if (path) {
        result.push(path);
        path = "";
      }
      result.push({
        name: name || key++,
        prefix,
        suffix: "",
        pattern: pattern || safePattern(prefix),
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    var value = char || tryConsume("ESCAPED_CHAR");
    if (value) {
      path += value;
      continue;
    }
    if (path) {
      result.push(path);
      path = "";
    }
    var open = tryConsume("OPEN");
    if (open) {
      var prefix = consumeText();
      var name_1 = tryConsume("NAME") || "";
      var pattern_1 = tryConsume("PATTERN") || "";
      var suffix = consumeText();
      mustConsume("CLOSE");
      result.push({
        name: name_1 || (pattern_1 ? key++ : ""),
        pattern: name_1 && !pattern_1 ? safePattern(prefix) : pattern_1,
        prefix,
        suffix,
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    mustConsume("END");
  }
  return result;
}
__name(parse, "parse");
__name2(parse, "parse");
function match(str, options) {
  var keys = [];
  var re = pathToRegexp(str, keys, options);
  return regexpToFunction(re, keys, options);
}
__name(match, "match");
__name2(match, "match");
function regexpToFunction(re, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.decode, decode = _a === void 0 ? function(x) {
    return x;
  } : _a;
  return function(pathname) {
    var m = re.exec(pathname);
    if (!m)
      return false;
    var path = m[0], index = m.index;
    var params = /* @__PURE__ */ Object.create(null);
    var _loop_1 = /* @__PURE__ */ __name2(function(i2) {
      if (m[i2] === void 0)
        return "continue";
      var key = keys[i2 - 1];
      if (key.modifier === "*" || key.modifier === "+") {
        params[key.name] = m[i2].split(key.prefix + key.suffix).map(function(value) {
          return decode(value, key);
        });
      } else {
        params[key.name] = decode(m[i2], key);
      }
    }, "_loop_1");
    for (var i = 1; i < m.length; i++) {
      _loop_1(i);
    }
    return { path, index, params };
  };
}
__name(regexpToFunction, "regexpToFunction");
__name2(regexpToFunction, "regexpToFunction");
function escapeString(str) {
  return str.replace(/([.+*?=^!:${}()[\]|/\\])/g, "\\$1");
}
__name(escapeString, "escapeString");
__name2(escapeString, "escapeString");
function flags(options) {
  return options && options.sensitive ? "" : "i";
}
__name(flags, "flags");
__name2(flags, "flags");
function regexpToRegexp(path, keys) {
  if (!keys)
    return path;
  var groupsRegex = /\((?:\?<(.*?)>)?(?!\?)/g;
  var index = 0;
  var execResult = groupsRegex.exec(path.source);
  while (execResult) {
    keys.push({
      // Use parenthesized substring match if available, index otherwise
      name: execResult[1] || index++,
      prefix: "",
      suffix: "",
      modifier: "",
      pattern: ""
    });
    execResult = groupsRegex.exec(path.source);
  }
  return path;
}
__name(regexpToRegexp, "regexpToRegexp");
__name2(regexpToRegexp, "regexpToRegexp");
function arrayToRegexp(paths, keys, options) {
  var parts = paths.map(function(path) {
    return pathToRegexp(path, keys, options).source;
  });
  return new RegExp("(?:".concat(parts.join("|"), ")"), flags(options));
}
__name(arrayToRegexp, "arrayToRegexp");
__name2(arrayToRegexp, "arrayToRegexp");
function stringToRegexp(path, keys, options) {
  return tokensToRegexp(parse(path, options), keys, options);
}
__name(stringToRegexp, "stringToRegexp");
__name2(stringToRegexp, "stringToRegexp");
function tokensToRegexp(tokens, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.strict, strict = _a === void 0 ? false : _a, _b = options.start, start = _b === void 0 ? true : _b, _c = options.end, end = _c === void 0 ? true : _c, _d = options.encode, encode = _d === void 0 ? function(x) {
    return x;
  } : _d, _e = options.delimiter, delimiter = _e === void 0 ? "/#?" : _e, _f = options.endsWith, endsWith = _f === void 0 ? "" : _f;
  var endsWithRe = "[".concat(escapeString(endsWith), "]|$");
  var delimiterRe = "[".concat(escapeString(delimiter), "]");
  var route = start ? "^" : "";
  for (var _i = 0, tokens_1 = tokens; _i < tokens_1.length; _i++) {
    var token = tokens_1[_i];
    if (typeof token === "string") {
      route += escapeString(encode(token));
    } else {
      var prefix = escapeString(encode(token.prefix));
      var suffix = escapeString(encode(token.suffix));
      if (token.pattern) {
        if (keys)
          keys.push(token);
        if (prefix || suffix) {
          if (token.modifier === "+" || token.modifier === "*") {
            var mod = token.modifier === "*" ? "?" : "";
            route += "(?:".concat(prefix, "((?:").concat(token.pattern, ")(?:").concat(suffix).concat(prefix, "(?:").concat(token.pattern, "))*)").concat(suffix, ")").concat(mod);
          } else {
            route += "(?:".concat(prefix, "(").concat(token.pattern, ")").concat(suffix, ")").concat(token.modifier);
          }
        } else {
          if (token.modifier === "+" || token.modifier === "*") {
            throw new TypeError('Can not repeat "'.concat(token.name, '" without a prefix and suffix'));
          }
          route += "(".concat(token.pattern, ")").concat(token.modifier);
        }
      } else {
        route += "(?:".concat(prefix).concat(suffix, ")").concat(token.modifier);
      }
    }
  }
  if (end) {
    if (!strict)
      route += "".concat(delimiterRe, "?");
    route += !options.endsWith ? "$" : "(?=".concat(endsWithRe, ")");
  } else {
    var endToken = tokens[tokens.length - 1];
    var isEndDelimited = typeof endToken === "string" ? delimiterRe.indexOf(endToken[endToken.length - 1]) > -1 : endToken === void 0;
    if (!strict) {
      route += "(?:".concat(delimiterRe, "(?=").concat(endsWithRe, "))?");
    }
    if (!isEndDelimited) {
      route += "(?=".concat(delimiterRe, "|").concat(endsWithRe, ")");
    }
  }
  return new RegExp(route, flags(options));
}
__name(tokensToRegexp, "tokensToRegexp");
__name2(tokensToRegexp, "tokensToRegexp");
function pathToRegexp(path, keys, options) {
  if (path instanceof RegExp)
    return regexpToRegexp(path, keys);
  if (Array.isArray(path))
    return arrayToRegexp(path, keys, options);
  return stringToRegexp(path, keys, options);
}
__name(pathToRegexp, "pathToRegexp");
__name2(pathToRegexp, "pathToRegexp");
var escapeRegex = /[.+?^${}()|[\]\\]/g;
function getOriginalPathPrefix(requestPath, normalizedPrefix) {
  let end = 0;
  for (let index = 0; index < normalizedPrefix.length; index++) {
    end++;
    if (normalizedPrefix[index] === "/") {
      while (requestPath[end] === "/") {
        end++;
      }
    }
  }
  return requestPath.slice(0, end);
}
__name(getOriginalPathPrefix, "getOriginalPathPrefix");
__name2(getOriginalPathPrefix, "getOriginalPathPrefix");
function* executeRequest(request) {
  const requestPath = new URL(request.url).pathname;
  const normalizedRequestPath = requestPath.replace(/\/+/g, "/");
  for (const route of [...routes].reverse()) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath) || routeMatcher(normalizedRequestPath);
    const originalMountMatch = mountMatcher(requestPath);
    const mountMatchResult = originalMountMatch || mountMatcher(normalizedRequestPath);
    if (matchResult && mountMatchResult) {
      const path = originalMountMatch ? originalMountMatch.path : getOriginalPathPrefix(requestPath, mountMatchResult.path);
      for (const handler of route.middlewares.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path
        };
      }
    }
  }
  for (const route of routes) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: true
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult && route.modules.length) {
      for (const handler of route.modules.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: matchResult.path
        };
      }
      break;
    }
  }
}
__name(executeRequest, "executeRequest");
__name2(executeRequest, "executeRequest");
var pages_template_worker_default = {
  async fetch(originalRequest, env, workerContext) {
    let request = originalRequest;
    const handlerIterator = executeRequest(request);
    let data = {};
    let isFailOpen = false;
    const next = /* @__PURE__ */ __name2(async (input, init) => {
      if (input !== void 0) {
        let url = input;
        if (typeof input === "string") {
          url = new URL(input, request.url).toString();
        }
        request = new Request(url, init);
      }
      const result = handlerIterator.next();
      if (result.done === false) {
        const { handler, params, path } = result.value;
        const context = {
          request: new Request(request.clone()),
          functionPath: path,
          next,
          params,
          get data() {
            return data;
          },
          set data(value) {
            if (typeof value !== "object" || value === null) {
              throw new Error("context.data must be an object");
            }
            data = value;
          },
          env,
          waitUntil: workerContext.waitUntil.bind(workerContext),
          passThroughOnException: /* @__PURE__ */ __name2(() => {
            isFailOpen = true;
          }, "passThroughOnException")
        };
        const response = await handler(context);
        if (!(response instanceof Response)) {
          throw new Error("Your Pages function should return a Response");
        }
        return cloneResponse(response);
      } else if ("ASSETS") {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      } else {
        const response = await fetch(request);
        return cloneResponse(response);
      }
    }, "next");
    try {
      return await next();
    } catch (error) {
      if (isFailOpen) {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      }
      throw error;
    }
  }
};
var cloneResponse = /* @__PURE__ */ __name2((response) => (
  // https://fetch.spec.whatwg.org/#null-body-status
  new Response(
    [101, 204, 205, 304].includes(response.status) ? null : response.body,
    response
  )
), "cloneResponse");
var drainBody = /* @__PURE__ */ __name2(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
__name2(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name2(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = pages_template_worker_default;
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
__name2(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
__name2(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");
__name2(__facade_invoke__, "__facade_invoke__");
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  static {
    __name(this, "___Facade_ScheduledController__");
  }
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name2(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name2(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name2(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
__name2(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name2((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name2((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
__name2(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;

// ../../../Users/bllar/AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody2 = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default2 = drainBody2;

// ../../../Users/bllar/AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError2(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError2(e.cause)
  };
}
__name(reduceError2, "reduceError");
var jsonError2 = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError2(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default2 = jsonError2;

// .wrangler/tmp/bundle-FJq3dY/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__2 = [
  middleware_ensure_req_body_drained_default2,
  middleware_miniflare3_json_error_default2
];
var middleware_insertion_facade_default2 = middleware_loader_entry_default;

// ../../../Users/bllar/AppData/Local/npm-cache/_npx/32026684e21afda6/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__2 = [];
function __facade_register__2(...args) {
  __facade_middleware__2.push(...args.flat());
}
__name(__facade_register__2, "__facade_register__");
function __facade_invokeChain__2(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__2(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__2, "__facade_invokeChain__");
function __facade_invoke__2(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__2(request, env, ctx, dispatch, [
    ...__facade_middleware__2,
    finalMiddleware
  ]);
}
__name(__facade_invoke__2, "__facade_invoke__");

// .wrangler/tmp/bundle-FJq3dY/middleware-loader.entry.ts
var __Facade_ScheduledController__2 = class ___Facade_ScheduledController__2 {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__2)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler2(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__2 === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__2.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__2) {
    __facade_register__2(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__2(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__2(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler2, "wrapExportedHandler");
function wrapWorkerEntrypoint2(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__2 === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__2.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__2) {
    __facade_register__2(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__2(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__2(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint2, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY2;
if (typeof middleware_insertion_facade_default2 === "object") {
  WRAPPED_ENTRY2 = wrapExportedHandler2(middleware_insertion_facade_default2);
} else if (typeof middleware_insertion_facade_default2 === "function") {
  WRAPPED_ENTRY2 = wrapWorkerEntrypoint2(middleware_insertion_facade_default2);
}
var middleware_loader_entry_default2 = WRAPPED_ENTRY2;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__2 as __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default2 as default
};
//# sourceMappingURL=functionsWorker-0.4255945680799057.js.map
