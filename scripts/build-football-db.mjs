#!/usr/bin/env node
/**
 * Game Hub — Doğrulanmış Futbol Veritabanı Derleyicisi
 * Kaynak: dcaribou/transfermarkt-datasets (Cloudflare R2 CSV.gz tabloları)
 * Çıktı: public/data/football-db.json
 *
 * Sıfır tartışma kuralı: Yalnızca ilgili kulüpte en az 1 resmi A Takım maçına çıkmış
 * (appearances.minutes_played > 0, apps >= 1) dönemler dahil edilir.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';

const R2_BASE = 'https://pub-e682421888d945d684bcae8890b0ec20.r2.dev/data';
const CACHE_DIR = path.join(os.tmpdir(), 'gamehub-transfermarkt-cache');
const OUT_FILE = path.resolve('public/data/football-db.json');
const CURATED_FILE = path.resolve('scripts/curated-transfers.json');
const REFRESH_CACHE = process.argv.includes('--refresh');

const TARGET_PLAYER_LIMIT = 4500;

// Ana kapsam: Türkiye Süper Lig + 5 Büyük Lig + önde gelen Avrupa & dünya kulüpleri
const CORE_LEAGUES = new Set(['TR1', 'GB1', 'ES1', 'IT1', 'L1', 'FR1']);
const SECONDARY_LEAGUES = new Set(['NL1', 'PO1', 'SC1', 'UKR1', 'BE1', 'A1', 'C1', 'GR1', 'SA1', 'MLS1']);

// İkincil liglerde dahil edilecek önde gelen kulüpler (club_code veya isim eşleşmesi)
const SECONDARY_NOTABLE_CODES = new Set([
  'ajax-amsterdam',
  'psv-eindhoven',
  'feyenoord-rotterdam',
  'az-alkmaar',
  'fc-twente-enschede',
  'benfica-lissabon',
  'fc-porto',
  'sporting-lissabon',
  'sc-braga',
  'celtic-glasgow',
  'glasgow-rangers',
  'shakhtar-donetsk',
  'dynamo-kiew',
  'fc-brugge',
  'rsc-anderlecht',
  'krc-genk',
  'royale-union-saint-gilloise',
  'red-bull-salzburg',
  'fc-basel-1893',
  'bsc-young-boys',
  'olympiakos-piraus',
  'paok-thessaloniki',
  'panathinaikos-athen',
  'aek-athen',
  'al-nassr-riad',
  'al-hilal-riad',
  'al-ittihad-dschidda',
  'al-ahli-dschidda',
  'inter-miami-cf',
  'los-angeles-galaxy',
  'los-angeles-fc',
]);

// Temiz kulüp adları + popüler kısa takma adlar (club_code -> { name, aliases })
const CLUB_DISPLAY_MAP = {
  // Türkiye Süper Lig
  'galatasaray-istanbul': { name: 'Galatasaray', aliases: ['GS', 'Cimbom'] },
  'fenerbahce-istanbul': { name: 'Fenerbahçe', aliases: ['FB', 'Fener'] },
  'besiktas-istanbul': { name: 'Beşiktaş', aliases: ['BJK', 'Kartal'] },
  'trabzonspor': { name: 'Trabzonspor', aliases: ['TS'] },
  'istanbul-basaksehir-fk': { name: 'Başakşehir', aliases: ['IBFK', 'Istanbul Basaksehir'] },
  'kasimpasa': { name: 'Kasımpaşa', aliases: [] },
  'sivasspor': { name: 'Sivasspor', aliases: [] },
  'konyaspor': { name: 'Konyaspor', aliases: [] },
  'antalyaspor': { name: 'Antalyaspor', aliases: [] },
  'alanyaspor': { name: 'Alanyaspor', aliases: [] },
  'kayserispor': { name: 'Kayserispor', aliases: [] },
  'adana-demirspor': { name: 'Adana Demirspor', aliases: ['ADS'] },
  'gaziantep-fk': { name: 'Gaziantep FK', aliases: [] },
  'caykur-rizespor': { name: 'Çaykur Rizespor', aliases: ['Rizespor'] },
  'goztepe': { name: 'Göztepe', aliases: [] },
  'samsunspor': { name: 'Samsunspor', aliases: [] },
  'hatayspor': { name: 'Hatayspor', aliases: [] },
  'mke-ankaragucu': { name: 'Ankaragücü', aliases: ['MKE Ankaragucu'] },
  'eyupspor': { name: 'Eyüpspor', aliases: [] },
  'fatih-karagumruk': { name: 'Fatih Karagümrük', aliases: ['Karagumruk'] },
  'bursaspor': { name: 'Bursaspor', aliases: [] },
  'genclerbirligi-ankara': { name: 'Gençlerbirliği', aliases: [] },
  'istanbulspor': { name: 'İstanbulspor', aliases: [] },
  'bodrum-fk': { name: 'Bodrum FK', aliases: [] },
  'pendikspor': { name: 'Pendikspor', aliases: [] },
  'giresunspor': { name: 'Giresunspor', aliases: [] },
  'altay-sk': { name: 'Altay', aliases: [] },
  'yeni-malatyaspor': { name: 'Yeni Malatyaspor', aliases: ['Malatyaspor'] },
  'denizlispor': { name: 'Denizlispor', aliases: [] },
  'eskisehirspor': { name: 'Eskişehirspor', aliases: [] },
  'akhisarspor': { name: 'Akhisarspor', aliases: [] },
  // Premier League
  'manchester-city': { name: 'Manchester City', aliases: ['Man City', 'MCFC'] },
  'manchester-united': { name: 'Manchester United', aliases: ['Man United', 'Man Utd', 'MUFC'] },
  'fc-liverpool': { name: 'Liverpool', aliases: ['LFC'] },
  'fc-arsenal': { name: 'Arsenal', aliases: ['Gunners'] },
  'fc-chelsea': { name: 'Chelsea', aliases: ['CFC'] },
  'tottenham-hotspur': { name: 'Tottenham', aliases: ['Spurs', 'Tottenham Hotspur'] },
  'newcastle-united': { name: 'Newcastle United', aliases: ['Newcastle'] },
  'aston-villa': { name: 'Aston Villa', aliases: ['Villa'] },
  'west-ham-united': { name: 'West Ham', aliases: ['West Ham United'] },
  'fc-everton': { name: 'Everton', aliases: [] },
  'leicester-city': { name: 'Leicester City', aliases: ['Leicester'] },
  'brighton-amp-hove-albion': { name: 'Brighton', aliases: ['Brighton & Hove Albion'] },
  'wolverhampton-wanderers': { name: 'Wolverhampton', aliases: ['Wolves'] },
  'crystal-palace': { name: 'Crystal Palace', aliases: [] },
  'fc-fulham': { name: 'Fulham', aliases: [] },
  'fc-brentford': { name: 'Brentford', aliases: [] },
  'nottingham-forest': { name: 'Nottingham Forest', aliases: ['Forest'] },
  'afc-bournemouth': { name: 'Bournemouth', aliases: [] },
  'fc-southampton': { name: 'Southampton', aliases: [] },
  'leeds-united': { name: 'Leeds United', aliases: ['Leeds'] },
  'fc-burnley': { name: 'Burnley', aliases: [] },
  'fc-watford': { name: 'Watford', aliases: [] },
  'norwich-city': { name: 'Norwich City', aliases: ['Norwich'] },
  'sheffield-united': { name: 'Sheffield United', aliases: [] },
  'stoke-city': { name: 'Stoke City', aliases: ['Stoke'] },
  'swansea-city': { name: 'Swansea City', aliases: ['Swansea'] },
  'west-bromwich-albion': { name: 'West Brom', aliases: ['West Bromwich'] },
  'afc-sunderland': { name: 'Sunderland', aliases: [] },
  // La Liga
  'real-madrid': { name: 'Real Madrid', aliases: ['Real', 'RMA'] },
  'fc-barcelona': { name: 'Barcelona', aliases: ['Barca', 'Barça', 'FCB'] },
  'atletico-madrid': { name: 'Atlético Madrid', aliases: ['Atleti', 'Atletico'] },
  'fc-sevilla': { name: 'Sevilla', aliases: [] },
  'fc-valencia': { name: 'Valencia', aliases: [] },
  'fc-villarreal': { name: 'Villarreal', aliases: [] },
  'real-sociedad-san-sebastian': { name: 'Real Sociedad', aliases: ['Sociedad'] },
  'athletic-bilbao': { name: 'Athletic Bilbao', aliases: ['Athletic Club', 'Bilbao'] },
  'real-betis-sevilla': { name: 'Real Betis', aliases: ['Betis'] },
  'celta-vigo': { name: 'Celta Vigo', aliases: ['Celta'] },
  'fc-getafe': { name: 'Getafe', aliases: [] },
  'ca-osasuna': { name: 'Osasuna', aliases: [] },
  'fc-girona': { name: 'Girona', aliases: [] },
  'rcd-espanyol-barcelona': { name: 'Espanyol', aliases: [] },
  'rcd-mallorca': { name: 'Mallorca', aliases: [] },
  'rayo-vallecano': { name: 'Rayo Vallecano', aliases: ['Rayo'] },
  'deportivo-alaves': { name: 'Alavés', aliases: ['Deportivo Alaves'] },
  'ud-las-palmas': { name: 'Las Palmas', aliases: [] },
  'fc-granada': { name: 'Granada', aliases: [] },
  'fc-cadiz': { name: 'Cádiz', aliases: [] },
  'ud-levante': { name: 'Levante', aliases: [] },
  'fc-elche': { name: 'Elche', aliases: [] },
  'real-valladolid': { name: 'Valladolid', aliases: [] },
  'fc-malaga': { name: 'Málaga', aliases: [] },
  // Serie A
  'inter-mailand': { name: 'Inter', aliases: ['Inter Milan', 'Internazionale'] },
  'ac-mailand': { name: 'AC Milan', aliases: ['Milan'] },
  'juventus-turin': { name: 'Juventus', aliases: ['Juve'] },
  'ssc-neapel': { name: 'Napoli', aliases: ['SSC Napoli'] },
  'as-rom': { name: 'AS Roma', aliases: ['Roma'] },
  'lazio-rom': { name: 'Lazio', aliases: ['SS Lazio'] },
  'atalanta-bergamo': { name: 'Atalanta', aliases: [] },
  'ac-florenz': { name: 'Fiorentina', aliases: [] },
  'fc-bologna': { name: 'Bologna', aliases: [] },
  'fc-turin': { name: 'Torino', aliases: [] },
  'udinese-calcio': { name: 'Udinese', aliases: [] },
  'us-sassuolo': { name: 'Sassuolo', aliases: [] },
  'genua-cfc': { name: 'Genoa', aliases: [] },
  'sampdoria-genua': { name: 'Sampdoria', aliases: [] },
  'cagliari-calcio': { name: 'Cagliari', aliases: [] },
  'hellas-verona': { name: 'Hellas Verona', aliases: ['Verona'] },
  'fc-empoli': { name: 'Empoli', aliases: [] },
  'us-lecce': { name: 'Lecce', aliases: [] },
  'parma-calcio-1913': { name: 'Parma', aliases: [] },
  'ac-monza': { name: 'Monza', aliases: [] },
  'como-1907': { name: 'Como', aliases: [] },
  'us-salernitana-1919': { name: 'Salernitana', aliases: [] },
  // Bundesliga
  'fc-bayern-munchen': { name: 'Bayern Münih', aliases: ['Bayern', 'Bayern Munich', 'FCB'] },
  'borussia-dortmund': { name: 'Borussia Dortmund', aliases: ['BVB', 'Dortmund'] },
  'rasenballsport-leipzig': { name: 'RB Leipzig', aliases: ['Leipzig'] },
  'bayer-04-leverkusen': { name: 'Bayer Leverkusen', aliases: ['Leverkusen'] },
  'eintracht-frankfurt': { name: 'Eintracht Frankfurt', aliases: ['Frankfurt'] },
  'vfl-wolfsburg': { name: 'Wolfsburg', aliases: [] },
  'borussia-monchengladbach': { name: 'Mönchengladbach', aliases: ['Gladbach', 'Borussia Monchengladbach'] },
  'vfb-stuttgart': { name: 'Stuttgart', aliases: ['VfB Stuttgart'] },
  'sc-freiburg': { name: 'Freiburg', aliases: [] },
  'tsg-1899-hoffenheim': { name: 'Hoffenheim', aliases: [] },
  'sv-werder-bremen': { name: 'Werder Bremen', aliases: ['Bremen'] },
  'fc-schalke-04': { name: 'Schalke 04', aliases: ['Schalke'] },
  '1-fc-union-berlin': { name: 'Union Berlin', aliases: [] },
  '1-fsv-mainz-05': { name: 'Mainz 05', aliases: ['Mainz'] },
  'fc-augsburg': { name: 'Augsburg', aliases: [] },
  '1-fc-koln': { name: 'Köln', aliases: ['FC Koln', 'Cologne'] },
  'hertha-bsc': { name: 'Hertha Berlin', aliases: ['Hertha BSC'] },
  'hamburger-sv': { name: 'Hamburg', aliases: ['HSV'] },
  'vfl-bochum': { name: 'Bochum', aliases: [] },
  // Ligue 1
  'fc-paris-saint-germain': { name: 'Paris Saint-Germain', aliases: ['PSG', 'Paris SG'] },
  'olympique-marseille': { name: 'Marsilya', aliases: ['Marseille', 'OM', 'Olympique Marseille'] },
  'olympique-lyon': { name: 'Lyon', aliases: ['OL', 'Olympique Lyon'] },
  'as-monaco': { name: 'Monaco', aliases: ['AS Monaco'] },
  'losc-lille': { name: 'Lille', aliases: ['LOSC'] },
  'ogc-nizza': { name: 'Nice', aliases: ['OGC Nice'] },
  'fc-stade-rennes': { name: 'Rennes', aliases: ['Stade Rennais'] },
  'rc-lens': { name: 'Lens', aliases: ['RC Lens'] },
  'fc-nantes': { name: 'Nantes', aliases: [] },
  'rc-strassburg-alsace': { name: 'Strasbourg', aliases: [] },
  'fc-toulouse': { name: 'Toulouse', aliases: [] },
  'montpellier-hsc': { name: 'Montpellier', aliases: [] },
  'stade-reims': { name: 'Reims', aliases: [] },
  'stade-brest-29': { name: 'Brest', aliases: [] },
  'as-saint-etienne': { name: 'Saint-Étienne', aliases: ['Saint Etienne'] },
  'fc-girondins-bordeaux': { name: 'Bordeaux', aliases: [] },
  // Avrupa Önde Gelen & Dünya
  'ajax-amsterdam': { name: 'Ajax', aliases: ['AFC Ajax'] },
  'psv-eindhoven': { name: 'PSV', aliases: ['PSV Eindhoven'] },
  'feyenoord-rotterdam': { name: 'Feyenoord', aliases: [] },
  'az-alkmaar': { name: 'AZ Alkmaar', aliases: ['AZ'] },
  'fc-twente-enschede': { name: 'Twente', aliases: ['FC Twente'] },
  'benfica-lissabon': { name: 'Benfica', aliases: ['SL Benfica'] },
  'fc-porto': { name: 'Porto', aliases: ['FC Porto'] },
  'sporting-lissabon': { name: 'Sporting CP', aliases: ['Sporting', 'Sporting Lizbon'] },
  'sc-braga': { name: 'Braga', aliases: ['SC Braga'] },
  'celtic-glasgow': { name: 'Celtic', aliases: [] },
  'glasgow-rangers': { name: 'Rangers', aliases: ['Glasgow Rangers'] },
  'shakhtar-donetsk': { name: 'Shakhtar Donetsk', aliases: ['Shakhtar'] },
  'dynamo-kiew': { name: 'Dynamo Kyiv', aliases: ['Dinamo Kiev'] },
  'fc-brugge': { name: 'Club Brugge', aliases: ['Brugge'] },
  'rsc-anderlecht': { name: 'Anderlecht', aliases: [] },
  'krc-genk': { name: 'Genk', aliases: [] },
  'royale-union-saint-gilloise': { name: 'Union SG', aliases: ['Union Saint-Gilloise'] },
  'red-bull-salzburg': { name: 'RB Salzburg', aliases: ['Salzburg'] },
  'fc-basel-1893': { name: 'Basel', aliases: ['FC Basel'] },
  'bsc-young-boys': { name: 'Young Boys', aliases: [] },
  'olympiakos-piraus': { name: 'Olympiacos', aliases: ['Olympiakos'] },
  'paok-thessaloniki': { name: 'PAOK', aliases: [] },
  'panathinaikos-athen': { name: 'Panathinaikos', aliases: [] },
  'aek-athen': { name: 'AEK', aliases: ['AEK Athens'] },
  'al-nassr-riad': { name: 'Al-Nassr', aliases: ['Al Nassr'] },
  'al-hilal-riad': { name: 'Al-Hilal', aliases: ['Al Hilal'] },
  'al-ittihad-dschidda': { name: 'Al-Ittihad', aliases: ['Al Ittihad'] },
  'al-ahli-dschidda': { name: 'Al-Ahli', aliases: ['Al Ahli'] },
  'inter-miami-cf': { name: 'Inter Miami', aliases: [] },
  'los-angeles-galaxy': { name: 'LA Galaxy', aliases: ['Los Angeles Galaxy'] },
  'los-angeles-fc': { name: 'LAFC', aliases: ['Los Angeles FC'] },
};

// Dev kulüpler (fameScore ve soru kalitesi ağırlığı için)
const GIANT_CLUB_CODES = new Set([
  'galatasaray-istanbul',
  'fenerbahce-istanbul',
  'besiktas-istanbul',
  'trabzonspor',
  'real-madrid',
  'fc-barcelona',
  'atletico-madrid',
  'manchester-city',
  'manchester-united',
  'fc-liverpool',
  'fc-arsenal',
  'fc-chelsea',
  'tottenham-hotspur',
  'inter-mailand',
  'ac-mailand',
  'juventus-turin',
  'ssc-neapel',
  'as-rom',
  'lazio-rom',
  'fc-bayern-munchen',
  'borussia-dortmund',
  'bayer-04-leverkusen',
  'rasenballsport-leipzig',
  'fc-paris-saint-germain',
  'olympique-marseille',
  'olympique-lyon',
  'as-monaco',
  'ajax-amsterdam',
  'benfica-lissabon',
  'fc-porto',
  'sporting-lissabon',
  'psv-eindhoven',
]);

// Ülke adı (Transfermarkt English) -> { code, nameTr, flag }
const COUNTRY_MAP = {
  Turkey: { code: 'TR', nameTr: 'Türkiye', flag: '🇹🇷' },
  Türkiye: { code: 'TR', nameTr: 'Türkiye', flag: '🇹🇷' },
  Brazil: { code: 'BR', nameTr: 'Brezilya', flag: '🇧🇷' },
  Argentina: { code: 'AR', nameTr: 'Arjantin', flag: '🇦🇷' },
  France: { code: 'FR', nameTr: 'Fransa', flag: '🇫🇷' },
  Spain: { code: 'ES', nameTr: 'İspanya', flag: '🇪🇸' },
  Germany: { code: 'DE', nameTr: 'Almanya', flag: '🇩🇪' },
  Italy: { code: 'IT', nameTr: 'İtalya', flag: '🇮🇹' },
  England: { code: 'GB-ENG', nameTr: 'İngiltere', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  Portugal: { code: 'PT', nameTr: 'Portekiz', flag: '🇵🇹' },
  Netherlands: { code: 'NL', nameTr: 'Hollanda', flag: '🇳🇱' },
  Belgium: { code: 'BE', nameTr: 'Belçika', flag: '🇧🇪' },
  Croatia: { code: 'HR', nameTr: 'Hırvatistan', flag: '🇭🇷' },
  Uruguay: { code: 'UY', nameTr: 'Uruguay', flag: '🇺🇾' },
  Colombia: { code: 'CO', nameTr: 'Kolombiya', flag: '🇨🇴' },
  Nigeria: { code: 'NG', nameTr: 'Nijerya', flag: '🇳🇬' },
  Morocco: { code: 'MA', nameTr: 'Fas', flag: '🇲🇦' },
  Senegal: { code: 'SN', nameTr: 'Senegal', flag: '🇸🇳' },
  'Bosnia-Herzegovina': { code: 'BA', nameTr: 'Bosna-Hersek', flag: '🇧🇦' },
  Serbia: { code: 'RS', nameTr: 'Sırbistan', flag: '🇷🇸' },
  Poland: { code: 'PL', nameTr: 'Polonya', flag: '🇵🇱' },
  Norway: { code: 'NO', nameTr: 'Norveç', flag: '🇳🇴' },
  Sweden: { code: 'SE', nameTr: 'İsveç', flag: '🇸🇪' },
  Denmark: { code: 'DK', nameTr: 'Danimarka', flag: '🇩🇰' },
  Switzerland: { code: 'CH', nameTr: 'İsviçre', flag: '🇨🇭' },
  Austria: { code: 'AT', nameTr: 'Avusturya', flag: '🇦🇹' },
  Romania: { code: 'RO', nameTr: 'Romanya', flag: '🇷🇴' },
  Cameroon: { code: 'CM', nameTr: 'Kamerun', flag: '🇨🇲' },
  "Cote d'Ivoire": { code: 'CI', nameTr: 'Fildişi Sahili', flag: '🇨🇮' },
  Ghana: { code: 'GH', nameTr: 'Gana', flag: '🇬🇭' },
  Egypt: { code: 'EG', nameTr: 'Mısır', flag: '🇪🇬' },
  Algeria: { code: 'DZ', nameTr: 'Cezayir', flag: '🇩🇿' },
  Chile: { code: 'CL', nameTr: 'Şili', flag: '🇨🇱' },
  Mexico: { code: 'MX', nameTr: 'Meksika', flag: '🇲🇽' },
  'United States': { code: 'US', nameTr: 'ABD', flag: '🇺🇸' },
  Japan: { code: 'JP', nameTr: 'Japonya', flag: '🇯🇵' },
  'Korea, South': { code: 'KR', nameTr: 'Güney Kore', flag: '🇰🇷' },
  Ukraine: { code: 'UA', nameTr: 'Ukrayna', flag: '🇺🇦' },
  'Czech Republic': { code: 'CZ', nameTr: 'Çekya', flag: '🇨🇿' },
  Slovakia: { code: 'SK', nameTr: 'Slovakya', flag: '🇸🇰' },
  Greece: { code: 'GR', nameTr: 'Yunanistan', flag: '🇬🇷' },
  Scotland: { code: 'GB-SCT', nameTr: 'İskoçya', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿' },
  Wales: { code: 'GB-WLS', nameTr: 'Galler', flag: '🏴󠁧󠁢󠁷󠁬󠁳󠁿' },
  Ireland: { code: 'IE', nameTr: 'İrlanda', flag: '🇮🇪' },
  'Northern Ireland': { code: 'GB-NIR', nameTr: 'Kuzey İrlanda', flag: '🇬🇧' },
  Paraguay: { code: 'PY', nameTr: 'Paraguay', flag: '🇵🇾' },
  Ecuador: { code: 'EC', nameTr: 'Ekvador', flag: '🇪🇨' },
  Canada: { code: 'CA', nameTr: 'Kanada', flag: '🇨🇦' },
  Australia: { code: 'AU', nameTr: 'Avustralya', flag: '🇦🇺' },
  Gabon: { code: 'GA', nameTr: 'Gabon', flag: '🇬🇦' },
  Guinea: { code: 'GN', nameTr: 'Gine', flag: '🇬🇳' },
  Mali: { code: 'ML', nameTr: 'Mali', flag: '🇲🇱' },
  'DR Congo': { code: 'CD', nameTr: 'Kongo DC', flag: '🇨🇩' },
  Montenegro: { code: 'ME', nameTr: 'Karadağ', flag: '🇲🇪' },
  'North Macedonia': { code: 'MK', nameTr: 'Kuzey Makedonya', flag: '🇲🇰' },
  Albania: { code: 'AL', nameTr: 'Arnavutluk', flag: '🇦🇱' },
  Kosovo: { code: 'XK', nameTr: 'Kosova', flag: '🇽🇰' },
  Georgia: { code: 'GE', nameTr: 'Gürcistan', flag: '🇬🇪' },
  Hungary: { code: 'HU', nameTr: 'Macaristan', flag: '🇭🇺' },
  Slovenia: { code: 'SI', nameTr: 'Slovenya', flag: '🇸🇮' },
  Bulgaria: { code: 'BG', nameTr: 'Bulgaristan', flag: '🇧🇬' },
  Finland: { code: 'FI', nameTr: 'Finlandiya', flag: '🇫🇮' },
  Iceland: { code: 'IS', nameTr: 'İzlanda', flag: '🇮🇸' },
  Tunisia: { code: 'TN', nameTr: 'Tunus', flag: '🇹🇳' },
  Venezuela: { code: 'VE', nameTr: 'Venezuela', flag: '🇻🇪' },
  Peru: { code: 'PE', nameTr: 'Peru', flag: '🇵🇪' },
  'Costa Rica': { code: 'CR', nameTr: 'Kosta Rika', flag: '🇨🇷' },
  Jamaica: { code: 'JM', nameTr: 'Jamaika', flag: '🇯🇲' },
  'Burkina Faso': { code: 'BF', nameTr: 'Burkina Faso', flag: '🇧🇫' },
  'Cape Verde': { code: 'CV', nameTr: 'Yeşil Burun', flag: '🇨🇻' },
  Iran: { code: 'IR', nameTr: 'İran', flag: '🇮🇷' },
  Israel: { code: 'IL', nameTr: 'İsrail', flag: '🇮🇱' },
  Russia: { code: 'RU', nameTr: 'Rusya', flag: '🇷🇺' },
  'South Africa': { code: 'ZA', nameTr: 'Güney Afrika', flag: '🇿🇦' },
  Angola: { code: 'AO', nameTr: 'Angola', flag: '🇦🇴' },
  Gambia: { code: 'GM', nameTr: 'Gambiya', flag: '🇬🇲' },
  'Guinea-Bissau': { code: 'GW', nameTr: 'Gine-Bissau', flag: '🇬🇼' },
  Armenia: { code: 'AM', nameTr: 'Ermenistan', flag: '🇦🇲' },
  Azerbaijan: { code: 'AZ', nameTr: 'Azerbaycan', flag: '🇦🇿' },
  Uzbekistan: { code: 'UZ', nameTr: 'Özbekistan', flag: '🇺🇿' },
  'New Zealand': { code: 'NZ', nameTr: 'Yeni Zelanda', flag: '🇳🇿' },
};

const COUNTRY_BY_CODE = Object.fromEntries(
  Object.values(COUNTRY_MAP).map((c) => [c.code, c])
);

export function normalizeSearchKey(input) {
  if (!input) return '';
  return String(input)
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .replace(/ß/g, 'ss')
    .replace(/ø/g, 'o')
    .replace(/Ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'l')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** RFC 4180 uyumlu tek satır CSV ayrıştırıcı */
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

