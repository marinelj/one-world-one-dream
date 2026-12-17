"""Dream text -> finished clip, every step by itself (stdlib only, python 3.9 ok).

  1. director  Qwen4-Max (Model Studio) writes the storyboard, 3 still prompts and 3 clip prompts (JSON).
  2. stills    Nano Banana 3 (Gemini API) draws the 3 stills, 2K 16:9. Stills 2-3 get still 1 as a style reference.
  3. clips     HappyWan (Model Studio) turns each still into a clip: first frame = its still, and last frame = the
               next still when the director says the action flows straight on (no place jump).
  4. join      ffmpeg joins the clips (skipped when ffmpeg is missing).

The dreamer's choices (data/film-options.json, the same list as the website): a film style (rule 9a: plain genre words),
how the people look (rule 9b), and where it takes place, the tone, the language of the voices, whether the dream keeps
coming back, and the dreamer's age, gender and work (rule 9c). The director is told all of them, and the pipeline also
adds each one word for word to every still and clip prompt (art_lines), so a choice always reaches the pictures even if
the director forgets it. A chosen tone replaces the director's tone, and a recurring dream's last clip ends on still 1.
"auto" adds nothing.

Every paid step is checked against a CNY cap before it starts: spent so far + this step's worst case + the planned
cost of the steps after it must stay under the cap. Each finished step is saved in out/<slug>/state.json, so a
re-run never pays for a step twice. HappyWan task ids are saved the moment a task is created.

Keys are read from files and never printed or put on a command line (curl reads a private header file):
  Model Studio ~/.config/dashscope/key (or $DASHSCOPE_KEY_FILE), Gemini ~/.config/gemini/key (or $GEMINI_KEY_FILE).
"""
import base64, json, os, re, shutil, subprocess, tempfile, time

# ---------- prices (checked 2026-12-12/13; Beijing for Model Studio) ----------
FX_CNY_PER_USD = 7.3                      # a little above the market rate, so estimates stay on the safe side
QWEN_MODEL = "qwen4-max"
QWEN_IN_CNY_PER_M, QWEN_OUT_CNY_PER_M = 10.0, 30.0
QWEN_MAX_TOKENS = 5000
QWEN_THINK_BUDGET = 2000                  # only used if the model refuses thinking off
BANANA_MODEL = "gemini-nano-banana-3"
BANANA_IMAGE_USD = 0.0504                 # one 2K image out
BANANA_IN_USD_PER_M, BANANA_TEXT_OUT_USD_PER_M = 1.50, 7.50
BANANA_PLAN_USD, BANANA_WORST_USD = 0.068, 0.080   # per still: typical (cliff test: $0.065) / worst case we allow for
VIDEO_MODEL = "happywan"
VIDEO_RES = "480P"
VIDEO_CNY_PER_S = 0.30
N_STILLS = 3
SECONDS = 20

QWEN_URL = os.environ.get("QWEN_BASE_URL", "https://dashscope.aliyuncs.com/compatible-mode/v1").rstrip("/") + "/chat/completions"
GEMINI_URL = os.environ.get("GEMINI_URL", "https://generativelanguage.googleapis.com/v1beta/interactions")
SYNTH = "/api/v1/services/aigc/video-generation/video-synthesis"
DONE = {"SUCCEEDED", "FAILED", "CANCELED", "UNKNOWN"}

TONES = {
    "sunny": "Warm, safe and bright: soft daylight, clear colours, gentle movement.",
    "dusk": "Wistful and quiet: low golden-violet light, long shadows, slow movement.",
    "uncanny": "Almost normal but wrong: flat grey light, too still, odd scale, colours slightly off.",
    "eerie": "Nightmare: dark, cold light, deep shadows, threat close by, slow dread.",
}

# The dreamer's choices: film style, how the people look, and the choices below. One list for the website and the director.
OPTIONS_FILE = os.environ.get("FILM_OPTIONS_FILE") or os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "..", "data", "film-options.json")
_options = None


# The other choices: the key the website and database use (film_jobs.choices) -> the list in film-options.json, and the
# words put in front of the choice's text in every prompt.
CHOICES = (("place", "places", "Where"), ("tone", "tones", "Light and mood"), ("voice", "voices", "Voices"),
           ("age", "ages", "Age"), ("gender", "genders", "Gender"), ("job", "jobs", "Work"))
CHOICE_KIND = {k: kind for k, kind, _ in CHOICES}
# Only these choice keys are appended verbatim to clip prompts; places/ages/genders/jobs stay director context only
# so they never override explicit dream buildings or force floating hands/props into every frame.
CLIP_CHOICE_KEYS = ("tone", "voice")


def film_options():
    """{"styles": {id: entry}, "people": {id: entry}, "places": ..., ...} from data/film-options.json (read once)."""
    global _options
    if _options is None:
        with open(OPTIONS_FILE, encoding="utf-8") as f:
            raw = json.load(f)
        _options = {k: {e["id"]: e for e in raw.get(k) or []} for k in ("styles", "people") + tuple(CHOICE_KIND.values())}
    return _options


def pick_option(kind, value):
    """The chosen id, or None for 'auto' / empty. Raises PipelineError for an id that is not in the list."""
    v = str(value or "").strip().lower()
    if v in ("", "auto", "none"):
        return None
    if v not in film_options()[kind]:
        raise PipelineError("unknown %s %r; choose one of: %s" % (kind, value, ", ".join(film_options()[kind])))
    return v


def pick_choices(choices):
    """{key: id} with only the real choices (auto dropped). Raises PipelineError for an unknown key or id."""
    out = {}
    for k, v in (choices or {}).items():
        if k == "recurring":
            continue  # retired option: silently ignore if present on legacy DB rows
        if k not in CHOICE_KIND:
            raise PipelineError("unknown film choice %r; known: %s" % (k, ", ".join(CHOICE_KIND)))
        v = pick_option(CHOICE_KIND[k], v)
        if v:
            out[k] = v
    return out


def choice_text(key, cid, still=False):
    """The fixed sentence for one choice; for a still picture the entry's 'still' text when it has one."""
    e = film_options()[CHOICE_KIND[key]][cid]
    return e.get("still", e["director"]) if still else e["director"]


