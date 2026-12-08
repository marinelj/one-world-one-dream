// Offline end-to-end test: fake Claude + fake Model Studio servers, then the real CLI and server code against them.
// Spends nothing. Run: npm test
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { normalize, samplePrompt, parseJSON } from '../lib/rules.mjs';
import { buildPrompt, requestBody, fitToModel, estimateCost } from '../lib/prompt.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const seen = { claude: [], video: [] };
let polls = 0;

const STORY = JSON.parse(fs.readFileSync(path.join(root, 'storyboards/cliff-wave.json'), 'utf8'));
delete STORY.dream;

// --- unit checks -------------------------------------------------------------
{
  const sb = normalize({ ...STORY, tone: 'weird', shots: STORY.shots.map(s => ({ ...s, transition: 'zoom' })) }, 30);
  assert.equal(sb.tone, 'dusk');
  assert.equal(sb.shots[0].start, 0);
  assert.equal(sb.shots.at(-1).end, 30);
  assert.equal(sb.shots[0].transition, 'opening');
  assert.ok(sb.shots.slice(1).every(s => s.transition === 'cut'));
  for (let i = 1; i < sb.shots.length; i++) assert.equal(sb.shots[i].start, sb.shots[i - 1].end);
  const tiny = normalize({ shots: [{ start: 0, end: 0.2, picture: 'a' }, { start: 0, end: 9, picture: 'b' }] }, 6);
  assert.equal(tiny.shots.at(-1).end, 6);
  assert.ok(tiny.shots[0].end - tiny.shots[0].start >= 1);
  const hh = fitToModel(normalize(STORY, 40), 'happyhorse-1.1-t2v');
  assert.equal(hh.seconds, 15);
  assert.equal(hh.shots.at(-1).end, 15);
  const body = requestBody(buildPrompt(hh), hh, { model: 'happyhorse-1.1-t2v', resolution: '720P', ratio: '9:16' });
  assert.deepEqual(body.parameters, { resolution: '720P', ratio: '9:16', duration: 15, watermark: false });
  assert.equal(estimateCost('happywan', '720P', 20), 2);
  assert.ok(samplePrompt('I fell.', 20).includes('Reply with JSON only'));
  assert.equal(parseJSON('Sure!\n{"a":{"b":1}}\nDone').a.b, 1);
  assert.throws(() => normalize({ shots: [] }));
  console.log('ok  unit: normalize, fit, request body, cost, parse');
}

// --- fake servers ------------------------------------------------------------
const read = req => new Promise(r => { let b = ''; req.on('data', c => b += c); req.on('end', () => r(b)); });
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

const claude = http.createServer(async (req, res) => {
  const body = JSON.parse(await read(req));
  seen.claude.push({ url: req.url, headers: req.headers, body });
  json(res, 200, {
    id: 'msg_test', type: 'message', role: 'assistant', model: body.model,
    content: [{ type: 'text', text: JSON.stringify({ ...STORY, title: 'From fake Claude' }) }],
    stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 }
  });
});

const video = http.createServer(async (req, res) => {
  const body = req.method === 'POST' ? JSON.parse(await read(req)) : null;
  seen.video.push({ method: req.method, url: req.url, headers: req.headers, body });
  // The finished video is a presigned link: no Authorization header (our client must not send the key there).
  if (req.url === '/files/clip.mp4') { assert.equal(req.headers.authorization, undefined); res.writeHead(200, { 'Content-Type': 'video/mp4' }); return res.end(Buffer.from('fake-mp4-bytes')); }
  if (req.headers.authorization !== 'Bearer test-key') return json(res, 401, { code: 'InvalidApiKey', message: 'bad key' });
  if (req.method === 'POST' && req.url.endsWith('/video-generation/video-synthesis')) {
    if (req.headers['x-dashscope-async'] !== 'enable') return json(res, 400, { code: 'InvalidParameter', message: 'current user api does not support synchronous calls' });
    return json(res, 200, { request_id: 'r1', output: { task_id: 'task-123', task_status: 'PENDING' } });
  }
  if (req.method === 'GET' && req.url === '/api/v1/tasks/task-123') {
    polls++;
    const status = polls < 2 ? 'PENDING' : polls < 3 ? 'RUNNING' : 'SUCCEEDED';
    const output = { task_id: 'task-123', task_status: status };
    if (status === 'SUCCEEDED') output.video_url = `http://127.0.0.1:${video.address().port}/files/clip.mp4`;
    return json(res, 200, { request_id: 'r2', output, usage: { duration: 20, SR: 720 } });
  }
  json(res, 404, { code: 'NotFound', message: req.url });
});

