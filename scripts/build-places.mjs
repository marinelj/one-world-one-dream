// Builds data/places.json: the place names that js/places.js can read in a dream's plain text
// (cities, countries, regions and a few landmarks, in the site's 10 languages). Each place points to
// the nearest big city on the site's map, the "Nearest big city" list that data/dreams.json makes.
//
// Data: Natural Earth 1:10m populated places + admin-0 countries (public domain, naturalearthdata.com).
// Run it again when data/dreams.json gets new cities or a list below changes:
//
//   mkdir -p /tmp/ne && cd /tmp/ne
//   curl -sSLO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places.geojson
//   curl -sSLO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_countries.geojson
//   node scripts/build-places.mjs /tmp/ne
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2];
const PP = src && path.join(src, 'ne_10m_populated_places.geojson'), AC = src && path.join(src, 'ne_10m_admin_0_countries.geojson');
if (!src || !fs.existsSync(PP) || !fs.existsSync(AC)) {
  console.error('Usage: node scripts/build-places.mjs <folder with the two Natural Earth .geojson files>');
  process.exit(1);
}

// The same spelling rules as the browser.
const ctx = vm.createContext({}); ctx.window = ctx;
vm.runInContext(fs.readFileSync(path.join(root, 'js/places.js'), 'utf8'), ctx);
const norm = ctx.Places.norm;
const CJK = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u;
const key = s => { const n = norm(s); return CJK.test(n) ? n.replace(/ /g, '') : n; };

// Names that stay out: too common as words, or too many places share them.
const DROP = new Set(['van', 'lens', 'tours', 'surrey', 'hue', 'aba', 'of', 'the valley', 'road town', 'bath', 'split', 'reading', 'mobile', 'hope',
  'wells', 'marathon', 'ho chi minh', 'america latina', 'gold coast', 'east london', 'pune', 'kota', 'padang', 'malang', 'georgetown', 'george town',
  'rio', 'praia', 'reunion', 'reunión', 'mexico df', 'ga', 'la', 'ny', 'us', 'il', 'el'].map(key));
// Names that are also everyday words or first names. They count only with a capital and a place word before
// ("in Turkey", "en Lima", "в Вене") or a joined Arabic ب/ل, or in Chinese/Japanese with 在/去/到… before or に/で/市 after.
const AMBIG_WORDS = `turkey china chile jordan georgia chad guinea niger togo mali male nice victoria kingston wellington hamilton phoenix columbus austin
charlotte orlando sydney adelaide florence darwin sofia santiago salvador natal belem recife porto lagos lima cuba peru valencia leon la paz santa cruz
san jose trinidad florida rosario mendoza cali juarez chihuahua vitoria fortaleza teresina joao pessoa contagem belo horizonte campinas santos bordeaux
nancy rennes milan cologne bologna bursa buffalo providence sacramento san antonio el paso anchorage washington dallas regina aurora columbia medina
alexandria mercedes concepcion asuncion america hollywood fuji jackson lincoln madison savannah raleigh sale canton fez fes oran constantine tema goma
beira freetown praia santo domingo san juan san salvador trujillo el alto sucre la plata salta santa fe sao luis campo grande santo andre sao bernardo
sao goncalo aguascalientes torreon veracruz villahermosa palma las palmas san sebastian santander braga faro stoke derby perm odessa shiraz kawasaki
juba memphis granada cannes saint etienne saint denis sao tome jamestown stanley roseau monterrey trinidad york bethlehem mecca victoria nassau
amazon sahara roma cordoba toledo merida puebla durango hermosillo tijuana manaus salamanca dijon asia europa africa marrakech
того вена чили мали чад перу куба лима нигер`.split(/\s+/).filter(Boolean);
const AMBIG_CJK = `大同 中山 朝阳 东方 太平 江南 西湖 黄山 长春 吉林 金山 白山 新乡 南平 三明 永安 太原 安顺 合肥 开封 丹东 本溪 海口 台中 中华 中华民国 パリ ローマ リマ チリ トルコ ニース
جدة المدينة حلب حمص الرباط العين مسقط صور البندقية الامل`.split(/\s+/).filter(Boolean);

