// Copies the game (../js, ../data, ../assets) into public/ and reads the game's
// HTML pages into .game/pages.json, so the Next.js pages can show them.
//
// The game code itself stays where it is (the repo root), because the Claude
// artifacts are built from the same files. Runs before `dev` and `build`.
// On Vercel this needs "Include files outside the root directory in the Build
// Step", which is on by default. Cloudflare Workers Builds clones the whole repo, so it just works.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(web, '..');
const pub = path.join(web, 'public');

if (!fs.existsSync(path.join(repo, 'js', 'walk.js'))) {
  console.error(`sync-game: cannot find the game at ${repo}/js.\n` +
    'On Vercel, open Project Settings > Build and Deployment > Root Directory and turn on ' +
    '"Include files outside the root directory in the Build Step".');
  process.exit(1);
}

// 1. Static game files. assets/previews holds review pictures and assets/concepts holds
// Blender source files, so both are skipped.
const SKIP = new Set(['previews', 'concepts']);
const copies = [
  ['js', 'js', () => true],
  ['data', 'data', () => true],
  ['assets', 'assets', src => !src.split(path.sep).some(part => SKIP.has(part))]
];
let files = 0;
for (const [from, to, keep] of copies) {
  const dest = path.join(pub, to);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(path.join(repo, from), dest, {
    recursive: true,
    filter: src => { const ok = keep(src); if (ok && fs.statSync(src).isFile()) files++; return ok; }
  });
}

// 2. The game pages: styles, body markup and scripts in their original order.
const PAGES = { globe: 'index.html', walk: 'dreamwalk.html', cliff: 'cliffdream.html', street: 'maskdream.html' };
const pages = {};
for (const [key, file] of Object.entries(PAGES)) {
  const html = fs.readFileSync(path.join(repo, file), 'utf8');
  const title = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || 'OneDream';
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]);
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (!bodyMatch) throw new Error(`sync-game: ${file} has no <body>`);
  const scripts = [];
  const body = bodyMatch[1]
    .replace(/<script([^>]*)>([\s\S]*?)<\/script>/gi, (_, attrs, code) => {
      const src = (attrs.match(/\bsrc="([^"]+)"/i) || [])[1];
      scripts.push(src ? { src: '/' + src.replace(/^\.?\//, '') } : { code });
      return '';
    })
    .replace(/<link[^>]+fonts\.googleapis[^>]*>/gi, '')
    .trim();
  pages[key] = { file, title, styles, body, scripts };
}
fs.mkdirSync(path.join(web, '.game'), { recursive: true });
fs.writeFileSync(path.join(web, '.game', 'pages.json'), JSON.stringify(pages));

console.log(`sync-game: copied ${files} game files into public/ and read ${Object.keys(pages).length} pages.`);
