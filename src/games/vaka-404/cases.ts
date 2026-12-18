import type { VakaCase } from './types';

/**
 * 5 El Yapımı, Mantık Hatasız Türkçe Dedektiflik Vakası (Vaka 404).
 * Her vakada:
 * - Gerçek çelişki en az 2 farklı klasördeki deliller karşılaştırıldığında açığa çıkar.
 * - En az 1 ikna edici yanıltıcı (red herring) ipucu bulunur.
 * - Her klasör 4–5 kısa (1–2 cümlelik) net delil kartından oluşur.
 */
export const BUILTIN_VAKA_CASES: VakaCase[] = [
  // =========================================================================
  // 1. BOĞAZ'DA GALA (KOLAY)
  // =========================================================================
  {
    id: 'vaka-bogaz-gala',
    title: "Boğaz'da Gala",
    subtitle: 'Yalıdaki mücevher kasasından 12 milyon TL’lik Kız Kulesi Yakutu kayboldu.',
    difficulty: 'easy',
    estimatedMinutes: 8,
    themeTag: 'Sosyete & Mücevher',
    isBuiltIn: true,
    status: 'active',
    summary:
      'Ünlü koleksiyoner Haluk Bey’in Boğaz’daki yalısında verilen gala gecesinde, 2. kattaki özel vitrin kasasında saklanan Kız Kulesi Yakutu 21:30–22:00 arasında çalındı. Alarm sistemi hiç çalmadı ve yalıdan kimse dışarı çıkmadı. Yakut hâlâ yalıda saklı — faili, ele veren kesin delili ve motivasyonunu bulun!',
    suspects: [
      {
        id: 's_selin',
        name: 'Selin Aksoy',
        role: 'Sanat Danışmanı',
        avatarEmoji: '🎨',
        shortBio: 'Haluk Bey’in tüm koleksiyonunun sigorta ve ekspertiz işlerini yönetiyor.',
      },
      {
        id: 's_kerem',
        name: 'Kerem Şef',
        role: 'Baş Aşçı',
        avatarEmoji: '👨‍🍳',
        shortBio: 'Gecenin özel menüsünü hazırlıyor; servis merdivenini en sık kullanan kişi.',
      },
      {
        id: 's_demir',
        name: 'Demir Kaya',
        role: 'Güvenlik Şefi',
        avatarEmoji: '🕶️',
        shortBio: 'Yalının kameralarından, alarm kartlarından ve koruma ekibinden sorumlu.',
      },
      {
        id: 's_naz',
        name: 'Naz Erdem',
        role: 'Konuk Kemancı',
        avatarEmoji: '🎻',
        shortBio: 'Salonda canlı müzik yapıyor; 21:40’ta 15 dakikalık mola verdi.',
      },
    ],
    folders: [
      {
        id: 'f_cam',
        title: 'Kamera & Kapı Kayıtları',
        icon: '📹',
        clues: [
          {
            id: 'bg_c1',
            timeTag: '21:34',
            subjectTag: 'Bahçe Kamerası',
            text: 'Selin Aksoy ve Naz Erdem’in 21:34 ile 21:54 arasında kesintisiz bahçe terasında sohbet ettiği net biçimde görülüyor.',
          },
          {
            id: 'bg_c2',
            timeTag: '21:41',
            subjectTag: 'Servis Merdiveni',
            text: '2. kata çıkan servis kapısı 21:41’de yalnızca "Yönetici Kartı #01" ile açılmış; kapı 6 dakika sonra tekrar kapanmış.',
          },
          {
            id: 'bg_c3',
            timeTag: '21:42',
            subjectTag: 'Kasa Koridoru',
            text: 'Kasa koridoru kamerası 21:42’de elektriği kesilerek 5 dakika boyunca kararmış; kayıt 21:47’de geri gelmiş.',
          },
          {
            id: 'bg_c4',
            timeTag: '21:45',
            subjectTag: 'Mutfak Kapısı',
            text: 'Kerem Şef’in 21:43’te mutfaktan çıkıp 21:48’de kiler koridorundan terli halde döndüğü kameralara yansımış.',
          },
        ],
      },
      {
        id: 'f_tanik',
        title: 'Tanık İfadeleri',
        icon: '🗣️',
        clues: [
          {
            id: 'bg_t1',
            timeTag: '21:35–21:55',
            subjectTag: 'Demir Kaya İfadesi',
            text: 'Demir, 21:35 ile 21:55 arasında tek başına iskele ucunda kız kardeşiyle telefon görüşmesi yaptığını söylüyor.',
          },
          {
            id: 'bg_t2',
            timeTag: '21:44',
            subjectTag: 'Garson İfadesi',
            text: 'Garson, Kerem Şef’i 21:45’te bodrum şarap kilerinde düşen tatlı tepsisini toplarken gördüğünü doğruluyor.',
          },
          {
            id: 'bg_t3',
            timeTag: '21:20',
            subjectTag: 'Haluk Bey',
            text: 'Haluk Bey, "Yönetici Kartı #01"in yedeksiz tek kopyasının yalnızca Demir Kaya’da bulunduğunu belirtiyor.',
          },
          {
            id: 'bg_t4',
            timeTag: '21:15',
            subjectTag: 'Davetli Notu',
            text: 'Bir davetli, Selin’in kasa odasının şifresini sorduğunu duyduğunu iddia ediyor ancak Selin sigorta fotoğrafı çektiğini söylüyor.',
          },
        ],
      },
      {
        id: 'f_dijital',
        title: 'Dijital & Finans İzleri',
        icon: '📱',
        clues: [
          {
            id: 'bg_d1',
            timeTag: '21:40–21:48',
            subjectTag: 'Yalı Wi-Fi Logu',
            text: 'Demir Kaya’nın telefonu 21:40’ta iskele erişim noktasından kopup 21:42’de doğrudan "2. Kat Kasa Koridoru" Wi-Fi ağına bağlanmış.',
          },
          {
            id: 'bg_d2',
            timeTag: '21:35–21:55',
            subjectTag: 'Arama Kaydı',
            text: 'Demir’in telefonunda 21:35–21:55 arasında kız kardeşiyle yapılmış hiçbir arama kaydı bulunmuyor.',
          },
          {
            id: 'bg_d3',
            timeTag: '19:10',
            subjectTag: 'SMS Bildirimi',
            text: 'Demir’e akşam 19:10’da "Yarına kadar 1.8 milyon TL bahis borcun ödenmezse işin biter" mesajı gelmiş.',
          },
          {
            id: 'bg_d4',
            timeTag: '18:00',
            subjectTag: 'Kredi Kaydı',
            text: 'Kerem Şef’in yeni restoran açmak için bankadan kredi reddi aldığı görülüyor ancak acil bir icra takibi yok.',
          },
        ],
      },
      {
        id: 'f_fiziksel',
        title: 'Fiziksel Olay Yeri',
        icon: '🧪',
        clues: [
          {
            id: 'bg_p1',
            timeTag: 'Olay Yeri',
            subjectTag: 'Sigorta Kutusu',
            text: '2. kat koridor sigorta kapağında önceki akşamki bakımdan kalma kuru tereyağı lekesi ve yeni kırılmış siyah bir telsiz klipsi var.',
          },
          {
            id: 'bg_p2',
            timeTag: 'Olay Yeri',
            subjectTag: 'Telsiz İncelemesi',
            text: 'Yalı personelinin telsizleri kontrol edildiğinde yalnızca Demir Kaya’nın telsizinin kemer klipsinin taze kırıldığı görülüyor.',
          },
          {
            id: 'bg_p3',
            timeTag: 'Kasa Camı',
            text: 'Kasa camı kırılmamış; alarm paneli bakım anahtarıyla sessizce devre dışı bırakılıp geri açılmış.',
          },
          {
            id: 'bg_p4',
            timeTag: 'Bahçe İzi',
            text: 'Naz Erdem’in keman kutusu arandı; yalnızca nota defterleri ve yedek reçine çıktı.',
          },
        ],
      },
    ],
    hints: [
      'Kerem Şef’in kiler koridorunda görülmesi ve sigortadaki yağ izi sizi yanıltmasın; 21:41–21:47 arasında 2. katta kimin telefonu sinyal verdiğine bakın.',
      'Demir Kaya iskelede telefonla konuştuğunu iddia ediyor ama Wi-Fi logu 21:42’de 2. katta olduğunu, Yönetici Kartı #01’in de tek başına onda olduğunu gösteriyor.',
    ],
    questions: {
      culpritId: 's_demir',
      evidenceOptions: [
        {
          id: 'ev_wifi_kart',
          label: 'Demir’in 21:42’de 2. kat Wi-Fi ağına bağlanması + tek Yönetici Kartı #01 ve kırık telsiz klipsi',
        },
        {
          id: 'ev_yag',
          label: 'Sigorta kutusundaki tereyağı lekesi ve Kerem Şef’in terli halde mutfağa dönmesi',
        },
        {
          id: 'ev_selin',
          label: 'Selin’in davet öncesi kasa şifresini sorması ve sigorta belgelerini yönetmesi',
        },
        {
          id: 'ev_keman',
          label: 'Naz Erdem’in 21:40’ta sahneden 15 dakikalık mola vermesi',
        },
      ],
      correctEvidenceId: 'ev_wifi_kart',
      motiveOptions: [
        {
          id: 'mot_bahis',
          label: 'Ertesi güne kadar ödemesi gereken 1.8 milyon TL yasa dışı bahis borcunu kapatmak',
        },
        {
          id: 'mot_restoran',
          label: 'Reddedilen restoran kredisi yerine kendi lokantasını açmak',
        },
        {
          id: 'mot_sigorta',
          label: 'Yakutun sigorta priminden komisyon almak',
        },
        {
          id: 'mot_intikam',
          label: 'Gala gecesinde ücretinin geç ödenmesine kızıp intikam almak',
        },
      ],
      correctMotiveId: 'mot_bahis',
    },
    resolutionStory: {
      keyContradiction:
        'Demir 21:35–21:55 arasında iskelede telefonla konuştuğunu iddia etti; ancak arama kaydı boştu, telefonu 21:42’de 2. Kat Kasa Koridoru Wi-Fi’sine bağlandı ve sigorta kutusunda kendi kırık telsiz klipsi bulundu.',
      steps: [
        'Demir Kaya, 19:10’da gelen 1.8 milyon TL’lik bahis borcu tehdidi üzerine yakutu o gece almaya karar verdi.',
        '21:41’de yalnızca kendisinde bulunan Yönetici Kartı #01 ile 2. kat servis merdiveninden kasa koridoruna çıktı.',
        '21:42’de koridor sigortasını indirirken telsiz klipsini kırdı; bakım anahtarıyla alarmı sessizce kapatıp yakutu aldı.',
        '21:47’de elektriği tekrar açıp iskeleye indi ancak telefonunun Wi-Fi geçiş logunu silemediği için ele verildi.',
      ],
    },
  },

  // =========================================================================
  // 2. GECE EKSPRESİ VAGON 4 (ORTA)
  // =========================================================================
  {
    id: 'vaka-ekspres-vagon4',
    title: 'Gece Ekspresi Vagon 4',
    subtitle: 'Kar altındaki gece treninde Prof. Tarık’ın şifreli batarya prototipi çalındı.',
    difficulty: 'medium',
    estimatedMinutes: 10,
    themeTag: 'Tren & Casusluk',
    isBuiltIn: true,
    status: 'active',
    summary:
      'Ankara–Kars Gece Ekspresi’nin 4. yataklı vagonunda, enerji mühendisi Prof. Tarık’ın patent aşamasındaki katı-hal batarya prototipi 01:00–02:15 arasında çantasından çalındı. Tren yoğun kar yüzünden hiç durmadı; hırsız hâlâ vagonda. Çelişkili ifadeleri ve geçiş kayıtlarını yan yana koyup gerçeği çıkarın!',
    suspects: [
      {
        id: 's_leyla',
        name: 'Leyla Arslan',
        role: 'Baş Asistan',
        avatarEmoji: '👩‍🔬',
        shortBio: 'Prototipin 3 yıllık Ar-Ge sürecinde Prof. Tarık’ın sağ kolu oldu.',
      },
      {
        id: 's_kaan',
        name: 'Kaan Yılmaz',
        role: 'Vagon Kondüktörü',
        avatarEmoji: '🚆',
        shortBio: '4. vagonun gece nöbetçisi; tüm kompartımanların mekanik yedek anahtarı onda.',
      },
      {
        id: 's_melis',
        name: 'Melis Bora',
        role: 'Ekonomi Muhabiri',
        avatarEmoji: '📰',
        shortBio: 'Yeni batarya lansmanı için özel röportaj yapmak üzere trende bulunuyor.',
      },
      {
        id: 's_onur',
        name: 'Onur Çetin',
        role: 'Rakip Firma Direktörü',
        avatarEmoji: '💼',
        shortBio: 'Aynı trende tesadüfen(?) 4. vagonda seyahat eden rakip enerji şirketi yöneticisi.',
      },
    ],
    folders: [
      {
        id: 'f_koridor',
        title: 'Vagon & Turnike Kayıtları',
        icon: '🚪',
        clues: [
          {
            id: 'ex_k1',
            timeTag: '01:20',
            subjectTag: '4. Vagon Koridoru',
            text: 'Onur Çetin 01:20’de elinde su şişesiyle koridorda yürümüş, 01:24’te kendi kompartımanına (4B) girip sabaha kadar çıkmamış.',
          },
          {
            id: 'ex_k2',
            timeTag: '01:38',
            subjectTag: 'Vagon Geçiş Turnikesi',
            text: 'Yemekli vagondan 4. vagona geçiş turnikesi 01:38’de Leyla Arslan’ın yolcu kartıyla açılmış; 01:51’de yemekli vagona geri dönüş kaydı var.',
          },
          {
            id: 'ex_k3',
            timeTag: '01:05–02:10',
            subjectTag: 'Kondüktör Kabini',
            text: 'Kondüktör Kaan’ın mekanik anahtar kutusu 00:40’tan beri mühürlü ve yerinden hiç alınmamış.',
          },
          {
            id: 'ex_k4',
            timeTag: '01:42',
            subjectTag: 'Kompartıman 4A',
            text: 'Prof. Tarık 01:15’te uyku ilacı içip uyumuş; 4A kapısının içten sürgüsü açık kalmış.',
          },
        ],
      },
      {
        id: 'f_ifadeler',
        title: 'Yolcu İfadeleri',
        icon: '🗣️',
        clues: [
          {
            id: 'ex_i1',
            timeTag: '01:10–02:30',
            subjectTag: 'Leyla İfadesi',
            text: 'Leyla, 01:10’dan 02:30’a kadar yemekli vagondan bir saniye bile ayrılmadığını ve Melis’le sohbet ettiğini iddia ediyor.',
          },
          {
            id: 'ex_i2',
            timeTag: '01:35',
            subjectTag: 'Melis İfadesi',
            text: 'Melis, 01:35 civarında Leyla’nın "lavaboya gidip geleceğim" diyerek masadan kalktığını ve yaklaşık 15 dakika geciktiğini söylüyor.',
          },
          {
            id: 'ex_i3',
            timeTag: '01:22',
            subjectTag: 'Kaan İfadesi',
            text: 'Kondüktör Kaan, 01:22’de Onur’un Prof. Tarık’ın kapısının önünde duraksadığını görünce onu uyardığını anlatıyor.',
          },
          {
            id: 'ex_i4',
            timeTag: '22:30',
            subjectTag: 'Yemekli Vagon Garsonu',
            text: 'Akşam yemeğinde Prof. Tarık, patent başvurusunda yalnızca kendi adını yazacağını söyleyince Leyla’nın masadan gergin kalktığı görülmüş.',
          },
        ],
      },
      {
        id: 'f_kompartiman',
        title: 'Kompartıman İncelemesi',
        icon: '🔍',
        clues: [
          {
            id: 'ex_m1',
            timeTag: '4A Çanta Kilidi',
            text: 'Alüminyum prototip çantası zorlanmamış; 4 haneli şifre ilk denemede doğru girilerek sessizce açılmış.',
          },
          {
            id: 'ex_m2',
            timeTag: 'Şifre Bilgisi',
            text: 'Prof. Tarık, çantanın 4 haneli laboratuvar şifresini dünyada yalnızca kendisinin ve baş asistanı Leyla’nın bildiğini söylüyor.',
          },
          {
            id: 'ex_m3',
            timeTag: 'Koku İzi',
            text: 'Çantanın metal sapında belirgin bir lavanta el kremi kokusu kalmış; Leyla’nın çantasında aynı marka lavanta kremi bulunuyor.',
          },
          {
            id: 'ex_m4',
            timeTag: 'Koridor Zemini',
            text: '4A kapısının önünde Onur’un giydiği siyah deri ayakkabıya benzeyen kuru bir çamur lekesi var (01:20’deki yürüyüşten).',
          },
        ],
      },
      {
        id: 'f_bilet',
        title: 'Bilet & İletişim Kayıtları',
        icon: '🎫',
        clues: [
          {
            id: 'ex_b1',
            timeTag: '01:58',
            subjectTag: 'Şifreli Mesaj',
            text: 'Leyla’nın ikinci SIM kartından 01:58’de yurtdışı bir numaraya "Numune elimde, Erzurum durağında buluşuyoruz" mesajı gitmiş.',
          },
          {
            id: 'ex_b2',
            timeTag: '23:00',
            subjectTag: 'Onur’un E-postası',
            text: 'Onur’un telefonunda "Kars’taki rüzgâr santrali ihalesi için sabah toplantıya yetişeceğim" yazışması bulunuyor.',
          },
          {
            id: 'ex_b3',
            timeTag: '01:40',
            subjectTag: 'Melis’in Telefonu',
            text: 'Melis 01:36–01:52 arasında yemekli vagonda röportaj notlarını editörüne canlı olarak yazıp göndermiş.',
          },
          {
            id: 'ex_b4',
            timeTag: '18:15',
            subjectTag: 'Patent Taslağı',
            text: 'Prof. Tarık’ın taslağında "Tek Buluş Sahibi: Prof. Tarık" ibaresi yer alıyor; Leyla’nın 3 yıllık emeği listeden çıkarılmış.',
          },
        ],
      },
    ],
    hints: [
      'Onur’un 01:20’de koridorda görülmesi dikkat dağıtıcı; asıl ipucu çantanın zorlanmadan şifreyle açılması ve 01:38–01:51 arasındaki 13 dakikalık kayıp zaman.',
      'Leyla yemekli vagondan hiç ayrılmadığını söyledi ama Melis 15 dakika gittiğini hatırlıyor ve turnike kaydı 01:38’de Leyla’nın 4. vagona geçtiğini kanıtlıyor.',
    ],
    questions: {
      culpritId: 's_leyla',
      evidenceOptions: [
        {
          id: 'ev_turnike_sifre',
          label: 'Leyla’nın 01:38–01:51 turnike geçiş kaydı + yalnızca onun bildiği şifreyle açılan çanta ve 01:58 teslimat mesajı',
        },
        {
          id: 'ev_onur_ayak',
          label: 'Onur’un 01:20’de kapı önünde duraksaması ve koridordaki çamur izi',
        },
        {
          id: 'ev_kaan_anahtar',
          label: 'Kondüktör Kaan’ın tüm kompartımanların mekanik anahtarına sahip olması',
        },
        {
          id: 'ev_melis_not',
          label: 'Melis’in batarya hakkında özel röportaj yapmak için trende bulunması',
        },
      ],
      correctEvidenceId: 'ev_turnike_sifre',
      motiveOptions: [
        {
          id: 'mot_patent',
          label: '3 yıllık emeğinin patentten silinmesi üzerine prototipi gizli alıcıya satmak',
        },
        {
          id: 'mot_rekabet',
          label: 'Rakip firmanın Kars ihalesini kazanmasını sağlamak',
        },
        {
          id: 'mot_haber',
          label: 'Yılın en büyük teknoloji skandalı haberini ilk yayınlayan gazeteci olmak',
        },
        {
          id: 'mot_borc',
          label: 'Tren personelinin düşük maaşını telafi etmek',
        },
      ],
      correctMotiveId: 'mot_patent',
    },
    resolutionStory: {
      keyContradiction:
        'Leyla 01:10–02:30 arası yemekli vagondan hiç ayrılmadığını iddia etti; fakat turnike 01:38’de onun kartıyla 4. vagona geçişi kaydetti ve çanta zorlanmadan yalnızca onun bildiği 4 haneli şifreyle açıldı.',
      steps: [
        'Akşam yemeğinde patent başvurusundan adının silindiğini öğrenen Leyla, prototipi dış alıcıya satma planını devreye soktu.',
        '01:35’te Melis’in yanından "lavaboya gidiyorum" diyerek kalktı ve 01:38’de kartıyla 4. vagona geçti.',
        'Prof. Tarık’ın bildiği şifreyle çantayı sessizce açtı, prototipi alıp 01:51’de yemekli vagona döndü.',
        '01:58’de ikinci hattından "Erzurum durağında teslim" mesajını gönderdi ancak turnike kaydı ve lavanta kremi izi onu ele verdi.',
      ],
    },
  },

  // =========================================================================
  // 3. MÜZEDE GECE YARISI (ORTA)
  // =========================================================================
  {
    id: 'vaka-muze-gece',
    title: 'Müzede Gece Yarısı',
    subtitle: 'Sergi açılışından saatler önce 16. yüzyıl deniz haritası sahtesiyle değiştirildi.',
    difficulty: 'medium',
    estimatedMinutes: 10,
    themeTag: 'Sanat & Sahtecilik',
    isBuiltIn: true,
    status: 'active',
    summary:
      'İstanbul Denizcilik Müzesi’nde büyük sergi öncesi Piri Reis ekolüne ait 16. yüzyıl haritası, ustaca hazırlanmış bir kopyayla değiştirildi. Gece alarmı hiç çalmadı ve cam kırılmadı. Güvenlik loglarını, laboratuvar bulgularını ve otopark kayıtlarını birleştirip sahtekârı yakalayın!',
    suspects: [
      {
        id: 's_can',
        name: 'Can Yalçın',
        role: 'Baş Restoratör',
        avatarEmoji: '🖌️',
        shortBio: 'Tarihi haritaların korunması ve nem bakımından sorumlu uzman.',
      },
      {
        id: 's_ece',
        name: 'Ece Aydın',
        role: 'Sergi Küratörü',
        avatarEmoji: '🏛️',
        shortBio: 'Serginin vitrin düzenini ve katalog metinlerini yönetiyor.',
      },
      {
        id: 's_burak',
        name: 'Burak Demir',
        role: 'Gece Bekçisi',
        avatarEmoji: '🔦',
        shortBio: '22:00–06:00 nöbetinde görevli; vitrin devriyesini atıyor.',
      },
      {
        id: 's_sarp',
        name: 'Sarp Karahan',
        role: 'Ana Sponsor',
        avatarEmoji: '🎩',
        shortBio: 'Serginin finansörü; haritayı daha önce satın almak isteyip reddedilmişti.',
      },
    ],
    folders: [
      {
        id: 'f_alarm',
        title: 'Alarm & Sensör Günlüğü',
        icon: '🚨',
        clues: [
          {
            id: 'mz_a1',
            timeTag: '22:45',
            subjectTag: 'Vitrin Sensörü',
            text: 'Harita vitrininin ağırlık sensörü 22:45’te "Nem Bakım Modu" şifresiyle 8 dakikalığına susturulmuş.',
          },
          {
            id: 'mz_a2',
            timeTag: '22:45',
            subjectTag: 'Yetki Seviyesi',
            text: '"Nem Bakım Modu" yalnızca Restorasyon Birimi’nin kullandığı 6 haneli teknik kodla açılabiliyor.',
          },
          {
            id: 'mz_a3',
            timeTag: '23:10–23:40',
            subjectTag: 'Nöbet Kamerası',
            text: 'Gece bekçisi Burak 23:10’da masasında 30 dakika uyuyakalmış; ancak o aralıkta salona hiç kimse girmemiş.',
          },
          {
            id: 'mz_a4',
            timeTag: '21:55',
            subjectTag: 'Ziyaretçi Çıkışı',
            text: 'Sponsor Sarp Karahan ve Küratör Ece Aydın’ın 21:55’te ana kapıdan birlikte ayrıldığı turnike tarafından kaydedilmiş.',
          },
        ],
      },
      {
        id: 'f_envanter',
        title: 'Laboratuvar & Envanter',
        icon: '📜',
        clues: [
          {
            id: 'mz_e1',
            timeTag: 'Kağıt Analizi',
            text: 'Vitrine bırakılan sahte harita, çok nadir bulunan 19. yüzyıl pamuk lifli arşiv kâğıdı üzerine çizilmiş.',
          },
          {
            id: 'mz_e2',
            timeTag: 'Dolap Sayımı',
            text: 'Müzedeki tek 19. yüzyıl pamuk kâğıdı stoku Can Yalçın’ın şahsi kilitli restorasyon dolabında tutuluyor ve 1 yaprak eksik.',
          },
          {
            id: 'mz_e3',
            timeTag: 'Mürekkep Testi',
            text: 'Sahte kopyadaki kestane mürekkebi henüz 48 saat önce kurumuş; amatör bir kopya değil, profesyonel fırça işi.',
          },
          {
            id: 'mz_e4',
            timeTag: 'Vitrin Kapağı',
            text: 'Vitrinin kenarında beyaz pamuklu restoratör eldivenine ait mikroskobik iplik kalıntısı bulundu.',
          },
        ],
      },
      {
        id: 'f_tanik',
        title: 'Personel İfadeleri',
        icon: '🗣️',
        clues: [
          {
            id: 'mz_t1',
            timeTag: '22:20',
            subjectTag: 'Can Yalçın İfadesi',
            text: 'Can, saat 22:20’de işini bitirip müzeden çıktığını ve 22:45’te evinde uyuduğunu savunuyor.',
          },
          {
            id: 'mz_t2',
            timeTag: '22:00–23:30',
            subjectTag: 'Restoran Fişi',
            text: 'Ece Aydın ve Sarp Karahan’ın 22:10–23:25 arasında Karaköy’deki bir lokantada yemek yediği garson ve fişle doğrulandı.',
          },
          {
            id: 'mz_t3',
            timeTag: '22:40',
            subjectTag: 'Temizlik Görevlisi',
            text: 'Temizlik görevlisi 22:40’ta restorasyon koridorunda hâlâ açık bir masa lambası ve karton rulo taşıyan birini gördüğünü söylüyor.',
          },
          {
            id: 'mz_t4',
            timeTag: '23:05',
            subjectTag: 'Burak İfadesi',
            text: 'Bekçi Burak uyuyakaldığını utanarak itiraf ediyor ama 22:45’te bodrum kazan dairesi kontrolünde olduğunu söylüyor.',
          },
        ],
      },
      {
        id: 'f_finans',
        title: 'Otopark & Ödeme İzleri',
        icon: '💳',
        clues: [
          {
            id: 'mz_f1',
            timeTag: '22:57',
            subjectTag: 'Otopark Bariyeri',
            text: 'Müze personel otoparkının otomatik plaka tanıma sistemi, Can Yalçın’ın aracının 22:20’de değil 22:57’de çıkış yaptığını kaydetmiş.',
          },
          {
            id: 'mz_f2',
            timeTag: 'Geçen Hafta',
            subjectTag: 'Banka Hareketi',
            text: 'Can’ın kendi adına açmak istediği özel sanat galerisinin kira ve tadilat ön ödemesi için yurtdışı bir koleksiyon hesabından 90.000 € kapora yatmış.',
          },
          {
            id: 'mz_f3',
            timeTag: 'Dün',
            subjectTag: 'Sponsor Hesabı',
            text: 'Sarp Karahan haritayı daha önce yasal açık artırmada almak istemiş ancak reddedilince sergiye sponsor olmayı seçmiş.',
          },
          {
            id: 'mz_f4',
            timeTag: '22:55',
            subjectTag: 'Kapı Kapanışı',
            text: 'Restorasyon atölyesi kapısı 22:54’te içeriden kilitlenip alarm aktif hale getirilmiş.',
          },
        ],
      },
    ],
    hints: [
      'Bekçi Burak’ın 23:10’da uyuyakalması ve Sarp’ın haritaya ilgisi yanıltıcı; değişim 22:45’te "Nem Bakım Modu" ile yapıldı.',
      'Can 22:20’de müzeden çıktığını söyledi ama otopark plaka kaydı aracının 22:57’de çıktığını gösteriyor; üstelik sahte harita onun dolabındaki nadir kâğıttan yapılmış.',
    ],
    questions: {
      culpritId: 's_can',
      evidenceOptions: [
        {
          id: 'ev_otopark_kagit',
          label: 'Can’ın 22:57 otopark çıkış kaydı + Nem Bakım Modu kodu ve dolabından eksilen 19. yy pamuk kâğıdı',
        },
        {
          id: 'ev_burak_uyku',
          label: 'Gece bekçisi Burak’ın 23:10–23:40 arasında masasında uyuyakalması',
        },
        {
          id: 'ev_sarp_teklif',
          label: 'Sponsor Sarp’ın haritayı daha önce satın almak isteyip reddedilmesi',
        },
        {
          id: 'ev_ece_katalog',
          label: 'Küratör Ece’nin sergi vitrin düzenini bizzat hazırlaması',
        },
      ],
      correctEvidenceId: 'ev_otopark_kagit',
      motiveOptions: [
        {
          id: 'mot_galeri',
          label: 'Kendi özel galerisini finanse etmek için gerçek haritayı yurtdışı koleksiyoncuya satmak',
        },
        {
          id: 'mot_sponsor',
          label: 'Haritayı özel koleksiyonuna katmak isteyen sponsorun egosu',
        },
        {
          id: 'mot_bekci',
          label: 'Bekçinin fazla mesai ücretini alamadığı için müzeye zarar vermek istemesi',
        },
        {
          id: 'mot_kurator',
          label: 'Sergi katalog hatasını gizlemek için haritayı değiştirmek',
        },
      ],
      correctMotiveId: 'mot_galeri',
    },
    resolutionStory: {
      keyContradiction:
        'Can 22:20’de müzeden ayrıldığını iddia etti; fakat otopark plaka tanıma sistemi aracının 22:57’de çıktığını kaydetti ve 22:45’te kullanılan Nem Bakım Modu + nadir pamuk kâğıdı doğrudan Can’a aitti.',
      steps: [
        'Kendi özel galerisini açmak için büyük bir yurtdışı kapora alan Can, günler öncesinden dolabındaki nadir 19. yy kâğıdıyla ustaca bir kopya hazırladı.',
        '22:20’de çıkmış gibi davranıp restorasyon atölyesinde bekledi; bekçi kazan dairesine indiğinde 22:45’te Nem Bakım Modu’nu açtı.',
        '8 dakika içinde gerçek haritayı karton ruloya alıp sahtesini yerleştirdi ve 22:57’de otoparktan ayrıldı.',
        'Otopark plaka saati ile eksik arşiv kâğıdı birleşince tüm kurgu çöktü.',
      ],
    },
  },

  // =========================================================================
  // 4. TEKNOLOJİ ZİRVESİ SABOTAJI (ZOR)
  // =========================================================================
  {
    id: 'vaka-zirve-sabotaj',
    title: 'Teknoloji Zirvesi Sabotajı',
    subtitle: 'Büyük ürün lansmanına 10 dakika kala sahne sunucusu silindi ve gizli zarar tablosu ekrana yansıdı.',
    difficulty: 'hard',
    estimatedMinutes: 12,
    themeTag: 'Siber & Kurumsal',
    isBuiltIn: true,
    status: 'active',
    summary:
      'NovaTech’in yılın en büyük ürün lansmanına 10 dakika kala sahnedeki demo sunucusu sıfırlandı ve dev ekrana şirketin gizli zarar raporu yansıtıldı. Sunucu loglarında stajyer Yiğit’in kullanıcı adı görünüyor — ama işin aslı o kadar basit değil! Ağ loglarını, kulis kameralarını ve donanım izlerini çapraz kontrol edin.',
    suspects: [
      {
        id: 's_mert',
        name: 'Mert Kaya',
        role: 'Baş Sistem Mimarı',
        avatarEmoji: '🧑‍💻',
        shortBio: 'Demo sunucusunu kuran ve tüm Linux terminallerini yöneten mühendis.',
      },
      {
        id: 's_defne',
        name: 'Defne Soylu',
        role: 'Pazarlama Direktörü',
        avatarEmoji: '📊',
        shortBio: 'Lansman sunumlarını ve sahne slayt akışını yöneten üst düzey yönetici.',
      },
      {
        id: 's_yigit',
        name: 'Yiğit Eren',
        role: 'Stajyer Geliştirici',
        avatarEmoji: '🎧',
        shortBio: 'Sunucu kurulumunda Mert’e yardım etti; kullanıcı adı sabotaj logunda geçti.',
      },
      {
        id: 's_asli',
        name: 'Aslı Tan',
        role: 'Yatırımcı İlişkileri',
        avatarEmoji: '📈',
        shortBio: 'Şirketin finansal tablolarına erişimi olan tek yönetici ortaklarından biri.',
      },
    ],
    folders: [
      {
        id: 'f_log',
        title: 'Sunucu & Ağ Logları',
        icon: '🖥️',
        clues: [
          {
            id: 'zr_l1',
            timeTag: '18:47',
            subjectTag: 'Sabotaj Komutu',
            text: 'Demo silme ve zarar tablosu yükleme komutu 18:47’de teknik odadaki "Kulis-Port-02" kablolu ethernet hattından çalıştırılmış.',
          },
          {
            id: 'zr_l2',
            timeTag: '18:47',
            subjectTag: 'Oturum Profili',
            text: 'Komutta "yigit_dev" hesabı kullanılmış ancak bağlanan cihaz Linux değil, "MacBookPro-Defne" Bluetooth/MAC önekiyle aynı seri bloğundan bir macOS cihazı.',
          },
          {
            id: 'zr_l3',
            timeTag: '18:30',
            subjectTag: 'Dosya Erişimi',
            text: 'Gizli zarar tablosu PDF’si 18:25’te Aslı’nın ortak sunum klasörüne yanlışlıkla yüklenmiş, 18:32’de Defne’nin hesabından indirilmiş.',
          },
          {
            id: 'zr_l4',
            timeTag: '18:45–18:52',
            subjectTag: 'Mert’in Terminali',
            text: 'Mert’in Linux laptopu 18:45–18:52 arasında sahne önü ses masasında canlı HDMI testi yaparken kesintisiz log üretmiş.',
          },
        ],
      },
      {
        id: 'f_kuliste',
        title: 'Kulis Gözlemleri',
        icon: '🎙️',
        clues: [
          {
            id: 'zr_k1',
            timeTag: '18:40–18:55',
            subjectTag: 'Dış Kapı Kamerası',
            text: 'Stajyer Yiğit, 18:40 ile 18:55 arasında bina dışındaki güvenlik noktasında kuryeden yedek HDMI kablosu teslim alırken kameralarda kesintisiz görünüyor.',
          },
          {
            id: 'zr_k2',
            timeTag: '18:44',
            subjectTag: 'Sahne Amiri',
            text: 'Sahne amiri, Defne’nin 18:44’te "slayt fontunu kontrol edeceğim" diyerek boş teknik odaya girip kapıyı kapattığını gördü.',
          },
          {
            id: 'zr_k3',
            timeTag: '18:46',
            subjectTag: 'Kulis Koridoru',
            text: 'Aslı Tan 18:42–18:55 boyunca VIP salonunda 3 yatırımcıyla kahve içip sohbet ediyordu.',
          },
          {
            id: 'zr_k4',
            timeTag: '17:50',
            subjectTag: 'Mola Notu',
            text: 'Yiğit 17:50’de kulis masasında telefon şifresiyle aynı olan "yigit_dev" geçici şifresini yapışkan kâğıda yazıp unutmuş.',
          },
        ],
      },
      {
        id: 'f_cihaz',
        title: 'Donanım & USB İzi',
        icon: '🔌',
        clues: [
          {
            id: 'zr_d1',
            timeTag: 'Teknik Oda',
            text: '"Kulis-Port-02" ethernet kablosunun ucunda aceleyle unutulmuş gri bir USB-C → Ethernet dönüştürücü bulundu.',
          },
          {
            id: 'zr_d2',
            timeTag: 'Envanter Etiketi',
            text: 'Unutulan USB-C dönüştürücünün seri numarası şirket IT envanterinde Defne Soylu’ya zimmetli görünüyor.',
          },
          {
            id: 'zr_d3',
            timeTag: 'Yiğit’in Laptopu',
            text: 'Yiğit’in bilgisayarı Ubuntu Linux yüklü ve USB-C ethernet dönüştürücüsü hiç yok; 18:40’ta çantasında uyku modundaydı.',
          },
          {
            id: 'zr_d4',
            timeTag: 'Mert’in Çantası',
            text: 'Mert’in tüm ethernet adaptörleri eksiksiz şekilde sahne önü masasında takılı duruyordu.',
          },
        ],
      },
      {
        id: 'f_sohbet',
        title: 'İç Yazışmalar',
        icon: '💬',
        clues: [
          {
            id: 'zr_s1',
            timeTag: '16:20',
            subjectTag: 'Sızan İK Taslağı',
            text: 'Defne, 16:20’de yanlışlıkla açık kalan yazıcıda CEO’nun "Lansman biter bitmez Pazarlama birimini kapatıp Defne’yi işten çıkarıyoruz" notunu bulmuş.',
          },
          {
            id: 'zr_s2',
            timeTag: '17:05',
            subjectTag: 'Defne’nin Mesajı',
            text: 'Defne yakın arkadaşına 17:05’te "Beni sessizce kapının önüne koyacaklarını sanıyorlar, bu akşam sahnede her şey patlayacak" yazmış.',
          },
          {
            id: 'zr_s3',
            timeTag: '15:00',
            subjectTag: 'Yiğit’in Mesajı',
            text: 'Yiğit arkadaşına "Mert abi çok sert ama lansman iyi geçerse kadroya alınacağım, çok heyecanlıyım" yazmış.',
          },
          {
            id: 'zr_s4',
            timeTag: '18:28',
            subjectTag: 'Aslı’nın Uyarısı',
            text: 'Aslı 18:28’de yanlış klasöre giden zarar PDF’sini fark edip silmiş ancak o 7 dakikada dosyanın indirildiğini görmemiş.',
          },
        ],
      },
    ],
    hints: [
      'Loglarda "yigit_dev" yazması sizi tuzağa düşürmesin; 18:47’de Yiğit’in fiziksel olarak nerede olduğunu ve hangi işletim sisteminin bağlandığını kontrol edin.',
      '18:47’de Yiğit dışarıda kuryedeyken teknik odada yalnız olan Defne, masadaki yapışkan nottaki şifreyi ve kendine zimmetli USB-C dönüştürücüyü kullanarak saldırıyı yaptı.',
    ],
    questions: {
      culpritId: 's_defne',
      evidenceOptions: [
        {
          id: 'ev_usbc_mac',
          label: '18:47’de Yiğit dışarıdayken Defne’ye zimmetli USB-C dönüştürücü + macOS profili ile Kulis-Port-02 bağlantısı',
        },
        {
          id: 'ev_yigit_hesap',
          label: 'Silme komutunun doğrudan "yigit_dev" kullanıcı hesabıyla çalıştırılması',
        },
        {
          id: 'ev_asli_pdf',
          label: 'Gizli zarar tablosunun 18:25’te Aslı’nın ortak klasörüne yüklenmesi',
        },
        {
          id: 'ev_mert_root',
          label: 'Mert’in tüm demo sunucusu üzerinde tam yetkiye sahip olması',
        },
      ],
      correctEvidenceId: 'ev_usbc_mac',
      motiveOptions: [
        {
          id: 'mot_kovulma',
          label: 'Lansman sonrası görevden alınacağını öğrenince CEO’yu kamuoyu önünde rezil etmek',
        },
        {
          id: 'mot_stajyer',
          label: 'Yiğit’in kadroya alınmama korkusuyla sunucuyu sabote etmesi',
        },
        {
          id: 'mot_yatirimci',
          label: 'Aslı’nın yatırımcıları lansmandan vazgeçirmeye çalışması',
        },
        {
          id: 'mot_hata',
          label: 'Mert’in yanlışlıkla canlı sunucu yerine test sunucusunu silmesi',
        },
      ],
      correctMotiveId: 'mot_kovulma',
    },
    resolutionStory: {
      keyContradiction:
        'Komut 18:47’de "yigit_dev" hesabıyla atıldı; fakat Yiğit 18:40–18:55 arasında dış kapı kamerasında kuryedeydi ve saldırı Defne’ye zimmetli USB-C dönüştürücü + macOS cihazından yapıldı.',
      steps: [
        '16:20’de lansman sonrası işten çıkarılacağını öğrenen Defne, suçu stajyerin üzerine yıkacak bir sabotaj planladı.',
        '18:32’de yanlışlıkla paylaşılan zarar PDF’sini indirdi ve Yiğit’in masada unuttuğu geçici şifre notunu aldı.',
        '18:44’te boş teknik odaya girip kendi MacBook’unu ve zimmetli USB-C ethernet adaptörünü Kulis-Port-02’ye bağladı.',
        '18:47’de "yigit_dev" hesabıyla demoyu silip zarar tablosunu yansıttı ama adaptörü portta unutunca yakalandı.',
      ],
    },
  },

  // =========================================================================
  // 5. KAR FIRTINASINDA DAĞ EVİ (ZOR)
  // =========================================================================
  {
    id: 'vaka-dag-evi',
    title: 'Kar Fırtınasında Dağ Evi',
    subtitle: 'Elektriklerin kesildiği 12 dakikada yeni vasiyet yakıldı ve kasa boşaltıldı.',
    difficulty: 'hard',
    estimatedMinutes: 12,
    themeTag: 'Kilitli Oda & Miras',
    isBuiltIn: true,
    status: 'active',
    summary:
      'Uludağ’daki kapalı dağ evinde şiddetli kar fırtınası sırasında saat 23:00’te elektrikler kesildi. Jeneratör 23:12’de devreye girdiğinde yaşlı sanayici Kemal Bey’in yeni vasiyeti şöminede yakılmış, duvar kasasındaki senetler yok olmuştu. Dışarıdan kimse gelemezdi — karanlıktaki 12 dakikanın sırrını çözün!',
    suspects: [
      {
        id: 's_emre',
        name: 'Emre Tekin',
        role: 'Yeğen',
        avatarEmoji: '🧥',
        shortBio: 'Yeni vasiyette mirastan payının azaltılacağını düşünen borçlu yeğen.',
      },
      {
        id: 's_hande',
        name: 'Av. Hande Sönmez',
        role: 'Aile Avukatı',
        avatarEmoji: '⚖️',
        shortBio: 'Aile vakfının 6 yıllık hukuk yöneticisi; vasiyetin eski kopyasını elinde tutuyor.',
      },
      {
        id: 's_tunc',
        name: 'Tunç Gür',
        role: 'Eski İş Ortağı',
        avatarEmoji: '🏔️',
        shortBio: 'Dağ evindeki kasanın eski şifresini bilen tek aile dışı kişi.',
      },
      {
        id: 's_elif',
        name: 'Elif Hemşire',
        role: 'Özel Bakıcı',
        avatarEmoji: '🩺',
        shortBio: 'Kemal Bey’in ilaçlarını takip ediyor; evin tüm odalarını iyi tanıyor.',
      },
    ],
    folders: [
      {
        id: 'f_elektrik',
        title: 'Jeneratör & Şömine İzleri',
        icon: '⚡',
        clues: [
          {
            id: 'dg_e1',
            timeTag: '23:00',
            subjectTag: 'Bodrum Şalteri',
            text: 'Elektrik kesintisi fırtınadan değil; bodrumdaki ana şalter 23:00’te elle "KAPALI" konumuna indirildiği için gerçekleşmiş.',
          },
          {
            id: 'dg_e2',
            timeTag: '23:12',
            subjectTag: 'Şömine Külü',
            text: 'Şöminede yanan vasiyet zarfının yanında erimemiş küçük bir parça koyu mavi mühür mumu ve ince gümüş zarf açacağı izi bulundu.',
          },
          {
            id: 'dg_e3',
            timeTag: '23:12',
            subjectTag: 'Duvar Kasası',
            text: 'Duvar kasasının şifresi geçen ay değiştirilmişti; yeni şifre yalnızca Kemal Bey’in avukatına verdiği kapalı güvenlik zarfında yazılıydı.',
          },
          {
            id: 'dg_e4',
            timeTag: '23:08',
            subjectTag: 'Jeneratör Odası',
            text: 'Tunç 23:07’de el feneriyle bodruma inip şalterin indirilmiş olduğunu fark etmiş ve jeneratörü manuel çalıştırmış.',
          },
        ],
      },
      {
        id: 'f_konum',
        title: 'Oda & Ayak İzleri',
        icon: '🧭',
        clues: [
          {
            id: 'dg_k1',
            timeTag: 'Bodrum Merdiveni',
            text: 'Bodrum şalterinin önündeki tozlu betonda 37 numara küçük bir kar botuna ait taze ıslak çam iğnesi izleri tespit edildi.',
          },
          {
            id: 'dg_k2',
            timeTag: 'Ayakkabı Numaraları',
            text: 'Evdeki bot numaraları: Emre 43, Tunç 42, Elif 39, Avukat Hande 37 numara.',
          },
          {
            id: 'dg_k3',
            timeTag: '23:00–23:10',
            subjectTag: 'Üst Kat Koridoru',
            text: 'Kemal Bey, elektrik kesildiğinde Elif Hemşire’nin hemen üst kata gelip 23:02’den 23:12’ye kadar başında beklediğini doğruluyor.',
          },
          {
            id: 'dg_k4',
            timeTag: '23:01–23:11',
            subjectTag: 'Teras Kapısı',
            text: 'Emre 22:58’de terasa sigara içmeye çıkmış; fırtınadan kapı sıkışınca 23:11’de Tunç içeriden açana kadar dışarıda mahsur kalmış.',
          },
        ],
      },
      {
        id: 'f_belge',
        title: 'Vasiyet & Vakıf Belgeleri',
        icon: '📄',
        clues: [
          {
            id: 'dg_b1',
            timeTag: 'Noter Çantası',
            text: 'Avukat Hande’nin deri noter çantasında, şöminede bulunan parçayla birebir aynı koyu mavi mühür mumu çubuğu yer alıyor.',
          },
          {
            id: 'dg_b2',
            timeTag: 'Yeni Vasiyet Taslağı',
            text: 'Kemal Bey’in tabletindeki yedekte, yeni vasiyetin ilk maddesi "Aile vakfının 6 yıllık tüm hesapları bağımsız denetime açılacak" şeklinde.',
          },
          {
            id: 'dg_b3',
            timeTag: 'Vakıf Hesap Özeti',
            text: 'Hande’nin tek imza yetkisiyle yönettiği vakıf hesabından son 2 yılda paravan bir danışmanlık şirketine 4.2 milyon TL aktarıldığı görülüyor.',
          },
          {
            id: 'dg_b4',
            timeTag: 'Eski Tartışma',
            text: 'Akşam yemeğinde Emre ile Tunç, eski şirket borçları yüzünden yüksek sesle tartışmış.',
          },
        ],
      },
      {
        id: 'f_ifadeler',
        title: 'Gece İfadeleri',
        icon: '🗣️',
        clues: [
          {
            id: 'dg_i1',
            timeTag: '23:00–23:12',
            subjectTag: 'Hande İfadesi',
            text: 'Avukat Hande, elektrikler kesilince hiç yerinden kıpırdamadığını ve karanlıkta salonda Elif Hemşire ile mum aradığını iddia ediyor.',
          },
          {
            id: 'dg_i2',
            timeTag: '23:00–23:12',
            subjectTag: 'Elif İfadesi',
            text: 'Elif Hemşire, kesinti anında salonda kimseyle konuşmadığını, fenerini alıp doğrudan üst kata Kemal Bey’in yanına çıktığını söylüyor.',
          },
          {
            id: 'dg_i3',
            timeTag: '23:05',
            subjectTag: 'Tunç İfadesi',
            text: 'Tunç, çalışma odasının kapısının 23:05 civarında hızla kapandığını duyduğunu ama karanlıkta kimin girdiğini göremediğini anlatıyor.',
          },
          {
            id: 'dg_i4',
            timeTag: '22:45',
            subjectTag: 'Kemal Bey Notu',
            text: 'Kemal Bey, akşam 22:45’te yeni vasiyette bağımsız vakıf denetimi istediğini Hande’ye bizzat haber verdiğini söylüyor.',
          },
        ],
      },
    ],
    hints: [
      'Emre’nin borçları ve Tunç’un eski şifreyi bilmesi yanıltıcı; kasa şifresi geçen ay değişmişti ve bodrum şalterinin önünde 37 numara bot izi var.',
      'Hande salonda Elif’le mum aradığını söyledi ama Elif üst kattaydı; 37 numara iz, yeni kasa şifresi zarfı ve şöminedeki mavi mühür mumu doğrudan Hande’yi gösteriyor.',
    ],
    questions: {
      culpritId: 's_hande',
      evidenceOptions: [
        {
          id: 'ev_bot_muhur',
          label: 'Bodrum şalterindeki 37 no bot izi + Elif’le yalanlanan salondaki ifade ve şöminedeki mavi mühür mumu',
        },
        {
          id: 'ev_emre_tartisma',
          label: 'Emre’nin akşam yemeğinde miras ve borçlar hakkında tartışması',
        },
        {
          id: 'ev_tunc_sifre',
          label: 'Tunç’un kasanın eski şifresini bilmesi ve 23:07’de bodruma inmesi',
        },
        {
          id: 'ev_elif_ilac',
          label: 'Elif Hemşire’nin evin tüm odalarını iyi bilmesi',
        },
      ],
      correctEvidenceId: 'ev_bot_muhur',
      motiveOptions: [
        {
          id: 'mot_zimmet',
          label: 'Yeni vasiyetteki bağımsız vakıf denetimiyle ortaya çıkacak 4.2 milyon TL’lik zimmeti gizlemek',
        },
        {
          id: 'mot_miras',
          label: 'Yeğen Emre’nin mirastan kesilecek payını kurtarmak',
        },
        {
          id: 'mot_ortak',
          label: 'Eski iş ortağının ödenmemiş şirket alacağını zorla tahsil etmek',
        },
        {
          id: 'mot_maas',
          label: 'Bakıcının yeni vasiyette kendine pay bırakılmamasına öfkelenmesi',
        },
      ],
      correctMotiveId: 'mot_zimmet',
    },
    resolutionStory: {
      keyContradiction:
        'Avukat Hande kesintide salonda Elif ile mum aradığını söyledi; ancak Elif üst katta Kemal Bey’in başındaydı, bodrum şalterinde yalnızca Hande’nin giydiği 37 numara bot izi vardı ve şöminede kendi noter çantasındaki mavi mühür mumu bulundu.',
      steps: [
        '22:45’te yeni vasiyetle aile vakfının bağımsız denetime açılacağını öğrenen Hande, 4.2 milyon TL’lik zimmetinin ortaya çıkacağını anladı.',
        '23:00’te 37 numara kar botlarıyla bodruma inip ana şalteri elle indirdi.',
        'Kendisinde bulunan yeni kasa şifresiyle karanlıkta çalışma odasındaki kasayı açıp vasiyet zarfını şöminede yaktı; bu sırada çantasından düşen mavi mühür mumu külün kenarında kaldı.',
        'Elif’in üst katta olduğu doğrulanınca ve bodrumdaki 37 numara iz eşleşince yalan ifadesi çöktü.',
      ],
    },
  },
];
