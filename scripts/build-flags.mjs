// Builds the small national flags for the globe: assets/flags/flags.png (one picture with every flag in it)
// and assets/flags/flags.json (which country sits in which cell).
//
// The flags come from flag-icons (https://github.com/lipis/flag-icons, MIT license, see assets/flags/LICENSE).
// Run it again when data/dreams.json gets a new country or when a choice below changes:
//
//   cd /tmp && npm pack flag-icons@7.8.0 && tar xzf flag-icons-7.8.0.tgz     (gives /tmp/package/flags/4x3)
//   node scripts/build-flags.mjs /tmp/package/flags/4x3
//
// Needs Playwright (Chromium draws the SVGs at the cell size, so every flag is sharp and the same size).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2];
if (!src || !fs.existsSync(path.join(src, 'us.svg'))) {
  console.error('Usage: node scripts/build-flags.mjs <flag-icons flags/4x3 folder>');
  process.exit(1);
}

// Country names as data/dreams.json writes them -> ISO 3166 code in flag-icons.
const ISO = {
  'Afghanistan': 'af', 'Albania': 'al', 'Algeria': 'dz', 'Angola': 'ao', 'Argentina': 'ar', 'Armenia': 'am', 'Australia': 'au',
  'Austria': 'at', 'Azerbaijan': 'az', 'Bangladesh': 'bd', 'Belarus': 'by', 'Belgium': 'be', 'Bolivia': 'bo', 'Brazil': 'br',
  'Bulgaria': 'bg', 'Cambodia': 'kh', 'Cameroon': 'cm', 'Canada': 'ca', 'Chile': 'cl', 'China': 'cn', 'Colombia': 'co',
  'Costa Rica': 'cr', "Côte d'Ivoire": 'ci', 'Croatia': 'hr', 'Cuba': 'cu', 'Czechia': 'cz', 'Denmark': 'dk', 'DR Congo': 'cd',
  'Dominican Republic': 'do', 'Ecuador': 'ec', 'Egypt': 'eg', 'Ethiopia': 'et', 'Fiji': 'fj', 'Finland': 'fi', 'France': 'fr',
  'Georgia': 'ge', 'Germany': 'de', 'Ghana': 'gh', 'Greece': 'gr', 'Guatemala': 'gt', 'Hungary': 'hu', 'Iceland': 'is',
  'India': 'in', 'Indonesia': 'id', 'Iran': 'ir', 'Iraq': 'iq', 'Ireland': 'ie', 'Israel': 'il', 'Italy': 'it', 'Jamaica': 'jm',
  'Japan': 'jp', 'Jordan': 'jo', 'Kazakhstan': 'kz', 'Kenya': 'ke', 'Kyrgyzstan': 'kg', 'Laos': 'la', 'Lebanon': 'lb',
  'Madagascar': 'mg', 'Malaysia': 'my', 'Mexico': 'mx', 'Mongolia': 'mn', 'Morocco': 'ma', 'Mozambique': 'mz', 'Myanmar': 'mm',
  'Nepal': 'np', 'Netherlands': 'nl', 'New Zealand': 'nz', 'Nigeria': 'ng', 'Norway': 'no', 'Pakistan': 'pk', 'Panama': 'pa',
  'Paraguay': 'py', 'Peru': 'pe', 'Philippines': 'ph', 'Poland': 'pl', 'Portugal': 'pt', 'Qatar': 'qa', 'Romania': 'ro',
  'Russia': 'ru', 'Rwanda': 'rw', 'Saudi Arabia': 'sa', 'Senegal': 'sn', 'Serbia': 'rs', 'Singapore': 'sg', 'South Africa': 'za',
  'South Korea': 'kr', 'Spain': 'es', 'Sri Lanka': 'lk', 'Sudan': 'sd', 'Sweden': 'se', 'Switzerland': 'ch', 'Taiwan': 'tw',
  'Tajikistan': 'tj', 'Tanzania': 'tz', 'Thailand': 'th', 'Tunisia': 'tn', 'Turkey': 'tr', 'UAE': 'ae', 'Uganda': 'ug',
  'UK': 'gb', 'Ukraine': 'ua', 'Uruguay': 'uy', 'USA': 'us', 'Uzbekistan': 'uz', 'Venezuela': 've', 'Vietnam': 'vn',
  'Zambia': 'zm', 'Zimbabwe': 'zw'
};
// Places that get the neutral marker (a plain painted pennant) instead of a flag. The owner's choice.
const NEUTRAL = new Set(['Taiwan']);

const W = 128, H = 96, COLS = 10;
const dreams = JSON.parse(fs.readFileSync(path.join(root, 'data/dreams.json'), 'utf8'));
const inData = [...new Set(dreams.map(d => d.country))].sort();
const missing = inData.filter(c => !ISO[c] && !NEUTRAL.has(c));
if (missing.length) console.warn('No flag code for: ' + missing.join(', ') + ' (they get the neutral marker; add them to ISO)');
// Only the countries the dreams come from (the site's city list is built from data/dreams.json too).
const names = inData.filter(n => ISO[n] && !NEUTRAL.has(n) && fs.existsSync(path.join(src, ISO[n] + '.svg')));
const svgs = names.map(n => 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(src, ISO[n] + '.svg')).toString('base64'));
const rows = Math.ceil(names.length / COLS);

const { chromium } = require('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<canvas id="c"></canvas>');
const png = await page.evaluate(async ({ svgs, W, H, COLS, rows }) => {
  const c = document.getElementById('c'); c.width = W * COLS; c.height = H * rows;
  const g = c.getContext('2d');
  for (let i = 0; i < svgs.length; i++) {
    const img = new Image(); img.src = svgs[i]; await img.decode();
    g.drawImage(img, (i % COLS) * W, Math.floor(i / COLS) * H, W, H);
  }
  return c.toDataURL('image/png');
}, { svgs, W, H, COLS, rows });
await browser.close();

const out = path.join(root, 'assets/flags');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'flags.png'), Buffer.from(png.split(',')[1], 'base64'));
const countries = {};
names.forEach((n, i) => { countries[n] = { iso: ISO[n], cell: i }; });
fs.writeFileSync(path.join(out, 'flags.json'), JSON.stringify({
  about: 'Small national flags for the globe, built by scripts/build-flags.mjs from flag-icons 7.8.0 (MIT, see LICENSE). Each cell is ' + W + 'x' + H + ' px (4:3). Countries not listed here, and the neutral list, get a plain painted pennant.',
  file: 'flags.png', cell: [W, H], cols: COLS, rows, neutral: [...NEUTRAL], countries
}, null, 1) + '\n');
console.log(`flags.png: ${names.length} flags, ${COLS}x${rows} cells; ${inData.length} countries in the dreams, ${inData.filter(c => countries[c]).length} with a flag`);
