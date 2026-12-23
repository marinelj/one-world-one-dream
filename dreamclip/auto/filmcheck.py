#!/usr/bin/env python3
"""Watches a finished dream film before anybody else does (Gate 4).

Two parts:
  measure()  free, on this computer: frozen, empty or speckled picture, missing sound, wrong length, a storyboard picture
             that never appears, a written cut that never comes, a jump that nobody asked for.
  look()     a paid look by Gemini (about 0.1 CNY): wrong rooms, people or things that change, missing moments of the dream.

Nothing here makes or changes a film. The result says what is wrong, where, and which step can repair it:
  "join"  join the clips again (free; run_join does it by itself)
  "clip"  this clip must be made again (paid: make_dream.py --redo-clip clip4)

  python3 filmcheck.py out/beach-party                          the free part, for a film folder with state.json
  python3 filmcheck.py out/beach-party --film other.mp4         the same storyboard, another film file
  python3 filmcheck.py out/beach-party --ai --yes --max-cny 0.3 both parts (Gemini is paid)
"""
import base64, json, operator, os, re, shutil, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pipeline  # noqa: E402

FPS = 24
SMALL_W, SMALL_H = 64, 36                 # small copies are enough to compare pictures, and quick in plain Python
SAME_PICTURE = 0.85                       # real films: 0.99 where the picture is, 0.32 where it is missing
JUMP_MIN, JUMP_TIMES = 15.0, 4.0          # a scene cut changes this many grey levels, and this many times the usual movement
SPECKLES = 2.0                            # fine detail against the seconds around it: 1.2 at most in good films, 8.6 in a bad blend
BLANK = 3.0                               # spread of the grey levels of an empty (black, white, one-colour) picture
BLANK_S, WAKE_UP_S = 0.7, 2.0             # shorter is a normal fade; the last seconds may fade to white when the dreamer wakes
CUT_NEAR_S = 1.0                          # a written cut comes at most this far from its time

LOOK_MODEL = os.environ.get("FILM_CHECK_MODEL", "gemini-3.5-flash-lite")
LOOK_USD = {"gemini-3.5-flash-lite": (0.30, 2.50), "gemini-3.8-flash": (1.50, 7.50), "gemini-3.6-flash": (1.50, 7.50)}  # per M tokens in, out
LOOK_WORST_CNY = 0.35
MAX_FRAMES = 24
# With one of these the film is broken: nobody should get it like this. The others make a film less good, not wrong.
BROKEN = ("unreadable", "length", "format", "frozen", "empty", "speckles", "missing_picture", "silent")


# ---------- small helpers ----------
def _raw(path, vf, size, seconds=None):
    """The frames of a video or picture as a list of raw byte strings, or [] when it can't be read."""
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", path] + (["-t", "%.3f" % seconds] if seconds else [])
                       + ["-an", "-vf", vf, "-f", "rawvideo", "-"], capture_output=True)
    return [r.stdout[k:k + size] for k in range(0, len(r.stdout) - size + 1, size)]


def small_frames(path, seconds=None):
    return _raw(path, "fps=%d,scale=%d:%d:flags=area,format=rgb24" % (FPS, SMALL_W, SMALL_H), SMALL_W * SMALL_H * 3, seconds)


def small_picture(path):
    """A storyboard picture, cut to the film's shape the same way as in the join."""
    if not os.path.isfile(path):
        return None
    got = _raw(path, "scale=854:480:force_original_aspect_ratio=decrease,pad=854:480:(ow-iw)/2:(oh-ih)/2,"
                     "scale=%d:%d:flags=area,format=rgb24" % (SMALL_W, SMALL_H), SMALL_W * SMALL_H * 3)
    return got[0] if got else None


def difference(a, b):
    return sum(map(abs, map(operator.sub, a, b))) / float(len(a))


def spread(a):
    grey = [(a[k] + a[k + 1] + a[k + 2]) / 3.0 for k in range(0, len(a), 3)]
    m = sum(grey) / len(grey)
    return (sum((x - m) ** 2 for x in grey) / len(grey)) ** 0.5


