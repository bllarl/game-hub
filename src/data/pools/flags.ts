import type { DifficultyLevel } from '../../core/difficulty';

export type FlagRegion =
  | 'Avrupa'
  | 'Asya'
  | 'Afrika'
  | 'Kuzey Amerika'
  | 'Güney Amerika'
  | 'Okyanusya';

export interface FlagEntry {
  code: string;
  name: string;
  difficulty: DifficultyLevel;
  region: FlagRegion;
  similarCodes?: string[];
}

export const FLAG_POOL: FlagEntry[] = [
  // ========================
  // KOLAY (EASY) — 46 Ülke
  // ========================
  { code: 'tr', name: 'Türkiye', difficulty: 'easy', region: 'Asya', similarCodes: ['tn', 'vn', 'cn', 'ma', 'al'] },
  { code: 'az', name: 'Azerbaycan', difficulty: 'easy', region: 'Asya', similarCodes: ['uz', 'tm', 'tr', 'dz', 'pk'] },
  { code: 'de', name: 'Almanya', difficulty: 'easy', region: 'Avrupa', similarCodes: ['be', 'ug', 'es', 'at'] },
  { code: 'fr', name: 'Fransa', difficulty: 'easy', region: 'Avrupa', similarCodes: ['nl', 'lu', 'ru', 'it', 'ro'] },
  { code: 'it', name: 'İtalya', difficulty: 'easy', region: 'Avrupa', similarCodes: ['ie', 'mx', 'hu', 'ci', 'fr'] },
  { code: 'es', name: 'İspanya', difficulty: 'easy', region: 'Avrupa', similarCodes: ['pt', 'de', 'me', 'mk', 'ro'] },
  { code: 'gb', name: 'Birleşik Krallık', difficulty: 'easy', region: 'Avrupa', similarCodes: ['au', 'nz', 'fj', 'is', 'no'] },
  { code: 'us', name: 'Amerika Birleşik Devletleri', difficulty: 'easy', region: 'Kuzey Amerika', similarCodes: ['lr', 'my', 'cl', 'cu', 'gr'] },
  { code: 'ca', name: 'Kanada', difficulty: 'easy', region: 'Kuzey Amerika', similarCodes: ['pe', 'at', 'lb', 'ch', 'dk'] },
  { code: 'br', name: 'Brezilya', difficulty: 'easy', region: 'Güney Amerika', similarCodes: ['jm', 'za', 'gy', 'pt'] },
  { code: 'ar', name: 'Arjantin', difficulty: 'easy', region: 'Güney Amerika', similarCodes: ['uy', 'hn', 'ni', 'sv', 'gt'] },
  { code: 'jp', name: 'Japonya', difficulty: 'easy', region: 'Asya', similarCodes: ['bd', 'pw', 'kr', 'ch', 'la'] },
  { code: 'kr', name: 'Güney Kore', difficulty: 'easy', region: 'Asya', similarCodes: ['jp', 'kp', 'cn', 'tw', 'sg'] },
  { code: 'cn', name: 'Çin', difficulty: 'easy', region: 'Asya', similarCodes: ['vn', 'tr', 'kg', 'mk', 'ma'] },
  { code: 'ru', name: 'Rusya', difficulty: 'easy', region: 'Avrupa', similarCodes: ['sk', 'si', 'rs', 'nl', 'fr'] },
  { code: 'gr', name: 'Yunanistan', difficulty: 'easy', region: 'Avrupa', similarCodes: ['uy', 'il', 'fi', 'us', 'hn'] },
  { code: 'nl', name: 'Hollanda', difficulty: 'easy', region: 'Avrupa', similarCodes: ['lu', 'fr', 'ru', 'py', 'hr'] },
  { code: 'be', name: 'Belçika', difficulty: 'easy', region: 'Avrupa', similarCodes: ['de', 'ro', 'td', 'fr'] },
  { code: 'ch', name: 'İsviçre', difficulty: 'easy', region: 'Avrupa', similarCodes: ['dk', 'to', 'ge', 'at', 'ca'] },
  { code: 'se', name: 'İsveç', difficulty: 'easy', region: 'Avrupa', similarCodes: ['fi', 'dk', 'no', 'is', 'ua'] },
  { code: 'no', name: 'Norveç', difficulty: 'easy', region: 'Avrupa', similarCodes: ['is', 'dk', 'se', 'fi'] },
  { code: 'dk', name: 'Danimarka', difficulty: 'easy', region: 'Avrupa', similarCodes: ['no', 'se', 'ch', 'is', 'fi'] },
  { code: 'fi', name: 'Finlandiya', difficulty: 'easy', region: 'Avrupa', similarCodes: ['se', 'is', 'no', 'dk', 'gr'] },
  { code: 'pt', name: 'Portekiz', difficulty: 'easy', region: 'Avrupa', similarCodes: ['es', 'ma', 'by', 'bd', 'br'] },
  { code: 'pl', name: 'Polonya', difficulty: 'easy', region: 'Avrupa', similarCodes: ['id', 'mc', 'sg', 'at', 'mt'] },
  { code: 'ua', name: 'Ukrayna', difficulty: 'easy', region: 'Avrupa', similarCodes: ['se', 'kz', 'pw', 'rw'] },
  { code: 'at', name: 'Avusturya', difficulty: 'easy', region: 'Avrupa', similarCodes: ['lv', 'pe', 'lb', 'pl', 'ca'] },
  { code: 'ie', name: 'İrlanda', difficulty: 'easy', region: 'Avrupa', similarCodes: ['ci', 'it', 'in', 'mx'] },
  { code: 'mx', name: 'Meksika', difficulty: 'easy', region: 'Kuzey Amerika', similarCodes: ['it', 'ie', 'ir', 'hu', 'tj'] },
  { code: 'in', name: 'Hindistan', difficulty: 'easy', region: 'Asya', similarCodes: ['ne', 'ie', 'ci', 'ir', 'hu'] },
  { code: 'au', name: 'Avustralya', difficulty: 'easy', region: 'Okyanusya', similarCodes: ['nz', 'fj', 'tv', 'gb'] },
  { code: 'nz', name: 'Yeni Zelanda', difficulty: 'easy', region: 'Okyanusya', similarCodes: ['au', 'fj', 'tv', 'gb'] },
  { code: 'eg', name: 'Mısır', difficulty: 'easy', region: 'Afrika', similarCodes: ['iq', 'sy', 'ye', 'sd', 'jo'] },
  { code: 'sa', name: 'Suudi Arabistan', difficulty: 'easy', region: 'Asya', similarCodes: ['pk', 'ng', 'mr', 'dz'] },
  { code: 'il', name: 'İsrail', difficulty: 'easy', region: 'Asya', similarCodes: ['gr', 'fi', 'ar', 'uy', 'hn'] },
  { code: 'ir', name: 'İran', difficulty: 'easy', region: 'Asya', similarCodes: ['tj', 'hu', 'bg', 'mx', 'in'] },
  { code: 'pk', name: 'Pakistan', difficulty: 'easy', region: 'Asya', similarCodes: ['dz', 'sa', 'tr', 'mr', 'ng'] },
  { code: 'za', name: 'Güney Afrika', difficulty: 'easy', region: 'Afrika', similarCodes: ['jm', 'zw', 'mz', 'ke', 'ss'] },
  { code: 'ma', name: 'Fas', difficulty: 'easy', region: 'Afrika', similarCodes: ['vn', 'tr', 'tn', 'cn', 'al'] },
  { code: 'tn', name: 'Tunus', difficulty: 'easy', region: 'Afrika', similarCodes: ['tr', 'vn', 'ma', 'mv', 'al'] },
  { code: 'dz', name: 'Cezayir', difficulty: 'easy', region: 'Afrika', similarCodes: ['pk', 'tr', 'tn', 'mr', 'sa'] },
  { code: 'ro', name: 'Romanya', difficulty: 'easy', region: 'Avrupa', similarCodes: ['td', 'ad', 'md', 'be', 'fr'] },
  { code: 'bg', name: 'Bulgaristan', difficulty: 'easy', region: 'Avrupa', similarCodes: ['hu', 'it', 'ir', 'ru', 'tj'] },
  { code: 'hu', name: 'Macaristan', difficulty: 'easy', region: 'Avrupa', similarCodes: ['bg', 'it', 'ir', 'tj', 'mx'] },
  { code: 'hr', name: 'Hırvatistan', difficulty: 'easy', region: 'Avrupa', similarCodes: ['nl', 'py', 'rs', 'sk', 'si'] },
  { code: 'cz', name: 'Çekya', difficulty: 'easy', region: 'Avrupa', similarCodes: ['ph', 'cu', 'dj', 'sk', 'si'] },

  // ========================
  // ORTA (MEDIUM) — 64 Ülke
  // ========================
  { code: 'is', name: 'İzlanda', difficulty: 'medium', region: 'Avrupa', similarCodes: ['no', 'fi', 'dk', 'se', 'gb'] },
  { code: 'rs', name: 'Sırbistan', difficulty: 'medium', region: 'Avrupa', similarCodes: ['ru', 'sk', 'si', 'hr'] },
  { code: 'sk', name: 'Slovakya', difficulty: 'medium', region: 'Avrupa', similarCodes: ['si', 'ru', 'rs', 'hr', 'cz'] },
  { code: 'si', name: 'Slovenya', difficulty: 'medium', region: 'Avrupa', similarCodes: ['sk', 'ru', 'rs', 'hr'] },
  { code: 'ba', name: 'Bosna-Hersek', difficulty: 'medium', region: 'Avrupa', similarCodes: ['xk', 'ua', 'se', 'cy'] },
  { code: 'al', name: 'Arnavutluk', difficulty: 'medium', region: 'Avrupa', similarCodes: ['me', 'tr', 'vn', 'ma', 'kg'] },
  { code: 'mk', name: 'Kuzey Makedonya', difficulty: 'medium', region: 'Avrupa', similarCodes: ['kg', 'cn', 'vn', 'es', 'me'] },
  { code: 'me', name: 'Karadağ', difficulty: 'medium', region: 'Avrupa', similarCodes: ['al', 'es', 'mk', 'kg'] },
  { code: 'xk', name: 'Kosova', difficulty: 'medium', region: 'Avrupa', similarCodes: ['ba', 'cy', 'ua', 'se'] },
  { code: 'cy', name: 'Kıbrıs', difficulty: 'medium', region: 'Avrupa', similarCodes: ['xk', 'ba', 'jp', 'kr'] },
  { code: 'ge', name: 'Gürcistan', difficulty: 'medium', region: 'Asya', similarCodes: ['ch', 'gb', 'dk', 'to', 'mt'] },
  { code: 'am', name: 'Ermenistan', difficulty: 'medium', region: 'Asya', similarCodes: ['co', 've', 'ec', 'ro', 'lt'] },
  { code: 'kz', name: 'Kazakistan', difficulty: 'medium', region: 'Asya', similarCodes: ['ua', 'pw', 'uz', 'kg', 'mn'] },
  { code: 'uz', name: 'Özbekistan', difficulty: 'medium', region: 'Asya', similarCodes: ['az', 'sl', 'tm', 'kz', 'ga'] },
  { code: 'tm', name: 'Türkmenistan', difficulty: 'medium', region: 'Asya', similarCodes: ['az', 'uz', 'pk', 'dz', 'sa'] },
  { code: 'kg', name: 'Kırgızistan', difficulty: 'medium', region: 'Asya', similarCodes: ['mk', 'cn', 'vn', 'tr', 'al'] },
  { code: 'lu', name: 'Lüksemburg', difficulty: 'medium', region: 'Avrupa', similarCodes: ['nl', 'fr', 'py', 'ru', 'hr'] },
  { code: 'ee', name: 'Estonya', difficulty: 'medium', region: 'Avrupa', similarCodes: ['bw', 'fi', 'lv', 'lt', 'ru'] },
  { code: 'lv', name: 'Letonya', difficulty: 'medium', region: 'Avrupa', similarCodes: ['at', 'pe', 'lb', 'pl', 'ee'] },
  { code: 'lt', name: 'Litvanya', difficulty: 'medium', region: 'Avrupa', similarCodes: ['mm', 'bo', 'gh', 'am', 'cm'] },
  { code: 'by', name: 'Belarus', difficulty: 'medium', region: 'Avrupa', similarCodes: ['mg', 'om', 'bg', 'pt'] },
  { code: 'md', name: 'Moldova', difficulty: 'medium', region: 'Avrupa', similarCodes: ['ad', 'ro', 'td', 'be'] },
  { code: 'mt', name: 'Malta', difficulty: 'medium', region: 'Avrupa', similarCodes: ['pl', 'mc', 'id', 'sg', 'ge'] },
  { code: 'ae', name: 'Birleşik Arap Emirlikleri', difficulty: 'medium', region: 'Asya', similarCodes: ['jo', 'kw', 'ps', 'sd', 'om'] },
  { code: 'qa', name: 'Katar', difficulty: 'medium', region: 'Asya', similarCodes: ['bh', 'lv', 'at', 'om'] },
  { code: 'bh', name: 'Bahreyn', difficulty: 'medium', region: 'Asya', similarCodes: ['qa', 'at', 'sg', 'id'] },
  { code: 'kw', name: 'Kuveyt', difficulty: 'medium', region: 'Asya', similarCodes: ['ae', 'jo', 'ps', 'sd', 'iq'] },
  { code: 'jo', name: 'Ürdün', difficulty: 'medium', region: 'Asya', similarCodes: ['ps', 'sd', 'ae', 'kw', 'iq'] },
  { code: 'ps', name: 'Filistin', difficulty: 'medium', region: 'Asya', similarCodes: ['jo', 'sd', 'ae', 'kw'] },
  { code: 'lb', name: 'Lübnan', difficulty: 'medium', region: 'Asya', similarCodes: ['at', 'pe', 'ca', 'lv'] },
  { code: 'iq', name: 'Irak', difficulty: 'medium', region: 'Asya', similarCodes: ['eg', 'sy', 'ye', 'sd', 'jo'] },
  { code: 'sy', name: 'Suriye', difficulty: 'medium', region: 'Asya', similarCodes: ['iq', 'eg', 'ye', 'sd'] },
  { code: 'ye', name: 'Yemen', difficulty: 'medium', region: 'Asya', similarCodes: ['eg', 'iq', 'sy', 'nl'] },
  { code: 'om', name: 'Umman', difficulty: 'medium', region: 'Asya', similarCodes: ['ae', 'by', 'mg', 'qa'] },
  { code: 'id', name: 'Endonezya', difficulty: 'medium', region: 'Asya', similarCodes: ['mc', 'pl', 'sg', 'mt'] },
  { code: 'sg', name: 'Singapur', difficulty: 'medium', region: 'Asya', similarCodes: ['id', 'mc', 'pl', 'my', 'tr'] },
  { code: 'my', name: 'Malezya', difficulty: 'medium', region: 'Asya', similarCodes: ['us', 'lr', 'sg', 'cl'] },
  { code: 'th', name: 'Tayland', difficulty: 'medium', region: 'Asya', similarCodes: ['cr', 'kp', 'la', 'kh'] },
  { code: 'vn', name: 'Vietnam', difficulty: 'medium', region: 'Asya', similarCodes: ['cn', 'ma', 'tr', 'kg', 'al'] },
  { code: 'ph', name: 'Filipinler', difficulty: 'medium', region: 'Asya', similarCodes: ['cz', 'cu', 'dj', 'my'] },
  { code: 'kp', name: 'Kuzey Kore', difficulty: 'medium', region: 'Asya', similarCodes: ['th', 'cr', 'la', 'kh', 'kr'] },
  { code: 'tw', name: 'Tayvan', difficulty: 'medium', region: 'Asya', similarCodes: ['ws', 'mm', 'cl', 'us'] },
  { code: 'bd', name: 'Bangladeş', difficulty: 'medium', region: 'Asya', similarCodes: ['jp', 'pw', 'pk', 'pt'] },
  { code: 'lk', name: 'Sri Lanka', difficulty: 'medium', region: 'Asya', similarCodes: ['bt', 'np', 'in', 'mv'] },
  { code: 'np', name: 'Nepal', difficulty: 'medium', region: 'Asya', similarCodes: ['bt', 'lk', 'in'] },
  { code: 'mn', name: 'Moğolistan', difficulty: 'medium', region: 'Asya', similarCodes: ['kz', 'kg', 'la', 'kp'] },
  { code: 'co', name: 'Kolombiya', difficulty: 'medium', region: 'Güney Amerika', similarCodes: ['ec', 've', 'am', 'ro'] },
  { code: 've', name: 'Venezuela', difficulty: 'medium', region: 'Güney Amerika', similarCodes: ['co', 'ec', 'am', 'bo'] },
  { code: 'ec', name: 'Ekvador', difficulty: 'medium', region: 'Güney Amerika', similarCodes: ['co', 've', 'bo', 'am'] },
  { code: 'cl', name: 'Şili', difficulty: 'medium', region: 'Güney Amerika', similarCodes: ['us', 'cu', 'lr', 'pa', 'cz'] },
  { code: 'pe', name: 'Peru', difficulty: 'medium', region: 'Güney Amerika', similarCodes: ['ca', 'at', 'lb', 'lv'] },
  { code: 'uy', name: 'Uruguay', difficulty: 'medium', region: 'Güney Amerika', similarCodes: ['ar', 'gr', 'us', 'il'] },
  { code: 'py', name: 'Paraguay', difficulty: 'medium', region: 'Güney Amerika', similarCodes: ['nl', 'lu', 'hr', 'fr'] },
  { code: 'bo', name: 'Bolivya', difficulty: 'medium', region: 'Güney Amerika', similarCodes: ['gh', 'et', 'lt', 'mm', 'cm'] },
  { code: 'cu', name: 'Küba', difficulty: 'medium', region: 'Kuzey Amerika', similarCodes: ['ph', 'cz', 'cl', 'us', 'pa'] },
  { code: 'jm', name: 'Jamaika', difficulty: 'medium', region: 'Kuzey Amerika', similarCodes: ['za', 'br', 'gy', 'tz'] },
  { code: 'cr', name: 'Kosta Rika', difficulty: 'medium', region: 'Kuzey Amerika', similarCodes: ['th', 'kp', 'pa', 'do'] },
  { code: 'pa', name: 'Panama', difficulty: 'medium', region: 'Kuzey Amerika', similarCodes: ['do', 'cl', 'cr', 'cu'] },
  { code: 'ng', name: 'Nijerya', difficulty: 'medium', region: 'Afrika', similarCodes: ['pk', 'sa', 'pe', 'dz'] },
  { code: 'ke', name: 'Kenya', difficulty: 'medium', region: 'Afrika', similarCodes: ['ss', 'mw', 'gm', 'za', 'ly'] },
  { code: 'gh', name: 'Gana', difficulty: 'medium', region: 'Afrika', similarCodes: ['bo', 'et', 'cm', 'sn', 'ml', 'gn'] },
  { code: 'sn', name: 'Senegal', difficulty: 'medium', region: 'Afrika', similarCodes: ['ml', 'cm', 'gn', 'gh', 'cg'] },
  { code: 'cm', name: 'Kamerun', difficulty: 'medium', region: 'Afrika', similarCodes: ['sn', 'ml', 'gn', 'gh', 'bf'] },
  { code: 'et', name: 'Etiyopya', difficulty: 'medium', region: 'Afrika', similarCodes: ['gh', 'bo', 'cm', 'sn', 'lt'] },

  // ========================
  // ZOR (HARD) — 72 Ülke
  // ========================
  { code: 'mc', name: 'Monako', difficulty: 'hard', region: 'Avrupa', similarCodes: ['id', 'pl', 'sg', 'mt'] },
  { code: 'ad', name: 'Andorra', difficulty: 'hard', region: 'Avrupa', similarCodes: ['md', 'ro', 'td', 'ec'] },
  { code: 'li', name: 'Lihtenştayn', difficulty: 'hard', region: 'Avrupa', similarCodes: ['ht', 'la', 'kh', 'sm'] },
  { code: 'sm', name: 'San Marino', difficulty: 'hard', region: 'Avrupa', similarCodes: ['ar', 'gt', 'ni', 'sv', 'va'] },
  { code: 'va', name: 'Vatikan', difficulty: 'hard', region: 'Avrupa', similarCodes: ['ch', 'mt', 'sm', 'cy'] },
  { code: 'td', name: 'Çad', difficulty: 'hard', region: 'Afrika', similarCodes: ['ro', 'ad', 'md', 'be', 'ml'] },
  { code: 'ci', name: 'Fildişi Sahili', difficulty: 'hard', region: 'Afrika', similarCodes: ['ie', 'it', 'in', 'ne'] },
  { code: 'ml', name: 'Mali', difficulty: 'hard', region: 'Afrika', similarCodes: ['gn', 'sn', 'cm', 'gh', 'cg'] },
  { code: 'gn', name: 'Gine', difficulty: 'hard', region: 'Afrika', similarCodes: ['ml', 'sn', 'cm', 'gh', 'cg'] },
  { code: 'ne', name: 'Nijer', difficulty: 'hard', region: 'Afrika', similarCodes: ['in', 'ci', 'ie', 'hu'] },
  { code: 'lr', name: 'Liberya', difficulty: 'hard', region: 'Afrika', similarCodes: ['us', 'my', 'cl', 'tg'] },
  { code: 'sd', name: 'Sudan', difficulty: 'hard', region: 'Afrika', similarCodes: ['ps', 'jo', 'ae', 'kw', 'ss'] },
  { code: 'ss', name: 'Güney Sudan', difficulty: 'hard', region: 'Afrika', similarCodes: ['ke', 'za', 'sd', 'zw', 'mz'] },
  { code: 'ly', name: 'Libya', difficulty: 'hard', region: 'Afrika', similarCodes: ['ke', 'mw', 'az', 'dz', 'eg'] },
  { code: 'mr', name: 'Moritanya', difficulty: 'hard', region: 'Afrika', similarCodes: ['pk', 'dz', 'sa', 'mv', 'tm'] },
  { code: 'so', name: 'Somali', difficulty: 'hard', region: 'Afrika', similarCodes: ['fm', 'pw', 'vn', 'hn'] },
  { code: 'dj', name: 'Cibuti', difficulty: 'hard', region: 'Afrika', similarCodes: ['cz', 'ph', 'cu', 'ss', 'er'] },
  { code: 'er', name: 'Eritre', difficulty: 'hard', region: 'Afrika', similarCodes: ['dj', 'gy', 'zw', 'mz', 'tl'] },
  { code: 'ug', name: 'Uganda', difficulty: 'hard', region: 'Afrika', similarCodes: ['de', 'be', 'ke', 'zw'] },
  { code: 'tz', name: 'Tanzanya', difficulty: 'hard', region: 'Afrika', similarCodes: ['cd', 'na', 'tt', 'kn', 'jm'] },
  { code: 'rw', name: 'Ruanda', difficulty: 'hard', region: 'Afrika', similarCodes: ['ga', 'sl', 'ua', 'uz'] },
  { code: 'bi', name: 'Burundi', difficulty: 'hard', region: 'Afrika', similarCodes: ['jm', 'dm', 'ge', 'za'] },
  { code: 'cd', name: 'Kongo Demokratik Cumhuriyeti', difficulty: 'hard', region: 'Afrika', similarCodes: ['tz', 'na', 'kn', 'cg'] },
  { code: 'cg', name: 'Kongo Cumhuriyeti', difficulty: 'hard', region: 'Afrika', similarCodes: ['ml', 'gn', 'sn', 'cm', 'gy'] },
  { code: 'ga', name: 'Gabon', difficulty: 'hard', region: 'Afrika', similarCodes: ['sl', 'rw', 'uz', 'ee'] },
  { code: 'sl', name: 'Sierra Leone', difficulty: 'hard', region: 'Afrika', similarCodes: ['ga', 'uz', 'rw', 'nl'] },
  { code: 'gm', name: 'Gambiya', difficulty: 'hard', region: 'Afrika', similarCodes: ['ke', 'mu', 'na', 'bw'] },
  { code: 'bf', name: 'Burkina Faso', difficulty: 'hard', region: 'Afrika', similarCodes: ['gw', 'cm', 'sn', 'vn', 'bj'] },
  { code: 'bj', name: 'Benin', difficulty: 'hard', region: 'Afrika', similarCodes: ['gw', 'bf', 'mg', 'cg', 'ml'] },
  { code: 'tg', name: 'Togo', difficulty: 'hard', region: 'Afrika', similarCodes: ['lr', 'gh', 'bf', 'gw', 'zw'] },
  { code: 'gw', name: 'Gine-Bissau', difficulty: 'hard', region: 'Afrika', similarCodes: ['bj', 'bf', 'tg', 'gh', 'cm'] },
  { code: 'ao', name: 'Angola', difficulty: 'hard', region: 'Afrika', similarCodes: ['pg', 'al', 'tl', 'mz'] },
  { code: 'mz', name: 'Mozambik', difficulty: 'hard', region: 'Afrika', similarCodes: ['zw', 'ss', 'za', 'ke', 'tl'] },
  { code: 'zw', name: 'Zimbabve', difficulty: 'hard', region: 'Afrika', similarCodes: ['mz', 'ss', 'za', 'tg', 'gy'] },
  { code: 'zm', name: 'Zambiya', difficulty: 'hard', region: 'Afrika', similarCodes: ['zw', 'mz', 'dm', 'sa'] },
  { code: 'mw', name: 'Malavi', difficulty: 'hard', region: 'Afrika', similarCodes: ['ke', 'ly', 'ss', 'ag'] },
  { code: 'bw', name: 'Botsvana', difficulty: 'hard', region: 'Afrika', similarCodes: ['ee', 'sl', 'gm', 'na'] },
  { code: 'na', name: 'Namibya', difficulty: 'hard', region: 'Afrika', similarCodes: ['cd', 'tz', 'gm', 'kn'] },
  { code: 'mg', name: 'Madagaskar', difficulty: 'hard', region: 'Afrika', similarCodes: ['by', 'om', 'bj', 'bg'] },
  { code: 'mu', name: 'Mauritius', difficulty: 'hard', region: 'Afrika', similarCodes: ['sc', 'gm', 'km', 'ga'] },
  { code: 'sc', name: 'Seyşeller', difficulty: 'hard', region: 'Afrika', similarCodes: ['mu', 'km', 'gy', 'za'] },
  { code: 'km', name: 'Komorlar', difficulty: 'hard', region: 'Afrika', similarCodes: ['sc', 'mu', 'dj', 'mv'] },
  { code: 'cv', name: 'Yeşil Burun Adaları', difficulty: 'hard', region: 'Afrika', similarCodes: ['ba', 'xk', 'ws', 'fm'] },
  { code: 'st', name: 'Sao Tome ve Principe', difficulty: 'hard', region: 'Afrika', similarCodes: ['gw', 'gh', 'er', 'gy'] },
  { code: 'gq', name: 'Ekvator Ginesi', difficulty: 'hard', region: 'Afrika', similarCodes: ['dj', 'sd', 'jo', 'km'] },
  { code: 'cf', name: 'Orta Afrika Cumhuriyeti', difficulty: 'hard', region: 'Afrika', similarCodes: ['sc', 'mu', 'ss', 'km'] },
  { code: 'ls', name: 'Lesotho', difficulty: 'hard', region: 'Afrika', similarCodes: ['sl', 'uz', 'bw', 'ga'] },
  { code: 'sz', name: 'Esvatini', difficulty: 'hard', region: 'Afrika', similarCodes: ['ke', 'ug', 'zw', 'mz'] },
  { code: 'tj', name: 'Tacikistan', difficulty: 'hard', region: 'Asya', similarCodes: ['ir', 'hu', 'bg', 'mx', 'uz'] },
  { code: 'af', name: 'Afganistan', difficulty: 'hard', region: 'Asya', similarCodes: ['ly', 'ke', 'mw', 'ir'] },
  { code: 'mm', name: 'Myanmar', difficulty: 'hard', region: 'Asya', similarCodes: ['lt', 'bo', 'gh', 'cm', 'bf'] },
  { code: 'kh', name: 'Kamboçya', difficulty: 'hard', region: 'Asya', similarCodes: ['la', 'th', 'kp', 'cr'] },
  { code: 'la', name: 'Laos', difficulty: 'hard', region: 'Asya', similarCodes: ['th', 'kh', 'kp', 'jp'] },
  { code: 'bn', name: 'Brunei', difficulty: 'hard', region: 'Asya', similarCodes: ['bt', 'lk', 'my', 'tt'] },
  { code: 'bt', name: 'Bhutan', difficulty: 'hard', region: 'Asya', similarCodes: ['lk', 'np', 'bn', 'tl'] },
  { code: 'mv', name: 'Maldivler', difficulty: 'hard', region: 'Asya', similarCodes: ['mr', 'tn', 'dz', 'tr'] },
  { code: 'tl', name: 'Doğu Timor', difficulty: 'hard', region: 'Asya', similarCodes: ['gy', 'mz', 'ao', 'er'] },
  { code: 'gt', name: 'Guatemala', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['ni', 'hn', 'sv', 'ar'] },
  { code: 'hn', name: 'Honduras', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['ni', 'sv', 'gt', 'ar', 'uy'] },
  { code: 'ni', name: 'Nikaragua', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['sv', 'hn', 'gt', 'ar'] },
  { code: 'sv', name: 'El Salvador', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['ni', 'hn', 'gt', 'ar'] },
  { code: 'bz', name: 'Belize', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['ht', 'kh', 'la', 'gt'] },
  { code: 'ht', name: 'Haiti', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['li', 'bz', 'do', 'kh'] },
  { code: 'do', name: 'Dominik Cumhuriyeti', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['pa', 'ht', 'cr', 'no'] },
  { code: 'bs', name: 'Bahamalar', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['bb', 'lc', 'gy', 'dj'] },
  { code: 'bb', name: 'Barbados', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['bs', 'vc', 'lc', 'ro'] },
  { code: 'tt', name: 'Trinidad ve Tobago', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['sr', 'gy', 'bn', 'tz'] },
  { code: 'gy', name: 'Guyana', difficulty: 'hard', region: 'Güney Amerika', similarCodes: ['sr', 'tl', 'er', 'zw', 'jm'] },
  { code: 'sr', name: 'Surinam', difficulty: 'hard', region: 'Güney Amerika', similarCodes: ['gy', 'tt', 'bf', 'tg'] },
  { code: 'lc', name: 'Saint Lucia', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['bs', 'bb', 'vc', 'ag'] },
  { code: 'vc', name: 'Saint Vincent ve Grenadinler', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['bb', 'lc', 'bs', 'rw'] },
  { code: 'kn', name: 'Saint Kitts ve Nevis', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['tz', 'cd', 'na', 'tt'] },
  { code: 'ag', name: 'Antigua ve Barbuda', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['mw', 'lc', 'pg', 'tt'] },
  { code: 'dm', name: 'Dominika', difficulty: 'hard', region: 'Kuzey Amerika', similarCodes: ['zm', 'bi', 'jm', 'br'] },
  { code: 'fj', name: 'Fiji', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['tv', 'au', 'nz', 'gb'] },
  { code: 'pg', name: 'Papua Yeni Gine', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['ao', 'ag', 'tl', 'ws'] },
  { code: 'ws', name: 'Samoa', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['tw', 'mm', 'to', 'nz'] },
  { code: 'to', name: 'Tonga', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['ch', 'ge', 'dk', 'ws'] },
  { code: 'pw', name: 'Palau', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['jp', 'bd', 'kz', 'ua'] },
  { code: 'fm', name: 'Mikronezya', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['so', 'hn', 'pw', 'tv'] },
  { code: 'tv', name: 'Tuvalu', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['fj', 'au', 'nz', 'gb'] },
  { code: 'vu', name: 'Vanuatu', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['za', 'ss', 'gy', 'tl'] },
  { code: 'sb', name: 'Solomon Adaları', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['tz', 'cd', 'kn', 'fj'] },
  { code: 'ki', name: 'Kiribati', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['ag', 'mw', 'fj', 'sb'] },
  { code: 'mh', name: 'Marshall Adaları', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['nr', 'fm', 'sb', 'cd'] },
  { code: 'nr', name: 'Nauru', difficulty: 'hard', region: 'Okyanusya', similarCodes: ['mh', 'fm', 'bw'] },
];

