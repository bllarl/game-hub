export const MIXED_TOPIC_LABEL = '🎲 Ortaya Karışık';

const RECENT_CATEGORIES_KEY = 'gamehub_recent_mixed_categories';
const MAX_RECENT_MEMORY = 45;

const MICRO_CATEGORIES: string[] = [
  "90'lar Türkçe Pop Müziği",
  'Yeşilçam Sineması',
  'Derin Deniz Canlıları',
  'Antik Mısır ve Firavunlar',
  'Uzay Görevleri ve Astronotlar',
  'Dünya Mutfakları ve Baharatlar',
  'Olimpiyat Oyunları ve Rekorlar',
  'Video Oyunları Tarihi',
  'Yunan ve İskandinav Mitolojisi',
  'Otomobil ve Klasik Araç Tarihi',
  'İnsan Anatomisi ve Beyin',
  'Dünya Mimarisi ve Gökdelenler',
  'Şaşırtıcı Bilimsel İcatlar',
  'Hayvanlar Aleminin Uç Özellikleri',
  'Rock ve Metal Müzik Tarihi',
  'Anime ve Manga Dünyası',
  'Türkiye Coğrafyası ve Şehirler',
  'Osmanlı ve Cumhuriyet Tarihi',
  'Futbol Dünya Kupaları',
  'NBA ve Basketbol Tarihi',
  'Formula 1 ve Motor Sporları',
  'Dünya Klasikleri ve Yazarlar',
  'Ünlü Ressamlar ve Sanat Eserleri',
  'Bilgisayar ve İnternet Tarihi',
  'Havacılık ve Uçaklar',
  'Kimya ve Elementler',
  'Volkanlar, Depremler ve Doğa Olayları',
  'Adalar, Boğazlar ve Okyanuslar',
  'Saatçilik ve Zaman Ölçümü',
  'Kahve, Çay ve İçecek Kültürü',
  'Dünya Bayrakları ve Başkentler',
  'Gündelik Eşyaların İcadı',
  'Oscar Tarihi ve Dünya Sineması',
  'Türk Dizileri ve Televizyon Kültürü',
  'Satranç ve Masa Oyunları',
  'Böcekler ve Mikro Dünya',
  'Dinozorlar ve Tarih Öncesi Çağlar',
  'Gezegenler ve Uzay Teleskopları',
  'Tıp Tarihi ve Büyük Keşifler',
  'Ekonomi ve Para Tarihi',
  'Fotoğrafçılık ve Kamera Tarihi',
  'Müzik Aletleri ve Orkestra',
  'Büyük Kaşifler ve Denizcilik',
  'Türk Mutfağı ve Yöresel Lezzetler',
  'Dünyadan İlginç Yasalar ve Gelenekler',
  'Yapay Zeka ve Robotik',
  'Kuşlar ve Göç Yolları',
  'Ağaçlar, Çiçekler ve Botanik',
  'Çizgi Roman ve Süper Kahramanlar',
  'Kış Sporları ve Dağcılık',
  'Arkeoloji ve Antik Kentler',
  'Dil, Kelime Kökenleri ve Alfabeler',
  'Psikoloji ve Algı İllüzyonları',
  'Antik Roma ve Gladyatörler',
  'Japon Kültürü ve Samuraylar',
  'Latin Amerika Tarihi ve Kültürü',
  'İskandinavya ve Kuzey Ülkeleri',
  'Demiryolları, Köprüler ve Tüneller',
  'Gökyüzü, Bulutlar ve Meteoroloji',
  'Şifreleme ve İstihbarat Tarihi',
  'Moda ve Tekstil Tarihi',
  'Atletizm ve Yüzme Rekorları',
  'Bilim Kurgu Sineması ve Edebiyatı',
  'Türk Halk Müziği ve Anadolu Kültürü',
  'Gemiler ve Denizaltılar',
  'Zehirli ve Tehlikeli Canlılar',
  'Çöller, Kutuplar ve Ekstrem İklimler',
  'Ünlü Mimarlar ve Heykeller',
  'Gastronomi ve Mutfak Rekorları',
  'Efsanevi Markalar ve Şirket Hikayeleri',
  'Radyo, Telgraf ve İletişim Tarihi',
  'Türk Edebiyatı ve Şairler',
];

