#!/usr/bin/env node
// Small local web server for the dream-to-clip page. Keys stay here, never in the browser.
//   npm start            -> http://localhost:8790
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize } from './lib/rules.mjs';
import { MODELS, DEFAULTS, buildPrompt, requestBody, fitToModel, estimateCost } from './lib/prompt.mjs';
import { config, createTask, getTask, download } from './lib/happywan.mjs';
import { writeStoryboard, claudeReady, MODEL as CLAUDE_MODEL } from './lib/storyboard.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(here, '.env'));
const PORT = Number(process.env.PORT) || 8790;
const OUT = path.join(here, 'out', 'clips');

// Served folders: URL prefix -> folder. Anything else is 404.
const STATIC = [
  ['/lib/', path.join(here, 'lib'), new Set(['rules.mjs', 'prompt.mjs'])],
  ['/storyboards/', path.join(here, 'storyboards'), null],
  ['/out/', path.join(here, 'out'), null],
  ['/clips/', path.join(here, 'out', 'sample-clips'), null],
  ['/', path.join(here, 'public'), null]
];
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.mp4': 'video/mp4', '.css': 'text/css', '.txt': 'text/plain; charset=utf-8' };

const tasks = new Map(); // taskId -> { dir, model, video? }

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
    return serveFile(res, url.pathname);
  } catch (e) {
    send(res, 500, { error: e.message });
  }
});
server.listen(PORT, () => console.log(`dreamclip listening on http://localhost:${PORT}  (Claude: ${claudeReady() ? 'ready' : 'no key'}, video: ${config(process.env, DEFAULTS.model).ready ? 'ready' : 'no key'})`));

async function api(req, res, url) {
  const p = url.pathname;
  if (req.method === 'GET' && p === '/api/status') {
    return send(res, 200, { claude: claudeReady(), claudeModel: CLAUDE_MODEL, video: config(process.env, DEFAULTS.model).ready, models: MODELS, defaults: DEFAULTS });
  }
  if (req.method === 'POST' && p === '/api/storyboard') {
    const b = await body(req);
    if (!claudeReady()) return send(res, 503, { error: 'ANTHROPIC_API_KEY is not set on the server.', code: 'not_configured' });
    if (b.confirmCost !== true) return send(res, 409, { error: 'Writing a storyboard is a paid Claude API call (about $0.05 to $0.10). Confirm first.', code: 'confirm_cost' });
    try {
      const sb = await writeStoryboard(b.dream, b.seconds);
      sb.dream = String(b.dream).trim();
      return send(res, 200, { storyboard: sb, prompt: buildPrompt(sb), cost: estimateCost(DEFAULTS.model, DEFAULTS.resolution, sb.seconds) });
    } catch (e) {
      return send(res, e.code === 'too_short' ? 400 : 502, { error: e.message, code: e.code });
    }
  }
  if (req.method === 'POST' && p === '/api/clip') {
    const b = await body(req);
    const model = MODELS[b.model] ? b.model : DEFAULTS.model;
    let sb;
    try { sb = fitToModel(normalize(b.storyboard, b.storyboard && b.storyboard.seconds), model); } catch (e) { return send(res, 400, { error: e.message }); }
    if (b.storyboard && b.storyboard.dream) sb.dream = String(b.storyboard.dream);
    const prompt = buildPrompt(sb, { pov: b.pov !== false });
    const reqBody = requestBody(prompt, sb, { model, resolution: b.resolution, ratio: b.ratio });
    const cfg = config(process.env, model);
    if (!cfg.ready) return send(res, 503, { error: 'DASHSCOPE_API_KEY and DASHSCOPE_WORKSPACE_ID are not set on the server.', code: 'not_configured', prompt });
    const cost = estimateCost(model, reqBody.parameters.resolution, reqBody.parameters.duration);
    // Paid call: the page must say the person saw the cost and agreed to it.
    if (b.confirmCost !== true) return send(res, 409, { error: 'Confirm the cost first.', code: 'confirm_cost', cost, seconds: reqBody.parameters.duration });
    try {
      const t = await createTask(cfg, reqBody);
      const dir = path.join(OUT, safeId(t.taskId));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'storyboard.json'), JSON.stringify(sb, null, 2) + '\n');
      fs.writeFileSync(path.join(dir, 'prompt.txt'), prompt + '\n');
      fs.writeFileSync(path.join(dir, 'request.json'), JSON.stringify(reqBody, null, 2) + '\n');
      tasks.set(t.taskId, { dir, model });
      return send(res, 200, { taskId: t.taskId, status: t.status, seconds: reqBody.parameters.duration, cost: estimateCost(model, reqBody.parameters.resolution, reqBody.parameters.duration) });
    } catch (e) {
      return send(res, 502, { error: e.message, code: e.code });
    }
  }
  const m = p.match(/^\/api\/clip\/([A-Za-z0-9_-]{1,80})$/);
  if (req.method === 'GET' && m) {
    const id = m[1];
    const known = tasks.get(id) || { dir: path.join(OUT, safeId(id)), model: DEFAULTS.model };
    const file = path.join(known.dir, 'clip.mp4');
    if (fs.existsSync(file)) return send(res, 200, { taskId: id, status: 'SUCCEEDED', video: '/' + path.relative(here, file).split(path.sep).join('/') });
    try {
      const t = await getTask(config(process.env, known.model), id);
      if (t.status === 'SUCCEEDED' && t.videoUrl) {
        await download(t.videoUrl, file);
        fs.writeFileSync(path.join(known.dir, 'result.json'), JSON.stringify(t.raw, null, 2) + '\n');
        return send(res, 200, { taskId: id, status: t.status, video: '/' + path.relative(here, file).split(path.sep).join('/') });
      }
      return send(res, 200, { taskId: id, status: t.status, code: t.code, message: t.message });
    } catch (e) {
      return send(res, 502, { error: e.message, code: e.code });
    }
  }
  send(res, 404, { error: 'not found' });
}

function serveFile(res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return send(res, 404, { error: 'not found' }); }
  for (const [prefix, dir, allow] of STATIC) {
    if (!rel.startsWith(prefix)) continue;
    let name = rel.slice(prefix.length) || 'index.html';
    const file = path.resolve(dir, name);
    if (!file.startsWith(dir + path.sep)) return send(res, 404, { error: 'not found' });
    if (allow && !allow.has(path.basename(file))) return send(res, 404, { error: 'not found' });
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'not found' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    return fs.createReadStream(file).pipe(res);
  }
  send(res, 404, { error: 'not found' });
}

function send(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }
function safeId(id) { return String(id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'task'; }
async function body(req) {
  let s = '';
  for await (const c of req) { s += c; if (s.length > 200000) throw new Error('request too large'); }
  try { return JSON.parse(s || '{}'); } catch { return {}; }
}
function loadEnv(file) {
  if (process.env.DREAMCLIP_NO_DOTENV || !fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
