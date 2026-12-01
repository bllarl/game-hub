# 🎮 Game Hub

Arkadaş grubunla tarayıcı üzerinden anında oda kurup oynayabileceğin, yapay zeka destekli ve gerçek zamanlı çok oyunculu parti oyun platformu.

![Version](https://img.shields.io/github/package-json/v/bllarl/game-hub?style=flat-square&color=10b981)
![React](https://img.shields.io/badge/React-TypeScript-3178c6?style=flat-square)
![Firebase](https://img.shields.io/badge/Firebase-Firestore%20EU-ffca28?style=flat-square)
![Cloudflare](https://img.shields.io/badge/Cloudflare-Pages%20%26%20Functions-f38020?style=flat-square)

---

## 🕹️ Oyunlar

| Oyun | Tür | Öne Çıkan Mekanik |
| :--- | :--- | :--- |
| **🎯 Konu Sende** | AI Bilgi Yarışması | İstediğin konuda anlık 4 şıklı yarışma, 20 sn sayaç ve uzatma turları |
| **📏 Tam İsabet** | AI Sayısal Tahmin | Kesin sayısal sorularda en yakın ve en hızlı tahmin, tam isabet bonusu |
| **🎭 Gerçek mi, Blöf mü?** | AI Sezgi Oyunu | Şaşırtıcı bilgilerin gerçek mi yoksa yapay zeka uydurması mı olduğunu bul |
| **💣 Mayına Bastın!** | Sabotaj & Aralık Daraltma | 12 sn hamle süresi, **Yön Değiştir** ve **Pas Geç** sabotaj kartları |
| **👀 Kutuna Bak & Kitle** | Blöf & Strateji | Gizli kutular, **Sınırlı Kalkan**, **Zorla Takas** ve **Barışçıl** cesaret bonusu |
| **🃏 Eşini Bul!** | Çok Oyunculu Hafıza | `4×4`, `4×5`, `6×6` veya özel boyut, seri (combo) bonusu ve `3×4` uzatma masası |
| **📝 İsim Şehir** | AI Hakemli Kelime Yarışı | Ğ hariç Türkçe harf çarkı, animasyonlu ses efekti, Groq AI hakem (`10 / 5 / 0` puanlama) |

---

## ✨ Öne Çıkan Özellikler

* **Sıfır Kayıt, Anında Oda:** Firebase Anonymous Auth ile hesap açmadan 4 haneli kod veya davet linkiyle (`?room=XXXX`) katıl.
* **Otomatik Geri Bağlanma:** Sayfa yenilendiğinde aktif odaya ve oyunun kaldığı tura otomatik döner.
* **Çakışmasız Gerçek Zamanlı Senkronizasyon:** Avrupa (`europe-west3`) Firestore sunucusu ve kısmi alan güncellemesi (`patchGameState`) ile eşzamanlı tıklamalarda veri ezilmesi yaşanmaz.
* **Otomatik Host Devri & Kopma Koruması:** Oda kurucusu çıkarsa liderlik sonraki oyuncuya devredilir; sıra bazlı oyunlarda ayrılan oyuncu akışı kilitlemez.
* **Sentetik Ses Efektleri & Tema:** Harici ses dosyası gerektirmeyen Web Audio API efektleri ve Açık/Koyu tema desteği.

---

## 🛠️ Teknoloji Yığını

* **Frontend:** React, TypeScript, Vite, Tailwind CSS
* **Gerçek Zamanlı Veritabanı & Auth:** Firebase Firestore & Anonymous Authentication
* **Hosting & Backend Proxy:** Cloudflare Pages & Cloudflare Pages Functions (`/functions/api/*`)
* **Yapay Zeka:** Groq API (soru üretimi ve İsim Şehir AI Hakem doğrulaması)

---

## 🚀 Lokal Kurulum

```bash
git clone [https://github.com/bllarl/game-hub.git](https://github.com/bllarl/game-hub.git)
cd game-hub
npm install
Proje kök dizininde .env dosyası oluşturup Firebase yapılandırma değerlerini ekle:

VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...

AI destekli oyunların (/api/* Cloudflare Pages Functions) çalışması için Cloudflare Pages ortam değişkenlerine (veya lokalde .dev.vars dosyasına) Groq anahtarını ekle:

GROQ_API_KEY=...

Geliştirme sunucusunu başlat:
npm run dev

Üretim derlemesi al:
npm run build