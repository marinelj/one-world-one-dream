// Generates data/dreams.json: 1,000 mock dreams shaped like Dream composer output.
// Run: node scripts/generate-dreams.mjs
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { SCENES, OPEN, END, assemble } = require('../js/phrases.js');
const { AGES, GENDERS, JOBS } = require('../js/kb.js');

let seed = 20261205;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const pick = a => a[Math.floor(rnd() * a.length)];
const chance = p => rnd() < p;

// City, country, region, lat, lon, languages (first is main).
const CITIES = [
  ['Beijing', 'China', 'East Asia', 39.9, 116.4, ['zh']], ['Shanghai', 'China', 'East Asia', 31.2, 121.5, ['zh']], ['Chengdu', 'China', 'East Asia', 30.7, 104.1, ['zh']],
  ['Guangzhou', 'China', 'East Asia', 23.1, 113.3, ['zh']], ['Harbin', 'China', 'East Asia', 45.8, 126.5, ['zh']], ['Taipei', 'Taiwan', 'East Asia', 25.0, 121.5, ['zh']],
  ['Hong Kong', 'China', 'East Asia', 22.3, 114.2, ['zh', 'en']], ['Singapore', 'Singapore', 'Southeast Asia', 1.35, 103.8, ['en', 'zh']], ['Kuala Lumpur', 'Malaysia', 'Southeast Asia', 3.1, 101.7, ['en', 'zh']],
  ['Tokyo', 'Japan', 'East Asia', 35.7, 139.7, ['ja']], ['Osaka', 'Japan', 'East Asia', 34.7, 135.5, ['ja']], ['Sapporo', 'Japan', 'East Asia', 43.1, 141.4, ['ja']],
  ['Seoul', 'South Korea', 'East Asia', 37.6, 127.0, ['en']], ['Manila', 'Philippines', 'Southeast Asia', 14.6, 121.0, ['en']], ['Jakarta', 'Indonesia', 'Southeast Asia', -6.2, 106.8, ['en']],
  ['Bangkok', 'Thailand', 'Southeast Asia', 13.8, 100.5, ['en']], ['Hanoi', 'Vietnam', 'Southeast Asia', 21.0, 105.9, ['en', 'fr']],
  ['Mumbai', 'India', 'South Asia', 19.1, 72.9, ['hi', 'en']], ['Delhi', 'India', 'South Asia', 28.6, 77.2, ['hi', 'en']], ['Bengaluru', 'India', 'South Asia', 12.97, 77.6, ['en', 'hi']],
  ['Kolkata', 'India', 'South Asia', 22.6, 88.4, ['hi', 'en']], ['Jaipur', 'India', 'South Asia', 26.9, 75.8, ['hi']], ['Lucknow', 'India', 'South Asia', 26.8, 80.9, ['hi']],
  ['Kathmandu', 'Nepal', 'South Asia', 27.7, 85.3, ['hi', 'en']], ['Karachi', 'Pakistan', 'South Asia', 24.9, 67.0, ['en', 'ar']], ['Dhaka', 'Bangladesh', 'South Asia', 23.8, 90.4, ['en']],
  ['Cairo', 'Egypt', 'Middle East & North Africa', 30.0, 31.2, ['ar']], ['Alexandria', 'Egypt', 'Middle East & North Africa', 31.2, 29.9, ['ar']], ['Riyadh', 'Saudi Arabia', 'Middle East & North Africa', 24.7, 46.7, ['ar']],
  ['Jeddah', 'Saudi Arabia', 'Middle East & North Africa', 21.5, 39.2, ['ar']], ['Dubai', 'UAE', 'Middle East & North Africa', 25.2, 55.3, ['ar', 'en', 'hi']], ['Amman', 'Jordan', 'Middle East & North Africa', 31.95, 35.9, ['ar']],
  ['Beirut', 'Lebanon', 'Middle East & North Africa', 33.9, 35.5, ['ar', 'fr']], ['Baghdad', 'Iraq', 'Middle East & North Africa', 33.3, 44.4, ['ar']], ['Casablanca', 'Morocco', 'Middle East & North Africa', 33.6, -7.6, ['ar', 'fr']],
  ['Tunis', 'Tunisia', 'Middle East & North Africa', 36.8, 10.2, ['ar', 'fr']], ['Algiers', 'Algeria', 'Middle East & North Africa', 36.75, 3.06, ['ar', 'fr']], ['Istanbul', 'Turkey', 'Middle East & North Africa', 41.0, 29.0, ['en']],
  ['Tehran', 'Iran', 'Middle East & North Africa', 35.7, 51.4, ['en']],
  ['Nairobi', 'Kenya', 'Sub-Saharan Africa', -1.3, 36.8, ['sw', 'en']], ['Mombasa', 'Kenya', 'Sub-Saharan Africa', -4.0, 39.7, ['sw']], ['Dar es Salaam', 'Tanzania', 'Sub-Saharan Africa', -6.8, 39.3, ['sw']],
  ['Zanzibar', 'Tanzania', 'Sub-Saharan Africa', -6.2, 39.2, ['sw']], ['Kampala', 'Uganda', 'Sub-Saharan Africa', 0.35, 32.6, ['en', 'sw']], ['Kigali', 'Rwanda', 'Sub-Saharan Africa', -1.95, 30.06, ['fr', 'en', 'sw']],
  ['Lagos', 'Nigeria', 'Sub-Saharan Africa', 6.5, 3.4, ['en']], ['Accra', 'Ghana', 'Sub-Saharan Africa', 5.6, -0.2, ['en']], ['Dakar', 'Senegal', 'Sub-Saharan Africa', 14.7, -17.5, ['fr']],
  ['Abidjan', 'Côte d\'Ivoire', 'Sub-Saharan Africa', 5.3, -4.0, ['fr']], ['Kinshasa', 'DR Congo', 'Sub-Saharan Africa', -4.3, 15.3, ['fr']], ['Addis Ababa', 'Ethiopia', 'Sub-Saharan Africa', 9.0, 38.7, ['en']],
  ['Johannesburg', 'South Africa', 'Sub-Saharan Africa', -26.2, 28.0, ['en']], ['Cape Town', 'South Africa', 'Sub-Saharan Africa', -33.9, 18.4, ['en']], ['Luanda', 'Angola', 'Sub-Saharan Africa', -8.8, 13.2, ['pt']],
  ['Maputo', 'Mozambique', 'Sub-Saharan Africa', -25.97, 32.6, ['pt']],
  ['London', 'UK', 'Europe', 51.5, -0.1, ['en']], ['Manchester', 'UK', 'Europe', 53.5, -2.2, ['en']], ['Dublin', 'Ireland', 'Europe', 53.35, -6.26, ['en']],
  ['Paris', 'France', 'Europe', 48.9, 2.35, ['fr']], ['Lyon', 'France', 'Europe', 45.76, 4.84, ['fr']], ['Marseille', 'France', 'Europe', 43.3, 5.4, ['fr', 'ar']],
  ['Brussels', 'Belgium', 'Europe', 50.85, 4.35, ['fr']], ['Geneva', 'Switzerland', 'Europe', 46.2, 6.15, ['fr']], ['Madrid', 'Spain', 'Europe', 40.4, -3.7, ['es']],
  ['Barcelona', 'Spain', 'Europe', 41.4, 2.2, ['es']], ['Seville', 'Spain', 'Europe', 37.4, -6.0, ['es']], ['Lisbon', 'Portugal', 'Europe', 38.7, -9.1, ['pt']],
  ['Porto', 'Portugal', 'Europe', 41.15, -8.6, ['pt']], ['Berlin', 'Germany', 'Europe', 52.5, 13.4, ['en']], ['Amsterdam', 'Netherlands', 'Europe', 52.4, 4.9, ['en']],
  ['Stockholm', 'Sweden', 'Europe', 59.3, 18.1, ['en']], ['Rome', 'Italy', 'Europe', 41.9, 12.5, ['en']], ['Athens', 'Greece', 'Europe', 37.98, 23.7, ['en']],
  ['Warsaw', 'Poland', 'Europe', 52.2, 21.0, ['en', 'ru']], ['Moscow', 'Russia', 'Europe', 55.75, 37.6, ['ru']], ['Saint Petersburg', 'Russia', 'Europe', 59.9, 30.3, ['ru']],
  ['Kazan', 'Russia', 'Europe', 55.8, 49.1, ['ru']], ['Novosibirsk', 'Russia', 'Central & North Asia', 55.0, 82.9, ['ru']], ['Vladivostok', 'Russia', 'Central & North Asia', 43.1, 131.9, ['ru']],
  ['Almaty', 'Kazakhstan', 'Central & North Asia', 43.2, 76.9, ['ru']], ['Tashkent', 'Uzbekistan', 'Central & North Asia', 41.3, 69.3, ['ru']], ['Kyiv', 'Ukraine', 'Europe', 50.45, 30.5, ['ru', 'en']],
  ['New York', 'USA', 'North America', 40.7, -74.0, ['en', 'es', 'zh']], ['Los Angeles', 'USA', 'North America', 34.05, -118.2, ['en', 'es']], ['Chicago', 'USA', 'North America', 41.9, -87.6, ['en']],
  ['Houston', 'USA', 'North America', 29.8, -95.4, ['en', 'es']], ['Miami', 'USA', 'North America', 25.8, -80.2, ['es', 'en', 'pt']], ['Seattle', 'USA', 'North America', 47.6, -122.3, ['en']],
  ['San Francisco', 'USA', 'North America', 37.8, -122.4, ['en', 'zh']], ['Denver', 'USA', 'North America', 39.7, -105.0, ['en']], ['Atlanta', 'USA', 'North America', 33.75, -84.4, ['en']],
  ['Anchorage', 'USA', 'North America', 61.2, -149.9, ['en']], ['Toronto', 'Canada', 'North America', 43.65, -79.4, ['en', 'zh']], ['Montreal', 'Canada', 'North America', 45.5, -73.6, ['fr', 'en']],
  ['Vancouver', 'Canada', 'North America', 49.3, -123.1, ['en', 'zh']], ['Mexico City', 'Mexico', 'Latin America', 19.4, -99.1, ['es']], ['Guadalajara', 'Mexico', 'Latin America', 20.7, -103.35, ['es']],
  ['Oaxaca', 'Mexico', 'Latin America', 17.1, -96.7, ['es']], ['Havana', 'Cuba', 'Latin America', 23.1, -82.4, ['es']], ['Bogotá', 'Colombia', 'Latin America', 4.7, -74.1, ['es']],
  ['Medellín', 'Colombia', 'Latin America', 6.25, -75.6, ['es']], ['Lima', 'Peru', 'Latin America', -12.05, -77.0, ['es']], ['Cusco', 'Peru', 'Latin America', -13.5, -71.97, ['es']],
  ['Quito', 'Ecuador', 'Latin America', -0.2, -78.5, ['es']], ['Santiago', 'Chile', 'Latin America', -33.45, -70.7, ['es']], ['Buenos Aires', 'Argentina', 'Latin America', -34.6, -58.4, ['es']],
  ['Montevideo', 'Uruguay', 'Latin America', -34.9, -56.2, ['es']], ['La Paz', 'Bolivia', 'Latin America', -16.5, -68.15, ['es']], ['São Paulo', 'Brazil', 'Latin America', -23.55, -46.6, ['pt']],
  ['Rio de Janeiro', 'Brazil', 'Latin America', -22.9, -43.2, ['pt']], ['Salvador', 'Brazil', 'Latin America', -12.97, -38.5, ['pt']], ['Manaus', 'Brazil', 'Latin America', -3.1, -60.0, ['pt']],
  ['Recife', 'Brazil', 'Latin America', -8.05, -34.9, ['pt']], ['Sydney', 'Australia', 'Oceania', -33.9, 151.2, ['en', 'zh']], ['Melbourne', 'Australia', 'Oceania', -37.8, 144.96, ['en']],
  ['Perth', 'Australia', 'Oceania', -31.95, 115.86, ['en']], ['Auckland', 'New Zealand', 'Oceania', -36.85, 174.76, ['en']], ['Suva', 'Fiji', 'Oceania', -18.1, 178.4, ['en']],
  ['Reykjavík', 'Iceland', 'Europe', 64.15, -21.9, ['en']], ['Ulaanbaatar', 'Mongolia', 'Central & North Asia', 47.9, 106.9, ['ru', 'zh']]
];

