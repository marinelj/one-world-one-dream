// Storyboard -> one text prompt for the video model, plus the model table and a cost estimate.
// Browser-safe (the page imports it too).
import { TONES } from './rules.mjs';

// Video models on Alibaba Cloud Model Studio that take a text prompt.
// Prices: USD per output second, Singapore (international) price list as of 2026-12-08.
// null = not checked; see the Model Studio console for current prices.
export const MODELS = {
  'happywan': { label: 'HappyWan', min: 2, max: 45, res: ['480P', '720P', '1080P'], ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'], price: { '480P': 0.05, '720P': 0.10, '1080P': 0.20 } },
  'happywan-prime': { label: 'HappyWan Prime (faster)', min: 2, max: 45, res: ['480P', '720P', '1080P'], ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'], price: { '480P': 0.068, '720P': 0.14, '1080P': 0.28 } },
  'happywan-prime-us': { label: 'HappyWan Prime, US region', min: 2, max: 45, res: ['480P', '720P', '1080P'], ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'], price: null, region: 'us-east-1' },
  'happyhorse-1.1-t2v': { label: 'HappyHorse 1.1 (15 s max)', min: 3, max: 15, res: ['480P', '720P', '1080P'], ratios: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', '9:21', '4:5', '5:4'], price: null },
  'wan2.7-t2v': { label: 'Wan 2.7 (15 s max)', min: 2, max: 15, res: ['720P', '1080P'], ratios: ['16:9', '9:16', '1:1', '4:3', '3:4'], price: null }
};
export const DEFAULTS = { model: 'happywan', resolution: '720P', ratio: '16:9' };

export function modelInfo(id) {
  const m = MODELS[id];
  if (!m) throw new Error(`unknown model "${id}" (known: ${Object.keys(MODELS).join(', ')})`);
  return m;
}

const fmt = n => (Math.round(n * 10) / 10).toString();

// Squeeze a storyboard into the model's length limits (keeps shot proportions).
export function fitToModel(sb, modelId) {
  const m = modelInfo(modelId);
  const total = Math.max(m.min, Math.min(m.max, Math.round(sb.seconds)));
  if (total === sb.seconds) return sb;
  const f = total / sb.seconds;
  const shots = sb.shots.map(s => ({ ...s, start: Math.round(s.start * f * 10) / 10, end: Math.round(s.end * f * 10) / 10 }));
  shots[shots.length - 1].end = total;
  return { ...sb, shots, seconds: total };
}

export function buildPrompt(sb, opts = {}) {
  const pov = opts.pov !== false;
  const lines = [];
  lines.push(`A dream${pov ? ', seen through the dreamer\'s own eyes' : ''}. One continuous dream film, ${sb.shots.length} shot${sb.shots.length > 1 ? 's' : ''}, ${sb.seconds} seconds in total.`);
  if (sb.look) lines.push(`Look: ${sb.look}`);
  lines.push(sb.mood ? `Mood: ${sb.mood}` : `Mood (${sb.tone}): ${TONES[sb.tone] || ''}`);
  if (sb.world) lines.push(`Keep the same in every shot: ${sb.world}`);
  if (pov) lines.push('Camera: first-person point of view at eye height, like the dreamer\'s own eyes. The dreamer\'s face and body are never shown; only their hands, when they touch or hold something.');
  if (sb.sound) lines.push(`Sound: ${sb.sound}`);
  lines.push('Dream logic: places may change without travel, as written below. No subtitles, no captions, no on-screen text, no logos.');
  lines.push('');
  sb.shots.forEach((s, i) => {
    const how = i === 0 ? 'Opening' : s.transition.charAt(0).toUpperCase() + s.transition.slice(1);
    const parts = [`Shot ${i + 1} (${fmt(s.start)}-${fmt(s.end)} s). ${how}.`];
    if (s.camera) parts.push(`Camera: ${s.camera}`);
    if (s.picture) parts.push(`On screen: ${s.picture}`);
    if (s.sound) parts.push(`Sound: ${s.sound}`);
    lines.push(parts.join(' '));
  });
  return lines.join('\n');
}

// Request body for POST .../video-generation/video-synthesis.
export function requestBody(prompt, sb, o = {}) {
  const model = o.model || DEFAULTS.model;
  const m = modelInfo(model);
  const resolution = m.res.includes(o.resolution) ? o.resolution : (m.res.includes(DEFAULTS.resolution) ? DEFAULTS.resolution : m.res[0]);
  const ratio = m.ratios.includes(o.ratio) ? o.ratio : DEFAULTS.ratio;
  const duration = Math.max(m.min, Math.min(m.max, Math.round(sb.seconds)));
  const parameters = { resolution, ratio, duration, watermark: false };
  if (model.startsWith('happywan')) parameters.audio = true;
  if (model.startsWith('wan2.7')) parameters.prompt_extend = false; // the storyboard is already the full prompt
  if (o.seed != null) parameters.seed = o.seed | 0;
  return { model, input: { prompt }, parameters };
}

// China (Beijing) price list, CNY per output second (2026-12-08). Only models checked so far.
export const PRICE_CNY = { 'happywan': { '480P': 0.30, '720P': 0.60, '1080P': 1.20 } };
export function estimateCostCNY(modelId, resolution, seconds) {
  const p = PRICE_CNY[modelId] && PRICE_CNY[modelId][resolution];
  return p == null ? null : Math.round(p * seconds * 100) / 100;
}

export function estimateCost(modelId, resolution, seconds) {
  const m = modelInfo(modelId);
  const p = m.price && m.price[resolution];
  return p == null ? null : Math.round(p * seconds * 100) / 100;
}