const FLAG_BY_CODE = new Map<string, FlagEntry>(
  FLAG_POOL.map((entry) => [entry.code, entry])
);

export function getFlagByCode(code: string): FlagEntry | undefined {
  return FLAG_BY_CODE.get(code.toLowerCase());
}

export function getFlagPngUrl(code: string): string {
  return `https://flagcdn.com/w320/${code.toLowerCase()}.png`;
}

export function getFlagSvgUrl(code: string): string {
  return `https://flagcdn.com/${code.toLowerCase()}.svg`;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface GeneratedFlagQuestion {
  code: string;
  countryName: string;
  region: FlagRegion;
  options: string[];
  correctIndex: number;
  hasSimilarDistractors: boolean;
}

/**
 * Seçilen zorluğa göre doğrulanmış ülke havuzundan benzersiz bayrak soruları üretir.
 * - easy: Yalnızca kolay havuz (yetmezse orta havuzdan tamamlanır)
 * - medium: Kolay + Orta karışımı
 * - hard: Orta + Zor ağırlıklı; çeldiricilerde `similarCodes` (benzer bayraklar) önceliklendirilir.
 */
export function buildFlagQuestions(
  count: number,
  difficulty: DifficultyLevel,
  excludeCodes: string[] = [],
  initialPrevCorrectIndex?: number
): GeneratedFlagQuestion[] {
  const excluded = new Set(excludeCodes.map((c) => c.toLowerCase()));
  const availableAll = FLAG_POOL.filter((f) => !excluded.has(f.code));

  const easyPool = shuffleArray(availableAll.filter((f) => f.difficulty === 'easy'));
  const mediumPool = shuffleArray(availableAll.filter((f) => f.difficulty === 'medium'));
  const hardPool = shuffleArray(availableAll.filter((f) => f.difficulty === 'hard'));

  let orderedCandidates: FlagEntry[];
  if (difficulty === 'easy') {
    orderedCandidates = [...easyPool, ...mediumPool, ...hardPool];
  } else if (difficulty === 'medium') {
    orderedCandidates = [
      ...shuffleArray([...easyPool, ...mediumPool]),
      ...hardPool,
    ];
  } else {
    // hard: Zor + Orta ağırlıklı, benzer bayraklı ülkeler ön planda
    const hardPrioritized = [
      ...shuffleArray(hardPool.filter((f) => (f.similarCodes?.length || 0) >= 2)),
      ...shuffleArray(hardPool.filter((f) => (f.similarCodes?.length || 0) < 2)),
    ];
    const mediumWithSimilar = shuffleArray(
      mediumPool.filter((f) => (f.similarCodes?.length || 0) >= 2)
    );
    const mediumRest = shuffleArray(
      mediumPool.filter((f) => (f.similarCodes?.length || 0) < 2)
    );
    orderedCandidates = [
      ...shuffleArray([...hardPrioritized.slice(0, Math.ceil(count * 0.85)), ...mediumWithSimilar.slice(0, Math.ceil(count * 0.35))]),
      ...hardPrioritized.slice(Math.ceil(count * 0.85)),
      ...mediumWithSimilar.slice(Math.ceil(count * 0.35)),
      ...mediumRest,
      ...easyPool,
    ];
  }

  // Tekil ülke garantisi
  const seenPicked = new Set<string>();
  const selectedTargets: FlagEntry[] = [];
  for (const item of orderedCandidates) {
    if (seenPicked.has(item.code)) continue;
    seenPicked.add(item.code);
    selectedTargets.push(item);
    if (selectedTargets.length >= count) break;
  }

  let prevCorrectIndex = initialPrevCorrectIndex;

  return selectedTargets.map((target) => {
    const distractors: FlagEntry[] = [];
    const usedCodes = new Set<string>([target.code]);
    let usedSimilarCount = 0;

    const addCandidate = (entry: FlagEntry | undefined, isSimilar = false) => {
      if (!entry || usedCodes.has(entry.code) || distractors.length >= 3) return;
      usedCodes.add(entry.code);
      distractors.push(entry);
      if (isSimilar) usedSimilarCount += 1;
    };

    const similarEntries = shuffleArray(
      (target.similarCodes || [])
        .map((code) => FLAG_BY_CODE.get(code))
        .filter((e): e is FlagEntry => e !== undefined && e.code !== target.code)
    );

    if (difficulty === 'hard') {
      // Zor modda benzer bayraklı ülkeler öncelikli çeldirici olur
      similarEntries.forEach((e) => addCandidate(e, true));
    } else if (difficulty === 'medium') {
      // Orta modda en fazla 1 benzer bayrak çeldiricisi ekleyerek tatlı gerilim yarat
      if (similarEntries[0]) {
        addCandidate(similarEntries[0], true);
      }
    }

    // Aynı bölgeden ve uygun zorluktan kalan çeldiricileri tamamla
    const sameRegionPool = shuffleArray(
      FLAG_POOL.filter(
        (f) =>
          !usedCodes.has(f.code) &&
          f.region === target.region &&
          (difficulty === 'easy' ? f.difficulty !== 'hard' : true)
      )
    );
    for (const candidate of sameRegionPool) {
      if (distractors.length >= 3) break;
      addCandidate(candidate);
    }

    // Hâlâ eksik kaldıysa genel havuzdan tamamla
    if (distractors.length < 3) {
      const fallbackPool = shuffleArray(
        FLAG_POOL.filter(
          (f) =>
            !usedCodes.has(f.code) &&
            (difficulty === 'easy' ? f.difficulty !== 'hard' : true)
        )
      );
      for (const candidate of fallbackPool) {
        if (distractors.length >= 3) break;
        addCandidate(candidate);
      }
    }

    if (distractors.length < 3) {
      const anyRemaining = shuffleArray(FLAG_POOL.filter((f) => !usedCodes.has(f.code)));
      for (const candidate of anyRemaining) {
        if (distractors.length >= 3) break;
        addCandidate(candidate);
      }
    }

    const tagged = shuffleArray([
      { text: target.name, isCorrect: true },
      ...distractors.slice(0, 3).map((d) => ({ text: d.name, isCorrect: false })),
    ]);

    let correctIndex = tagged.findIndex((item) => item.isCorrect);
    if (prevCorrectIndex !== undefined && correctIndex === prevCorrectIndex) {
      const otherIndices = [0, 1, 2, 3].filter((idx) => idx !== correctIndex);
      const swapWith = otherIndices[Math.floor(Math.random() * otherIndices.length)];
      [tagged[correctIndex], tagged[swapWith]] = [tagged[swapWith], tagged[correctIndex]];
      correctIndex = swapWith;
    }
    prevCorrectIndex = correctIndex;

    return {
      code: target.code,
      countryName: target.name,
      region: target.region,
      options: tagged.map((item) => item.text),
      correctIndex,
      hasSimilarDistractors: usedSimilarCount > 0,
    };
  });
}