def likeness(a, b):
    """1.0 = the same picture, about 0 = another one (correlation, so a little lighter or darker does not matter)."""
    n = float(len(a))
    ma, mb = sum(a) / n, sum(b) / n
    xa, xb = [x - ma for x in a], [x - mb for x in b]
    down = (sum(x * x for x in xa) * sum(x * x for x in xb)) ** 0.5
    return sum(map(operator.mul, xa, xb)) / down if down else 0.0


def median(values):
    v = sorted(values)
    return v[len(v) // 2] if v else 0.0


def stretches(flags, least):
    """[(start, end)] in seconds of the runs of True that last at least `least` seconds."""
    out, start = [], None
    for i, f in enumerate(list(flags) + [False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            if (i - start) / float(FPS) >= least:
                out.append((start / float(FPS), i / float(FPS)))
            start = None
    return out


def film_info(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,pix_fmt", "-of", "json", path],
                       capture_output=True, text=True)
    try:
        d = json.loads(r.stdout or "{}")
        kinds = {s.get("codec_type"): s for s in d.get("streams") or []}
        return {"seconds": float((d.get("format") or {}).get("duration") or 0), "sound": "audio" in kinds,
                "picture": "video" in kinds, "pix_fmt": (kinds.get("video") or {}).get("pix_fmt")}
    except ValueError:
        return {"seconds": 0.0, "sound": False, "picture": False, "pix_fmt": None}


def loudest(path):
    """The loudest moment in dB, or None when there is no sound track."""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-vn", "-af", "volumedetect", "-f", "null", "-"],
                       capture_output=True, text=True)
    m = re.search(r"max_volume: (-?[0-9.]+|-inf) dB", r.stderr)
    return None if not m else -100.0 if m.group(1) == "-inf" else float(m.group(1))


# ---------- where each clip is in the film ----------
def timeline(plan, out, seconds):
    """[{"id", "start", "full", "end"}]: when each clip starts, when its first picture is fully there (after a blend), and
    when it ends. A join that fell back to plain cuts is recognised by the film's length. Returns (timeline, planned length)."""
    clips = plan["clips"]
    durations = [pipeline.probe_duration(clip_file(out, c), c["duration"]) for c in clips]
    blended, plain = [], []
    for times, transitions in ((blended, pipeline.join_transitions(plan)), (plain, [("cut", 0.0)] * (len(clips) - 1))):
        end = 0.0
        for i, d in enumerate(durations):
            td = 0.0
            if i and transitions[i - 1][0] != "cut":
                td = max(0.05, min(float(transitions[i - 1][1]), end * 0.4, d * 0.4))
            start = max(0.0, end - td)
            end = start + d
            times.append({"id": clips[i]["id"], "start": round(start, 3), "full": round(start + td, 3), "end": round(end, 3)})
    best = min((blended, plain), key=lambda t: abs(t[-1]["end"] - seconds))
    return best, best[-1]["end"]


def clip_file(out, c):
    return os.path.join(out, "clips", c["id"] + ".mp4")


def clip_at(times, t):
    return next((x["id"] for x in reversed(times) if t >= x["start"] - 1e-6), times[0]["id"])


def jumps(frames):
    """Seconds at which the picture jumps to another one."""
    d = [difference(a, b) for a, b in zip(frames, frames[1:])]
    out = []
    for i, x in enumerate(d):
        near = d[max(0, i - 6):i] + d[i + 1:i + 7]
        if x >= JUMP_MIN and x >= JUMP_TIMES * max(1.0, median(near)):
            out.append(round((i + 1) / float(FPS), 2))
    return out


# ---------- part 1: measure (free) ----------
def problem(kind, clip, at, what, fix, until=None):
    return dict({"kind": kind, "clip": clip, "at": round(at, 2), "what": what, "fix": fix}, **({"until": round(until, 2)} if until else {}))


def measure(film, plan, out):
    """Watch the film on this computer. Returns {"seconds", "timeline", "cuts", "problems"}, or None without ffmpeg."""
    if not (shutil.which("ffmpeg") and shutil.which("ffprobe")):
        return None
    info = film_info(film)
    st = os.stat(film)
    mark = (os.path.abspath(film), st.st_mtime_ns, st.st_size, json.dumps(plan.get("clips"), sort_keys=True))
    if mark in _measured:  # the join has just watched this same file
        return json.loads(_measured[mark])
    res = _measure(film, info, plan, out)
    _measured.clear()
    _measured[mark] = json.dumps(res)
    return res


_measured = {}


def _measure(film, info, plan, out):
    seconds = info["seconds"]
    if not info["picture"] or seconds < 0.2:
        return {"seconds": seconds, "timeline": [], "cuts": [], "problems": [problem("unreadable", None, 0, "the film can't be read", "join")]}
    times, length = timeline(plan, out, seconds)
    by_id = {x["id"]: x for x in times}
    frames = small_frames(film)
    found = []

    if abs(seconds - length) > 0.5:
        found.append(problem("length", None, 0, "the film lasts %.1f s, its clips last %.1f s together" % (seconds, length), "join"))
    if info["pix_fmt"] not in (None, "yuv420p"):
        found.append(problem("format", None, 0, "Safari and iPhones can't play this picture format (%s)" % info["pix_fmt"], "join"))

    # A picture that stands still. The paid clip itself can be frozen, or only the joined film. (An empty one comes below.)
    own = {}
    empty = [spread(f) < BLANK for f in frames]
    for start, end in pipeline.freezes(film):
        if all(empty[int(start * FPS) + 1:int(end * FPS) - 1] or [False]):
            continue
        for x in times:
            a, b = max(start, x["start"]), min(end, x["end"])
            if b - a < 0.9:
                continue
            c = next(c for c in plan["clips"] if c["id"] == x["id"])
            if x["id"] not in own:
                own[x["id"]] = sum(e - s for s, e in pipeline.freezes(clip_file(out, c))) if os.path.isfile(clip_file(out, c)) else 0.0
            found.append(problem("frozen", x["id"], a, "the picture stands still for %.1f s" % (b - a), "clip" if own[x["id"]] >= 0.9 else "join", b))

    for start, end in stretches(empty, BLANK_S):
        if start >= seconds - WAKE_UP_S - 0.5 and end - start <= WAKE_UP_S:
            continue  # the dreamer wakes up in a white light
        found.append(problem("empty", clip_at(times, start), start, "nothing but one colour for %.1f s" % (end - start), "clip", end))

    for start, end in speckles(film):
        found.append(problem("speckles", clip_at(times, end), start, "random speckles, like a broken video file", "join", end))

    # Every storyboard picture is the first picture of its clip, so it must be in the film, at the right moment.
    for c, x in zip(plan["clips"], times):
        pic = small_picture(os.path.join(out, "stills", "%s.jpg" % c.get("first_still")))
        if pic is None:
            continue
        first = int(x["start"] * FPS)
        if max([likeness(f, pic) for f in frames[first:int((x["full"] + 0.6) * FPS) + 1]] or [0.0]) >= SAME_PICTURE:
            continue
        mine = small_frames(clip_file(out, c), 0.6) if os.path.isfile(clip_file(out, c)) else []
        in_clip = max([likeness(f, pic) for f in mine] or [0.0]) >= SAME_PICTURE
        found.append(problem("missing_picture", x["id"], x["full"], "%s never appears" % c["first_still"], "join" if in_clip else "clip"))

    # Cuts: the ones between clips are ours. Inside a clip, only a written cut may come, and it must come.
    cuts = jumps(frames)
    borders = [x["start"] for x in times[1:]] + [x["full"] for x in times[1:]]
    inside = [t for t in cuts if all(abs(t - b) > 0.2 for b in borders)]
    frozen = {p["clip"] for p in found if p["kind"] == "frozen"}
    for c in plan["clips"]:
        x = by_id[c["id"]]
        mine = [t for t in inside if x["full"] < t < x["end"]]
        text = c.get("prompt") or ""
        for _, at in pipeline.mid_clip_cuts(text):
            if at is None or at < 0.5:  # "0-3 s: hard cut into the room" is the start of the clip itself
                continue
            near = [t for t in mine if abs(t - x["start"] - at) <= CUT_NEAR_S]
            if near:
                mine.remove(min(near, key=lambda t: abs(t - x["start"] - at)))
            elif c["id"] not in frozen:  # a frozen clip is already on the list
                found.append(problem("missing_cut", x["id"], x["start"] + at, "the scene change written for this second does not come, so the moment after it is missing", "clip"))
        # Other words can ask for a new view too ("3-5 s: the world below is now a small town"), so a jump is only wrong when
        # it comes in the middle of a written step.
        steps = [float(n) for m in pipeline._CUT_RANGE.finditer(text) for n in m.groups()]
        if mine and not re.search(r"\b(?:dissolv|morph|transform|flash|blink|snap|jolt)", text, re.I):
            for t in mine:
                if any(abs(t - x["start"] - s) <= 0.4 for s in steps):
                    continue
                found.append(problem("jump", x["id"], t, "the picture jumps to another view, and nobody asked for that", "clip"))

    if not info["sound"]:
        found.append(problem("silent", None, 0, "the film has no sound", "join"))
    elif (loudest(film) or -100.0) < -60.0:
        found.append(problem("silent", None, 0, "the film's sound is silent", "clip"))
    return {"seconds": round(seconds, 2), "timeline": times, "cuts": cuts, "problems": sorted(found, key=lambda p: (p["at"], p["kind"]))}


def speckles(film):
    """[(start, end)]: a blend made of random dots has far more fine detail than the pictures before and after it."""
    rows = _raw(film, "fps=%d,scale=854:480,scale=854:20:flags=neighbor,format=gray" % FPS, 854 * 20)
    fine = [sum(map(abs, map(operator.sub, f, f[1:]))) / float(len(f)) for f in rows]
    bad = []
    for i, x in enumerate(fine):
        around = fine[max(0, i - 14):max(1, i - 7)] + fine[i + 8:i + 15]
        bad.append(x >= SPECKLES * max([1.0] + around))
    return stretches(bad, 0.12)


# ---------- part 2: a look at the film (paid) ----------
LOOK_SYSTEM = """[FINISHED_FILM_CHECK]
You are the last person who watches a OneDream film before the dreamer sees it. The film was made from a dream: 5 pictures were drawn from a storyboard, each picture was turned into a short clip, and the clips were joined. You get the dream, the storyboard, and frames of the finished film in the right order, each with its clip and its second, and mostly also the film's sound. Reply with one JSON object only.

Look before you judge: for each clip, first write in "seen" what its frames really show from the first to the last one (place, people and how many, objects, light, what moves or changes), in 20-50 words, without copying the storyboard. Then compare "seen" with the storyboard, with the dream and with the other clips.

The first frame of each clip is the picture that was already approved. The frames after it were invented by a video model, so look for mistakes there:
1. wrong_place: the room or place turns into another one inside a clip, a view after a cut is not the place that the storyboard names, or a clip that shows the same place as an earlier clip shows different walls, windows, doors, stairs or furniture.
2. changed: a person, outfit, house, piece of furniture or object from the fixed list looks clearly different from before (another shape, number of floors, material, colour, face or outfit), doubles, or disappears without a reason. Another side, distance or light is not a change.
3. broken: bodies, hands, faces or objects that melt, double or bend in an impossible way, people who pass through things, readable text or logos.
4. wrong_state: the picture shows the opposite of what the storyboard says for that moment (litter in the spotless room, people in the empty house, a warm golden light where cold, pale light was asked).
A strange detail that the dream itself tells is right, not a mistake. Do not report matters of taste, and do not guess: name the second and what you see there.

Then go through the numbered moments of the dream, one by one, and look for each in the frames and the sound:
- "yes": it is clearly there. Give the second.
- "weak": only a part or a small version of it is there (a dozen quiet guests for "everyone I ever met was at the party").
- "no": it is not there.
- "inside": it is only a thought or a feeling, so no picture can show it.
In "forgotten", name events that matter in the dream and are neither in the moments nor in the film (at most 3).

Score from 1 (broken) to 5 (excellent): "story" (the moments and their order), "places" (the right rooms, the same rooms), "people_and_things" (they stay the same), "movement" (it looks natural and alive), "feeling" (light, pace and sound fit what the dreamer felt). Use the whole range; 5 means that you looked for a mistake and found none.

JSON shape, with one entry for every clip and one for every moment:
{"clips":[{"id":"clip1","seen":"","problems":[{"kind":"wrong_place","at":2.4,"what":"","fix":""}]}],"moments":[{"n":1,"there":"yes","at":1.0,"why":""}],"forgotten":[],"scores":{"story":5,"places":5,"people_and_things":5,"movement":5,"feeling":5},"summary":""}
"fix" is one sentence for the video model that says what must be there instead. "summary" is two plain sentences for the dreamer."""

LOOK_KINDS = {"wrong_place": "another place", "changed": "something changed", "broken": "something looks broken", "wrong_state": "the wrong state or light"}
LOOK_SCORES = ("story", "places", "people_and_things", "movement", "feeling")


def frame_times(times, cuts, seconds, most=MAX_FRAMES):
    """The seconds to look at: the start and the end of every view, and points in between. A view ends at a cut."""
    views = []
    for x in times:
        marks = [x["full"]] + [t for t in cuts if x["full"] + 0.3 < t < x["end"] - 0.3] + [min(x["end"], seconds)]
        views += [(x["id"], a, b) for a, b in zip(marks, marks[1:]) if b - a > 0.2]
    gap = 1.2
    while True:
        out = []
        for cid, a, b in views:
            a, b = a + 0.08, b - 0.15
            n = max(2, int(round((b - a) / gap)) + 1) if b - a > 0.4 else 1
            out += [(cid, round(a + (b - a) * k / max(1, n - 1), 2)) for k in range(n)]
        if len(out) <= most or gap > 5:
            return out[:most]
        gap += 0.3


def moments(plan):
    return [{"n": i + 1, "moment": str(x.get("item") or ""), "still": x.get("still")} for i, x in enumerate(plan.get("coverage") or []) if x.get("item")]


def look_text(dream, plan, measured):
    """The text that goes along with the frames: the dream, the storyboard and the measured seconds."""
    still = {s["id"]: s for s in plan["stills"]}
    felt = {}
    for f in plan.get("felt") or []:
        if isinstance(f, dict) and f.get("still"):
            felt.setdefault(f["still"], []).append(str(f.get("feeling") or f.get("answer") or ""))
    lines = ["The dream:\n<<<\n%s\n>>>" % str(dream or "").strip(), "Film title: %s\nLook: %s" % (plan.get("title", ""), plan.get("look", ""))]
    if plan.get("fixed"):
        lines.append("The fixed list (these always look the same):\n" + "\n".join("- %s: %s" % (f["name"], f["look"]) for f in plan["fixed"]))
    clip_of = {c["first_still"]: c["id"] for c in plan["clips"]}
    for c, x in zip(plan["clips"], measured["timeline"]):
        s = still.get(c["first_still"]) or {}
        t = "%s, %.1f to %.1f s of the film" % (c["id"], x["full"], x["end"])
        t += "\n  Place: %s" % (s.get("place") or "see the picture")
        if s.get("same_place_as") in clip_of:
            t += " (the same place as in %s: compare them)" % clip_of[s["same_place_as"]]
        if s.get("shows"):
            t += "\n  Shows: %s" % ", ".join(s["shows"])
        if s.get("light"):
            t += "\n  Light: %s" % s["light"]
        if any(felt.get(c["first_still"]) or []):
            t += "\n  The dreamer felt: %s" % "; ".join(x for x in felt[c["first_still"]] if x)
        t += "\n  What should happen (seconds of the clip, add %.1f for the film): %s" % (x["start"], c.get("prompt") or "")
        lines.append(t)
    if measured["cuts"]:
        lines.append("The picture really changes to another view at these seconds: %s" % ", ".join("%.1f" % t for t in measured["cuts"]))
    ms = moments(plan)
    if ms:
        lines.append("Moments of the dream:\n" + "\n".join("%d. %s (planned in %s)" % (m["n"], m["moment"], clip_of.get(m["still"], "?")) for m in ms))
    return "\n\n".join(lines)


def grab(film, times, folder, width=768):
    """Save the frames at these seconds. Returns [(clip id, second, file)]."""
    out = []
    for k, (cid, t) in enumerate(times):
        f = os.path.join(folder, "f%02d.jpg" % k)
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "%.3f" % t, "-i", film, "-frames:v", "1", "-vf", "scale=%d:-2" % width, "-q:v", "4", f], capture_output=True)
        if os.path.isfile(f):
            out.append((cid, t, f))
    return out


