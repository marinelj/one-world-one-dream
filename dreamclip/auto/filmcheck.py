#!/usr/bin/env python3
"""Watches a finished dream film before anybody else does (Gate 4).

Two parts:
  measure()  free, on this computer: frozen, empty or speckled picture, missing sound, wrong length, a storyboard picture
             that never appears, a written cut that never comes, a jump that nobody asked for.
  look()     a paid look by Gemini (about 0.2 CNY): wrong rooms, houses or things that change, missing moments of the dream.

In a one-shot film every cut is wrong, and so is a picture that melts into the next one. Its legs are clips like any other: one of
them can be made again alone (about 1.20 CNY). A one-shot film without legs (started on 23 or 24 Dec 2026) is one video, looked at
with the times of the storyboard; making one scene again means making the whole film again (6.00 CNY), so nothing does that by
itself: the owner decides (make_dream.py --redo-clip film).

Nothing here makes or changes a film. The result says what is wrong, where, and which step can repair it:
  "join"  join the clips again (free; run_join does it by itself)
  "clip"  this clip must be made again (paid: make_dream.py --redo-clip clip4)

  python3 filmcheck.py out/beach-party                          the free part, for a film folder with state.json
  python3 filmcheck.py out/beach-party --film other.mp4         the same storyboard, another film file
  python3 filmcheck.py out/beach-party --ai --yes --max-cny 0.3 both parts (Gemini is paid)
"""
import base64, json, operator, os, re, shutil, subprocess, sys, tempfile, threading, time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pipeline  # noqa: E402

FPS = 24
SMALL_W, SMALL_H = 64, 36                 # small copies are enough to compare pictures, and quick in plain Python
SAME_PICTURE = 0.85                       # real films: 0.99 where the picture is, 0.32 where it is missing
JUMP_MIN, JUMP_TIMES = 15.0, 4.0          # a scene cut changes this many grey levels, and this many times the usual movement
# A cut in the middle of a movement changes the picture only a little more than the movement does. So the old view is first moved along with
# the camera; what still differs then is 2.9 to 3.9 times as much as usual at the 3 cuts that were missed like this, and at most 1.7 times
# where a view only moves fast, 2.3 where a light goes on (12 films, 27 Dec 2026).
HIDDEN_LOOK, HIDDEN_TIMES, HIDDEN_X, HIDDEN_Y = 1.4, 2.6, 16, 6
SPECKLES = 2.0                            # fine detail against the seconds around it: 1.2 at most in good films, 8.6 in a bad blend
BLANK = 3.0                               # spread of the grey levels of an empty (black, white, one-colour) picture
BLANK_S, WAKE_UP_S = 0.7, 2.0             # shorter is a normal fade; the last seconds may fade to white when the dreamer wakes
MELT_S, MELT_REST, MELT_MIN = 10 / 24.0, 0.16, 14.0  # a fade: the middle picture is a mix of the ones 0.4 s before and after it
# Somebody pops into the picture: between two frames a joined part of it changes and stays changed, while the rest is calm. Found the film
# crew of the first test film (20 blocks) and gave no false alarm in 16 other films, where a lone frame has 8 blocks at most (24 Dec 2026).
POP_BLOCK, POP_MIN, POP_TIMES, POP_BLOCKS, POP_CALM = 4, 14.0, 5.0, 10, 4.0
# The view moves backwards: every picture is a smaller copy of the one a quarter of a second before. In 17 films it found 7
# places: 6 where the view really goes backwards, and one where the dreamer only sits up in bed.
BACK_STEP, BACK_RUNS = 6, 3
CUT_NEAR_S = 1.0                          # a written cut comes at most this far from its time

LOOK_MODEL = os.environ.get("FILM_CHECK_MODEL", "gemini-3.5-flash-lite")
LOOK_USD = {"gemini-3.5-flash-lite": (0.30, 2.50), "gemini-3.8-flash": (1.50, 7.50), "gemini-3.6-flash": (1.50, 7.50)}  # per M tokens in, out
ASK_CNY, JUDGE_CNY = 0.015, 0.05          # typical cost of one small question, and of the judge
JUDGES = 3
ASK_TOKENS, JUDGE_TOKENS = 900, 4500      # Gemini stops an answer here (thinking included), so a question has a highest price
IMAGE_TOKENS = 1120                       # the most for one picture at the default resolution (Google's "media resolution" page)
RETRY_S = 5                               # wait before the one new try when Google is busy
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
    if pipeline.one_video(plan):  # its scenes begin when the storyboard says
        times, at = [], 0.0
        for c in clips:
            times.append({"id": c["id"], "start": round(at, 3), "full": round(at, 3), "end": round(at + c["duration"], 3)})
            at += c["duration"]
        length = pipeline.probe_duration(clip_file(out, {"id": pipeline.FILM_ID}), at)
        times[-1]["end"] = round(max(length, times[-1]["start"] + 0.5), 3)
        return times, length
    durations = [pipeline.probe_duration(clip_file(out, c), c["duration"]) for c in clips]
    if plan.get("legs"):  # the first frame of a leg is the last one of the leg before it, and is shown once
        durations = durations[:1] + [d - 1.0 / FPS for d in durations[1:]]
    blended, plain = [], []
    for times, transitions in ((blended, pipeline.join_transitions(plan)), (plain, [("cut", 0.0)] * (len(clips) - 1))):
        end = 0.0
        for i, d in enumerate(durations):
            td = 0.0
            if i and transitions[i - 1][0] not in ("cut", "leg"):
                td = max(0.05, min(float(transitions[i - 1][1]), end * 0.4, d * 0.4))
            start = max(0.0, end - td)
            end = start + d
            times.append({"id": clips[i]["id"], "start": round(start, 3), "full": round(start + td, 3), "end": round(end, 3)})
    best = min((blended, plain), key=lambda t: abs(t[-1]["end"] - seconds))
    return best, best[-1]["end"]


def clip_file(out, c):
    return os.path.join(out, "clips", c["id"] + ".mp4")


def made_as(plan, c):
    """The video file that this scene is in: its own clip, or the one video of a one-shot film."""
    return {"id": pipeline.FILM_ID} if pipeline.one_video(plan) else c


def melts(frames):
    """[(start, end)]: where one picture melts into another one, or somebody fades in like a ghost. There, the picture in the
    middle is a mix of the one before and the one after. A camera or a person that really moves never gives such a mix."""
    k, flags = int(round(MELT_S * FPS)), [False] * len(frames)
    for i in range(k, len(frames) - k):
        a, m, b = frames[i - k], frames[i], frames[i + k]
        way = list(map(operator.sub, b, a))
        size = float(sum(map(operator.mul, way, way)))
        if size < MELT_MIN ** 2 * len(way):
            continue
        done = list(map(operator.sub, m, a))
        part = sum(map(operator.mul, done, way)) / size
        if 0.2 < part < 0.8:
            rest = sum((d - part * w) ** 2 for d, w in zip(done, way))
            flags[i] = (rest / size) ** 0.5 < MELT_REST
    return stretches(flags, 0.3)


