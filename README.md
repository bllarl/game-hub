Markdown
# 🎮 Game Hub

Arkadaşlarınla 4 haneli oda koduyla anında buluşup gerçek zamanlı oynayabileceğin, yapay zeka destekli ve strateji odaklı çok oyunculu web parti oyunu platformu.

## 🕹️ Oyunlar

| Oyun | Tür | Özet |
| :--- | :--- | :--- |
| **🎯 Konu Sende** | AI Bilgi Yarışması | İstediğin konuyu yaz; yapay zeka 4 şıklı sorular ve uzatma yedekleri üretsin. 20 saniye süre ve eşitlik bozma turlarıyla yarış. |
| **📏 Tam İsabet** | Sayısal Tahmin & Hız | Cevabı kesin bir sayı olan sorularda en yakın tahmini yap. Eşitlikte hız konuşur, tam isabet ekstra bonus kazandırır. |
| **🎭 Gerçek mi, Blöf mü?** | Algı & Sezgi | Yapay zekanın getirdiği şaşırtıcı ifadelerin gerçekten yaşanmış mı yoksa uydurma mı olduğunu 15 saniyede tahmin et. |
| **💣 Mayına Bastın!** | Daralan Aralık & Sabotaj | Sırayla sayı söyleyip aralığı daralt; gizli mayına basan veya süresi dolan patlar. Sıkıştığında **🔄 Yön Değiştir** ve **⏭️ Pas Geç** kartlarını kullan. |
| **👀 Kutuna Bak & Kitle** | Blöf & İhanet | Her tur kendi kutunu gizlice gör. Elinde bomba varsa **🥷 Zorla Takas** ile rakibine kitle, elmas varsa sınırlı **🛡️ Kalkan** hakkını (oyun boyu 2 adet) koru veya **🤝 Barışçıl Kal** (+50 cesaret bonusu). |

## ✨ Özellikler

- **Gerçek Zamanlı Odalar:** 4 haneli oda kodu ile tek tıkla oda kurma, kopyalama ve katılma.
- **Oyun Öncesi Bilgilendirme & Hazır Onayı:** Host bir oyun seçtiğinde oyuncular kuralları görür ve herkes **Hazırım** dediğinde oyun başlar.
- **Karanlık & Aydınlık Tema:** Üst menüden tek tıkla değişen, animasyonlu ve tercih hatırlayan arayüz.
- **Ses Efektleri:** Hamle, geri sayım, doğru/yanlış ve kazanma efektleri + tek tıkla sessize alma.
- **Akıllı Soru Çeşitliliği:** AI tabanlı oyunlarda aynı konudaki tekrarları önlemek için yerel soru geçmişi takibi.

## 🛠️ Teknoloji Yığını

- **Frontend:** React, TypeScript, Vite, Tailwind CSS v4
- **Gerçek Zamanlı Altyapı:** Firebase (Realtime Database / Auth)
- **Hosting & Serverless AI Proxy:** Cloudflare Pages & Pages Functions (`/functions/api/generate.ts`)

## 📂 Proje Yapısı

```text
game-hub/
├── functions/
│   └── api/
│       └── generate.ts          # Cloudflare Pages Function (AI API proxy)
├── src/
│   ├── core/
│   │   ├── ai.ts                # AI içerik istemcisi
│   │   ├── firebase.ts          # Firebase yapılandırması
│   │   ├── questionHistory.ts   # Soru tekrarını önleme yardımcısı
│   │   ├── sound.ts             # Ses efektleri yöneticisi
│   │   ├── theme.ts             # Karanlık / aydınlık tema yönetimi
│   │   ├── types.ts             # Ortak oda ve oyun tipleri
│   │   └── useRoom.ts           # Gerçek zamanlı oda hook'u
│   ├── games/
│   │   ├── registry.ts          # Oyun kayıt defteri ve kurallar
│   │   ├── everything-quiz/     # Konu Sende
│   │   ├── closest-guess/       # Tam İsabet
│   │   ├── true-or-bluff/       # Gerçek mi, Blöf mü?
│   │   ├── hot-cold/            # Mayına Bastın!
│   │   └── box-duel/            # Kutuna Bak & Kitle
│   ├── App.tsx
│   └── index.css
└── package.json
🚀 Yerel Kurulum
Depoyu klonla ve bağımlılıkları kur:

Bash
git clone [https://github.com/bllarl/game-hub.git](https://github.com/bllarl/game-hub.git)
cd game-hub
npm install
Ortam değişkenlerini yapılandır:

Frontend için Firebase yapılandırma bilgilerini .env dosyasına ekle (VITE_FIREBASE_*).

Cloudflare Pages Functions (/api/generate) için GROQ_API_KEY ortam değişkenini Cloudflare Dashboard veya yerel Wrangler ayarlarında tanımla.

Geliştirme sunucusunu başlat:

Bash
npm run dev
Üretim derlemesi almak için:

Bash
npm run build
👤 Geliştirici
Bilal Aral — GitHub