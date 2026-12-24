// Unit tests for the questions before a film: the director's live ones (lib/director-questions.ts) and the fixed ones
// (js/questions.js + "questions" in data/film-options.json).
// No database or browser needed:  npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ctx = vm.createContext({ console });
ctx.window = ctx;
vm.runInContext(fs.readFileSync(path.join(repo, 'js/questions.js'), 'utf8'), ctx, { filename: 'js/questions.js' });
const list = JSON.parse(fs.readFileSync(path.join(repo, 'data/film-options.json'), 'utf8')).questions;
const ask = (text, lang = 'en') => JSON.parse(JSON.stringify(ctx.FilmQuestions.forDream(text, lang, list)));
const third = (text, lang) => ask(text, lang)[2].q;

test('every dream gets 3 questions: the strongest moment, what was wrong, and one about this dream', () => {
  const dreams = JSON.parse(fs.readFileSync(path.join(repo, 'data/dreams.json'), 'utf8'));
  for (const d of dreams) {
    const q = ask(d.text, d.lang);
    assert.equal(q.length, 3, d.id);
    assert.deepEqual(q.slice(0, 2).map(x => x.id), ['feel', 'odd']);
    for (const x of q) assert.ok(x.q.length <= 200 && x.hint && !/[{}<>]/.test(x.q), d.id + ': ' + x.q);
  }
});

test('the third question is about the person who matters most, in the words of the dream', () => {
  const cases = [
    ['A tall man stood at the door. The man said nothing.', 'Who was “the tall man” to you?'],
    ['Someone without a face was chasing me through a forest.', 'Who was “someone without a face” to you?'],
    ['I felt somebody behind me on the stairs.', 'Who was that person to you?'],
    ['Two old women sat in the kitchen and knitted.', 'Who were “the old women” to you?'],
    ['I walked with my late grandmother along the river.', 'How did “my late grandmother” seem in the dream?'],
    ['We were at a beach party with my friends.', 'How did “my friends” seem in the dream?'],
    ['My ex was driving. My ex did not look at me. A nurse waved.', 'How did “my ex” seem in the dream?'],
    ['My mother called. A stranger opened the door.', 'Who was “the stranger” to you?'] // named once each: the one we know least about
  ];
  for (const [text, q] of cases) assert.equal(third(text), q, text);
});

test('a house, a joining word or an owner is not a person', () => {
  const where = 'Did the place remind you of somewhere you know?';
  for (const text of ["The river by my grandmother's house was perfectly clear.", 'I was lost in a city I knew.', 'I heard the mankind museum bell.'])
    assert.equal(third(text), where, text);
  assert.equal(third('I saw the door and a man.'), 'Who was “the man” to you?');
});

test('Chinese dreams get the person back in Chinese; other languages get a general question', () => {
  assert.equal(third('我和外婆在河边散步，外婆没有说话。', 'zh'), 'How did “外婆” seem in the dream?');
  assert.equal(third('我的前男友在开车。', 'zh'), 'How did “前男友” seem in the dream?');
  assert.equal(third('一个没有脸的人在追我。', 'zh'), 'Was somebody important in the dream? Who were they to you?');
  assert.equal(third('我掉进了海里。', 'zh'), 'Did the place remind you of somewhere you know?');
  assert.equal(third('Alguien sin cara me perseguía por un bosque.', 'es'), 'Was somebody important in the dream? Who were they to you?');
});

test('no list (the file did not load) means no questions, not an error', () => {
  for (const bad of [undefined, null, {}, []]) assert.equal(ctx.FilmQuestions.forDream('A man came.', 'en', bad).length, 0);
});

// ---------- the director's live questions ----------
const live = await import('../lib/director-questions.ts');
const talk = { text: 'Everyone wore a mask. A tall man stood at the door.', lang: 'en', city: 'Lyon', country: 'France', asked: [], answers: [], brief: null };

test('question 1 is made from the dream alone; the next ones from the talk so far', () => {
  const first = live.questionMessage(talk);
  assert.match(first, /Everyone wore a mask/);
  assert.match(first, /Write question 1 of 3/);
  assert.doesNotMatch(first, /The talk so far|Your notes/);
  const asked = [{ id: 'askone', q: 'How near did the tall man come?' }, { id: 'asktwo', q: 'What did you hear?' }];
  const third = live.questionMessage({ ...talk, asked, answers: [{ ...asked[0], a: 'So near that I felt his breath.' }], brief: 'My idea: the door.' });
  assert.match(third, /Question 1: How near did the tall man come\?\nAnswer 1: "So near that I felt his breath\."\nQuestion 2: What did you hear\?\nAnswer 2: \(skipped\)/);
  assert.match(third, /Your notes so far:\nMy idea: the door\./);
  assert.match(third, /The dreamer skipped question 2: ask about another part of the dream\.\nWrite question 3 of 3, the last one/);
  const mixed = live.questionMessage({ ...talk, answers: [{ id: 'odd', q: 'What felt wrong?', a: 'The silence.' }] });
  assert.match(mixed, /Question 1: What felt wrong\?\nAnswer 1: "The silence\."[^]*newest answer is: "The silence\."\nThink what this answer adds to the strongest moment of the dream[^]*Write question 2 of 3[^]*Question 2: the emotion/);
  const last = live.questionMessage({ ...talk, asked, answers: asked.map(x => ({ ...x, a: 'A bell.' })) });
  assert.match(last, /newest answer is: "A bell\."\nMake question 3 out of this answer[^]*Question 3: the one thing/);
});