def contact_sheet(files, dest, columns=5):
    """All the frames on one picture, for a person."""
    if not files:
        return None
    rows = (len(files) + columns - 1) // columns
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", os.path.join(os.path.dirname(files[0]), "f%02d.jpg"), "-frames:v", "1",
                    "-vf", "scale=480:-2,tile=%dx%d:margin=6:padding=6" % (columns, rows), "-q:v", "4", dest], capture_output=True)
    return dest if os.path.isfile(dest) else None


def look(dream, plan, film, measured, out, ledger, log=print):
    """Ask Gemini to watch the film. Returns its answer in our own shape, or {"skipped": reason}. It never stops a film."""
    if ledger.counted + LOOK_WORST_CNY > ledger.cap + 1e-9:
        return {"skipped": "no budget left below the cap of %.2f CNY" % ledger.cap}
    try:
        key = pipeline.read_key("GEMINI_KEY_FILE", "~/.config/gemini/key")
    except pipeline.PipelineError as e:
        return {"skipped": str(e)}
    b64 = lambda f: base64.b64encode(pipeline.read_bytes(f)).decode()
    with tempfile.TemporaryDirectory() as td:
        shots = grab(film, frame_times(measured["timeline"], measured["cuts"], measured["seconds"]), td)
        if not shots:
            return {"skipped": "no frames"}
        contact_sheet([f for _, _, f in shots], os.path.join(out, "film-check.jpg"))
        parts = [{"text": look_text(dream, plan, measured)}]
        for cid, t, f in shots:
            parts += [{"text": "%s, second %.1f:" % (cid, t)}, {"inlineData": {"mimeType": "image/jpeg", "data": b64(f)}}]
        wav = os.path.join(td, "sound.wav")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", film, "-vn", "-ac", "1", "-ar", "16000", wav], capture_output=True)
        if os.path.isfile(wav):
            parts += [{"text": "The sound of the whole film:"}, {"inlineData": {"mimeType": "audio/wav", "data": b64(wav)}}]
        body = {"systemInstruction": {"parts": [{"text": LOOK_SYSTEM}]}, "contents": [{"role": "user", "parts": parts}],
                "generationConfig": {"temperature": 0.1, "maxOutputTokens": 8000, "responseMimeType": "application/json"}}
        t0 = time.time()
        code, text = pipeline.curl("POST", pipeline.gemini_vision_url(LOOK_MODEL), {"x-goog-api-key": key, "Content-Type": "application/json"}, body, timeout=240)
    if code != 200:
        return {"skipped": "HTTP %s %s" % (code, text[:160])}
    try:
        resp = json.loads(text)
        um = resp.get("usageMetadata") or {}
        usd_in, usd_out = LOOK_USD.get(LOOK_MODEL, (1.50, 7.50))
        usd = (um.get("promptTokenCount", 30000) * usd_in + (um.get("candidatesTokenCount", 2000) + um.get("thoughtsTokenCount", 0)) * usd_out) / 1e6
        ledger.add("film check", max(0.01, usd * pipeline.FX_CNY_PER_USD), {"usage": um, "model": LOOK_MODEL, "seconds": round(time.time() - t0, 1), "frames": len(shots)})
        answer = pipeline.parse_json("\n".join(str(p.get("text") or "") for p in resp["candidates"][0]["content"]["parts"] if isinstance(p, dict)))
    except (ValueError, KeyError, IndexError, TypeError, pipeline.PipelineError) as e:
        return {"skipped": "unusable answer (%s)" % str(e)[:120]}
    return read_look(plan, measured, answer)


