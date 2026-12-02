export interface ReleaseNote {
  version: string;
  date: string;
  title: string;
  highlights: string[];
  fixes?: string[];
}

export const RELEASES: ReleaseNote[] = [
  {
    version: '1.5.0',
    date: '02.12.2026',
    title: 'Özel Alan Adı & Sürüm Bildirimleri',
    highlights: [
      'Game Hub artık game-hub.bllarl.com.tr adresinde VPN gerekmeden yayında.',
      'Yeni sürümler çıktığında uygulama içi ve tarayıcı/PWA bildirimi eklendi.',
      'Sürüm notları (Yenilikler) ekranı eklendi; sürüm rozetinden her zaman açılabilir.',
    ],
  },
  {
    version: '1.4.3',
    date: '01.12.2026',
    title: 'Oda Bağlantı Kararlılığı',
    highlights: [
      'Kendi isteğinle odadan çıkarken veya tekrar katılırken oluşan hatalı "odadan çıkarıldın" uyarısı giderildi.',
    ],
    fixes: [
      'Firestore eski önbellek (cache) çakışması nedeniyle odaya yeniden girememe sorunu çözüldü.',
    ],
  },
  {
    version: '1.4.2',
    date: '30.11.2026',
    title: 'Ortak Arayüz & Türkçe Yapay Zeka İyileştirmeleri',
    highlights: [
      'Tüm oyunlar için ortak podyum, animasyonlu skor tablosu ve ses motoru devreye alındı.',
      'Aynı odada çakışan oyuncu isimlerini engelleyen kontrol eklendi.',
      'Yapay zeka soru ve değerlendirme çıktıları %100 Türkçe olacak şekilde güçlendirildi.',
    ],
  },
];

export const CURRENT_VERSION = RELEASES[0].version;