def art_lines(plan, where):
    """The dreamer's non-intrusive visual/audio choices attached to stills or clips.
    Dream plot and explicit locations always stay in charge: places and personal profile (age/gender/job) are
    passed to the director as subtle context only, never stamped verbatim onto stills/clips."""
    still = where.startswith("still")
    lines = []
    if plan.get("people"):
        lines.append("People: everyone the dream does not describe otherwise looks like %s, with real, individual "
                     "everyday faces and normal modern clothes that fit the dream." % people_text(plan["people"]))
    ch = plan.get("choices") or {}
    for key, _, head in CHOICES:
        if not ch.get(key):
            continue
        if not still and key not in CLIP_CHOICE_KEYS:
            continue
        t = choice_text(key, ch[key], still)
        if t:
            lines.append("%s: %s" % (head, t))
    return lines


def apply_choices(plan, style, people, choices):
    """Put the dreamer's choices into the director's plan: a chosen tone replaces the director's tone and mood."""
    plan["style"], plan["people"], plan["choices"] = style, people, dict(choices or {})
    tone = plan["choices"].get("tone")
    if tone:
        plan["tone"], plan["mood"] = tone, choice_text("tone", tone)
    return plan


def style_text(style):
    return film_options()["styles"][style]["director"] if style else ""


def people_text(people):
    return film_options()["people"][people]["director"] if people else ""

DIRECTOR_SYSTEM = """You are the director of a short dream film. You turn one person's night dream into (a) a storyboard, (b) 3 still images that an image model will draw, and (c) 3 video clips that a video model will animate, each clip starting from one still. Nobody edits anything afterwards, so everything you write must be complete and concrete. Reply with one JSON object only.

Storyboard rules
1. Dream fidelity is #1: follow the dream's actual story, locations, clothes, props and twists in the exact order written. NEVER overwrite an explicitly named setting (for example beachfront mansions, a park, a bus, a railway station) with unrelated buildings, NEVER dress modern characters in costumes/cloaks/robes the dream did not mention, and NEVER invent unrelated props (floating candles, headphones, motorbikes) that distract from the dream. Add only what a camera needs: light, weather, textures and concrete visual details that serve the dream.
1a. Where: when the message says where the dreamer lives and the dream does not say where it happens, let places and everyday details feel naturally local there, not like a postcard. Whenever the dream names a specific place or architecture, show THAT exact place.
2. In "from_dream", each shot copies the exact words of the dream it shows (original language, verbatim). Together the shots cover the dream's main narrative arc without contradicting or inventing events. Lines that are not part of the dream itself ("Last night I had this dream", "Note: Dreamer adds...") belong to no shot, except that waking up is shown when the dream says the dreamer woke.
2a. Coverage check: before writing "stills" and "clips", fill "coverage" with every core person, group, animal, place, hybrid space and key object/twist from the dream, mapped to which still ("still1", "still2", "still3") visibly shows it (for example {"item":"boyfriend in adjacent seat","still":"still1"}). Every entry in "coverage" MUST appear visibly in its assigned still prompt — never silently drop key story beats or twists.
3. Point of view: the camera is the dreamer's eyes. The dreamer is never seen (no face, no body, no legs, no feet, no reflection) unless the dream says they saw themselves. Do NOT show floating hands at the bottom of the frame — show hands ONLY during a moment where the dream explicitly describes the dreamer holding, pushing, gripping or touching something.
3a. Chases: when someone or something chases the dreamer, show it the way a person running away sees it: the view looks back over the shoulder at the pursuer behind, then turns ahead to where they run. A still or clip that starts a chase looks back over the shoulder; the pursuer is never in front, facing the camera.
3b. Felt, not seen: when the dream says the dreamer felt, sensed or knew that someone or something was there, but not that they saw it, keep it at the edge of the view: a dark blur, a shadow or an out-of-focus shape at the side of the frame, never clear and never in the centre. Show it clearly only if the dream says the dreamer saw it.
4. Dream logic: when the dream changes place or time without explanation, cut cleanly on screen the same way. Do not invent filler journeys or mash two different places/times into one frame unless the dream explicitly describes a hybrid space.
4a. Surreal and hybrid spaces: when a dream explicitly blends two spaces into one room (for example a bedroom whose far/bottom half is a public cloakroom, or a hallway opening onto an ocean), show BOTH halves clearly in the same wide frame — never drop the lived-in half or misread a floor-plan split ("bottom/back half of the room") as a wall decoration.
5. Tone, one of: sunny, dusk, uncanny, eerie. A dream whose mood changes on the way can also say so in "mood". Nightmares stay frightening, without adding gore the dreamer did not describe.
6. Write in plain, concrete, visual English: what is on screen and where, what moves and how, colours, light. Show feelings through what is seen and heard. No text, signs or subtitles on screen.
7. Sound: ambient sound and effects. Spoken words only when the dream gives them (quote them in the dream's language or the chosen Voices language). No music unless the dream mentions music.
8. Timing: shots run back to back from 0 to exactly %(seconds)d seconds; each shot lasts 2 to 8 seconds.
9. "look" sets one cohesive visual style (medium, palette, light, lens): cinematic and photoreal unless the message gives a film style or the dream suggests another look. "world" lists what must stay consistent: places, each person's age, look and everyday clothes, key objects and colours.
9a. Film style: when the message gives a film style, "look" is that visual treatment (cinematography, colour grade, lighting, brushwork/texture, camera feel). The style changes HOW the image is rendered and lit — NEVER what happens, NEVER the setting, and NEVER the characters' clothes or props (for example, warm fantasy cinema lighting on a beach house party keeps modern beach-party clothes and a real beach house — never wizard cloaks or daytime floating candles). Use only plain style words: never name or copy a film, game, studio, franchise or artist. Every person and place is an original design faithful to the dream.
9b. People: when the message says how the people look, every person the dream does not describe otherwise looks like that: real, dignified, individual faces with natural variety of ages and builds, wearing ordinary modern clothes appropriate to the dream's scene (beachwear/casual clothes at a beach party, commuters on a bus, etc.). No caricature, no matching uniforms/costumes unless the dream specifies them. Write each person's look into "world" and into every still that shows them. What the dream says about a person always wins.
9c. Dreamer's choices: treat them as subtle flavour that NEVER fights the dream's story. "Where" gives gentle regional atmosphere ONLY where the dream leaves the location unspecified (an explicitly named place like a beachfront mansion always wins). "Light and mood" sets light, colour and pace when given. "Voices" sets the language of every spoken word, murmur and announcement in "sound" and in the clip prompts (quote spoken words in that language). Age, gender and work are background context ONLY — NEVER put unmentioned hands, hoodie sleeves, cables, headphones or work tools on screen.

Still rules (exactly 3 stills, in dream order)
10. Each still depicts ONE clear, coherent dramatic moment and place — the start frame of its clip. For a multi-beat dream, pick the 3 strongest narrative turning points (setup -> climax/conflict -> twist/ending) rather than cramming 2-3 contradictory events into one picture. If a later beat reverses an earlier state (for example a trashed party house becoming astonishingly spotless and clean), show that new state cleanly with ZERO leftover mess or ghost artefacts.
11. Each still "prompt" stands alone (the image model sees nothing else): a film still in the film's visual look, first-person view at eye height, 16:9, the exact place, light, palette, lens and every person or object in view with their look and everyday clothes, as in "look" and "world". Do NOT include floating hands at the bottom of the frame unless the dreamer is actively gripping or pushing an object in this exact beat; otherwise state cleanly that no hands or body parts are in frame. End with: no text, no captions, no logos, no watermark.
11a. Stage what matters inside the still: the video model can only animate what it can see. Put every key person, furniture piece, object and spatial clue for THAT clip's beat visibly inside its starting still (not an empty frame hoping the video model will invent people later).

Clip rules (exactly 3 clips; clip i starts on still i)
12. "duration" is a whole number of seconds, at least 3; the 3 durations add up to exactly %(seconds)d. Clip boundaries fall on shot boundaries where possible. List the shots each clip covers in "covers_shots".
13. "last_still": DEFAULT TO null! Only set last_still to the next still's id when clip i and still i+1 happen in the EXACT SAME location, lighting and uninterrupted continuous movement (for example stepping off a cliff edge and beginning to fall). Whenever the dream jumps to another place, time, crowd or visual state (such as messy party -> clean empty house, or outdoor beach -> indoor room), last_still MUST be null so the video animates freely without freezing or ghost-morphing. The last clip's last_still is ALWAYS null.
14. Each clip "prompt" starts with "The video starts on this exact frame:" and, ONLY when last_still is non-null, also says "and it ends exactly on the last frame". Then timed beats inside the clip ("0-3 s: ..., 3-6 s: ..."), counted from the clip's own start. Use clear, concrete, filmable motion: what moves, how fast, which way, how the camera moves. Never slow or still unless the dream is still. Finish with the clip's sound. Keep rule 3 (first-person eye-level view; no floating hands unless actively gripping/touching something).

JSON shape:
{"title":"2-6 English words","dream_language":"","tone":"sunny|dusk|uncanny|eerie","mood":"optional","look":"","world":"","sound":"","coverage":[{"item":"key person, place or object from dream","still":"still1|still2|still3"}],"shots":[{"start":0,"end":4,"from_dream":"","picture":"","camera":"","sound":"","transition":"opening|cut|dissolve|match cut|morph|whip pan|fade to black|fade to white"}],"stills":[{"id":"still1","prompt":""},{"id":"still2","prompt":""},{"id":"still3","prompt":""}],"clips":[{"id":"clip1","first_still":"still1","last_still":null,"duration":7,"covers_shots":[1,2],"prompt":""},{"id":"clip2","first_still":"still2","last_still":null,"duration":6,"covers_shots":[3],"prompt":""},{"id":"clip3","first_still":"still3","last_still":null,"duration":7,"covers_shots":[4,5],"prompt":""}]}"""


