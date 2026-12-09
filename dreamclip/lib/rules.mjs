// Storyboard rules shared by Node (Claude API) and the browser (Claude in the artifact).
// No Node-only imports here: the page loads this file as an ES module.

export const TONES = {
  sunny: 'Warm, safe and bright: soft daylight, clear colours, gentle movement.',
  dusk: 'Wistful and quiet: low golden-violet light, long shadows, slow movement.',
  uncanny: 'Almost normal but wrong: flat grey light, too still, odd scale, colours slightly off.',
  eerie: 'Nightmare: dark, cold light, deep shadows, threat close by, slow dread.'
};

export const TRANSITIONS = ['opening', 'cut', 'dissolve', 'match cut', 'morph', 'whip pan', 'fade to black', 'fade to white'];

export const SYSTEM = `You turn one person's night dream into a storyboard for a short video clip. A video model renders the whole clip in one pass from your storyboard, with sound. Nobody edits it afterwards, so the storyboard must be complete and concrete.

Rules
1. Follow the dream, in its order. Every event, place, person, animal, object, colour and feeling the dreamer wrote appears on screen, in the order they wrote it. Do not add new events, characters or plot. Add only what a camera needs to show what was written: light, weather, textures, the look of a place the dream names but does not describe.
2. In "from_dream", each shot copies the exact words of the dream it shows (original language, verbatim). Together the shots cover the whole dream from start to end, nothing skipped, nothing repeated. Lines that are not part of the dream itself (for example "Last night I had this dream" or "This is the 35th time") belong to no shot, except that waking up is shown when the dream says the dreamer woke.
3. Point of view: the camera is the dreamer's eyes. The dreamer is never seen (no face, no body, no reflection) unless the dream says they saw themselves. Their hands may appear when they touch or hold something.
4. Dream logic: when the dream changes place or time without explanation, change it on screen the same way (cut, morph, dissolve). Do not invent a journey between places.
5. Tone, one of: sunny (warm, safe, bright), dusk (wistful, quiet, golden-violet), uncanny (almost normal but wrong), eerie (nightmare). Nightmares stay frightening: show what the dreamer feared as they described it, without softening it, and without adding gore they did not describe.
6. Write "picture", "camera" and "sound" in plain, concrete, visual English: what is on screen and where, what moves and how, colours, light. Show feelings through what is seen and heard, not by naming them. No text, signs or subtitles on screen.
7. Sound: ambient sound and effects for each shot. Spoken words only when the dream gives them (then quote them in the dream's language). No music unless the dream mentions music.
8. Timing: shots run back to back from 0 seconds. Each shot lasts 2 to 8 seconds; give slow or important moments more time. The last shot ends at the target length.
9. "look" sets one visual style for the whole clip (medium, palette, light, lens). Cinematic and photoreal unless the dream suggests another look. "world" lists what must stay the same across shots: places, each person's age, look and clothes, key objects and their colours.
10. "title" is 2 to 6 words in English. "dream_language" is the language the dream is written in.`;

export const SHAPE = `{"title":"","dream_language":"","tone":"sunny|dusk|uncanny|eerie","look":"","world":"","sound":"","shots":[{"start":0,"end":4,"from_dream":"","picture":"","camera":"","sound":"","transition":"${TRANSITIONS.join('|')}"}]}`;

// The user turn for the Claude API (structured output gives the shape).
export function request(dream, seconds) {
  const t = clampSeconds(seconds);
  return `Dream:\n<<<\n${String(dream).trim()}\n>>>\nTarget length: ${t} seconds.`;
}

// One prompt string for the artifact's Claude (no system field, no schema): rules + shape.
export function samplePrompt(dream, seconds) {
  return `${SYSTEM}\n\n${request(dream, seconds)}\n\nReply with JSON only, in this shape:\n${SHAPE}`;
}

export function clampSeconds(s) {
  const n = Math.round(Number(s) || 20);
  return Math.max(5, Math.min(45, n));
}

const str = v => (typeof v === 'string' ? v.trim() : '');
const r1 = x => Math.round(x * 10) / 10;

// Make any storyboard safe to render: known tone and transitions, shots back to back from 0,
// each 1.5 s or more, last shot ending at a whole number of seconds (the video API wants an integer).
export function normalize(sb, seconds) {
  if (!sb || !Array.isArray(sb.shots)) throw new Error('storyboard has no shots');
  const shots = sb.shots.filter(s => s && (str(s.picture) || str(s.from_dream))).slice(0, 12);
  if (!shots.length) throw new Error('storyboard has no usable shots');
  const lens = shots.map(s => {
    const d = Number(s.end) - Number(s.start);
    return Number.isFinite(d) && d > 0 ? d : 4;
  });
  const sum = lens.reduce((a, b) => a + b, 0);
  const total = seconds == null ? Math.max(2, Math.round(sum)) : clampSeconds(seconds);
  const k = total / sum;
  let t = 0;
  const out = shots.map((s, i) => {
    const len = Math.max(1.5, lens[i] * k);
    const start = r1(t);
    t += len;
    return {
      start,
      end: r1(t),
      from_dream: str(s.from_dream),
      picture: str(s.picture),
      camera: str(s.camera) || 'First-person view at eye height, slow handheld drift.',
      sound: str(s.sound),
      transition: i === 0 ? 'opening' : (TRANSITIONS.includes(s.transition) && s.transition !== 'opening' ? s.transition : 'cut')
    };
  });
  // Rounding and the 1.5 s floor can push the end past the total: pull every shot back in proportion.
  const end = out[out.length - 1].end;
  if (Math.abs(end - total) > 0.05) {
    const f = total / end;
    out.forEach((s, i) => { s.start = i ? r1(s.start * f) : 0; s.end = r1(s.end * f); });
    out[out.length - 1].end = total;
  }
  const o = {
    title: str(sb.title) || 'Untitled dream',
    dream_language: str(sb.dream_language),
    tone: TONES[sb.tone] ? sb.tone : 'dusk',
    look: str(sb.look),
    world: str(sb.world),
    sound: str(sb.sound),
    shots: out,
    seconds: total
  };
  if (str(sb.dream)) o.dream = str(sb.dream);
  // Optional: a dream whose mood changes on the way (a happy morning that turns strange) can say so in its own words.
  if (str(sb.mood)) o.mood = str(sb.mood);
  return o;
}

// Pull the first JSON object out of a model's text answer.
export function parseJSON(text) {
  const raw = String(text || '');
  const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('no JSON in answer');
  return JSON.parse(raw.slice(a, b + 1));
}

export function slug(s) {
  return String(s || 'dream').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'dream';
}