def pops(frames):
    """Seconds at which somebody or something stands in the picture from one frame to the next (or is gone), like the film crew that no
    cut brought in. Small things and quick camera moves change many frames in a row, so only a lone frame counts."""
    side, across, down = POP_BLOCK, SMALL_W // POP_BLOCK, SMALL_H // POP_BLOCK
    blocks = []
    for f in frames:
        row = [0] * (across * down * 3)
        for y in range(down * side):
            for x in range(across * side):
                k, p = (y // side * across + x // side) * 3, (y * SMALL_W + x) * 3
                row[k] += f[p]
                row[k + 1] += f[p + 1]
                row[k + 2] += f[p + 2]
        blocks.append([v / float(side * side) for v in row])
    change = lambda a, b, k: (abs(a[k] - b[k]) + abs(a[k + 1] - b[k + 1]) + abs(a[k + 2] - b[k + 2])) / 3
    n = across * down
    steps = [[change(a, b, k * 3) for k in range(n)] for a, b in zip(blocks, blocks[1:])]
    found = []
    for i in range(3, len(steps) - 3):
        hit = [b for b in range(n) if steps[i][b] >= POP_MIN]
        if len(hit) < POP_BLOCKS // 2:
            continue
        near = steps[max(0, i - 5):i] + steps[i + 1:i + 6]
        hit = {b for b in hit if steps[i][b] >= POP_TIMES * max(1.0, sorted(x[b] for x in near)[len(near) * 3 // 4])}
        if median([steps[i][b] for b in range(n) if b not in hit]) >= POP_CALM or len(hit) > n * 0.6:
            continue  # the whole picture moves or changes: a cut, a turn of the head
        after = blocks[min(len(blocks) - 1, i + 7)]
        left, biggest = {b for b in hit if change(after, blocks[i], b * 3) >= POP_MIN * 0.7}, 0
        while left:
            todo, size = [left.pop()], 0
            while todo:
                b = todo.pop()
                size += 1
                for c in ([b - 1] if b % across else []) + ([b + 1] if b % across < across - 1 else []) + [b - across, b + across]:
                    if c in left:
                        left.discard(c)
                        todo.append(c)
            biggest = max(biggest, size)
        if biggest >= POP_BLOCKS // 2:
            found.append((i + 1, biggest))
    return [round(i / float(FPS), 2) for i, size in found if size >= POP_BLOCKS and not any(0 < abs(i - j) <= FPS // 2 for j, _ in found)]


def backwards(frames):
    """[(start, end)]: where the view moves backwards for longer than a moment of shock. For two pictures a quarter of a second apart,
    it looks for the zoom and the small turn that make one out of the other."""
    grey = [[f[k] + f[k + 1] + f[k + 2] for k in range(0, len(f), 3)] for f in frames[::BACK_STEP]]
    points = [(x, y) for x in range(6, SMALL_W - 6, 4) for y in range(4, SMALL_H - 3, 4)]
    zooms = (0.80, 0.84, 0.88, 0.92, 0.95, 0.975, 1.0, 1.025, 1.05, 1.09, 1.14, 1.19, 1.25)
    turns = [(dx, dy) for dx in (-3, -1.5, 0, 1.5, 3) for dy in (-2, 0, 2)]
    midx, midy = (SMALL_W - 1) / 2.0, (SMALL_H - 1) / 2.0

    def off(a, b, zoom, dx, dy):
        total = n = 0
        for x, y in points:
            u, v = midx + (x - midx) / zoom + dx, midy + (y - midy) / zoom + dy
            if zoom < 1 and not (0 <= u <= SMALL_W - 1 and 0 <= v <= SMALL_H - 1):
                continue  # the edge of the wider view was not in the picture before
            i, j = int(min(SMALL_W - 2, max(0, u))), int(min(SMALL_H - 2, max(0, v)))
            fu, fv, k = u - i, v - j, j * SMALL_W + i
            total += abs((a[k] * (1 - fu) + a[k + 1] * fu) * (1 - fv) + (a[k + SMALL_W] * (1 - fu) + a[k + SMALL_W + 1] * fu) * fv - b[y * SMALL_W + x])
            n += 1
        return total / 3.0 / n if n >= 50 else 1e9

    back = []
    for a, b in zip(grey, grey[1:]):
        still = off(a, b, 1.0, 0, 0)
        best, zoom = min((off(a, b, z, dx, dy), z) for z in zooms for dx, dy in turns) if still > 2 else (still, 1.0)
        back.append(zoom <= 0.975 and best < 0.75 * still)
    out, start = [], None
    for i, x in enumerate(back + [False]):
        if x and start is None:
            start = i
        elif not x and start is not None:
            if i - start >= BACK_RUNS:
                out.append((round(start * BACK_STEP / float(FPS), 2), round(i * BACK_STEP / float(FPS), 2)))
            start = None
    return out


def clip_at(times, t):
    return next((x["id"] for x in reversed(times) if t >= x["start"] - 1e-6), times[0]["id"])


def unlike(a, b):
    """How different two frames are after the view of a was moved along with the camera (grey levels)."""
    rows = [[[sum(f[k:k + 3]) / 3.0 for k in range(y * SMALL_W * 3, (y + 1) * SMALL_W * 3, 3)] for y in range(SMALL_H)] for f in (a, b)]
    best = 255.0
    for dx in range(-HIDDEN_X, HIDDEN_X + 1):
        wide = SMALL_W - abs(dx)
        left, right = [r[max(0, dx):max(0, dx) + wide] for r in rows[0]], [r[max(0, -dx):max(0, -dx) + wide] for r in rows[1]]
        for dy in range(-HIDDEN_Y, HIDDEN_Y + 1):
            pairs = list(zip(left[max(0, dy):], right[max(0, -dy):]))
            best = min(best, sum(sum(map(abs, map(operator.sub, p, q))) for p, q in pairs) / float(wide * len(pairs)))
    return best


def jumps(frames):
    """Seconds at which the picture jumps to another one, also in the middle of a movement."""
    d = [difference(a, b) for a, b in zip(frames, frames[1:])]
    out, known = [], {}

    def left(i):
        if i not in known:
            known[i] = unlike(frames[i], frames[i + 1])
        return known[i]
    for i, x in enumerate(d):
        near = d[max(0, i - 6):i] + d[i + 1:i + 7]
        usual = max(1.0, median(near))
        if x < JUMP_MIN or x < HIDDEN_LOOK * usual:
            continue
        if x >= JUMP_TIMES * usual or (left(i) >= JUMP_MIN and left(i) >= HIDDEN_TIMES * max(1.0, median(
                [left(j) for j in range(max(0, i - 4), min(len(d), i + 5)) if j != i]))):
            out.append(round((i + 1) / float(FPS), 2))
    return out


def problem(kind, clip, at, what, fix, until=None):
    return dict({"kind": kind, "clip": clip, "at": round(at, 2), "what": what, "fix": fix}, **({"until": round(until, 2)} if until else {}))


def measure(film, plan, out):
    """Watch the film on this computer. Returns {"seconds", "timeline", "cuts", "problems"}, or None without ffmpeg."""
    if not (shutil.which("ffmpeg") and shutil.which("ffprobe")):
        return None
    info = film_info(film)
    st = os.stat(film)
    mark = (os.path.abspath(film), st.st_mtime_ns, st.st_size, json.dumps([plan.get("clips"), plan.get("one_shot")], sort_keys=True))
    if mark in _measured:  # the join has just watched this same file
        return json.loads(_measured[mark])
    res = _measure(film, info, plan, out)
    _measured.clear()
    _measured[mark] = json.dumps(res)
    return res


_measured = {}
_FLEES = re.compile(r"\b(?:chas(?:e[sd]?|ing)|pursu\w*|flee\w*|fled|escap\w*|run(?:s|ning)? (?:away|from|off)|ran (?:away|from|off)|after (?:me|us|the dreamer|the camera|the view))\b|追|逃", re.I)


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
                own[x["id"]] = sum(e - s for s, e in pipeline.freezes(clip_file(out, made_as(plan, c)))) if os.path.isfile(clip_file(out, made_as(plan, c))) else 0.0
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
        if pipeline.one_video(plan):  # the shot passes through the picture somewhere near its time, maybe from another angle: a hint
            if max([likeness(f, pic) for f in frames[max(0, first - 2 * FPS):int((x["end"] + 2) * FPS):3]] or [0.0]) < SAME_PICTURE:
                found.append(problem("passed_by", x["id"], x["start"], "the film never quite reaches the picture %s" % c["first_still"], "clip"))
            continue
        if max([likeness(f, pic) for f in frames[first:int((x["full"] + 0.6) * FPS) + 1]] or [0.0]) >= SAME_PICTURE:
            continue
        mine = small_frames(clip_file(out, c), 0.6) if os.path.isfile(clip_file(out, c)) else []
        in_clip = max([likeness(f, pic) for f in mine] or [0.0]) >= SAME_PICTURE
        found.append(problem("missing_picture", x["id"], x["full"], "%s never appears" % c["first_still"], "join" if in_clip else "clip"))

    # Cuts: the ones between clips are ours. Inside a clip, only a written cut may come, and it must come.
    cuts = jumps(frames)
    if plan.get("one_shot"):
        dark = lambda t: any(empty[max(0, int(t * FPS) - 8):int(t * FPS) + 9])  # the dreamer's eyes close and open, or the view turns out of the dark
        found += [problem("jump", clip_at(times, t), t, "the film cuts, but it should be one unbroken shot", "clip") for t in cuts if not dark(t)]
        found += [problem("melt", clip_at(times, a), a, "one picture melts into another one, or somebody fades in like a ghost", "clip", b) for a, b in melts(frames)]
        found += [problem("pop", clip_at(times, t), t, "somebody or something is suddenly in the picture, or suddenly gone", "clip") for t in pops(frames)
                  if all(abs(t - c) > 0.3 for c in cuts) and not dark(t)]
        hints = []
        for a, b in backwards(frames):
            c = next(c for c in plan["clips"] if c["id"] == clip_at(times, a))
            words = " ".join([c.get("prompt") or "", c.get("link") or ""] + [m["words"] for m in plan.get("must_see") or [] if c["id"] in m["clips"]])
            flees = _FLEES.search(words)  # stepping back from a thing can be right, but nobody flees like that
            (found if flees else hints).append(problem("backwards", c["id"], a, "the view moves backwards" + (" while the dreamer flees" if flees else ""), "clip", b))
        return dict(_with_sound(film, info, seconds, times, cuts, found), hints=hints)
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

    return _with_sound(film, info, seconds, times, cuts, found)


def _with_sound(film, info, seconds, times, cuts, found):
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
# One big question ("here is the storyboard, is the film right?") does not work: tested on 23 December 2026, Gemini gave
# 5 out of 5 to another house and to two wrong pictures, because it repeated the storyboard. So the questions are small,
# and whoever looks at a picture never gets the story:
#   compare  two pictures: is this the same room, house or object?
#   witness  one view of the film: what do you see? And one for the sound: what do you hear?
#   judge    reads only the witness's words, never sees the film, and must quote them for every moment of the dream.
COMPARE = """You compare two pictures. You know nothing about where they come from. The thing to compare: %s.
1. In "first", describe that thing in image 1, part by part (%s).
2. In "second", describe it in image 2 in the same way, looking again, not copying "first".
3. In "differences", list what is different and can't come from another viewing side, distance, light, people or litter.
4. "same": "yes" if it can be the very same one, "no" if it must be another one, "unclear" if too little of it is visible in one of the images.
Reply with one JSON object only: {"first":"","second":"","differences":[],"same":"yes"}"""

# Asked only when the two pictures differ, without the pictures: the comparer does not know the story, so it can't know that a
# well which is only a line in picture 1 is dug out in picture 3 because the dream says so.
WANTED = """A film goes through these scenes, in this order:
%s

Somebody who does not know the story compared "%s" in the pictures of %s and %s, and found this difference: %s
Is this difference what the story does to it between these two scenes (it is dug, opened, built, broken, cleaned, filled, emptied, grown, wet, dirty, put on or taken off, as the texts say), or is it a mistake (the texts don't ask for it: another shape, material, colour, number of floors, another object)?
Reply with one JSON object only, "why" in at most 25 words: {"why":"","wanted":"yes|no"}"""

WITNESS = """These images are from one short view of a silent film, in the right order. You know nothing about its story, so write only what you see, and do not guess why.
- "place": indoors or outdoors, what kind of place, and its fixed parts (floor or ground, walls, windows and doors, stairs, big furniture).
- "people": how many you can count, about how old, what they wear, and what each of them does. "nobody" if there is nobody.
- "things": the important objects, their colour, and where they stand. Is the place tidy or full of litter?
- "light": the light and the colours.
- "change": what is different between the first and the last image.
- "odd": only what no real camera could see, for example a third arm, a face that melts, or an object without a part that it needs. Empty if there is nothing like that.
Reply with one JSON object only: {"place":"","people":"","things":"","light":"","change":"","odd":""}"""

LISTEN = """Write what you hear in this sound of a short film, in the order it comes, with the second. Write spoken words in their own language, and add an English translation. Do not guess what the film is about.
Reply with one JSON object only: {"heard":""}"""

JUDGE = """You check a short film without seeing it. A witness who does not know the story wrote down what is in each view, and what can be heard. You also get the plan of the film. Only the words of the witness are proof. The plan is not proof.

1. For each numbered moment of the dream, look for it in the witness's words:
- "yes": the witness describes it clearly.
- "weak": the witness describes only a part or a small version of it (three birds for "a thousand birds fill the sky"). When somebody does something in the moment (breaks in, runs away, throws a thing), the witness must see somebody do it; the place alone is "weak".
- "no": nothing in the witness's words shows it.
- "inside": it is only a thought, a feeling or a fact that no picture or sound can show.
In "quote", copy the exact words of the witness that show it, at most 12 words, letter by letter. Leave it empty for "no" and "inside". In "why", say in one short sentence what is there and what is missing.
2. In "against", list where the witness's words say the opposite of the plan for that view: people in an empty house, litter in a clean room, warm golden light where cold light was planned, another kind of place. Copy the exact words of the witness in "quote". Small matters, other words for the same thing and things that the witness does not mention are not against the plan.
3. In "popped", list every person, animal, vehicle or big thing that, in the witness's words for one view ("change", "people"), is there in one image and not in the other, when nothing says how it came or went (walked in, drove off, a door opened, the view turned). Copy the exact words of the witness in "quote".

A moment that begins with "Viewer:" asks if a stranger who never read the dream understands it. It is never "inside". It is "yes" only when the witness's words alone tell it:
- The witness has never read the dream, so never look for the dream's own words. Ask: does the witness describe what this sentence describes? A sentence about a job, a feeling or hard work is there when the witness describes what one sees or hears of it: the work place, the slow heavy work, the arm that is thrown out, an order that is shouted ("Come on! Hurry up!" is anger and impatience).
- (speech) the witness heard words that can be understood. Mumbling, a sigh, a shout without words or a moving mouth is "weak"; no voice at all is "no".
- (feeling) the witness saw what the body did because of it. A look, a face, a stare, an open mouth or standing still is "weak".
- (relation) the witness saw what the one did to the other one, and it was different with the others. A look is "weak"; seen only once is "weak".
- (strongest) the witness, who does not know the dream, names the thing itself, and it fills the picture in good light. A few of them, small or in the dark is "weak". So is a sign for it that you only understand because you know the dream: when the witness saw flags on a field, that is not "all the houses they will build".
Reply with one JSON object only, with one entry for every moment:
{"moments":[{"n":1,"there":"yes","view":1,"quote":"","why":""}],"against":[{"view":1,"planned":"","quote":""}],"popped":[{"view":1,"what":"","quote":""}]}"""

LOOK_KINDS = {"wrong_place": "another place", "changed": "it changed", "against": "not what was planned", "missing_moment": "missing", "pop": "from nowhere"}
# The last word counts: a "beach house" and a "street lamp" are things.
_GROUND = re.compile(r"\b(?:slopes?|hills?|hillsides?|mountains?|ground|floor|fields?|roads?|streets?|alleys?|alleyways?|paths?|pavement|gardens?|yards?|lawn|"
                     r"beach|sand|sea|ocean|water|lake|river|sky|forest|woods|desert|snow|grass)$", re.I)
_PERSON = re.compile(r"\b(?:m[ae]n|wom[ae]n|boys?|girls?|persons?|people|child|children|teenagers?|adults?|male|female|years? old|(?:early|mid|late)[- ](?:teens|\w+ties)|hair|beard|faces?|clothes)\b", re.I)


class Asker:
    """Sends the small questions, several at the same time, and stops before the cap. Every answer is JSON or None."""

    def __init__(self, ledger, step="film check", log=print):
        self.ledger, self.step, self.log = ledger, step, log
        self.key = pipeline.read_key("GEMINI_KEY_FILE", "~/.config/gemini/key")
        self.lock, self.reserved, self.refused, self.cny = threading.Lock(), 0.0, None, 0.0
        self.used = {"promptTokenCount": 0, "candidatesTokenCount": 0, "questions": 0}

    @staticmethod
    def cost(read, written):
        usd_in, usd_out = LOOK_USD.get(LOOK_MODEL, (1.50, 7.50))
        return (read * usd_in + written * usd_out) / 1e6 * pipeline.FX_CNY_PER_USD

    @classmethod
    def highest_price(cls, text, files, most):
        """The most this question can cost in CNY. A token is at least one byte of text; sound has 32 tokens a second."""
        read = len(text.encode("utf-8")) + sum(len(label.encode("utf-8")) + (os.path.getsize(p) // 1000 + 100 if p.endswith(".wav") else IMAGE_TOKENS) for label, p in files)
        return cls.cost(read, most)

    def ask(self, text, files=(), most=ASK_TOKENS):
        """files: [(label, path)] of jpg or wav. Not asked when its highest price does not fit below the cap. Google does not
        bill an HTTP error; when the cost is not known (cut connection, no token count), the highest price is booked."""
        parts = [{"text": text}]
        for label, path in files:
            mime = "audio/wav" if path.endswith(".wav") else "image/jpeg"
            parts += [{"text": label}, {"inlineData": {"mimeType": mime, "data": base64.b64encode(pipeline.read_bytes(path)).decode()}}]
        body = {"contents": [{"role": "user", "parts": parts}],
                "generationConfig": {"temperature": 0.1, "maxOutputTokens": most, "responseMimeType": "application/json"}}
        price = self.highest_price(text, files, most)
        for attempt in (1, 2):
            with self.lock:
                if self.ledger.counted + self.cny + self.reserved + price > self.ledger.cap - 0.005:  # the bill is rounded
                    self.refused = self.refused or "no budget left below the cap of %.2f CNY" % self.ledger.cap
                    return None
                self.reserved += price
            cost, used, got = price, {}, None
            try:
                code, out = pipeline.curl("POST", pipeline.gemini_vision_url(LOOK_MODEL), {"x-goog-api-key": self.key, "Content-Type": "application/json"}, body, timeout=120)
                if code >= 400:
                    cost = 0.0
                if code != 200:
                    self.refused = self.refused or "HTTP %s %s" % (code, out[:160])
                else:
                    resp = json.loads(out)
                    used = resp.get("usageMetadata") or {}
                    if "promptTokenCount" in used and "candidatesTokenCount" in used:
                        cost = self.cost(used["promptTokenCount"], used["candidatesTokenCount"] + used.get("thoughtsTokenCount", 0))
                    got = pipeline.parse_json("\n".join(str(p.get("text") or "") for p in resp["candidates"][0]["content"]["parts"] if isinstance(p, dict)))
            except (ValueError, KeyError, IndexError, TypeError, AttributeError, pipeline.PipelineError) as e:
                self.log("%s: one unusable answer (%s)" % (self.step, str(e)[:100]))
            finally:
                with self.lock:
                    self.reserved -= price
                    self.cny += cost
                    self.used["questions"] += 1 if cost else 0
                    self.used["promptTokenCount"] += used.get("promptTokenCount", 0)
                    self.used["candidatesTokenCount"] += used.get("candidatesTokenCount", 0) + used.get("thoughtsTokenCount", 0)
            if attempt == 1 and (code == 429 or code >= 500):
                time.sleep(RETRY_S)
                continue
            return got if isinstance(got, dict) else None

    def ask_all(self, jobs):
        """jobs: [(text, files)]. Returns the answers in the same order."""
        with ThreadPoolExecutor(4) as pool:
            return list(pool.map(lambda j: self.ask(*j), jobs))

    def __enter__(self):
        return self

    def __exit__(self, *error):
        """Write the cost of all questions on the film's bill as one line, also when something went wrong."""
        if self.cny:
            self.ledger.add(self.step, max(0.01, self.cny), {"usage": dict(self.used), "model": LOOK_MODEL})


def is_person(fixed):
    return bool(_PERSON.search(fixed.get("look") or ""))


def is_ground(fixed):
    """Ground, water and sky belong to the place. They are not things that must look the same in another picture: a hole that is dug
    into a slope, or its fence posts in another order, made "another slope" (24 Dec 2026, three false alarms and 1.1 CNY of new pictures)."""
    return bool(_GROUND.search(re.split(r",| with | of | in | at | on ", fixed.get("name") or "")[0].strip()))


def thing_words(name):
    return '"%s". If there are several of them, take the one that is most like the one in the other image' % name


def compare_text(name=None):
    """The question about one thing, or about the place when there is no name."""
    if not name:
        return COMPARE % ("the room or the place itself, not the people or the loose things in it",
                          "a room: floor, walls, ceiling, windows and doors, stairs, big furniture; outdoors: ground, buildings, plants, water")
    # Without the last sentence, the same chair in another room was "another chair, because the floor is different".
    return COMPARE % ('%s, and nothing else. Films carry things from place to place, so another room, floor, light, hour or person around it, or hands on it, is normal and never a difference' % thing_words(name),
                      "a house: number of floors, walls, roof, windows, porch or balcony, size; an object: its shape, each part, material, colour. Do not describe what is around it")


def compare_pairs(asker, pairs):
    """pairs: [(first image, second image, thing or None)]. Returns the answers. "no" counts only when it stays "no" with the
    images the other way round; otherwise it becomes "unclear", because a false alarm costs a new picture."""
    ask = lambda some: asker.ask_all([(compare_text(name), [("Image 1:", a), ("Image 2:", b)]) for a, b, name in some])
    answers = ask(pairs)
    doubt = [i for i, x in enumerate(answers) if x and x.get("same") == "no"]
    for i, again in zip(doubt, ask([(pairs[i][1], pairs[i][0], pairs[i][2]) for i in doubt])):
        if not again or again.get("same") != "no":
            answers[i] = dict(answers[i], same="unclear")
    return answers


# ---------- the storyboard pictures, before the video is paid (Gate 2 uses this) ----------
def picture_pairs(plan):
    """[(earlier still, later still, thing or None for the place)]: what must look the same in two pictures. People are
    left out: someone who does not know the story can't tell who is who."""
    things = {f["name"] for f in plan.get("fixed") or [] if not is_person(f) and not is_ground(f)}
    out = []
    for s in plan["stills"]:
        if s.get("same_place_as"):
            out.append((s["same_place_as"], s["id"], None))
        for other, names in pipeline.seen_before(plan, s):
            if other != s.get("same_place_as"):  # in the same place, the things in it are compared with the room
                out += [(other, s["id"], n) for n in names if n in things]
    return out


def compare_stills(plan, out, ledger, room_for=0.0, log=print):
    """Compare the pictures two by two, about 0.01 CNY each. Returns {still: [{"other", "thing", "what"}]} of the wrong ones."""
    pairs = picture_pairs(plan)
    if not pairs or ledger.counted + room_for + ASK_CNY * len(pairs) > ledger.cap + 1e-9:
        return {}
    with Asker(ledger, "still critic pairs", log) as asker, tempfile.TemporaryDirectory() as td:
        small = {}
        for sid in {x for p in pairs for x in p[:2]}:
            src = os.path.join(out, "stills", sid + ".jpg")
            small[sid] = os.path.join(td, sid + ".jpg")
            if not pipeline.to_jpeg(src, small[sid], 1024):
                small[sid] = src
        answers = compare_pairs(asker, [(small[a], small[b], n) for a, b, n in pairs])
        story = wanted_by_story(asker, plan, [(p, x) for p, x in zip(pairs, answers) if x and x.get("same") == "no"])
    wrong = {}
    for (a, b, n), got in zip(pairs, answers):
        if got and got.get("same") == "no":
            if (a, b, n) in story:
                log("stills critic: %s differs in %s and %s, but the story asks for it (%s)" % (n or "the place", a, b, story[a, b, n]))
                continue
            wrong.setdefault(b, []).append({"other": a, "thing": n, "what": differences(got), "first": str(got.get("first") or "").strip()})
    log("stills critic: %d pair(s) compared, %s" % (sum(1 for x in answers if x), "all the same" if not wrong else "different: " + ", ".join(
        "%s in %s and %s" % (w["thing"] or "the place", w["other"], b) for b, ws in sorted(wrong.items()) for w in ws)))
    return wrong


def wanted_by_story(asker, plan, found):
    """{pair: why} of the differences that the story itself makes. found: [((earlier still, later still, thing or None), answer)].
    Without this question a well that is dug in the dream was "another well", and three good pictures were paid for again
    (24 Dec 2026). Costs about 0.005 CNY a difference; no answer means that the difference counts."""
    if not found:
        return {}
    scenes = "\n".join("%s: %s" % (s["id"], s["prompt"].split("\n\nVisual quality fix")[0]) for s in plan["stills"])
    got = asker.ask_all([(WANTED % (scenes, n or "the place", a, b, differences(x)), []) for (a, b, n), x in found])
    return {p: str(g.get("why") or "").strip() for (p, _), g in zip(found, got) if g and str(g.get("wanted") or "").strip().lower() == "yes"}


def differences(got):
    d = got.get("differences")
    return "; ".join(str(x).strip().rstrip(".") for x in d[:3]) if isinstance(d, list) and d else "it is another one"


def add_pairs(review, wrong):
    """Put the wrong pairs into Gate 2's review, so that the picture is repaired or drawn again."""
    for x in review.get("stills") or []:
        for w in wrong.get(x["id"], []):
            name = w["thing"] or "the place"
            x["pass"] = review["pass"] = False
            x["score"] = min(x["score"], 3)
            x["issues"] = x["issues"] + ["%s is not the same as in %s: %s" % (name, w["other"], w["what"])]
            fix = "%s must be the very same one as in the earlier picture: %s" % (name[0].upper() + name[1:], w["first"])
            x["prompt_fix"] = (x["prompt_fix"] + " " + fix).strip()
            if w["thing"]:
                x["changed"] = sorted(set(x["changed"]) | {w["thing"]})
                x["repair"] = "edit" if x["repair"] == "edit" or len(x["issues"]) == 1 else "redraw"
            else:
                x["same_place"], x["repair"] = False, "redraw"
    return review


STRANGER = """You see one picture from a film and know nothing about its story. Say what a normal viewer thinks in the first two seconds. Never guess at a hidden plan, and never be polite about it.
Reply with one JSON object only: {"picture":"one sentence to a friend: what is this a picture of, and what are the things in it that stand out or repeat","or":"another kind of everyday thing that these things could just as well be; empty when their looks leave no doubt. Never that it is a dream, a trick, a costume or a film set"}"""


def add_stranger(review, plan, out, ledger, room_for=0.0, log=print):
    """Somebody who does not know the dream looks at the finished picture of its strongest sentence (about 0.02 CNY). When they take it for
    something else, the picture is repaired. The big critic knows the dream, so it sees graves where a stranger sees sticks and string."""
    strongest = plan.get("strongest") or {}
    x = next((x for x in review.get("stills") or [] if x["id"] == strongest.get("still")), None)
    if not x or not strongest.get("words") or ledger.counted + room_for + 4 * ASK_CNY > ledger.cap + 1e-9:
        return review
    with Asker(ledger, "still critic stranger", log) as asker, tempfile.TemporaryDirectory() as td:
        src, small = os.path.join(out, "stills", x["id"] + ".jpg"), os.path.join(td, "x.jpg")
        for _ in (1, 2):  # one viewer can be odd: only what a second one finds too is a fault
            saw = asker.ask(STRANGER, [("The picture:", small if pipeline.to_jpeg(src, small, 1024) else src)])
            got = asker.ask("%s\n\nThe dreamer's strongest sentence: %s\n\nWhat the viewer understood:\n%s" % (
                pipeline.BLIND_COMPARE_SYSTEM % ("", ""), strongest["words"], json.dumps(saw, ensure_ascii=False))) if saw else None
            if not got or not pipeline.unclear(got):
                break
    if not got or not pipeline.unclear(got):
        log("stills critic: a stranger %s" % ("reads %s right" % x["id"] if got else "could not be asked about %s" % x["id"]))
        return review
    said, add = pipeline.blind_words(x["id"], saw, got, strongest["words"])
    log("stills critic: %s" % said)
    x["repair"] = "edit" if x["repair"] == "edit" or not x["issues"] else "redraw"
    x["pass"] = review["pass"] = False
    x["score"], x["issues"], x["defects"] = min(x["score"], 3), x["issues"] + [said], sorted(set(x["defects"]) | {12})
    x["prompt_fix"] = " ".join([x["prompt_fix"], add or "Show the thing itself, in its full size and shape, so that nobody can take it for anything else."]).strip()
    return review


# ---------- the finished film ----------
def views(times, cuts, seconds):
    """[(clip id, start, end, after a cut)]: the film cut into its views. A view ends at a cut or where the next clip starts to show."""
    out = []
    for x, after in zip(times, times[1:] + [None]):
        end = min(x["end"], after["start"] if after else seconds, seconds)
        marks = [x["full"]] + [t for t in cuts if x["full"] + 0.3 < t < end - 0.3] + [end]
        out += [(x["id"], a, b, k > 0) for k, (a, b) in enumerate(zip(marks, marks[1:])) if b - a > 0.2]
    return out


def view_times(a, b):
    """The seconds to look at in one view: its start, its end, and one in the middle of a longer one."""
    a, b = a + 0.08, b - 0.15
    if b - a < 0.4:
        return [round((a + b) / 2, 2)]
    return [round(a, 2), round(b, 2)] if b - a < 1.6 else [round(a, 2), round((a + b) / 2, 2), round(b, 2)]


def moments(plan):
    """What the film must show: the people, places and things of the dream ("coverage"), and then what a stranger must understand, in the
    dream's own words. The storyboard's idea of how to show it is left out: the judge would look for that and not for the dream."""
    out = [{"moment": str(x["item"]), "still": x.get("still")} for x in plan.get("coverage") or [] if x.get("item")]
    first = {c["id"]: c.get("first_still") for c in plan.get("clips") or []}
    top = plan.get("strongest") or {}
    tests = [{"words": top["words"], "kind": "strongest", "still": top.get("still"), "how": top.get("seen")}] if top.get("words") else []
    tests += [dict(m, still=first.get((m.get("clips") or [None])[0])) for m in plan.get("must_see") or [] if _plain(m["words"]) != _plain(top.get("words"))]
    out += [{"moment": 'Viewer: (%s) "%s"' % (m["kind"], m["words"]), "still": m["still"], "viewer": True, "how": m.get("how") or m["words"]} for m in tests]
    return [dict(m, n=i) for i, m in enumerate(out, 1)]


def grab(film, times, folder, width=1024):
    """Save the frames at these seconds. Returns {second: file}."""
    out = {}
    for k, t in enumerate(times):
        f = os.path.join(folder, "f%02d.jpg" % k)
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "%.3f" % t, "-i", film, "-frames:v", "1", "-vf", "scale=%d:-2" % width, "-q:v", "3", f], capture_output=True)
        if os.path.isfile(f):
            out[t] = f
    return out


def contact_sheet(folder, count, dest, columns=5):
    """All the frames on one picture, for a person."""
    rows = (count + columns - 1) // columns
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", os.path.join(folder, "f%02d.jpg"), "-frames:v", "1",
                    "-vf", "scale=480:-2,tile=%dx%d:margin=6:padding=6" % (columns, rows), "-q:v", "4", dest], capture_output=True)


_FADES = re.compile(r"\b(?:dissolv|fade|fading|morph|transform|wash(?:es)? out|wak(?:es|ing))", re.I)


def film_pairs(plan, all_views):
    """[(second in image 1, second in image 2, view number of image 2, thing or None for the place, clip of image 1)]"""
    first = {}  # clip -> its first view
    for v in all_views:
        first.setdefault(v[0], v)
    clip_of = {c["first_still"]: c["id"] for c in plan["clips"]}
    still = {s["id"]: s for s in plan["stills"]}
    prompt = {c["id"]: c.get("prompt") or "" for c in plan["clips"]}
    things = [f["name"] for f in plan.get("fixed") or [] if not is_person(f) and not is_ground(f)]
    start = lambda v: view_times(v[1], v[2])[0]
    end = lambda v: view_times(v[1], v[2])[-1]
    out = []
    for n, v in enumerate(all_views, 1):
        cid, a, b, after_cut = v
        if b - a >= 1.5 and not plan.get("one_shot"):  # (a one-shot film travels on purpose) does the place stay the same place while the camera moves? (A written fade may end somewhere else.)
            mid = view_times(a, b)[1] if _FADES.search(prompt[cid]) else end(v)
            out.append((start(v), mid, n, None, cid))
        if after_cut:  # the video model invented this view: compare the things that a picture has shown before
            words = "".join(pipeline.CUT.split(prompt[cid], maxsplit=1)[1:])
            for name in things:
                known = next((clip_of[s["id"]] for s in plan["stills"] if name in (s.get("shows") or []) and s["id"] in clip_of), None)
                if known in first and known != cid and pipeline._names(words, name):
                    out.append((start(first[known]), start(v), n, name, known))
        else:
            s = still.get(next((c["first_still"] for c in plan["clips"] if c["id"] == cid), None)) or {}
            other = clip_of.get(s.get("same_place_as"))
            if other in first:
                out.append((start(first[other]), start(v), n, None, other))
    return out


def judge_text(dream, plan, all_views, seen, heard):
    """What the judge gets: the dream's moments, the plan for each view, and the witness's words."""
    still, clip = {s["id"]: s for s in plan["stills"]}, {c["id"]: c for c in plan["clips"]}
    felt = {}
    for f in plan.get("felt") or []:
        if isinstance(f, dict) and f.get("still"):
            felt.setdefault(f["still"], []).append(str(f.get("feeling") or f.get("answer") or ""))
    lines = [JUDGE, "The dream:\n<<<\n%s\n>>>" % str(dream or "").strip(), "Moments of the dream:\n" + "\n".join("%d. %s" % (m["n"], m["moment"]) for m in moments(plan))]
    for n, (cid, a, b, after_cut) in enumerate(all_views, 1):
        c = clip[cid]
        s = still.get(c.get("first_still")) or {}
        text = c.get("prompt") or ""
        halves = pipeline.CUT.split(text, maxsplit=1)
        plan_words = halves[1] if after_cut and len(halves) > 1 else "%s. Light: %s. %s" % (s.get("place") or "", s.get("light") or "", halves[0])
        if felt.get(c.get("first_still")) and not after_cut:
            plan_words += " The dreamer felt: %s" % "; ".join(x for x in felt[c["first_still"]] if x)
        lines.append("View %d (%.1f to %.1f s)\nPlan: %s\nWitness: %s" % (n, a, b, " ".join(plan_words.split()), seen.get(n) or "(no witness)"))
    lines.append("What the witness heard in the whole film: %s" % (heard or "(nobody listened)"))
    return "\n\n".join(lines)


def unheard(plan, heard):
    """{clip: the lines} that are spoken in the storyboard and not in what the listener wrote down."""
    letters = lambda x: re.sub(r"[\W_]+", "", str(x).lower())
    lost = {c["id"]: [x for x in pipeline.spoken_lines(c.get("prompt")) if letters(x) and letters(x) not in letters(heard)] for c in plan["clips"]}
    return {cid: lines for cid, lines in lost.items() if lines}


def listen_again(asker, film, plan, times, heard, folder):
    """A quiet line is easily missed in the sound of a whole film (27 Dec 2026: "shovel sounds", where an old man clearly speaks). So the part
    where a missing line should be is heard once more, alone and louder. The listener is not told which words we hope for."""
    lost, jobs, parts = unheard(plan, heard), [], []
    for x in times:
        wav = os.path.join(folder, "again-%s.wav" % x["id"])
        if x["id"] in lost:
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", "%.2f" % max(0, x["start"] - 0.3), "-t", "%.2f" % (x["end"] - x["start"] + 0.6), "-i", film,
                            "-vn", "-ac", "1", "-ar", "16000", "-af", "dynaudnorm=f=200:g=5:m=20", wav], capture_output=True)
            if os.path.isfile(wav):
                jobs.append((LISTEN, [("The sound:", wav)]))
                parts.append(x)
    for x, got in zip(parts, asker.ask_all(jobs) if jobs else []):
        if got and str(got.get("heard") or "").strip():
            heard += " In the part from %.1f to %.1f s, heard once more, louder: %s" % (x["start"], x["end"], str(got["heard"]).strip())
    return heard.strip()


def ask_judges(asker, text, log=print):
    """The answers of the judges. They only read words, so on the Token Plan our own director's model judges for free, three times: with the same
    notes one judge alone gave 8 and then 6 points, and the cheap picture model gave 2 (27 Dec 2026). Otherwise one judge, the picture model."""
    try:
        url, headers = pipeline.qwen_access()
    except pipeline.PipelineError:
        url, headers = None, {}
    got = []
    if url and pipeline.on_token_plan(headers):
        def one(_):
            try:
                return pipeline._qwen_chat(url, headers, [{"role": "user", "content": text}], JUDGE_TOKENS, 0.1, "judge", log, json_mode=True)
            except pipeline.PipelineError as e:
                log("film check: a judge gave no answer (%s)" % str(e)[:160])
        with ThreadPoolExecutor(JUDGES) as pool:
            for x in pool.map(one, range(JUDGES)):
                if x:
                    u = x[1] or {}
                    price = (u.get("prompt_tokens", 0) * pipeline.QWEN_IN_CNY_PER_M + u.get("completion_tokens", 0) * pipeline.QWEN_OUT_CNY_PER_M) / 1e6
                    asker.ledger.add("film judge", price, {"usage": u, "seconds": x[2]}, plan=True)
                    try:
                        got.append(json.loads(x[0]))
                    except ValueError:
                        pass
    got = [x for x in got if verdict_shape(x)]
    if not got:
        got = [x for x in [asker.ask(text, most=JUDGE_TOKENS)] if verdict_shape(x)]
    return got


def middle_verdict(results):
    """One result out of the results of several judges: the middle answer for every moment, and only faults that more than half of them saw."""
    if len(results) == 1:
        return results[0]
    rank = {"no": 0, "unknown": 1, "weak": 2, "yes": 3, "inside": 4}
    ms = [sorted(same, key=lambda m: rank[m["there"]])[(len(same) - 1) // 2] for same in zip(*[r["moments"] for r in results])]
    missing = {m["moment"] for m in ms if m["there"] == "no"}
    found, count = {}, {}
    for r in results:
        for key, p in {(p["kind"], p["clip"], p["what"] if p["kind"] == "missing_moment" else ""): p for p in r["problems"]}.items():
            found.setdefault(key, p)
            count[key] = count.get(key, 0) + 1
    problems = [p for key, p in found.items() if (p["what"] in missing if p["kind"] == "missing_moment" else count[key] * 2 > len(results))]
    return dict(results[0], moments=ms, problems=problems)


def look(dream, plan, film, measured, out, ledger, log=print):
    """Ask Gemini to watch the film, in small questions. Returns our own shape or {"skipped": reason}. It never stops a film."""
    try:
        asker = Asker(ledger, "film check", log)
    except pipeline.PipelineError as e:
        return {"skipped": str(e)}
    all_views = views(measured["timeline"], measured["cuts"], measured["seconds"])
    pairs = film_pairs(plan, all_views)
    if ledger.counted + ASK_CNY * (len(all_views) + len(pairs) + 1 + len(unheard(plan, ""))) + JUDGE_CNY > ledger.cap + 1e-9:
        return {"skipped": "no budget left below the cap of %.2f CNY" % ledger.cap}
    with asker, tempfile.TemporaryDirectory() as td:
        wanted = sorted({t for v in all_views for t in view_times(v[1], v[2])})
        shot = grab(film, wanted, td)
        if len(shot) < len(wanted):
            return {"skipped": "the frames can't be read"}
        contact_sheet(td, len(wanted), os.path.join(out, "film-check.jpg"))
        jobs = [(WITNESS, [("Second %.1f of the film:" % t, shot[t]) for t in view_times(v[1], v[2])]) for v in all_views]
        wav = os.path.join(td, "sound.wav")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", film, "-vn", "-ac", "1", "-ar", "16000", wav], capture_output=True)
        if os.path.isfile(wav):
            jobs.append((LISTEN, [("The sound:", wav)]))
        answers = asker.ask_all(jobs)
        compared = compare_pairs(asker, [(shot[a], shot[b], name) for a, b, _, name, _ in pairs])
        told = answers[:len(all_views)]
        heard = str((answers[len(all_views):] or [None])[0].get("heard") or "").strip() if any(answers[len(all_views):]) else ""
        if heard:
            heard = listen_again(asker, film, plan, measured["timeline"], heard, td)
        seen = {n: " ".join("%s: %s." % (k, str(x[k]).strip().rstrip(".")) for k in ("place", "people", "things", "light", "change") if str(x.get(k) or "").strip())
                for n, x in enumerate(told, 1) if x}
        verdicts = ask_judges(asker, judge_text(dream, plan, all_views, seen, heard), log) if len(seen) == len(all_views) else []
    if not verdicts:  # no answer is not a bad film
        return {"skipped": asker.refused or "unusable answers", "seen": seen, "heard": heard}
    res = middle_verdict([read_verdict(plan, all_views, seen, heard, x) for x in verdicts])
    for (a, b, n, name, other), got in zip(pairs, compared):
        if got and got.get("same") == "no":
            cid = all_views[n - 1][0]
            what = "%s is not the same as %s: %s" % (name or "the place", "at the start of this view" if other == cid and not name else "in " + other, differences(got))
            res["problems"].append(dict(problem("changed" if name else "wrong_place", cid, b, what, "clip"),
                                        prompt_fix="%s stays the very same one: %s" % ((name or "the place").capitalize(), str(got.get("first") or "").strip())))
    res["problems"].sort(key=lambda p: p["at"])
    res["compared"] = [{"view": n, "with": other, "thing": name, "same": got.get("same"), "differences": got.get("differences")} for (a, b, n, name, other), got in zip(pairs, compared) if got]
    res["odd"] = {str(n): str(x["odd"]).strip() for n, x in enumerate(told, 1) if x and str(x.get("odd") or "").strip().lower().rstrip(".") not in ("", "none", "nothing", "empty", "no")}
    return res


def _number(x, default=None):
    try:
        return float(x)
    except (TypeError, ValueError):
        return default


def _plain(text):
    return re.sub(r"[\W_]+", " ", str(text or "").lower()).strip()


def is_quote(quote, words):
    """Are these really the witness's words? A judge shortens ("a man... shouts") and changes an ending ("pushing", "push")."""
    everything, joined = _plain(words).split(), _plain(words).replace(" ", "")
    begins = {w[:4] for w in everything}
    parts = [p for p in (_plain(x) for x in re.split(r"\.\.+|\u2026", str(quote or ""))) if p]
    near = lambda p: len(p.split()) > 2 and all(w[:4] in begins for w in p.split())
    return bool(parts) and all(p.replace(" ", "") in joined or near(p) for p in parts)


def verdict_shape(got):
    """The judge's answer as one object with "moments", or None. Some models put it into a list, or send only the list of moments."""
    if isinstance(got, list):
        inside = [x for x in got if isinstance(x, dict) and isinstance(x.get("moments"), list)]
        got = inside[0] if inside else {"moments": [x for x in got if isinstance(x, dict) and x.get("n")]}
    return got if isinstance(got, dict) and isinstance(got.get("moments"), list) and got["moments"] else None


def read_verdict(plan, all_views, seen, heard, verdict):
    """The judge's answer in our own shape. A moment only counts when its quote is really in the witness's words."""
    verdict, everything = verdict_shape(verdict) or {}, " ".join(seen.values()) + " " + heard
    clip_of = {c["first_still"]: c["id"] for c in plan["clips"]}
    first = {}
    for v in all_views:
        first.setdefault(v[0], v[1])
    view = lambda x: all_views[int(_number(x, 0)) - 1] if 1 <= int(_number(x, 0)) <= len(all_views) else None
    said = {int(_number(m.get("n"), 0)): m for m in verdict.get("moments") or [] if isinstance(m, dict)}
    ms, found = [], []
    for m in moments(plan):
        a = said.get(m["n"]) or {}
        there, quote = a.get("there"), str(a.get("quote") or "").strip()
        if there not in ("yes", "weak", "no", "inside") or (there in ("yes", "weak") and not is_quote(quote, everything)):
            there = "unknown"
        v, cid = view(a.get("view")), clip_of.get(m["still"])
        if m.get("viewer") and there == "inside":
            there = "weak"
        ms.append({"moment": m["moment"], "viewer": bool(m.get("viewer")), "clip": v[0] if v and there != "no" else cid, "there": there, "at": round(v[1], 1) if v else None, "quote": quote,
                   "why": str(a.get("why") or "").strip()})
        if there == "no":
            found.append(dict(problem("missing_moment", cid, first.get(cid, 0), m["moment"], "clip"), prompt_fix="This moment must be clearly visible: %s." % (m.get("how") or m["moment"]).rstrip(".")))
    for a in verdict.get("against") or []:
        v = view(a.get("view")) if isinstance(a, dict) else None
        if v and is_quote(a.get("quote"), seen.get(all_views.index(v) + 1)):
            found.append(dict(problem("against", v[0], v[1], "planned: %s; seen: %s" % (str(a.get("planned") or "").strip(), str(a["quote"]).strip()), "clip"),
                              prompt_fix="It must be like this: %s." % str(a.get("planned") or "").strip().rstrip(".")))
    for a in verdict.get("popped") or []:
        v = view(a.get("view")) if isinstance(a, dict) else None
        if v and is_quote(a.get("quote"), seen.get(all_views.index(v) + 1)):
            found.append(dict(problem("pop", v[0], v[1], "%s comes or goes from nowhere: %s" % (str(a.get("what") or "something").strip(), str(a["quote"]).strip()), "clip"),
                              prompt_fix="Nobody appears or vanishes: %s is seen coming or going." % str(a.get("what") or "everybody").strip().rstrip(".")))
    return {"problems": found, "moments": ms, "seen": {str(k): v for k, v in seen.items()}, "heard": heard}


# ---------- both parts together ----------
def looked_at(state):
    """The result of an earlier look at a film made of the very same clips, so it is never paid twice."""
    old = state.get("film_check") or {}
    return old if (old.get("look") or {}).get("moments") is not None and old.get("tasks") == clip_tasks(state) else None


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
                log("film check: %s at %.1f s: %s: %s (%s)" % (p["clip"] or "film", p["at"], LOOK_KINDS[p["kind"]], p["what"], repair_words(plan, p)))
            for x in seen["moments"]:
                if x["there"] in ("weak", "unknown"):
                    log("film check: %s: %s: %s (%s)" % (x["clip"], "weak" if x["there"] == "weak" else "not sure", x["moment"], x["why"]))
            for n, what in sorted(seen["odd"].items()):
                log("film check: view %s, have a look: %s" % (n, what))
            log("film check: %d of %d moments are clearly there, %d pair(s) of pictures compared" % (
                sum(1 for x in seen["moments"] if x["there"] == "yes"), sum(1 for x in seen["moments"] if x["there"] != "inside"), len(seen["compared"])))
            res["viewer_score"], res["viewer_faults"] = viewer_score(res)
            log("film check: a viewer would give about %d of 10 points%s" % (res["viewer_score"], ": " + "; ".join(res["viewer_faults"]) if res["viewer_faults"] else ""))
    elif ledger is not None:
        res["look"] = {"skipped": "the film is broken, repair it first"}
    for p in res.get("hints") or []:
        log("film check: %s at %.1f s, have a look: %s" % (p["clip"], p["at"], p["what"]))
    res["pass"] = not res["problems"]
    if res["pass"]:
        log("film check: nothing wrong found" + ("" if (res.get("look") or {}).get("moments") is not None else " (free part only)"))
    with open(os.path.join(out, "film-check.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, indent=1, ensure_ascii=False)
    return res


def viewer_score(res):
    """(points out of 10, the faults): about what a viewer would say. The share of the dream that a stranger can tell afterwards (weak counts
    half, the strongest sentence counts twice), and 1 point less for each kind of break: somebody from nowhere, a cut, a melt, a view that
    flees backwards. A guess: it fits the three films that the owner scored (3, 8 and 6 points, 24 Dec 2026), and nothing else has been tried."""
    asked = [m for m in (res.get("look") or {}).get("moments") or [] if m.get("viewer")]
    faults = [m["moment"] for m in asked if m["there"] in ("no", "weak", "unknown")]
    weight = lambda m: 2 if m["moment"].startswith("Viewer: (strongest)") else 1
    share = sum(weight(m) * {"yes": 1.0, "weak": 0.5}.get(m["there"], 0.0) for m in asked) / sum(map(weight, asked)) if asked else 1.0
    once = {}
    for p in res.get("problems") or []:
        if p["kind"] in ("pop", "backwards", "jump", "melt"):
            once.setdefault((p["kind"], p["clip"]), "%s at %.1f s" % (p["what"], p["at"]))
    faults += list(once.values())
    return max(1, int(10 * share - len({k for k, _ in once}) + 0.5)), faults


def in_words(res, only_broken=False):
    """The problems in one line, for a log or an error text."""
    return "; ".join("%s at %.1f s: %s" % (p["clip"] or "film", p["at"], p["what"]) for p in res.get("problems") or [] if not only_broken or p["kind"] in BROKEN)


def broken_clips(state):
    """The clips that the last check found broken and that were not made again yet."""
    before = {x["clip"] for x in state.get("clip_redone") or []}
    if pipeline.one_video(state.get("plan") or {}):
        return []  # the whole film would be paid again, so the owner decides
    problems = (state.get("film_check") or {}).get("problems") or []
    return sorted({p["clip"] for p in problems if p["kind"] in BROKEN and p["fix"] == "clip" and p["clip"]} - before)


def correction(state, cid):
    """What the video model must get right this time, from the problems that the last check found in this clip."""
    problems = [p for p in (state.get("film_check") or {}).get("problems") or [] if p["clip"] == cid or cid == pipeline.FILM_ID]
    words = ["The picture never stands still: the camera and the people keep moving the whole time."] if any(p["kind"] == "frozen" for p in problems) else []
    if any(p["kind"] in ("jump", "melt") for p in problems):
        words.append("One unbroken camera move, without any cut or blend: every step of the way from the first frame to the last frame is seen.")
    if any(p["kind"] == "pop" and not p.get("prompt_fix") for p in problems):
        words.append("Nobody and nothing appears or vanishes from one moment to the next: whoever comes or goes is seen walking or driving.")
    if any(p["kind"] == "backwards" for p in problems):
        words.append("The view never moves backwards: the dreamer turns round and runs forwards.")
    return " ".join(words + [p["prompt_fix"] for p in problems if p.get("prompt_fix")])


def repair_words(plan, p):
    if p["fix"] == "join":
        return "join again, free"
    if pipeline.one_video(plan):
        return "make the whole film again, %.2f CNY" % (sum(c["duration"] for c in plan["clips"]) * pipeline.VIDEO_CNY_PER_S)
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
            print("The look by %s is paid: about %.2f CNY. Add --yes --max-cny N." % (LOOK_MODEL, pipeline.FILM_CHECK_CNY))
            return 0
        ledger = pipeline.Ledger({}, float(argv[argv.index("--max-cny") + 1]))
    res = check_film(film, state["plan"], out, state.get("dream") or "", ledger)
    if ledger:
        print("spent: %.2f CNY" % ledger.total)
    return 0 if res["pass"] else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