await new Promise(r => claude.listen(0, '127.0.0.1', r));
await new Promise(r => video.listen(0, '127.0.0.1', r));
const env = {
  ...process.env,
  DREAMCLIP_NO_DOTENV: '1', // never read the real keys in .env during tests
  ANTHROPIC_API_KEY: 'test', DREAMCLIP_ANTHROPIC_BASE_URL: `http://127.0.0.1:${claude.address().port}`,
  DASHSCOPE_API_KEY: 'test-key', DASHSCOPE_BASE_URL: `http://127.0.0.1:${video.address().port}`, DASHSCOPE_WORKSPACE_ID: ''
};

function run(args, extraEnv = {}) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, ['make.mjs', ...args], { cwd: root, env: { ...env, ...extraEnv } });
    let out = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
    p.on('close', code => resolve({ code, out }));
  });
}

const outRel = 'out/test-run';
fs.rmSync(path.join(root, outRel), { recursive: true, force: true });

// --- full CLI run: dream text -> fake Claude -> fake video API -> clip.mp4 ----
{
  const no = await run(['I was standing at the edge of a cliff and the ground just gave way.', '--out', 'out/test-noyes']);
  assert.equal(no.code, 1); assert.match(no.out, /paid Claude API call/); assert.equal(seen.claude.length, 0);
  const no2 = await run(['--storyboard', 'storyboards/cliff-wave.json', '--out', 'out/test-noyes']);
  assert.equal(no2.code, 0); assert.match(no2.out, /Not sent: the video is a paid call \(about \$2\.00\)/); assert.equal(seen.video.length, 0);
  console.log('ok  cli: without --yes nothing paid is called, cost shown');
  const r = await run(['I was standing at the edge of a cliff and the ground just gave way.', '--seconds', '20', '--interval', '50', '--out', outRel, '--yes']);
  assert.equal(r.code, 0, r.out);
  const c = seen.claude[0];
  assert.ok(c.url.startsWith('/v1/messages'), c.url);
  assert.equal(c.body.model, 'claude-opus-5-5');
  assert.equal(c.body.fallbacks, 'default');
  assert.match(c.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.equal(c.body.output_config.format.type, 'json_schema');
  assert.equal(c.body.output_config.effort, 'medium');
  assert.ok(c.body.system.includes('Follow the dream, in its order'));
  const v = seen.video.find(x => x.method === 'POST');
  assert.equal(v.body.model, 'happywan');
  assert.equal(v.body.parameters.duration, 20);
  assert.equal(v.body.parameters.audio, true);
  assert.ok(v.body.input.prompt.includes('Shot 5 (17-20 s)'));
  const dir = path.join(root, outRel);
  for (const f of ['dream.txt', 'storyboard.json', 'prompt.txt', 'request.json', 'task.json', 'result.json', 'clip.mp4']) assert.ok(fs.existsSync(path.join(dir, f)), f);
  assert.equal(fs.readFileSync(path.join(dir, 'clip.mp4'), 'utf8'), 'fake-mp4-bytes');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'storyboard.json'))).title, 'From fake Claude');
  console.log('ok  cli: dream -> Claude storyboard -> video task -> 3 polls -> clip.mp4');
}

