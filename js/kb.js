// Knowledge base for One World, One Dream.
// Symbols, composer vocab, cultural perspectives and health notes.
// Interpretations are cultural perspectives, not predictions. Health notes are general information, not medical advice.
(function (root) {
  const COLORS = [
    { id: 'indigo', hex: '#6c7cff', name: 'Indigo night' },
    { id: 'teal', hex: '#3fd5c8', name: 'Deep water' },
    { id: 'gold', hex: '#ffcf5a', name: 'Golden light' },
    { id: 'rose', hex: '#ff7eb6', name: 'Rose' },
    { id: 'crimson', hex: '#ff5a5a', name: 'Red alarm' },
    { id: 'violet', hex: '#b48cff', name: 'Violet haze' },
    { id: 'green', hex: '#7ee081', name: 'Forest' },
    { id: 'silver', hex: '#cfd8ff', name: 'Silver mist' },
    { id: 'ink', hex: '#8a8fa8', name: 'Grey ink' },
    { id: 'orange', hex: '#ff9a4d', name: 'Ember' }
  ];

  const FIGURES = ['myself', 'stranger', 'mother', 'father', 'child', 'partner', 'friend', 'ex', 'deceased relative', 'animal', 'shadow figure', 'crowd', 'teacher', 'baby', 'old woman', 'old man'];
  const OBJECTS = ['water', 'ocean', 'door', 'teeth', 'stairs', 'house', 'car', 'train', 'snake', 'fire', 'mirror', 'bridge', 'phone', 'money', 'exam paper', 'key', 'forest', 'sky', 'school', 'elevator', 'mountain', 'moon', 'flower', 'bed'];
  const FEELINGS = ['fear', 'calm', 'awe', 'confusion', 'joy', 'sadness', 'shame', 'anxiety', 'love', 'anger', 'longing', 'relief'];
  const WEATHER = ['clear', 'fog', 'rain', 'storm', 'snow', 'night', 'golden light', 'twilight'];
  const SIGNALS = [
    { id: 'recurring', label: 'This dream repeats' },
    { id: 'sweat', label: 'I woke up sweating or hot' },
    { id: 'paralysis', label: 'I woke but could not move' },
    { id: 'breath', label: 'I felt I could not breathe' },
    { id: 'enact', label: 'I kicked, punched or shouted in my sleep' },
    { id: 'jerk', label: 'I jerked awake while falling' },
    { id: 'jaw', label: 'My jaw or teeth hurt on waking' },
    { id: 'toilet', label: 'I woke up needing the toilet' }
  ];

  // Symbol keywords across languages, used for auto-tagging free text.
  // The dream's tone is its tag. It also sets the look of its dream walk (0 = sunny, 1 = eerie).
  const TONES = [
    { id: 'sunny', name: 'Sunny', hint: 'bright, warm, light', v: 0, hex: '#ffd36b' },
    { id: 'dusk', name: 'Dusk', hint: 'soft, dreamy, a little sad', v: 1 / 3, hex: '#ff9a6c' },
    { id: 'uncanny', name: 'Uncanny', hint: 'grey and strange, something is wrong', v: 2 / 3, hex: '#c8e06a' },
    { id: 'eerie', name: 'Eerie', hint: 'dark and scary, a nightmare', v: 1, hex: '#ff3a3a' }
  ];
  const AGES = ['Under 18', '18-24', '25-34', '35-44', '45-54', '55-64', '65+'];
  const GENDERS = ['Woman', 'Man', 'Non-binary', 'Prefer not to say'];
  const JOBS = ['Student', 'Office worker', 'Healthcare', 'Teacher or education', 'Tech', 'Arts and creative', 'Service and retail', 'Trades and manual work', 'Farmer', 'Homemaker or carer', 'Business owner', 'Retired', 'Looking for work', 'Other'];

  const SYMBOLS = [
    { id: 'falling', name: 'Falling', kw: ['fall', 'falling', 'fell', 'drop', 'cliff', '掉', '坠', '摔', 'caer', 'caía', 'caí', 'tomber', 'tombais', 'cair', 'caindo', '落ち', 'سقط', 'أسقط', 'गिर', 'падал', 'пада', 'fallen', 'nikianguka', '떨어'],
      interp: {
        zhougong: 'Popular 周公解梦 books often read falling as a warning about losing status or footing at work, and advise caution.',
        islamic: 'In the Ibn Sirin tradition, falling from a high place can mean a change from a better state to a worse one, or a fall in rank.',
        jung: 'Jung saw falling as compensation: a sign that the dreamer is "too high" (overconfident or detached) and needs grounding.',
        freud: 'Freud linked falling to giving in to temptation, and to childhood memories of being swung and caught.',
        folk: 'Many folk traditions say you must wake before you land. This is a myth: many people land in dreams and wake up fine.',
        science: 'Falling often comes with a hypnic jerk, a normal muscle twitch as you fall asleep. It is more common with stress, caffeine and lack of sleep.'
      } },
    { id: 'flying', name: 'Flying', kw: ['fly', 'flying', 'flew', 'float', '飞', 'volar', 'volaba', 'voler', 'volais', 'voar', 'voando', '飛', 'طير', 'أطير', 'उड़', 'летал', 'лета', 'fliegen', 'kuruka', '날'],
      interp: {
        zhougong: 'Popular 周公 readings treat flying high as a sign of rising fortune or promotion.',
        islamic: 'Ibn Sirin linked flying to travel, or to rising in rank, depending on where and how high one flies.',
        jung: 'Jung read flying as freedom and spiritual longing, or as "inflation" when the ego floats away from reality.',
        freud: 'Freud connected flying dreams to sexual desire and to childhood games of being lifted and swung.',
        folk: 'In many shamanic traditions, flying dreams are described as the soul travelling out of the body.',
        science: 'Flying is common in lucid dreams. Some researchers link it to signals from the balance (vestibular) system during REM sleep.'
      } },
    { id: 'teeth', name: 'Teeth falling out', kw: ['teeth', 'tooth', '牙', 'dientes', 'diente', 'dents', 'dent', 'dentes', '歯', 'أسنان', 'سن', 'दांत', 'दाँत', 'зубы', 'зуб', 'zähne', 'meno', '이빨', '이가'],
      interp: {
        zhougong: '周公 readings often link losing teeth to the health of family members, especially parents and elders.',
        islamic: 'Ibn Sirin read teeth as family members: upper teeth for men of the family, lower for women. Losing one may mean news about a relative or paying a debt.',
        jung: 'Jung-inspired analysts see teeth dreams as transitions: losing power, ageing, or worry about how others see us.',
        freud: 'Freud connected teeth dreams to repressed sexual anxiety and, in some cases, to birth.',
        folk: 'In much of Latin America and Southern Europe, folk belief says a teeth dream announces a death or illness in the family.',
        science: 'A 2018 study (Rozen and Soffer) found teeth dreams were linked to dental irritation such as teeth grinding, more than to psychological distress.'
      } },
    { id: 'water', name: 'Water', kw: ['water', 'river', 'lake', 'flood', '水', '河', '洪', 'agua', 'río', 'eau', 'rivière', 'água', 'rio', '水が', 'ماء', 'نهر', 'पानी', 'नदी', 'вода', 'реку', 'wasser', 'maji', '물'],
      interp: {
        zhougong: '周公 books say clear water brings luck and money, while dirty or flooding water warns of trouble.',
        islamic: 'Ibn Sirin read clear water as a good life, knowledge and purity; turbid water as hardship.',
        jung: 'For Jung, water is the most common symbol of the unconscious.',
        freud: 'Freud linked water dreams to birth and the womb.',
        folk: 'In many river cultures, water dreams are linked to cleansing, ancestors or crossing between worlds.',
        science: 'The body can weave real sensations into dreams: thirst, the sound of rain, or a full bladder can all become water dreams.'
      } },
    { id: 'ocean', name: 'Ocean and waves', kw: ['ocean', 'sea', 'wave', 'tsunami', '海', '浪', 'mar', 'ola', 'mer', 'vague', 'onda', '津波', 'بحر', 'موج', 'समुद्र', 'लहर', 'море', 'волн', 'meer', 'bahari', '바다'],
      interp: {
        zhougong: 'In 周公 readings a calm sea is good fortune and travel; a rough sea warns of disputes.',
        islamic: 'Ibn Sirin linked the sea to a powerful ruler or to vast knowledge.',
        jung: 'Jung saw the ocean as the collective unconscious: huge, deep and older than the person.',
        freud: 'Freud connected the sea to the mother and to birth.',
        folk: 'Coastal cultures often treat a giant wave as a warning of change that cannot be stopped.',
        science: 'Tidal wave dreams are common in times of stress and overload. They often appear when life feels "too much".'
      } },
    { id: 'snake', name: 'Snake', kw: ['snake', 'serpent', '蛇', 'serpiente', 'culebra', 'serpent', 'cobra', 'serpente', 'ヘビ', '蛇が', 'ثعبان', 'أفعى', 'साँप', 'सांप', 'змея', 'змей', 'schlange', 'nyoka', '뱀'],
      interp: {
        zhougong: 'Popular 周公 books often read snakes as money coming, or as an omen of pregnancy (a snake entering one\'s arms).',
        islamic: 'Ibn Sirin generally read a snake as an enemy; its size and strength show how dangerous the enemy is.',
        jung: 'Jung saw the snake as transformation and healing (think of the staff of Asclepius), and as instinctive energy.',
        freud: 'Freud read the snake as a phallic symbol.',
        folk: 'In India, snakes (nagas) are linked to fertility and protection; in many places a snake dream is also a plain warning.',
        science: 'Fear of snakes is very common and partly built in, so snakes easily appear when the brain is processing threat.'
      } },
    { id: 'chase', name: 'Being chased', kw: ['chase', 'chased', 'running from', 'follow', 'hunt', '追', 'perseguía', 'perseguido', 'poursuivi', 'poursuivait', 'perseguido', 'perseguindo', '追いかけ', 'يطاردني', 'يلاحق', 'पीछा', 'гнал', 'гонял', 'verfolgt', 'kunifukuza', '쫓'],
      interp: {
        zhougong: '周公 readings vary: being chased can mean pressure from others, but escaping is often read as luck.',
        islamic: 'Ibn Sirin linked being pursued to fear of an enemy or of one\'s own wrongdoing; escaping means safety.',
        jung: 'Jung read the chaser as the Shadow: a part of ourselves we avoid looking at.',
        freud: 'Freud saw chase dreams as repressed wishes or fears coming back.',
        folk: 'In many traditions, turning to face the chaser in the dream is said to end the dream.',
        science: 'Being chased is the most common dream theme worldwide. Threat simulation theory says the brain rehearses escape from danger.'
      } },
    { id: 'deceased', name: 'Meeting the dead', kw: ['dead', 'died', 'late grandmother', 'late father', 'passed away', 'ghost', '去世', '死去', '已故', 'muerto', 'murió', 'difunto', 'mort', 'décédé', 'morto', 'falecido', '亡くなった', 'ميت', 'المتوفى', 'मृत', 'स्वर्गीय', 'умерш', 'покойн', 'verstorben', 'marehemu', '돌아가신'],
      interp: {
        zhougong: '周公 books often read talking to dead relatives as remembrance, sometimes as a sign that ancestors need attention or offerings.',
        islamic: 'In Islamic tradition, what the dead say in a true dream is often taken as truthful, since they are in the abode of truth.',
        jung: 'Jung saw the dead as figures from the unconscious, sometimes carrying wisdom from the ancestral layers of the psyche.',
        freud: 'Freud linked these dreams to wishes, grief and mixed feelings about the person.',
        folk: 'Many cultures, from Mexico to China to West Africa, see these dreams as real visits from ancestors.',
        science: 'Grief researchers call these "visitation dreams". Most people find them comforting and they can help with mourning.'
      } },
    { id: 'exam', name: 'Exam or being unprepared', kw: ['exam', 'test', 'unprepared', 'late for', 'class', '考试', '考', 'examen', 'prueba', 'examen', 'épreuve', 'prova', 'exame', '試験', 'امتحان', 'परीक्षा', 'экзамен', 'prüfung', 'mtihani', '시험'],
      interp: {
        zhougong: '周公 readings often treat exam dreams as stress about being judged, sometimes as a sign of coming success.',
        islamic: 'Popular Islamic readings link exams to life\'s trials, to be met with patience.',
        jung: 'Jung-inspired readings see the exam as the psyche asking: are you ready for the next stage?',
        freud: 'Freud noted exam dreams come before real challenges, and they reassure: you passed this exam before.',
        folk: 'Across cultures, people keep having school exam dreams decades after they leave school.',
        science: 'A 2014 study (Arnulf) found students who dreamed about an exam the night before did better on it.'
      } },
    { id: 'naked', name: 'Naked in public', kw: ['naked', 'nude', 'no clothes', '裸', '没穿衣', 'desnudo', 'desnuda', 'nu', 'nue', 'nu', 'pelado', '裸で', 'عاري', 'عريان', 'नग्न', 'голый', 'голая', 'nackt', 'uchi', '벌거'],
      interp: {
        zhougong: 'Popular 周公 books give mixed readings: a secret being exposed, or shedding burdens.',
        islamic: 'Ibn Sirin read nakedness as exposure of a secret, or, for a pious person, freedom from worries.',
        jung: 'Jung read nakedness as the "persona" (our social mask) falling away, showing the true self.',
        freud: 'Freud called these "embarrassment dreams of nakedness" and linked them to a childhood wish to show oneself.',
        folk: 'In many places this dream is simply read as fear of gossip.',
        science: 'These dreams are tied to social anxiety and fear of judgement, and are very common before public events.'
      } },
    { id: 'house', name: 'House and hidden rooms', kw: ['house', 'room', 'home', 'attic', 'basement', '房子', '房间', '屋', 'casa', 'habitación', 'maison', 'chambre', 'quarto', '家', '部屋', 'بيت', 'غرفة', 'घर', 'कमरा', 'дом', 'комнат', 'haus', 'zimmer', 'nyumba', '집', '방'],
      interp: {
        zhougong: '周公 readings tie houses to family and wealth: a big new house is luck, a collapsing one is a warning.',
        islamic: 'Ibn Sirin read the house as the dreamer\'s self, family or spouse.',
        jung: 'Jung\'s famous dream of a house with many levels led him to see the house as the psyche, with cellars as deep layers.',
        freud: 'Freud read the house as the human body.',
        folk: 'Finding new rooms in one\'s home is a common dream almost everywhere, often read as new possibilities.',
        science: 'Familiar places like childhood homes appear often, since dreams reuse strong long-term memories.'
      } },
    { id: 'baby', name: 'Baby', kw: ['baby', 'infant', 'pregnant', '婴儿', '宝宝', '怀孕', 'bebé', 'embarazada', 'bébé', 'enceinte', 'bebê', 'grávida', '赤ちゃん', 'طفل رضيع', 'حامل', 'बच्चा', 'गर्भ', 'младен', 'беремен', 'baby', 'mtoto', '아기'],
      interp: {
        zhougong: '周公 books read babies in many ways: new beginnings, or small worries that need care.',
        islamic: 'Ibn Sirin read a baby boy as a worry or burden, and a baby girl as blessing and ease.',
        jung: 'Jung described the "divine child" archetype: new potential and the future self.',
        freud: 'Freud read baby dreams as wish fulfilment, and sometimes as the dreamer\'s own childhood.',
        folk: 'Many traditions treat a baby dream as a pregnancy announcement, for the dreamer or someone close.',
        science: 'Baby dreams are very common in pregnancy and early parenthood, and often reflect real worries about care.'
      } },
    { id: 'fire', name: 'Fire', kw: ['fire', 'burning', 'flame', 'burn', '火', '烧', '燃', 'fuego', 'quemaba', 'feu', 'brûlait', 'fogo', 'queimando', '火事', 'نار', 'حريق', 'आग', 'огонь', 'пожар', 'feuer', 'moto', '불'],
      interp: {
        zhougong: 'Popular 周公 books often read a strong fire as prosperity ("火旺" business booming), not as danger.',
        islamic: 'Ibn Sirin read fire as conflict or trial, but a fire giving light as guidance.',
        jung: 'Jung linked fire to transformation, passion and renewal.',
        freud: 'Freud linked fire to passion and desire, and to childhood bedwetting.',
        folk: 'In many cultures, fire dreams are read as purification: the old burns so the new can grow.',
        science: 'Feeling too hot in bed, fever or night sweats can show up in dreams as fire or heat.'
      } },
    { id: 'lost', name: 'Being lost', kw: ['lost', 'can\'t find', 'maze', 'wrong way', '迷路', '找不到', 'perdido', 'perdida', 'perdu', 'perdue', 'perdido', '迷子', 'ضائع', 'تهت', 'खो', 'рассеян', 'заблудил', 'verlaufen', 'nilipotea', '길을 잃'],
      interp: {
        zhougong: '周公 readings see getting lost as uncertainty about direction in work or relationships.',
        islamic: 'Popular Islamic readings link being lost to straying from one\'s path, and finding the way to guidance.',
        jung: 'Jung-inspired readings see this as the search for the self, the start of "individuation".',
        freud: 'Freud linked these dreams to inner conflict and indecision.',
        folk: 'In fairy tales worldwide, getting lost in the forest is the first step of a transformation.',
        science: 'Being lost or unable to find something is a common stress dream when life feels out of control.'
      } },
    { id: 'vehicle', name: 'Car or train out of control', kw: ['car', 'brake', 'driving', 'train', 'bus', 'plane', '车', '刹车', '火车', 'coche', 'carro', 'frenos', 'tren', 'voiture', 'freins', 'train', 'carro', 'trem', '車', 'ブレーキ', 'سيارة', 'قطار', 'गाड़ी', 'ट्रेन', 'машин', 'поезд', 'auto', 'zug', 'gari', '차', '기차'],
      interp: {
        zhougong: '周公 readings tie vehicles to career: a smooth ride is progress, a crash warns to slow down.',
        islamic: 'Popular Islamic readings see vehicles as one\'s means and status in life.',
        jung: 'Jung-inspired readings ask who is driving: is the ego in control, or something else?',
        freud: 'Freud read driving and trains as movement of desire, and missing a train as reassurance or worry about time.',
        folk: 'Missing the train or bus is a common dream across cultures, read as fear of missing chances.',
        science: 'Brakes that do not work is a classic dream of lost control. It is common in times of stress.'
      } },
    { id: 'door', name: 'Door', kw: ['door', 'gate', 'locked', '门', 'puerta', 'porte', 'porta', 'ドア', '扉', 'باب', 'दरवाज', 'дверь', 'двер', 'tür', 'tor', 'mlango', '문'],
      interp: {
        zhougong: '周公 readings read an open door as opportunity and a closed or locked door as obstacles.',
        islamic: 'Ibn Sirin read the door as the master of the house or a way to livelihood.',
        jung: 'Jung-inspired readings see doors as thresholds between parts of the psyche.',
        freud: 'Freud gave doors a sexual reading, as openings of the body.',
        folk: 'Many traditions see a door dream as a choice that is coming.',
        science: 'Doors and corridors are common dream settings; they mark scene changes in the dream.'
      } },
    { id: 'mirror', name: 'Mirror', kw: ['mirror', 'reflection', '镜', 'espejo', 'reflejo', 'miroir', 'reflet', 'espelho', '鏡', 'مرآة', 'آينه', 'शीशा', 'आईना', 'зеркал', 'spiegel', 'kioo', '거울'],
      interp: {
        zhougong: 'In Chinese folk belief a broken mirror is bad luck for relationships; a clear mirror is clarity.',
        islamic: 'Ibn Sirin linked the mirror to one\'s status, or to seeing oneself through a spouse or child.',
        jung: 'Jung-inspired readings see the mirror as self-reflection, and a strange reflection as the Shadow.',
        freud: 'Freud linked the mirror to narcissism and self-image.',
        folk: 'Many cultures cover mirrors after a death; a mirror dream is often read as a message about the soul.',
        science: 'Reflections in dreams are often distorted. Lucid dreamers use mirrors as a "reality check".'
      } }
  ];

  const TRADITIONS = [
    { id: 'zhougong', name: '周公解梦 (Chinese)' },
    { id: 'islamic', name: 'Islamic (Ibn Sirin)' },
    { id: 'jung', name: 'Jungian' },
    { id: 'freud', name: 'Freudian' },
    { id: 'folk', name: 'Folk and Indigenous (varies a lot)' },
    { id: 'science', name: 'Sleep science' }
  ];

  // Health notes: general information only. They never diagnose.
  const HEALTH = [
    { id: 'rbd', title: 'Acting out dreams', match: { signals: ['enact'] },
      what: 'Kicking, punching or shouting during dreams (often violent dreams) can be a sign of REM sleep behaviour disorder.',
      why: 'In older adults, this pattern can appear years before conditions like Parkinson\'s disease. It is worth checking early.',
      act: 'See a doctor or sleep clinic. Make the bedroom safe (move sharp objects, pad the bed edge).' },
    { id: 'apnea', title: 'Choking or drowning dreams', match: { signals: ['breath'], symbols: [] },
      what: 'Waking up gasping from dreams of choking, drowning or being smothered can happen with breathing pauses in sleep.',
      why: 'Obstructive sleep apnea is common and often missed. Loud snoring and daytime sleepiness are other signs.',
      act: 'If this happens often, or a partner hears you stop breathing, ask a doctor about a sleep test.' },
    { id: 'paralysis', title: 'Waking up unable to move', match: { signals: ['paralysis'], figures: ['shadow figure'] },
      what: 'Sleep paralysis: you are awake but cannot move, sometimes with a scary presence or pressure on the chest.',
      why: 'It is common and usually harmless. It is linked to poor or irregular sleep and stress. Very frequent episodes, with sudden daytime sleep attacks, can be linked to narcolepsy.',
      act: 'Keep a regular sleep schedule. See a doctor if it is frequent or comes with daytime sleep attacks.' },
    { id: 'ptsd', title: 'The same frightening event, again and again', match: { signals: ['recurring'], feelings: ['fear'] },
      what: 'Nightmares that replay a real frightening event can be part of post-traumatic stress.',
      why: 'Nightmares that come back for months affect sleep, mood and health. They are very treatable.',
      act: 'Talk to a doctor or therapist. Imagery rehearsal therapy, which changes the dream\'s ending while awake, often helps.' },
    { id: 'mood', title: 'Frequent nightmares and low mood', match: { feelings: ['sadness', 'fear'], signals: ['recurring'] },
      what: 'Many nightmares a week, together with low mood or worry, are linked to depression and anxiety.',
      why: 'Treating the nightmares and sleep can improve mood too.',
      act: 'Talk to someone you trust and to a doctor. If you have thoughts of harming yourself, contact local emergency services or a crisis line now.' },
    { id: 'sweats', title: 'Fire, heat and night sweats', match: { signals: ['sweat'], symbols: ['fire'] },
      what: 'Dreams of fire or heat while you wake up soaked can come from a warm room, fever or hormonal changes such as menopause.',
      why: 'Regular, unexplained night sweats can sometimes point to an infection, thyroid problems or other conditions.',
      act: 'If night sweats are frequent and you do not know why, especially with weight loss or fever, see a doctor.' },
    { id: 'jerk', title: 'Falling and jerking awake', match: { signals: ['jerk'], symbols: ['falling'] },
      what: 'A sudden fall feeling with a body jerk as you fall asleep is a hypnic jerk.',
      why: 'It is normal. It happens more with caffeine, stress, hard exercise late in the day, and lack of sleep.',
      act: 'Usually no action needed. Less caffeine and a calmer bedtime routine can help.' },
    { id: 'bruxism', title: 'Crumbling teeth and a sore jaw', match: { signals: ['jaw'], symbols: ['teeth'] },
      what: 'Teeth dreams together with jaw pain on waking can come from grinding your teeth at night (bruxism).',
      why: 'Grinding can damage teeth and is linked to stress and sometimes to sleep apnea.',
      act: 'Ask a dentist; a night guard can protect your teeth.' },
    { id: 'nocturia', title: 'Water dreams and waking to urinate', match: { signals: ['toilet'], symbols: ['water'] },
      what: 'A full bladder often turns into dreams of water, rain or searching for a toilet.',
      why: 'Waking up two or more times a night to urinate can be linked to drinking late, but also to bladder, prostate or blood sugar problems.',
      act: 'If it happens most nights, mention it to a doctor.' },
    { id: 'meds', title: 'Sudden very vivid dreams', match: {},
      what: 'Very vivid or strange dreams can start after beginning or stopping some medicines, stopping alcohol or cannabis, or during a fever.',
      why: 'These change REM sleep. The effect is often temporary.',
      act: 'Do not stop a medicine on your own. Ask the doctor or pharmacist who prescribed it.' }
  ];

  root.KB = { TONES, AGES, GENDERS, JOBS, COLORS, FIGURES, OBJECTS, FEELINGS, WEATHER, SIGNALS, SYMBOLS, TRADITIONS, HEALTH };
  if (typeof module !== 'undefined') module.exports = root.KB;
})(typeof window !== 'undefined' ? window : globalThis);
