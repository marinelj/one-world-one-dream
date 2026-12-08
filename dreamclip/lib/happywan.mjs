// Alibaba Cloud Model Studio video API (HappyWan, HappyHorse, Wan): create a task, poll it, download the MP4.
// Docs: https://www.alibabacloud.com/help/en/model-studio/happywan-video-generation-api-reference
import fs from 'node:fs';
import path from 'node:path';
import { MODELS } from './prompt.mjs';

const SYNTH = '/api/v1/services/aigc/video-generation/video-synthesis';

// The key, workspace and region must all belong to the same Model Studio region.
export function config(env = process.env, model) {
  const key = env.DASHSCOPE_API_KEY || '';
  const workspace = env.DASHSCOPE_WORKSPACE_ID || '';
  const region = (MODELS[model] && MODELS[model].region) || env.DASHSCOPE_REGION || 'ap-southeast-1';
  const base = (env.DASHSCOPE_BASE_URL || (workspace ? `https://${workspace}.${region}.maas.aliyuncs.com` : '')).replace(/\/+$/, '');
  return { key, base, region, ready: !!(key && base) };
}

export class VideoApiError extends Error {
  constructor(message, info = {}) { super(message); this.name = 'VideoApiError'; Object.assign(this, info); }
}

async function call(cfg, method, url, body) {
  if (!cfg.ready) throw new VideoApiError('Video API is not set up: DASHSCOPE_API_KEY and DASHSCOPE_WORKSPACE_ID are needed.', { code: 'not_configured' });
  const headers = { Authorization: `Bearer ${cfg.key}` };
  if (body) { headers['Content-Type'] = 'application/json'; headers['X-DashScope-Async'] = 'enable'; }
  let res;
  try {
    res = await fetch(cfg.base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new VideoApiError(`Could not reach the video API (${e.cause?.code || e.message}).`, { code: 'network' });
  }
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok) {
    const code = data?.code || `http_${res.status}`;
    throw new VideoApiError(`${code}: ${data?.message || text.slice(0, 200)}`, { code, status: res.status, requestId: data?.request_id });
  }
  return data || {};
}

export async function createTask(cfg, body) {
  const d = await call(cfg, 'POST', SYNTH, body);
  const id = d.output?.task_id;
  if (!id) throw new VideoApiError('The video API answered without a task id.', { code: 'no_task', data: d });
  return { taskId: id, status: d.output.task_status, requestId: d.request_id };
}

export async function getTask(cfg, taskId) {
  const d = await call(cfg, 'GET', `/api/v1/tasks/${encodeURIComponent(taskId)}`);
  const o = d.output || {};
  return { taskId, status: o.task_status || 'UNKNOWN', videoUrl: o.video_url || null, code: o.code, message: o.message, usage: d.usage || o.usage || null, raw: d };
}

const DONE = new Set(['SUCCEEDED', 'FAILED', 'CANCELED', 'UNKNOWN']);
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Poll every `interval` ms (the docs suggest about 15 s) until the task ends.
export async function waitTask(cfg, taskId, { interval = 15000, timeout = 20 * 60000, onStatus } = {}) {
  const t0 = Date.now();
  for (;;) {
    const t = await getTask(cfg, taskId);
    if (onStatus) onStatus(t, Date.now() - t0);
    if (DONE.has(t.status)) return t;
    if (Date.now() - t0 > timeout) throw new VideoApiError(`Task ${taskId} still ${t.status} after ${Math.round(timeout / 60000)} min. Resume later with --resume ${taskId} (task ids last 24 h).`, { code: 'timeout', taskId });
    await sleep(interval);
  }
}

// The video URL is valid for 24 hours, so save the file right away.
export async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new VideoApiError(`Download failed (HTTP ${res.status}).`, { code: 'download' });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(file, buf);
  return buf.length;
}