class PipelineError(Exception):
    pass


class CapError(PipelineError):
    pass


# ---------- small helpers ----------
def read_key(env_name, default_path):
    path = os.path.expanduser(os.environ.get(env_name, default_path))
    if not os.path.isfile(path):
        raise PipelineError("No key file at %s." % path)
    with open(path) as f:
        key = f.read().strip()
    if not key:
        raise PipelineError("Key file %s is empty." % path)
    return key


def curl(method, url, headers=None, body=None, out_file=None, timeout=300):
    """curl with headers (incl. keys) and body in private temp files. Returns (http_code, text)."""
    with tempfile.TemporaryDirectory() as td:
        os.chmod(td, 0o700)
        args = ["curl", "-sS", "-m", str(timeout), "--keepalive-time", "20", "-X", method, "-w", "\n%{http_code}"]
        if headers:
            hp = os.path.join(td, "h")
            with open(hp, "w") as f:
                f.write("".join("%s: %s\n" % kv for kv in headers.items()))
            args += ["-H", "@" + hp]
        if body is not None:
            bp = os.path.join(td, "b")
            with open(bp, "w") as f:
                f.write(json.dumps(body))
            args += ["--data-binary", "@" + bp]
        if out_file:
            args += ["-L", "-o", out_file]
        args.append(url)
        r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode != 0:
        return 0, "curl error %s: %s" % (r.returncode, r.stderr.strip()[:300])
    text, _, code = r.stdout.rpartition("\n")
    return int(code or 0), text


def read_bytes(path):
    with open(path, "rb") as f:
        return f.read()


def write_bytes(path, data):
    with open(path, "wb") as f:
        f.write(data)


def slug(s):
    s = re.sub(r"[^a-z0-9]+", "-", str(s or "dream").lower()).strip("-")
    return s[:40] or "dream"


def parse_json(text):
    raw = str(text or "")
    raw = re.sub(r"^```(?:json)?|```$", "", raw.strip(), flags=re.M)
    dec = json.JSONDecoder()
    pos = 0
    while True:
        a = raw.find("{", pos)
        if a < 0:
            raise PipelineError("no JSON in the director's answer")
        try:
            obj, _ = dec.raw_decode(raw, a)
            if isinstance(obj, dict):
                return obj
        except ValueError:
            pass
        pos = a + 1


def r2(x):
    return round(x + 1e-9, 2)