// --- missing keys give a clear message and still save the storyboard ----------
{
  const r = await run(['--storyboard', 'storyboards/grandmother-flying.json', '--out', 'out/test-nokey', '--yes'], { DASHSCOPE_API_KEY: '', DASHSCOPE_BASE_URL: '' });
  assert.equal(r.code, 1);
  assert.match(r.out, /DASHSCOPE_API_KEY and DASHSCOPE_WORKSPACE_ID are not set/);
  assert.ok(fs.existsSync(path.join(root, 'out/test-nokey/prompt.txt')));
  const r2 = await run(['some dream text that is long enough', '--yes'], { ANTHROPIC_API_KEY: '' });
  assert.equal(r2.code, 1);
  assert.match(r2.out, /ANTHROPIC_API_KEY is not set/);
  const r3 = await run(['--storyboard', 'storyboards/grandmother-flying.json', '--out', 'out/test-badkey', '--yes'], { DASHSCOPE_API_KEY: 'wrong' });
  assert.equal(r3.code, 1);
  assert.match(r3.out, /InvalidApiKey/);
  console.log('ok  cli: missing or wrong keys explained, storyboard kept');
}

// --- web server: storyboard, clip start, poll, download ------------------------
{
  const port = 18790 + Math.floor(Math.random() * 500);
  polls = 0;
  const srv = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...env, PORT: String(port) } });
  let log = ''; srv.stdout.on('data', d => log += d); srv.stderr.on('data', d => log += d);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50 && !log.includes('listening'); i++) await new Promise(r => setTimeout(r, 100));
  const get = async u => (await fetch(base + u)).json();
  const post = async (u, b) => { const r = await fetch(base + u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; };
  try {
    const st = await get('/api/status');
    assert.equal(st.claude, true); assert.equal(st.video, true);
    const page = await fetch(base + '/'); assert.equal(page.status, 200); assert.match(await page.text(), /Type your dream/);
    const sbs = await get('/storyboards/index.json'); assert.ok(sbs.samples.some(s => s.id === 'cliff-wave'));
    assert.equal((await get('/storyboards/cliff-wave.json')).tone, 'eerie');
    assert.equal((await fetch(base + '/lib/rules.mjs')).status, 200);
    assert.equal((await fetch(base + '/lib/storyboard.mjs')).status, 404);
    const n0 = seen.claude.length, v0 = seen.video.length;
    assert.equal((await post('/api/storyboard', { dream: 'I was standing at the edge of a cliff.', seconds: 20 })).status, 409);
    assert.equal((await post('/api/clip', { storyboard: STORY, model: 'happywan' })).status, 409);
    assert.equal(seen.claude.length, n0); assert.equal(seen.video.length, v0);
    const s1 = await post('/api/storyboard', { dream: 'I was standing at the edge of a cliff.', seconds: 20, confirmCost: true });
    assert.equal(s1.status, 200, JSON.stringify(s1.body));
    assert.equal(s1.body.storyboard.seconds, 20);
    assert.ok(s1.body.prompt.includes('Shot 1'));
    assert.equal(s1.body.cost, 2);
    const c1 = await post('/api/clip', { storyboard: s1.body.storyboard, model: 'happywan', resolution: '720P', ratio: '16:9', confirmCost: true });
    assert.equal(c1.status, 200, JSON.stringify(c1.body));
    let t; for (let i = 0; i < 10; i++) { t = await get('/api/clip/' + c1.body.taskId); if (t.status === 'SUCCEEDED') break; }
    assert.equal(t.status, 'SUCCEEDED');
    const vid = await fetch(base + t.video); assert.equal(await vid.text(), 'fake-mp4-bytes');
    const bad = await post('/api/clip', { storyboard: { shots: [] }, confirmCost: true }); assert.equal(bad.status, 400);
    const trav = await fetch(base + '/out/..%2Fpackage.json'); assert.equal(trav.status, 404);
    console.log('ok  server: page, samples, storyboard, clip, poll, video file, bad input, path guard');
  } finally { srv.kill(); }
}

claude.close(); video.close();
for (const d of ['out/test-noyes', 'out/test-run', 'out/test-nokey', 'out/test-badkey', 'out/clips/task-123']) fs.rmSync(path.join(root, d), { recursive: true, force: true });
console.log('\nall tests passed');