def _number(x, default=None):
    try:
        return float(x)
    except (TypeError, ValueError):
        return default


def read_look(plan, measured, answer):
    """Put Gemini's answer into our own shape: {"problems", "moments", "forgotten", "scores", "seen", "summary"}."""
    where = {x["id"]: x for x in measured["timeline"]}
    found, seen = [], {}
    for e in answer.get("clips") or []:
        cid = str(e.get("id") or "") if isinstance(e, dict) else ""
        if cid not in where:
            continue
        seen[cid] = str(e.get("seen") or "").strip()
        for p in e.get("problems") or []:
            what = str(p.get("what") or "").strip() if isinstance(p, dict) else ""
            if what and p.get("kind") in LOOK_KINDS:
                at = min(max(_number(p.get("at"), where[cid]["full"]), where[cid]["start"]), where[cid]["end"])
                found.append(dict(problem(p["kind"], cid, at, what, "clip"), prompt_fix=str(p.get("fix") or "").strip()))
    said = {int(_number(m.get("n"), 0)): m for m in answer.get("moments") or [] if isinstance(m, dict)}
    clip_of = {c["first_still"]: c["id"] for c in plan["clips"]}
    ms = []
    for m in moments(plan):
        a = said.get(m["n"]) or {}
        there = a.get("there") if a.get("there") in ("yes", "weak", "no", "inside") else "unknown"
        ms.append({"moment": m["moment"], "clip": clip_of.get(m["still"]), "there": there, "at": _number(a.get("at")), "why": str(a.get("why") or "").strip()})
        if there == "no":
            cid = clip_of.get(m["still"])
            at = where[cid]["full"] if cid in where else 0
            found.append(problem("missing_moment", cid, at, "this moment of the dream is missing: %s" % m["moment"], "clip"))
    scores = {k: int(max(1, min(5, round(_number((answer.get("scores") or {}).get(k), 3))))) for k in LOOK_SCORES}
    return {"problems": found, "moments": ms, "forgotten": [str(x).strip() for x in answer.get("forgotten") or [] if str(x).strip()][:3],
            "scores": scores, "seen": seen, "summary": str(answer.get("summary") or "").strip()}


