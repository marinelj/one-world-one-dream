// Hand-written dream fragments in 10 languages. The generator mixes them into 1,000 mock dreams,
// and the browser rebuilds each mock dream in the reader's language from the same parts (exact translation).
// Each scene carries the structured fields the Dream composer would produce.
(function (root) {
  const LANGS = ['en', 'zh', 'es', 'fr', 'pt', 'ar', 'hi', 'ja', 'ru', 'sw'];

  const SCENES = {
    falling: { fig: ['myself'], obj: ['mountain', 'sky'], feel: ['fear'], t: {
      en: ['I was standing at the edge of a cliff and the ground just gave way. I fell for a very long time.', 'The stairs turned into air under my feet and I was falling past my old school windows.'],
      zh: ['我站在悬崖边上，脚下的地突然塌了，我一直往下掉，掉了很久很久。', '楼梯突然消失了，我从高楼上掉下去，风声很大。'],
      es: ['Estaba en el borde de un acantilado y el suelo desapareció. Caía y caía sin parar.', 'Me caí desde un edificio muy alto y veía las luces de la ciudad pasar.'],
      fr: ['J\'étais au bord d\'une falaise et le sol a cédé. Je tombais sans fin.'],
      pt: ['Eu estava na beira de um penhasco e o chão sumiu. Fiquei caindo por muito tempo.'],
      ar: ['كنت واقفًا على حافة جرف، ثم انهارت الأرض وسقطت لوقت طويل جدًا.'],
      hi: ['मैं एक पहाड़ की चोटी पर खड़ा था और ज़मीन खिसक गई। मैं बहुत देर तक गिरता रहा।'],
      ja: ['崖の上に立っていたら足元が崩れて、ずっと落ち続けていた。'],
      ru: ['Я стоял на краю обрыва, земля ушла из-под ног, и я долго падал вниз.'],
      sw: ['Nilikuwa nimesimama ukingoni mwa mwamba, ardhi ikaporomoka na nikaanguka kwa muda mrefu.'] } },
    flying: { fig: ['myself'], obj: ['sky', 'moon'], feel: ['joy', 'awe'], t: {
      en: ['I discovered I could fly if I kicked hard enough. I flew over the rooftops of my town at night.', 'I was floating above the clouds, and the whole earth looked like a blue marble.'],
      zh: ['我发现只要用力一跳就能飞起来，我在夜里飞过家乡的屋顶。', '我飘在云上面，整个地球像一颗蓝色的玻璃球。'],
      es: ['Descubrí que podía volar. Volaba sobre los tejados de mi pueblo de noche.', 'Flotaba sobre las nubes y la luna estaba muy cerca.'],
      fr: ['Je pouvais voler au-dessus des toits de ma ville, la nuit, sans aucun effort.'],
      pt: ['Descobri que podia voar e passei voando por cima dos telhados da minha cidade.'],
      ar: ['اكتشفت أنني أستطيع أن أطير، فطرت فوق أسطح مدينتي في الليل.'],
      hi: ['मुझे पता चला कि मैं उड़ सकता हूँ। मैं रात में अपने शहर की छतों के ऊपर उड़ा।'],
      ja: ['強く地面を蹴ると空を飛べることに気づいて、夜の町の屋根の上を飛んだ。'],
      ru: ['Я понял, что могу летать, и летал над крышами родного города ночью.'],
      sw: ['Niligundua kwamba naweza kuruka, nikaruka juu ya mapaa ya mji wetu usiku.'] } },
    teeth: { fig: ['myself'], obj: ['teeth', 'mirror'], feel: ['anxiety', 'shame'], t: {
      en: ['My teeth started crumbling in my mouth like chalk. I kept spitting them into my hands.', 'I looked in the mirror and one by one my teeth fell out.'],
      zh: ['我的牙齿一颗一颗地掉下来，像粉笔一样碎在嘴里。', '我照镜子的时候，牙齿全都松了，一碰就掉。'],
      es: ['Se me caían los dientes uno por uno y los guardaba en la mano.', 'Me miraba al espejo y los dientes se me deshacían como arena.'],
      fr: ['Mes dents tombaient une à une et je les tenais dans ma main.'],
      pt: ['Meus dentes começaram a cair, um por um, e eu tentava segurá-los.'],
      ar: ['كانت أسناني تتساقط واحدة تلو الأخرى وأنا أنظر في المرآة.'],
      hi: ['मेरे दांत एक-एक करके गिर रहे थे और मैं उन्हें हाथ में पकड़ रहा था।'],
      ja: ['歯がぼろぼろと抜けて、手のひらに集めていた。'],
      ru: ['У меня во рту крошились зубы, и я собирал их в ладонь.'],
      sw: ['Meno yangu yalianza kung\'oka moja moja nikayashika mkononi.'] } },
    water: { fig: ['myself'], obj: ['water', 'house'], feel: ['calm', 'awe'], t: {
      en: ['The river by my grandmother\'s house was perfectly clear and I could see fish of every color.', 'Water was slowly rising inside my house, and strangely I was not afraid.'],
      zh: ['外婆家门口的河水特别清，我能看见各种颜色的鱼。', '水慢慢涨满了我的房子，可我一点也不害怕。'],
      es: ['El río junto a la casa de mi abuela era transparente y veía peces de colores.', 'El agua subía dentro de mi casa y yo no tenía miedo.'],
      fr: ['L\'eau montait doucement dans la maison, claire comme du verre.'],
      pt: ['O rio perto da casa da minha avó estava tão limpo que eu via os peixes.'],
      ar: ['كان ماء النهر صافيًا جدًا، ورأيت أسماكًا بكل الألوان.'],
      hi: ['नदी का पानी बिल्कुल साफ था और मैं उसमें रंग-बिरंगी मछलियाँ देख सकता था।'],
      ja: ['祖母の家の前の川がとても澄んでいて、色とりどりの魚が見えた。'],
      ru: ['Вода в реке у бабушкиного дома была прозрачной, и я видел разноцветных рыб.'],
      sw: ['Maji ya mto karibu na nyumba ya bibi yangu yalikuwa safi sana, niliona samaki wa rangi nyingi.'] } },
    ocean: { fig: ['myself', 'crowd'], obj: ['ocean'], feel: ['fear', 'awe'], t: {
      en: ['A huge wave rose from the sea, taller than any building, and everyone on the beach just watched.', 'I was swimming in a dark ocean and something enormous moved below me.'],
      zh: ['海上涌起一个巨浪，比楼还高，海滩上的人都呆呆地看着。', '我在黑色的大海里游泳，下面有很大的东西在动。'],
      es: ['Una ola gigante se levantó del mar y todos en la playa se quedaron mirando.', 'Nadaba en un mar oscuro y algo enorme se movía debajo de mí.'],
      fr: ['Une vague immense se levait sur la mer et personne ne courait.'],
      pt: ['Uma onda gigante subiu do mar e todo mundo na praia ficou parado olhando.'],
      ar: ['ارتفعت موجة ضخمة من البحر، أعلى من كل المباني، والناس على الشاطئ يتفرجون.'],
      hi: ['समुद्र से एक बहुत बड़ी लहर उठी और किनारे पर सब लोग बस देखते रहे।'],
      ja: ['海からビルより高い大波が来て、浜辺の人たちはただ見ていた。'],
      ru: ['Из моря поднялась огромная волна, выше любого дома, а люди на пляже просто смотрели.'],
      sw: ['Wimbi kubwa lilitoka baharini, refu kuliko jengo lolote, na watu wote ufukweni walitazama tu.'] } },
    snake: { fig: ['animal'], obj: ['snake', 'bed'], feel: ['fear', 'confusion'], t: {
      en: ['A golden snake was coiled on my bed. It looked at me calmly and did not bite.', 'Snakes were coming out of the walls of my kitchen.'],
      zh: ['一条金色的蛇盘在我的床上，静静地看着我，没有咬我。', '一条大白蛇钻进了我的怀里。'],
      es: ['Una serpiente dorada estaba enrollada en mi cama y me miraba tranquila.', 'Salían culebras de las paredes de la cocina.'],
      fr: ['Un serpent doré dormait sur mon lit et me regardait sans bouger.'],
      pt: ['Uma cobra dourada estava enrolada na minha cama, olhando para mim.'],
      ar: ['كان ثعبان ذهبي ملتفًا على سريري، ينظر إليّ بهدوء ولم يلدغني.'],
      hi: ['एक सुनहरा साँप मेरे बिस्तर पर कुंडली मारे बैठा था और मुझे शांति से देख रहा था।'],
      ja: ['金色のヘビがベッドの上で丸くなって、静かにこちらを見ていた。'],
      ru: ['На моей кровати свернулась золотая змея и спокойно смотрела на меня.'],
      sw: ['Nyoka wa dhahabu alikuwa amejikunja kitandani kwangu akinitazama kwa utulivu.'] } },
    chase: { fig: ['stranger', 'shadow figure'], obj: ['forest'], feel: ['fear', 'anxiety'], t: {
      en: ['Someone without a face was chasing me through a forest and my legs moved so slowly.', 'I was being chased through endless corridors and every door I tried was locked.'],
      zh: ['一个看不清脸的人在森林里追我，我的腿怎么也跑不快。', '有人一直在追我，我跑过很多走廊，每扇门都锁着。'],
      es: ['Alguien sin cara me perseguía por un bosque y mis piernas no corrían.', 'Me perseguían por pasillos sin fin y todas las puertas estaban cerradas.'],
      fr: ['Quelqu\'un sans visage me poursuivait dans une forêt et je courais au ralenti.'],
      pt: ['Alguém sem rosto estava me perseguindo numa floresta e minhas pernas não obedeciam.'],
      ar: ['كان شخص بلا وجه يطاردني في غابة، وكانت ساقاي بطيئتين جدًا.'],
      hi: ['एक बिना चेहरे वाला आदमी जंगल में मेरा पीछा कर रहा था और मेरे पैर बहुत धीरे चल रहे थे।'],
      ja: ['顔のない誰かに森の中で追いかけられて、足がうまく動かなかった。'],
      ru: ['Кто-то без лица гнался за мной по лесу, а ноги двигались очень медленно.'],
      sw: ['Mtu asiye na uso alikuwa ananifukuza msituni na miguu yangu ilikuwa mizito.'] } },
    deceased: { fig: ['deceased relative'], obj: ['house', 'door'], feel: ['love', 'longing'], t: {
      en: ['My late grandmother was cooking in her old kitchen. She told me not to worry and touched my face.', 'My father, who died last year, was waiting at the door and smiling.'],
      zh: ['已故的奶奶在老房子的厨房里做饭，她让我别担心，还摸了摸我的脸。', '去世的爸爸站在门口对我笑，什么也没说。'],
      es: ['Mi abuela, que murió hace años, cocinaba en su cocina y me dijo que no me preocupara.', 'Mi padre difunto me esperaba en la puerta, sonriendo.'],
      fr: ['Ma grand-mère décédée cuisinait chez elle et m\'a dit de ne pas m\'inquiéter.'],
      pt: ['Minha avó falecida estava cozinhando e me disse para não me preocupar.'],
      ar: ['كانت جدتي المتوفاة تطبخ في مطبخها القديم، وقالت لي لا تقلق ولمست وجهي.'],
      hi: ['मेरी स्वर्गीय दादी अपनी पुरानी रसोई में खाना बना रही थीं। उन्होंने कहा चिंता मत करो।'],
      ja: ['亡くなった祖母が昔の台所で料理をしていて、「心配しないで」と言ってくれた。'],
      ru: ['Моя покойная бабушка готовила на своей старой кухне и сказала мне не волноваться.'],
      sw: ['Marehemu bibi yangu alikuwa akipika jikoni kwake, akaniambia nisiwe na wasiwasi.'] } },
    exam: { fig: ['teacher', 'myself'], obj: ['exam paper', 'school'], feel: ['anxiety', 'shame'], t: {
      en: ['I was back in school for a math exam I had never studied for. The paper was in a language I could not read.', 'I was late for my final exam and could not find the classroom.'],
      zh: ['我又回到学校考数学，可是一点都没复习，试卷上的字我一个也看不懂。', '高考要迟到了，我怎么也找不到考场。'],
      es: ['Volvía al colegio para un examen de matemáticas que no había estudiado.', 'Llegaba tarde al examen final y no encontraba el aula.'],
      fr: ['Je repassais le bac sans avoir rien révisé, et la feuille d\'examen était blanche.'],
      pt: ['Eu estava de volta à escola fazendo uma prova que não tinha estudado.'],
      ar: ['عدت إلى المدرسة لامتحان رياضيات لم أدرس له، والأسئلة بلغة لا أفهمها.'],
      hi: ['मैं फिर से स्कूल में गणित की परीक्षा दे रहा था और मैंने कुछ भी नहीं पढ़ा था।'],
      ja: ['学校に戻って数学の試験を受けていたが、全く勉強していなかった。'],
      ru: ['Я снова сдавал экзамен по математике в школе и ничего не учил.'],
      sw: ['Nilirudi shuleni kufanya mtihani wa hesabu ambao sikuwa nimeusoma kabisa.'] } },
    naked: { fig: ['crowd', 'myself'], obj: ['train'], feel: ['shame', 'confusion'], t: {
      en: ['I realised I was naked on a crowded train. Nobody seemed to notice except me.'],
      zh: ['我突然发现自己没穿衣服站在拥挤的地铁里，可是好像没人注意。'],
      es: ['Me di cuenta de que estaba desnudo en un tren lleno de gente y nadie lo notaba.'],
      fr: ['J\'étais nu dans un train bondé et personne ne le remarquait.'],
      pt: ['Percebi que estava pelado num trem lotado e ninguém percebia.'],
      ar: ['أدركت أنني عاري في قطار مزدحم، ولم يلاحظ أحد غيري.'],
      hi: ['मुझे एहसास हुआ कि मैं भीड़ भरी ट्रेन में नग्न था और किसी ने ध्यान नहीं दिया।'],
      ja: ['満員電車で自分が裸だと気づいたが、誰も気にしていなかった。'],
      ru: ['Я понял, что стою голый в переполненном поезде, но никто не замечал.'],
      sw: ['Niligundua niko uchi ndani ya treni iliyojaa watu, lakini hakuna aliyegundua.'] } },
    house: { fig: ['myself'], obj: ['house', 'door', 'stairs'], feel: ['awe', 'confusion'], t: {
      en: ['I found a hidden door in my apartment that opened onto many rooms I had never seen, full of old furniture.', 'My childhood house had a staircase going down to a basement with a warm light.'],
      zh: ['我在家里发现一扇暗门，后面有好多从没见过的房间，摆满了旧家具。', '小时候住的老房子里有一道楼梯通向地下室，下面有温暖的光。'],
      es: ['Encontré una puerta escondida en mi piso que daba a muchas habitaciones desconocidas.', 'La casa de mi infancia tenía una escalera que bajaba a un sótano iluminado.'],
      fr: ['J\'ai trouvé une porte cachée chez moi, qui ouvrait sur des chambres que je ne connaissais pas.'],
      pt: ['Encontrei uma porta escondida na minha casa que dava para vários quartos que eu nunca tinha visto.'],
      ar: ['وجدت بابًا مخفيًا في بيتي يفتح على غرف كثيرة لم أرها من قبل.'],
      hi: ['मुझे अपने घर में एक छुपा दरवाज़ा मिला जो कई अनदेखे कमरों में खुलता था।'],
      ja: ['家の中に隠し扉を見つけて、その先に知らない部屋がたくさんあった。'],
      ru: ['Я нашёл в квартире потайную дверь, за ней было много незнакомых комнат.'],
      sw: ['Niligundua mlango uliofichwa nyumbani kwangu, ukifungua vyumba vingi ambavyo sijawahi kuviona.'] } },
    baby: { fig: ['baby', 'myself'], obj: ['flower'], feel: ['love', 'anxiety'], t: {
      en: ['Someone handed me a tiny baby wrapped in flowers. I kept forgetting where I put it down.', 'I gave birth to a baby who could already speak and told me its name.'],
      zh: ['有人把一个包在花里的小婴儿交给我，我老是忘了把它放在哪里。', '我生了一个宝宝，他一出生就会说话，告诉我他的名字。'],
      es: ['Alguien me dio un bebé muy pequeño envuelto en flores y yo olvidaba dónde lo dejaba.'],
      fr: ['On m\'a confié un tout petit bébé et j\'oubliais sans cesse où je l\'avais posé.'],
      pt: ['Alguém me entregou um bebê minúsculo e eu esquecia onde tinha deixado.'],
      ar: ['أعطاني أحدهم طفلًا رضيعًا صغيرًا ملفوفًا بالزهور، وكنت أنسى أين وضعته.'],
      hi: ['किसी ने मुझे फूलों में लिपटा एक छोटा बच्चा दिया और मैं बार-बार भूल जाता था कि उसे कहाँ रखा।'],
      ja: ['花に包まれた小さな赤ちゃんを渡されたが、どこに置いたかすぐ忘れてしまう。'],
      ru: ['Мне дали крошечного младенца в цветах, и я всё время забывал, куда его положил.'],
      sw: ['Mtu alinipa mtoto mchanga aliyefunikwa kwa maua, na nilikuwa nasahau nilipomweka.'] } },
    fire: { fig: ['crowd'], obj: ['fire', 'house'], feel: ['fear', 'awe'], t: {
      en: ['The whole street was on fire but the flames were cold and blue, and people walked through them.', 'My house was burning and I was trying to save my books.'],
      zh: ['整条街都着火了，可是火是蓝色的，冰冰凉凉的，大家从火里走过去。', '我家着火了，我拼命抢救我的书。'],
      es: ['Toda la calle ardía, pero el fuego era azul y frío y la gente caminaba entre las llamas.'],
      fr: ['Toute la rue brûlait, mais le feu était bleu et froid.'],
      pt: ['A rua inteira pegava fogo, mas as chamas eram azuis e frias.'],
      ar: ['كان الشارع كله يحترق، لكن النار كانت زرقاء وباردة والناس يمشون فيها.'],
      hi: ['पूरी गली में आग लगी थी लेकिन आग नीली और ठंडी थी, लोग उसमें से चल रहे थे।'],
      ja: ['通り全体が燃えていたが、炎は青くて冷たく、人々はその中を歩いていた。'],
      ru: ['Вся улица горела, но огонь был синим и холодным, и люди шли сквозь него.'],
      sw: ['Mtaa mzima ulikuwa unawaka moto, lakini moto ulikuwa wa bluu na baridi.'] } },
    lost: { fig: ['myself', 'stranger'], obj: ['phone', 'key'], feel: ['anxiety', 'confusion'], t: {
      en: ['I was lost in a city I knew, but all the streets had changed and my phone had no map.', 'I could not find my way home and my keys did not fit any door.'],
      zh: ['我在熟悉的城市里迷路了，街道全变了，手机也没有信号。', '我找不到回家的路，钥匙哪个门都打不开。'],
      es: ['Estaba perdido en mi propia ciudad, todas las calles habían cambiado.', 'No encontraba el camino a casa y mi llave no abría ninguna puerta.'],
      fr: ['J\'étais perdu dans ma propre ville, toutes les rues avaient changé.'],
      pt: ['Eu estava perdido na minha própria cidade e o celular não funcionava.'],
      ar: ['تهت في مدينتي، كل الشوارع تغيرت وهاتفي بلا خريطة.'],
      hi: ['मैं अपने ही शहर में खो गया था, सारी गलियाँ बदल गई थीं।'],
      ja: ['よく知っている街で迷子になった。道がすべて変わっていて、携帯も使えなかった。'],
      ru: ['Я заблудился в своём городе, все улицы изменились, а телефон не работал.'],
      sw: ['Nilipotea katika mji wangu mwenyewe, mitaa yote ilikuwa imebadilika.'] } },
    vehicle: { fig: ['myself'], obj: ['car', 'bridge'], feel: ['fear', 'anxiety'], t: {
      en: ['I was driving down a hill and the brakes stopped working. The car went faster and faster toward a bridge.', 'I kept missing the last train home; the doors closed every time I reached them.'],
      zh: ['我开车下坡，刹车突然失灵，车越开越快，冲向一座桥。', '我一直赶不上最后一班火车，每次跑到门口门就关了。'],
      es: ['Bajaba una cuesta en coche y los frenos no funcionaban.', 'Perdía el último tren una y otra vez.'],
      fr: ['Je conduisais dans une descente et les freins ne répondaient plus.'],
      pt: ['Eu dirigia numa descida e o freio parou de funcionar.'],
      ar: ['كنت أقود السيارة في منحدر وتعطلت الفرامل، والسيارة تسرع نحو جسر.'],
      hi: ['मैं ढलान पर गाड़ी चला रहा था और ब्रेक ने काम करना बंद कर दिया।'],
      ja: ['坂道で車を運転していたらブレーキが効かなくなり、橋に向かって加速した。'],
      ru: ['Я ехал на машине с горы, и тормоза перестали работать.'],
      sw: ['Nilikuwa naendesha gari kwenye mteremko na breki zikakataa kufanya kazi.'] } },
    door: { fig: ['stranger'], obj: ['door', 'key'], feel: ['longing', 'confusion'], t: {
      en: ['There was a red door standing alone in a field. I had the key but I was afraid to open it.'],
      zh: ['田野中间立着一扇红色的门，我手里有钥匙，却不敢打开。'],
      es: ['Había una puerta roja sola en medio de un campo. Tenía la llave pero no me atrevía a abrirla.'],
      fr: ['Une porte rouge se dressait seule au milieu d\'un champ. J\'avais la clé.'],
      pt: ['Havia uma porta vermelha sozinha no meio de um campo, e eu tinha a chave.'],
      ar: ['كان هناك باب أحمر وحده في حقل، ومعي المفتاح لكني خفت أن أفتحه.'],
      hi: ['एक खेत में अकेला लाल दरवाज़ा खड़ा था। मेरे पास चाबी थी पर मैं डर रहा था।'],
      ja: ['野原に赤いドアがひとつだけ立っていた。鍵は持っていたが、開けるのが怖かった。'],
      ru: ['Посреди поля стояла одна красная дверь. У меня был ключ, но я боялся открыть.'],
      sw: ['Kulikuwa na mlango mwekundu peke yake shambani. Nilikuwa na ufunguo lakini niliogopa kuufungua.'] } },
    mirror: { fig: ['myself', 'shadow figure'], obj: ['mirror'], feel: ['fear', 'confusion'], t: {
      en: ['My reflection in the mirror smiled a second after I did.'],
      zh: ['镜子里的我比我晚一秒才笑。'],
      es: ['Mi reflejo en el espejo sonreía un segundo después que yo.'],
      fr: ['Mon reflet dans le miroir souriait une seconde après moi.'],
      pt: ['Meu reflexo no espelho sorria um segundo depois de mim.'],
      ar: ['كانت صورتي في المرآة تبتسم بعدي بثانية.'],
      hi: ['आईने में मेरा प्रतिबिंब मुझसे एक सेकंड बाद मुस्कुराया।'],
      ja: ['鏡の中の自分が、一秒遅れて笑った。'],
      ru: ['Моё отражение в зеркале улыбалось на секунду позже меня.'],
      sw: ['Picha yangu kwenye kioo ilitabasamu sekunde moja baada yangu.'] } }
  };

  const OPEN = {
    en: ['Last night I had this dream.', 'I dream this often.', 'Strange one tonight.', ''],
    zh: ['昨晚做了一个梦。', '我经常做这个梦。', '今天凌晨的梦，很奇怪。', ''],
    es: ['Anoche soñé esto.', 'Tengo este sueño a menudo.', 'Sueño raro de esta noche.', ''],
    fr: ['Cette nuit, j\'ai rêvé ceci.', 'Je fais souvent ce rêve.', 'Rêve étrange ce matin.', ''],
    pt: ['Ontem à noite sonhei isso.', 'Tenho esse sonho sempre.', 'Sonho estranho hoje.', ''],
    ar: ['حلمت الليلة الماضية بهذا.', 'أرى هذا الحلم كثيرًا.', 'حلم غريب الليلة.', ''],
    hi: ['कल रात मैंने यह सपना देखा।', 'मुझे यह सपना अक्सर आता है।', 'आज रात एक अजीब सपना।', ''],
    ja: ['昨夜こんな夢を見た。', 'この夢をよく見る。', '今朝の不思議な夢。', ''],
    ru: ['Сегодня ночью мне приснилось вот что.', 'Мне часто снится этот сон.', 'Странный сон сегодня.', ''],
    sw: ['Usiku wa jana niliota ndoto hii.', 'Huota ndoto hii mara nyingi.', 'Ndoto ya ajabu leo usiku.', '']
  };

  const THEN = { en: 'Then', zh: '然后', es: 'Luego', fr: 'Puis', pt: 'Depois', ar: 'ثم', hi: 'फिर', ja: 'それから', ru: 'Потом', sw: 'Kisha' };

  const END = {
    fear: { en: 'I woke up with my heart racing.', zh: '我吓醒了，心跳得很快。', es: 'Me desperté con el corazón acelerado.', fr: 'Je me suis réveillé le cœur battant.', pt: 'Acordei com o coração acelerado.', ar: 'استيقظت وقلبي يدق بسرعة.', hi: 'मैं डर कर जाग गया, दिल तेज़ धड़क रहा था।', ja: '心臓がドキドキして目が覚めた。', ru: 'Я проснулся с колотящимся сердцем.', sw: 'Niliamka moyo ukipiga kwa kasi.' },
    calm: { en: 'I woke up feeling very peaceful.', zh: '醒来的时候心里很平静。', es: 'Me desperté muy tranquilo.', fr: 'Je me suis réveillé apaisé.', pt: 'Acordei muito em paz.', ar: 'استيقظت وأنا أشعر بسلام كبير.', hi: 'जागने पर मुझे बहुत शांति महसूस हुई।', ja: 'とても穏やかな気持ちで目が覚めた。', ru: 'Я проснулся очень спокойным.', sw: 'Niliamka nikiwa na amani sana.' },
    joy: { en: 'It was the happiest I have felt in weeks.', zh: '那是我这几周最开心的时候。', es: 'Fue lo más feliz que me he sentido en semanas.', fr: 'Je ne m\'étais pas senti aussi heureux depuis longtemps.', pt: 'Fazia semanas que eu não me sentia tão feliz.', ar: 'كانت أسعد لحظة منذ أسابيع.', hi: 'हफ्तों में इतनी खुशी नहीं मिली थी।', ja: 'ここ何週間かで一番幸せな気分だった。', ru: 'Я давно не чувствовал себя таким счастливым.', sw: 'Ilikuwa furaha kubwa kuliko wiki nyingi zilizopita.' },
    awe: { en: 'Everything felt enormous and beautiful.', zh: '一切都很宏大，很美。', es: 'Todo era enorme y hermoso.', fr: 'Tout était immense et beau.', pt: 'Tudo parecia enorme e lindo.', ar: 'كان كل شيء عظيمًا وجميلًا.', hi: 'सब कुछ बहुत विशाल और सुंदर लग रहा था।', ja: 'すべてが大きくて美しかった。', ru: 'Всё было огромным и прекрасным.', sw: 'Kila kitu kilikuwa kikubwa na kizuri.' },
    anxiety: { en: 'I felt uneasy all morning.', zh: '一上午都觉得心里不踏实。', es: 'Estuve inquieto toda la mañana.', fr: 'J\'ai été mal à l\'aise toute la matinée.', pt: 'Fiquei inquieto a manhã toda.', ar: 'بقيت قلقًا طوال الصباح.', hi: 'पूरी सुबह बेचैनी रही।', ja: '午前中ずっと落ち着かなかった。', ru: 'Всё утро мне было тревожно.', sw: 'Nilikuwa na wasiwasi asubuhi nzima.' },
    sadness: { en: 'I woke up crying.', zh: '我是哭着醒来的。', es: 'Me desperté llorando.', fr: 'Je me suis réveillé en pleurant.', pt: 'Acordei chorando.', ar: 'استيقظت وأنا أبكي.', hi: 'मैं रोते हुए जागा।', ja: '泣きながら目が覚めた。', ru: 'Я проснулся в слезах.', sw: 'Niliamka nikilia.' },
    confusion: { en: 'I still do not understand what it meant.', zh: '到现在也不明白是什么意思。', es: 'Todavía no entiendo qué significa.', fr: 'Je ne comprends toujours pas ce que ça veut dire.', pt: 'Ainda não entendo o que significa.', ar: 'ما زلت لا أفهم معناه.', hi: 'अभी तक समझ नहीं आया इसका क्या मतलब था।', ja: '何を意味するのか、まだわからない。', ru: 'До сих пор не понимаю, что это значило.', sw: 'Bado sielewi ilimaanisha nini.' },
    love: { en: 'I could feel how much I was loved.', zh: '我能感觉到自己被深深地爱着。', es: 'Sentí cuánto me querían.', fr: 'Je sentais combien j\'étais aimé.', pt: 'Senti o quanto eu era amado.', ar: 'شعرت بكم أنا محبوب.', hi: 'मुझे महसूस हुआ कि मुझसे कितना प्यार किया जाता है।', ja: 'どれほど愛されているかを感じた。', ru: 'Я чувствовал, как сильно меня любят.', sw: 'Nilihisi jinsi ninavyopendwa.' },
    shame: { en: 'I felt embarrassed even after waking up.', zh: '醒了以后还觉得很丢脸。', es: 'Me sentí avergonzado incluso al despertar.', fr: 'J\'avais encore honte au réveil.', pt: 'Fiquei com vergonha mesmo depois de acordar.', ar: 'شعرت بالخجل حتى بعد أن استيقظت.', hi: 'जागने के बाद भी शर्म आ रही थी।', ja: '起きてからも恥ずかしかった。', ru: 'Мне было стыдно даже после пробуждения.', sw: 'Nilihisi aibu hata baada ya kuamka.' },
    longing: { en: 'I wanted to go back to sleep and stay there.', zh: '我真想再睡回去，留在那里。', es: 'Quería volver a dormirme y quedarme allí.', fr: 'J\'avais envie de me rendormir pour y rester.', pt: 'Eu queria voltar a dormir e ficar lá.', ar: 'تمنيت أن أعود للنوم وأبقى هناك.', hi: 'मन था कि फिर से सो जाऊँ और वहीं रहूँ।', ja: 'もう一度眠って、あそこに戻りたかった。', ru: 'Хотелось снова уснуть и остаться там.', sw: 'Nilitamani kurudi usingizini na kubaki huko.' }
  };

  const RECUR = { en: 'This is the {n}th time I have had this dream.', zh: '这个梦我已经做了{n}次了。', es: 'Es la vez número {n} que tengo este sueño.', fr: 'C\'est la {n}e fois que je fais ce rêve.', pt: 'É a {n}ª vez que tenho esse sonho.', ar: 'هذه المرة رقم {n} التي أرى فيها هذا الحلم.', hi: 'यह {n}वीं बार है जब मैंने यह सपना देखा।', ja: 'この夢を見るのは{n}回目だ。', ru: 'Этот сон снится мне уже {n}-й раз.', sw: 'Hii ni mara ya {n} kuota ndoto hii.' };

  const SIGNAL_TEXT = {
    paralysis: { en: 'When I woke up I could not move, and I felt someone standing by the bed.', zh: '醒来时身体动不了，感觉床边站着一个人。', es: 'Al despertar no podía moverme y sentía a alguien junto a la cama.', fr: 'Au réveil je ne pouvais plus bouger, et je sentais une présence.', pt: 'Ao acordar eu não conseguia me mexer e senti alguém perto da cama.', ar: 'عندما استيقظت لم أستطع الحركة، وشعرت بأحد بجانب السرير.', hi: 'जागने पर मैं हिल नहीं पा रहा था और लगा कोई बिस्तर के पास खड़ा है।', ja: '目が覚めても体が動かず、ベッドの横に誰かがいる気がした。', ru: 'Проснувшись, я не мог пошевелиться и чувствовал, что кто-то стоит рядом.', sw: 'Nilipoamka sikuweza kusogea, na nilihisi mtu amesimama kando ya kitanda.' },
    breath: { en: 'I woke up gasping for air.', zh: '我喘不过气来，憋醒了。', es: 'Me desperté sin aire.', fr: 'Je me suis réveillé à bout de souffle.', pt: 'Acordei sem ar.', ar: 'استيقظت وأنا ألهث.', hi: 'मैं हांफते हुए जागा।', ja: '息ができなくて目が覚めた。', ru: 'Я проснулся, задыхаясь.', sw: 'Niliamka nikitweta.' },
    sweat: { en: 'My sheets were soaked with sweat.', zh: '醒来的时候全身都是汗。', es: 'Las sábanas estaban empapadas de sudor.', fr: 'Mes draps étaient trempés de sueur.', pt: 'O lençol estava encharcado de suor.', ar: 'كانت ملاءاتي مبللة بالعرق.', hi: 'मेरी चादर पसीने से भीगी थी।', ja: 'シーツが汗でびっしょりだった。', ru: 'Простыни были мокрыми от пота.', sw: 'Shuka zangu zililowa jasho.' },
    enact: { en: 'My partner says I was shouting and kicking.', zh: '家人说我睡着时又喊又踢。', es: 'Mi pareja dice que gritaba y pataleaba.', fr: 'Mon conjoint dit que je criais et donnais des coups.', pt: 'Minha esposa diz que eu gritava e chutava.', ar: 'يقول شريكي إنني كنت أصرخ وأركل.', hi: 'घरवालों ने बताया कि मैं नींद में चिल्ला रहा था और लात मार रहा था।', ja: '家族によると、寝ながら叫んで蹴っていたらしい。', ru: 'Жена говорит, что я кричал и пинался во сне.', sw: 'Mwenzangu anasema nilikuwa napiga kelele na kupiga mateke.' },
    jerk: { en: 'My whole body jerked and I woke up.', zh: '身体猛地一抖就醒了。', es: 'Todo mi cuerpo dio un salto y me desperté.', fr: 'Tout mon corps a sursauté et je me suis réveillé.', pt: 'Meu corpo deu um pulo e acordei.', ar: 'ارتعش جسمي كله فاستيقظت.', hi: 'पूरा शरीर झटके से हिला और मैं जाग गया।', ja: '体がビクッとして目が覚めた。', ru: 'Всё тело дёрнулось, и я проснулся.', sw: 'Mwili wangu wote ulishtuka nikaamka.' },
    jaw: { en: 'My jaw was sore in the morning.', zh: '早上起来下巴很酸。', es: 'Por la mañana me dolía la mandíbula.', fr: 'J\'avais mal à la mâchoire le matin.', pt: 'De manhã meu maxilar doía.', ar: 'كان فكي يؤلمني في الصباح.', hi: 'सुबह मेरा जबड़ा दर्द कर रहा था।', ja: '朝、あごが痛かった。', ru: 'Утром болела челюсть.', sw: 'Taya langu liliuma asubuhi.' },
    toilet: { en: 'I woke up and really needed the toilet.', zh: '醒来特别想上厕所。', es: 'Me desperté con muchas ganas de ir al baño.', fr: 'Je me suis réveillé avec une envie pressante.', pt: 'Acordei precisando muito ir ao banheiro.', ar: 'استيقظت وأنا بحاجة ماسة إلى الحمام.', hi: 'जागा तो बहुत तेज़ बाथरूम जाना था।', ja: '起きたらトイレに行きたくてたまらなかった。', ru: 'Я проснулся, очень хотелось в туалет.', sw: 'Niliamka nikihitaji sana kwenda chooni.' }
  };

  const LANG_NAMES = { en: 'English', zh: '中文', es: 'Español', fr: 'Français', pt: 'Português', ar: 'العربية', hi: 'हिन्दी', ja: '日本語', ru: 'Русский', sw: 'Kiswahili' };
  const CJK = l => l === 'zh' || l === 'ja';
  // parts: { style, open, s: [sym1, sym2?], sig: [...], end, recur }
  function assemble(p, lang) {
    if (!SCENES[p.s[0]].t[lang]) return null;
    const sep = CJK(lang) ? '' : ' ';
    const frag = p.style === 'fragments' && !CJK(lang) && lang !== 'ar';
    const parts = [];
    if (p.open >= 0) parts.push(OPEN[lang][Math.min(p.open, OPEN[lang].length - 1)]);
    parts.push(SCENES[p.s[0]].t[lang][0]);
    if (p.s[1]) {
      const t2 = SCENES[p.s[1]].t[lang][0];
      if (frag || CJK(lang) || lang === 'ar') parts.push(frag ? t2 : THEN[lang] + (CJK(lang) ? '，' : ' ') + t2);
      else parts.push(THEN[lang] + ', ' + (/^(I |I')/.test(t2) ? t2 : t2[0].toLowerCase() + t2.slice(1)));
    }
    for (const g of p.sig || []) parts.push(SIGNAL_TEXT[g][lang]);
    if (p.end) parts.push(END[p.end][lang]);
    if (p.recur) parts.push(RECUR[lang].replace('{n}', p.recur));
    const ps = parts.filter(Boolean);
    return frag ? ps.map(x => x.replace(/\.$/, '')).join('... ') + '.' : ps.join(sep);
  }
  root.PHRASES = { LANGS, LANG_NAMES, SCENES, OPEN, THEN, END, RECUR, SIGNAL_TEXT, assemble };
  if (typeof module !== 'undefined') module.exports = root.PHRASES;
})(typeof window !== 'undefined' ? window : globalThis);