const COLORS_BY_FEEL = { fear: ['crimson', 'ink', 'violet'], calm: ['teal', 'silver', 'indigo'], joy: ['gold', 'rose', 'orange'], awe: ['indigo', 'violet', 'gold'], anxiety: ['ink', 'orange', 'crimson'], sadness: ['indigo', 'silver', 'ink'], confusion: ['violet', 'silver'], love: ['rose', 'gold'], shame: ['rose', 'ink'], longing: ['violet', 'teal'], relief: ['green', 'teal'], anger: ['crimson'] };
const WEATHER_BY_FEEL = { fear: ['storm', 'night', 'fog'], calm: ['clear', 'golden light'], joy: ['clear', 'golden light'], awe: ['twilight', 'night', 'golden light'], anxiety: ['fog', 'rain'], sadness: ['rain', 'fog', 'snow'], confusion: ['fog', 'twilight'], love: ['golden light'], shame: ['clear'], longing: ['twilight', 'snow'] };
const SIGNAL_BY_SYMBOL = { falling: ['jerk'], teeth: ['jaw'], water: ['toilet'], fire: ['sweat'], chase: ['enact', 'paralysis'], ocean: ['breath'], mirror: ['paralysis'] };

const symIds = Object.keys(SCENES);
// Popularity weights so "same dream" clusters appear (chase, falling, teeth are the most common themes worldwide).
const symWeight = { chase: 9, falling: 8, teeth: 7, flying: 6, exam: 6, deceased: 6, water: 5, lost: 5, house: 5, vehicle: 4, naked: 4, ocean: 4, snake: 4, baby: 3, fire: 3, door: 2, mirror: 2 };
const wpick = () => { const tot = symIds.reduce((s, k) => s + symWeight[k], 0); let r = rnd() * tot; for (const k of symIds) { r -= symWeight[k]; if (r <= 0) return k; } return symIds[0]; };

