#!/usr/bin/env node
// Dream text -> storyboard (Claude) -> video clip (HappyWan), from the command line.
//
//   node make.mjs "I was standing at the edge of a cliff..."     full run
//   node make.mjs --file dream.txt --seconds 25                   dream from a file
//   node make.mjs --storyboard storyboards/cliff-wave.json        skip Claude, use a saved storyboard
//   node make.mjs ... --dry-run                                   storyboard + prompt + cost, no video call
//   Paid calls (Claude API, video) only run with --yes. Without it the cost is shown and nothing is spent.
//   node make.mjs --resume <task_id> --out out/<folder>           pick up a task that is still rendering
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize, slug } from './lib/rules.mjs';
import { MODELS, DEFAULTS, buildPrompt, requestBody, fitToModel, estimateCost, estimateCostCNY } from './lib/prompt.mjs';
import { config, createTask, waitTask, download } from './lib/happywan.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(here, '.env'));

const args = parseArgs(process.argv.slice(2));
if (args.help) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 9).map(l => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }

const model = args.model || DEFAULTS.model;
if (!MODELS[model]) die(`Unknown model "${model}". Known: ${Object.keys(MODELS).join(', ')}`);
const opts = { model, resolution: args.res || DEFAULTS.resolution, ratio: args.ratio || DEFAULTS.ratio, seed: args.seed };
const log = (...a) => console.log(...a);

try { await main(); } catch (e) { die(e.message); }

async function main() {
  if (args.resume) return finish(args.resume, outDir(args.out || `out/resume-${args.resume.slice(0, 8)}`));

  let sb, dream = '';
  if (args.storyboard) {
    sb = normalize(JSON.parse(fs.readFileSync(args.storyboard, 'utf8')), args.seconds != null ? args.seconds : null);
    log(`Storyboard from ${args.storyboard}`);
  } else {
    dream = args.file ? fs.readFileSync(args.file, 'utf8') : args._.join(' ');
    if (!dream.trim()) die('Give the dream as text, --file, or --storyboard. --help for usage.');
    const { writeStoryboard, claudeReady, MODEL } = await import('./lib/storyboard.mjs');
    if (!claudeReady()) die('ANTHROPIC_API_KEY is not set, so Claude cannot write the storyboard. Set it, or pass --storyboard <file>.');
    if (!args.yes) die(`Writing the storyboard is a paid Claude API call (${MODEL}, about $0.05 to $0.10). Nothing was spent. Run again with --yes to go ahead, or pass --storyboard <file>.`);
    log(`Claude (${MODEL}) is writing the storyboard...`);
    sb = await writeStoryboard(dream, args.seconds || 20);
  }
  sb = fitToModel(sb, model);
  const prompt = buildPrompt(sb, { pov: !args['no-pov'] });
  const body = requestBody(prompt, sb, opts);
  const usd = estimateCost(model, body.parameters.resolution, body.parameters.duration);
  const beijing = /\/\/dashscope\.aliyuncs\.com|cn-beijing/.test(config(process.env, model).base);
  const cny = beijing ? estimateCostCNY(model, body.parameters.resolution, body.parameters.duration) : null;
  const costText = cny != null ? `about ${cny.toFixed(2)} CNY (China price list)` : usd != null ? `about $${usd.toFixed(2)}` : 'price unknown, check the console';

  const dir = outDir(args.out || `out/${slug(sb.title)}-${stamp()}`);
  if (dream) fs.writeFileSync(path.join(dir, 'dream.txt'), dream.trim() + '\n');
  fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify(sb, null, 2) + '\n');
  fs.writeFileSync(path.join(dir, 'prompt.txt'), prompt + '\n');
  fs.writeFileSync(path.join(dir, 'request.json'), JSON.stringify(body, null, 2) + '\n');

  log(`\n"${sb.title}" | ${sb.tone} | ${sb.shots.length} shots | ${sb.seconds} s`);
  sb.shots.forEach((s, i) => log(`  ${i + 1}. ${s.start}-${s.end} s  ${s.from_dream || '(no dream words)'}`));
  log(`\nModel ${model}, ${body.parameters.resolution}, ${body.parameters.ratio}, ${body.parameters.duration} s. Estimated cost: ${costText}`);
  log(`Saved storyboard, prompt and request in ${path.relative(process.cwd(), dir) || '.'}`);
  if (args['dry-run']) { log('\nDry run: no video requested. Prompt:\n'); log(prompt); return; }
  if (!args.yes) { log(`\nNot sent: the video is a paid call (${costText}). Nothing was spent. Run again with --yes to make it.`); return; }

  const cfg = config(process.env, model);
  if (!cfg.ready) die('DASHSCOPE_API_KEY and DASHSCOPE_WORKSPACE_ID are not set (see README). The storyboard and prompt are saved.');
  const task = await createTask(cfg, body);
  fs.writeFileSync(path.join(dir, 'task.json'), JSON.stringify({ ...task, model, created: new Date().toISOString() }, null, 2) + '\n');
  log(`\nVideo task ${task.taskId} started. Rendering usually takes 1 to 5 minutes; checking every 15 s.`);
  return finish(task.taskId, dir, cfg);
}

async function finish(taskId, dir, cfg = config(process.env, model)) {
  const t = await waitTask(cfg, taskId, {
    interval: Number(args.interval) || 15000,
    onStatus: (s, ms) => log(`  ${Math.round(ms / 1000)} s: ${s.status}`)
  });
  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(t.raw, null, 2) + '\n');
  if (t.status !== 'SUCCEEDED') die(`Video task ended ${t.status}${t.code ? `: ${t.code} ${t.message || ''}` : ''}`);
  const file = path.join(dir, 'clip.mp4');
  const bytes = await download(t.videoUrl, file);
  log(`\nDone: ${path.relative(process.cwd(), file)} (${(bytes / 1048576).toFixed(1)} MB)`);
}

function outDir(d) { const p = path.isAbsolute(d) ? d : path.join(here, d); fs.mkdirSync(p, { recursive: true }); return p; }
function stamp() { return new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-'); }
function die(m) { console.error(`\n${m}`); process.exit(1); }

function parseArgs(a) {
  const o = { _: [] };
  const flags = new Set(['dry-run', 'no-pov', 'help', 'yes']);
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k === '-h') { o.help = true; continue; }
    if (!k.startsWith('--')) { o._.push(k); continue; }
    const name = k.slice(2);
    if (flags.has(name)) o[name] = true; else o[name] = a[++i];
  }
  if (o.seconds != null) o.seconds = Number(o.seconds);
  return o;
}

// Minimal .env reader (KEY=value lines), so keys never need to be typed into commands.
function loadEnv(file) {
  if (process.env.DREAMCLIP_NO_DOTENV || !fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