// The site's 10 regions in many words. A region sets the region search but not the city.
const REGIONS = {
  'Europe': ['Europe', 'Europa', 'Европа', '欧洲', '歐洲', 'ヨーロッパ', '欧州', 'أوروبا', 'यूरोप', 'Ulaya', 'Scandinavia', 'Scandinavie', 'Escandinavia', 'Escandinávia', 'Скандинавия', '北欧', 'Balkans', 'Balcanes', 'Bálcãs', 'Балканы', '巴尔干'],
  'Sub-Saharan Africa': ['Africa', 'Afrique', 'África', 'Африка', '非洲', 'アフリカ', 'أفريقيا', 'إفريقيا', 'अफ्रीका', 'Afrika', 'East Africa', 'West Africa', 'Afrique de l\'Ouest', 'Afrique de l\'Est', 'Afrika Mashariki', 'Afrika Magharibi', '东非', '西非'],
  'Middle East & North Africa': ['Middle East', 'Moyen-Orient', 'Oriente Medio', 'Oriente Próximo', 'Oriente Médio', 'Ближний Восток', '中东', '中東', 'الشرق الأوسط', 'मध्य पूर्व', 'Mashariki ya Kati', 'North Africa', 'Afrique du Nord', 'Norte de África', 'Norte da África', 'Северная Африка', '北非', '北アフリカ', 'شمال أفريقيا', 'Maghreb', 'Magreb', 'المغرب العربي', 'Arabia', 'Arabie', 'Arábia', 'Аравия', '阿拉伯', 'アラビア'],
  'Latin America': ['Latin America', 'South America', 'Central America', 'Caribbean', 'Amérique latine', 'Amérique du Sud', 'Amérique centrale', 'Caraïbes', 'América Latina', 'Latinoamérica', 'América del Sur', 'Sudamérica', 'Suramérica', 'Centroamérica', 'América Central', 'Caribe', 'América do Sul', 'Латинская Америка', 'Южная Америка', 'Карибы', '拉丁美洲', '拉美', '南美', '南美洲', '中美洲', '加勒比', '加勒比海', '南米', '中南米', 'ラテンアメリカ', 'カリブ', 'أمريكا اللاتينية', 'أمريكا الجنوبية', 'दक्षिण अमेरिका', 'लैटिन अमेरिका', 'Amerika Kusini', 'Amerika ya Kusini'],
  'North America': ['North America', 'Amérique du Nord', 'América del Norte', 'Norteamérica', 'América do Norte', 'Северная Америка', '北美', '北美洲', '北米', 'أمريكا الشمالية', 'उत्तरी अमेरिका', 'Amerika Kaskazini'],
  'Southeast Asia': ['Southeast Asia', 'South-East Asia', 'Asie du Sud-Est', 'Sudeste Asiático', 'Sureste Asiático', 'Sudeste da Ásia', 'Юго-Восточная Азия', '东南亚', '東南亞', '東南アジア', 'جنوب شرق آسيا', 'दक्षिण पूर्व एशिया', 'Asia ya Kusini Mashariki'],
  'South Asia': ['South Asia', 'Asie du Sud', 'Asia del Sur', 'Sur de Asia', 'Sul da Ásia', 'Южная Азия', '南亚', '南亞', '南アジア', 'جنوب آسيا', 'दक्षिण एशिया'],
  'East Asia': ['East Asia', 'Far East', 'Asie de l\'Est', 'Extrême-Orient', 'Asia Oriental', 'Extremo Oriente', 'Ásia Oriental', 'Восточная Азия', 'Дальний Восток', '东亚', '東亞', '远东', '東アジア', '極東', 'شرق آسيا', 'पूर्वी एशिया'],
  'Central & North Asia': ['Central Asia', 'Asie centrale', 'Asia Central', 'Ásia Central', 'Средняя Азия', 'Центральная Азия', '中亚', '中亞', '中央アジア', 'آسيا الوسطى', 'मध्य एशिया'],
  'Oceania': ['Oceania', 'Océanie', 'Oceanía', 'Oceânia', 'Океания', '大洋洲', 'オセアニア', 'أوقيانوسيا', 'ओशिनिया', 'Pacific Islands', 'South Pacific', '南太平洋']
};