export function isMixedTopic(topic: string): boolean {
  return topic.trim() === MIXED_TOPIC_LABEL;
}

function shuffle<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function loadRecentCategories(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_CATEGORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRecentCategories(picked: string[]) {
  try {
    const prev = loadRecentCategories();
    const merged = [...picked, ...prev.filter((c) => !picked.includes(c))].slice(
      0,
      MAX_RECENT_MEMORY
    );
    localStorage.setItem(RECENT_CATEGORIES_KEY, JSON.stringify(merged));
  } catch {
    // localStorage erişilemiyorsa sessiz geç
  }
}

export function pickMixedCategories(count: number): string[] {
  const recent = new Set(loadRecentCategories());
  const fresh = shuffle(MICRO_CATEGORIES.filter((c) => !recent.has(c)));
  const recycled = shuffle(MICRO_CATEGORIES.filter((c) => recent.has(c)));

  const result: string[] = [];
  const pool = [...fresh, ...recycled];

  while (result.length < count) {
    const remaining = count - result.length;
    const batch = result.length === 0 ? pool : shuffle(MICRO_CATEGORIES);
    result.push(...batch.slice(0, remaining));
  }

  saveRecentCategories(result);
  return result;
}

/**
 * AI'ın sorunun başına yanlışlıkla eklediği "Müzik Aletleri ve Orkestra: ..." veya
 * "Soru 1: ..." gibi kategori öneklerini temizler (film/kitap adlarındaki ":" işaretine dokunmaz).
 */
export function stripCategoryPrefix(text: string): string {
  let cleaned = text.trim();

  cleaned = cleaned.replace(/^\[[^\]]{2,50}\]\s*[:\-–—]?\s*/u, '');
  cleaned = cleaned.replace(/^(?:soru|ifade|tur|konu|kategori)\s*\d*\s*[:\-–—]\s*/iu, '');

  const colonIdx = cleaned.indexOf(':');
  if (colonIdx >= 3 && colonIdx <= 48) {
    const prefixLower = cleaned.slice(0, colonIdx).trim().toLocaleLowerCase('tr-TR');
    const isCategoryHeader = MICRO_CATEGORIES.some((cat) => {
      const catLower = cat.toLocaleLowerCase('tr-TR');
      return catLower === prefixLower || catLower.includes(prefixLower);
    });
    if (isCategoryHeader) {
      cleaned = cleaned.slice(colonIdx + 1).trim();
    }
  }

  return cleaned;
}

export function buildMixedTopicInstruction(count: number, itemWord = 'soru'): string {
  // Modeli zorlayıp bilgi uydurtmamak için istenenden 8 fazla aday kategori veriyoruz
  const poolSize = Math.min(MICRO_CATEGORIES.length, count + 8);
  const categories = pickMixedCategories(poolSize);

  return `MOD: ORTAYA KARIŞIK (Her ${itemWord} birbirinden tamamen bağımsız, farklı bir alandan olmalı!).
Aşağıdaki kategori havuzundan, %100 emin olduğun ve oyunun formatına en iyi uyan ${count} FARKLI kategori seç (aynı kategoriyi iki kez kullanma):
${categories.join(' | ')}

ÖNEMLİ KURALLAR:
- ${itemWord.toUpperCase()} METNİNİN BAŞINA KATEGORİ VEYA KONU ADI ASLA YAZMA! (Örn: "Müzik Aletleri: ..." veya "Formula 1: ..." şeklinde başlık koyma, doğrudan cümleye gir.)
- Çok klişe ilkokul sorularından (Eyfel Kulesi nerede, suyun formülü nedir, Türkiye'nin başkenti vb.) kaçın ama %100 kesin, net ve güvenilir bilgiler seç.`;
}