// One-time helper: downloads the game's fonts (Alegreya, Alegreya Sans SC, Noto Sans
// and Outfit, all SIL Open Font License) into public/fonts and writes app/fonts.css, so pages
// never call Google Fonts (which is slow or blocked in some countries).
// Run again only to update the fonts: node scripts/fetch-fonts.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(web, 'public', 'fonts');
const KEEP = new Set(['latin', 'latin-ext', 'cyrillic', 'devanagari', 'vietnamese']);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const url = 'https://fonts.googleapis.com/css2?family=Alegreya:ital,wght@0,500..700;1,700&family=Alegreya+Sans+SC:wght@500;700&family=Noto+Sans:wght@400..600&family=Outfit:wght@300..700&display=swap';

const css = await (await fetch(url, { headers: { 'user-agent': UA } })).text();
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const blocks = [...css.matchAll(/\/\* ([\w-]+) \*\/\s*(@font-face \{[\s\S]*?\})/g)];
let result = '/* Self-hosted copies of Alegreya, Alegreya Sans SC, Noto Sans and Outfit (SIL Open Font License 1.1). Made by scripts/fetch-fonts.mjs. */\n';
const seen = new Map();
for (const [, subset, block] of blocks) {
  if (!KEEP.has(subset)) continue;
  const family = block.match(/font-family: '([^']+)'/)[1];
  const src = block.match(/url\((https:[^)]+)\)/)[1];
  let name = seen.get(src);
  if (!name) {
    const style = /font-style: italic/.test(block) ? '-italic' : '';
    const weight = (block.match(/font-weight: (\d+)/) || [])[1];
    const fixed = /font-weight: \d+;/.test(block) ? `-${weight}` : '';
    name = `${family.toLowerCase().replace(/\s+/g, '-')}${style}${fixed}-${subset}.woff2`;
    const buf = Buffer.from(await (await fetch(src)).arrayBuffer());
    fs.writeFileSync(path.join(out, name), buf);
    seen.set(src, name);
  }
  result += `/* ${subset} */\n` + block.replace(src, `/fonts/${name}`) + '\n';
}
fs.writeFileSync(path.join(web, 'app', 'fonts.css'), result);
console.log(`fetch-fonts: wrote ${seen.size} files to public/fonts and app/fonts.css`);