const ADJ = ['Quiet', 'Blue', 'Silver', 'Night', 'Paper', 'Velvet', 'Hidden', 'Soft', 'Wandering', 'Lunar', 'Salt', 'Amber', 'Misty', 'Little', 'Distant'];
const NOUN = ['Heron', 'Moth', 'Lantern', 'Fox', 'Comet', 'Willow', 'Owl', 'Pebble', 'River', 'Crane', 'Koi', 'Sparrow', 'Tide', 'Ember', 'Seed'];

const now = Date.UTC(2026, 11, 5, 6);
const dreams = [];
const profiles = new Map();
function profileFor(aid) {
  if (!profiles.has(aid)) profiles.set(aid, {
    name: pick(ADJ) + ' ' + pick(NOUN) + ' ' + (10 + Math.floor(rnd() * 90)),
    age: chance(0.85) ? pick(['Under 18', '18-24', '18-24', '25-34', '25-34', '25-34', '35-44', '35-44', '45-54', '55-64', '65+']) : '',
    gender: chance(0.85) ? pick(['Woman', 'Woman', 'Man', 'Man', 'Non-binary', 'Prefer not to say']) : '',
    job: chance(0.75) ? pick(JOBS) : ''
  });
  return profiles.get(aid);
}
for (let i = 0; i < 1000; i++) {
  const c = pick(CITIES);
  const lang = chance(0.8) ? c[5][0] : pick(c[5]);
  const s1 = wpick();
  let s2 = chance(0.35) ? wpick() : null; if (s2 === s1) s2 = null;
  const sc1 = SCENES[s1], sc2 = s2 && SCENES[s2];
  const feelings = [...new Set([pick(sc1.feel), ...(sc2 ? [pick(sc2.feel)] : []), ...(chance(0.2) ? [pick(Object.keys(END))] : [])])].slice(0, 3);
  const main = feelings[0];
  const recurring = chance(0.22);
  const count = recurring ? 2 + Math.floor(rnd() ** 2 * 40) : 1;
  const signals = [];
  if (recurring) signals.push('recurring');
  for (const s of [s1, s2].filter(Boolean)) for (const sig of SIGNAL_BY_SYMBOL[s] || []) if (chance(0.18)) signals.push(sig);
  if (chance(0.03)) signals.push('paralysis');
  const uniqSignals = [...new Set(signals)];

  // Diverse writing styles: short, story, fragments, diary. Parts let the browser rebuild the text in any language.
  const style = pick(['short', 'story', 'story', 'fragments', 'diary']);
  const nOpen = OPEN.en.length;
  const open = style === 'short' ? -1 : (recurring && chance(0.6) ? 1 : pick([0, 2, nOpen - 1]));
  const sig = uniqSignals.filter(g => g !== 'recurring' && chance(0.85));
  const p = { style, open, s: [s1, s2].filter(Boolean), sig, end: (style !== 'short' || chance(0.4)) && END[main] ? main : null, recur: recurring && chance(0.7) ? count : null };
  const text = assemble(p, lang);
  const ageH = rnd() ** 1.6 * 24 * 30; // more dreams in the last few days
  const ts = new Date(now - ageH * 3600e3).toISOString();
  const figures = [...new Set([...sc1.fig, ...(sc2 ? sc2.fig : [])])];
  const objects = [...new Set([...sc1.obj, ...(sc2 ? sc2.obj : [])])];
  // Jitter inside ~30 km so dots don't stack but stay city-level.
  const lat = +(c[3] + (rnd() - 0.5) * 0.5).toFixed(2), lon = +(c[4] + (rnd() - 0.5) * 0.5).toFixed(2);
  // Dream type: nightmares from fear dreams, lucid from flying and some others, vivid sometimes.
  let kind = 'regular';
  if ((main === 'fear' || main === 'anxiety') && chance(0.55)) kind = 'nightmare';
  else if (s1 === 'flying' && chance(0.5)) kind = 'lucid';
  else if (chance(0.06)) kind = 'lucid';
  else if (chance(0.25)) kind = 'vivid';
  if (uniqSignals.includes('paralysis') || uniqSignals.includes('breath')) kind = 'nightmare';
  // The tone is the dream's tag and sets the look of its dream walk.
  const tone = kind === 'nightmare' ? 'eerie' : kind === 'lucid' ? 'sunny'
    : ({ fear: 'eerie', anger: 'eerie', anxiety: 'uncanny', confusion: 'uncanny', shame: 'uncanny', sadness: 'dusk', longing: 'dusk' })[main] || (kind === 'vivid' ? 'dusk' : 'sunny');
  const authorId = 'mock-' + Math.floor(rnd() * 700);
  const prof = profileFor(authorId);
  dreams.push({
    id: 'm' + String(i + 1).padStart(4, '0'),
    author: prof.name,
    authorId, // some authors post several dreams
    text, lang, city: c[0], country: c[1], region: c[2], lat, lon,
    color: pick(COLORS_BY_FEEL[main] || ['indigo']),
    symbols: [s1, s2].filter(Boolean), figures, objects, feelings,
    weather: pick(WEATHER_BY_FEEL[main] || ['night']),
    signals: uniqSignals, count, ts, p, tone, age: prof.age, gender: prof.gender, job: prof.job,
    likes: Math.floor(rnd() ** 3 * 60), mock: true
  });
}
fs.writeFileSync(new URL('../data/dreams.json', import.meta.url), '[\n' + dreams.map(d => JSON.stringify(d)).join(',\n') + '\n]\n');
const byLang = {}; dreams.forEach(d => byLang[d.lang] = (byLang[d.lang] || 0) + 1);
const byReg = {}; dreams.forEach(d => byReg[d.region] = (byReg[d.region] || 0) + 1);
console.log(dreams.length, byLang, byReg);
