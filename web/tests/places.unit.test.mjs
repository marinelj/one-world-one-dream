// Unit tests for reading the place out of a dream's plain text (js/places.js + data/places.json).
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
vm.runInContext(fs.readFileSync(path.join(repo, 'js/places.js'), 'utf8'), ctx, { filename: 'js/places.js' });
const { Places } = ctx;
Places.use(JSON.parse(fs.readFileSync(path.join(repo, 'data/places.json'), 'utf8')));
const samples = JSON.parse(fs.readFileSync(path.join(repo, 'data/dreams.json'), 'utf8'));
const siteCities = new Set(samples.map(d => d.city));
const where = text => { const p = Places.pick(text); return p ? (p.city || p.region) : null; };

test('a city, a country or a landmark in the words gives the nearest big city on the map', () => {
  const cases = [
    ['I got lost in Kyoto and the streets kept changing', 'Osaka'],
    ['I was walking in Paris at night', 'Paris'],
    ['I was back in my hometown Chengdu', 'Chengdu'],
    ['In Japan, in Kyoto, the temple was burning', 'Osaka'], // the country gives way to a city in it
    ['I flew to Japan on a paper plane', 'Tokyo'],
    ['I was in a small town in Norway', 'Stockholm'], // no Norwegian city on the map: the nearest one
    ['I was swimming near the Eiffel Tower', 'Paris'],
    ['I dreamt of the Great Wall of China', 'Beijing'],
    ['I was at the Kremlin in winter', 'Moscow'],
    ['I was in Los Angeles at night', 'Los Angeles'],
    ['I flew to Turkey on a paper plane', 'Istanbul'],
    ['soñé que estaba en Buenos Aires con mi abuela', 'Buenos Aires'],
    ['Estaba en Lima y llovía', 'Lima'],
    ['Estaba en La Paz con mi hermano', 'La Paz'],
    ['Eu estava na praia em Salvador', 'Salvador'],
    ["J'étais à Nice avec ma mère", 'Marseille'],
    ['Je marchais dans les rues de Marseille', 'Marseille'],
    ['我在东京迷路了', 'Tokyo'],
    ['我梦见自己回到了北京', 'Beijing'],
    ['北京都很冷', 'Beijing'], // not 京都 (Kyoto)
    ['我在西藏的山上飞', 'Chengdu'],
    ['我在台湾的海边', 'Taipei'],
    ['東京に行った夢を見た', 'Tokyo'],
    ['パリで迷子になった', 'Paris'],
    ['Я был в Москве и шел снег', 'Moscow'],
    ['Мне снилось, что я в Нью-Йорке', 'New York'],
    ['حلمت أنني كنت في القاهرة', 'Cairo'],
    ['كنت بباريس مع أمي', 'Paris'],
    ['मैं सपने में दिल्ली में था', 'Delhi'],
    ['Nilikuwa Nairobi na mama yangu', 'Nairobi'],
    ['Niliota niko Marekani', 'New York']
  ];
  for (const [text, city] of cases) {
    assert.equal(where(text), city, text);
    assert.ok(siteCities.has(city), city + ' is on the map');
  }
});

test('a region name gives a region, not a city', () => {
  assert.deepEqual([where('I was in Africa running from a lion'), Places.pick('I was in Africa').city], ['Sub-Saharan Africa', '']);
  assert.equal(where('我梦见自己在东南亚的海岛上'), 'Southeast Asia');
  assert.equal(where('Estaba en Europa con mi madre'), 'Europe');
});

test('everyday words that are also place names are not places', () => {
  const none = [
    'My teeth fell out at my wedding',
    'I ate turkey with my family',
    'I was in turkey and it was snowing', // small letter: the bird
    'My friend Jordan was chasing me',
    'We went to Jordan\'s house',
    'The phoenix rose from the ashes',
    'I saw China plates falling',
    'it was a nice day in the park',
    'a male nurse was looking at me',
    'vi a los ángeles en el cielo', // the angels
    'soñé que estaba en la paz de mi casa', // the peace
    'me comí una lima',
    'eu estava na praia com meu pai', // the beach, not Praia
    '梦里我在大同小异的房子里',
    '我梦见一个日本人在追我', // a Japanese person
    '我在吃意大利面', // spaghetti
    '我在太平洋上漂流', // the Pacific Ocean
    'パリパリのせんべいを食べた', // crunchy
    'того человека я не знал', // "that", not Togo
    'جدتي كانت في المطبخ', // my grandmother, not Jeddah
    'وجدت بابًا مخفيًا في بيتي' // a door
  ];
  for (const text of none) assert.equal(Places.pick(text), null, text);
});

test('none of the 1,000 sample dreams (10 languages, no places in them) finds a place', () => {
  const hits = samples.filter(d => Places.find(d.text).length).map(d => d.id + ': ' + Places.find(d.text).map(h => h.raw).join(', '));
  assert.deepEqual(hits, []);
});

test('every place points at a city on the map or one of its regions', () => {
  const regions = new Set(samples.map(d => d.region));
  const data = JSON.parse(fs.readFileSync(path.join(repo, 'data/places.json'), 'utf8'));
  for (const [label, target, kind] of data.places) assert.ok(kind === 'r' ? regions.has(target) : siteCities.has(target), label + ' -> ' + target);
  for (const city of siteCities) assert.equal(where('I was in ' + city + ' last night'), city, city + ' finds itself');
});