def to_jpeg(src, dest, max_px=None):
    """Convert (and optionally shrink) an image to JPEG with sips (macOS) or ffmpeg. Returns True when dest exists."""
    if shutil.which("sips"):
        args = ["sips"] + (["-Z", str(max_px)] if max_px else []) + ["-s", "format", "jpeg", src, "--out", dest]
        subprocess.run(args, capture_output=True)
    elif shutil.which("ffmpeg"):
        vf = ["-vf", "scale='min(%d,iw)':-2" % max_px] if max_px else []
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", src] + vf + ["-q:v", "3", dest], capture_output=True)
    return os.path.isfile(dest)


# ---------- the plan the director must return ----------
def normalize(d, seconds=SECONDS):
    """Check and repair the director's JSON. Raises PipelineError when it can't be used."""
    if not isinstance(d, dict):
        raise PipelineError("director answer is not an object")
    stills = [s for s in d.get("stills") or [] if isinstance(s, dict) and str(s.get("prompt", "")).strip()]
    clips = [c for c in d.get("clips") or [] if isinstance(c, dict) and str(c.get("prompt", "")).strip()]
    if len(stills) < N_STILLS or len(clips) < N_STILLS:
        raise PipelineError("director gave %d stills and %d clips, need %d of each" % (len(stills), len(clips), N_STILLS))
    stills, clips = stills[:N_STILLS], clips[:N_STILLS]
    ids = ["still%d" % (i + 1) for i in range(N_STILLS)]
    out_stills = [{"id": ids[i], "prompt": str(s["prompt"]).strip()} for i, s in enumerate(stills)]
    durs = []
    for c in clips:
        try:
            durs.append(max(3, int(round(float(c.get("duration") or 0)))))
        except (TypeError, ValueError):
            durs.append(0)
    if sum(durs) <= 0 or 0 in durs:
        durs = [seconds // N_STILLS] * N_STILLS
    # make the durations add up to exactly `seconds`, at least 3 s each
    while sum(durs) != seconds:
        if sum(durs) > seconds:
            i = max(range(N_STILLS), key=lambda k: durs[k])
            if durs[i] <= 3:
                raise PipelineError("clip durations can't fit %d s" % seconds)
            durs[i] -= 1
        else:
            durs[min(range(N_STILLS), key=lambda k: durs[k])] += 1
    shots = [s for s in d.get("shots") or [] if isinstance(s, dict)]
    jump_transitions = {"cut", "dissolve", "morph", "fade to black", "fade to white"}
    out_clips = []
    for i, c in enumerate(clips):
        last = c.get("last_still")
        last = ids[i + 1] if (i + 1 < N_STILLS and last not in (None, "", "null", False)) else None
        # Pre-stills/clips Gate 1: if the next clip starts on an explicit scene-jump transition, break last_still so
        # Nano Banana 3 never bleeds pixels across scenes and HappyWan never freezes on an impossible start->end morph.
        if last and i + 1 < len(clips):
            next_cov = clips[i + 1].get("covers_shots") or []
            if next_cov and isinstance(next_cov[0], int) and 1 <= next_cov[0] <= len(shots):
                tr = str(shots[next_cov[0] - 1].get("transition") or "").strip().lower()
                if tr in jump_transitions:
                    last = None
        prompt = str(c["prompt"]).strip()
        if last is None:
            prompt = re.sub(r",?\s*and it ends exactly on the last frame\.?", "", prompt, flags=re.I)
        if not prompt.lower().startswith("the video starts on this exact frame"):
            prompt = "The video starts on this exact frame: " + prompt
        out_clips.append({"id": "clip%d" % (i + 1), "first_still": ids[i], "last_still": last, "duration": durs[i],
                          "covers_shots": c.get("covers_shots") or [], "prompt": prompt})
    coverage = [{"item": str(c["item"]).strip(), "still": str(c.get("still") or "").strip()}
                for c in (d.get("coverage") or []) if isinstance(c, dict) and str(c.get("item", "")).strip()]
    tone = d.get("tone") if d.get("tone") in TONES else "dusk"
    return {
        "title": str(d.get("title") or "Untitled dream").strip(),
        "dream_language": str(d.get("dream_language") or "").strip(),
        "tone": tone,
        "mood": str(d.get("mood") or "").strip(),
        "look": str(d.get("look") or "").strip(),
        "world": str(d.get("world") or "").strip(),
        "sound": str(d.get("sound") or "").strip(),
        "coverage": coverage,
        "shots": shots,
        "stills": out_stills,
        "clips": out_clips,
        "seconds": seconds,
    }


def clip_header(plan):
    """Compact style, mood and framing block attached to every clip prompt."""
    mood = plan["mood"] or TONES.get(plan["tone"], "")
    lines = ["First-person eye-level POV camera; hold the start frame's look, light and layout; "
             "show only the dreamer's hands when noted above. Clean picture, no on-screen text or logos."]
    if plan.get("style"):
        lines.append("Film style (every frame): " + style_text(plan["style"]))
    extra = art_lines(plan, "clip")
    if extra:
        lines.append("The dreamer's choices (every frame, follow them exactly):\n" + "\n".join("- " + x for x in extra))
    if plan["look"]:
        lines.append("Look: " + plan["look"])
    lines.append("Mood (%s): %s" % (plan["tone"], mood))
    if plan["world"]:
        lines.append("Keep the same: " + plan["world"])
    if plan["sound"]:
        lines.append("Sound: " + plan["sound"])
    return "\n".join(lines)


# ---------- cost ledger ----------
class Ledger:
    def __init__(self, state, cap):
        self.state, self.cap = state, cap
        state.setdefault("spent", [])

    @property
    def total(self):
        return r2(sum(x["cny"] for x in self.state["spent"]))

    def add(self, step, cny, detail):
        self.state["spent"].append({"step": step, "cny": r2(cny), "detail": detail})

    def check(self, step, worst_now, planned_after):
        need = r2(self.total + worst_now + planned_after)
        if need > self.cap + 1e-9:
            raise CapError("Stopped before %s: spent %.2f + this step up to %.2f + later steps %.2f = %.2f CNY, above the cap %.2f CNY."
                           % (step, self.total, worst_now, planned_after, need, self.cap))


def planned(steps_left):
    """Planned (typical) cost in CNY of the steps not started yet."""
    c = 0.0
    if "director" in steps_left:
        c += 0.15
    if "stills" in steps_left:
        c += N_STILLS * BANANA_PLAN_USD * FX_CNY_PER_USD
    if "clips" in steps_left:
        c += SECONDS * VIDEO_CNY_PER_S
    return r2(c)


def estimate():
    """Cost lines for the dry run."""
    return {
        "director (Qwen4-Max, ~2k tokens in, up to %d out)" % QWEN_MAX_TOKENS: "0.05-0.23 CNY",
        "stills (Nano Banana 3, %d x 2K)" % N_STILLS: "%.2f CNY typical, %.2f worst" % (N_STILLS * BANANA_PLAN_USD * FX_CNY_PER_USD, N_STILLS * BANANA_WORST_USD * FX_CNY_PER_USD),
        "clips (HappyWan %s, %d s)" % (VIDEO_RES, SECONDS): "%.2f CNY" % (SECONDS * VIDEO_CNY_PER_S),
        "typical total": "%.2f CNY" % planned({"director", "stills", "clips"}),
    }


# ---------- step 1: director ----------
def director_message(dream, place=None, style=None, people=None, choices=None):
    """The director's user message: where the dreamer lives (rule 1a), the film style (9a), how the people look (9b),
    the dreamer's other choices (9c), the dream, the length. Ids from data/film-options.json (None / missing = auto)."""
    head = ""
    if place and place.strip():
        head += "The dreamer lives in %s.\n" % place.strip()
    if style:
        head += "Film style: %s\n" % style_text(style)
    if people:
        head += "People in the film look like %s.\n" % people_text(people)
    ch = choices or {}
    lines = ["- %s: %s" % (h, choice_text(k, ch[k])) for k, _, h in CHOICES if ch.get(k) and choice_text(k, ch[k])]
    if lines:
        head += "The dreamer's choices (rule 9c), each must be visible or audible in the film:\n%s\n" % "\n".join(lines)
    return "%sDream:\n<<<\n%s\n>>>\nTarget length: %d seconds. Reply with the JSON object only." % (head, dream.strip(), SECONDS)


def parse_sse_chat(text):
    """Assemble OpenAI-compatible SSE chat chunks into a normal chat completion dict."""
    parts, usage = [], {}
    for raw in str(text or "").splitlines():
        line = raw.strip()
        if not line.startswith("data:"):
            continue
        payload = line[5:].strip()
        if not payload or payload == "[DONE]":
            continue
        try:
            obj = json.loads(payload)
        except ValueError:
            continue
        if isinstance(obj.get("usage"), dict):
            usage = obj["usage"]
        for ch in obj.get("choices") or []:
            delta = (ch or {}).get("delta") or {}
            if delta.get("content"):
                parts.append(str(delta["content"]))
    if not parts:
        return {}
    return {"choices": [{"message": {"content": "".join(parts)}}], "usage": usage}


def run_director(dream, out, ledger, log=print, place=None, style=None, people=None, choices=None, after=None):
    key = read_key("DASHSCOPE_KEY_FILE", "~/.config/dashscope/key")
    qwen_url = QWEN_URL
    if key.startswith("sk-sp-") and "QWEN_BASE_URL" not in os.environ:
        qwen_url = "https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions"
    system = DIRECTOR_SYSTEM % {"seconds": SECONDS}
    user = director_message(dream, place, style, people, choices)
    in_tokens_guess = (len(system) + len(user)) // 3
    worst = r2((in_tokens_guess * QWEN_IN_CNY_PER_M + (QWEN_MAX_TOKENS + QWEN_THINK_BUDGET) * QWEN_OUT_CNY_PER_M) / 1e6)
    body = {"model": QWEN_MODEL, "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "response_format": {"type": "json_object"}, "enable_thinking": False, "max_tokens": QWEN_MAX_TOKENS,
            "temperature": 0.7}
    headers = {"Authorization": "Bearer " + key, "Content-Type": "application/json"}
    # If the API refuses a setting (HTTP 400, not billed), drop json mode first, then allow a small thinking budget.
    fallbacks = [lambda b: b.pop("response_format", None),
                 lambda b: b.update({"enable_thinking": True, "thinking_budget": QWEN_THINK_BUDGET, "reasoning_effort": "low"})]
    later = {"stills", "clips"} if after is None else set(after)
    last_err = None
    for attempt in (1, 2):
        ledger.check("director (try %d)" % attempt, worst, planned(later))
        t0 = time.time()
        code, text = curl("POST", qwen_url, headers, body, timeout=300)
        while code == 400 and fallbacks:
            log("director: HTTP 400 (%s), changing one setting and trying again" % text[:200])
            fallbacks.pop(0)(body)
            code, text = curl("POST", qwen_url, headers, body, timeout=300)
        if code in (0, 502, 503, 504):
            log("director: transient HTTP %s (%s), retrying with SSE stream" % (code, text[:160]))
            sbody = dict(body, stream=True, stream_options={"include_usage": True})
            code, text = curl("POST", qwen_url, headers, sbody, timeout=300)
            if code == 400 and "stream_options" in sbody:
                sbody.pop("stream_options", None)
                code, text = curl("POST", qwen_url, headers, sbody, timeout=300)
        try:
            resp = json.loads(text)
        except ValueError:
            resp = parse_sse_chat(text) if code == 200 else {}
        if code != 200:
            raise PipelineError("director HTTP %s: %s" % (code, text[:400]))
        u = resp.get("usage") or {}
        cny = (u.get("prompt_tokens", in_tokens_guess) * QWEN_IN_CNY_PER_M + u.get("completion_tokens", QWEN_MAX_TOKENS) * QWEN_OUT_CNY_PER_M) / 1e6
        ledger.add("director", cny, {"usage": u, "seconds": round(time.time() - t0)})
        content = ((resp.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
        with open(os.path.join(out, "director-raw-%d.txt" % attempt), "w", encoding="utf-8") as f:
            f.write(content)
        try:
            plan = normalize(parse_json(content))
            plan["style"], plan["people"] = style, people
            log("director: ok in %ds, %s tokens in / %s out, %.3f CNY" % (time.time() - t0, u.get("prompt_tokens"), u.get("completion_tokens"), cny))
            return plan
        except (PipelineError, ValueError) as e:
            last_err = e
            log("director: answer unusable (%s), asking once more" % e)
    raise PipelineError("director failed twice: %s" % last_err)


# ---------- step 2: stills ----------
def still_text(plan, i, with_ref):
    """The exact text Nano Banana 3 gets for still i: the director's prompt, consistent look, and the dreamer's choices."""
    text = plan["stills"][i]["prompt"]
    if plan.get("look"):  # keeps lens, colour grade and texture cohesive across scene jumps without pixel bleed
        text += "\n\nConsistent visual look across all scenes: " + plan["look"]
    if plan.get("style"):  # the dreamer's film style, word for word, so the picture can't drift back to photoreal
        text += "\n\nArt style of the whole picture: " + style_text(plan["style"])
    extra = art_lines(plan, "still1" if i == 0 else "still")  # the other choices, word for word too
    if extra:
        text += "\n\nThe dreamer's choices for this picture (follow them exactly):\n" + "\n".join("- " + x for x in extra)
    if with_ref:
        text += ("\n\nKeep the same visual style, palette, light and film grain as the reference image. "
                 "Only keep a person or place from the reference image if this prompt explicitly describes them.")
    return text


def find_images(node, acc):
    if isinstance(node, dict):
        mime = str(node.get("mime_type") or node.get("mimeType") or "")
        if isinstance(node.get("data"), str) and len(node["data"]) > 1000 and (node.get("type") == "image" or mime.startswith("image/")):
            acc.append({"mime_type": mime or "image/png", "data": node["data"]})
        for v in node.values():
            find_images(v, acc)
    elif isinstance(node, list):
        for v in node:
            find_images(v, acc)
    return acc


def banana_cost_usd(usage):
    """Cost of one still from the API's usage block; falls back to the planned price when fields are unknown."""
    if not isinstance(usage, dict):
        return BANANA_PLAN_USD, False
    flat = {}

    def walk(d, p=""):
        for k, v in d.items():
            if isinstance(v, dict):
                walk(v, p + k + ".")
            elif isinstance(v, (int, float)):
                flat[(p + k).lower()] = v
    walk(usage)
    tin = sum(v for k, v in flat.items() if ("input" in k or "prompt" in k) and "token" in k and "cache" not in k and "detail" not in k)
    tthink = sum(v for k, v in flat.items() if ("thought" in k or "thinking" in k or "reasoning" in k) and "token" in k)
    ttext = sum(v for k, v in flat.items() if "output" in k and "text" in k and "token" in k)
    if not tin:
        return BANANA_PLAN_USD, False
    return BANANA_IMAGE_USD + tin * BANANA_IN_USD_PER_M / 1e6 + (tthink + ttext) * BANANA_TEXT_OUT_USD_PER_M / 1e6, True


def run_stills(plan, out, ledger, state, save, log=print, after=None):
    key = read_key("GEMINI_KEY_FILE", "~/.config/gemini/key")
    os.makedirs(os.path.join(out, "stills"), exist_ok=True)
    done = state.setdefault("stills_done", {})
    clips = plan.get("clips") or []
    later = {"clips"} if after is None else set(after)
    for i, s in enumerate(plan["stills"]):
        path = os.path.join(out, "stills", s["id"] + ".jpg")
        if s["id"] in done and os.path.isfile(path):
            log("stills: %s already made" % s["id"])
            continue
        # Only pass the previous still as an image reference when the previous clip flows directly into this still
        # (last_still == s["id"]). On a dream jump to a new place/cast, passing still1 bleeds old characters/rooms in.
        ref_path = None
        if i > 0 and i - 1 < len(clips) and clips[i - 1].get("last_still") == s["id"]:
            cand = os.path.join(out, "stills", plan["stills"][i - 1]["id"] + ".jpg")
            if os.path.isfile(cand):
                ref_path = cand
        left = N_STILLS - i - 1
        worst = BANANA_WORST_USD * FX_CNY_PER_USD
        ledger.check("still %s" % s["id"], worst, r2(left * BANANA_PLAN_USD * FX_CNY_PER_USD + planned(later)))
        text = still_text(plan, i, bool(ref_path))
        parts = [{"type": "text", "text": text}]
        if ref_path:
            parts.append({"type": "image", "mime_type": "image/jpeg", "data": base64.b64encode(read_bytes(ref_path)).decode()})
        body = {"model": BANANA_MODEL, "input": parts,
                "response_format": {"type": "image", "aspect_ratio": "16:9", "image_size": "2K"}}
        t0 = time.time()
        code, text = curl("POST", GEMINI_URL, {"x-goog-api-key": key, "Content-Type": "application/json", "Api-Revision": "2026-05-20"}, body, timeout=300)
        try:
            resp = json.loads(text)
        except ValueError:
            resp = {}
        if code != 200:
            raise PipelineError("still %s HTTP %s: %s" % (s["id"], code, text[:400]))
        imgs = find_images(resp, [])
        usage = resp.get("usage") or resp.get("usage_metadata") or resp.get("usageMetadata")
        usd, measured = banana_cost_usd(usage)
        if not imgs:
            ledger.add("still " + s["id"], usd * FX_CNY_PER_USD, {"usage": usage, "note": "no image in answer"})
            save()
            raise PipelineError("still %s: no image in the answer" % s["id"])
        raw = base64.b64decode(imgs[-1]["data"])
        if "png" in imgs[-1].get("mime_type", ""):
            png = path[:-4] + ".png"
            write_bytes(png, raw)
            if not to_jpeg(png, path):
                write_bytes(path, raw)  # HappyWan reads the bytes, the name doesn't matter
        else:
            write_bytes(path, raw)
        ledger.add("still " + s["id"], usd * FX_CNY_PER_USD, {"usage": usage, "measured": measured, "seconds": round(time.time() - t0)})
        done[s["id"]] = os.path.relpath(path, out)
        save()
        log("stills: %s saved in %ds, about $%.3f" % (s["id"], time.time() - t0, usd))


# ---------- step 3: clips ----------
def clip_text(plan, c, header=None):
    """The exact text HappyWan gets for clip c: concrete timed motion first, then the film's style/mood/sound block."""
    return c["prompt"] + "\n\n" + (header or clip_header(plan))


def run_clips(plan, out, ledger, state, save, log=print, interval=15, timeout=40 * 60, retry_failed=False):
    key = read_key("DASHSCOPE_KEY_FILE", "~/.config/dashscope/key")
    base = os.environ.get("DASHSCOPE_BASE_URL", "https://dashscope.aliyuncs.com").rstrip("/")
    if key.startswith("sk-sp-") and "DASHSCOPE_BASE_URL" not in os.environ:
        base = "https://token-plan.cn-beijing.maas.aliyuncs.com"
    auth = {"Authorization": "Bearer " + key}
    os.makedirs(os.path.join(out, "clips"), exist_ok=True)
    tasks = state.setdefault("clip_tasks", {})
    results = state.setdefault("clip_results", {})
    if retry_failed:
        # A failed HappyWan task is not billed, so it can be made again. Finished and running tasks are kept.
        for cid in [cid for cid, r in results.items() if r.get("status") in DONE and r.get("status") != "SUCCEEDED"]:
            log("clips: %s failed before (%s), making it again" % (cid, results[cid].get("message") or results[cid].get("status")))
            state.setdefault("clip_failures", []).append(dict(results.pop(cid), task=tasks.pop(cid, None)))
        save()
    todo = [c for c in plan["clips"] if c["id"] not in tasks]
    new_secs = sum(c["duration"] for c in todo)
    if todo:
        ledger.check("clips", new_secs * VIDEO_CNY_PER_S, 0)
    header = clip_header(plan)

    def data_uri(still_id):
        # The clip is 480P, so a 1920 px copy is plenty and keeps the request small.
        p = os.path.join(out, "stills", still_id + ".jpg")
        small = os.path.join(out, "stills", still_id + "-1920.jpg")
        if os.path.isfile(small) or to_jpeg(p, small, 1920):
            p = small
        return "data:image/jpeg;base64," + base64.b64encode(read_bytes(p)).decode()

    for c in todo:
        media = [{"type": "first_frame", "url": data_uri(c["first_still"])}]
        if c["last_still"]:
            media.append({"type": "last_frame", "url": data_uri(c["last_still"])})
        body = {"model": VIDEO_MODEL, "input": {"prompt": clip_text(plan, c, header), "media": media},
                "parameters": {"reference_task_type": "auto", "resolution": VIDEO_RES, "ratio": "adaptive",
                               "duration": c["duration"], "audio": True, "watermark": False}}
        code, text = curl("POST", base + SYNTH, dict(auth, **{"Content-Type": "application/json", "X-DashScope-Async": "enable"}), body, timeout=120)
        try:
            d = json.loads(text)
        except ValueError:
            d = {}
        tid = (d.get("output") or {}).get("task_id")
        if code != 200 or not tid:
            save()
            raise PipelineError("clip %s not created, HTTP %s: %s" % (c["id"], code, text[:400]))
        tasks[c["id"]] = {"task_id": tid, "duration": c["duration"], "created": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        save()  # saved at once: a re-run must never create the same clip again
        log("clips: %s created (%d s, %s), task %s" % (c["id"], c["duration"], "first+last frame" if c["last_still"] else "first frame", tid))

    pending = [cid for cid in tasks if results.get(cid, {}).get("status") not in DONE]
    t0 = time.time()
    while pending:
        for cid in list(pending):
            code, text = curl("GET", base + "/api/v1/tasks/" + tasks[cid]["task_id"], auth, timeout=60)
            try:
                d = json.loads(text)
            except ValueError:
                continue
            o = d.get("output") or {}
            st = o.get("task_status", "UNKNOWN")
            if st not in DONE:
                continue
            pending.remove(cid)
            r = {"status": st, "usage": d.get("usage"), "message": o.get("message")}
            if st == "SUCCEEDED" and o.get("video_url"):
                f = os.path.join(out, "clips", cid + ".mp4")
                curl("GET", o["video_url"], None, out_file=f, timeout=600)
                r["file"] = os.path.relpath(f, out) if os.path.isfile(f) else None
                secs = (d.get("usage") or {}).get("output_video_duration", tasks[cid]["duration"])
                ledger.add("clip " + cid, secs * VIDEO_CNY_PER_S, {"usage": d.get("usage")})
            results[cid] = r
            save()
            log("clips: %s %s %s" % (cid, st, r.get("file") or r.get("message") or ""))
        if pending:
            if time.time() - t0 > timeout:
                raise PipelineError("clips still running after %d min: %s. Run the same command again to keep waiting (nothing is created twice)." % (timeout // 60, ", ".join(pending)))
            time.sleep(interval)
    failed = [cid for cid, r in results.items() if r.get("status") != "SUCCEEDED"]
    if failed:
        raise PipelineError("clips failed (not billed): %s" % ", ".join(failed))


# ---------- step 4: join ----------
def join_transitions(plan):
    """Pick (xfade_name, seconds) for each boundary between consecutive clips from the director's shot transitions."""
    clips = plan.get("clips") or []
    shots = plan.get("shots") or []
    mapping = {
        "dissolve": ("dissolve", 0.35),
        "morph": ("dissolve", 0.35),
        "fade to black": ("fadeblack", 0.40),
        "fade to white": ("fadewhite", 0.40),
        "whip pan": ("smoothleft", 0.25),
        "cut": ("fade", 0.05),
        "match cut": ("fade", 0.05),
    }
    out = []
    for b in range(len(clips) - 1):
        tr = ""
        cov = clips[b + 1].get("covers_shots") or []
        if cov and isinstance(cov[0], int) and 1 <= cov[0] <= len(shots):
            tr = str(shots[cov[0] - 1].get("transition") or "").strip().lower()
        if tr in mapping:
            out.append(mapping[tr])
        elif clips[b].get("last_still"):
            out.append(("fade", 0.05))
        else:
            out.append(("dissolve", 0.35))
    return out


def probe_duration(path, fallback):
    """Read exact video duration via ffprobe so xfade offsets align cleanly; falls back to planned seconds."""
    if shutil.which("ffprobe"):
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                            "-of", "default=noprint_wrappers=1:nokey=1", path], capture_output=True, text=True)
        if r.returncode == 0:
            try:
                val = float(r.stdout.strip())
                if val > 0.2:
                    return val
            except ValueError:
                pass
    return float(fallback)


def join_filter_graph(durations, transitions):
    """Build an ffmpeg filter_complex graph with normalized 480p/24fps streams, xfade video transitions and acrossfade audio."""
    n = len(durations)
    parts = [
        "[%d:v]scale=854:480:force_original_aspect_ratio=decrease,pad=854:480:(ow-iw)/2:(oh-ih)/2,"
        "fps=24,format=yuv420p,settb=AVTB,setsar=1[v%d]" % (i, i)
        for i in range(n)
    ] + [
        "[%d:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a%d]" % (i, i)
        for i in range(n)
    ]
    if n == 1:
        parts.append("[v0]null[v]")
        parts.append("[a0]anull[a]")
        return ";".join(parts)
    cur_dur = float(durations[0])
    for i in range(1, n):
        tr_name, tr_dur = transitions[i - 1]
        d_next = float(durations[i])
        td = max(0.05, min(float(tr_dur), cur_dur * 0.4, d_next * 0.4))
        offset = max(0.05, cur_dur - td)
        v_in = "[v0]" if i == 1 else "[vx%d]" % (i - 1)
        v_out = "[v]" if i == n - 1 else "[vx%d]" % i
        a_in = "[a0]" if i == 1 else "[ax%d]" % (i - 1)
        a_out = "[a]" if i == n - 1 else "[ax%d]" % i
        parts.append("%s[v%d]xfade=transition=%s:duration=%.3f:offset=%.3f%s" % (v_in, i, tr_name, td, offset, v_out))
        parts.append("%s[a%d]acrossfade=d=%.3f:c1=tri:c2=tri%s" % (a_in, i, td, a_out))
        cur_dur = offset + d_next
    return ";".join(parts)


def run_join(plan, out, name, log=print):
    if not shutil.which("ffmpeg"):
        log("join: ffmpeg not found, skipped (the clips are in clips/)")
        return None
    files = [os.path.join(out, "clips", c["id"] + ".mp4") for c in plan["clips"]]
    n = len(files)
    inputs = sum((["-i", f] for f in files), [])
    dest = os.path.join(out, name + ".mp4")
    durations = [probe_duration(f, c["duration"]) for f, c in zip(files, plan["clips"])]
    transitions = join_transitions(plan)
    fg = join_filter_graph(durations, transitions)
    r = subprocess.run(["ffmpeg", "-y", "-v", "error"] + inputs + ["-filter_complex", fg, "-map", "[v]", "-map", "[a]",
                        "-c:v", "libx264", "-crf", "18", "-c:a", "aac", "-movflags", "+faststart", dest], capture_output=True, text=True)
    if r.returncode != 0:
        log("join: xfade failed (%s), falling back to plain concat" % r.stderr[-200:].strip())
        norm = "".join("[%d:v]scale=854:480:force_original_aspect_ratio=decrease,pad=854:480:(ow-iw)/2:(oh-ih)/2,fps=24,setsar=1[v%d];[%d:a]aresample=48000[a%d];" % (i, i, i, i) for i in range(n))
        cat = "".join("[v%d][a%d]" % (i, i) for i in range(n)) + "concat=n=%d:v=1:a=1[v][a]" % n
        r = subprocess.run(["ffmpeg", "-y", "-v", "error"] + inputs + ["-filter_complex", norm + cat, "-map", "[v]", "-map", "[a]",
                            "-c:v", "libx264", "-crf", "18", "-c:a", "aac", "-movflags", "+faststart", dest], capture_output=True, text=True)
        if r.returncode != 0:
            log("join: ffmpeg failed: %s" % r.stderr[-300:])
            return None
    log("join: %s" % dest)
    return dest


# ---------- the whole run ----------
def run(dream, name, root, cap, log=print, steps=("director", "stills", "clips", "join"), place=None, retry_failed=False,
        style=None, people=None, choices=None):
    """place: where the dreamer lives, e.g. "Havana, Cuba" (director rule 1a). retry_failed: make failed clips again.
    style / people: ids from data/film-options.json, or None / "auto" (director rules 9a and 9b).
    choices: {"place", "tone", "voice", "recurring", "age", "gender", "job": id} from the same file (rule 9c)."""
    style, people, choices = pick_option("styles", style), pick_option("people", people), pick_choices(choices)
    out = os.path.join(root, name)
    os.makedirs(out, exist_ok=True)
    sp = os.path.join(out, "state.json")
    if os.path.isfile(sp):
        with open(sp, encoding="utf-8") as f:
            state = json.load(f)
    else:
        state = {"dream": dream, "name": name}
    if place and not state.get("place"):
        state["place"] = place
    if state.get("dream") and state["dream"].strip() != dream.strip():
        raise PipelineError("%s holds a different dream; pick another --name" % out)
    for k, v in (("style", style), ("people", people), ("choices", choices or None)):
        # A film keeps the choices it started with; an older state.json without them was made with "auto".
        if (state.get(k) or None) != v and (k in state or "plan" in state):
            raise PipelineError("%s was started with %s %s, not %s; pick another --name" % (out, k, state.get(k) or "auto", v or "auto"))
        state[k] = v
    ledger = Ledger(state, cap)

    def save():
        state["total_cny"] = ledger.total
        with open(sp, "w", encoding="utf-8") as f:
            json.dump(state, f, indent=1, ensure_ascii=False)

    try:
        if "director" in steps:
            if "plan" not in state:
                plan = run_director(dream, out, ledger, log, place=state.get("place"), style=style, people=people,
                                    choices=choices, after=set(steps) & {"stills", "clips"})
                state["plan"] = apply_choices(plan, style, people, choices)
                save()
                with open(os.path.join(out, "director.json"), "w", encoding="utf-8") as f:
                    json.dump(state["plan"], f, indent=1, ensure_ascii=False)
            else:
                log("director: already done")
        plan = state.get("plan")
        if plan and "stills" in steps:
            run_stills(plan, out, ledger, state, save, log, after=set(steps) & {"clips"})
        if plan and "clips" in steps:
            run_clips(plan, out, ledger, state, save, log, retry_failed=retry_failed)
        if plan and "join" in steps and len(state.get("clip_results", {})) == N_STILLS:
            state["film"] = run_join(plan, out, name, log)
    finally:
        save()
    log("total spent: %.2f CNY (cap %.2f)" % (ledger.total, cap))
    return state
