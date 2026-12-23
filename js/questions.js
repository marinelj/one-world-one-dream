// The 3 short questions a dreamer can answer before their dream becomes a film ("questions" in data/film-options.json).
// Two are always the same: the strongest moment, and what felt wrong. The third is about the person who matters most in
// the words of the dream, because the film can show what that person did, but only the dreamer knows who they were.
//
//   FilmQuestions.forDream('A tall man stood at the door', 'en', list)
//     -> [{ id: 'feel', q, hint }, { id: 'odd', q, hint }, { id: 'stranger', q: 'Who was “the tall man” to you?', hint }]
//
// Plain rules, no AI: the questions are there at once, cost nothing, and send the dream nowhere. English and Chinese
// dreams get the person's own words back; in every other language the question asks for the person in general.
(function (root) {
  // People the dreamer names as theirs: we know who they are, so we ask how they were in the dream.
  const KNOWN = 'mother|mom|mum|mama|father|dad|papa|parents|sister|brother|twin|son|daughter|kids?|baby|grandmother|grandma|granny|nana|' +
    'grandfather|grandpa|grandad|granddad|grandparents|aunt|auntie|uncle|cousins?|nephew|niece|wife|husband|partner|fianc[eé]e?|boyfriend|' +
    'girlfriend|ex(?:-(?:wife|husband|boyfriend|girlfriend))?|friends?|roommate|flatmate|neighbou?rs?|boss|manager|colleagues?|coworkers?|' +
    'co-workers?|teacher|professor|classmates?|family|in-laws|mother-in-law|father-in-law';
  // People the dream only describes: the film would have to guess who they are.
  const STRANGER = 'man|men|woman|women|boys?|girls?|child|children|kids?|baby|stranger|strangers|figure|lady|guy|person|soldiers?|' +
    'police officer|policeman|doctor|nurse|driver|monk|priest|nun|ghost|clown|teacher|king|queen|creature|monster|shadow';
  // Words that may stand before the person but do not describe them ("the door and a man" is about "a man").
  const NOT_A_LOOK = new Set(('and or but of with without was were is are my our his her their your its in on at by to from into for that which ' +
    'who whom where when while then than as if not no only just one two like there here the a an this these those').split(' '));
  const PLURAL = /(?:men|women|children|friends|parents|grandparents|family|strangers|soldiers|kids|boys|girls|cousins|neighbou?rs|colleagues|co-?workers|classmates|in-laws)$/i;
  const ZH = {
    known: ['外婆', '姥姥', '奶奶', '外公', '姥爷', '爷爷', '妈妈', '母亲', '爸爸', '父亲', '父母', '老公', '丈夫', '老婆', '妻子', '前男友', '前女友',
      '男朋友', '女朋友', '男友', '女友', '前任', '姐姐', '妹妹', '哥哥', '弟弟', '儿子', '女儿', '舅舅', '叔叔', '阿姨', '姑姑', '表哥', '表姐', '朋友', '闺蜜',
      '同学', '同事', '老师', '老板', '室友', '邻居'],
    stranger: ['陌生人', '老人', '老头', '老太太', '老奶奶', '男人', '女人', '男孩', '女孩', '男生', '女生', '小孩', '孩子', '黑影', '影子', '鬼', '怪物']
  };

  const count = (text, word) => text.split(word).length - 1;

  /** The person who matters most in the text: { kind: 'known' | 'stranger', who, many } or null. `who` is '' for a
   *  "someone" that the dream does not describe. */
  function person(text, lang) {
    const t = String(text || '');
    const seen = new Map();  // the person's noun -> what we know; the most named person wins, then the one we know least about
    const add = (kind, noun, who, at) => {
      const old = seen.get(noun);
      if (old) { old.n++; if (kind === 'known' && old.kind !== 'known') { old.kind = kind; old.who = who; } return; }
      seen.set(noun, { kind, who, n: 1, at });
    };
    if (lang === 'zh' || (!lang && /[\u4e00-\u9fff]/.test(t))) {
      let left = t;  // longer words first, so 前男友 is not also read as 男友
      for (const kind of ['known', 'stranger']) for (const w of ZH[kind]) {
        const n = count(left, w);
        if (n) { seen.set(w, { kind, who: w, n, at: t.indexOf(w) }); left = left.split(w).join('·'); }
      }
    } else if (!lang || lang === 'en') {
      for (const m of t.matchAll(new RegExp(`\\b(?:my|our)\\s+((?:[a-z'’-]+\\s+){0,2}?)(${KNOWN})\\b(?!['’]s)`, 'gi'))) {
        const look = m[1].trim().split(/\s+/).filter(Boolean);
        if (look.some(w => NOT_A_LOOK.has(w.toLowerCase()) || /['’]s$/.test(w))) continue;
        add('known', m[2].toLowerCase(), `${/^our/i.test(m[0]) ? 'our' : 'my'} ${[...look, m[2]].join(' ')}`, m.index);
      }
      for (const m of t.matchAll(new RegExp(`\\b(?:an?|the|this|that|some|two|three|several)\\s+((?:[a-z'’-]+\\s+){0,2}?)(${STRANGER})\\b(?!['’]s)`, 'gi'))) {
        const look = m[1].trim().split(/\s+/).filter(Boolean);
        if (look.some(w => NOT_A_LOOK.has(w.toLowerCase()) || /['’]s$/.test(w))) continue;
        add('stranger', m[2].toLowerCase(), `the ${[...look, m[2]].join(' ').toLowerCase()}`, m.index);
      }
      for (const m of t.matchAll(/\b(someone|somebody)\b(\s+(?:without|with|in|wearing)\s+(?:(?:an?|the|no|my)\s+)?[a-z-]+)?/gi)) {
        const old = seen.get('someone');
        if (!old || (m[2] && !old.who)) seen.set('someone', { kind: 'stranger', who: m[2] ? (m[1] + m[2]).toLowerCase() : '', n: old ? old.n + 1 : 1, at: m.index });
        else old.n++;
      }
    } else return null;
    const best = [...seen.values()].sort((a, b) => b.n - a.n || (a.kind === 'stranger' ? 0 : 1) - (b.kind === 'stranger' ? 0 : 1) || a.at - b.at)[0];
    return best ? { kind: best.kind, who: best.who, many: PLURAL.test(best.who) } : null;
  }

  /** The questions for one dream, in the order they are asked. `list` is "questions" from data/film-options.json. */
  function forDream(text, lang, list) {
    const by = id => (Array.isArray(list) ? list : []).find(q => q && q.id === id);
    // Nobody found in a language we read: ask about the place. In other languages somebody may be there, so ask.
    const p = person(text, lang), nobody = !lang || lang === 'en' || (lang === 'zh' && !/人/.test(text));
    const third = by(p ? p.kind : nobody ? 'where' : 'person');
    const fill = q => {
      if (!p || q.id !== p.kind) return q.ask;
      const ask = p.many ? q.ask.replace(/^Who was /, 'Who were ') : q.ask;
      return ask.replace('{who}', () => (p.who ? `“${p.who}”` : 'that person')).slice(0, 200);
    };
    return [by('feel'), by('odd'), third].filter(Boolean).map(q => ({ id: q.id, q: fill(q), hint: q.hint }));
  }

  root.FilmQuestions = { forDream, person };
})(typeof window !== 'undefined' ? window : globalThis);