// More names for countries, by ISO code: short and old names, and words Natural Earth writes formally.
const COUNTRY_EXTRA = {
  US: ['USA', 'U.S.A.', 'US of A', 'United States', 'America', 'Amérique', 'América', 'Estados Unidos', 'EEUU', 'EE. UU.', 'EUA', 'États-Unis', 'Америка', 'США', 'Соединённые Штаты', '美国', '美國', 'アメリカ', '米国', 'أمريكا', 'امريكا', 'अमेरिका', 'अमरीका', 'Marekani'],
  GB: ['UK', 'U.K.', 'Britain', 'Great Britain', 'England', 'Angleterre', 'Inglaterra', 'Grande-Bretagne', 'Gran Bretaña', 'Grã-Bretanha', 'Англия', 'Британия', '英国', '英國', '英格兰', '大不列颠', 'イギリス', 'イングランド', '英国', 'بريطانيا', 'إنجلترا', 'انجلترا', 'ब्रिटेन', 'इंग्लैंड', 'Uingereza'],
  CN: ['China', 'Chine', 'Китай', '中国', '中國', '中国大陆', '大陆', 'الصين', 'चीन', 'Uchina', 'Mainland China'],
  TW: ['Taiwan', 'Taïwan', 'Taiwán', 'Formosa', 'Тайвань', '台湾', '台灣', '臺灣', '台湾省', 'تايوان', 'ताइवान'],
  KR: ['Korea', 'South Korea', 'Corée', 'Corée du Sud', 'Corea', 'Corea del Sur', 'Coreia', 'Coreia do Sul', 'Корея', 'Южная Корея', '韩国', '韓國', '南韩', '南韓', '韓国', 'كوريا', 'कोरिया', 'Korea Kusini'],
  KP: ['North Korea', 'Corée du Nord', 'Corea del Norte', 'Coreia do Norte', 'Северная Корея', '朝鲜', '北韩', '北朝鮮', 'كوريا الشمالية', 'उत्तर कोरिया'],
  JP: ['Japan', 'Japon', 'Japón', 'Japão', 'Япония', '日本', 'اليابان', 'जापान', 'Japani', 'Nippon', 'Nihon'],
  NL: ['Holland', 'Hollande', 'Holanda', 'Голландия', '荷兰', '荷蘭', 'オランダ', 'هولندا', 'Uholanzi'],
  IR: ['Persia', 'Perse', 'Pérsia', 'Персия', '波斯', 'ペルシャ', 'فارس'],
  MM: ['Burma', 'Birmanie', 'Birmania', 'Birmânia', 'Бирма', '缅甸', 'ミャンマー', 'ビルマ'],
  LK: ['Ceylon', 'Ceylan', 'Ceilán', 'Ceilão', 'Цейлон', '锡兰'],
  TH: ['Siam', 'Сиам', '暹罗', '泰国', '泰國', 'タイ王国'],
  IN: ['India', 'Inde', 'Índia', 'Индия', '印度', 'インド', 'الهند', 'भारत', 'हिंदुस्तान', 'Bharat', 'Hindustan', 'Uhindi'],
  RU: ['Russia', 'Russie', 'Rusia', 'Rússia', 'Россия', 'Русь', '俄罗斯', '俄羅斯', '俄国', 'ロシア', 'روسيا', 'रूस', 'Urusi'],
  FR: ['France', 'Francia', 'França', 'Франция', '法国', '法國', 'フランス', 'فرنسا', 'फ़्रांस', 'फ्रांस', 'Ufaransa'],
  DE: ['Germany', 'Allemagne', 'Alemania', 'Alemanha', 'Германия', '德国', '德國', 'ドイツ', 'ألمانيا', 'जर्मनी', 'Ujerumani'],
  ES: ['Spain', 'Espagne', 'España', 'Espanha', 'Испания', '西班牙', 'スペイン', 'إسبانيا', 'स्पेन', 'Uhispania'],
  PT: ['Portugal', 'Португалия', '葡萄牙', 'ポルトガル', 'البرتغال', 'पुर्तगाल', 'Ureno'],
  IT: ['Italy', 'Italie', 'Italia', 'Itália', 'Италия', '意大利', '義大利', 'イタリア', 'إيطاليا', 'इटली'],
  GR: ['Greece', 'Grèce', 'Grecia', 'Grécia', 'Греция', '希腊', '希臘', 'ギリシャ', 'اليونان', 'यूनान', 'ग्रीस', 'Ugiriki'],
  TR: ['Turkey', 'Türkiye', 'Turquie', 'Turquía', 'Turquia', 'Турция', '土耳其', 'トルコ', 'تركيا', 'तुर्की', 'Uturuki'],
  EG: ['Egypt', 'Égypte', 'Egipto', 'Egito', 'Египет', '埃及', 'エジプト', 'مصر', 'मिस्र', 'Misri'],
  ZA: ['South Africa', 'Afrique du Sud', 'Sudáfrica', 'África do Sul', 'ЮАР', 'Южная Африка', '南非', '南アフリカ', 'جنوب أفريقيا', 'दक्षिण अफ़्रीका', 'Afrika Kusini'],
  SA: ['Saudi Arabia', 'Saudi', 'Arabie saoudite', 'Arabia Saudita', 'Arábia Saudita', 'Саудовская Аравия', '沙特', '沙特阿拉伯', 'サウジアラビア', 'السعودية', 'सऊदी अरब', 'Saudia', 'Uarabuni'],
  AE: ['UAE', 'Emirates', 'Émirats', 'Emiratos', 'Emirados', 'ОАЭ', 'Эмираты', '阿联酋', 'アラブ首長国連邦', 'الإمارات', 'संयुक्त अरब अमीरात'],
  CD: ['DR Congo', 'DRC', 'Congo-Kinshasa', 'RDC', 'RD Congo', 'ДР Конго', '刚果（金）', '刚果金', 'Kongo'],
  CI: ['Ivory Coast', 'Côte d\'Ivoire', 'Costa de Marfil', 'Costa do Marfim', 'Кот-д’Ивуар', '象牙海岸', '科特迪瓦', 'ساحل العاج'],
  CZ: ['Czech Republic', 'Czechia', 'Tchéquie', 'República Checa', 'Chequia', 'Tchéquia', 'Чехия', '捷克', 'チェコ', 'التشيك', 'चेक गणराज्य'],
  MX: ['Mexico', 'Mexique', 'México', 'Мексика', '墨西哥', 'メキシコ', 'المكسيك', 'मेक्सिको', 'Meksiko'],
  BR: ['Brazil', 'Brésil', 'Brasil', 'Бразилия', '巴西', 'ブラジル', 'البرازيل', 'ब्राज़ील', 'Brazili'],
  CA: ['Canada', 'Canadá', 'Канада', '加拿大', 'カナダ', 'كندا', 'कनाडा', 'Kanada'],
  AU: ['Australia', 'Australie', 'Austrália', 'Австралия', '澳大利亚', '澳洲', 'オーストラリア', 'أستراليا', 'ऑस्ट्रेलिया'],
  NZ: ['New Zealand', 'Nouvelle-Zélande', 'Nueva Zelanda', 'Nova Zelândia', 'Новая Зеландия', '新西兰', '紐西蘭', 'ニュージーランド', 'نيوزيلندا', 'न्यूज़ीलैंड'],
  CH: ['Switzerland', 'Suisse', 'Suiza', 'Suíça', 'Швейцария', '瑞士', 'スイス', 'سويسرا', 'स्विट्ज़रलैंड', 'Uswisi'],
  SE: ['Sweden', 'Suède', 'Suecia', 'Suécia', 'Швеция', '瑞典', 'スウェーデン', 'السويد', 'स्वीडन', 'Uswidi'],
  BE: ['Belgium', 'Belgique', 'Bélgica', 'Бельгия', '比利时', 'ベルギー', 'بلجيكا', 'बेल्जियम', 'Ubelgiji'],
  VN: ['Vietnam', 'Viet Nam', 'Viêt Nam', 'Вьетнам', '越南', 'ベトナム', 'فيتنام', 'वियतनाम'],
  IE: ['Ireland', 'Irlande', 'Irlanda', 'Ирландия', '爱尔兰', '愛爾蘭', 'アイルランド', 'أيرلندا', 'आयरलैंड'],
  UA: ['Ukraine', 'Ucrania', 'Ucrânia', 'Украина', '乌克兰', 'ウクライナ', 'أوكرانيا', 'यूक्रेन'],
  HK: ['Hong Kong', 'Hongkong', '香港', 'هونغ كونغ'],
  MO: ['Macau', 'Macao', '澳门', '澳門', 'マカオ']
};

