# 🎮 Game Hub

Arkadaşlarınla saniyeler içinde oda kurup tarayıcıdan (veya PWA olarak telefondan) oynayabileceğin, **gerçek zamanlı çok oyunculu** ve **yapay zeka destekli** parti oyun platformu.

🔗 **Canlı Demo:** [game-hub-8q0.pages.dev](https://game-hub-8q0.pages.dev/)

---

## 🕹️ Oyunlar (7 Farklı Mod)

| Oyun | Tür | Açıklama |
| :--- | :--- | :--- |
| **🎯 Konu Sende** | AI Bilgi | İster kendi konunu yaz, ister **🎲 Ortaya Karışık** (70+ alt kategori) seç; kesin doğruluk kilidi ve anti-streak şık karıştırmasıyla yarış. |
| **📏 Tam İsabet** | AI Tahmin | Cevabı pozitif tam sayı olan sorulara en yakın tahmini yap; eşitlikte hız konuşur, tam bilen ekstra puanı kapar. |
| **🎭 Gerçek mi, Blöf mü?** | AI Sezgi | Yapay zekanın ürettiği şaşırtıcı ifadelerin hangisi gerçek, hangisi ustaca bir blöf? 15 saniyede karar ver. |
| **📝 İsim Şehir** | AI Kelime | 3D slot makinesi harf çarkından (Ğ hariç 28 harf) gelen harfle 6 alanı doldur; **AI Hakem** cevapları kontrol edip benzersizlere +10, aynı cevaplara +5 puan verir. |
| **💣 Mayına Bastın!** | Sabotaj | Gizli mayın sayısına basmadan aralığı daralt; sıkıştığında **Yön Değiştir** ve **Pas Geç** kartlarıyla sırayı başkasına devret. |
| **👀 Kutuna Bak & Kitle** | Blöf & Strateji | Kendi kutunu gizlice gör; elinde bomba varsa rakibine zorla takas at, elmas varsa sınırlı kalkanını kullan ya da barışçıl kalıp cesaret bonusu al. |
| **🃏 Eşini Bul!** | Hafıza | Seçilebilir masa boyutu ve temalarla sırayla kart aç; üst üste eşleştirmelerde seri bonusu kazan, eşitlikte 3×4 uzatma masasına çık. |

---

## ✨ Öne Çıkan Özellikler

### Sosyal & Parti Deneyimi
- **Avatar Seçimi & Profil Hafızası:** 15 farklı emoji avatarı ve oyuncu adı `localStorage` üzerinden hatırlanır.
- **Tek Tıkla Davet & Paylaşım:** `?room=XXXX` otomatik bağlantı linki tek tıkla kopyalanır veya mobilde yerel paylaşım / masaüstünde WhatsApp üzerinden gönderilir.
- **Anlık Tepki Balonları:** Lobi ve oyun ekranında tüm oyuncuların ekranında yukarı süzülen canlı tepkiler (`😂 🔥 😱 👏 💀`) ve mobil uyumlu açılır tepki menüsü.
- **Oda Boyu Kupa (`🏆`) & Konfeti:** Odada kazanılan her oyun oyuncunun profiline kalıcı kupa olarak işlenir; oyun sonlarında tüm ekranlarda konfeti patlar.
- **Seyirci Modu & Host Kick:** Oyun başladıktan sonra linkle gelenler oyunu bozmadan **🍿 Seyirci Modu** ile izler ve sonraki oyuna otomatik dahil olur; Host AFK oyuncuları çıkarabilir.
- **Aynı İsim Koruması:** Firestore Transaction ile aynı odada aynı isimle mükerrer giriş engellenir.

### Tasarım, Animasyon & Ses Motoru 2.0
- **Dinamik Atmosfer:** Aktif oyuna göre renk değiştiren ambient arka plan, nokta dokulu arcade zemini, cam derinlikli yüzeyler, **Outfit + Inter** tipografi ve Aydınlık / Karanlık tema desteği.
- **Ortak Sahne Bileşenleri:** 3 basamaklı şampiyonluk podyumu, akarak artan puan sayacı (`+100` yüzen puan balonu), yanlış cevap titremesi, parıltılı AI yükleme ekranı ve slot makinesi harf çarkı.
- **Web Audio API Ses Motoru 2.0:** Harici ses dosyası olmadan tekil `AudioContext + DynamicsCompressor` ile gecikmesiz efektler; serilerde pentatonik gam yükselişi, son 5 saniyede kalp atışı gerilimi, patlama, kart çevirme ve karşılama sesleri.
- **PWA Desteği:** Telefonlarda **"Ana Ekrana Ekle"** ile tam ekran uygulama gibi çalışır.

### Altyapı & Güvenilirlik
- **%100 Türkçe AI İçerik Kilidi:** Groq API (`openai/gpt-oss-120b`) için katı Türkçe kuralı, JSON kurtarma katmanı ve İngilizce sızıntı denetçisi.
- **Sunucu Saat Senkronizasyonu:** `/api/time` + `clock.ts` ile cihazlar arası saat farkından kaynaklanan sayaç kaymaları otomatik sıfırlanır.
- **Ücretsiz Otomatik Oda Temizliği:** Oyuncu kalmayan odalar anında, sekmeyi kapatıp çıkanların sahipsiz odaları ise 24 saat sonra (`expiresAt`) arka planda toplu silinir.

---

## 🛠️ Teknoloji Yığını

- **Frontend:** React, TypeScript, Vite, Tailwind CSS
- **Gerçek Zamanlı Veritabanı & Auth:** Firebase (Anonymous Auth + Cloud Firestore)
- **Backend / Serverless API:** Cloudflare Pages Functions (`functions/api/`)
- **Yapay Zeka:** Groq API (`openai/gpt-oss-120b`)
- **Ses:** Web Audio API (Saf sentetik ses motoru)

---

## 🚀 Yerel Kurulum

```bash
# 1. Repoyu klonla
git clone [https://github.com/bllarl/game-hub.git](https://github.com/bllarl/game-hub.git)
cd game-hub

# 2. Bağımlılıkları yükle
npm install

# 3. Ortam değişkenlerini ayarla (.env)
# Firebase yapılandırma anahtarlarını (VITE_FIREBASE_*) ekle
# Cloudflare Pages ortamına GROQ_API_KEY tanımla

# 4. Geliştirme sunucusunu başlat
npm run dev

📂 Proje Yapısı
├── functions/api/
│   ├── generate.ts               # Groq AI içerik üretimi + JSON kurtarma + Türkçe koruma
│   ├── evaluate-isim-sehir.ts    # İsim Şehir AI Hakem endpoint'i
│   └── time.ts                   # Sunucu saat senkronizasyon endpoint'i
├── public/
│   ├── icon.svg                  # PWA uygulama ikonu
│   └── manifest.json             # PWA manifest dosyası
└── src/
    ├── core/
    │   ├── components/GameUI.tsx # Podyum, akan puan sayacı, akıllı AI yükleme
    │   ├── ai.ts                 # Frontend AI istemcisi
    │   ├── clock.ts              # Cihaz/sunucu saat ofset yöneticisi
    │   ├── firebase.ts           # Firebase başlatma
    │   ├── questionHistory.ts    # Tekrar eden soru engelleme geçmişi
    │   ├── randomTopics.ts       # 70+ kategorili Ortaya Karışık havuzu
    │   ├── sound.ts              # Web Audio API Ses Motoru 2.0
    │   ├── theme.ts              # Aydınlık / Karanlık tema yöneticisi
    │   ├── types.ts              # Ortak TypeScript tipleri
    │   └── useRoom.ts            # Oda, seyirci, kupa, tepki ve otomatik temizlik hook'u
    ├── games/                    # 7 oyun modülü + registry.ts
    └── App.tsx                   # Ana platform, lobi vitrini ve merkezi sahne yönetimi

👤 Geliştirici - Bilal Aral — GitHub