# ---------- both parts together ----------
def looked_at(state):
    """The result of an earlier look at a film made of the very same clips, so it is never paid twice."""
    old = state.get("film_check") or {}
    return old if (old.get("look") or {}).get("scores") and old.get("tasks") == clip_tasks(state) else None


def clip_tasks(state):
    return {cid: t.get("task_id") for cid, t in (state.get("clip_tasks") or {}).items()}


def check_film(film, plan, out, dream="", ledger=None, log=print):
    """Watch the film, write film-check.json, and return the result. With a ledger, Gemini looks too (paid)."""
    m = measure(film, plan, out)
    if m is None:
        log("film check: ffmpeg not found, skipped")
        return {"pass": None, "problems": [], "skipped": "no ffmpeg"}
    broken = [p for p in m["problems"] if p["kind"] in BROKEN]
    res = dict(m, broken=bool(broken), film=os.path.basename(film))
    for p in m["problems"]:
        log("film check: %s at %.1f s: %s (%s)" % (p["clip"] or "film", p["at"], p["what"], repair_words(plan, p)))
    if ledger is not None and not broken:  # a film that is broken is repaired first; a paid look now would be thrown away
        seen = look(dream, plan, film, m, out, ledger, log)
        res["look"] = seen
        if seen.get("skipped"):
            log("film check: nobody looked at the rooms and moments (%s)" % seen["skipped"])
        else:
            res["problems"] = m["problems"] + seen["problems"]
            for p in seen["problems"]:
                log("film check: %s at %.1f s: %s: %s (%s)" % (p["clip"] or "film", p["at"], LOOK_KINDS.get(p["kind"], "missing"), p["what"], repair_words(plan, p)))
            for x in seen["moments"]:
                if x["there"] == "weak":
                    log("film check: %s: weak: %s (%s)" % (x["clip"], x["moment"], x["why"]))
            log("film check: scores %s" % ", ".join("%s %d/5" % (k.replace("_", " "), v) for k, v in seen["scores"].items()))
    elif ledger is not None:
        res["look"] = {"skipped": "the film is broken, repair it first"}
    res["pass"] = not res["problems"]
    if res["pass"]:
        log("film check: nothing wrong found" + ("" if (res.get("look") or {}).get("scores") else " (free part only)"))
    with open(os.path.join(out, "film-check.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, indent=1, ensure_ascii=False)
    return res


def in_words(res, only_broken=False):
    """The problems in one line, for a log or an error text."""
    return "; ".join("%s at %.1f s: %s" % (p["clip"] or "film", p["at"], p["what"]) for p in res.get("problems") or [] if not only_broken or p["kind"] in BROKEN)


def broken_clips(state):
    """The clips that the last check found broken and that were not made again yet."""
    before = {x["clip"] for x in state.get("clip_redone") or []}
    problems = (state.get("film_check") or {}).get("problems") or []
    return sorted({p["clip"] for p in problems if p["kind"] in BROKEN and p["fix"] == "clip" and p["clip"]} - before)


def correction(state, cid):
    """What the video model must get right this time, from the problems that the last check found in this clip."""
    problems = [p for p in (state.get("film_check") or {}).get("problems") or [] if p["clip"] == cid]
    words = ["The picture never stands still: the camera and the people keep moving the whole time."] if any(p["kind"] == "frozen" for p in problems) else []
    return " ".join(words + [p["prompt_fix"] for p in problems if p.get("prompt_fix")])


def repair_words(plan, p):
    if p["fix"] == "join":
        return "join again, free"
    secs = next((c["duration"] for c in plan["clips"] if c["id"] == p["clip"]), None)
    return "make %s again, %.2f CNY" % (p["clip"], secs * pipeline.VIDEO_CNY_PER_S) if secs else "look at it"


def main(argv):
    args = [a for i, a in enumerate(argv) if not a.startswith("--") and (i == 0 or argv[i - 1] not in ("--film", "--max-cny"))]
    if not args:
        sys.exit(__doc__)
    out = args[0].rstrip("/")
    with open(os.path.join(out, "state.json"), encoding="utf-8") as f:
        state = json.load(f)
    film = argv[argv.index("--film") + 1] if "--film" in argv else os.path.join(out, os.path.basename(out) + ".mp4")
    ledger = None
    if "--ai" in argv:
        if "--yes" not in argv or "--max-cny" not in argv:
            print("The look by %s is paid: about 0.1 CNY, at most %.2f. Add --yes --max-cny N." % (LOOK_MODEL, LOOK_WORST_CNY))
            return 0
        ledger = pipeline.Ledger({}, float(argv[argv.index("--max-cny") + 1]))
    res = check_film(film, state["plan"], out, state.get("dream") or "", ledger)
    if ledger:
        print("spent: %.2f CNY" % ledger.total)
    return 0 if res["pass"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