// Places that are not big cities but come up in dreams: landmarks, islands, provinces, old names.
// [names, lat, lon, ISO code, label]
const EXTRA = [
  [['Bombay', 'Bombaim'], 19.07, 72.88, 'IN', 'Mumbai'], [['Calcutta', 'Calcuta'], 22.57, 88.36, 'IN', 'Kolkata'], [['Madras'], 13.08, 80.27, 'IN', 'Chennai'],
  [['Bangalore'], 12.97, 77.59, 'IN', 'Bengaluru'], [['Peking', 'Pékin', 'Pekín', 'Pequim', 'Пекин', '北平'], 39.9, 116.4, 'CN', 'Beijing'],
  [['Canton', 'Cantão'], 23.13, 113.26, 'CN', 'Guangzhou'], [['Saigon', 'Saïgon', 'Saigón', '西贡', 'サイゴン', 'Сайгон'], 10.78, 106.7, 'VN', 'Ho Chi Minh City'],
  [['Rangoon'], 16.8, 96.15, 'MM', 'Yangon'], [['Leningrad', 'Ленинград', '列宁格勒'], 59.94, 30.31, 'RU', 'Saint Petersburg'],
  [['Kiev', 'Kiew', 'Киев', '基辅'], 50.45, 30.52, 'UA', 'Kyiv'], [['Constantinople', 'Constantinopla', 'Константинополь', '君士坦丁堡'], 41.01, 28.98, 'TR', 'Istanbul'],
  [['NYC', 'New York City', 'Nueva York', 'Nova Iorque', 'Нью-Йорк', '纽约', '紐約', 'ニューヨーク', 'نيويورك', 'न्यूयॉर्क', 'Manhattan', 'Brooklyn', 'Times Square', 'Central Park', 'Statue of Liberty', 'Statue de la Liberté', 'Estatua de la Libertad', 'Estátua da Liberdade', 'Статуя Свободы', '自由女神', '自由女神像', '自由の女神', '曼哈顿', 'マンハッタン'], 40.71, -74.0, 'US', 'New York'],
  [['Hollywood', 'Беверли-Хиллз', 'Beverly Hills', '好莱坞', 'ハリウッド', 'Голливуд'], 34.1, -118.33, 'US', 'Hollywood'],
  [['Golden Gate', 'Silicon Valley', '硅谷', '金门大桥', 'シリコンバレー'], 37.8, -122.48, 'US', 'San Francisco'],
  [['Hawaii', 'Hawaï', 'Hawái', 'Havaí', 'Гавайи', '夏威夷', 'ハワイ', 'هاواي', 'हवाई'], 21.3, -157.86, 'US', 'Hawaii'],
  [['California', 'Californie', 'Califórnia', 'Калифорния', '加州', '加利福尼亚', 'カリフォルニア', 'كاليفورنيا', 'कैलिफ़ोर्निया'], 34.6, -119.0, 'US', 'California'],
  [['Texas', 'Texas', 'Техас', '德州', '得克萨斯', 'テキサス', 'تكساس', 'टेक्सास'], 30.3, -97.7, 'US', 'Texas'],
  [['Florida', 'Floride', 'Flórida', 'Флорида', '佛罗里达', 'フロリダ', 'فلوريدا'], 26.5, -80.6, 'US', 'Florida'],
  [['Alaska', 'Аляска', '阿拉斯加', 'アラスカ', 'ألاسكا'], 61.2, -149.9, 'US', 'Alaska'],
  [['Grand Canyon', 'Gran Cañón', 'Grand Canyon', 'Гранд-Каньон', '大峡谷', 'グランドキャニオン'], 36.1, -112.1, 'US', 'Grand Canyon'],
  [['Niagara', 'Niágara', 'Ниагара', '尼亚加拉', 'ナイアガラ'], 43.08, -79.07, 'CA', 'Niagara Falls'],
  [['Scotland', 'Écosse', 'Escocia', 'Escócia', 'Шотландия', '苏格兰', '蘇格蘭', 'スコットランド', 'اسكتلندا', 'स्कॉटलैंड'], 55.95, -3.19, 'GB', 'Scotland'],
  [['Wales', 'Pays de Galles', 'Gales', 'País de Gales', 'Уэльс', '威尔士', 'ウェールズ', 'ويلز'], 51.48, -3.18, 'GB', 'Wales'],
  [['Big Ben', 'Биг-Бен', '大本钟', 'ビッグ・ベン', 'Tower Bridge', '伦敦塔桥'], 51.5, -0.12, 'GB', 'London'],
  [['Eiffel Tower', 'Tour Eiffel', 'Torre Eiffel', 'Эйфелева башня', '埃菲尔铁塔', '艾菲尔铁塔', '巴黎铁塔', 'エッフェル塔', 'برج إيفل', 'एफिल टॉवर', 'Louvre', 'Lourve', 'Лувр', '卢浮宫', 'ルーヴル'], 48.86, 2.29, 'FR', 'Paris'],
  [['Colosseum', 'Colisée', 'Coliseo', 'Coliseu', 'Колизей', '罗马斗兽场', '斗兽场', 'コロッセオ', 'Vatican', 'Vaticano', 'Ватикан', '梵蒂冈', 'バチカン', 'الفاتيكان'], 41.89, 12.49, 'IT', 'Rome'],
  [['Venice', 'Venise', 'Venecia', 'Veneza', 'Венеция', '威尼斯', 'ヴェネツィア', 'ベネチア', 'वेनिस'], 45.44, 12.33, 'IT', 'Venice'],
  [['Santorini', 'Santorin', 'Санторини', '圣托里尼', 'サントリーニ'], 36.4, 25.43, 'GR', 'Santorini'],
  [['Kremlin', 'Kremlín', 'Кремль', '克里姆林宫', 'クレムリン', 'Red Square', 'Place Rouge', 'Plaza Roja', 'Praça Vermelha', 'Красная площадь', '红场', '赤の広場'], 55.75, 37.62, 'RU', 'Moscow'],
  [['Siberia', 'Sibérie', 'Sibéria', 'Сибирь', '西伯利亚', 'シベリア', 'سيبيريا', 'साइबेरिया'], 55.03, 82.92, 'RU', 'Siberia'],
  [['Great Wall', 'Grande Muraille', 'Gran Muralla', 'Grande Muralha', 'Великая Китайская стена', '长城', '長城', '万里长城', '萬里長城', '万里の長城', 'سور الصين العظيم', 'चीन की महान दीवार', 'Forbidden City', 'Cité interdite', 'Ciudad Prohibida', 'Cidade Proibida', 'Запретный город', '故宫', '故宮', '紫禁城', 'Tiananmen', '天安门', '天安門', '颐和园'], 40.36, 116.02, 'CN', 'Great Wall'],
  [['外滩', '外灘', '东方明珠', '陆家嘴', 'Bund'], 31.24, 121.49, 'CN', 'Shanghai'],
  [['东北', '東北', 'Manchuria', 'Mandchourie', 'Manchuria', 'Маньчжурия', '满洲', '満州'], 45.75, 126.64, 'CN', 'Northeast China'],
  [['广东', '廣東', 'Guangdong', '珠三角', '深圳', '东莞', '佛山'], 23.13, 113.26, 'CN', 'Guangdong'],
  [['四川', 'Sichuan', 'Szechuan', '重庆', '重慶', 'Chongqing'], 30.66, 104.06, 'CN', 'Sichuan'],
  [['西藏', 'Tibet', 'Tíbet', 'Tibete', 'Тибет', 'チベット', 'التبت', 'तिब्बत', '拉萨', 'Lhasa'], 29.65, 91.1, 'CN', 'Tibet'],
  [['新疆', 'Xinjiang', '乌鲁木齐'], 43.8, 87.6, 'CN', 'Xinjiang'],
  [['云南', '雲南', 'Yunnan', '昆明', '丽江', '大理'], 25.04, 102.71, 'CN', 'Yunnan'],
  [['海南', 'Hainan', '三亚'], 20.02, 110.35, 'CN', 'Hainan'],
  [['富士山', 'Mount Fuji', 'Mt Fuji', 'Mt. Fuji', 'Mont Fuji', 'Monte Fuji', 'Monte Fuji', 'Фудзи', 'Фудзияма', 'Fujiyama', 'جبل فوجي'], 35.36, 138.73, 'JP', 'Mount Fuji'],
  [['北海道', 'Hokkaido', 'Хоккайдо'], 43.06, 141.35, 'JP', 'Hokkaido'],
  [['沖縄', '冲绳', '沖繩', 'Okinawa', 'Окинава'], 26.21, 127.68, 'JP', 'Okinawa'],
  [['Bali', 'Бали', '巴厘岛', '峇里島', 'バリ島', 'بالي', 'बाली'], -8.65, 115.22, 'ID', 'Bali'],
  [['Phuket', 'Пхукет', '普吉岛', '普吉島', 'プーケット'], 7.88, 98.39, 'TH', 'Phuket'],
  [['Angkor', 'Angkor Wat', 'Ангкор', '吴哥窟', '吳哥窟', 'アンコールワット'], 13.41, 103.87, 'KH', 'Angkor Wat'],
  [['Everest', 'Mount Everest', 'Эверест', '珠穆朗玛峰', '珠峰', 'エベレスト', 'एवरेस्ट', 'Himalaya', 'Himalayas', 'Himalaia', 'Гималаи', '喜马拉雅', '喜馬拉雅', 'ヒマラヤ', 'हिमालय', 'الهيمالايا'], 27.99, 86.93, 'NP', 'Himalaya'],
  [['Taj Mahal', 'Тадж-Махал', '泰姬陵', 'タージ・マハル', 'ताजमहल', 'ताज महल', 'تاج محل'], 27.17, 78.04, 'IN', 'Taj Mahal'],
  [['Goa', 'Гоа', '果阿', 'गोवा'], 15.5, 73.83, 'IN', 'Goa'],
  [['Pyramids of Giza', 'Pyramides de Gizeh', 'Pirámides de Guiza', 'Pirâmides de Gizé', 'Пирамиды Гизы', '吉萨金字塔', 'ギザのピラミッド', 'أهرامات الجيزة', 'Gizeh'], 29.98, 31.13, 'EG', 'Giza'],
  [['Machu Picchu', 'Мачу-Пикчу', '马丘比丘', 'マチュ・ピチュ'], -13.16, -72.55, 'PE', 'Machu Picchu'],
  [['Copacabana', 'Ipanema', 'Копакабана', '科帕卡巴纳'], -22.97, -43.18, 'BR', 'Rio de Janeiro'],
  [['Patagonia', 'Patagonie', 'Патагония', '巴塔哥尼亚', 'パタゴニア'], -41.13, -71.31, 'AR', 'Patagonia'],
  [['Kilimanjaro', 'Kilimandjaro', 'Kilimanjaro', 'Килиманджаро', '乞力马扎罗', 'キリマンジャロ', 'Serengeti', 'Серенгети', '塞伦盖蒂'], -3.07, 37.35, 'TZ', 'Kilimanjaro'],
  [['Mecca', 'La Mecque', 'La Meca', 'Meca', 'Мекка', '麦加', 'メッカ', 'مكة', 'مكة المكرمة', 'मक्का', 'Makka'], 21.39, 39.86, 'SA', 'Mecca'],
  [['Jerusalem', 'Jérusalem', 'Jerusalén', 'Jerusalém', 'Иерусалим', '耶路撒冷', 'エルサレム', 'القدس', 'यरूशलम', 'Yerusalemu'], 31.77, 35.21, 'IL', 'Jerusalem'],
  [['Uluru', 'Ayers Rock', 'Great Barrier Reef', 'Grande Barrière', 'Gran Barrera', '大堡礁', 'Opera House', '悉尼歌剧院'], -33.86, 151.21, 'AU', 'Sydney']
];

