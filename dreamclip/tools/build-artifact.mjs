// Copy the page into out/artifact/ for publishing as a Claude artifact.
// Artifacts serve files by extension, so the shared modules go up as .js (imports rewritten to match).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'out', 'artifact');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'lib'), { recursive: true });
fs.mkdirSync(path.join(out, 'storyboards'), { recursive: true });
const fix = s => s.replace(/(['"]\.\/(?:lib\/)?(?:rules|prompt))\.mjs(['"])/g, '$1.js$2');
fs.writeFileSync(path.join(out, 'index.html'), fix(fs.readFileSync(path.join(root, 'public/index.html'), 'utf8')));
for (const f of ['rules', 'prompt']) fs.writeFileSync(path.join(out, 'lib', f + '.js'), fix(fs.readFileSync(path.join(root, 'lib', f + '.mjs'), 'utf8')));
for (const f of fs.readdirSync(path.join(root, 'storyboards'))) if (f.endsWith('.json')) fs.copyFileSync(path.join(root, 'storyboards', f), path.join(out, 'storyboards', f));
const clips = path.join(root, 'out', 'sample-clips');
if (fs.existsSync(clips)) { fs.mkdirSync(path.join(out, 'clips')); for (const f of fs.readdirSync(clips)) if (f.endsWith('.mp4')) fs.copyFileSync(path.join(clips, f), path.join(out, 'clips', f)); }
console.log('artifact files in', path.relative(process.cwd(), out));