async function ensureDownloaded(filename) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const localPath = path.join(CACHE_DIR, filename);
  if (!REFRESH_CACHE && fs.existsSync(localPath) && fs.statSync(localPath).size > 100) {
    console.log(`  [cache] ${filename}`);
    return localPath;
  }
  const url = `${R2_BASE}/${filename}`;
  console.log(`  [indir] ${url}`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} while downloading ${url}`);
  }
  const arrayBuf = await res.arrayBuffer();
  fs.writeFileSync(localPath, Buffer.from(arrayBuf));
  console.log(`  [tamam] ${filename} (${(arrayBuf.byteLength / 1024 / 1024).toFixed(2)} MB)`);
  return localPath;
}

async function streamCsvGz(filePath, onRow) {
  const fileStream = fs.createReadStream(filePath);
  const gunzip = createGunzip();
  const rl = readline.createInterface({
    input: fileStream.pipe(gunzip),
    crlfDelay: Infinity,
  });

  let headers = null;
  let count = 0;
  for await (const line of rl) {
    if (!line) continue;
    if (!headers) {
      headers = parseCsvLine(line);
      continue;
    }
    const cols = parseCsvLine(line);
    onRow(cols, headers);
    count += 1;
  }
  return count;
}

function cleanFallbackClubName(rawName) {
  return String(rawName || '')
    .replace(/\s+(S\.p\.A\.|S\.A\.D\.|S\.r\.l\.|A\.Ş\.|A\.S\.|e\.V\.|GmbH|Spor Kulübü|Jimnastik Kulübü|Futbol Kulübü|Football Club|Fútbol Club|Associazione Calcio|Società Sportiva)$/gi, '')
    .replace(/^(Futbol Club|Football Club|Associazione Calcio|Società Sportiva)\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function leagueGroupForComp(compId) {
  if (compId === 'TR1') return 'super-lig';
  if (CORE_LEAGUES.has(compId)) return 'top-5';
  return 'europe-other';
}

async function main() {
  console.log('⚽ Game Hub — Doğrulanmış Futbol Veritabanı Derleniyor...\n');

  const clubsFile = await ensureDownloaded('clubs.csv.gz');
  const playersFile = await ensureDownloaded('players.csv.gz');
  const appearancesFile = await ensureDownloaded('appearances.csv.gz');

  // 1. KULÜPLERİ YÜKLE VE FİLTRELE
  console.log('\n1/4 Kulüpler ayrıştırılıyor...');
  const clubsByTmId = new Map();
  const clubsByCleanName = new Map();

  await streamCsvGz(clubsFile, (cols, headers) => {
    const idx = (k) => headers.indexOf(k);
    const tmId = cols[idx('club_id')];
    const clubCode = cols[idx('club_code')];
    const rawName = cols[idx('name')];
    const compId = cols[idx('domestic_competition_id')];
    if (!tmId || !compId) return;

    const isCore = CORE_LEAGUES.has(compId);
    const isNotableSecondary = SECONDARY_LEAGUES.has(compId) && SECONDARY_NOTABLE_CODES.has(clubCode);
    if (!isCore && !isNotableSecondary) return;

    const mapped = CLUB_DISPLAY_MAP[clubCode];
    const name = mapped ? mapped.name : cleanFallbackClubName(rawName);
    const aliases = mapped ? [...mapped.aliases] : [];
    const leagueGroup = leagueGroupForComp(compId);
    const isGiant = GIANT_CLUB_CODES.has(clubCode);

    const clubObj = {
      id: `c_${tmId}`,
      tmId,
      code: clubCode,
      name,
      searchKey: normalizeSearchKey([name, ...aliases].join(' ')),
      aliases,
      league: compId,
      leagueGroup,
      isGiant,
    };
    clubsByTmId.set(tmId, clubObj);
    clubsByCleanName.set(name.toLowerCase(), clubObj);
  });

  console.log(`   -> ${clubsByTmId.size} kulüp kapsam içine alındı.`);

  // 2. RESMİ MAÇ KATILIMLARINI (APPEARANCES, minutes_played > 0) TOPLA
  console.log('2/4 Resmi A Takım maç katılımları taranıyor (~1.89M satır)...');
  // playerTmId -> Map<clubTmId, { apps, from, to }>
  const stintsByPlayer = new Map();
  let appRowsTotal = 0;
  let appRowsKept = 0;
  let maxMatchYear = 2025;

  await streamCsvGz(appearancesFile, (cols, headers) => {
    appRowsTotal += 1;
    const playerTmId = cols[headers.indexOf('player_id')];
    const clubTmId = cols[headers.indexOf('player_club_id')];
    const dateStr = cols[headers.indexOf('date')];
    const mins = Number(cols[headers.indexOf('minutes_played')] || 0);

    // Sıfır tartışma kuralı: yalnızca takip edilen kulüpte sahaya çıkmış resmi maçlar
    if (!playerTmId || !clubTmId || mins <= 0) return;
    if (!clubsByTmId.has(clubTmId)) return;

    const year = Number((dateStr || '').slice(0, 4));
    if (!Number.isFinite(year) || year < 1980 || year > 2030) return;
    if (year > maxMatchYear) maxMatchYear = year;

    let clubMap = stintsByPlayer.get(playerTmId);
    if (!clubMap) {
      clubMap = new Map();
      stintsByPlayer.set(playerTmId, clubMap);
    }
    let stint = clubMap.get(clubTmId);
    if (!stint) {
      stint = { apps: 0, from: year, to: year };
      clubMap.set(clubTmId, stint);
    }
    stint.apps += 1;
    if (year < stint.from) stint.from = year;
    if (year > stint.to) stint.to = year;
    appRowsKept += 1;
  });

  console.log(
    `   -> ${appRowsTotal.toLocaleString('tr-TR')} satır tarandı, ${appRowsKept.toLocaleString('tr-TR')} resmi maç kaydı (${stintsByPlayer.size.toLocaleString('tr-TR')} farklı oyuncu) işlendi.`
  );

  // 3. OYUNCU PROFİLLERİNİ EŞLEŞTİR VE FAME SCORE HESAPLA
  console.log('3/4 Oyuncu profilleri birleştiriliyor ve popülerlik puanı hesaplanıyor...');
  const curated = fs.existsSync(CURATED_FILE)
    ? JSON.parse(fs.readFileSync(CURATED_FILE, 'utf8'))
    : { aliasesByTmId: {}, stintPatchesByTmId: {}, curatedLegends: [] };

  const candidates = [];

  await streamCsvGz(playersFile, (cols, headers) => {
    const get = (k) => {
      const i = headers.indexOf(k);
      return i >= 0 ? cols[i] : '';
    };

    const tmId = get('player_id');
    const clubMap = stintsByPlayer.get(tmId);
    const curatedStints = curated.stintPatchesByTmId?.[tmId];
    if (!clubMap && !curatedStints) return;

    const name = String(get('name') || '').trim();
    if (!name || name.length < 2) return;

    const dob = String(get('date_of_birth') || '');
    const birthYear = Number(dob.slice(0, 4));
    const safeBirthYear = Number.isFinite(birthYear) && birthYear >= 1950 && birthYear <= 2012 ? birthYear : 0;

    const rawCountry = String(get('country_of_citizenship') || '').trim();
    const countryMeta = COUNTRY_MAP[rawCountry];
    const nationality = countryMeta ? countryMeta.code : '';
    if (!nationality) return; // Yalnızca geçerli ülke kodu olan kayıtlar

    // Kulüp dönemlerini oluştur + doğrulanmış 2012 öncesi dönem yamalarını birleştir
    const mergedClubMap = new Map();
    if (clubMap) {
      for (const [clubTmId, st] of clubMap.entries()) {
        if (st.apps >= 1) {
          mergedClubMap.set(`c_${clubTmId}`, {
            clubId: `c_${clubTmId}`,
            from: st.from,
            to: st.to,
            apps: st.apps,
          });
        }
      }
    }

    if (Array.isArray(curatedStints)) {
      for (const patch of curatedStints) {
        const clubObj = clubsByCleanName.get(String(patch.clubName || '').toLowerCase());
        if (!clubObj || !(Number(patch.apps) >= 1)) continue;
        const existing = mergedClubMap.get(clubObj.id);
        if (existing) {
          existing.from = Math.min(existing.from, Number(patch.from));
          existing.to = Math.max(existing.to, Number(patch.to));
          existing.apps = Math.max(existing.apps, Number(patch.apps));
        } else {
          mergedClubMap.set(clubObj.id, {
            clubId: clubObj.id,
            from: Number(patch.from),
            to: Number(patch.to),
            apps: Number(patch.apps),
          });
        }
      }
    }

    const clubs = Array.from(mergedClubMap.values())
      .filter((c) => c.apps >= 1)
      .sort((a, b) => a.from - b.from || b.apps - a.apps);

    if (clubs.length === 0) return;

    const lastSeason = Number(get('last_season') || 0);
    const maxStintTo = clubs.reduce((mx, c) => Math.max(mx, c.to), 0);
    const active = lastSeason >= 2024 || maxStintTo >= 2025;

    const marketVal = Number(get('market_value_in_eur') || 0) || 0;
    const peakVal = Number(get('highest_market_value_in_eur') || 0) || 0;
    const intlCaps = Number(get('international_caps') || 0) || 0;

    let totalApps = 0;
    let giantApps = 0;
    let superLigApps = 0;
    let giantClubCount = 0;
    let superLigBig4 = false;

    for (const st of clubs) {
      const cObj = clubsByTmId.get(st.clubId.slice(2));
      totalApps += st.apps;
      if (cObj?.isGiant) {
        giantApps += st.apps;
        giantClubCount += 1;
      }
      if (cObj?.league === 'TR1') {
        superLigApps += st.apps;
        if (
          cObj.code === 'galatasaray-istanbul' ||
          cObj.code === 'fenerbahce-istanbul' ||
          cObj.code === 'besiktas-istanbul' ||
          cObj.code === 'trabzonspor'
        ) {
          superLigBig4 = true;
        }
      }
    }

    // Popülerlik puanı (1..100 arası normalize edilecek ham skor)
    const peakScore = Math.log10(Math.max(100000, peakVal) / 100000) * 18;
    const currentScore = Math.log10(Math.max(100000, marketVal) / 100000) * 9;
    const appsScore = Math.min(35, Math.sqrt(totalApps) * 2.1);
    const giantScore = Math.min(32, Math.sqrt(giantApps) * 2.3) + giantClubCount * 6;
    const capsScore = Math.min(18, Math.sqrt(intlCaps) * 2.0);
    const superLigBoost = superLigBig4 ? 14 : superLigApps >= 20 ? 7 : 0;
    const activeBoost = active ? 5 : 0;
    const multiClubBoost = clubs.length >= 2 ? Math.min(12, clubs.length * 3) : 0;
    const curatedBoost = curated.aliasesByTmId?.[tmId] || curatedStints ? 15 : 0;

    const rawFame =
      peakScore +
      currentScore +
      appsScore +
      giantScore +
      capsScore +
      superLigBoost +
      activeBoost +
      multiClubBoost +
      curatedBoost;

    const aliases = Array.from(
      new Set([
        ...(curated.aliasesByTmId?.[tmId] || []),
      ])
    );

    candidates.push({
      id: `p_${tmId}`,
      name,
      searchKey: normalizeSearchKey(name),
      aliases,
      birthYear: safeBirthYear,
      nationality,
      active,
      rawFame,
      clubs,
    });
  });

  // En popüler TARGET_PLAYER_LIMIT oyuncuyu seç ve fameScore'u 1..99 ölçeğine çek
  candidates.sort((a, b) => b.rawFame - a.rawFame);
  const selected = candidates.slice(0, TARGET_PLAYER_LIMIT);
  const maxRaw = selected[0]?.rawFame || 100;
  const minRaw = selected[selected.length - 1]?.rawFame || 1;
  const span = Math.max(1, maxRaw - minRaw);

  const playersById = new Map();
  for (const p of selected) {
    const fameScore = Math.max(
      20,
      Math.min(99, Math.round(20 + ((p.rawFame - minRaw) / span) * 79))
    );
    const entry = {
      id: p.id,
      name: p.name,
      searchKey: p.searchKey,
      ...(p.aliases.length > 0 ? { aliases: p.aliases } : {}),
      birthYear: p.birthYear,
      nationality: p.nationality,
      active: p.active,
      fameScore,
      clubs: p.clubs,
    };
    playersById.set(entry.id, entry);
  }

  // 4. DOĞRULANMIŞ EFSANE OYUNCULARI EKLE (çakışmıyorsa)
  const existingNameKeys = new Set(Array.from(playersById.values()).map((p) => p.searchKey));
  let legendsAdded = 0;
  for (const leg of curated.curatedLegends || []) {
    const legKey = normalizeSearchKey(leg.name);
    if (existingNameKeys.has(legKey)) {
      // Zaten Transfermarkt listesinde varsa kulüp dönemlerini ve takma adlarını zenginleştir
      const existing = Array.from(playersById.values()).find((p) => p.searchKey === legKey);
      if (existing) {
        const clubMap = new Map(existing.clubs.map((c) => [c.clubId, c]));
        for (const c of leg.clubs || []) {
          const cObj = clubsByCleanName.get(String(c.clubName || '').toLowerCase());
          if (!cObj || !(c.apps >= 1)) continue;
          const prev = clubMap.get(cObj.id);
          if (prev) {
            prev.from = Math.min(prev.from, c.from);
            prev.to = Math.max(prev.to, c.to);
            prev.apps = Math.max(prev.apps, c.apps);
          } else {
            clubMap.set(cObj.id, { clubId: cObj.id, from: c.from, to: c.to, apps: c.apps });
          }
        }
        existing.clubs = Array.from(clubMap.values()).sort((a, b) => a.from - b.from);
        existing.fameScore = Math.max(existing.fameScore, leg.fameScore || 90);
        if (leg.aliases?.length) {
          existing.aliases = Array.from(new Set([...(existing.aliases || []), ...leg.aliases]));
        }
      }
      continue;
    }

    const mappedClubs = [];
    for (const c of leg.clubs || []) {
      const cObj = clubsByCleanName.get(String(c.clubName || '').toLowerCase());
      if (!cObj || !(c.apps >= 1)) continue;
      mappedClubs.push({
        clubId: cObj.id,
        from: c.from,
        to: c.to,
        apps: c.apps,
      });
    }
    if (mappedClubs.length === 0) continue;

    playersById.set(leg.id, {
      id: leg.id,
      name: leg.name,
      searchKey: legKey,
      ...(leg.aliases?.length ? { aliases: leg.aliases } : {}),
      birthYear: leg.birthYear || 0,
      nationality: leg.nationality,
      active: Boolean(leg.active),
      fameScore: Math.min(99, Math.max(70, leg.fameScore || 90)),
      clubs: mappedClubs.sort((a, b) => a.from - b.from),
    });
    existingNameKeys.add(legKey);
    legendsAdded += 1;
  }

  const finalPlayers = Array.from(playersById.values()).sort(
    (a, b) => b.fameScore - a.fameScore || a.name.localeCompare(b.name, 'tr')
  );

  // Yalnızca en az 1 seçili oyuncusu bulunan kulüpleri tut (boş kulüp bırakma)
  const usedClubIds = new Set();
  const usedCountryCodes = new Set();
  for (const p of finalPlayers) {
    usedCountryCodes.add(p.nationality);
    for (const st of p.clubs) {
      usedClubIds.add(st.clubId);
    }
  }

  const finalClubs = Array.from(clubsByTmId.values())
    .filter((c) => usedClubIds.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      searchKey: c.searchKey,
      ...(c.aliases.length > 0 ? { aliases: c.aliases } : {}),
      league: c.league,
      leagueGroup: c.leagueGroup,
      ...(c.isGiant ? { isGiant: true } : {}),
    }))
    .sort((a, b) => {
      if (Boolean(b.isGiant) !== Boolean(a.isGiant)) return b.isGiant ? 1 : -1;
      return a.name.localeCompare(b.name, 'tr');
    });

  const finalCountries = Array.from(usedCountryCodes)
    .map((code) => COUNTRY_BY_CODE[code])
    .filter(Boolean)
    .map((c) => ({
      code: c.code,
      name: c.nameTr,
      flag: c.flag,
      searchKey: normalizeSearchKey(c.nameTr),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));

  const dbPayload = {
    meta: {
      builtAt: new Date().toISOString(),
      season: `${maxMatchYear - 1}/${String(maxMatchYear).slice(2)}`,
      playerCount: finalPlayers.length,
      clubCount: finalClubs.length,
      countryCount: finalCountries.length,
      source: 'transfermarkt-datasets (dcaribou/R2) + curated-transfers',
    },
    clubs: finalClubs,
    countries: finalCountries,
    players: finalPlayers,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  const jsonStr = JSON.stringify(dbPayload);
  fs.writeFileSync(OUT_FILE, jsonStr, 'utf8');

  const sizeKb = (Buffer.byteLength(jsonStr, 'utf8') / 1024).toFixed(1);
  console.log('\n4/4 ✅ Veritabanı başarıyla oluşturuldu!');
  console.log(`   -> Dosya: ${OUT_FILE}`);
  console.log(`   -> Boyut: ${sizeKb} KB (ham JSON)`);
  console.log(`   -> Futbolcu: ${finalPlayers.length} (+${legendsAdded} efsane)`);
  console.log(`   -> Kulüp: ${finalClubs.length}`);
  console.log(`   -> Ülke: ${finalCountries.length}`);
  console.log(`   -> Sezon: ${dbPayload.meta.season}`);
}

main().catch((err) => {
  console.error('❌ Veritabanı derleme hatası:', err);
  process.exit(1);
});