// ---------- inputs ----------
const pp = JSON.parse(fs.readFileSync(PP, 'utf8')).features.map(f => f.properties);
const ac = JSON.parse(fs.readFileSync(AC, 'utf8')).features.map(f => f.properties);
const dreams = JSON.parse(fs.readFileSync(path.join(root, 'data/dreams.json'), 'utf8'));
const LANGS = ['EN', 'ES', 'FR', 'PT', 'RU', 'ZH', 'ZHT', 'JA', 'AR', 'HI'];
const iso = p => { const c = (p.ISO_A2_EH && p.ISO_A2_EH !== '-99' ? p.ISO_A2_EH : p.ISO_A2) || ''; return /^[A-Z]{2}$/.test(c) ? c : ''; };
const sameCC = c => (c === 'HK' || c === 'MO' ? 'CN' : c);
const rad = d => d * Math.PI / 180;
const km = (a, b, c, d) => { const x = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
const neNames = p => [p.NAME, p.NAMEASCII, p.NAME_EN].concat(String(p.NAMEALT || '').split('|'), String(p.NAMEPAR || '').split('|'), LANGS.map(l => p['NAME_' + l])).filter(Boolean);

// The site's map: one entry per city in the sample dreams.
const site = [];
{ const seen = new Map(); dreams.forEach(d => { if (!seen.has(d.city)) seen.set(d.city, d); });
  for (const d of seen.values()) site.push({ city: d.city, country: d.country, region: d.region, lat: d.lat, lon: d.lon }); }
// Match each site city to Natural Earth: same name within 150 km, else the biggest place within 60 km.
for (const s of site) {
  const near = pp.map(p => ({ p, d: km(s.lat, s.lon, p.LATITUDE, p.LONGITUDE) })).filter(x => x.d < 150);
  const named = near.filter(x => neNames(x.p).some(n => key(n) === key(s.city))).sort((a, b) => b.p.POP_MAX - a.p.POP_MAX)[0];
  const big = near.filter(x => x.d < 60).sort((a, b) => b.p.POP_MAX - a.p.POP_MAX)[0];
  s.ne = (named || big || {}).p || null;
  if (!s.ne) console.warn('No Natural Earth match for ' + s.city);
}
// Country code for each site country (most of its cities agree; Hong Kong counts as China here).
const siteCC = {};
for (const country of new Set(site.map(s => s.country))) {
  const votes = {}; site.filter(s => s.country === country && s.ne).forEach(s => { const c = sameCC(s.ne.ISO_A2); votes[c] = (votes[c] || 0) + 1; });
  siteCC[country] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}
site.forEach(s => { s.cc = siteCC[s.country]; });
// The site city for a point: the nearest one in the same country when the map has that country, else the nearest anywhere.
function nearestSite(lat, lon, cc) {
  const pool = site.filter(s => cc && s.cc === sameCC(cc));
  return (pool.length ? pool : site).map(s => ({ s, d: km(lat, lon, s.lat, s.lon) })).sort((a, b) => a.d - b.d)[0].s;
}

// ---------- places, most important first (the first place to claim a name keeps it) ----------
const places = [], names = {}, nameOwner = {}, byPlace = [];
function add(label, target, kind, cc, list, opts = {}) {
  const idx = places.length; let used = 0;
  for (const raw of list) {
    if (!raw) continue;
    for (const k of forms(raw)) {
      if (!k || DROP.has(k)) continue;
      const cjk = CJK.test(k);
      if (!cjk && k.replace(/ /g, '').length < (opts.short ? 2 : 3)) continue;
      if (cjk && k.length < 2) continue;
      if (/^\d/.test(k)) continue;
      if (names[k] == null) { names[k] = idx; nameOwner[k] = { kind, pop: opts.pop || 0, site: !!opts.site }; (byPlace[idx] = byPlace[idx] || []).push(k); used++; }
    }
  }
  if (used) places.push([label, target, kind, cc]);
}
// A name and its other written forms: Chinese/Japanese without 市/都/府/県 (Russian case endings are read in js/places.js).
function forms(raw) {
  const k = key(raw), out = [k];
  if (CJK.test(k) && k.length >= 3 && /[市都府県]$/.test(k)) out.push(k.slice(0, -1));
  return out;
}

// 1. The site's own cities.
for (const s of site) add(s.city, s.city, 'c', s.cc, [s.city].concat(s.ne ? neNames(s.ne) : []), { site: true, pop: s.ne ? s.ne.POP_MAX : 0 });
// 2. Regions, landmarks, provinces, old names.
for (const [region, list] of Object.entries(REGIONS)) add(region, region, 'r', '', list);
for (const [list, lat, lon, cc, label] of EXTRA) add(label, nearestSite(lat, lon, cc).city, 'c', sameCC(cc), list, { pop: 5e6 });
// 3. Countries, pointing at the site city nearest their capital.
const capitalOf = cc => pp.filter(p => p.ADM0CAP === 1 && iso(p) === cc).sort((a, b) => (b.FEATURECLA === 'Admin-0 capital') - (a.FEATURECLA === 'Admin-0 capital') || b.POP_MAX - a.POP_MAX)[0];
for (const c of ac.filter(c => iso(c)).sort((a, b) => (b.POP_EST || 0) - (a.POP_EST || 0))) {
  const cc = iso(c), cap = capitalOf(cc);
  const lat = cap ? cap.LATITUDE : c.LABEL_Y, lon = cap ? cap.LONGITUDE : c.LABEL_X;
  const list = [c.NAME, c.NAME_LONG, c.NAME_EN, c.BRK_NAME, c.NAME_CIAWF, c.ADMIN, c.GEOUNIT].concat(LANGS.map(l => c['NAME_' + l]), COUNTRY_EXTRA[cc] || []);
  add(c.NAME_EN || c.NAME, nearestSite(lat, lon, cc).city, 'n', sameCC(cc), list, { pop: c.POP_EST, short: true });
}
// 4. Every other big city (half a million people or more) and capitals of 100,000 or more.
const taken = new Set(site.map(s => s.ne).filter(Boolean));
for (const p of pp.filter(p => !taken.has(p) && (p.POP_MAX >= 5e5 || (p.ADM0CAP === 1 && p.POP_MAX >= 1e5))).sort((a, b) => b.POP_MAX - a.POP_MAX)) {
  add(p.NAME_EN || p.NAME, nearestSite(p.LATITUDE, p.LONGITUDE, iso(p)).city, 'c', sameCC(iso(p)), neNames(p), { pop: p.POP_MAX });
}

// ---------- names that need a place word before them ----------
// Words used in the sample dreams and the phrase book (10 languages) are everyday words, not places.
const corpus = dreams.map(d => d.text).join('\n') + '\n' + fs.readFileSync(path.join(root, 'js/phrases.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'js/kb.js'), 'utf8');
const vocab = new Set(norm(corpus).split(' '));
const cjkText = (corpus.match(/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー]+/gu) || []).join('|');
const ambig = new Set();
for (const w of AMBIG_WORDS.concat(AMBIG_CJK)) for (const k of forms(w)) if (names[k] != null) ambig.add(k);
for (const [k, o] of Object.entries(nameOwner)) {
  if (CJK.test(k)) {
    if (cjkText.includes(k)) ambig.add(k);
    else if (k.length === 2 && o.kind === 'c' && !o.site && o.pop < 3e6) ambig.add(k);
  } else if (!k.includes(' ') && vocab.has(k)) ambig.add(k);
  else if (/^[\u0600-\u06ff]+$/.test(k) && k.length <= 3 && o.kind !== 'n') ambig.add(k);
}

const out = {
  about: 'Place names for reading where a dream happened (js/places.js). Built by scripts/build-places.mjs from Natural Earth 1:10m populated places and countries (public domain, naturalearthdata.com) plus hand-written regions and landmarks. places: [label, nearest big city on the site map (or region), kind c=city/landmark n=country r=region, ISO country code, its names in plain spelling joined by |]. ambig: names that need a place word before them.',
  places: places.map((p, i) => p.concat((byPlace[i] || []).join('|'))), ambig: [...ambig].sort()
};
const file = path.join(root, 'data/places.json');
fs.writeFileSync(file, JSON.stringify(out));
console.log(`places.json: ${places.length} places, ${Object.keys(names).length} names, ${ambig.size} need a place word, ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
