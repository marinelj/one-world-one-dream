// Dream text -> storyboard, written by Claude through the Anthropic API (Node only).
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { SYSTEM, TRANSITIONS, request, normalize, clampSeconds } from './rules.mjs';

const Shot = z.object({
  start: z.number(),
  end: z.number(),
  from_dream: z.string(),
  picture: z.string(),
  camera: z.string(),
  sound: z.string(),
  transition: z.enum(TRANSITIONS)
});
const Storyboard = z.object({
  title: z.string(),
  dream_language: z.string(),
  tone: z.enum(['sunny', 'dusk', 'uncanny', 'eerie']),
  look: z.string(),
  world: z.string(),
  sound: z.string(),
  shots: z.array(Shot)
});

export const MODEL = process.env.DREAMCLIP_CLAUDE_MODEL || 'claude-opus-5-5';

export function claudeReady(env = process.env) {
  return !!(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN);
}

export class StoryboardError extends Error {
  constructor(message, code) { super(message); this.name = 'StoryboardError'; this.code = code; }
}

let client = null;
function getClient() {
  if (!client) client = new Anthropic(process.env.DREAMCLIP_ANTHROPIC_BASE_URL ? { baseURL: process.env.DREAMCLIP_ANTHROPIC_BASE_URL } : {});
  return client;
}

export async function writeStoryboard(dream, seconds = 20) {
  const text = String(dream || '').trim();
  if (text.length < 12) throw new StoryboardError('Write a little more of the dream first.', 'too_short');
  const target = clampSeconds(seconds);
  let res;
  try {
    res = await getClient().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'medium', format: betaZodOutputFormat(Storyboard) },
      messages: [{ role: 'user', content: request(text, target) }]
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new StoryboardError('Claude API key is missing or wrong (ANTHROPIC_API_KEY).', 'auth');
    if (e instanceof Anthropic.RateLimitError) throw new StoryboardError('Claude is busy (rate limited). Try again in a minute.', 'rate_limited');
    if (e instanceof Anthropic.APIConnectionError) throw new StoryboardError('Could not reach Claude.', 'network');
    if (e instanceof Anthropic.APIError) throw new StoryboardError(`Claude API error ${e.status}: ${e.message}`, 'api');
    throw e;
  }
  if (res.stop_reason === 'refusal') throw new StoryboardError('Claude declined to storyboard this dream.', 'refusal');
  if (res.stop_reason === 'max_tokens') throw new StoryboardError('The storyboard was cut off. Try a shorter dream.', 'max_tokens');
  if (!res.parsed_output) throw new StoryboardError('Claude answered, but not in the storyboard shape.', 'bad_answer');
  return { ...normalize(res.parsed_output, target), by: res.model, usage: res.usage };
}