test('a question that the dreamer sends back is replaced by a different one', () => {
  const refused = 'What did you hear?';
  const again = live.questionMessage({ ...talk, refused });
  assert.match(again, /The dreamer did not want to answer this question: "What did you hear\?"\nAsk something clearly different[^]*Write question 1 of 3/);
  assert.doesNotMatch(again, /The talk so far/);
  const reply = q => live.readQuestion(JSON.stringify({ brief: 'x', question: q }), { ...talk, refused });
  assert.equal(reply('what did you HEAR?'), null, 'never the same one again');
  assert.equal(reply('What did you see at the door?').question, 'What did you see at the door?');
});

test('no question asks what a dreamer can\'t remember: the fixed ones never do, and the director is told not to', () => {
  for (const x of list) assert.doesNotMatch(x.ask, /\b(body|skin|touch|smell|taste|breath|heartbeat|temperature|how (far|fast|long|many))\b/i, x.id);
  assert.match(live.SYSTEM, /Never ask how a moment felt in the body/);
  assert.match(live.SYSTEM, /Never take for granted a person, a thing, a sound or an action they did not mention/);
});

test('only a real, new, short question is shown', () => {
  const read = (q, t = talk) => live.readQuestion(JSON.stringify({ brief: ' a\n b ', question: q }), t);
  assert.deepEqual(read('How near  did he come?'), { question: 'How near did he come?', brief: 'a b' });
  assert.equal(read('他离你有多近？').question, '他离你有多近？');
  assert.ok(live.readQuestion('```json\n{"brief":"x","question":"How near did he come?"}\n```', talk));
  for (const bad of ['', '?', 'Tell me more.', 'a'.repeat(220) + '?', null, { a: 1 }]) assert.equal(read(bad), null);
  assert.equal(live.readQuestion('sorry', talk), null);
  assert.equal(read('How near did he come?', { ...talk, asked: [{ id: 'askone', q: 'how near did he come?' }] }), null, 'the same question twice');
});

test('the key decides the address, and no key means the fixed questions', () => {
  assert.equal(live.qwenAccess({}), null);
  assert.match(live.qwenAccess({ QWEN_API_KEY: 'sk-abc' }).url, /^https:\/\/dashscope\.aliyuncs\.com\/.*\/chat\/completions$/);
  assert.match(live.qwenAccess({ QWEN_API_KEY: ' sk-sp-abc\n' }).url, /^https:\/\/token-plan\./);
  assert.ok(live.isPlanKey(live.qwenAccess({ QWEN_API_KEY: ' sk-sp-abc\n' }).key));
});

test('Qwen is asked again once when its answer can\'t be used, never when the key is refused, and no words reach the log', async () => {
  const replies = [], log = [], real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return replies.shift(); };
  const ok = question => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ brief: 'b', question }) } }], usage: { prompt_tokens: 1000, completion_tokens: 100 } }));
  const ask = async (...list) => { calls = 0; replies.splice(0, 9, ...list); return live.askQwen(talk, { key: 'k', url: 'http://qwen' }, m => log.push(m)); };
  try {
    let r = await ask(ok('Not a question'), ok('How near did he come?'));
    assert.deepEqual([r.question, calls, r.cny.toFixed(3)], ['How near did he come?', 2, '0.026']);
    r = await ask(new Response(JSON.stringify({ error: { code: 'invalid_api_key', message: 'Everyone wore a mask' } }), { status: 401 }));
    assert.deepEqual([r.question, calls, r.cny], ['', 1, 0]);
    r = await ask(new Response('x', { status: 503 }), new Response('x', { status: 503 }));
    assert.deepEqual([r.question, calls], ['', 2]);
  } finally { globalThis.fetch = real; }
  assert.match(log.join('\n'), /HTTP 401 invalid_api_key/);
  assert.doesNotMatch(log.join('\n'), /mask/);
});

test('an answer pasted from a chat loses its Markdown and nothing else', async () => {
  const { plainText } = await import('../lib/plain-text.ts');
  assert.equal(plainText('*It* **was** ***so cold***, [like ice](https://a.b/c#d) (blue)'), 'It was so cold, like ice (blue)');
  for (const same of ['2 * 3 * 4', '5* hotel', '* a list', '']) assert.equal(plainText(same), same);
});
