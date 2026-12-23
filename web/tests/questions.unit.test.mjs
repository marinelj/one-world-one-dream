// Unit tests for the questions before a film (js/questions.js + "questions" in data/film-options.json).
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
