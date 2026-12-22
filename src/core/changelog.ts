export interface ReleaseNote {
  version: string;
  date: string;
  title: string;
  highlights: string[];
  fixes?: string[];
}

export const RELEASES: ReleaseNote[] = [
{
    version: '2.9.7',
    date: '22.12.2026',
    title: '📱 Mobil Google Girişi & Oturum İyileştirmeleri',
    highlights: [
      '📱 Android ve iOS cihazlarda Google ile giriş akışı yenilendi — hesap seçiminin ardından oyuna kesintisiz ve tek seferde bağlanırsın.',
    ],
    fixes: [
      '🔐 Mobil tarayıcılarda ve Ana Ekrana Ekle (PWA) modunda Google yönlendirme dönüşünde oturumun misafir olarak sıfırlanması sorunu giderildi.',
      '🧭 Instagram, WhatsApp ve benzeri uygulama içi tarayıcılardan açıldığında Chrome veya Safari yönlendirme uyarısı eklendi.',
    ],
},
{
    version: '2.9.6',
    date: '19.12.2026',
    title: '✨ Daha Ferah Üst Bar & Kompakt Lobi Oyuncu Kartları',
    highlights: [
      '🧭 Üst menü çubuğu tüm ekranlarda tek satırda kalacak şekilde sadeleştirildi; bildirim ve tema hızlı ayarları ☰ menüsünün en üstüne taşındı.',
      '👥 Lobideki oyuncu listesi kompakt yan yana hap görünümüne kavuştu — herhangi bir oyuncunun üzerine dokunarak etiketini, durumunu ve arkadaşlık seçeneklerini açılır kartta anında görebilirsin.',
    ],
    fixes: [
      '📱 Dar mobil ekranlarda lobi başlığı, profil kartı ve arkadaş listesi satırlarındaki taşmalar tamamen giderildi.',
    ],
},
{
    version: '2.9.5',
    date: '18.12.2026',
    title: '👥 Arkadaşlık Sistemi, Canlı Durum & Bildirimli Oda Daveti',
    highlights: [
      '👥 Arkadaş Ekleme: İster isim#XXXX etiketiyle ara, ister paylaşılabilir arkadaş linkini gönder, istersen de aynı odadaki ya da podyumdaki kayıtlı oyunculara tek tıkla (➕) istek at.',
      '🟢 Canlı Çevrimiçi Durumu: Arkadaş listende kimin çevrimiçi, hangi oyunun lobisinde ya da maçta olduğunu anlık gör; istersen gizlilik ayarlarından durumunu gizle.',
      '📨 Bildirimli Oda Daveti: Odandayken arkadaşlarını tek dokunuşla davet et — uygulama içi canlı kartla ve telefon/tarayıcı bildirimiyle doğrudan odana katılsınlar.',
      '🚪 Ayarlanabilir Lobi Katılım İzni: Profil gizliliğinden arkadaşlarının açık lobine izin isteyerek mi (🙋 Önerilen) yoksa doğrudan mı (🚪) gireceğini seç.',
      '🔒 Sadece Arkadaşlara Özel Oda: Oda kurarken veya lobide tek tıkla kilidi aç, odanı yalnızca arkadaşlarına ve davet ettiğin oyunculara özel tut.',
    ],
},
{
    version: '2.9.0',
    date: '18.12.2026',
    title: '👤 Hesapla Giriş, #XXXX Oyuncu Etiketi & Bulut Senkronu',
    highlights: [
      '👤 Hesapla Giriş (Google & E-posta): İstersen her zamanki gibi tek dokunuşla Misafir devam et, istersen Google veya E-posta hesabınla giriş yapıp oturumunu otomatik açık tut.',
      '🏷️ Kişisel Oyuncu Etiketi (isim#XXXX): Doğrulanmış hesabına özel 4 haneli benzersiz oyuncu etiketi seç, profilinden görünen adını, avatarını ve gizlilik tercihlerini dilediğin an düzenle.',
      '☁️ Cihazlar Arası İlerleme Senkronu: Tema, ses tercihi, favori avatarın ve Vaka 404 oynadığın vakalar hesabınla birlikte cihazların arasında otomatik eşitlenir.',
    ],
},
{
    version: '2.8.2',
    date: '18.12.2026',
    title: '✨ Ufak Dokunuşlar & Görünüm İyileştirmeleri',
    highlights: [
      '🎵 Müzik barı artık duyurulardan bağımsız olarak çalışıyor; dilediğinde tek tıkla kapatabilir, uzun parça adlarını kayan yazı eşliğinde rahatça görebilirsin.',
      '⚡ Tepki çubuğundaki ve ekranda süzülen tüm emoji ile özel tepkilerin boyutları dengelendi; hepsi aynı hizada ve daha derli toplu görünüyor.',
    ],
    fixes: [
      '⚽ Futbolcu Çifti oyununda uzun kulüp ve futbolcu isimlerinin kartlara ve 3×3 ızgara hücrelerine taşmadan temizce sığması sağlandı.',
      '📱 Küçük mobil ekranlarda oyun vitrini üst kontrollerinin daha düzenli yerleşmesi için ufak hizalama iyileştirmeleri yapıldı.',
    ],
},
{
    version: '2.8.1',
    date: '18.12.2026',
    title: '🎵 Duyuru Müziği & 🚀 Yakında Vitrin Kartları',
    highlights: [
      '🎵 Duyuru şeridine isteğe bağlı kompakt müzik oynatıcı eklendi: özel duyurularda tek dokunuşla parçayı dinleyebilir, istediğin an kapatabilirsin.',
      '🎙️ Sesli sohbete bağlandığında açık olan duyuru müziği otomatik olarak durur, sohbeti bölmez.',
      '🚀 Yakında gelecek yeni oyunlar ve alt modlar artık vitrinde ve kurulum ekranında özel "Yakında" kartlarıyla önceden görünür.',
    ],
},
{
    version: '2.8.0',
    date: '17.12.2026',
    title: '🔎 Yeni Oyun: Vaka 404!',
    highlights: [
      '🔎 Vaka 404 (2–6 Kişi, İş Birliği & Senaryo) vitrinde yayında — 5 özgün Türkçe gizem vakasıyla ekibinle masaya otur!',
      '📂 Asimetrik Delil Klasörleri: 4 farklı delil klasörü oyuncular arasında gizlice paylaştırılır; her dedektif yalnızca kendi dosyasını okur ve gerçek çelişki ancak konuşarak parçalar birleşince ortaya çıkar.',
      '📌 Ortak İpucu Panosu: Kritik bulduğun delilleri tek dokunuşla ortak panoya sabitle, çelişen kayıtları işaretle ve tıkanırsan ekipçe kademeli ipucu aç.',
      '⚖️ %100 Uzlaşma Finali: Fail, Kesin Delil ve Motivasyon sorularında odadaki tüm aktif oyuncular aynı şıkta buluşmadan rapor teslim edilemez; hızlı ve hatasız ekip Sherlock (S) rütbesini kapar!',
    ],
},
{
    version: '2.7.2',
    date: '17.12.2026',
    title: '🐵 Yeni Maymun Avatarı & Özel Maymun Tepkisi',
    highlights: [
      'Giriş ekranındaki avatar koleksiyonuna 🐵 Maymun avatarı eklendi (eski ahtapot avatarı seçili kullanıcılar otomatik olarak yeni Maymun avatarına geçer).',
      'Oda içi tepki çubuğuna neşeli ses efektli yeni özel Maymun tepkisi eklendi — hem masaüstünde hem mobilde tek dokunuşla masaya fırlat!',
    ],
    fixes: [
      'Mobil tepki çubuğu 7 farklı tepkiyle dar ekranlarda taşmadan rahatça kullanılabilecek şekilde düzenlendi.',
    ],
},
{
    version: '2.7.1',
    date: '17.12.2026',
    title: '⚽ Yeni Oyun: Futbolcu Çifti!',
    highlights: [
      '⚽ Futbolcu Çifti iki farklı modla vitrinde yayında!',
      '🎯 Kriter Çifti (2–12 Kişi): Kulüp + Kulüp, Kulüp + Ülke ve 2 Futbolcu → Ortak Kulüp sorularında hızlı ve kimsenin seçmediği benzersiz tahminlerle ekstra puan topla; her tur sonunda resmi kariyer kanıtlarını gör.',
      '⚔️ 3×3 Futbol Izgarası (2–8 Kişi): 1v1 veya 2 takımlı (X vs O) kapışmada her hücreye farklı futbolcu yerleştir, 3’lü sırayı kap ya da eşitlikte açılan Ani Ölüm uzatmasında maçı kazan!',
      '🔎 Akıllı Arama & Lig Seçimi: Süper Lig Ağırlıklı, 5 Büyük Lig veya Karışık havuzda; sadece güncel oyuncular ya da efsaneler dahil seçenekleriyle anlık arama yap.',
    ],
},
{
    version: '2.6.4',
    date: '17.12.2026',
    title: 'Oyun Kurulum Seçenekleri & Mod Tutarlılığı Güncellemesi',
    highlights: [
      'Oyun kurulum seçenekleri, mod geçişleri ve maç içi kural tutarlılığı tüm 10 oyunda iyileştirildi.',
      'Alt modlu oyunlarda tek aktif mod otomatik seçilir; bakımda olan modlar net bilgilendirme kartıyla görünür ve devam eden maçların kuralları tur boyunca korunur.',
      'Mayına Bastın, Kutu Düellosu, Eşini Bul, İsim Şehir, Şifre Avcısı ve Operasyon: Sıfır kurulum ekranlarına yeni esnek tur, süre, mayın/bomba ve mod seçenekleri kazandırıldı.',
    ],
    fixes: [
      'Mayına Bastın hamle geri sayım çubuğunun maç süresine göre doğru ölçeklenmesi düzeltildi.',
      'Şifre Avcısı 12 hak ve esnek tur süresi seçeneklerinde puan ve süre hesaplamaları eksiksiz uyumlu hale getirildi.',
    ],
},
{
    version: '2.6.3',
    date: '09.12.2026',
    title: 'Birleşik Geri Bildirim & Fikir Atölyesi',
    highlights: [
      '☰ Araçlar Menüsü’ne (giriş ve oda ekranında) tek pencereden erişilen birleşik "💬 Geri Bildirim & Fikir" sistemi eklendi: 🐛 Hata / Bulgu, ✨ İyileştirme / İstek ve etkileşimli 💡 Fikir Atölyesi artık tek yerde!',
      'Hata ve iyileştirme bildirimlerine opsiyonel 📷 ekran görüntüsü ekleme desteği geldi; seçilen görseller tarayıcıda otomatik sıkıştırılarak hızlıca iletilir.',
      'Oyun sonu ve Parti Maratonu podyumlarının en altına, ilgili oyun otomatik seçili açılan "🐛 Bir sorun mu gördün? Bildir" kısayolu eklendi.',
    ],
    fixes: [
      'Geri bildirim ve Fikir Atölyesi penceresi tüm ekranlarda oda bağlantısını ve canlı sesli sohbeti koparmadan ekranın tam ortasında açılacak şekilde düzenlendi.',
      'Fikir Atölyesi sohbet görünümünde mesaj yazma çubuğu hem mobilde hem masaüstünde altta sabit, mesaj geçmişi ise kendi içinde rahatça kaydırılabilir hale getirildi.',
    ],
},
{
    version: '2.6.2',
    date: '08.12.2026',
    title: 'Mobil Üst Menü Düzeni & Şifre Avcısı Kaydırma İyileştirmesi',
    highlights: [
      'Dar mobil ekranlarda oda kodu, lobi dönüşü, aktif sesli sohbet ve menü butonlarının çakışmadan tek satırda rahat görünmesi sağlandı.',
      '🔐 Şifre Avcısı oyununda yeni tahmin gönderildiğinde veya oyuna geri dönüldüğünde tahmin geçmişi listesi otomatik olarak en son tahmine yumuşakça kayar.',
    ],
    fixes: [
      'Mobilde zaten ☰ menüsü içinde yer alan tekil bildirim ve tema ikonlarının üst menüde fazladan görünüp butonları sıkıştırması giderildi.',
    ],
},
{
    version: '2.6.1',
    date: '08.12.2026',
    title: 'Vitrin Liste Görünümü, Süreli Şifre Avcısı & Operasyon: Sıfır Senkronizasyon Güncellemesi',
    highlights: [
      'Oyun Vitrini sağ üst köşesine Izgara (2’li) ve Liste (Sıralı) görünüm seçicisi eklendi; seçtiğin görünüm tarayıcında otomatik hatırlanır.',
      '🔐 Şifre Avcısı artık herkesin ortak süre (2 / 3 / 4 dk) boyunca yarışabileceği şekilde yenilendi — biri şifreyi erken kırsa bile diğer oyuncular tahmin yapmaya devam eder.',
      'Şifre Avcısı’na adil çok katmanlı puanlama geldi: Şifreyi kıranlar taban puan + kalan tahmin hakkı + hız bonusu + ilk kıran liderlik bonusu alır; kıramayanlar ise en yakın tahminleriyle kısmi puan toplar.',
    ],
    fixes: [
      '💣 Operasyon: Sıfır oyununda Teknisyen son modülü çözdüğünde bağlantı dalgalanması veya eşzamanlı güncellemeler nedeniyle ekranın diğer oyunculardan kopması giderildi; tüm hamleler ve oyun sonu artık sunucu onayıyla atomik olarak kaydedilir.',
      'Operasyon: Sıfır’da anlık bağlantı kopması yaşanırsa görünür uyarı, otomatik/manuel tekrar gönderme ve geri bağlanınca odanın gerçek durumuna anında senkronizasyon eklendi.',
    ],
},
{
    version: '2.6.0',
    date: '08.12.2026',
    title: 'Yeni İş Birliği Oyunu: 💣 Operasyon: Sıfır & Yenilenen Üst Menü',
    highlights: [
      'Yeni 2–6 kişilik asimetrik İş Birliği oyunu 💣 Operasyon: Sıfır yayında! Bir kişi cihazın başında Teknisyen olur, diğerleri yalnızca kendilerine atanan Teknik Çözüm Kılavuzu sayfalarından konuşup yönlendirir.',
      'Her maçta ezberlenemeyen yepyeni bir Kılavuz Revizyonu (#XXXX) üretilir: 🔌 Kablo Devresi, 🔣 Sembol Tuş Takımı, 🔴 Güvenlik Butonu, 🔐 Şifre Çarkı ve 📡 Sinyal Frekansı kuralları her elde sıfırdan yenilenir.',
      'Çoklu uzmanlarda tüm aktif kılavuz başlıkları ekranda görünür: sende olanlar "Sende" rozetiyle açılır, diğer uzmanların sekmeleri ise 🔒 kilitli rozetle sorumlu arkadaşının adıyla gösterilir.',
      'Üst menü sadeleştirilip tek satırda taşmayan modern bir Araçlar Menüsü (☰) ile yenilendi; bildirim ayarları penceresi tüm ekranlarda tam ortada açılacak şekilde güncellendi.',
    ],
    fixes: [
      'Teknisyen bağlantısı koparsa tek tıkla "🔧 Cihazı Devral", bir Uzman ayrılırsa sahipsiz kalan kılavuzların kalan uzmanlara otomatik/tek tıkla aktarılması eklendi.',
      'Görev sonunda tüm modüllerin gerçek çözümleri döküm kartında gösterilir; ekip zaferi ve skor kartı paylaşımı iş birliği sonuçlarına göre düzenlendi.',
    ],
},
{
    version: '2.5.0',
    date: '07.12.2026',
    title: 'Oyun İçi Dengeleme, Kural Senkronizasyonu & Vitrin İyileştirmeleri',
    highlights: [
      'Tüm 9 oyunda tur süresi, puanlama, hız bonusu ve kurulum varsayılanları tek merkezden tutarlı ve maç içi bozulmaya karşı korumalı hale getirildi.',
      'Devam eden maçlar kendi başlangıç kurallarıyla kesintisiz tamamlanırken yeni başlayan maçlar güncel oyun dengelerini anında alır.',
      'Oyun Vitrini kategori sıralaması, dinamik etiketler ve etkinlik duyuru bandı altyapısıyla daha akıcı hale getirildi.',
    ],
    fixes: [
      'Oda kapasitesi, otomatik kurucu devri ve seyirci terfisi akışları tüm ekranlarda ortak canlı yapılandırmayla senkronize edildi.',
      'Parti Maratonu oyun havuzu ve ara tablo alternatif oyun seçimi güncel vitrin durumlarıyla tam uyumlu hale getirildi.',
    ],
},
{
    version: '2.4.2',
    date: '07.12.2026',
    title: 'Tüm Oyunlarda Tam Katılım Kilidi & Anında Sonuçlanma İyileştirmeleri',
    highlights: [
      'Bayrak Bilmece, Konu Sende, Gerçek mi Blöf mü?, Tam İsabet ve Kutuna Bak & Kitle oyunlarında aktif oyuncuların tamamı seçimini göndermeden oda kurucusu cevabı erken açıklayamaz; herkes seçtiğinde "✨ Cevabı Açıkla" açılır, süre bitene kadar seçimler değiştirilebilir.',
      '🔐 Şifre Avcısı — Ortak Kasa Yarışı modunda gizli şifreyi ilk kıran oyuncu oyunu anında kazanır ve tüm masa doğrudan podyuma geçer.',
      '🔐 Şifre Avcısı — 2 kişilik Şifre Kur & Çöz düellosunda 2. turdaki oyuncu 1. tur liderinin puanını matematiksel olarak geçemeyecek duruma düşerse düello gereksiz uzamadan anında sonuçlanır.',
    ],
    fixes: [
      'Mayına Bastın!, Eşini Bul!, Kutuna Bak & Kitle, İsim Şehir ve Şifre Avcısı oyunlarında sırası olmayan bir rakip odadan ayrılıp tek oyuncu kaldığında oyunun boşa devam etmesi engellendi.',
      'Konu Sende, Gerçek mi Blöf mü?, Tam İsabet ve Kutuna Bak & Kitle oyunlarında zaman aşımı otomatik açılışında geçici ağ hatası sonrası yeniden deneme koruması eklendi.',
    ],
},
{
    version: '2.4.1',
    date: '07.12.2026',
    title: '🔐 Şifre Avcısı Yayında, Erken Açıklama Kilidi & Vitrin YENİ Rozeti',
    highlights: [
      'Yeni Zekâ & Düello oyunu 🔐 Şifre Avcısı vitrinde aktif! 2–12 kişilik "🏁 Ortak Kasa Yarışı" veya 2 kişilik "⚔️ Şifre Kur & Çöz" düellosunda renk+şekil erişilebilir sembollerle gizli şifreyi çöz.',
      'Oyun vitrinine en son eklenen 2 oyunda kategori veya kişi filtresi açıkken bile otomatik görünen ✨ YENİ rozeti eklendi.',
      'Bayrak Bilmece, Konu Sende, Gerçek mi Blöf mü? ve Tam İsabet oyunlarında henüz hiç kimse seçim yapmamışken oda kurucusunun cevabı erken açıklaması engellendi; en az 1 seçim geldiğinde buton aktifleşir ve süre bitene kadar seçimler değiştirilebilir.',
    ],
    fixes: [
      'Şifre Avcısı için canlı geri sayım ve süre dolumu yönetimi, düelloda rakip ayrılma kurtarma akışı, seyirci görünümü, atomik tahmin kaydı ve yüksek kontrast iyileştirmeleri tamamlandı.',
      'Firestore gizli kasa yazım kuralları Şifre Avcısı düello modunda yalnızca şifre kurma aşamasına kısıtlanarak sıkılaştırıldı.',
    ],
},
{
    version: '2.4.0',
    date: '07.12.2026',
    title: 'Tur Bazlı Sonradan Katılım (Drop-in) & 🏁 Bayrak Bilmece İyileştirmeleri',
    highlights: [
      'Tur bazlı 5 oyunda (Konu Sende, Tam İsabet, Gerçek mi Blöf mü?, İsim Şehir, Bayrak Bilmece) oyuna sonradan giren seyirciler tek dokunuşla "🎮 Sonraki Tura Katıl" diyerek yeni turda hemen masaya dahil olabilir.',
      'Bayrak Bilmece artık tüm oyuncular seçimini göndermeden oda kurucusunun cevabı erken açıklamasına izin vermez; 20 saniyelik süre bittiğinde ise otomatik olarak açıklanır.',
    ],
    fixes: [
      'Bayrak Bilmece cevap açma butonu, tüm aktif oyuncular seçim yapana kadar kilitli ve canlı sayaçlı (X/Y) gösterilecek şekilde düzenlendi.',
      'Firestore güvenlik kuralları seyircilerin sonradan katılım talebi (wantsToJoin) için sıkı doğrulamayla güncellendi.',
    ],
},
{
    version: '2.3.1',
    date: '06.12.2026',
    title: '🏁 Bayrak Bilmece Akış & Görsel Yükleme Düzeltmeleri',
    highlights: [
      'Bayrak Bilmece artık Konu Sende ile aynı rahat akışta çalışır: Süre dolana veya oda kurucusu cevabı açıklayana kadar seçtiğin şıkkı özgürce değiştirebilirsin.',
      'Herkes seçimini yaptığında tur aniden kapanmaz; oda kurucusunun ekranında belirgin "✨ Cevabı Açıkla" butonu açılır ve sonraki bayrağa da kurucu kontrolüyle geçilir.',
      'Maçtaki tüm bayraklar arka planda önceden önbelleğe yüklenir; görsel gelirken boş çerçeve yerine temaya uyumlu yükleme iskeleti görünür ve bağlantı koparsa otomatik SVG/yedek karta düşer.',
    ],
    fixes: [
      'Bayrak Bilmece cevap zamanı (answeredAt) sunucu saatine senkronize edildi; şık değiştirildiğinde hız bonusu güncel seçime göre hatasız hesaplanır.',
      'Otomatik tur geçişi yalnızca 20 saniyelik süre bittiğinde tetiklenecek şekilde düzenlendi.',
    ],
},
{
    version: '2.3.0',
    date: '05.12.2026',
    title: 'Yeni Oyun: 🏁 Bayrak Bilmece & Mobil Kategori Düzeltmesi',
    highlights: [
      'Yeni parti oyunu 🏁 Bayrak Bilmece eklendi! 190+ doğrulanmış ülke bayrağı, 10/15/20 bayrak seçeneği, Kolay/Orta/Zor seviyeleri, 20 saniyelik süre ve +1..+3 hız bonusu ile arkadaşlarınla yarış.',
      'Zor modda birbirine ikiz kadar benzeyen bayraklar çeldirici olarak gelir; zirvede eşitlik olursa ani ölüm uzatma bayrağı açılır.',
      'Bayrak görselleri tüm telefon ve bilgisayarlarda net görünecek şekilde çapraz platform yüksek çözünürlüklü görsellerle (SVG yedekli) sunulur.',
    ],
    fixes: [
      'Dar telefon ekranlarında Oyun Vitrini kategori sekmelerinin tek satırda sağa-sola akıcı kaydırılması ve "👥 Gruba Uygun" filtresinin çakışmadan tek dokunuşla erişilebilir kalması sağlandı.',
    ],
},
{
    version: '2.2.0',
    date: '05.12.2026',
    title: 'Kategori Vitrini, Lobi Durum Rozetleri & Gizli Kasa Altyapısı',
    highlights: [
      'Oyun Vitrini yenilendi: Yatay kaydırılabilir kategori sekmeleri (Parti & Bilgi, Sosyal Çıkarım, Zekâ & Düello, İş Birliği & Senaryo), tek dokunuşlu "👥 Gruba Uygun" filtresi ve mobilde 2 sütunlu kompakt kartlar eklendi.',
      'Lobide kendi kartının yanından tek dokunuşla durumunu seçebilir (⚡ Hazır, ☕ Çayda, 📞 Telefonda), arkadaşlarının canlı durumunu anında görebilirsin; oyun başlayınca herkes otomatik Hazır durumuna geçer.',
      'Yakında gelecek gizli rollü sosyal çıkarım ve iş birliği oyunları için oyuncuya özel gizli kasa altyapısı ve takım/taraf zaferi destekli ortak sonuç sistemi devreye alındı.',
    ],
    fixes: [
      'Parti Maratonu kurulumu ve ara tablo oyun değiştirme listesi yalnızca maratona uygun oyunları gösterecek şekilde güncellendi.',
      'Maç özeti ve paylaşılabilir skor kartı artık çoklu kazananlı taraf ve ekip zaferlerini de destekliyor.',
    ],
},
{
    version: '2.1.0',
    date: '05.12.2026',
    title: 'Güvenlik Kalkanı, TURN Ses Altyapısı, PWA İkonları & Optimizasyon',
    highlights: [
      'Tüm arka uç istekleri artık kaynak kontrolü, hız sınırı ve oturum doğrulamasıyla korunuyor.',
      '4.5G/5G mobil veri sesli sohbeti için Cloudflare Realtime TURN desteği (/api/turn-credentials) eklendi; tanımlı değilse ücretsiz STUN sunucularına kesintisiz geçiş yapılır.',
      'iOS ve Android "Ana Ekrana Ekle" deneyimi için 180×180, 192×192 ve 512×512 PNG + maskable uygulama ikonları üretildi.',
      'Odalarda maksimum 12 aktif oyuncu koruması devreye alındı; 13. ve sonraki katılımcılar otomatik seyirci olarak alınır ve yer açılınca sırayla oyuna katılır.',
    ],
    fixes: [
      'Soru geçmişi tek anahtarlı hafif önbelleğe alındı; tekrar soruları engellerken soru hazırlama hızı artırıldı.',
      'Uygulama geneli hata kalkanı eklendi ve kullanılmayan eski şablon dosyaları temizlendi.',
    ],
},
{
    version: '2.0.1',
    date: '05.12.2026',
    title: 'Tema, 3+ Kişi Ses Odası, Hız & Genel Kararlılık',
    highlights: [
      'Aydınlık ve karanlık tema artık telefon veya bilgisayarın sistem temasından etkilenmeden her cihazda kusursuz kontrastla çalışır; ilk açılıştaki tema sıçraması giderildi.',
      '3 ve daha fazla kişilik ses odalarındaki tek yönlü ses ve bağlantı düşmesi sorunları çözüldü; tarayıcı ses izni engeli için tek tıkla "🔊 Sesi Aç" kurtarma bandı eklendi.',
      'Tüm oyunlar talep anında yüklenecek şekilde bölündü (ilk açılış paketi 5 kat küçüldü), oyun sırasındaki beklenmedik hatalara karşı hata kalkanı ve oyun boyunca ekran uyanık tutma desteği eklendi.',
      'Arayüz metinleri, oyun açıklamaları ve maç içi mesajlar daha doğal, samimi bir arkadaş ortamı Türkçesiyle yenilendi.',
    ],
    fixes: [
      '7 oyunun tamamında tur geçişi, puanlama, kupa/seri ödülü, eşitlik ve host devri uç durumları düzeltildi.',
      'Mobilde sol alt tepki menüsünün oyun kartlarıyla çakışması giderildi; eski oda içi tepki ve ses sinyallerinin otomatik temizlenmesi sağlandı.',
      'PWA güncelleme bildirimi ve uygulama yükleme akışındaki küçük aksaklıklar giderildi.',
    ],
},
{
    version: '2.0.0',
    date: '05.12.2026',
    title: 'Paylaşılabilir Maç Karnesi',
    highlights: [
      'Tekil oyun podyumu (GamePodium) ve Parti Maratonu final podyumuna tek tıkla "📸 Skor Kartını Paylaş" özelliği eklendi.',
      'Harici kütüphane olmadan tarayıcıda saf HTML5 Canvas ile 1080×1350 koyu/altın parti temalı PNG sonuç kartı üretilir; Game Hub başlığı, oda kodu, ilk 3 podyum sıralaması (avatar, puan, kupa/seri rozeti), AI Hakem yorumu ve oyuncu mini ünvanları şık tipografiyle yer alır.',
      'Mobilde Web Share API (navigator.share) ile WhatsApp ve sistem paylaşım menüsüne doğrudan PNG gönderilir; masaüstünde veya desteklenmeyen tarayıcılarda görsel otomatik indirilir ve onay bildirimi gösterilir.',
    ],
},
{
    version: '1.14.0',
    date: '05.12.2026',
    title: 'AI Hakem Karakteri & Maç Özeti',
    highlights: [
      'Lobi, oyun briefing ekranı ve Parti Maratonu kurulumuna canlı-senkron AI Hakem Karakteri seçimi eklendi: 🎙️ Standart, 🌶️ Acımasız ve 🌀 Absürt.',
      'Her tekli oyun ve Parti Maratonu final podyumunda Groq AI destekli 2 cümlelik esprili maç yorumu ve tüm oyuncular için benzersiz mini ünvanlar (ör. "Günün Blöfçüsü", "Son Saniye Kahramanı") otomatik üretilir.',
      'Seçilen hakem karakteri İsim Şehir AI değerlendirme gerekçelerinin üslubuna da adil doğruluk kurallarını bozmadan yansıtılır; API gecikmelerinde yerel yedek hakem kesintisiz devreye girer.',
    ],
},
{
    version: '1.13.0',
    date: '05.12.2026',
    title: 'Parti Maratonu (3 & 5 Oyunluk Turnuva)',
    highlights: [
      'Lobide 3 veya 5 benzersiz oyundan oluşan canlı-senkron Parti Maratonu kurulumu ve tek tıkla "🎲 Rastgele Seç" özelliği eklendi.',
      'Her oyun için 100 MP Sıralama + 100 MP Normalize Performans (maks. 200 MP) puan sistemi, oyunlar arası Maraton Ara Tablosu ve seri sonu Genel Şampiyonluk Podyumu devreye alındı.',
      'Maraton finalinde genel şampiyona +2 🏆 kupa ve +1 🔥 galibiyet serisi ödülü eklendi; otomatik host devri ve seyirci terfisiyle tam uyumlu çalışır.',
    ],
},
{
    version: '1.12.0',
    date: '05.12.2026',
    title: 'Seri Galibiyet Çerçevesi & Şampiyon Tacı',
    highlights: [
      'Üst üste 2 oyun kazanan oyunculara ateşli galibiyet çerçevesi, 3+ kupa veya 3+ seri yakalayanlara altın taç çerçevesi eklendi.',
    ],
},
{
    version: '1.11.0',
    date: '05.12.2026',
    title: 'Otomatik Host Devri',
    highlights: [
      'Oda kurucusu sekmesini kapattığında veya bağlantısı 18 saniyeden uzun süre koptuğunda kurucu yetkisi otomatik olarak sıradaki aktif oyuncuya devredilir.',
    ],
},
{
    version: '1.10.0',
    date: '05.12.2026',
    title: 'Canlı Oyun Kurulum Ekranları',
    highlights: [
      'Tüm oyunların kurulum aşaması canlı izlenebilir hale getirildi; oda kurucusunun seçtiği konu, tur sayısı, zorluk ve mod ayarları tüm oyuncuların ekranında anlık görünür.',
    ],
},
{
    version: '1.9.2',
    date: '03.12.2026',
    title: 'Özel Şapkalı Reaksiyon Çıkartması',
    highlights: [
      'Oda içi anlık tepki menüsüne standart emojilerin yanına özel şapkalı reaksiyon çıkartması eklendi.',
    ],
},
{
    version: '1.9.1',
    date: '03.12.2026',
    title: 'AI Oyun Atölyesi Mesaj & Sohbet Kapasitesi Artışı',
    highlights: [
      'Oyun fikri öneri alanındaki tek seferlik mesaj sınırı 400 karakterden 1.200 karaktere çıkarıldı ve canlı karakter sayacı eklendi.',
      'AI Tasarım Asistanı ile fikri olgunlaştırma sohbet turu 5 mesaja yükseltildi.',
    ],
},
{
    version: '1.9.0',
    date: '03.12.2026',
    title: 'AI Oyun Tasarım Atölyesi & Fikir Öneri Sistemi',
    highlights: [
      'Oyun Vitrini altına oyuncuların kendi oyun fikirlerini paylaşabileceği "Aradığın bir oyun mu var?" alanı eklendi.',
      'AI Tasarım Asistanı ile 1–2 soruda netleştirilen fikirleri tek onayla geliştiriciye ileten özet ve gönderim sistemi devreye alındı.',
    ],
},
{
    version: '1.8.3',
    date: '02.12.2026',
    title: 'İsim Şehir İtiraz Oylaması, Blöf Rozetleri & PWA İyileştirmeleri',
    highlights: [
      'İsim Şehir tur sonuçlarına AI hakem kararlarına karşı çoğunluk oylamasıyla sonuç ve puan değiştiren canlı "İtiraz" sistemi eklendi.',
      'Gerçek mi, Blöf mü? oyununda her tur sonunda oyuncuların Gerçek veya Blöf seçimi ve doğruluğu rozetlerle görünür hale getirildi.',
      'Neler Yeni? penceresine tüm mobil tarayıcılara uyumlu adım adım "Ana Ekrana Ekle" rehberi eklendi.',
    ],
    fixes: [
      'İsim Şehir AI hakeminin büyük/küçük harf duyarlılığı ve Ünlü kategorisi tanıma hassasiyeti düzeltildi.',
      'Farklı mobil tarayıcılarda bildirim izni isteme ve durum gösterimi kararlı hale getirildi.',
    ],
},
{
    version: '1.8.1',
    date: '02.12.2026',
    title: 'Mobil Üst Menü & Ses Kontrolü Düzenlemesi',
    highlights: [
      'Telefon ekranlarında üst menü ve canlı ses odası kontrolleri taşmayacak şekilde iki satırlı düzenli görünüme geçirildi.',
      'Alt köşedeki sürüm ve profil rozetlerinin oyun butonlarının üzerine binmesi engellendi.',
    ],
},
{
    version: '1.8.0',
    date: '02.12.2026',
    title: 'Odaya Entegre Canlı Sesli Sohbet',
    highlights: [
      'Üst menüye isteğe bağlı "Sese Katıl", mikrofon aç/kapat ve sesten ayrıl kontrolleri eklendi.',
      'Konuşan oyuncuların avatarının etrafında gerçek zamanlı yeşil konuşma halkası ve mikrofon durum rozeti eklendi.',
      'Yankı ve gürültü engelleme ile sesli sohbet sırasında mobil ekran uyku kilidi koruması devreye alındı.',
    ],
},
{
    version: '1.7.1',
    date: '02.12.2026',
    title: 'Konu Sende: Oyuncu Cevap Rozetleri',
    highlights: [
      'Konu Sende oyununda her soru açıklandığında oyuncuların hangi şıkkı işaretlediği ve doğru/yanlış durumu (✓ / ✕) görünür hale getirildi.',
    ],
  },
  {
    version: '1.7.0',
    date: '02.12.2026',
    title: 'Yapay Zeka Oyunlarına Zorluk Seviyeleri',
    highlights: [
      'Konu Sende, Tam İsabet ve Gerçek mi, Blöf mü? oyunlarına Kolay, Orta ve Zor zorluk seçenekleri eklendi.',
      'Her oyunun mantığına özel yapay zeka soru kalibrasyonu ve oyun içi zorluk rozeti eklendi.',
    ],
    fixes: [
      'Tam İsabet oyununda mobil ekranlarda tahmin gönderme butonunun taşma sorunu giderildi.',
    ],
   },
   {
    version: '1.6.0',
    date: '02.12.2026',
    title: 'Mayına Bastın: Mayın Tarlası Modu & Mobil İyileştirmeler',
    highlights: [
      'Mayına Bastın! oyununa yeni "Mayın Tarlası Modu" eklendi: Seçilen aralıkta (1–16’dan 1–64’e kadar) kapalı kutular açılır, oyuncular sırayla kutu seçer ve bombaya basan patlar.',
      'Mayın Tarlası moduna gizli mayın sayısı seçimi (1, 2, 3, 5) ve komşu mayın sayısını gösteren ipucu (0-1-2) seçeneği eklendi.',
      'Tur sonunda sahadaki tüm gizli mayınları gösteren harita ifşası eklendi.',
    ],
    fixes: [
      'Mobil ekranlarda sayı tahmin formundaki "Gönder" butonunun ve üst güncelleme çubuğunun ekrandan taşma sorunu giderildi.',
    ],
  },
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