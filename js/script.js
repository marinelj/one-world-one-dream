/* Dream scripts: turn a dream description into an ordered list of moments ("beats") that the
   dream walk renders. Each beat: { s:[first,last] sentence index, place, time, weather,
   people:[{who, do, color, dead}], things:[{what, color, n}], event }.
   Sources, best first: a script Claude wrote (saved on the dream), the exact script of a
   sample dream (built from its phrase parts), or the local reader below. */
(function (root) {
  'use strict';
  const PLACES = ['cliff', 'sky', 'town', 'city', 'street', 'road', 'bridge', 'field', 'forest', 'park', 'garden', 'river', 'lake', 'beach', 'sea', 'mountain', 'snow', 'desert', 'space', 'underwater',
    'house', 'rooms', 'bedroom', 'kitchen', 'bathroom', 'hallway', 'classroom', 'office', 'hospital', 'church', 'shop', 'station', 'train', 'car', 'party', 'cave', 'void'];
  const PEOPLE = ['mother', 'father', 'grandmother', 'grandfather', 'sister', 'brother', 'child', 'baby', 'friend', 'partner', 'ex', 'stranger', 'faceless', 'teacher', 'doctor', 'police', 'boss', 'crowd', 'shadow', 'monster', 'dog', 'cat', 'bird', 'horse', 'fish', 'snake'];
  const DOING = ['stand', 'watch', 'walk', 'approach', 'chase', 'cook', 'sit', 'lie', 'wave', 'smile', 'cry', 'hand_over', 'touch', 'ignore', 'stare', 'leave', 'swim', 'fly', 'fight', 'hug', 'talk'];
  const THINGS = ['bed', 'table', 'chair', 'sofa', 'furniture', 'door', 'key', 'phone', 'car', 'bus', 'boat', 'bridge', 'stairs', 'mirror', 'book', 'paper', 'desk', 'blackboard', 'flowers', 'tree', 'house', 'lamp',
    'clock', 'cake', 'ring', 'bag', 'window', 'stove', 'candle', 'money', 'letter', 'knife', 'ball', 'umbrella', 'moon', 'sun', 'stars', 'teeth', 'snake', 'fish', 'fire', 'water', 'computer', 'gift', 'food', 'bottle', 'box'];
  const EVENTS = ['walk', 'fall', 'fly', 'chase', 'teeth', 'wave', 'flood', 'fire', 'fish', 'snake', 'stare', 'naked', 'approach', 'touch', 'hand_over', 'lose_it', 'door_opens', 'door_closed', 'lights_out', 'brakes_fail',
    'lost', 'unreadable', 'reflection', 'paralysis', 'gasp', 'earthquake', 'swim', 'search', 'rain', 'float', 'wedding', 'fight', 'cry', 'hug', 'wake'];
  const COLORS = { red: '#d8343a', blue: '#3a6ee8', gold: '#e8b73a', golden: '#e8b73a', white: '#f2f0ea', black: '#141414', green: '#3aa64a', yellow: '#f0d040', purple: '#8a4ad8', pink: '#f08ab8', silver: '#c8ccd8', orange: '#f08a2a', grey: '#888c90', gray: '#888c90', brown: '#7a5230' };

  // Keywords (lowercase substrings) in the 10 game languages where it is cheap to do so.
  const K = {
    place: {
      cliff: ['cliff', 'edge of', '悬崖', '崖', 'acantilado', 'falaise', 'penhasco', 'обрыв', 'ukingo'],
      sky: ['in the sky', 'clouds', '天空', '云', 'cielo', 'ciel', 'céu', 'небо', 'anga'],
      town: ['town', 'village', 'rooftop', '小镇', '村', 'pueblo', 'village', 'vila', 'деревн', 'kijiji', 'गाँव'],
      city: ['city', 'downtown', 'skyscraper', '城市', '都市', 'ciudad', 'ville', 'cidade', 'город', 'mji|', 'शहर'],
      street: ['street', 'outside', 'outdoors', 'avenue', 'alley', '街', 'calle', 'rue', 'rua', 'улиц', 'mtaa', 'सड़क'],
      road: ['road|', 'highway', 'driving', 'drove', 'down a hill', '公路', '开车', 'carretera', 'conduc', 'route', 'estrada', 'дорог', 'barabara'],
      bridge: ['bridge', '桥', 'puente', 'pont', 'ponte', 'мост', 'daraja'],
      field: ['field', 'meadow', 'grass', '田野', '草地', 'campo', 'champ', 'pradera', 'поле', 'shamba'],
      forest: ['forest', 'woods', 'jungle', '森林', '树林', 'bosque', 'selva', 'forêt', 'floresta', 'лес', 'msitu', 'जंगल'],
      park: ['park|', '公园', 'parque', 'parc', 'парк'],
      garden: ['garden', '花园', 'jardín', 'jardin', 'jardim', 'сад', 'bustani'],
      river: ['river', 'stream', '河', '溪', 'río', 'rivière', 'rio ', 'рек', 'mto ', 'नदी'],
      lake: ['lake', 'pond', '湖', 'lago', 'lac|', 'озер', 'ziwa'],
      beach: ['beach', 'shore', '沙滩', '海滩', 'playa', 'plage', 'praia', 'пляж', 'ufukwe'],
      sea: ['sea|', 'ocean', '海', 'mar ', 'mer ', 'océan', 'oceano', 'море', 'океан', 'bahari', 'समुद्र'],
      mountain: ['mountain', 'hill|', 'peak', '山', 'montaña', 'montagne', 'montanha', 'гор', 'mlima', 'पहाड़'],
      snow: ['snow', 'ice|', 'frozen', '雪', '冰', 'nieve', 'neige', 'neve', 'снег', 'theluji'],
      desert: ['desert', 'sand|', 'dune', '沙漠', 'desierto', 'désert', 'deserto', 'пустын', 'jangwa'],
      space: ['outer space', 'planet', 'galaxy', '太空', '宇宙', 'espacio', 'espace', 'espaço', 'космос'],
      underwater: ['underwater', 'under the water', 'under the sea', '水下', '水底', 'bajo el agua', 'sous l\'eau', 'debaixo d', 'под водой'],
      house: ['house', 'home', '房子', '家', 'casa', 'maison', 'дом', 'nyumba', 'घर'],
      rooms: ['rooms', 'apartment', 'flat ', 'hidden room', '公寓', '房间', 'apartamento', 'appartement', 'habitaci', 'pièce', 'quarto', 'комнат', 'chumba'],
      bedroom: ['bedroom', 'my bed', 'in bed', 'on my bed', '卧室', '床', 'dormitorio', 'cama', 'chambre', 'lit|', 'спальн', 'кроват', 'kitanda'],
      kitchen: ['kitchen', 'cooking', '厨房', '做饭', 'cocina', 'cuisine', 'cozinha', 'кухн', 'jikoni', 'रसोई'],
      bathroom: ['bathroom', 'toilet', 'shower', 'sink', '浴室', '厕所', '卫生间', 'baño', 'salle de bain', 'banheiro', 'ванн', 'туалет', 'bafu'],
      hallway: ['hallway', 'corridor', 'hall ', 'hallways', '走廊', 'pasillo', 'couloir', 'corredor', 'коридор'],
      classroom: ['school', 'class|', 'exam|', 'test|', 'teacher', 'lesson', '学校', '考试', '教室', 'escuela', 'examen', 'école', 'escola', 'prova|', 'школ', 'экзамен', 'shule', 'mtihani', 'परीक्षा', 'スクール', '学校', '試験'],
      office: ['office', 'at work', 'my boss', '办公室', '公司', 'oficina', 'bureau', 'escritório', 'офис', 'ofisi'],
      hospital: ['hospital', 'doctor', 'nurse', '医院', '医生', 'hospital', 'hôpital', 'больниц', 'hospitali'],
      church: ['church', 'temple', 'mosque', 'shrine', '教堂', '寺', '庙', 'iglesia', 'église', 'igreja', 'церк', 'храм', 'msikiti', 'kanisa', 'मंदिर'],
      shop: ['shop', 'store', 'market', 'mall', '商店', '超市', '市场', 'tienda', 'mercado', 'magasin', 'marché', 'loja', 'магазин', 'рынок', 'soko', 'duka'],
      station: ['station', 'airport', 'platform', '车站', '机场', 'estación', 'aeropuerto', 'gare', 'aéroport', 'estação', 'вокзал', 'аэропорт', 'stesheni'],
      train: ['train|', 'subway', 'metro|', 'bus|', '火车', '地铁', '公交', 'tren|', 'metro|', 'train|', 'trem', 'ônibus', 'поезд', 'метро', 'treni', 'basi'],
      party: ['party', 'wedding', 'celebration', 'festival', '婚礼', '聚会', 'fiesta', 'boda', 'fête', 'mariage', 'festa', 'casamento', 'свадьб', 'праздник', 'harusi', 'sherehe', 'शादी'],
      cave: ['cave', 'tunnel', 'underground', 'basement', 'cellar', '洞', '隧道', '地下', 'cueva', 'túnel', 'grotte', 'caverna', 'пещер', 'подвал', 'pango'],
      void: ['darkness', 'nothing around', 'pitch black', '一片黑', 'oscuridad', 'obscurité', 'escuridão', 'темнот', 'giza']
    },
    who: {
      grandmother: ['grandmother', 'grandma', 'granny', '奶奶', '外婆', '姥姥', '祖母', 'abuela', 'grand-mère', 'mamie', 'avó', 'бабушк', 'bibi', 'दादी', 'नानी'],
      grandfather: ['grandfather', 'grandpa', '爷爷', '外公', '姥爷', '祖父', 'abuelo', 'grand-père', 'papi', 'avô', 'дедушк', 'babu', 'दादा', 'नाना'],
      mother: ['mother', 'mom|', 'mum|', 'mama', '妈', '母亲', 'madre', 'mamá', 'mère', 'maman', 'mãe', 'мам', 'мать', 'mama', 'माँ', 'मां'],
      father: ['father', 'dad|', 'papa', '爸', '父亲', 'padre', 'papá', 'père', 'pai', 'пап', 'отец', 'baba', 'पिता', 'पापा'],
      sister: ['sister', '姐', '妹', 'hermana', 'sœur', 'irmã', 'сестр', 'dada'],
      brother: ['brother', '哥', '弟', 'hermano', 'frère', 'irmão', 'брат', 'kaka'],
      baby: ['baby', 'infant', 'newborn', '婴儿', '宝宝', 'bebé', 'bébé', 'bebê', 'младен', 'малыш', 'mtoto mchanga'],
      child: ['child', 'kid|', 'little boy', 'little girl', 'son|', 'daughter', '孩子', '儿子', '女儿', 'niño', 'niña', 'hijo', 'hija', 'enfant', 'fils', 'fille', 'criança', 'filho', 'filha', 'ребён', 'сын', 'дочь', 'mtoto'],
      partner: ['husband', 'wife', 'boyfriend', 'girlfriend', 'partner', 'fiancé', '老公', '老婆', '丈夫', '妻子', '男朋友', '女朋友', 'esposo', 'esposa', 'novio', 'novia', 'mari', 'femme', 'copain', 'copine', 'marido', 'namorad', 'муж', 'жена', 'mume', 'mke', 'पति', 'पत्नी'],
      ex: ['my ex', '前任', 'mi ex', 'mon ex', 'ma ex', 'meu ex', 'бывш'],
      friend: ['friend', '朋友', 'amigo', 'amiga', 'ami|', 'amie|', 'друг', 'подруг', 'rafiki', 'दोस्त'],
      faceless: ['without a face', 'no face', 'faceless', '没有脸', '无脸', 'sin cara', 'sans visage', 'sem rosto', 'без лица'],
      teacher: ['teacher', 'professor', '老师', 'maestro', 'profesor', 'professeur', 'professor', 'учител', 'mwalimu', 'शिक्षक'],
      doctor: ['doctor', 'nurse', '医生', 'médico', 'médecin', 'врач', 'daktari'],
      police: ['police', 'cop', '警察', 'policía', 'police', 'polícia', 'полиц', 'polisi'],
      boss: ['boss', 'manager', '老板', 'jefe', 'patron', 'chefe', 'начальник', 'bosi'],
      crowd: ['crowd', 'everyone', 'people', 'strangers', 'audience', '人群', '大家', '所有人', 'gente', 'multitud', 'todos', 'foule', 'tout le monde', 'gens', 'multidão', 'pessoas', 'толп', 'люди', 'все ', 'watu', 'लोग'],
      shadow: ['shadow', 'dark figure', 'ghost', 'demon', 'someone standing', '影子', '黑影', '鬼', 'sombra', 'fantasma', 'ombre', 'fantôme', 'тень', 'призрак', 'kivuli', 'mzimu'],
      monster: ['monster', 'creature', 'beast', '怪物', 'monstruo', 'monstre', 'monstro', 'монстр', 'чудовищ', 'mnyama mkubwa'],
      dog: ['dog|', 'dogs|', 'puppy', '狗', 'perro', 'chien', 'cachorro', 'собак', 'mbwa|', 'कुत्ता'],
      cat: ['cat|', 'cats|', 'kitten', '猫', 'gato|', 'chat|', 'кот', 'кошк', 'paka|', 'बिल्ली'],
      bird: ['bird', 'crow', 'eagle', 'owl', '鸟', 'pájaro', 'ave|', 'oiseau', 'pássaro', 'птиц', 'ndege', 'पक्षी'],
      horse: ['horse', '马', 'caballo', 'cheval', 'cavalo', 'лошад', 'конь', 'farasi', 'घोड़ा'],
      stranger: ['stranger', 'someone', 'a man', 'a woman', 'an old man', 'an old woman', '陌生人', '有人', '一个男人', '一个女人', 'alguien', 'un hombre', 'una mujer', 'quelqu', 'un homme', 'une femme', 'alguém', 'um homem', 'uma mulher', 'кто-то', 'незнаком', 'мужчин', 'женщин', 'mtu ', 'कोई']
    },
    thing: {
      bed: ['bed|', '床', 'cama', 'lit ', 'кроват', 'kitanda'], table: ['table|', '桌', 'mesa', 'table|', 'стол', 'meza'], chair: ['chair|', '椅', 'silla', 'chaise', 'cadeira', 'стул', 'kiti'],
      sofa: ['sofa|', 'couch|', '沙发', 'sofá', 'canapé', 'диван'], furniture: ['furniture', '家具', 'muebles', 'meubles', 'móveis', 'мебел', 'samani'],
      door: ['door|', 'gate|', '门', 'puerta', 'porte', 'porta', 'двер', 'mlango', 'दरवाज'], key: ['key|', '钥匙', 'llave', 'clé', 'chave', 'ключ', 'ufunguo'],
      phone: ['phone|', '手机', 'teléfono', 'móvil', 'téléphone', 'celular', 'telefone', 'телефон', 'simu'], car: ['car|', 'cars|', 'brakes', '汽车', '车', 'coche', 'carro', 'voiture', 'машин', 'gari|'],
      bus: ['bus|', '公交', 'autobús', 'ônibus', 'автобус', 'basi'], boat: ['boat', 'ship', '船', 'barco', 'bateau', 'лодк', 'корабл', 'mashua'],
      bridge: ['bridge', '桥', 'puente', 'pont', 'ponte', 'мост', 'daraja'], stairs: ['stairs|', 'staircase', 'steps|', '楼梯', 'escalera', 'escalier', 'escada', 'лестниц', 'ngazi'],
      mirror: ['mirror|', 'reflection', '镜', 'espejo', 'reflejo', 'miroir', 'reflet', 'espelho', 'зеркал', 'kioo'], book: ['book|', '书', 'libro', 'livre', 'livro', 'книг', 'kitabu'],
      paper: ['paper|', 'exam|', 'test|', '试卷', '考试', 'examen', 'papel', 'papier', 'prova|', 'экзамен', 'karatasi'], desk: ['desk|', '书桌', 'escritorio', 'bureau', 'парт'],
      flowers: ['flower|', 'flowers|', 'roses', '花', 'flor', 'fleur', 'цвет', 'maua'], tree: ['tree|', 'trees|', '树', 'árbol', 'arbre', 'árvore', 'дерев', 'mti'], house: ['house', '房子', 'casa', 'maison', 'дом', 'nyumba'],
      lamp: ['lamp|', 'light bulb', '灯', 'lámpara', 'lampe', 'lâmpada', 'ламп'], clock: ['clock|', 'watch', '钟', '表', 'reloj', 'horloge', 'relógio', 'часы', 'saa'],
      cake: ['cake|', '蛋糕', 'pastel', 'gâteau', 'bolo', 'торт', 'keki'], ring: ['ring|', '戒指', 'anillo', 'bague', 'anel', 'кольц', 'pete'], bag: ['bag|', 'suitcase', '包', 'bolso', 'maleta', 'sac', 'bolsa', 'сумк', 'mfuko'],
      window: ['window|', '窗', 'ventana', 'fenêtre', 'janela', 'окн', 'dirisha'], stove: ['stove', 'pot|', 'pan|', '锅', '炉', 'estufa', 'olla', 'casserole', 'fogão', 'плит', 'кастрюл'],
      candle: ['candle', '蜡烛', 'vela', 'bougie', 'свеч', 'mshumaa'], money: ['money|', 'coins', 'gold coins', '钱', 'dinero', 'argent', 'dinheiro', 'деньг', 'pesa'],
      letter: ['letter|', '信件', '来信', 'carta', 'lettre', 'письм', 'barua'], knife: ['knife|', '刀', 'cuchillo', 'couteau', 'faca', 'нож', 'kisu'], ball: ['ball|', '球', 'pelota', 'balle', 'bola', 'мяч', 'mpira'],
      umbrella: ['umbrella|', '伞', 'paraguas', 'parapluie', 'guarda-chuva', 'зонт', 'mwavuli'], moon: ['moon', '月亮', 'luna|', 'lune', 'lua|', 'лун', 'mwezi'], sun: ['sun|', '太阳', 'sol|', 'soleil', 'солнц', 'jua|'],
      stars: ['stars', '星', 'estrellas', 'étoiles', 'estrelas', 'звёзд', 'звезд', 'nyota'], computer: ['computer', 'laptop', '电脑', 'ordenador', 'ordinateur', 'computador', 'компьютер', 'kompyuta'],
      gift: ['gift|', 'present', '礼物', 'regalo', 'cadeau', 'presente', 'подар', 'zawadi'], food: ['food|', 'dinner', 'bread', 'rice', '饭', '食物', 'comida', 'nourriture', 'еда', 'chakula'],
      bottle: ['bottle|', '瓶', 'botella', 'bouteille', 'garrafa', 'бутыл', 'chupa'], box: ['box|', '箱', '盒', 'caja', 'boîte', 'caixa', 'коробк', 'sanduku'], boatx: []
    },
    event: {
      fall: ['fell|', 'falling', 'fall ', 'gave way', 'dropped', '掉', '坠', '摔', 'caí', 'caer', 'tomb', 'caí', 'cair', 'caindo', 'пада', 'упал', 'nilianguka', 'गिर'],
      fly: ['fly|', 'flew', 'flying', 'float', '飞', 'volar', 'volaba', 'voler', 'volais', 'voar', 'voava', 'летал', 'летать', 'kuruka', 'उड़'],
      chase: ['chasing', 'chased', 'running from', 'ran from', 'followed me', 'hunting me', '追', 'perseguía', 'persegu', 'poursuiv', 'гнал', 'преслед', 'fukuz', 'पीछा'],
      teeth: ['teeth', 'tooth', '牙', 'dientes', 'dents|', 'dentes', 'зуб', 'meno', 'दांत'],
      wave: ['wave|', 'tsunami', '浪', 'ola|', 'vague|', 'onda|', 'волн', 'wimbi'],
      flood: ['flood', 'water rose', 'water rising', 'drown', '洪水', '淹', 'inund', 'inond', 'enchente', 'потоп', 'тонул', 'mafuriko'],
      fire: ['fire|', 'burning', 'flame', 'burn', '火', '烧', 'fuego', 'quemaba', 'feu', 'brûl', 'fogo', 'queim', 'огонь', 'пожар', 'гор', 'moto|', 'आग'],
      fish: ['fish', '鱼', 'pez|', 'peces', 'poisson', 'peixe', 'рыб', 'samaki'],
      snake: ['snake', 'serpent', '蛇', 'serpiente', 'serpent', 'cobra', 'змея', 'змей', 'nyoka', 'साँप'],
      naked: ['naked', 'nude', 'no clothes', '裸', '没穿', 'desnud', 'nu ', 'nue', 'pelad', 'голый', 'голая', 'uchi', 'नंगा'],
      stare: ['staring', 'stared', 'everyone looked', 'watching me', 'laughed at me', '盯着', '看着我', 'miraban', 'regardaient', 'olhavam', 'смотрели'],
      touch: ['touched', 'hugged', 'kissed', 'held my hand', '摸', '抱', 'tocó', 'abrazó', 'toucha', 'embrass', 'tocou', 'abraçou', 'обнял', 'коснул', 'gusa'],
      hand_over: ['handed me', 'gave me', 'giving me', '递给我', '给了我', 'me dio', 'me entregó', 'm\'a donné', 'me tendit', 'me deu', 'дал мне', 'протянул', 'alinipa'],
      lose_it: ['forgetting where', 'forgot where', 'lost it', 'could not find it', '忘了放在哪', 'olvidaba dónde', 'oubliais où', 'esquecia onde', 'забывал'],
      door_opens: ['opened', 'opens onto', 'hidden door', 'secret door', '打开', '推开', 'abrí', 'abrió', 'ouvr', 'ouvri', 'abri', 'открыл', 'nilifungua'],
      door_closed: ['afraid to open', 'locked', 'would not open', 'could not open', '锁着', '打不开', 'cerrada', 'fermée', 'trancad', 'заперт'],
      lights_out: ['lights went out', 'went dark', 'everything went black', '灯灭', '一片漆黑', 'se apagaron', 's\'éteign', 'apagaram', 'свет погас'],
      brakes_fail: ['brakes', 'out of control', 'could not stop the car', '刹车', '失控', 'frenos', 'freins', 'freios', 'тормоз', 'breki'],
      lost: ['lost|', 'could not find my way', 'wrong way', 'maze', 'no map', '迷路', '找不到路', 'perdid', 'perdu', 'perdi', 'заблуд', 'nilipotea'],
      unreadable: ['could not read', 'can\'t read', 'unreadable', 'language i could not', '看不懂', 'no podía leer', 'ne pouvais pas lire', 'não conseguia ler', 'не мог прочитать'],
      reflection: ['reflection', 'mirror|', '镜', 'reflejo', 'espejo', 'reflet', 'miroir', 'reflexo', 'espelho', 'отражени', 'зеркал', 'kioo'],
      paralysis: ['could not move', 'couldn\'t move', 'paralyzed', 'paralysed', '动不了', 'no podía moverme', 'ne pouvais pas bouger', 'não conseguia me mexer', 'не мог пошевел', 'sikuweza kusogea'],
      gasp: ['could not breathe', 'couldn\'t breathe', 'gasping', 'choking', '喘不过气', 'no podía respirar', 'ne pouvais pas respirer', 'não conseguia respirar', 'не мог дышать'],
      earthquake: ['earthquake', 'shaking', 'collapsed', '地震', 'terremoto', 'tremblement', 'землетряс', 'tetemeko'],
      swim: ['swim', 'swam', 'swimming', '游泳', 'nadar', 'nadé', 'nager', 'nageais', 'nadei', 'плыл', 'плава', 'kuogelea'],
      search: ['looking for', 'searching', 'tried to find', '找', 'buscaba', 'cherchais', 'procurava', 'искал', 'nilikuwa nikitafuta'],
      rain: ['rain', 'storm', '雨', 'lluvia', 'llovía', 'pluie', 'pleuvait', 'chuva', 'chovia', 'дождь', 'mvua'],
      wedding: ['wedding', 'married', '婚礼', '结婚', 'boda', 'casé', 'mariage', 'casamento', 'свадьб', 'harusi', 'शादी'],
      fight: ['fight', 'fought', 'attacked', 'hit me', '打架', '打我', 'pelea', 'peleé', 'battais', 'briga', 'драл', 'дрались', 'pigana'],
      cry: ['crying', 'cried', 'tears', '哭', 'llorab', 'lloré', 'pleur', 'chorav', 'chorei', 'плакал', 'nililia'],
      hug: ['hug|', 'hugged', 'hugging', 'embrace', '拥抱', 'abrazo', 'câlin', 'abraço', 'обнима', 'kumbatia']
    },
    time: { night: ['night', 'dark|', 'moon', '夜', '晚上', 'noche', 'nuit', 'noite', 'ночь', 'ночью', 'usiku', 'रात'], dusk: ['sunset', 'evening', 'dusk', '傍晚', '黄昏', 'atardecer', 'tarde', 'soir', 'crépuscule', 'вечер', 'jioni', 'शाम'] },
    weather: { rain: ['rain', '雨', 'lluvia', 'pluie', 'chuva', 'дожд', 'mvua'], snow: ['snow', '雪', 'nieve', 'neige', 'neve', 'снег', 'theluji'], fog: ['fog', 'mist', '雾', 'niebla', 'brouillard', 'névoa', 'туман', 'ukungu'], storm: ['storm', 'thunder', 'lightning', '暴风', '雷', 'tormenta', 'tempête', 'tempestade', 'гроз', 'буря', 'dhoruba'] },
    color: { red: ['red', '红', 'roj', 'roug', 'vermelh', 'красн', 'nyekundu'], blue: ['blue', '蓝', 'azul', 'bleu', 'син', 'голуб', 'buluu'], gold: ['gold', '金', 'dorad', 'doré', 'dourad', 'золот', 'dhahabu'],
      white: ['white', '白', 'blanc', 'branc', 'бел', 'nyeupe'], black: ['black', '黑', 'negr', 'noir', 'pret', 'чёрн', 'черн', 'nyeusi'], green: ['green', '绿', 'verd', 'vert', 'зелён', 'зелен', 'kijani'],
      yellow: ['yellow', '黄', 'amarill', 'jaune', 'amarel', 'жёлт', 'желт', 'manjano'], purple: ['purple', 'violet', '紫', 'morad', 'roxo', 'фиолет'], pink: ['pink', '粉', 'rosa', 'rose', 'розов'], silver: ['silver', '银', 'plat', 'argent', 'prata', 'серебр'], orange: ['orange', '橙', 'naranja', 'laranja', 'оранж'] }
  };

  const splitSentences = text => String(text || '').replace(/\s+/g, ' ').split(/(?<=[.!?。！？…])\s*/).map(x => x.trim()).filter(x => x.length > 1);

  // Latin and Cyrillic keywords must start at a word boundary ("lac" must not match "black").
  const LETTER = /[a-zà-ÿа-яё]/i;
  // A keyword ending in "|" must also end at a word boundary ("cat|" must not match "catch").
  function find(low, k) {
    const whole = k.endsWith('|'); if (whole) k = k.slice(0, -1);
    if (!LETTER.test(k[0])) return low.indexOf(k);
    let i = low.indexOf(k);
    while (i >= 0) { if ((i === 0 || !LETTER.test(low[i - 1])) && (!whole || !LETTER.test(low[i + k.length] || ' '))) return i; i = low.indexOf(k, i + 1); }
    return -1;
  }
  function findAll(low, dict) {
    const out = [];
    for (const id in dict) { let best = 1e9; for (const k of dict[id]) { const i = find(low, k); if (i >= 0 && i < best) best = i; } if (best < 1e9) out.push({ id, at: best }); }
    return out.sort((a, b) => a.at - b.at);
  }
  function colorBefore(low, at) {
    const win = low.slice(Math.max(0, at - 14), at + 2); let c = null;
    for (const id in K.color) for (const k of K.color[id]) if (find(win, k) >= 0) c = COLORS[id] || COLORS[id === 'gold' ? 'gold' : id];
    return c;
  }
  const THING_PLACE = { bed: 'bedroom', stove: 'kitchen', desk: 'classroom', blackboard: 'classroom', paper: 'classroom', car: 'road', boat: 'sea', bridge: 'bridge', mirror: 'bathroom', computer: 'office', door: 'field', key: 'field' };
  const EVENT_PLACE = { fly: 'town', fall: 'cliff', chase: 'forest', wave: 'beach', fish: 'river', teeth: 'bathroom', naked: 'train', unreadable: 'classroom', brakes_fail: 'car', lost: 'city', reflection: 'bathroom', paralysis: 'bedroom', swim: 'sea', wedding: 'party', fire: 'street', door_opens: 'rooms', snake: 'field' };
  const PEOPLE_DO = { chase: 'chase', stare: 'stare', touch: 'touch', hand_over: 'hand_over', fight: 'fight', hug: 'hug', cry: 'cry' };

  // Local reader: one beat per sentence that brings a new place or a new event; other sentences join the beat before.
  function readText(text) {
    const sents = splitSentences(text); const beats = []; let cur = null, time = 'day', dead = /\b(late|dead|died|passed away)\b|去世|已故|死去|difunt|muert|défunt|mort|falecid|morto|покойн|умерш|marehemu/;
    sents.forEach((s, i) => {
      const low = s.toLowerCase() + ' ';
      const places = findAll(low, K.place), events = findAll(low, K.event).filter(e => !(e.id === 'fall' && low.includes('teeth')) && !(e.id === 'lost' && /lost (my|a|the|it)/.test(low) && !/i was lost|got lost/.test(low)));
      const whos = findAll(low, K.who).filter(w => !(w.id === 'stranger' && findAll(low, K.who).some(x => x.id !== 'stranger' && x.id !== 'crowd')));
      const things = findAll(low, K.thing);
      const t = findAll(low, K.time)[0]; if (t) time = t.id;
      const w = findAll(low, K.weather)[0];
      const ev = events.find(e => e.id !== 'search' && e.id !== 'rain') || events[0];
      let place = places.length ? places[0].id : null;
      if (place === 'house' && places.some(p => ['kitchen', 'bedroom', 'bathroom', 'rooms', 'hallway'].includes(p.id))) place = places.find(p => ['kitchen', 'bedroom', 'bathroom', 'rooms', 'hallway'].includes(p.id)).id;
      if (place === 'classroom' && places.some(p => p.id === 'train')) place = 'train';
      if (place === 'party' && places.some(p => p.id === 'church')) place = 'church';
      const newBeat = !cur || (place && place !== cur.place) || (ev && cur.event && cur.event !== 'walk' && ev.id !== cur.event && !(cur.s[1] - cur.s[0] >= 0 && !place && ['cry', 'hug', 'touch', 'lose_it', 'door_closed', 'stare'].includes(ev.id)));
      if (newBeat) {
        cur = { s: [i, i], place: place || (cur && cur.place) || (ev && EVENT_PLACE[ev.id]) || (things[0] && THING_PLACE[things[0].id]) || 'field', time, weather: w ? w.id : 'clear', people: [], things: [], event: ev ? ev.id : 'walk' };
        beats.push(cur);
      } else {
        cur.s[1] = i; if (ev && (!cur.event || cur.event === 'walk')) cur.event = ev.id; if (w) cur.weather = w.id;
        if (ev && ev.id === 'lose_it') cur.after = 'lose_it';
      }
      const pe = events.find(e => PEOPLE_DO[e.id]);
      whos.forEach(x => { if (!cur.people.some(p => p.who === x.id)) cur.people.push({ who: x.id, do: pe ? PEOPLE_DO[pe.id] : (ev && ev.id === 'naked' ? 'ignore' : 'stand'), dead: dead.test(low) && ['grandmother', 'grandfather', 'mother', 'father', 'sister', 'brother', 'friend', 'partner'].includes(x.id), color: colorBefore(low, x.at) }); });
      things.forEach(x => { if (!cur.things.some(p => p.what === x.id) && x.id !== 'boatx') cur.things.push({ what: x.id, color: colorBefore(low, x.at) }); });
      if (cur.event === 'snake' && !cur.things.some(t => t.what === 'snake')) cur.things.push({ what: 'snake', color: colorBefore(low, low.indexOf('snake')) });
      if (cur.event === 'fire') { const c = colorBefore(low, findAll(low, K.event).find(e => e.id === 'fire').at); if (c) cur.fireColor = c; }
      if (/\b(slow|slowly)\b|慢|lent|devagar|медленн/.test(low) && cur.event === 'chase') cur.slow = true;
      if (/\bwrong|changed|different\b/.test(low)) cur.strange = true;
    });
    if (!beats.length) beats.push({ s: [0, 0], place: 'field', time: 'night', weather: 'clear', people: [], things: [], event: 'walk' });
    return { beats: beats.slice(0, 8), n: sents.length, src: 'local' };
  }

  // Exact scripts for the 17 sample scenes. Each yields beats whose sentences are local to that scene.
  const MOCK = {
    falling: [{ place: 'cliff', time: 'day', event: 'fall' }],
    flying: [{ place: 'town', time: 'night', event: 'fly', things: [{ what: 'moon' }] }],
    teeth: [{ place: 'bathroom', event: 'teeth', things: [{ what: 'mirror' }] }],
    water: [{ place: 'river', time: 'day', event: 'fish', things: [{ what: 'house' }], clear: true }],
    ocean: [{ place: 'beach', time: 'day', event: 'wave', people: [{ who: 'crowd', do: 'watch' }] }],
    snake: [{ place: 'bedroom', time: 'night', event: 'snake', things: [{ what: 'bed' }, { what: 'snake', color: '#e8b73a', on: 'bed' }], calm: true }],
    chase: [{ place: 'forest', time: 'night', event: 'chase', people: [{ who: 'faceless', do: 'chase' }], slow: true }],
    deceased: [{ place: 'kitchen', time: 'day', event: 'touch', people: [{ who: 'grandmother', do: 'cook', dead: true }], things: [{ what: 'stove' }, { what: 'table' }] }],
    exam: [{ place: 'classroom', time: 'day', event: 'unreadable', people: [{ who: 'teacher', do: 'stand' }, { who: 'crowd', do: 'sit' }], things: [{ what: 'paper' }, { what: 'blackboard' }] }],
    naked: [{ place: 'train', time: 'day', event: 'naked', people: [{ who: 'crowd', do: 'ignore' }] }],
    house: [{ place: 'rooms', time: 'night', event: 'door_opens', things: [{ what: 'door' }, { what: 'furniture' }] }],
    baby: [{ place: 'field', time: 'day', event: 'hand_over', people: [{ who: 'stranger', do: 'hand_over' }], things: [{ what: 'baby' }, { what: 'flowers' }], after: 'lose_it' }],
    fire: [{ place: 'street', time: 'night', event: 'fire', fireColor: '#5aa0ff', people: [{ who: 'crowd', do: 'walk' }] }],
    lost: [{ place: 'city', time: 'dusk', event: 'lost', things: [{ what: 'phone' }], strange: true }],
    vehicle: [{ place: 'car', time: 'day', event: 'brakes_fail', things: [{ what: 'bridge' }] }],
    door: [{ place: 'field', time: 'dusk', event: 'door_closed', things: [{ what: 'door', color: '#d8343a' }, { what: 'key' }] }],
    mirror: [{ place: 'bathroom', time: 'night', event: 'reflection', things: [{ what: 'mirror' }] }]
  };
  const SIG_BEAT = { paralysis: { place: 'bedroom', time: 'night', event: 'paralysis', people: [{ who: 'shadow', do: 'stand' }] }, breath: { place: 'void', time: 'night', event: 'gasp' } };

  // Build the script of a sample dream from its phrase parts, with captions in `lang`.
  function fromMock(p, lang, PH) {
    const sep = lang === 'zh' || lang === 'ja' ? '' : ' ';
    const beats = [], caps = [];
    const addScene = (id, first) => {
      const t = (PH.SCENES[id].t[lang] || PH.SCENES[id].t.en)[0]; let ss = splitSentences(t);
      if (first && p.open >= 0 && PH.OPEN[lang] && PH.OPEN[lang][p.open]) ss = [PH.OPEN[lang][Math.min(p.open, PH.OPEN[lang].length - 1)] + sep + ss[0]].concat(ss.slice(1));
      if (!first) ss[0] = (PH.THEN[lang] || 'Then') + (sep ? ', ' : '，') + (lang === 'en' && !/^I /.test(ss[0]) ? ss[0][0].toLowerCase() + ss[0].slice(1) : ss[0]);
      const i0 = caps.length; caps.push(...ss);
      MOCK[id].forEach(b => beats.push(JSON.parse(JSON.stringify(Object.assign({ people: [], things: [], weather: 'clear' }, b, { s: [i0, caps.length - 1] })))));
    };
    addScene(p.s[0], true); if (p.s[1]) addScene(p.s[1], false);
    (p.sig || []).forEach(g => {
      const t = PH.SIGNAL_TEXT[g] && (PH.SIGNAL_TEXT[g][lang] || PH.SIGNAL_TEXT[g].en); if (!t) return; caps.push(t);
      if (SIG_BEAT[g]) beats.push(Object.assign({ people: [], things: [], weather: 'clear' }, JSON.parse(JSON.stringify(SIG_BEAT[g])), { s: [caps.length - 1, caps.length - 1] }));
      else beats[beats.length - 1].s[1] = caps.length - 1;
    });
    let wake = '';
    if (p.end && PH.END[p.end]) wake = PH.END[p.end][lang] || PH.END[p.end].en;
    if (p.recur && PH.RECUR[lang]) wake = (wake ? wake + sep : '') + PH.RECUR[lang].replace('{n}', p.recur);
    return { beats, captions: caps, wake, src: 'sample' };
  }

  // The prompt that asks Claude for a script. Sentences are numbered so captions can follow any translation.
  function prompt(text) {
    const ss = splitSentences(text);
    return `You turn a real night dream into a scene script for a first-person 3D dream walk. The dreamer is the camera and is never shown. Keep to what the dream says, in its order. Do not add events.
Numbered sentences:
${ss.map((s, i) => `${i}: ${s}`).join('\n')}

Make 1 to 8 beats. Each beat is one moment or place, in order, and covers a range of sentence numbers ("s":[first,last]); together the beats cover every sentence once.
Use only these values (pick the nearest one when the exact thing is missing):
place: ${PLACES.join(', ')} ("car" means inside a car the dreamer drives; "train" covers bus and metro; "rooms" is an apartment or house with many rooms)
time: day, dusk, night
weather: clear, rain, snow, fog, storm
people[].who: ${PEOPLE.join(', ')} (animals are people too)
people[].do: ${DOING.join(', ')}
people[].dead: true when the person has died in waking life
things[].what: ${THINGS.join(', ')}
When the dream names an object that is NOT in that list (for example a sewing machine, a piano, a whale), still add it: set "what" to the nearest list value if that is a fair stand-in, otherwise "new", and add "name" (the object as a plain English singular noun, lowercase, like "sewing machine") and "height" (its usual height in metres). Do not add "name" for objects that are in the list.
event: ${EVENTS.join(', ')} (the main thing that happens in the beat; "walk" when nothing special happens)
color: a CSS hex like "#d8343a", only when the dream names a colour for that person, thing or fire.
Reply with JSON only: {"beats":[{"s":[0,0],"place":"","time":"","weather":"","people":[{"who":"","do":"","dead":false,"color":""}],"things":[{"what":"","color":"","name":"","height":0}],"event":"","fireColor":""}]}`;
  }
  function clean(r, n) {
    if (!r || !Array.isArray(r.beats) || !r.beats.length) return null;
    const pick = (v, list, d) => list.includes(v) ? v : d;
    const hex = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v : null;
    const noun = v => { const x = String(v || '').toLowerCase().trim().replace(/\s+/g, ' '); return /^[a-z][a-z \-']{1,39}$/.test(x) ? x : ''; };
    const beats = r.beats.slice(0, 8).map(b => ({
      s: Array.isArray(b.s) ? [Math.max(0, Math.min(n - 1, b.s[0] | 0)), Math.max(0, Math.min(n - 1, (b.s[1] == null ? b.s[0] : b.s[1]) | 0))] : [0, 0],
      place: pick(b.place, PLACES, 'field'), time: pick(b.time, ['day', 'dusk', 'night'], 'day'), weather: pick(b.weather, ['clear', 'rain', 'snow', 'fog', 'storm'], 'clear'),
      people: (b.people || []).slice(0, 4).filter(p => PEOPLE.includes(p.who)).map(p => ({ who: p.who, do: pick(p.do, DOING, 'stand'), dead: !!p.dead, color: hex(p.color) })),
      things: (b.things || []).slice(0, 6).filter(t => t && (THINGS.includes(t.what) || (t.what === 'new' && noun(t.name)))).map(t => { const o = { what: t.what, color: hex(t.color) }; const nm = noun(t.name); if (nm && nm !== t.what) { o.name = nm; o.height = Math.max(.05, Math.min(12, Number(t.height) || 1)); } else if (t.what === 'new') return null; return o; }).filter(Boolean),
      event: pick(b.event, EVENTS, 'walk'), fireColor: hex(b.fireColor)
    }));
    return { beats, n, src: 'claude' };
  }

  // Ask Claude live, streaming. onProgress({scenes, chars}) fires as Claude writes.
  // Resolves to a clean script, or rejects with {code}: not_granted, rate_limited, bad_answer, ...
  async function ask(sample, text, onProgress) {
    const n = splitSentences(text).length;
    const seen = t => (t.match(/"place"\s*:/g) || []).length;
    const r = await sample(prompt(text), { modelTier: 'default', onText: e => { if (onProgress) onProgress({ scenes: seen(e.text || ''), chars: (e.text || '').length }); } });
    const raw = (r && r.text) || '';
    const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
    let obj = null; try { obj = JSON.parse(raw.slice(a, b + 1)); } catch (e) { /* handled below */ }
    const sc = clean(obj, n);
    if (!sc) throw { code: 'bad_answer' };
    return sc;
  }
  root.DreamScript = { readText, fromMock, prompt, clean, ask, splitSentences, PLACES, PEOPLE, THINGS, EVENTS };
  if (typeof module !== 'undefined') module.exports = root.DreamScript;
})(typeof window !== 'undefined' ? window : globalThis);
