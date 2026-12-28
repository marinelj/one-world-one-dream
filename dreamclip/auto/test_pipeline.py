#!/usr/bin/env python3
"""Offline tests for pipeline.py: a local fake of Qwen, Nano Banana 3 and HappyWan. No paid calls, no real keys.
Run: python3 -m unittest -v test_pipeline   (from dreamclip/auto)"""
import base64, http.server, json, os, shutil, subprocess, sys, tempfile, threading, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

DREAM = "Alguien sin cara me perseguía por un bosque. Luego, descubrí que podía volar. Me desperté."

GOOD_PLAN = {
    "title": "Chase, flight, waking",
    "dream_language": "Spanish",
    "tone": "eerie",
    "look": "photoreal",
    "world": "a dark pine forest beside a small town with wet slate rooftops, and a quiet bedroom",
    "sound": "wind through pine needles and rapid breathing",
    "turn": {"what": "the pursuer is gone and the forest lies empty", "before": "still1", "after": "still4"},
    "fixed": [
        {"name": "the pursuer", "look": "tall thin figure in a long grey raincoat, the face only a pale blur"},
        {"name": "the split pine", "look": "one old pine with a trunk split by lightning, black inside, taller than the others"},
    ],
    "coverage": [
        {"item": "faceless pursuer in dark pine forest", "still": "still1"},
        {"item": "lifting off the forest floor", "still": "still2"},
        {"item": "flying above wet town rooftops", "still": "still3"},
        {"item": "empty pine forest", "still": "still4"},
        {"item": "waking in quiet bedroom at dawn", "still": "still5"},
    ],
    "shots": [
        {"start": 0, "end": 4, "from_dream": "Alguien sin cara me perseguía por un bosque.", "picture": "dark pine forest chase", "camera": "over shoulder POV", "sound": "wind", "transition": "opening"},
        {"start": 4, "end": 8, "from_dream": "Luego, descubrí que podía volar.", "picture": "lifting off the ground", "camera": "rising POV", "sound": "rushing air", "transition": "match cut"},
        {"start": 8, "end": 12, "from_dream": "Luego, descubrí que podía volar.", "picture": "rising over town roofs", "camera": "gliding POV", "sound": "rushing air", "transition": "cut"},
        {"start": 12, "end": 16, "from_dream": "Luego, descubrí que podía volar.", "picture": "the forest, empty now", "camera": "slow POV", "sound": "silence", "transition": "cut"},
        {"start": 16, "end": 20, "from_dream": "Me desperté.", "picture": "quiet bedroom ceiling at dawn", "camera": "steady POV", "sound": "quiet room", "transition": "cut"},
    ],
    "stills": [
        {"id": "a", "job": "someone without a face is close behind", "place": "Dark pine forest", "same_place_as": None, "size": "medium", "view": "running, looking back over the shoulder",
         "light": "cold blue moonlight through fog, deep black shadows, threat", "shows": ["the pursuer", "The split pine"],
         "prompt": "First-person over-the-shoulder POV in a dark pine forest at night, blurred faceless pursuer silhouette among pine trunks behind, moonlight fog, photoreal, no hands in frame, no text, no logos."},
        {"id": "b", "job": "the ground lets go", "place": "edge of the forest", "same_place_as": None, "size": "close", "view": "just above the ground, looking down",
         "light": "cold blue moonlight through fog, deep black shadows, threat", "shows": [],
         "prompt": "First-person eye-level POV lifting off the forest floor, pine needles and roots falling away below, photoreal, no hands or body parts in frame, no text, no logos."},
        {"id": "c", "job": "flying is easy and wide", "place": "above the town", "same_place_as": None, "size": "wide", "view": "high in the air, looking down at the roofs",
         "light": "silver moonlight on wet slate, a few warm street lamps far below, relief", "shows": [],
         "prompt": "First-person eye-level POV gliding high above wet town rooftops at night, pine forest edge below and distant streetlamps, photoreal, no hands or body parts in frame, no text, no logos."},
        {"id": "d", "job": "nobody was ever there", "place": "dark pine forest", "same_place_as": None, "size": "wide", "view": "in the clearing, looking straight ahead",
         "light": "flat pale grey light before dawn, no shadows, too still", "shows": ["the split pine"],
         "prompt": "First-person eye-level POV of the same pine forest clearing, empty and still, no person anywhere, pale mist on the ground, photoreal, no hands in frame, no text, no logos."},
        {"id": "e", "job": "it was a dream", "place": "bedroom", "same_place_as": None, "size": "close", "view": "on the pillow, looking at the window",
         "light": "soft pale blue dawn light from one window, calm", "shows": [],
         "prompt": "First-person eye-level POV lying in a quiet everyday bedroom at pale blue dawn light, rumpled white cotton sheet edge and window curtain, photoreal, no floating hands, no text, no logos."},
    ],
    "clips": [
        {"id": "1", "first_still": "a", "last_still": "b", "duration": 5, "covers_shots": [1], "sound": "running steps on needles, fast breath",
         "prompt": "0-2 s: sprinting through dark pine trees looking back over shoulder, 2-4 s: the view turns ahead and starts to rise."},
        {"id": "2", "first_still": "b", "last_still": None, "duration": 5, "covers_shots": [2], "sound": "a deep rush of air",
         "prompt": "0-2 s: roots and needles fall away below, 2-4 s: rising past the pine tops."},
        {"id": "3", "first_still": "c", "last_still": None, "duration": 4, "covers_shots": [3], "sound": "cool wind",
         "prompt": "0-2 s: soaring smoothly above wet slate rooftops, 2-4 s: banking gently back toward the forest."},
        {"id": "4", "first_still": "d", "last_still": None, "duration": 5, "covers_shots": [4], "sound": "near silence, one drop of water",
         "prompt": "0-4 s: moving slowly into the empty clearing, nothing moves but the mist."},
        {"id": "5", "first_still": "e", "last_still": "b", "duration": 4, "covers_shots": [5], "sound": "a quiet room, a curtain stirs",
         "prompt": "0-2 s: blinking awake in the quiet dawn bedroom as curtains stir, 2-4 s: breathing slows in calm morning stillness."},
    ],
}

DEFAULT_CRITIC_PASS = {
    "pass": True,
    "scores": {
        "plot_and_twist": 5,
        "setting_fidelity": 5,
        "one_moment_per_still": 5,
        "pov_and_wardrobe": 5,
        "frame1_staging": 5,
        "style_harmony": 5,
        "place_and_light": 5,
        "turn_and_shots": 5,
    },
    "issues": [],
    "rewrite_instructions": "",
}


def vision_reply(**bad):
    """Gate 2's answer: every still is fine, except the ones given as still4={"score": 2, ...}."""
    stills = [dict({"id": "still%d" % i, "pass": True, "score": 5, "same_place": True if i == 4 else None, "issues": [], "prompt_fix": ""},
                   **bad.get("still%d" % i, {})) for i in range(1, 6)]
    return {"pass": not bad, "stills": stills}


DEFAULT_VISION_PASS = vision_reply()


class Fake(http.server.BaseHTTPRequestHandler):
    log = []
    qwen_needs_thinking = False
    clip_file = None
    fail_tasks = set()
    qwen_replies = []
    critic_replies = []
    vision_replies = []
    refusals = []  # (code, body) answers for the next Alibaba POSTs, before any normal answer
    title_reply = '{"title": "Running from no face"}'
    stranger_replies = []  # the same about the finished picture
    blind_replies = []  # what the comparison of the blind viewer finds, before the normal "all is well"
    photo_reply = {}
    film_reply = {"moments": [{"n": 1, "there": "unknown"}]}
    small = []
    same = staticmethod(lambda text: "yes")
    wanted = "no"  # does the story ask for a difference between two pictures?

    def log_message(self, *a):
        pass

    def _send(self, code, obj, ctype="application/json"):
        b = obj if isinstance(obj, bytes) else json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if Fake.refusals and self.path.endswith(("/chat/completions", "/video-synthesis")):
            code, answer = Fake.refusals.pop(0)
            Fake.log.append(("refused", code))
            return self._send(code, answer)
        if self.path.endswith("/chat/completions"):
            assert self.headers["Authorization"] in ("Bearer sk-fake-ms", "Bearer sk-sp-fake")
            sys_msg = ((body.get("messages") or [{}])[0].get("content") or "")
            is_critic = "[STORYBOARD_QUALITY_CRITIC]" in sys_msg
            if "[DREAM_TITLE]" in sys_msg:
                Fake.log.append(("qwen-title", body))
                return self._send(200, {"choices": [{"message": {"content": Fake.title_reply}}], "usage": {"prompt_tokens": 200, "completion_tokens": 12}})
            if "[BLIND_" in sys_msg:
                compares = "[BLIND_COMPARE]" in sys_msg
                Fake.log.append(("blind-compare" if compares else "blind-viewer", body))
                reply = (Fake.blind_replies.pop(0) if Fake.blind_replies else {"named": "yes", "reasons": []}) if compares else {"picture": "a hill with sticks", "or": "a building site", "why": []}
                return self._send(200, {"choices": [{"message": {"content": reply if isinstance(reply, str) else json.dumps(reply)}}], "usage": {"prompt_tokens": 900, "completion_tokens": 120}})
            if Fake.qwen_needs_thinking and not body["enable_thinking"] and not is_critic:
                Fake.log.append(("qwen-400", None))
                return self._send(400, {"code": "InvalidParameter", "message": "enable_thinking must be true"})
            if is_critic:
                Fake.log.append(("qwen-critic", body))
                reply = Fake.critic_replies.pop(0) if Fake.critic_replies else DEFAULT_CRITIC_PASS
                txt = reply if isinstance(reply, str) else json.dumps(reply)
                return self._send(200, {"choices": [{"message": {"content": txt}}],
                                        "usage": {"prompt_tokens": 1400, "completion_tokens": 160}})
            Fake.log.append(("qwen", body))
            plan_obj = Fake.qwen_replies.pop(0) if Fake.qwen_replies else GOOD_PLAN
            txt = plan_obj if isinstance(plan_obj, str) else ("```json\n" + json.dumps(plan_obj) + "\n```")
            return self._send(200, {"choices": [{"message": {"content": txt}}],
                                    "usage": {"prompt_tokens": 2100, "completion_tokens": 2400}})
        if ":generateContent" in self.path:
            assert self.headers["x-goog-api-key"] == "fake-gemini"
            if "systemInstruction" not in body:  # the small questions of filmcheck.py
                text = body["contents"][0]["parts"][0]["text"]
                if text == pipeline.PHOTO_ASK:
                    Fake.log.append(("photo", body))
                    code = Fake.photo_reply if isinstance(Fake.photo_reply, int) else 200
                    return self._send(code, {"candidates": [{"content": {"parts": [{"text": json.dumps(Fake.photo_reply)}]}}],
                                             "usageMetadata": {"promptTokenCount": 1500, "candidatesTokenCount": 250}})
                if text.startswith((filmcheck.STRANGER[:40], pipeline.BLIND_COMPARE_SYSTEM[:15])):
                    Fake.log.append(("stranger", text))
                    reply = {"picture": "a hill with sticks", "or": "a building site"} if text.startswith(filmcheck.STRANGER[:40]) else Fake.stranger_replies.pop(0) if Fake.stranger_replies else {"named": "yes"}
                    return self._send(200, {"candidates": [{"content": {"parts": [{"text": json.dumps(reply)}]}}], "usageMetadata": {"promptTokenCount": 1300, "candidatesTokenCount": 80}})
                kind = next(k for k in ("COMPARE", "WANTED", "WITNESS", "LISTEN", "JUDGE") if text.startswith(getattr(filmcheck, k)[:40]))
                Fake.small.append((kind, text))
                if kind == "JUDGE":
                    Fake.log.append(("film-check", body))
                reply = {"COMPARE": {"first": "a red door", "second": "", "differences": ["a blue door"], "same": Fake.same(text)},
                         "WANTED": {"why": "the text says so", "wanted": Fake.wanted}, "WITNESS": {"place": "a wide road", "people": "nobody"}, "LISTEN": {"heard": "wind"}, "JUDGE": Fake.film_reply}[kind]
                return self._send(200, {"candidates": [{"content": {"parts": [{"text": json.dumps(reply)}]}}],
                                        "usageMetadata": {"promptTokenCount": 2500, "candidatesTokenCount": 300}})
            Fake.log.append(("vision-critic", body))
            reply = Fake.vision_replies.pop(0) if Fake.vision_replies else DEFAULT_VISION_PASS
            txt = reply if isinstance(reply, str) else json.dumps(reply)
            return self._send(200, {"candidates": [{"content": {"parts": [{"text": txt}]}}],
                                    "usageMetadata": {"promptTokenCount": 1600, "candidatesTokenCount": 180}})
        if self.path.endswith("/interactions"):
            assert self.headers["x-goog-api-key"] == "fake-gemini"
            Fake.log.append(("banana", body))
            img = base64.b64encode(os.urandom(3000)).decode()
            return self._send(200, {"steps": [{"content": [{"type": "image", "mime_type": "image/jpeg", "data": img}]}],
                                    "usage": {"input_tokens": 1400, "output_tokens": 1680, "thought_tokens": 1800}})
        if self.path.endswith("/video-synthesis"):
            assert self.headers["X-DashScope-Async"] == "enable"
            Fake.log.append(("clip", body))
            n = sum(1 for k, _ in Fake.log if k == "clip")
            return self._send(200, {"output": {"task_id": "t%d" % n, "task_status": "PENDING"}})
        self._send(404, {})

    def do_GET(self):
        if self.path.startswith("/api/v1/tasks/"):
            tid = self.path.rsplit("/", 1)[1]
            n = int(tid[1:])
            dur = [c for k, c in Fake.log if k == "clip"][n - 1]["parameters"]["duration"]
            if tid in Fake.fail_tasks:
                return self._send(200, {"output": {"task_status": "FAILED", "message": "fake failure"}})
            return self._send(200, {"output": {"task_status": "SUCCEEDED", "video_url": "http://127.0.0.1:%d/v/%s.mp4" % (PORT, tid)},
                                    "usage": {"output_video_duration": dur, "SR": 480}})
        if self.path.startswith("/v/"):
            data = b"FAKE"
            if Fake.clip_file:
                with open(Fake.clip_file, "rb") as f:
                    data = f.read()
            return self._send(200, data, "video/mp4")
        self._send(404, {})


PORT = 0


def setUpModule():
    global PORT, SERVER, TMP
    TMP = tempfile.mkdtemp()
    SERVER = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Fake)
    PORT = SERVER.server_address[1]
    threading.Thread(target=SERVER.serve_forever, daemon=True).start()
    for name, val in (("ms", "sk-fake-ms"), ("gem", "fake-gemini")):
        with open(os.path.join(TMP, name), "w") as f:
            f.write(val)
    os.environ.update({
        "DASHSCOPE_KEY_FILE": os.path.join(TMP, "ms"), "GEMINI_KEY_FILE": os.path.join(TMP, "gem"),
        "QWEN_BASE_URL": "http://127.0.0.1:%d/compatible-mode/v1" % PORT,
        "GEMINI_URL": "http://127.0.0.1:%d/v1beta/interactions" % PORT,
        "GEMINI_VISION_URL": "http://127.0.0.1:%d/v1beta/models/gemini-2.5-flash:generateContent" % PORT,
        "DASHSCOPE_BASE_URL": "http://127.0.0.1:%d" % PORT,
        "NO_PROXY": "127.0.0.1", "no_proxy": "127.0.0.1",
    })
    if shutil.which("ffmpeg"):
        Fake.clip_file = os.path.join(TMP, "c.mp4")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=854x480:rate=24:duration=1",
                        "-f", "lavfi", "-i", "sine=duration=1", "-shortest", Fake.clip_file], check=True)
    global pipeline, filmcheck
    import importlib
    import pipeline  # noqa: F401  (imported after the env is set, so the fake URLs are used)
    import filmcheck # noqa: E402
    importlib.reload(pipeline)
    pipeline.ONE_SHOT = False  # most tests here are about films with 5 clips (started before 23 Dec 2026); class OneShot has the new ones


def tearDownModule():
    SERVER.shutdown()
    SERVER.server_close()
    shutil.rmtree(TMP, ignore_errors=True)


def quiet(*a):
    pass


class Normalize(unittest.TestCase):
    def test_repairs_durations_ids_and_last_frames(self):
        p = pipeline.normalize(json.loads(json.dumps(GOOD_PLAN)))
        self.assertEqual([c["duration"] for c in p["clips"]], [3, 4, 4, 5, 4])  # the turn keeps the longest clip
        self.assertEqual(sum(c["duration"] for c in p["clips"]), 20)
        self.assertEqual([s["id"] for s in p["stills"]], ["still1", "still2", "still3", "still4", "still5"])
        self.assertEqual(p["clips"][0]["last_still"], "still2")
        self.assertIsNone(p["clips"][1]["last_still"])
        self.assertIsNone(p["clips"][4]["last_still"])  # the last clip never gets a last frame
        self.assertTrue(p["clips"][0]["prompt"].startswith("The video starts on this exact frame"))

    def test_rejects_missing_stills(self):
        bad = dict(GOOD_PLAN, stills=GOOD_PLAN["stills"][:4])
        with self.assertRaises(pipeline.PipelineError):
            pipeline.normalize(bad)

    def test_bad_tone_falls_back(self):
        self.assertEqual(pipeline.normalize(dict(GOOD_PLAN, tone="scary"))["tone"], "dusk")


class Options(unittest.TestCase):
    """data/film-options.json: the website, the director and the worker all read it."""

    def setUp(self):
        with open(pipeline.OPTIONS_FILE, encoding="utf-8") as f:
            self.raw = json.load(f)

    def test_shape(self):
        import re
        for kind in ("styles", "people"):
            items = self.raw[kind]
            self.assertEqual(items[0]["id"], "auto", kind + ": auto comes first")
            self.assertEqual(items[0]["director"], "")
            ids = [e["id"] for e in items]
            self.assertEqual(len(ids), len(set(ids)), kind + ": ids are unique")
            for e in items:
                self.assertRegex(e["id"], r"^[a-z0-9_]{1,40}$")  # same rule as the database check
                self.assertTrue(e["label"] and e["hint"], e["id"])
                self.assertTrue(e["id"] == "auto" or len(e["director"]) > 20, e["id"])
                self.assertIsNone(re.search(r"[<>{}]", e["label"] + e["hint"] + e["director"]), e["id"])

    def test_styles_use_generic_genre_words(self):
        banned = ["zelda", "hyrule", "nintendo", "inception", "nolan", "ghibli", "miyazaki", "totoro", "pixar", "disney",
                  "blade runner", "akira", "aardman", "wallace", "laika", "marvel", "star wars", "matrix", "breath of the wild",
                  "studio-style", "in the style of"]
        for e in self.raw["styles"]:
            text = (e["hint"] + " " + e["director"]).lower()
            for word in banned:
                self.assertNotIn(word, text, "%s names %r" % (e["id"], word))

    def test_choice_lists(self):
        import re
        for _, kind, _ in pipeline.CHOICES:
            items = self.raw[kind]
            self.assertEqual(items[0]["id"], "auto", kind + ": auto comes first")
            self.assertEqual(items[0]["director"], "", kind + ": auto adds nothing")
            ids = [e["id"] for e in items]
            self.assertEqual(len(ids), len(set(ids)), kind + ": ids are unique")
            for e in items[1:]:
                self.assertRegex(e["id"], r"^[a-z0-9_]{1,40}$")
                self.assertTrue(e["label"] and e["hint"], e["id"])
                self.assertGreater(len(e["director"]), 20, "%s/%s must change the art" % (kind, e["id"]))
                self.assertIsNone(re.search(r"[<>{}%]", e["label"] + e["hint"] + e["director"] + e.get("still", "")), e["id"])

    def test_every_website_value_has_a_choice(self):
        """The film card fills the choices in from the dream ('from'): every value the site can hold must map to one."""
        import re
        root = os.path.join(HERE, "..", "..")
        with open(os.path.join(root, "data", "dreams.json"), encoding="utf-8") as f:
            dreams = json.load(f)
        with open(os.path.join(root, "js", "kb.js"), encoding="utf-8") as f:
            kb = f.read()
        with open(os.path.join(root, "js", "phrases.js"), encoding="utf-8") as f:
            langs = re.findall(r"'([a-z]{2})'", re.search(r"const LANGS = \[([^\]]*)\]", f.read()).group(1))
        arr = lambda name: re.findall(r"'([^']*)'", re.search(r"const %s = \[([^\]]*)\]" % name, kb).group(1))
        site = {"places": {d["region"] for d in dreams}, "voices": set(langs), "tones": {"sunny", "dusk", "uncanny", "eerie"},
                "ages": set(arr("AGES")), "genders": set(arr("GENDERS")), "jobs": set(arr("JOBS"))}
        for kind, values in site.items():
            mapped = {v for e in self.raw[kind] for v in e.get("from", [])}
            self.assertEqual(values - mapped, set(), kind + ": website values with no choice")

    def test_people_text_is_respectful(self):
        import re
        for e in self.raw["people"]:
            text = (e["label"] + " " + e["hint"] + " " + e["director"]).lower()
            for word in ("race", "exotic", "tribal", "primitive", "costume", "slanted", "typical"):
                self.assertIsNone(re.search(r"\b%s\b" % word, text), "%s says %r" % (e["id"], word))


class Run(unittest.TestCase):
    def setUp(self):
        Fake.log.clear()
        Fake.qwen_needs_thinking = False
        Fake.fail_tasks = set()
        Fake.qwen_replies = []
        Fake.critic_replies = []
        Fake.blind_replies, Fake.stranger_replies = [], []
        Fake.vision_replies = []
        Fake.film_reply = {"moments": [{"n": 1, "there": "unknown"}]}
        Fake.small = []
        Fake.same, Fake.wanted = staticmethod(lambda text: "yes"), "no"
        self.root = tempfile.mkdtemp(dir=TMP)

    def kinds(self):
        return [k for k, _ in Fake.log]

    def test_full_run_then_rerun_pays_nothing_twice(self):
        st = pipeline.run(DREAM, "t", self.root, 9.5, log=quiet)
        self.assertEqual(self.kinds().count("qwen"), 1)
        self.assertEqual(self.kinds().count("qwen-critic"), 1)
        self.assertEqual(self.kinds().count("banana"), 5)
        self.assertEqual(self.kinds().count("vision-critic"), 1)
        self.assertEqual(self.kinds().count("clip"), 5)
        self.assertEqual(self.kinds().count("film-check"), 1 if Fake.clip_file else 0)
        q = [b for k, b in Fake.log if k == "qwen"][0]
        self.assertEqual(q["model"], "qwen4-max")
        self.assertIs(q["enable_thinking"], False)
        bananas = [b for k, b in Fake.log if k == "banana"]
        self.assertEqual(len(bananas[0]["input"]), 1)          # still 1: text only
        self.assertEqual(bananas[1]["input"][1]["type"], "image")  # still 2: still 1 as style reference
        clips = [b for k, b in Fake.log if k == "clip"]
        self.assertEqual([[m["type"] for m in c["input"]["media"]] for c in clips],
                         [["first_frame", "last_frame"]] + [["first_frame"]] * 4)
        self.assertEqual(sum(c["parameters"]["duration"] for c in clips), 20)
        self.assertTrue(all(c["parameters"]["resolution"] == "480P" and c["model"] == "happywan" for c in clips))
        self.assertIn("Look: photoreal", clips[0]["input"]["prompt"])
        self.assertAlmostEqual(st["total_cny"], 0.02 + 0.07 + 5 * 0.48 + 6.0, delta=0.15)
        self.assertLessEqual(st["total_cny"], 9.5)
        if Fake.clip_file:
            self.assertTrue(st.get("film") and os.path.isfile(st["film"]))
        n = len(Fake.log)
        pipeline.run(DREAM, "t", self.root, 9.5, log=quiet)
        self.assertEqual([k for k, _ in Fake.log[n:]], [])  # second run: no paid call at all

    def test_cap_too_low_stops_before_any_call(self):
        with self.assertRaises(pipeline.CapError):
            pipeline.run(DREAM, "low", self.root, 8.0, log=quiet)
        self.assertEqual(Fake.log, [])

    def test_thinking_off_refused_falls_back(self):
        Fake.qwen_needs_thinking = True
        pipeline.run(DREAM, "fb", self.root, 9.5, log=quiet, steps=("director",))
        self.assertEqual(self.kinds(), ["qwen-400", "qwen", "qwen-critic"])
        self.assertEqual(Fake.log[1][1]["thinking_budget"], pipeline.QWEN_THINK_BUDGET)
        self.assertNotIn("response_format", Fake.log[1][1])  # JSON mode gave broken storyboards

    def test_words_that_nobody_can_draw_are_not_missed_in_a_picture(self):
        plan = pipeline.normalize(dict(GOOD_PLAN, coverage=GOOD_PLAN["coverage"] + [{"item": "not being able to go in", "still": "still5"}]))
        self.assertEqual([x for x in pipeline.audit_storyboard(plan, DREAM) if "being" in x], [])

    def test_director_gets_place_and_rules(self):
        pipeline.run(DREAM, "place", self.root, 9.5, log=quiet, steps=("director",), place="Havana, Cuba")
        q = [b for k, b in Fake.log if k == "qwen"][0]
        system, user = q["messages"][0]["content"], q["messages"][1]["content"]
        self.assertTrue(user.startswith("The dreamer lives in Havana, Cuba.\nDream:"))
        self.assertIn("over the shoulder", system)        # rule 3a: chases look back
        self.assertIn("edge of the view", system)         # rule 3b: felt, not seen
        self.assertIn("not like a postcard", system)      # rule 1a: the dreamer's place
        self.assertNotIn("lives in", pipeline.director_message(DREAM))

    def test_failed_clip_is_made_again_only_when_asked(self):
        Fake.fail_tasks = {"t2"}
        with self.assertRaises(pipeline.PipelineError):
            pipeline.run(DREAM, "retry", self.root, 9.5, log=quiet)
        self.assertEqual(self.kinds().count("clip"), 5)
        n = len(Fake.log)
        with self.assertRaises(pipeline.PipelineError):    # a plain re-run never makes a clip again
            pipeline.run(DREAM, "retry", self.root, 9.5, log=quiet)
        self.assertEqual([k for k, _ in Fake.log[n:]], [])
        st = pipeline.run(DREAM, "retry", self.root, 9.5, log=quiet, retry_failed=True)
        self.assertEqual([k for k, _ in Fake.log[n:] if k != "film-check"], ["clip"])  # only the failed clip, once
        self.assertEqual(sorted(r["status"] for r in st["clip_results"].values()), ["SUCCEEDED"] * 5)
        self.assertEqual(len(st["clip_failures"]), 1)
        self.assertLessEqual(st["total_cny"], 9.5)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
    def test_one_finished_clip_is_made_again_when_the_owner_asks(self):
        Fake.film_reply = {"moments": [{"n": 1, "there": "unknown"}], "against": [{"view": 4, "planned": "the forest", "quote": "a wide road"}]}
        st = pipeline.run(DREAM, "redo", self.root, 12, log=quiet)
        self.assertEqual([(p["clip"], p["kind"]) for p in st["film_check"]["problems"]], [("clip4", "against")])
        n = len(Fake.log)
        pipeline.run(DREAM, "redo", self.root, 12, log=quiet, retry_failed=True)  # not broken, so nothing is made again by itself
        self.assertEqual(Fake.log[n:], [])
        Fake.film_reply = {"moments": [{"n": 1, "there": "unknown"}]}
        st = pipeline.run(DREAM, "redo", self.root, 12, log=quiet, redo=["clip4"])
        self.assertEqual([k for k, _ in Fake.log[n:]], ["clip", "film-check"])
        self.assertIn("This must be right: It must be like this: the forest.", Fake.log[n][1]["input"]["prompt"])
        self.assertTrue(os.path.isfile(os.path.join(self.root, "redo", "clips", "clip4-try1.mp4")))
        self.assertEqual(st["film_check"]["problems"], [])
        self.assertAlmostEqual(sum(x["cny"] for x in st["spent"] if x["step"] == "clip clip4"), 2 * 5 * 0.30, delta=0.01)

    def test_director_gets_style_and_people(self):
        st = pipeline.run(DREAM, "opts", self.root, 9.5, log=quiet, steps=("director",), place="Havana, Cuba",
                          style="painted_fantasy", people="east_asia")
        q = [b for k, b in Fake.log if k == "qwen"][0]
        system, user = q["messages"][0]["content"], q["messages"][1]["content"]
        self.assertTrue(user.startswith("The dreamer lives in Havana, Cuba.\nFilm style: Stylised hand-painted 3D adventure look:"))
        self.assertIn("\nPeople in the film look like East Asian people, as in China, Japan, Korea or Mongolia.\nDream:", user)
        self.assertIn("9a. Film style", system)
        self.assertIn("never name or copy a film, game, studio, franchise", system)
        self.assertIn("No caricature", system)
        self.assertEqual((st["plan"]["style"], st["plan"]["people"]), ("painted_fantasy", "east_asia"))
        self.assertEqual((st["style"], st["people"]), ("painted_fantasy", "east_asia"))

    def test_auto_adds_nothing(self):
        for s, p in ((None, None), ("auto", "auto"), ("", "")):
            msg = pipeline.director_message(DREAM, None, pipeline.pick_option("styles", s), pipeline.pick_option("people", p))
            self.assertTrue(msg.startswith("Dream:"), msg)

    def test_style_reaches_every_still_and_clip(self):
        pipeline.run(DREAM, "magic", self.root, 9.5, log=quiet, style="candlelit_magic", people="mixed")
        stills = [b["input"][0]["text"] for k, b in Fake.log if k == "banana"]
        self.assertEqual(len(stills), 5)
        self.assertTrue(all("Art style of the whole picture: Warm atmospheric fantasy cinema look:" in t for t in stills))
        self.assertTrue(all("NEVER put people into wizard robes or cloaks" in t for t in stills))
        clips = [b["input"]["prompt"] for k, b in Fake.log if k == "clip"]
        self.assertTrue(all("Film style (every frame): Warm atmospheric fantasy cinema look:" in c for c in clips))

    def test_unknown_option_is_refused_before_any_call(self):
        for kw in ({"style": "a_famous_game"}, {"people": "martians"}):
            with self.assertRaises(pipeline.PipelineError):
                pipeline.run(DREAM, "bad", self.root, 9.5, log=quiet, **kw)
        self.assertEqual(Fake.log, [])

    def test_a_film_keeps_its_choices(self):
        pipeline.run(DREAM, "keep", self.root, 9.5, log=quiet, steps=("director",), style="watercolor_anime")
        with self.assertRaises(pipeline.PipelineError):
            pipeline.run(DREAM, "keep", self.root, 9.5, log=quiet, steps=("stills",), style="mind_bending")
        n = len(Fake.log)
        pipeline.run(DREAM, "keep", self.root, 9.5, log=quiet, steps=("director",), style="watercolor_anime")
        self.assertEqual(Fake.log[n:], [])  # same choices: continues, nothing paid twice

    # The dreamer's other choices (rule 9c). Director receives all of them as context, while stills/clips only
    # receive non-intrusive visual/audio choices (no forced floating hands or building overrides).
    PICKS = {"place": "east_asia", "tone": "sunny", "voice": "fr", "age": "65_plus",
             "gender": "woman", "job": "farmer"}

    def bodies(self):
        q = [b for k, b in Fake.log if k == "qwen"][0]["messages"][1]["content"]
        stills = [b["input"][0]["text"] for k, b in Fake.log if k == "banana"]
        clips = [b for k, b in Fake.log if k == "clip"]
        return q, stills, clips

    def test_every_choice_reaches_the_director_without_polluting_stills_or_clips(self):
        pipeline.run(DREAM, "base", self.root, 9.5, log=quiet)
        base_q, base_stills, base_clips = self.bodies()
        for key, cid in self.PICKS.items():
            Fake.log.clear()
            st = pipeline.run(DREAM, "c-" + key, self.root, 9.5, log=quiet, choices={key: cid})
            q, stills, clips = self.bodies()
            director = pipeline.choice_text(key, cid)
            still = pipeline.choice_text(key, cid, still=True)
            self.assertIn(director, q, key + ": the director is told")
            self.assertNotIn(director, base_q)
            self.assertEqual(len(stills), 5)
            for i, t in enumerate(stills):
                if still:
                    self.assertIn(still, t, "%s: still %d" % (key, i + 1))
                else:
                    self.assertEqual(t, base_stills[i], key + ": does not pollute still prompts")
            for i, c in enumerate(clips):
                if key in pipeline.CLIP_CHOICE_KEYS:
                    self.assertIn(director, c["input"]["prompt"], "%s: clip %d" % (key, i + 1))
                    self.assertNotIn(director, base_clips[i]["input"]["prompt"])
                else:
                    self.assertNotIn(director, c["input"]["prompt"], key + ": does not hijack clip prompts")
            self.assertEqual(st["choices"], {key: cid})
            self.assertEqual(st["plan"]["choices"], {key: cid})

    def test_tone_replaces_the_directors_tone(self):
        st = pipeline.run(DREAM, "tone", self.root, 9.5, log=quiet, choices={"tone": "sunny"})  # the fake director says eerie
        self.assertEqual(st["plan"]["tone"], "sunny")
        _, _, clips = self.bodies()
        self.assertTrue(all("Mood (sunny): Bright and warm" in c["input"]["prompt"] for c in clips))

    def test_recurring_is_retired_and_last_clip_never_loops(self):
        st = pipeline.run(DREAM, "noloop", self.root, 9.5, log=quiet, choices={"recurring": "recurring"})
        self.assertNotIn("recurring", st["choices"] or {})
        _, _, clips = self.bodies()
        media = clips[4]["input"]["media"]
        self.assertEqual([m["type"] for m in media], ["first_frame"])
        self.assertNotIn("ends exactly on the last frame", clips[4]["input"]["prompt"])

    def test_age_gender_job_and_place_never_force_hands_or_buildings_into_stills(self):
        pipeline.run(DREAM, "nohands", self.root, 9.5, log=quiet, steps=("director", "stills"),
                     choices={"age": "35_44", "gender": "man", "job": "tech", "place": "southeast_asia"})
        _, stills, _ = self.bodies()
        for t in stills:
            self.assertNotIn("lower edge of the frame", t)
            self.assertNotIn("hoodie", t)
            self.assertNotIn("headphones", t)
            self.assertNotIn("shophouses", t)

    def test_gate1_breaks_last_still_on_scene_jump_transition(self):
        p = pipeline.normalize(dict(GOOD_PLAN, shots=[
            {"start": 0, "end": 7, "transition": "opening"},
            {"start": 7, "end": 13, "transition": "cut"},
            {"start": 13, "end": 20, "transition": "dissolve"},
        ], clips=[
            {"id": "clip1", "first_still": "still1", "last_still": "still2", "duration": 7, "covers_shots": [1],
             "prompt": "The video starts on this exact frame and it ends exactly on the last frame: walk."},
            {"id": "clip2", "first_still": "still2", "last_still": "still3", "duration": 6, "covers_shots": [2],
             "prompt": "The video starts on this exact frame, and it ends exactly on the last frame: shout."},
            {"id": "clip3", "first_still": "still3", "last_still": "still1", "duration": 7, "covers_shots": [3],
             "prompt": "The video starts on this exact frame: clean room."},
        ]), n=3)
        self.assertIsNone(p["clips"][0]["last_still"])
        self.assertIsNone(p["clips"][1]["last_still"])
        self.assertIsNone(p["clips"][2]["last_still"])
        self.assertNotIn("ends exactly on the last frame", p["clips"][0]["prompt"])
        self.assertNotIn("ends exactly on the last frame", p["clips"][1]["prompt"])

    def test_people_now_reach_every_still_and_clip(self):
        pipeline.run(DREAM, "ppl", self.root, 9.5, log=quiet, people="south_asia")
        _, stills, clips = self.bodies()
        self.assertTrue(all("People: everyone the dream does not describe otherwise looks like South Asian people" in t for t in stills))
        self.assertTrue(all("looks like South Asian people" in c["input"]["prompt"] for c in clips))

    def test_all_choices_together_and_auto(self):
        st = pipeline.run(DREAM, "all", self.root, 9.5, log=quiet, choices=dict(self.PICKS, job="auto"))
        q, stills, clips = self.bodies()
        self.assertIn("The dreamer's choices (rule 9c)", q)
        self.assertNotIn("job", st["choices"])  # auto is dropped
        self.assertLessEqual(st["total_cny"], 9.5)
        self.assertTrue(pipeline.director_message(DREAM, None, None, None, {}).startswith("Dream:"))

    def test_unknown_choice_is_refused_before_any_call(self):
        for ch in ({"colour": "red"}, {"tone": "happy"}, {"age": "100"}):
            with self.assertRaises(pipeline.PipelineError):
                pipeline.run(DREAM, "badc", self.root, 9.5, log=quiet, choices=ch)
        self.assertEqual(Fake.log, [])

    def test_a_film_keeps_its_other_choices(self):
        pipeline.run(DREAM, "keepc", self.root, 9.5, log=quiet, steps=("director",), choices={"tone": "dusk"})
        with self.assertRaises(pipeline.PipelineError):
            pipeline.run(DREAM, "keepc", self.root, 9.5, log=quiet, steps=("stills",), choices={"tone": "eerie"})

    def test_other_dream_in_same_folder_is_refused(self):
        pipeline.run(DREAM, "same", self.root, 9.5, log=quiet, steps=("director",))
        with self.assertRaises(pipeline.PipelineError):
            pipeline.run("another dream", "same", self.root, 9.5, log=quiet, steps=("director",))

    def test_a_place_that_comes_back_is_drawn_from_its_earlier_picture(self):
        st = pipeline.run(DREAM, "refcheck", self.root, 9.5, log=quiet, steps=("director", "stills"))
        bananas = [b["input"] for k, b in Fake.log if k == "banana"]
        # still2 continues still1 (clip1.last_still); still4 is the forest of still1 again; the others are new places.
        self.assertEqual([len(b) for b in bananas], [1, 2, 1, 2, 1])
        self.assertIn("Only keep a person or place from it if this prompt explicitly describes them", bananas[1][0]["text"])
        self.assertEqual(st["plan"]["stills"][3]["same_place_as"], "still1")
        with open(os.path.join(self.root, "refcheck", "stills", "still1.jpg"), "rb") as f:
            self.assertEqual(base64.b64decode(bananas[3][1]["data"]), f.read())
        self.assertIn("shows this same place earlier in the film", bananas[3][0]["text"])
        self.assertIn("the people, the time of day and the light only from this prompt", bananas[3][0]["text"])
        self.assertNotIn("same place earlier", bananas[2][0]["text"])
        seen = [b for k, b in Fake.log if k == "vision-critic"][0]["contents"][0]["parts"][0]["text"]
        self.assertIn("still4 shows the same place as still1: compare these two images.", seen)
        self.assertIn("Intended light of still4: flat pale grey light", seen)

    def test_every_scene_has_its_own_light_sound_and_fixed_words(self):
        pipeline.run(DREAM, "light", self.root, 9.5, log=quiet, style="candlelit_magic")
        _, stills, clips = self.bodies()
        plan = pipeline.normalize(json.loads(json.dumps(GOOD_PLAN)))
        for i, s in enumerate(plan["stills"]):
            self.assertIn("it wins over any other light or colour named here): " + s["light"], stills[i])
            self.assertLess(stills[i].index("rich golden-amber highlights"), stills[i].index(s["light"]))  # said last, so it wins
            text = clips[i]["input"]["prompt"]
            self.assertIn("named here): " + s["light"], text)
            self.assertIn("Sound: " + plan["clips"][i]["sound"], text)
            self.assertNotIn("Mood (", text)
            self.assertNotIn(plan["sound"], text)  # the party's noise must not play in the empty house
        pursuer, pine = ("- %s: %s" % (f["name"], f["look"]) for f in GOOD_PLAN["fixed"])
        self.assertEqual([pursuer in t for t in stills], [True, False, False, False, False])
        self.assertEqual([pine in t for t in stills], [True, False, False, True, False])  # same words both times
        self.assertEqual([pine in c["input"]["prompt"] for c in clips], [True, False, False, True, False])

    def test_what_people_do_does_not_follow_them_into_every_picture(self):
        """23 Dec 2026: what a group did in scene 1 was part of its look, so it did the same in every later scene."""
        plan = json.loads(json.dumps(GOOD_PLAN))
        group = plan["fixed"][0]
        group["look"] = "Six adults, natural faces, yellow raincoats, dancing in a circle, arms waving in the air, no hats."
        look = lambda: pipeline.normalize(json.loads(json.dumps(plan)))["fixed"][0]["look"]
        self.assertEqual(look(), "Six adults, natural faces, yellow raincoats, no hats.")
        for same in ("A man about 60, running shoes, sitting-room slippers in one hand.", "Tall brass lamp, standing on three legs.",
                     "A woman of 30, short black hair, red coat."):
            group["look"] = same
            self.assertEqual(look(), same)

    def test_the_dreamers_own_light_choice_stays_in_charge(self):
        pipeline.run(DREAM, "tonelight", self.root, 9.5, log=quiet, choices={"tone": "sunny"})
        _, stills, clips = self.bodies()
        for t in stills + [c["input"]["prompt"] for c in clips]:
            self.assertIn("Light and mood: Bright and warm", t)
            self.assertIn("(inside the dreamer's chosen light and mood;", t)

    def test_a_film_with_three_stills_from_before_can_still_be_finished(self):
        old = pipeline.normalize(dict(GOOD_PLAN, stills=GOOD_PLAN["stills"][:3], clips=GOOD_PLAN["clips"][:3]), n=3)
        for k in ("turn", "fixed"):
            old.pop(k)
        for s in old["stills"]:
            for k in ("job", "place", "same_place_as", "size", "view", "light", "shows"):
                s.pop(k)
        for c in old["clips"]:
            c.pop("sound")
        out = os.path.join(self.root, "old")
        os.makedirs(out)
        with open(os.path.join(out, "state.json"), "w", encoding="utf-8") as f:
            json.dump({"dream": DREAM, "name": "old", "plan": old, "spent": []}, f)
        st = pipeline.run(DREAM, "old", self.root, 9.5, log=quiet)
        self.assertEqual((self.kinds().count("banana"), self.kinds().count("clip")), (3, 3))
        self.assertIn("Mood (eerie): ", [b for k, b in Fake.log if k == "clip"][0]["input"]["prompt"])
        if Fake.clip_file:
            self.assertTrue(st.get("film") and os.path.isfile(st["film"]))

    def test_parse_json_ignores_trailing_text_with_braces(self):
        obj = pipeline.parse_json('Here is the plan: {"title": "Test", "n": 1} (extra note {ignored})')
        self.assertEqual(obj, {"title": "Test", "n": 1})

    def test_director_rules_cover_hybrid_spaces_and_visible_staging(self):
        self.assertIn("4a. Surreal and hybrid spaces:", pipeline.DIRECTOR_SYSTEM)
        self.assertIn("11a. Stage what matters inside the still:", pipeline.DIRECTOR_SYSTEM)

    def test_storyboard_on_plan_credits_never_takes_money_from_the_pictures(self):
        key = os.path.join(TMP, "plan")
        with open(key, "w") as f:
            f.write("sk-sp-fake")
        old, os.environ["DASHSCOPE_KEY_FILE"] = os.environ["DASHSCOPE_KEY_FILE"], key
        try:
            Fake.log.clear()
            reject = {"pass": False, "scores": {"plot_and_twist": 3}, "issues": ["no dad"], "rewrite_instructions": "add him"}
            Fake.qwen_replies, Fake.critic_replies = [], [reject, reject]
            state = pipeline.run("I run home.", "plan-credits", tempfile.mkdtemp(), 0.01, steps=("director",), log=quiet)
        finally:
            os.environ["DASHSCOPE_KEY_FILE"] = old
        self.assertEqual(sum(1 for k, _ in Fake.log if k == "qwen"), 3)
        ledger = pipeline.Ledger(state, 0.01)
        self.assertEqual(ledger.counted, 0)
        self.assertGreater(ledger.total, 0.2)  # still written down

    def test_only_director_respects_low_cap(self):
        st = pipeline.run(DREAM, "dironly", self.root, 0.40, log=quiet, steps=("director",))
        self.assertEqual(self.kinds(), ["qwen", "qwen-critic"])
        self.assertLessEqual(st["total_cny"], 0.30)

    def test_coverage_checklist_and_consistent_still_look(self):
        self.assertIn("2a. Coverage check:", pipeline.DIRECTOR_SYSTEM)
        self.assertIn('"coverage":[', pipeline.DIRECTOR_SYSTEM)
        p = pipeline.normalize(dict(GOOD_PLAN, coverage=[{"item": "boyfriend in adjacent seat", "still": "still1"}]))
        self.assertEqual(p["coverage"], [{"item": "boyfriend in adjacent seat", "still": "still1"}])
        # a moment after the cut inside clip 4: the real director wrote "clip4" four times, and the film was stopped for it
        p = pipeline.normalize(dict(GOOD_PLAN, coverage=[{"item": "walking on the beach", "still": "clip4"}, {"item": "x", "still": "clip9"}]))
        self.assertEqual([c["still"] for c in p["coverage"]], ["still4", "clip9"])
        for i in range(5):
            txt = pipeline.still_text(p, i)
            self.assertIn("Consistent visual look across all scenes: photoreal", txt)

    def test_clip_prompts_are_motion_first_without_negative_body_words(self):
        p = pipeline.normalize(dict(GOOD_PLAN))
        self.assertNotIn("legs and feet", pipeline.clip_header(p))
        ct = pipeline.clip_text(p, p["clips"][0])
        self.assertTrue(ct.startswith("The video starts on this exact frame:"), ct[:80])
        self.assertLess(ct.index("The video starts on this exact frame:"), ct.index("Look: photoreal"))

    def test_join_transitions_and_filter_graph(self):
        p = pipeline.normalize(dict(GOOD_PLAN, shots=[
            {"start": 0, "end": 7, "transition": "opening"},
            {"start": 7, "end": 13, "transition": "cut"},
            {"start": 13, "end": 20, "transition": "dissolve"},
        ], clips=[
            {"id": "clip1", "first_still": "still1", "last_still": "still2", "duration": 7, "covers_shots": [1], "prompt": "a"},
            {"id": "clip2", "first_still": "still2", "last_still": None, "duration": 6, "covers_shots": [2], "prompt": "b"},
            {"id": "clip3", "first_still": "still3", "last_still": None, "duration": 7, "covers_shots": [3], "prompt": "c"},
        ]), n=3)
        trs = pipeline.join_transitions(p)
        self.assertEqual(trs, [("cut", 0.0), ("fade", 0.50)])  # "dissolve" in ffmpeg is random speckles
        fg = pipeline.join_filter_graph([7.0, 6.0, 7.0], trs)
        # A cut is a concat, never a one-frame xfade (ffmpeg 6.0 froze the middle clip of beach-party-v2 that way).
        self.assertIn("[v0][v1]concat=n=2:v=1:a=0,fps=24,settb=AVTB[vx1]", fg)
        self.assertIn("[vx1][v2]xfade=transition=fade:duration=0.500:offset=12.500,format=yuv420p[v]", fg)
        self.assertIn("[a0][a1]concat=n=2:v=0:a=1[ax1]", fg)
        self.assertIn("[ax1][a2]acrossfade=d=0.500:c1=tri:c2=tri[a]", fg)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
    def test_join_keeps_every_clip_moving_and_plays_on_iphone(self):
        for transition in ("cut", "dissolve"):
            with self.subTest(transition=transition), tempfile.TemporaryDirectory() as out:
                os.makedirs(os.path.join(out, "clips"))
                for i, src in enumerate(("testsrc2", "mandelbrot", "testsrc")):
                    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "%s=s=854x480:r=24" % src,
                                    "-f", "lavfi", "-i", "sine=frequency=%d" % (300 * (i + 1)), "-t", "3", "-pix_fmt", "yuv420p",
                                    "-preset", "ultrafast", os.path.join(out, "clips", "clip%d.mp4" % (i + 1))], check=True)
                plan = {"clips": [{"id": "clip%d" % (i + 1), "last_still": None, "duration": 3, "covers_shots": [i + 1]} for i in range(3)],
                        "shots": [{"transition": "opening"}, {"transition": transition}, {"transition": transition}]}
                logs = []
                film = pipeline.run_join(plan, out, "film", log=logs.append)
                self.assertFalse([x for x in logs if "falling back" in x], logs)
                self.assertEqual(pipeline.freezes(film), [])
                self.assertAlmostEqual(pipeline.probe_duration(film, 0), 9.0 if transition == "cut" else 8.0, delta=0.1)
                fmt = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=pix_fmt",
                                      "-of", "csv=p=0", film], capture_output=True, text=True).stdout.strip()
                self.assertEqual(fmt, "yuv420p")  # 4:4:4 video stays black in Safari and on iPhones

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
    def test_a_dissolve_melts_without_speckles(self):
        with tempfile.TemporaryDirectory() as out:
            os.makedirs(os.path.join(out, "clips"))
            for i, color in enumerate(("black", "white")):
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=%s:s=854x480:r=24" % color,
                                "-f", "lavfi", "-i", "sine=frequency=300", "-t", "2", "-pix_fmt", "yuv420p", "-preset", "ultrafast",
                                os.path.join(out, "clips", "clip%d.mp4" % (i + 1))], check=True)
            plan = {"clips": [{"id": "clip%d" % (i + 1), "last_still": None, "duration": 2, "covers_shots": [i + 1]} for i in range(2)],
                    "shots": [{"transition": "opening"}, {"transition": "dissolve"}]}
            film = pipeline.run_join(plan, out, "film", log=lambda *a: None)
            # The middle of the blend is one even grey. Speckles would give black and white dots.
            frame = subprocess.run(["ffmpeg", "-v", "error", "-ss", "1.75", "-i", film, "-frames:v", "1", "-pix_fmt", "gray",
                                    "-f", "rawvideo", "-"], capture_output=True).stdout
            self.assertEqual(len(frame), 854 * 480)
            self.assertLess(max(frame) - min(frame), 12)
            self.assertTrue(60 < frame[0] < 200, frame[0])

    def test_a_viewer_who_does_not_know_the_dream_sends_a_storyboard_back(self):
        """27 Dec 2026: the critic knew the dream, so it read the real thing into a hill of sticks and string, twice."""
        board = json.loads(json.dumps(GOOD_PLAN))
        board["strongest"] = {"words": "I was running on a road", "still": "still2", "seen": "the road"}
        Fake.qwen_replies = [board] * 6
        wrong = {"named": "no", "reasons": [{"who": "the coach", "film": "we are losing the light", "dream": "The coach got angry and I didn't understand why."}, {"who": "the old man", "film": "he wants it straight", "dream": "he gave me advice"}]}
        Fake.blind_replies = [dict(wrong, add="a cross at the head of each")] * 2
        riddle = DREAM + " The coach got angry and I didn't understand why."
        plan = pipeline.run(riddle, "blind", self.root, 12, log=quiet, steps=("director",))["plan"]
        self.assertEqual(self.kinds(), ["qwen", "qwen-critic", "blind-viewer", "blind-compare", "blind-viewer", "blind-compare", "qwen", "qwen-critic", "blind-viewer", "blind-compare"])
        asked = [b["messages"] for k, b in Fake.log if k == "qwen"][1][-1]["content"]
        for words in ("a hill with sticks", "a building site", "I was running on a road", "we are losing the light", "rule F12", "rule 7a", "a cross at the head of each"):
            self.assertIn(words, asked)
        self.assertNotIn("he wants it straight", asked)  # the dreamer never wondered about this one
        saw = json.dumps([b["messages"] for k, b in Fake.log if k == "blind-viewer"], ensure_ascii=False)
        self.assertNotIn(DREAM[:60], saw)
        self.assertNotIn("I was running on a road", saw)  # the viewer never hears what the picture should be
        # it sends a storyboard back twice, never more often, and the film is still made
        Fake.log, Fake.blind_replies, lines = [], [wrong] * 9, []
        self.assertTrue(pipeline.run(DREAM, "blind2", self.root, 12, log=lines.append, steps=("director",))["plan"])
        self.assertEqual(self.kinds().count("qwen"), 1 + pipeline.BLIND_REJECTS)
        self.assertIn("goes on with a fault", " ".join(lines))
        # one odd viewer is not enough
        Fake.log, Fake.blind_replies = [], [wrong]
        pipeline.run(DREAM, "blind5", self.root, 12, log=quiet, steps=("director",))
        self.assertEqual(self.kinds().count("qwen"), 1)
        # a reason is only wrong when the dreamer never understood it
        for text, asks in (("He was mad and I had no idea why.", True), ("I don't know why she cried.", True), ("他生气了，我不知道为什么。", True), ("She cried for no reason.", True), ("I know why he left.", False), ("I didn't run. Why should I?", False), ("I was not late.", False)):
            self.assertEqual(bool(pipeline._NO_WHY.search(text)), asks, text)
        self.assertNotIn('"reasons"', [b for k, b in Fake.log if k == "blind-compare"][-1]["messages"][0]["content"])
        # an answer that nobody can read, or a storyboard without a strongest sentence, stops nothing
        Fake.log, Fake.blind_replies = [], ["no idea"]
        pipeline.run(DREAM, "blind3", self.root, 12, log=quiet, steps=("director",))
        self.assertEqual(self.kinds().count("qwen"), 1)
        Fake.log, Fake.qwen_replies = [], [GOOD_PLAN]
        pipeline.run(DREAM, "blind4", self.root, 12, log=quiet, steps=("director",))
        self.assertEqual(self.kinds(), ["qwen", "qwen-critic"])

    def test_the_critic_may_not_throw_out_the_allowed_object(self):
        """27 Dec 2026: the blind viewer asked for crosses, the critic called them invented, five rounds long."""
        board = json.loads(json.dumps(GOOD_PLAN))
        board["strongest"] = {"words": "I was running on a road", "still": "still2", "seen": "the road", "helper": "a small plain wooden cross at the head of every plot"}
        blame = "Wooden crosses on every plot are invented: the dream names only sticks and string."
        for issues, rounds in (([blame], 1), ([blame, "still3 is empty"], 2), (["The crosses stand on their heads"], 2), (["The stakes at the head of every plot are invented"], 2)):
            Fake.log.clear()
            Fake.qwen_replies, Fake.critic_replies = [board] * 2, [{"pass": False, "scores": {"plot_and_twist": 2}, "issues": issues, "rewrite_instructions": "take the crosses away"}]
            plan = pipeline.run_director(DREAM, tempfile.mkdtemp(), pipeline.Ledger({}, 99), log=quiet)
            self.assertEqual(self.kinds().count("qwen"), rounds, issues)
            self.assertIn("cross", plan["strongest"]["helper"])

    def test_a_stranger_looks_at_the_strongest_picture(self):
        board = json.loads(json.dumps(GOOD_PLAN))
        board["strongest"] = {"words": "I was running on a road", "still": "still2", "seen": "a running-shaped road"}
        board["stills"][1]["prompt"] += " Bed-sized rectangles on the hill."
        Fake.qwen_replies = [board]
        Fake.stranger_replies = [{"named": "no", "add": "a plain wooden cross at the head of each"}] * 2
        st = pipeline.run(DREAM, "stranger", self.root, 12, log=quiet, steps=("director", "stills"))
        self.assertEqual(self.kinds().count("banana"), 6)  # only this one picture is repaired, once
        fix = st["plan"]["stills"][1]["prompt"].split("Visual quality fix")[1]
        self.assertIn("a plain wooden cross at the head of each", fix)
        review = st["stills_reviews"][0]["stills"][1]
        self.assertEqual((review["pass"], review["repair"], review["defects"]), (False, "edit", [12]))
        self.assertIn("a building site", review["issues"][0])
        saw = [b["messages"][1]["content"] for k, b in Fake.log if k == "blind-viewer"][0]
        self.assertIn("rectangles on the hill", saw)
        self.assertNotIn("Bed-sized", saw)  # nobody can see this word in a picture
        self.assertNotIn(DREAM[:40], [t for k, t in Fake.log if k == "stranger"][0])

    def test_a_craft_point_is_asked_for_once_and_never_keeps_the_critic_away(self):
        poor = json.loads(json.dumps(GOOD_PLAN))
        poor["turn"] = {}  # S8
        Fake.qwen_replies, lines = [poor] * 5, []
        pipeline.run(DREAM, "craft", self.root, 12, log=lines.append, steps=("director",))
        self.assertEqual(self.kinds(), ["qwen", "qwen", "qwen-critic"])
        self.assertIn("still breaks film craft rules", " ".join(lines))

    def test_director_recovers_from_curl_52_via_sse_stream(self):
        raw = json.dumps(GOOD_PLAN)
        mid = len(raw) // 2
        sse = (
            "data: " + json.dumps({"choices": [{"delta": {"content": raw[:mid]}}]}) + "\n\n"
            "data: " + json.dumps({"choices": [{"delta": {"content": raw[mid:]}}]}) + "\n\n"
            "data: " + json.dumps({"choices": [], "usage": {"prompt_tokens": 1200, "completion_tokens": 900}}) + "\n\n"
            "data: [DONE]\n\n"
        )
        orig = pipeline.curl
        seen = []
        def fake(method, url, headers=None, body=None, out_file=None, timeout=300):
            if "chat/completions" in url:
                sys_msg = ((body or {}).get("messages") or [{}])[0].get("content") or ""
                if "[STORYBOARD_QUALITY_CRITIC]" in sys_msg:
                    return orig(method, url, headers, body, out_file, timeout)
                seen.append(bool((body or {}).get("stream")))
                if len(seen) == 1:
                    return 0, "curl error 52: curl: (52) Empty reply from server"
                return 200, sse
            return orig(method, url, headers, body, out_file, timeout)
        from unittest import mock
        with mock.patch.object(pipeline, "curl", side_effect=fake):
            st = pipeline.run(DREAM, "sse", self.root, 0.40, log=quiet, steps=("director",))
        self.assertEqual(seen, [False, True])
        self.assertEqual(st["plan"]["title"], GOOD_PLAN["title"])

    def test_storyboard_audit_catches_every_quality_standard_and_allows_cloakroom(self):
        beach_dream = (
            "I was staying in one of the beachfront mansions with friends. Crowds arrived for a party that never happened, "
            "and when I returned from the park the trashed living room was astonishingly clean."
        )
        clean_plan = pipeline.normalize(json.loads(json.dumps(GOOD_PLAN)))
        self.assertEqual(pipeline.audit_storyboard(clean_plan, DREAM), [])

        # S1: vague short still prompt + untimed clip prompt
        bad_s1 = json.loads(json.dumps(clean_plan))
        bad_s1["stills"][0]["prompt"] = "beach party"
        bad_s1["clips"][0]["prompt"] = "The video starts on this exact frame: people walk around."
        iss_s1 = pipeline.audit_storyboard(bad_s1, beach_dream)
        self.assertTrue(any("S1: still1 prompt is too short" in x for x in iss_s1), iss_s1)
        self.assertTrue(any("S1: clip1 prompt lacks timed motion beats" in x for x in iss_s1), iss_s1)

        # S2: coverage item missing from assigned still prompt, plus still5 left uncovered
        bad_s2 = json.loads(json.dumps(clean_plan))
        bad_s2["dream_language"] = "English"
        bad_s2["coverage"] = [
            {"item": "beachfront mansion living room", "still": "still1"},
            {"item": "park benches at dusk", "still": "still2"},
            {"item": "spotless marble kitchen", "still": "still2"},
            {"item": "crowds arriving", "still": "still3"},
            {"item": "the empty room", "still": "still4"},
        ]
        iss_s2 = pipeline.audit_storyboard(bad_s2, beach_dream)
        self.assertTrue(any("S2: coverage assigns 'beachfront mansion living room' to still1" in x for x in iss_s2), iss_s2)
        # a thought can't be seen, and what a clip cuts to is not in its still
        bad_s2["coverage"][0]["item"] = "wondering aloud whether it happened"
        bad_s2["coverage"][2]["item"] = "an elephant fountain"
        bad_s2["clips"][1]["prompt"] = "0-2 s: walking. At 2 s, hard cut to: an elephant fountain, 2-4 s: it drips."
        self.assertNotIn("S2: coverage assigns 'wondering", " ".join(pipeline.audit_storyboard(bad_s2, beach_dream)))
        self.assertNotIn("elephant", " ".join(x for x in pipeline.audit_storyboard(bad_s2, beach_dream) if x.startswith("S2: coverage assigns")))
        self.assertTrue(any("S2: coverage leaves still5" in x for x in iss_s2), iss_s2)

        # S3: exact failure modes from the failed beach-party video (zombie hands, wires, cloaks, floating candles, shacks)
        bad_s3 = json.loads(json.dumps(clean_plan))
        bad_s3["dream_language"] = "English"
        bad_s3["coverage"] = [
            {"item": "wooden shack on beach", "still": "still1"},
            {"item": "park trees", "still": "still2"},
            {"item": "clean living room", "still": "still3"},
        ]
        bad_s3["stills"][0]["prompt"] = (
            "First-person POV outside a wooden shack on the beach with floating candles, guests in burgundy wool cloaks "
            "and grey hoodie sleeves with tangled earphone wire at the lower edge of the frame, no text."
        )
        bad_s3["stills"][1]["prompt"] = "First-person POV walking past quiet park trees at twilight, modern clothes, no hands, no text."
        bad_s3["stills"][2]["prompt"] = "First-person POV inside an astonishingly clean living room, polished floor, no hands, no text."
        iss_s3 = pipeline.audit_storyboard(bad_s3, beach_dream)
        joined = " | ".join(iss_s3)
        self.assertIn("floating bottom-edge hands boilerplate", joined)
        self.assertIn("unrequested hoodie sleeve", joined)
        self.assertIn("unrequested wrapped earphone wire", joined)
        self.assertIn("unrequested floating candles", joined)
        self.assertIn("unrequested cloak/robe costume", joined)
        self.assertIn("replaces the dream's explicit mansion/villa/palace setting", joined)

        # Word-boundary precision: legitimate "cloakroom" and "wardrobe" in the bus/cloakroom dream MUST NOT false-positive!
        cloakroom_dream = (
            "I was on a bus when a woman stroked my face. Then I had a room to stay where the bottom half of the room "
            "was a cloakroom. Finally I stood on a railway station with a friend carrying a boat."
        )
        cloak_plan = json.loads(json.dumps(clean_plan))
        cloak_plan["dream_language"] = "English"
        cloak_plan["coverage"] = [
            {"item": "woman on crowded bus", "still": "still1"},
            {"item": "bedroom with cloakroom racks", "still": "still2"},
            {"item": "friend carrying boat at railway station", "still": "still3"},
        ]
        cloak_plan["stills"][0]["prompt"] = "First-person POV seated on a city bus as a woman beside me reaches out and her boyfriend watches, no text."
        cloak_plan["stills"][1]["prompt"] = "First-person wide POV of a bedroom with a bed and wardrobe in front and public cloakroom coat racks in the back half, no text."
        cloak_plan["stills"][2]["prompt"] = "First-person POV on a crowded railway station platform where a friend carries a wooden boat, no text."
        self.assertEqual(pipeline.audit_storyboard(cloak_plan, cloakroom_dream), [])

        # S4 & S5: orphan 'ends on last frame', two cuts in one clip, and 'Dreamer adds' meta-commentary in shots
        bad_s45 = json.loads(json.dumps(clean_plan))
        bad_s45["clips"][1]["last_still"] = None
        bad_s45["clips"][1]["prompt"] = (
            "The video starts on this exact frame and it ends exactly on the last frame: "
            "0-1 s: shouting inside the party, 1-3 s: Hard cut to walking on the dark beach, 3-4 s: hard cut to the door."
        )
        bad_s45["shots"][0]["from_dream"] = "Note: Dreamer adds that they woke up thirsty."
        iss_s45 = pipeline.audit_storyboard(bad_s45, DREAM)
        self.assertTrue(any("S4: clip2 has last_still=null" in x for x in iss_s45), iss_s45)
        self.assertTrue(any("S4: clip2 has 2 cuts inside it" in x for x in iss_s45), iss_s45)
        self.assertTrue(any("S5: shot 1 copies meta-commentary" in x for x in iss_s45), iss_s45)

        ok_cuts_through = json.loads(json.dumps(clean_plan))
        ok_cuts_through["clips"][1]["prompt"] = "The video starts on this exact frame: 0-6 s: his angry voice cuts through the silence."
        self.assertEqual(pipeline.audit_storyboard(ok_cuts_through, DREAM), [])

    def test_director_revises_up_to_5_rounds_until_storyboard_passes(self):
        # Round 1: fails deterministic S3 audit (floating candles + cloaks) -> no critic call wasted.
        r1 = json.loads(json.dumps(GOOD_PLAN))
        r1["stills"][0]["prompt"] += " Guests wear wizard cloaks under floating candles."
        # Round 2: passes deterministic audit, rejected by semantic critic (one_moment_per_still=2).
        r2 = json.loads(json.dumps(GOOD_PLAN))
        r2["title"] = "Draft two"
        # Round 3: passes deterministic audit, rejected by semantic critic (frame1_staging=3).
        r3 = json.loads(json.dumps(GOOD_PLAN))
        r3["title"] = "Draft three"
        # Round 4: passes both deterministic audit and semantic critic (all >= 4).
        r4 = json.loads(json.dumps(GOOD_PLAN))
        r4["title"] = "Approved fourth draft"

        Fake.qwen_replies = [r1, r2, r3, r4]
        Fake.critic_replies = [
            {
                "pass": False,
                "scores": {"plot_and_twist": 4, "setting_fidelity": 4, "one_moment_per_still": 2,
                           "pov_and_wardrobe": 5, "frame1_staging": 4, "style_harmony": 4},
                "issues": ["still3 still contains overturned chairs inside the spotless house reversal"],
                "rewrite_instructions": "Remove all debris and overturned chairs from still3.",
            },
            {
                "pass": False,
                "scores": {"plot_and_twist": 4, "setting_fidelity": 5, "one_moment_per_still": 5,
                           "pov_and_wardrobe": 5, "frame1_staging": 3, "style_harmony": 5},
                "issues": ["still1 lacks the crowd visible outside the front window"],
                "rewrite_instructions": "Stage the arriving crowd visibly outside the window in still1.",
            },
            DEFAULT_CRITIC_PASS,
        ]
        st = pipeline.run(DREAM, "rev4", self.root, 9.5, log=quiet, steps=("director",))
        self.assertEqual(self.kinds(), ["qwen", "qwen", "qwen-critic", "qwen", "qwen-critic", "qwen", "qwen-critic"])
        self.assertEqual(st["plan"]["title"], "Approved fourth draft")
        self.assertEqual(len(st["storyboard_reviews"]), 4)
        self.assertEqual([r["stage"] for r in st["storyboard_reviews"]], ["audit", "critic", "critic", "critic"])
        self.assertTrue(st["storyboard_reviews"][-1]["pass"])
        # Revision prompt stays bounded at 4 messages (system, base_user, previous_json, surgical_fixes)
        q_calls = [b for k, b in Fake.log if k == "qwen"]
        self.assertEqual([len(b["messages"]) for b in q_calls], [2, 4, 4, 4])
        self.assertIn("Storyboard quality audit failed (round 1 of 5)", q_calls[1]["messages"][-1]["content"])
        self.assertIn("Storyboard critic rejected round 2 of 5", q_calls[2]["messages"][-1]["content"])
        rev_file = os.path.join(self.root, "rev4", "director-review.json")
        self.assertTrue(os.path.isfile(rev_file))

    def test_a_reply_with_only_the_changed_stills_is_put_into_the_storyboard(self):
        reject = {"pass": False, "scores": {"setting_fidelity": 2}, "issues": ["wrong park"], "rewrite_instructions": "fix the park"}
        # the director corrects the storyboard as it was sent to it, with its ids
        stills = [dict(s, prompt=s["prompt"] + " A park with one old bench.") for s in pipeline.normalize(GOOD_PLAN)["stills"]]
        for reply in (json.dumps(stills), json.dumps(stills[1]), json.dumps({"storyboard": {"stills": stills}})):
            Fake.log.clear()
            Fake.qwen_replies, Fake.critic_replies = [GOOD_PLAN, reply], [reject]
            plan = pipeline.run_director("I run home.", tempfile.mkdtemp(), pipeline.Ledger({}, 99), log=quiet)
            self.assertIn("one old bench", plan["stills"][1]["prompt"])
            self.assertEqual([c["duration"] for c in plan["clips"]], [c["duration"] for c in pipeline.normalize(GOOD_PLAN)["clips"]])
            self.assertEqual(plan["turn"], pipeline.normalize(GOOD_PLAN)["turn"])
            self.assertEqual(sum(1 for k, _ in Fake.log if k == "qwen"), 2)

    def test_a_whole_storyboard_inside_a_list_is_used(self):
        pieces = [{k: v} for k, v in GOOD_PLAN.items()]
        for reply in ([GOOD_PLAN], pieces, {"storyboard": GOOD_PLAN}):
            self.assertEqual(pipeline.normalize(pipeline.parse_storyboard(json.dumps(reply))), pipeline.normalize(GOOD_PLAN))

    def test_an_unusable_reply_is_not_shown_again(self):
        Fake.log.clear()
        Fake.qwen_replies, Fake.critic_replies = ["sorry, no", "still no", GOOD_PLAN], []
        pipeline.run_director("I run home.", tempfile.mkdtemp(), pipeline.Ledger({}, 99), log=quiet)
        last = [b for k, b in Fake.log if k == "qwen"][-1]["messages"]
        self.assertEqual([m["role"] for m in last], ["system", "user"])
        self.assertNotIn("still no", last[-1]["content"])
        self.assertEqual(last[-1]["content"].count("Your last reply could not be used"), 1)

    def test_the_critic_knows_what_the_dreamer_chose(self):
        Fake.log.clear()
        Fake.qwen_replies, Fake.critic_replies = [], []
        pipeline.run_director("I run home.", tempfile.mkdtemp(), pipeline.Ledger({}, 99), log=quiet, people="east_asia",
                              choices={"place": "southeast_asia", "voice": "zh"})
        director, critic = ([b for k, b in Fake.log if k == kind][0]["messages"][-1]["content"] for kind in ("qwen", "qwen-critic"))
        head = pipeline.choices_head(people="east_asia", choices={"place": "southeast_asia", "voice": "zh"})
        self.assertIn("Chinese", head)
        self.assertIn(head, director)
        self.assertIn(head, critic)

    def test_director_stops_after_5_failed_rounds_before_spending_on_stills_or_clips(self):
        bad = json.loads(json.dumps(GOOD_PLAN))
        bad["stills"][0]["prompt"] += " Floating candles and grey hoodie sleeves at the lower edge of the frame."
        Fake.qwen_replies = [bad] * 5
        with self.assertRaises(pipeline.PipelineError) as ctx:
            pipeline.run(DREAM, "fail5", self.root, 9.5, log=quiet)
        self.assertIn("storyboard failed quality standard after 5 round(s)", str(ctx.exception))
        self.assertEqual(self.kinds().count("qwen"), 5)
        self.assertEqual(self.kinds().count("banana"), 0)
        self.assertEqual(self.kinds().count("clip"), 0)

    def test_craft_rules_ask_for_better_but_never_stop_a_film(self):
        flat = json.loads(json.dumps(GOOD_PLAN))
        for s in flat["stills"]:
            s["light"] = "warm amber glow"
        worse = json.loads(json.dumps(flat))
        worse["clips"][0]["prompt"] = "running through the forest"  # one S1 defect as well
        Fake.qwen_replies = [worse, flat, worse]
        st = pipeline.run(DREAM, "flat", self.root, 9.5, log=quiet, steps=("director",), max_director_rounds=3)
        self.assertEqual(self.kinds(), ["qwen"] * 3)
        self.assertIn("0-2 s: sprinting", st["plan"]["clips"][0]["prompt"])  # the one without the real defect

    def test_gate2_visual_critic_selectively_redraws_only_failed_still_without_ref_bleed(self):
        Fake.vision_replies = [
            vision_reply(still2={"pass": False, "score": 2,
                                 "issues": ["disembodied hoodie hands with earphone wire at bottom edge"],
                                 "prompt_fix": "Remove all hands, sleeves and wires; clean unobstructed eye-level gliding POV."}),
            DEFAULT_VISION_PASS,
        ]
        st = pipeline.run(DREAM, "gate2", self.root, 9.5, log=quiet, steps=("director", "stills"),
                          people="east_asia", choices={"age": "35_44", "gender": "man", "job": "tech"})
        bananas = [b for k, b in Fake.log if k == "banana"]
        self.assertEqual(len(bananas), 6, "5 initial stills + 1 selective redraw of still2 only")
        self.assertEqual(self.kinds().count("vision-critic"), 2)
        # Initial still2 had still1 reference image (len == 2); redrawn still2 detached ref image (len == 1) and added fix!
        self.assertEqual(len(bananas[1]["input"]), 2)
        self.assertEqual(len(bananas[5]["input"]), 1)
        self.assertIn("Visual quality fix (must correct from previous draft): Remove all hands", bananas[5]["input"][0]["text"])
        self.assertTrue(os.path.isfile(os.path.join(self.root, "gate2", "stills", "still2-try1.jpg")))
        self.assertEqual(st["stills_no_ref"], ["still2"])

        # Gate 3 public-safe storyboard summary check: includes scenes + quality scores, zero private profile fields
        summary = pipeline.storyboard_summary(st["plan"], st)
        self.assertEqual(len(summary["scenes"]), 5)
        self.assertEqual(summary["stills_redrawn"], 1)
        self.assertEqual(summary["visual_score"], 5.0)
        dumped = json.dumps(summary)
        for private_word in ("35_44", "east_asia", "tech", "gender"):
            self.assertNotIn(private_word, dumped)

    def gate2(self, name, *replies):
        """Run director + stills with these Gate 2 answers. Returns [(picture bytes of its guide or None, text)] per drawing."""
        Fake.vision_replies = list(replies)
        st = pipeline.run(DREAM, name, self.root, 13, log=quiet, steps=("director", "stills"))
        return st, [(b["input"][1]["data"] if len(b["input"]) > 1 else None, b["input"][0]["text"]) for k, b in Fake.log if k == "banana"]

    def test_gate2_keeps_the_guide_of_a_place_once_and_then_lets_it_go(self):
        mess = {"still4": {"pass": False, "score": 2, "issues": ["old figure still in the clearing"], "prompt_fix": "Nobody is there."}}
        st, drawn = self.gate2("mess", vision_reply(**mess), vision_reply(**mess), DEFAULT_VISION_PASS)
        self.assertEqual(len(drawn), 7)  # 5 pictures, then still4 twice
        self.assertEqual(drawn[5][0], drawn[3][0])  # first redraw: the same guide, plus the fix
        self.assertIn("Nobody is there.", drawn[5][1])
        self.assertIsNone(drawn[6][0])  # second redraw: the guide brought the figure along, so it goes
        self.assertEqual(st["stills_no_ref"], ["still4"])

    def test_gate2_sends_back_a_different_room_and_keeps_its_guide(self):
        other = {"still4": {"same_place": False}}  # the critic forgot to list an issue
        st, drawn = self.gate2("room", vision_reply(**other), vision_reply(**other), DEFAULT_VISION_PASS)
        self.assertEqual(len(drawn), 7)
        self.assertEqual({drawn[i][0] for i in (3, 5, 6)}, {drawn[3][0]})
        self.assertIn("it is not the same place as in still1", drawn[5][1])
        self.assertEqual(st["stills_no_ref"], [])

    # ---------- the same people, houses and things in every picture ----------
    def beach(self, *shows, **more):
        """A storyboard of five different places, where still i shows the things in shows[i]."""
        p = json.loads(json.dumps(GOOD_PLAN))
        looks = {"armchair": "tall oxblood leather armchair, brass studs", "ottoman": "square oxblood leather ottoman",
                 "beach house, outside": "two-storey white stucco mansion, red tiled roof, arched porch"}
        p["fixed"] = [{"name": n, "look": x} for n, x in looks.items()]
        for i, s in enumerate(p["stills"]):
            s.update(shows=list(shows[i]), place="place %d" % i, same_place_as=None, prompt="First-person eye-level POV of place %d, a wide view with soft sand and palm trees, photoreal, no text, no logos." % i)
            s.update(more.get(s["id"], {}))
        for c in p["clips"]:
            c["last_still"] = None
        return p

    def guides(self, plan, i, *a, **k):
        return [(g["for"], g["id"], g.get("names")) for g in pipeline.still_guides(plan, i, *a, **k)]

    HOUSE = "beach house, outside"

    def test_a_still_gets_the_pictures_that_show_its_people_houses_and_things(self):
        h = self.HOUSE
        plan = pipeline.normalize(self.beach([h], ["armchair"], ["armchair", "ottoman"], ["armchair", "ottoman", h], []))
        self.assertEqual([self.guides(plan, i) for i in range(5)], [
            [], [], [("look", "still2", ["armchair"])],
            [("look", "still3", ["armchair", "ottoman"]), ("look", "still1", [h])],  # fewest pictures that show everything
            []])
        text = pipeline.still_text(plan, 3, pipeline.still_guides(plan, 3))
        self.assertIn("Reference image 1 is another scene of the same film. Take only this from it: armchair, ottoman.", text)
        self.assertIn("Reference image 2 is another scene of the same film. Take only this from it: %s." % h, text)
        self.assertNotIn("%", text)
        self.assertNotIn("Reference image", pipeline.still_text(plan, 4, pipeline.still_guides(plan, 4)))

    def test_the_place_comes_first_and_never_more_than_two_guides(self):
        h = self.HOUSE
        plan = pipeline.normalize(self.beach([h], ["armchair"], ["ottoman"], ["armchair", "ottoman", h], ["armchair", h],
                                             e={"same_place_as": "b"}))
        self.assertEqual(self.guides(plan, 3), [("look", "still1", [h]), ("look", "still2", ["armchair"])])
        self.assertEqual(self.guides(plan, 4), [("place", "still2", None), ("look", "still1", [h])])  # the room already shows the chair
        self.assertEqual(self.guides(plan, 4, {"still5"}), [("look", "still4", ["armchair", h])])  # its place taken away
        self.assertEqual(self.guides(plan, 4, {"still5"}, {"still5"}), [])
        self.assertEqual(self.guides(plan, 0, drawn={"still4"}), [("look", "still4", [h])])  # drawn again: a later picture helps too

    def test_the_guides_are_sent_in_the_order_the_text_names_them(self):
        Fake.qwen_replies = [self.beach([self.HOUSE], ["armchair"], [], ["armchair", self.HOUSE], [])]
        pipeline.run(DREAM, "looks", self.root, 13, log=quiet, steps=("director", "stills"))
        drawn = [b["input"] for k, b in Fake.log if k == "banana"]
        self.assertEqual([len(x) for x in drawn], [1, 1, 1, 3, 1])
        for part, name in zip(drawn[3][1:], ("still1", "still2")):
            with open(os.path.join(self.root, "looks", "stills", name + ".jpg"), "rb") as f:
                self.assertEqual(base64.b64decode(part["data"]), f.read())
        self.assertLess(drawn[3][0]["text"].index("Take only this from it: beach house, outside"), drawn[3][0]["text"].index("Take only this from it: armchair"))
        seen = [b for k, b in Fake.log if k == "vision-critic"][0]["contents"][0]["parts"][0]["text"]
        self.assertIn("still4 shows again what still1 shows: beach house, outside. Compare them in these two images.", seen)
        self.assertIn("still4 shows again what still2 shows: armchair. Compare them in these two images.", seen)
        self.assertNotIn("still2 shows again", seen)

    def test_a_thing_that_the_prompt_names_is_in_shows(self):
        plan = pipeline.normalize(self.beach([], ["armchair"], [], [], [],
                                             a={"prompt": "The Armchair stands in the sand, no ottoman."},
                                             c={"prompt": "The ottoman is gone. Armchairs in a shop."},
                                             d={"prompt": "A room without the armchair."}))
        self.assertEqual([s["shows"] for s in plan["stills"]], [["armchair"], ["armchair"], [], [], []])

    def test_gate2_repairs_a_wrong_thing_from_the_first_draft(self):
        h = self.HOUSE
        Fake.qwen_replies = [self.beach([h], ["armchair"], [], ["armchair", h], [])]
        wrong = {"still4": {"pass": False, "score": 3, "issues": ["the house is a small cottage"], "changed": ["Beach House, outside", "a hat"],
                            "defects": [9], "repair": "edit", "prompt_fix": "Put the big white mansion there."}}
        st, drawn = self.gate2("repair", vision_reply(**wrong), DEFAULT_VISION_PASS)
        self.assertEqual(len(drawn), 6)
        body = [b["input"] for k, b in Fake.log if k == "banana"][5]
        self.assertEqual(len(body), 3)
        for part, name in zip(body[1:], ("still4-try1", "still1")):  # the draft, then the picture with the right house
            with open(os.path.join(self.root, "repair", "stills", name + ".jpg"), "rb") as f:
                self.assertEqual(base64.b64decode(part["data"]), f.read())
        self.assertIn("Put the big white mansion there.", body[0]["text"])
        self.assertIn("Reference image 1 is a first draft of this picture.", body[0]["text"])
        self.assertIn("Reference image 2 is another scene of the same film. Take only this from it: beach house, outside.", body[0]["text"])
        self.assertEqual((st["stills_edit"], st["stills_no_ref"], st["stills_no_look"]), ({}, [], []))
        self.assertEqual(st["stills_reviews"][0]["stills"][3]["changed"], [h])

    def test_gate2_compares_the_pictures_two_by_two(self):
        h = self.HOUSE
        Fake.qwen_replies = [self.beach([h], ["armchair"], [], ["armchair", h], [])]
        Fake.same = staticmethod(lambda text: "no" if h in text and self.kinds().count("banana") == 5 else "yes")  # another house, until it is drawn again
        st, drawn = self.gate2("pairs", DEFAULT_VISION_PASS, DEFAULT_VISION_PASS)  # the big question passes everything
        self.assertEqual(len(drawn), 6)
        self.assertIn("is a first draft of this picture", drawn[5][1])
        self.assertIn("must be the very same one as in the earlier picture: a red door", drawn[5][1])
        self.assertEqual([r["pass"] for r in st["stills_reviews"]], [False, True])
        self.assertIn("is not the same as in still1: a blue door", st["stills_reviews"][0]["stills"][3]["issues"][0])
        self.assertEqual({kind for kind, _ in Fake.small}, {"COMPARE", "WANTED"})
        for kind, text in Fake.small:
            if kind == "COMPARE":
                self.assertNotIn("dream", text)
        self.assertEqual(sum(1 for x in st["spent"] if x["step"] == "still critic pairs"), 2)

    def test_gate2_keeps_a_difference_that_the_story_makes(self):
        h = self.HOUSE
        Fake.qwen_replies = [self.beach([h], [], [], [h], [])]
        Fake.same, Fake.wanted = staticmethod(lambda text: "no"), "yes"  # the dream itself changes it: a well that is dug
        st, drawn = self.gate2("story", DEFAULT_VISION_PASS)
        self.assertEqual(len(drawn), 5)  # no paid picture again
        self.assertEqual([r["pass"] for r in st["stills_reviews"]], [True])
        asked = [t for k, t in Fake.small if k == "WANTED"]
        self.assertEqual(len(asked), 1)
        self.assertIn('compared "%s" in the pictures of still1 and still4' % h, asked[0])
        self.assertIn("still4: First-person", asked[0])

    def test_gate2_draws_again_when_the_repair_did_not_work(self):
        Fake.qwen_replies = [self.beach([], ["armchair"], [], ["armchair"], [])]
        bad = {"pass": False, "score": 3, "issues": ["an extra hand"], "defects": [1], "repair": "edit", "prompt_fix": "No hand."}
        st, drawn = self.gate2("again", vision_reply(still4=bad), vision_reply(still4=bad), DEFAULT_VISION_PASS)
        self.assertEqual(len(drawn), 7)
        self.assertIn("is a first draft of this picture", drawn[5][1])
        self.assertNotIn("Take only this from it", drawn[5][1])  # the chair is fine in the draft
        self.assertNotIn("Reference image", drawn[6][1])  # drawn from the start, without the pictures that may bring the hand along
        self.assertEqual(st["stills_no_look"], ["still4"])

    def test_gate2_keeps_the_guide_of_a_thing_that_changed(self):
        Fake.qwen_replies = [self.beach([], ["armchair"], [], ["armchair"], [])]
        bad = {"pass": True, "score": 5, "changed": ["armchair"], "repair": "redraw"}  # the critic forgot to fail it
        st, drawn = self.gate2("thing", vision_reply(still4=bad), vision_reply(still4=bad), DEFAULT_VISION_PASS)
        self.assertEqual(len(drawn), 7)
        self.assertEqual({drawn[i][0] for i in (3, 5, 6)}, {drawn[3][0]})
        self.assertIn("armchair does not look the same as before", drawn[5][1])
        self.assertEqual(st["stills_no_look"], [])

    def test_a_guide_picture_is_paid_once(self):
        usage = {"total_input_tokens": 2600, "initial_input_tokens": 2600, "total_output_tokens": 1680, "total_thought_tokens": 1000}
        once = {k: v for k, v in usage.items() if k != "initial_input_tokens"}
        self.assertEqual(pipeline.banana_cost_usd(usage), pipeline.banana_cost_usd(once))
        self.assertTrue(pipeline.banana_cost_usd(usage)[1])

    def test_gate2_draws_the_place_again_when_its_guide_changed(self):
        st, drawn = self.gate2("follow", vision_reply(still1={"pass": False, "score": 2, "issues": ["no pursuer"], "prompt_fix": "Show it."}),
                               DEFAULT_VISION_PASS)
        self.assertEqual(len(drawn), 7)  # 5 pictures, then still1 and the forest that was drawn from it
        self.assertIn("Show it.", drawn[5][1])
        self.assertNotIn("Visual quality fix", drawn[6][1])
        self.assertNotEqual(drawn[6][0], drawn[3][0])
        with open(os.path.join(self.root, "follow", "stills", "still1.jpg"), "rb") as f:
            self.assertEqual(base64.b64decode(drawn[6][0]), f.read())

    def test_one_well_timed_cut_inside_a_clip_is_allowed(self):
        def audit(prompt, duration=4):
            p = json.loads(json.dumps(GOOD_PLAN))
            p["clips"][0].update(prompt=prompt, last_still="b")
            p = pipeline.normalize(p)
            p["clips"][0]["duration"] = duration
            return p["clips"][0], pipeline.audit_storyboard(p, DREAM)

        for ok in ("0-2 s: running between the pines. At 2 s, hard cut to: a wet road under street lamps, 2-4 s: still running.",
                   "0-2 s: running between the pines, 2-4 s: Hard cut to a wet road under street lamps, still running.",
                   "0\u20132 s: running between the pines. Hard cut to a wet road, 2\u20134 s: still running."):
            clip, issues = audit(ok)
            self.assertEqual(issues, [])
            self.assertIsNone(clip["last_still"])  # it can't also glide into the next picture
            header = pipeline.clip_header(pipeline.normalize(json.loads(json.dumps(GOOD_PLAN))), clip)
            self.assertIn("look, light and layout until the cut;", header)
        for bad, words in (("0-4 s: running. At 3.5 s, hard cut to: a road.", "cuts at 3.5 s of 4 s"),
                           ("0-1 s: running, 1-4 s: hard cut to a road.", "cuts at 1 s of 4 s"),
                           ("Hard cut to a road, 0-4 s: running.", "without a time"),
                           ("0-2 s: running, 2-3 s: hard cut to a road, 3-4 s: jump cut to a roof.", "has 2 cuts inside it")):
            _, issues = audit(bad)
            self.assertEqual(len(issues), 1, issues)
            self.assertIn(words, issues[0])
        self.assertNotIn("S4", " ".join(audit("0-3 s: running. At 3 s, hard cut to: a road, 3-6 s: on.", duration=6)[1]))

    def test_a_sound_that_cuts_to_silence_is_not_a_scene_cut(self):
        for text in ("4-5 s: the image fades to white, a low hum rises then cuts to silence.", "3 s: the music cuts to a heartbeat.",
                     "2-4 s: the party noise cuts to near silence.", "The sound suddenly cuts to a quiet room."):
            self.assertEqual(pipeline.mid_clip_cuts(text), [], text)
        for text in ("0-2 s: loud music. At 2 s, hard cut to: the quiet beach.", "0-2 s: voices sing, 2-4 s: cut to the silent beach at night."):
            self.assertEqual([at for _, at in pipeline.mid_clip_cuts(text)], [2.0], text)

    def test_audit_asks_for_place_light_job_size_and_turn(self):
        def audit(change):
            p = json.loads(json.dumps(GOOD_PLAN))
            change(p)
            return " | ".join(pipeline.audit_storyboard(pipeline.normalize(p), DREAM))
        self.assertEqual(audit(lambda p: None), "")
        self.assertIn("S7: still2, still3 has no 'place'", audit(lambda p: [p["stills"][i].pop("place") for i in (1, 2)]))
        self.assertIn("S7: still5 has no 'light'", audit(lambda p: p["stills"][4].update(light=" ")))
        self.assertIn("S7: every still has the same 'light'", audit(lambda p: [s.update(light="Warm amber glow.") for s in p["stills"]]))
        self.assertIn("S8: still1 and still3 have the same 'job'", audit(lambda p: p["stills"][2].update(job="Someone without a face is close behind!")))
        self.assertIn("S8: give every still a 'size'", audit(lambda p: [s.update(size="wide") for s in p["stills"]]))
        self.assertIn("S8: give every still a 'size'", audit(lambda p: p["stills"][0].update(size="huge")))
        self.assertIn("S8: 'turn' is incomplete", audit(lambda p: p.pop("turn")))
        self.assertIn("S3: fixed injects unrequested cloak/robe costume", audit(lambda p: p["fixed"][0].update(look="a man in a black robe")))
        self.assertIn("S8: 'turn' is incomplete", audit(lambda p: p["turn"].update(after="still1")))
        self.assertIn("S8: the clip of still4", audit(lambda p: [c.update(duration=4) for c in p["clips"]]))
        self.assertIn("S8: the clip of still4", audit(lambda p: p["clips"][3].update(duration=3)))

    def test_same_place_comes_from_the_turn_then_the_director_then_the_name(self):
        def same(change):
            p = json.loads(json.dumps(GOOD_PLAN))
            change(p)
            return [s["same_place_as"] for s in pipeline.normalize(p)["stills"]]
        self.assertEqual(same(lambda p: None), [None, None, None, "still1", None])  # by name, whatever the capitals
        self.assertEqual(same(lambda p: p["stills"][3].update(same_place_as="b", place="clearing"))[3], "still2")  # the director's own id
        self.assertEqual(same(lambda p: p["stills"][1].update(place="dark pine forest", same_place_as="still4"))[1], "still1")  # never a later one
        # The turn's "before" picture guides the "after" picture, even when a later still shows the place too.
        self.assertEqual(same(lambda p: p["stills"][2].update(place="dark pine forest"))[3], "still1")
        self.assertEqual(pipeline.normalize(dict(GOOD_PLAN, turn={"what": "x", "before": "nope", "after": "still4"}))["turn"]["before"], "still3")

    def test_the_view_travels_also_in_one_place(self):
        plan = pipeline.normalize(GOOD_PLAN)
        self.assertEqual([x for x in pipeline.audit_storyboard(plan, DREAM) if "view" in x], [])
        plan["stills"][1]["view"] = ""
        plan["stills"][2]["view"] = plan["stills"][4]["view"]
        plan["stills"][3]["view"] = plan["stills"][0]["view"]  # before and after of the turn: the change is seen at once
        found = [x for x in pipeline.audit_storyboard(plan, DREAM) if "view" in x]
        self.assertEqual([x[:x.index(" have")] for x in found], ["S8: still2", "S8: still3 and still5"])
        # The image model gets the earlier picture of the place, but copies its camera only for the "after" of the turn.
        plan = pipeline.normalize(GOOD_PLAN)
        place = [{"for": "place", "id": "still1"}]
        self.assertIn("same position and angle", pipeline.still_text(plan, 3, place))
        plan["turn"]["before"] = "still3"
        text = pipeline.still_text(plan, 3, place)
        self.assertIn("Do NOT copy its camera position", text)
        self.assertIn("Where the camera is in this picture: in the clearing, looking straight ahead", text)

    def test_dreamer_revision_note_reaches_director_and_critic(self):
        note = "Keep Act 3 living room 100% spotless and show a modern beachfront mansion."
        st = pipeline.run(DREAM, "noted", self.root, 9.5, log=quiet, steps=("director",), note=note)
        q_user = [b for k, b in Fake.log if k == "qwen"][0]["messages"][1]["content"]
        c_user = [b for k, b in Fake.log if k == "qwen-critic"][0]["messages"][1]["content"]
        self.assertIn("Dreamer's revision note", q_user)
        self.assertIn(note, q_user)
        self.assertIn(note, c_user)
        self.assertEqual(st["note"], note)

    ANSWERS = [{"id": "feel", "q": "What was the strongest moment, and what did you feel?", "a": "The forest was empty. I felt abandoned."},
               {"id": "stranger", "q": "Who was the man to you?", "a": "My uncle Ernesto, who stopped talking to me."}]
    FELT = [{"answer": "feel", "still": "still4", "feeling": "left behind", "see": "only the split pine stands in the wide pale clearing", "hear": "one branch creaks"},
            {"answer": "stranger", "still": "still1", "feeling": "a threat I know", "see": "the pursuer keeps the same distance and never reaches out", "hear": ""}]

    def test_the_dreamers_answers_reach_the_director_the_critic_the_pictures_and_the_clips(self):
        Fake.qwen_replies = [dict(GOOD_PLAN, felt=self.FELT)]
        st = pipeline.run(DREAM, "told", self.root, 12, log=quiet, answers=self.ANSWERS + [{"id": "odd", "a": "  "}, {"id": "nope", "a": "x"}, "junk"])
        self.assertEqual([x["id"] for x in st["answers"]], ["feel", "stranger"])  # empty and unknown ones are left out
        sent = lambda kind: [b for k, b in Fake.log if k == kind]
        for body in sent("qwen") + sent("qwen-critic"):
            self.assertIn('Answer: "The forest was empty. I felt abandoned."', body["messages"][1]["content"])
        self.assertEqual(len(sent("qwen")), 1)
        self.assertIn('"feeling": "left behind"', sent("qwen-critic")[0]["messages"][1]["content"])
        stills = [pipeline.still_text(st["plan"], i) for i in range(5)]
        self.assertIn("What the dreamer feels in this picture, shown only by what is in it: left behind. What causes it: only the split pine", stills[3])
        self.assertNotIn("creaks", stills[3])  # a picture has no sound
        clips = [pipeline.clip_text(st["plan"], c) for c in st["plan"]["clips"]]
        self.assertIn("What the dreamer feels here: left behind. What causes it: only the split pine", clips[3])
        self.assertIn("Sound: near silence, one drop of water; one branch creaks", clips[3])
        for t in (stills[1], stills[2], stills[4], clips[1], clips[2], clips[4]):
            self.assertNotIn("What the dreamer feels", t)
        self.assertIn("What the dreamer felt in still4: left behind.", json.dumps(sent("vision-critic")[0]))
        for t in stills + clips:  # the image and video models get the picture of a feeling, never the private words
            self.assertNotIn("Ernesto", t)

    def test_the_directors_own_questions_and_notes_reach_the_storyboard(self):
        told = [{"id": "askone", "q": "When you came back, what was the first thing you heard?", "a": "Nothing at all."}]
        Fake.qwen_replies = [dict(GOOD_PLAN, felt=[dict(self.FELT[0], answer="askone")])]
        st = pipeline.run(DREAM, "talk", self.root, 99, log=quiet, steps=("director",), answers=told, brief=" The dreamer said: nothing at all. ")
        self.assertEqual((st["answers"], st["brief"]), (told, "The dreamer said: nothing at all."))
        sent = lambda kind: [b for k, b in Fake.log if k == kind]
        first = sent("qwen")[0]["messages"][1]["content"]
        self.assertIn('- askone: When you came back, what was the first thing you heard? Answer: "Nothing at all." You asked this', first)
        self.assertIn("Your own notes from when you read the dream and asked these questions (rule 9e):\n<<<\nThe dreamer said: nothing at all.\n>>>", first)
        self.assertNotIn("Your own notes", json.dumps(sent("qwen-critic")[0]))  # the critic judges by the dream and the answers alone
        self.assertNotIn("nothing at all", json.dumps(sent("qwen-title")[0]).lower())

    def test_notes_without_an_answer_are_not_used(self):
        self.assertNotIn("Your own notes", pipeline.director_message(DREAM, brief="My idea: a storm."))
        self.assertEqual(pipeline.clean_answers([{"id": "askone", "a": "cold"}]), [])  # nobody knows what was asked

    def test_without_answers_nothing_changes(self):
        st = pipeline.run(DREAM, "silent", self.root, 12, log=quiet, steps=("director",))
        self.assertIsNone(st["answers"])
        self.assertEqual(st["plan"]["felt"], [])
        head = [b for k, b in Fake.log if k == "qwen"][0]["messages"][1]["content"]
        self.assertTrue(head.startswith("Dream:"))
        self.assertTrue(all(sc["summary"] for sc in pipeline.storyboard_summary(st["plan"], st)["scenes"]))
        old = {k: v for k, v in st["plan"].items() if k != "felt"}  # a storyboard from before 23 Dec 2026
        self.assertEqual(pipeline.clip_text(old, old["clips"][3]), pipeline.clip_text(st["plan"], st["plan"]["clips"][3]))

    def test_the_free_check_sends_back_a_forgotten_answer_but_never_stops_the_film(self):
        audit = lambda felt, **kw: [x for x in pipeline.audit_storyboard(pipeline.normalize(dict(GOOD_PLAN, felt=felt, **kw)), DREAM, answers=self.ANSWERS)]
        self.assertEqual(audit(self.FELT), [])
        self.assertIn("answer 'stranger' has no entry", " ".join(audit(self.FELT[:1])))
        self.assertIn("answer 'stranger' has no entry", " ".join(audit([self.FELT[0], dict(self.FELT[1], still="still9")])))
        self.assertIn("needs a 'feeling' and a 'see'", " ".join(audit([self.FELT[0], dict(self.FELT[1], see="", hear="steps")])))
        Fake.qwen_replies = [GOOD_PLAN] * 5
        st = pipeline.run(DREAM, "forgot", self.root, 99, log=quiet, steps=("director",), answers=self.ANSWERS)
        self.assertEqual(len(st["plan"]["stills"]), 5)
        self.assertEqual(len([1 for k, _ in Fake.log if k == "qwen"]), 5)

    def test_one_corrected_answer_keeps_the_other_ones(self):
        base = pipeline.normalize(dict(GOOD_PLAN, felt=self.FELT))
        merged = pipeline.normalize(pipeline.parse_storyboard(json.dumps({"felt": [{"answer": "stranger", "see": "he looks away"}]}), base))
        self.assertEqual([(f["answer"], f["still"], f["see"][:12]) for f in merged["felt"]],
                         [("feel", "still4", "only the spl"), ("stranger", "still1", "he looks awa")])

    def test_what_a_private_answer_tells_never_gets_public(self):
        Fake.qwen_replies = [dict(GOOD_PLAN, felt=self.FELT, title="The uncle who never came back")]
        st = pipeline.run(DREAM, "private", self.root, 99, log=quiet, steps=("director",), answers=self.ANSWERS)
        self.assertEqual(st["plan"]["title"], "Running from no face")
        asked = json.dumps([b for k, b in Fake.log if k == "qwen-title"][0], ensure_ascii=False)
        self.assertIn(DREAM[:40], asked)
        for x in self.ANSWERS:
            self.assertNotIn(x["a"][:20], asked)  # the writer of the title never sees an answer
        st["plan"]["shots"][0]["picture"] = "Uncle Ernesto runs behind"
        st["plan"]["coverage"][0]["item"] = "Uncle Ernesto"
        public = json.dumps(pipeline.storyboard_summary(st["plan"], st), ensure_ascii=False)
        for word in ("Ernesto", "left behind", "split pine"):
            self.assertNotIn(word, public)
        self.assertIn("Alguien sin cara me perseguía", public)  # the dream's own words are still there

    def test_the_real_place_reaches_the_director_and_the_critic_and_never_gets_public(self):
        spot = {"name": "Lycée Ernesto", "look": "the same street, but under water", "pano": "CAoSabc"}
        Fake.qwen_replies = [dict(GOOD_PLAN, title="Under water at Lycée Ernesto")]
        st = pipeline.run(DREAM, "spot", self.root, 99, log=quiet, steps=("director",), spot=spot)
        self.assertEqual(st["spot"], {"name": "Lycée Ernesto", "look": "the same street, but under water"})  # nothing of Google's
        sent = lambda kind: [b["messages"][1]["content"] for k, b in Fake.log if k == kind]
        for text in sent("qwen") + sent("qwen-critic"):
            self.assertIn('(rule 9f, private), in the dreamer\'s own words:\n- They call it: "Lycée Ernesto"\n- What is there, and how it looked in the dream: "the same street, but under water"\n', text)
            self.assertNotIn("CAoSabc", text)
        self.assertNotIn("Ernesto", json.dumps(sent("qwen-title"), ensure_ascii=False))
        self.assertEqual(st["plan"]["title"], "Running from no face")
        st["plan"]["shots"][0]["picture"] = "The gate of Lycée Ernesto"
        self.assertNotIn("Ernesto", json.dumps(pipeline.storyboard_summary(st["plan"], st), ensure_ascii=False))

    MARKS = ["a steep cobbled street between two rows of tall stone houses", "narrow houses of four floors with green wooden shutters",
             "old iron street lamps on the walls", "a white stone gate at the upper end of the street"]

    def in_the_real_place(self, **real):
        """GOOD_PLAN, with its first two stills set in the real place and showing it."""
        plan = json.loads(json.dumps(GOOD_PLAN))
        plan["real_place"] = dict({"name": "a steep street in Lyon, France", "marks": self.MARKS, "stills": ["still1", "still2"]}, **real)
        plan["stills"][0]["size"] = "wide"
        plan["stills"][0]["prompt"] += " A steep cobbled street between tall stone houses, four floors, green wooden shutters."
        plan["stills"][1]["prompt"] += " Green wooden shutters on narrow houses, an iron lamp and old walls."
        return plan

    def test_the_real_place_is_in_every_picture_and_video_that_is_set_there(self):
        spot = {"name": "Lycée Ernesto", "look": "a steep street with green shutters"}
        Fake.qwen_replies = [self.in_the_real_place()]
        plan = pipeline.run(DREAM, "marks", self.root, 99, log=quiet, steps=("director",), spot=spot)["plan"]
        self.assertEqual([i for i in pipeline.audit_storyboard(plan, DREAM, spot=spot) if i.startswith("S11")], [])
        for i, there in enumerate((True, True, False, False, False)):
            text = pipeline.still_text(plan, i)
            self.assertEqual([m in text for m in self.MARKS], [there] * 4)
            self.assertEqual("a steep street in Lyon, France" in text, there)
        legs = pipeline.video_clips(dict(plan, legs=True, leg_prompts=["x"] * 5))
        self.assertEqual([self.MARKS[1] in pipeline.film_text(plan, leg) for leg in legs], [True, True, False, False, False])

    def photo(self, name, reply):
        """Runs GOOD_PLAN with the dreamer's own photo of the place, up to the pictures."""
        path = os.path.join(self.root, name + "-from-the-website.jpg")
        with open(path, "wb") as f:
            f.write(b"the dreamer's photo " + name.encode())
        Fake.photo_reply, Fake.qwen_replies = reply, [self.in_the_real_place()]
        return path, base64.b64encode(b"the dreamer's photo " + name.encode()).decode()

    def test_the_dreamers_photo_goes_to_the_director_in_words_and_to_the_image_model_as_a_picture(self):
        path, data = self.photo("photo", {"marks": self.MARKS + [" "], "usable": "yes", "why": ""})
        st = pipeline.run(DREAM, "photo", self.root, 99, log=quiet, steps=("director", "stills"), photo=path)
        self.assertEqual(st["spot"], {"photo": self.MARKS})  # a photo is enough, words are not needed
        sent = lambda kind: [json.dumps(b, ensure_ascii=False) for k, b in Fake.log if k == kind]
        self.assertEqual([data in x for x in sent("photo")], [True])
        for x in sent("qwen") + sent("qwen-critic") + sent("qwen-title"):
            self.assertNotIn(data, x)  # the photo goes to Google only
        self.assertIn("own photo of the place shows:\\n- " + self.MARKS[0], sent("qwen")[0])
        self.assertNotIn("photo", sent("qwen-title")[0])
        self.assertEqual([data in x for x in sent("banana")], [True, True, False, False, False])  # only the stills that are set there
        self.assertIn("is a photo of the real place, taken by the dreamer", sent("banana")[0])
        self.assertIn(data, sent("vision-critic")[0])
        self.assertLess(sum(x["cny"] for x in st["spent"] if x["step"] == "photo of the place"), 0.05)
        self.assertEqual(json.dumps(pipeline.storyboard_summary(st["plan"], st)).count("cobbled"), 0)
        kept = [os.path.join(d, f) for d, _, fs in os.walk(os.path.join(self.root, "photo")) for f in fs]
        self.assertFalse([f for f in kept if b"the dreamer's photo" in pipeline.read_bytes(f)])  # no copy in the film's folder

    def test_a_photo_that_shows_no_place_or_a_screenshot_is_not_used(self):
        for name, reply in (("map", {"marks": self.MARKS, "usable": "no", "why": "a screenshot of a map"}), ("blank", {"marks": [], "usable": "yes"}), ("odd", ["?"])):
            path, data = self.photo(name, reply)
            Fake.log.clear()
            st = pipeline.run(DREAM, name, self.root, 99, log=quiet, steps=("director", "stills"), photo=path, spot={"name": "My street"})
            self.assertEqual(st["spot"], {"name": "My street", "look": ""})
            self.assertFalse([1 for k, b in Fake.log if k in ("banana", "vision-critic") and data in json.dumps(b)])

    def test_no_storyboard_without_the_photo_when_google_does_not_answer(self):
        path, _ = self.photo("down", 403)
        with self.assertRaisesRegex(pipeline.PipelineError, "photo of the place could not be looked at"):
            pipeline.run(DREAM, "down", self.root, 99, log=quiet, steps=("director",), photo=path)

    def test_a_storyboard_that_could_be_anywhere_goes_back(self):
        spot, issues = {"name": "Lycée Ernesto", "look": ""}, lambda plan: [i for i in pipeline.audit_storyboard(pipeline.normalize(plan), DREAM, spot=spot) if i.startswith("S11")]
        self.assertIn("has 0 marks", issues(GOOD_PLAN)[0])
        self.assertIn("names no stills", issues(self.in_the_real_place(stills=[]))[0])
        self.assertIn("still3 is set in the real place, but its prompt shows 0", issues(self.in_the_real_place(stills=["still1", "still3"]))[0])
        far = self.in_the_real_place()
        far["stills"][0]["size"] = "medium"
        self.assertIn("no wide still shows the strongest mark", issues(far)[0])
        told = self.in_the_real_place()
        told["coverage"][0]["item"] = "the gate of Lycée Ernesto"
        self.assertEqual(issues(told), ["S11: coverage says the private name of the real place; take it out."])

    def test_a_mark_is_a_part_of_the_place_and_not_an_event_of_the_dream(self):
        issues = lambda mark: [i for i in pipeline.audit_storyboard(pipeline.normalize(self.in_the_real_place(marks=self.MARKS + [mark])), DREAM, spot={"name": "Lycée Ernesto", "look": ""}) if i.startswith("S11")]
        for mark in ("In the dream, water runs down every step like a shallow river", "nobody on the platform except the small boy"):
            self.assertEqual(len(issues(mark)), 1)
            self.assertIn("take it out of the marks", issues(mark)[0])
        self.assertEqual(issues("ground floors of solid brick without any door"), [])

    def test_a_mark_says_nothing_that_is_true_from_one_side_only(self):
        for said, kept in (("A wide roller shutter covers a storefront on the right side.", "A wide roller shutter covers a storefront"),
                           ("tall door in the yellow wall further right", "tall door in the yellow wall"), ("steps on the left beside a corner", "steps beside a corner"),
                           ("a clock right beside the door, at a right angle to the left-over wall", "a clock right beside the door, at a right angle to the left-over wall")):
            self.assertEqual(pipeline.one_mark(said), kept)
        plan = pipeline.normalize(self.in_the_real_place(marks=[self.MARKS[0] + " on the left"] + self.MARKS[1:]))
        self.assertEqual(plan["real_place"]["marks"], self.MARKS)
        name = lambda x: pipeline.normalize(self.in_the_real_place(name=x))["real_place"]["name"]
        self.assertEqual(name("a covered spice market in the dreamer's town"), "a covered spice market")  # the image model knows no dreamer
        self.assertEqual(name("a steep street in Lyon, France"), "a steep street in Lyon, France")

    def test_a_picture_from_another_spot_does_not_copy_the_view_of_the_photo(self):
        raw = self.in_the_real_place()
        raw["stills"][1].update(place=raw["stills"][0]["place"], same_place_as=raw["stills"][0]["id"], view="at the top of the street, looking back down")
        raw["clips"][0]["last_still"] = None
        plan = pipeline.normalize(raw)
        kinds = lambda i, photo: [g["for"] for g in pipeline.still_guides(plan, i, photo=photo)]
        self.assertEqual(kinds(0, True), ["photo"])
        self.assertIn("place", kinds(1, False))
        self.assertNotIn("place", kinds(1, True))  # two pictures of one view would pull the camera back to it
        first, second = (pipeline.still_text(plan, i, pipeline.still_guides(plan, i, photo=True)) for i in (0, 1))
        self.assertIn("is a photo of the real place, taken by the dreamer. ", first)
        self.assertNotIn("Most important", first)
        self.assertIn("from ANOTHER spot than this picture", second)
        self.assertTrue(second.endswith("The camera is here: at the top of the street, looking back down."))

    def test_the_city_that_the_dreamer_names_is_in_the_storyboard(self):
        issues = lambda place, name: [i for i in pipeline.audit_storyboard(pipeline.normalize(self.in_the_real_place(name=name)), DREAM, spot={"name": place, "look": ""}) if i.startswith("S11")]
        self.assertIn("is in Lyon", issues("My grandmother's street in Lyon", "a steep old street")[0])
        self.assertEqual(issues("My grandmother's street in Lyon", "a steep street in Lyon, France"), [])
        self.assertEqual(issues("Nice little street", "a steep old street"), [])  # not the city of Nice
        for told, city in (("The flat of my aunt Sofia", []), ("Lincoln Street", []), ("in Victoria Park, London", ["london"]), ("ma rue \u00e0 Paris", ["paris"])):
            self.assertEqual(pipeline.city_told(told)[:1], city)  # a person or a street is not a city

    def test_without_a_place_nothing_changes(self):
        self.assertIsNone(pipeline.clean_spot({"name": " ", "look": None}))
        self.assertNotIn("real place", pipeline.director_message(DREAM))
        Fake.qwen_replies = [self.in_the_real_place()]  # a director that adds the field although nobody asked
        plan = pipeline.run(DREAM, "nowhere", self.root, 99, log=quiet, steps=("director",))["plan"]
        self.assertNotIn("real_place", plan)
        self.assertNotIn("real place", pipeline.still_text(plan, 0))

    def test_a_title_that_can_not_be_made_does_not_stop_the_film(self):
        good, Fake.title_reply = Fake.title_reply, "sorry"
        try:
            Fake.qwen_replies = [dict(GOOD_PLAN, felt=self.FELT)]
            st = pipeline.run(DREAM, "untitled", self.root, 99, log=quiet, steps=("director",), answers=self.ANSWERS)
        finally:
            Fake.title_reply = good
        self.assertEqual(st["plan"]["title"], "A dream")

    def test_an_answer_may_name_a_thing_that_the_dream_does_not(self):
        plan = pipeline.normalize(dict(GOOD_PLAN, felt=[dict(self.FELT[0], see="his old headphones hang on the split pine")]))
        said = [{"id": "feel", "q": "?", "a": "His headphones were still hanging there. I missed him."}]
        self.assertEqual([x for x in pipeline.audit_storyboard(plan, DREAM, answers=said) if x.startswith("S3")], [])
        self.assertTrue([x for x in pipeline.audit_storyboard(plan, DREAM) if x.startswith("S3: felt")])

    def test_a_finished_storyboard_keeps_its_answers(self):
        Fake.qwen_replies = [dict(GOOD_PLAN, felt=self.FELT)]
        pipeline.run(DREAM, "keep", self.root, 99, log=quiet, steps=("director",), answers=self.ANSWERS)
        st = pipeline.run(DREAM, "keep", self.root, 99, log=quiet, steps=("stills",), answers=[{"id": "feel", "a": "something new"}])
        self.assertEqual([x["a"] for x in st["answers"]], [x["a"] for x in self.ANSWERS])

    def test_the_questions_are_short_and_clear(self):
        qs = pipeline.film_questions()
        self.assertEqual(list(qs), ["feel", "odd", "known", "stranger", "person", "where"])
        for q in qs.values():
            self.assertRegex(q["id"], r"^[a-z]{2,20}$")  # the same rule as save_film_answers
            self.assertLess(len(q["ask"]), 70)
            self.assertTrue(q["hint"].startswith("For example: ") and len(q["hint"]) < 120 and len(q["director"]) > 40, q["id"])
        long = pipeline.clean_answers([{"id": "odd", "q": "q" * 999, "a": "a\n\n b " + "c" * 999}, {"id": "odd", "a": "again"}])
        self.assertEqual((len(long), len(long[0]["q"]), len(long[0]["a"]), long[0]["a"][:4]), (1, 200, 240, "a b "))
        self.assertEqual(pipeline.clean_answers([{"id": "known", "a": "kind"}])[0]["q"], "How did this person seem in the dream?")
        for junk in (None, "x", {}, [None, 3, []]):
            self.assertEqual(pipeline.clean_answers(junk), [])

    def test_a_pasted_answer_loses_its_markdown_and_nothing_else(self):
        told = lambda a: pipeline.clean_answers([{"id": "odd", "a": a}])[0]["a"]
        self.assertEqual(told("*It* **was** ***so cold***, [like ice](https://a.b/c#d) (blue)"), "It was so cold, like ice (blue)")
        for same in ("2 * 3 * 4", "5* hotel", "* a list"):
            self.assertEqual(told(same), same)

    def test_where_i_live_is_left_out_when_i_chose_the_place_and_the_faces(self):
        head = lambda **kw: pipeline.choices_head(place="Lima, Peru", **kw)
        self.assertNotIn("Lima", head(people="japan", choices={"place": "japan"}))
        self.assertIn("takes place in Japan", head(people="japan", choices={"place": "japan"}))
        self.assertIn("Lima", head(choices={"place": "japan"}))  # the faces still come from where they live
        self.assertIn("Lima", head())


BUSY = (429, {"code": "Throttling", "message": "Requests rate limit exceeded"})
USED_UP = (429, {"code": "insufficient_quota", "message": "Your token-plan quota has been exhausted."})


ONE_SHOT_PLAN = dict(GOOD_PLAN, story="Someone without a face hunts me, so I run until the ground lets me go; from above I see that the forest is empty, but then I wake.",
                     strongest={"words": "descubrí que podía volar", "still": "still2", "seen": "the whole forest far below, and the night sky all around"},
                     must_see=[{"words": "Alguien sin cara me perseguía", "kind": "event", "who": "someone without a face", "clips": ["clip1"], "how": "a dark shape comes nearer between the pines"},
                               {"words": "podía volar", "kind": "event", "who": "the dreamer", "clips": ["clip2", "clip3"], "how": "the ground falls away and the roofs become small"},
                               {"words": "Me desperté", "kind": "event", "who": "the dreamer", "clips": ["clip5"], "how": "the bedroom ceiling in grey morning light"}],
                     clips=[dict(c, last_still=None, link=link) for c, link in zip(GOOD_PLAN["clips"], (
                         "the view turns ahead and lifts off, until the roots fall away below", "rising through the pine tops into the open night above the roofs",
                         "banking down between the pines until the clearing lies ahead", "the mist closes white around the view and opens on the bedroom", ""))])
JOURNEY = """以@图1-@图5为关键帧，按顺序生成一个20秒的视频。全程一镜到底。
故事：我一直跑，直到飞起来。
0-5秒：从@图1开始，奔跑。
5-10秒：升起，来到@图2。
10-14秒：飞过@图3。
14-18秒：落回@图4。
18-20秒：雾散开，@图5。
声音：风声。"""


class OneShot(unittest.TestCase):
    """Films started on 23 and 24 Dec 2026: one unbroken shot through the 5 pictures, made as one video."""

    def setUp(self):
        Run.setUp(self)
        pipeline.ONE_SHOT, pipeline.LEGS = True, False
        Fake.qwen_replies = [ONE_SHOT_PLAN]

    def tearDown(self):
        pipeline.ONE_SHOT, pipeline.LEGS = False, True
        Fake.qwen_replies = []

    def film(self, name, *film_texts, **kw):
        Fake.qwen_replies = [ONE_SHOT_PLAN] + list(film_texts)
        return pipeline.run(DREAM, name, self.root, 12, log=quiet, **kw)

    def sent(self, kind):
        return [b for k, b in Fake.log if k == kind]

    def test_the_whole_film_is_one_video_with_the_pictures_as_keyframes(self):
        st = self.film("one", JOURNEY)
        jobs = self.sent("clip")
        self.assertEqual(len(jobs), 1)
        self.assertEqual([m["type"] for m in jobs[0]["input"]["media"]], ["reference_image"] * 5)
        self.assertEqual((jobs[0]["parameters"]["duration"], jobs[0]["parameters"]["reference_task_type"], jobs[0]["parameters"]["ratio"]), (20, "reference", "16:9"))
        text = jobs[0]["input"]["prompt"]
        self.assertTrue(text.startswith(JOURNEY))
        self.assertIn("- the split pine: one old pine", text)
        self.assertIn("Look: photoreal", text)
        self.assertAlmostEqual(sum(x["cny"] for x in st["spent"] if x["step"] == "clip film"), 6.0, delta=5.8)  # the fake video lasts 1 s or 20 s
        if Fake.clip_file:
            self.assertTrue(os.path.isfile(st["film"]))
        n = len(Fake.log)
        pipeline.run(DREAM, "one", self.root, 12, log=quiet)
        self.assertEqual([k for k, _ in Fake.log[n:]], [])  # a second run pays nothing

    def test_a_film_text_with_a_hole_is_written_again(self):
        self.film("hole", JOURNEY.replace("10-14秒", "11-14秒"), JOURNEY)
        self.assertTrue(self.sent("clip")[0]["input"]["prompt"].startswith(JOURNEY))
        self.assertIn("应该从10秒开始", self.sent("qwen")[2]["messages"][-1]["content"])

    def test_without_a_usable_text_the_storyboard_speaks_for_itself(self):
        self.film("plain", "no", "no", "no")
        text = self.sent("clip")[0]["input"]["prompt"]
        plan = pipeline.normalize(ONE_SHOT_PLAN)
        self.assertEqual(pipeline.film_prompt_faults(pipeline.plain_film_prompt(plan), plan), [])
        self.assertIn("一镜到底", text)
        self.assertIn("the mist closes white around the view", text)
        self.assertNotIn("0-2 s:", text)  # scene times would fight the film's own clock

    def test_faults_of_a_film_text(self):
        plan = pipeline.normalize(ONE_SHOT_PLAN)
        faults = lambda t: len(pipeline.film_prompt_faults(t, plan))
        self.assertEqual(faults(JOURNEY), 0)
        self.assertEqual(faults(JOURNEY.replace("来到@图2", "来到")), 1)
        self.assertEqual(faults(JOURNEY.replace("@图2。", "@图3。").replace("飞过@图3", "飞过@图2")), 1)
        self.assertEqual(faults(JOURNEY.replace("18-20秒", "18-19秒")), 1)
        self.assertEqual(faults(JOURNEY.replace("全程一镜到底", "好")), 1)

    def test_every_scene_needs_a_way_to_the_next_one(self):
        audit = lambda **kw: [x for x in pipeline.audit_storyboard(pipeline.normalize(dict(ONE_SHOT_PLAN, **kw)), DREAM) if x.startswith("S4")]
        clips = lambda i, **kw: [dict(c, **(kw if k == i else {})) for k, c in enumerate(ONE_SHOT_PLAN["clips"])]
        self.assertEqual(audit(), [])
        self.assertIn("'story' is empty", audit(story="")[0])
        self.assertIn("clip2 has no 'link'", audit(clips=clips(1, link=""))[0])
        self.assertIn("may never melt", audit(clips=clips(1, link="the pine tops slowly dissolve into the wet roofs"))[0])
        self.assertIn("clip3 cuts", audit(clips=clips(2, prompt="0-2 s: soaring. At 2 s, hard cut to: a river."))[0])
        self.assertEqual(audit(clips=clips(1, link="the fog dissolves and the view rises above the roofs")), [])

    def test_what_happens_in_the_scene_counts_and_the_critic_judges_the_actions(self):
        audit = lambda item, clip="0-2 s: walking on.": [x for x in pipeline.audit_storyboard(pipeline.normalize(dict(
            ONE_SHOT_PLAN, dream_language="en", coverage=ONE_SHOT_PLAN["coverage"] + [{"item": item, "still": "still1"}],
            clips=[dict(ONE_SHOT_PLAN["clips"][0], prompt=clip)] + ONE_SHOT_PLAN["clips"][1:])), "I was running from the man and that was the end.") if x.startswith("S2") and item in x]
        self.assertIn("never mentions it", audit("purple umbrella")[0])
        self.assertEqual(audit("purple umbrella", "0-2 s: an umbrella opens at the edge of the view."), [])  # it comes a second later
        self.assertEqual(audit("action: catches the falling cup"), [])  # "both hands close around it" is the same thing

    def test_scenes_have_no_last_picture_and_no_start_frame_words(self):
        plan = pipeline.normalize(dict(ONE_SHOT_PLAN, clips=[dict(c, last_still="b", prompt="The video starts on this exact frame: " + c["prompt"]) for c in ONE_SHOT_PLAN["clips"]]))
        self.assertEqual([c["last_still"] for c in plan["clips"]], [None] * 5)
        self.assertTrue(all(c["prompt"].startswith("0-") for c in plan["clips"]))
        self.assertEqual(plan["clips"][4]["link"], "")

    def test_the_rules_ask_for_one_story_and_no_cuts(self):
        self.film("rules", JOURNEY, steps=("director",))
        system = self.sent("qwen")[0]["messages"][0]["content"]
        for words in ("ONE unbroken shot", "4b. One story", "10b. A way from each still to the next", 'NEVER a cut, a dissolve'):
            self.assertIn(words, system)
        self.assertNotIn("hard cut to", system)
        self.assertNotIn("DEFAULT TO null", system)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
    def test_a_broken_one_shot_film_is_never_paid_again_by_itself(self):
        st = self.film("broken", JOURNEY)
        st["film_check"] = {"problems": [{"kind": "frozen", "clip": "clip2", "fix": "clip", "at": 5, "what": "still"}]}
        self.assertEqual(filmcheck.broken_clips(st), [])
        self.assertIn("6.00 CNY", filmcheck.repair_words(st["plan"], st["film_check"]["problems"][0]))
        self.assertIn("never stands still", filmcheck.correction(st, "film"))
        n = len(Fake.log)
        pipeline.run(DREAM, "broken", self.root, 20, log=quiet, redo=["film"], steps=("clips",))  # the owner asked for it
        self.assertEqual([k for k, _ in Fake.log[n:]], ["clip"])
        self.assertTrue(os.path.isfile(os.path.join(self.root, "broken", "clips", "film-try1.mp4")))


LEG_TEXTS = "\n".join("【第%d段】\n一镜到底，从首帧走到尾帧，第%d段。\n0-2秒：转头。\n2-%d秒：走过去。\n声音：风声。" % (i, i, seconds)
                      for i, seconds in enumerate((3, 4, 4, 5, 4), 1))  # the seconds of ONE_SHOT_PLAN after normalize


class Legs(unittest.TestCase):
    """New films: one unbroken shot, made in legs from each picture to the next one."""

    def setUp(self):
        Run.setUp(self)
        pipeline.ONE_SHOT = True

    def tearDown(self):
        pipeline.ONE_SHOT = False
        Fake.qwen_replies = []

    film, sent = OneShot.film, OneShot.sent

    def test_every_leg_starts_on_its_picture_and_ends_on_the_next_one(self):
        st = self.film("legs", LEG_TEXTS)
        jobs = self.sent("clip")
        self.assertEqual([[m["type"] for m in j["input"]["media"]] for j in jobs], [["first_frame", "last_frame"]] * 4 + [["first_frame"]])
        for a, b in zip(jobs, jobs[1:]):  # no seam: the picture where one leg ends is the picture where the next one starts
            self.assertEqual(a["input"]["media"][1]["url"], b["input"]["media"][0]["url"])
        self.assertEqual([j["parameters"]["duration"] for j in jobs], [c["duration"] for c in st["plan"]["clips"]])
        self.assertEqual(sum(j["parameters"]["duration"] for j in jobs), 20)  # the same price as one video
        for i, j in enumerate(jobs, 1):
            text = j["input"]["prompt"]
            self.assertTrue(text.startswith("一镜到底，从首帧走到尾帧，第%d段。" % i))
            self.assertIn("Look: photoreal", text)
            self.assertNotIn("【", text)
        self.assertIn("[LEGS_FILM]", self.sent("qwen")[-1]["messages"][0]["content"])
        n = len(Fake.log)
        pipeline.run(DREAM, "legs", self.root, 12, log=quiet)
        self.assertEqual([k for k, _ in Fake.log[n:]], [])  # a second run pays nothing

    def test_the_writer_knows_what_the_pictures_really_show(self):
        st = self.film("drawn", LEG_TEXTS)
        self.assertNotIn('"really_drawn"', self.sent("qwen")[-1]["messages"][1]["content"])
        st = {"stills_reviews": [{"stills": [{"id": "still2", "seen": "old"}, {"id": "still1", "seen": "a gate"}]}, {"stills": [{"id": "still2", "seen": "the door is on the left"}, {"id": "still3", "seen": ""}]}]}
        self.assertEqual(pipeline.really_drawn(st), {"still1": "a gate", "still2": "the door is on the left"})
        Fake.qwen_replies = [LEG_TEXTS]
        pipeline.write_film_prompt(pipeline.normalize(ONE_SHOT_PLAN), pipeline.Ledger({}, 12), quiet, pipeline.really_drawn(st))
        self.assertIn("the door is on the left", self.sent("qwen")[-1]["messages"][1]["content"])

    def test_a_leg_only_names_what_its_two_pictures_show(self):
        plan = pipeline.normalize(dict(ONE_SHOT_PLAN, fixed=[{"name": "the red gate", "look": "a tall red gate of old wood"}, {"name": "the blue lamp", "look": "a small blue lamp of thin glass"}]))
        for s, shows in zip(plan["stills"], (["the red gate"], [], [], ["the blue lamp"], [])):
            s["shows"] = shows
        plan["leg_prompts"] = ["text %d" % i for i in range(5)]
        texts = [pipeline.film_text(plan, c) for c in pipeline.video_clips(plan)]
        self.assertEqual([("red gate" in t, "blue lamp" in t) for t in texts], [(True, False), (False, False), (False, True), (False, True), (False, False)])

    def test_faults_of_the_texts(self):
        plan = pipeline.normalize(ONE_SHOT_PLAN)
        faults = lambda t: len(pipeline.leg_texts(t, plan)[1])
        self.assertEqual(faults(LEG_TEXTS), 0)
        self.assertEqual(len(pipeline.leg_texts(LEG_TEXTS, plan)[0]), 5)
        self.assertEqual(faults(LEG_TEXTS.replace("【第3段】", "")), 1)
        self.assertEqual(faults(LEG_TEXTS.replace("0-2秒", "1-2秒", 1)), 1)
        self.assertEqual(faults(LEG_TEXTS.replace("走过去", "走到@图2", 1)), 1)
        self.assertEqual(faults(LEG_TEXTS.replace("一镜到底", "好", 1)), 1)

    def test_bad_texts_are_written_again_and_then_the_storyboard_speaks(self):
        self.film("again", LEG_TEXTS.replace("【第3段】", ""), LEG_TEXTS)
        self.assertIn("必须正好有5段", self.sent("qwen")[2]["messages"][-1]["content"])
        self.assertTrue(self.sent("clip")[0]["input"]["prompt"].startswith("一镜到底，从首帧走到尾帧"))
        Fake.log = []
        self.film("plain", "no", "no", "no")
        texts = [j["input"]["prompt"] for j in self.sent("clip")]
        self.assertTrue(all("一镜到底" in t for t in texts))
        self.assertIn("the mist closes white around the view", texts[3])

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
    def test_one_bad_leg_is_made_again_alone(self):
        st = self.film("one-leg", LEG_TEXTS)
        st["film_check"] = {"problems": [{"kind": "jump", "clip": "clip2", "fix": "clip", "at": 5, "what": "cut"}]}
        self.assertEqual(filmcheck.broken_clips(st), [])  # a cut makes a film less good, so the owner decides
        self.assertNotIn("6.00", filmcheck.repair_words(st["plan"], st["film_check"]["problems"][0]))
        self.assertIn("without any cut", filmcheck.correction(st, "clip2"))
        n = len(Fake.log)
        st = pipeline.run(DREAM, "one-leg", self.root, 20, log=quiet, redo=["clip2"], steps=("clips",))
        self.assertEqual([k for k, _ in Fake.log[n:]], ["clip"])
        self.assertTrue(os.path.isfile(os.path.join(self.root, "one-leg", "clips", "clip2-try1.mp4")))

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
    def test_nobody_sees_or_hears_the_seams(self):
        out = os.path.join(self.root, "seams")
        for d in ("clips", "stills"):
            os.makedirs(os.path.join(out, d))
        plan = pipeline.normalize(ONE_SHOT_PLAN)
        ff = lambda *a: subprocess.run(["ffmpeg", "-y", "-v", "error", *a], check=True)
        whole = os.path.join(out, "whole.mp4")
        ff("-f", "lavfi", "-i", "gradients=s=854x480:r=24:speed=0.05:seed=7:c0=navy:c1=orange:c2=white:n=3:d=21", "-f", "lavfi", "-i", "sine=frequency=330:duration=21",
           "-shortest", "-pix_fmt", "yuv420p", "-preset", "ultrafast", "-g", "1", whole)
        at = 0
        for c, s in zip(plan["clips"], plan["stills"]):  # every leg has one frame more than its seconds: the first frame of the next one
            ff("-ss", "%.4f" % (at / 24.0), "-i", whole, "-frames:v", str(c["duration"] * 24 + 1), "-t", "%.4f" % (c["duration"] + 1 / 24.0), "-preset", "ultrafast", os.path.join(out, "clips", c["id"] + ".mp4"))
            ff("-ss", "%.4f" % (at / 24.0), "-i", whole, "-frames:v", "1", "-q:v", "2", os.path.join(out, "stills", s["id"] + ".jpg"))
            at += c["duration"] * 24
        film = pipeline.run_join(plan, out, "film", log=quiet)
        res = filmcheck.measure(film, plan, out)
        self.assertEqual((res["problems"], res["cuts"]), ([], []))
        self.assertAlmostEqual(res["seconds"], 20.04, delta=0.1)
        quiet_part = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", film, "-af", "silencedetect=n=-30dB:d=0.02", "-vn", "-f", "null", "-"], capture_output=True, text=True).stderr
        self.assertNotIn("silence_start", quiet_part)


class ViewerTest(unittest.TestCase):
    """What a viewer who never read the dream would miss (rules 3a, 4c, 4d, 7a, 14d and 15). The owner's points for three films, 24 Dec 2026."""

    DREAM = "The coach told me to hurry up. The other runners were laughing. Then I looked down and the whole track was covered with letters."
    MUST = [{"words": "The coach told me to hurry up", "kind": "speech", "who": "coach", "clips": ["clip1"], "how": 'He claps twice and shouts "Come on, hurry up!"'},
            {"words": "The other runners were laughing", "kind": "event", "who": "runners", "clips": ["clip2"], "how": "They bend over laughing and slap each other on the back"},
            {"words": "the whole track was covered with letters", "kind": "look", "who": "the dreamer", "clips": ["clip5"], "how": "Hundreds of white envelopes from edge to edge"}]

    def plan(self, prompts=None, **kw):
        plan = pipeline.normalize(dict(ONE_SHOT_PLAN, dream_language="en", must_see=self.MUST, **dict({"fixed": []}, **kw)))
        plan["clips"][0]["prompt"] = '0-2 s: the coach shouts "Come on, hurry up!" 2-4 s: the view runs forward.'
        for cid, text in (prompts or {}).items():
            plan["clips"][int(cid[4:]) - 1]["prompt"] = text
        return plan

    def issues(self, plan, dream=DREAM, told=""):
        return [x for x in pipeline.audit_viewer(plan, dream, told) if x.startswith("S10")]

    def test_a_good_storyboard_passes_and_breaking_it_never_stops_a_film(self):
        self.assertEqual(self.issues(self.plan()), [])
        self.assertIn("S10", pipeline.CRAFT_STANDARDS)

    def test_somebody_who_speaks_in_the_dream_is_heard(self):
        mute = self.plan({"clip1": "0-4 s: the coach's mouth moves, the words are too low to understand."})
        self.assertTrue(any("nobody says a word in clip1" in x for x in self.issues(mute)))
        self.assertTrue(any("no clip prompt has a line" in x for x in self.issues(mute)))
        for text, wants in (("She warned me about the dog.", True), ("外婆告诉我快走。", True), ("My boss was getting angry with me.", True), ("I wore a yellow coat.", False),
                            ("Needless to say, I ran.", False), ("A sign said EXIT.", False), ("He shouted something but the wind was too loud.", False),
                            ("She called my name. I couldn't understand what she wanted.", False)):
            self.assertEqual(pipeline.wants_speech(text), wants, text)

    def test_nobody_says_what_the_dream_does_not_give(self):
        self.assertTrue(any("nobody speaks in the dream" in x for x in self.issues(self.plan(), "I ran over the track and the sky was green.")))
        self.assertTrue(any("could not be understood" in x for x in self.issues(self.plan(), "The coach shouted something to me, but the crowd was too loud and I never understood it.")))
        self.assertFalse(any("take the line out" in x for x in self.issues(self.plan(), "I ran over the track and the sky was green.", "the coach said come on, hurry up")))  # the dreamer's answer gave it

    def test_a_feeling_is_what_the_body_does_and_a_relation_is_seen_twice(self):
        def one(kind, how, clips):
            return self.issues(self.plan(), self.DREAM) if not how else self.issues(dict(self.plan(), must_see=self.MUST + [{"words": "x", "kind": kind, "who": "the dog", "clips": clips, "how": how}]))
        self.assertTrue(any("only a look or a face" in x for x in one("feeling", "The dog stares at the camera, eyes wide, chin up.", ["clip2"])))
        self.assertEqual(one("feeling", "The dog jerks back and knocks the bowl over, its eyes wide.", ["clip2"]), [])
        self.assertTrue(any("shown only once" in x for x in one("relation", "The dog growls at her and licks the others.", ["clip2"])))
        self.assertEqual(one("relation", "The dog growls at her and licks the others.", ["clip2", "clip4"]), [])

    def test_the_view_never_flees_backwards(self):
        for text, bad in (("the view glides backwards down the hall, facing them", True), ("the camera backs away from the dog", True), ("the view jolts back half a step", False),
                          ("the view turns round and runs forward", False), ("the view never moves backwards", False), ("the old man walks backwards", False), ("the view turns back off the lamp", False)):
            self.assertEqual(bool(pipeline.runs_backwards(text)), bad, text)
        self.assertTrue(any("moves backwards" in x for x in self.issues(self.plan({"clip3": "0-4 s: the view runs backwards away from the dog."}))))
        plan = self.plan()
        plan["stills"][2].update(view="looking back over the shoulder at the dog", prompt="Looking back over the shoulder at the dog. Both hands grip the paper bag.")
        self.assertTrue(any("nobody can see both" in x for x in self.issues(plan)))
        plan["stills"][2]["prompt"] = "Looking back over the shoulder at the dog. No hands hold anything in the picture."
        self.assertEqual(self.issues(plan), [])
        plan["clips"][2]["prompt"] = "0-2 s: the view looks back over the shoulder: the dog gains; the bag swings in the right hand. 2-4 s: the view runs on."
        self.assertTrue(any("at the same time" in x for x in self.issues(plan)))
        plan["clips"][2]["prompt"] = "0-2 s: a glance back over the shoulder, the dog gains, then the view snaps ahead, the bag in the right hand. 2-4 s: the view runs on."
        self.assertEqual(self.issues(plan), [])

    def test_the_roll_call(self):
        plan = self.plan(fixed=[{"name": "white van", "look": "a dented white delivery van"}, {"name": "coach", "look": "a man of sixty in a red tracksuit"}, {"name": "bench", "look": "grey wood"}])
        for s in plan["stills"]:
            s["shows"] = ["coach"]
        plan["clips"][1]["prompt"] = plan["clips"][2]["prompt"] = "0-4 s: the view runs forward."
        plan["clips"][1]["link"] = plan["clips"][2]["link"] = "the view goes on along the white line of the track"
        self.assertEqual(self.issues(plan), [])
        plan["stills"][2]["shows"] = ["coach", "white van", "bench"]
        found = [x for x in self.issues(plan) if "rule 14d" in x]
        self.assertEqual([("come" in x, "leave" in x) for x in found], [(True, False), (False, True)])  # the bench may stay behind without a word
        plan["clips"][1]["prompt"] = "0-4 s: a van drives in from the left."
        plan["clips"][2]["link"] = "the view swings away from them to the track"
        self.assertEqual(self.issues(plan), [])

    def test_people_keep_their_places_from_one_picture_to_the_next(self):
        """27 Dec 2026: the cameraman stood left in one picture and right in the next one."""
        plan = self.plan(fixed=[{"name": "cameraman", "look": "a man in a black cap"}, {"name": "crew woman", "look": "a woman in a green jacket"}, {"name": "bench", "look": "grey wood"}])
        for s in plan["stills"]:
            s["shows"] = ["cameraman", "bench"]
        guide = [{"id": "still2", "for": "look", "names": ["cameraman"]}]
        self.assertNotIn("same order from left to right", pipeline.still_text(plan, 2, guide))
        plan["stills"][1]["shows"].append("crew woman"), plan["stills"][2]["shows"].append("crew woman")
        self.assertIn("same order from left to right as in the reference image that shows them: cameraman, crew woman.", pipeline.still_text(plan, 2, guide))
        self.assertNotIn("same order from left to right", pipeline.still_text(plan, 2))  # nothing to compare with
        self.assertNotIn("same order from left to right", pipeline.still_text(plan, 0, guide))

    def test_the_roll_call_knows_people_by_their_looks(self):
        """27 Dec 2026: "the woman with the tote bag pushes the door open" was no way out for the "museum visitors", five rounds long."""
        plan = self.plan(fixed=[{"name": "museum visitors", "look": "a woman with a tote bag of books, a teenage boy in a hoodie"}])
        for s in plan["stills"]:
            s["shows"] = []
        plan["stills"][2]["shows"] = ["museum visitors"]
        plan["clips"][1]["prompt"] = "0-4 s: the view turns round to the woman with the tote bag and the teenage boy."
        plan["clips"][2]["link"] = "the view goes on along the path"
        plan["clips"][2]["prompt"] = "0-4 s: the woman with the tote bag pushes the glass door open, the boy follows her in."
        self.assertEqual(self.issues(plan), [])
        plan["clips"][2]["prompt"] = "0-4 s: a woman in a red coat walks up the path."
        self.assertEqual(len([x for x in self.issues(plan) if "rule 14d" in x]), 1)

    def test_the_list_survives_a_correction_of_one_entry(self):
        plan = self.plan()
        self.assertEqual([m["kind"] for m in plan["must_see"]], ["speech", "event", "look"])
        self.assertEqual(plan["strongest"]["still"], "still2")
        fixed = pipeline.parse_storyboard(json.dumps({"stills": [{"id": "still1"}], "clips": [], "must_see": [{"words": "the coach told me", "how": "new"}]}), plan)
        self.assertEqual([m["how"][:4] for m in fixed["must_see"]], ["new", "They", "Hund"])
        self.assertEqual(pipeline.normalize(ONE_SHOT_PLAN | {"must_see": "x", "strongest": None})["must_see"], [])

    def test_a_lost_line_or_a_backward_view_is_worth_one_more_try(self):
        plan = self.plan()
        texts = ["0-2秒：教练大喊「Come on, hurry up!」", "镜头转身，向前跑。", "镜头受惊，后退半步。", "他们后退。镜头向前。", "不要：镜头后退。"]
        self.assertEqual(pipeline.leg_slips(texts, plan), [])
        slips = pipeline.leg_slips(["0-2秒：教练张着嘴。", "镜头一边看着他们一边后退。"] + texts[2:], plan)
        self.assertEqual(len(slips), 2)
        self.assertIn("Come on, hurry up!", slips[0])

    def test_the_picture_check_calls_the_roll(self):
        Run.setUp(self)
        plan = self.plan(fixed=[{"name": "white van", "look": "a dented white delivery van"}, {"name": "bench", "look": "grey wood"}])
        plan["stills"][0]["shows"] = ["white van", "bench"]
        os.makedirs(os.path.join(self.root, "stills"))
        for s in plan["stills"]:
            with open(os.path.join(self.root, "stills", s["id"] + ".jpg"), "wb") as f:
                f.write(b"x")
        Fake.vision_replies = [vision_reply(still1={"missing": ["White van", "bench"]})]
        res = pipeline.critique_stills(self.DREAM, plan, self.root, "fake-gemini", pipeline.Ledger({}, 12), set(), 1, log=quiet)
        first = res["stills"][0]
        self.assertEqual((first["pass"], first["missing"], first["score"]), (False, ["white van"], 3))
        self.assertIn("a dented white delivery van", first["prompt_fix"])
        asked = json.dumps([b for _, b in Fake.log])
        self.assertIn("Roll call of still1: white van, bench.", asked)
        self.assertIn("The strongest sentence of the dream, in still2", asked)


class AlibabaRefusals(unittest.TestCase):
    """Too many requests: wait and ask again. Credits used up or key refused: stop at once, the film is not to blame."""

    def setUp(self):
        Fake.log, Fake.refusals = [], []
        self.out = tempfile.mkdtemp(dir=TMP)
        self.waits, self.sleep = [], pipeline.time.sleep
        pipeline.time.sleep = self.waits.append

    def tearDown(self):
        pipeline.time.sleep = self.sleep
        Fake.refusals = []

    def director(self):
        return pipeline.run_director(DREAM, self.out, pipeline.Ledger({}, 9.5), log=lambda m: None)

    def clips(self, state):
        plan = pipeline.normalize(json.loads(json.dumps(GOOD_PLAN)))
        os.makedirs(os.path.join(self.out, "stills"), exist_ok=True)
        for s in plan["stills"]:
            pipeline.write_bytes(os.path.join(self.out, "stills", s["id"] + ".jpg"), b"jpg")
        pipeline.run_clips(plan, self.out, pipeline.Ledger(state, 9.5), state, lambda: None, log=lambda m: None, interval=0)

    def test_busy_waits_and_asks_again(self):
        Fake.refusals = [BUSY, BUSY]
        self.assertEqual(self.director()["title"], GOOD_PLAN["title"])
        self.assertEqual(self.waits, list(pipeline.BUSY_WAITS[:2]))

    def test_busy_forever_is_a_normal_failure(self):
        Fake.refusals = [BUSY] * (len(pipeline.BUSY_WAITS) + 1)
        with self.assertRaises(pipeline.PipelineError) as e:
            self.director()
        self.assertNotIsInstance(e.exception, pipeline.AccountError)

    def test_credits_used_up_or_bad_key_stops_at_once(self):
        for refusal in (USED_UP, (401, {"code": "InvalidApiKey", "message": "Invalid API-key provided."}), (400, {"code": "Arrearage"})):
            Fake.log, Fake.refusals = [], [refusal]
            with self.assertRaises(pipeline.AccountError):
                self.director()
            self.assertEqual([k for k, _ in Fake.log], ["refused"], refusal)
        self.assertEqual(self.waits, [])

    def test_credits_used_up_at_the_title_stops_too(self):
        Fake.refusals = [USED_UP]
        with self.assertRaises(pipeline.AccountError):
            pipeline.public_title(DREAM, pipeline.Ledger({}, 9.5), set(), log=lambda m: None)

    def test_clips_already_made_are_kept_when_credits_run_out(self):
        state = {}
        Fake.refusals = [USED_UP]
        with self.assertRaises(pipeline.AccountError):
            self.clips(state)
        self.assertEqual(state["clip_tasks"], {})
        Fake.refusals = [BUSY]
        self.clips(state)
        self.assertEqual(len([1 for k, _ in Fake.log if k == "clip"]), len(GOOD_PLAN["clips"]))
        self.assertEqual({r["status"] for r in state["clip_results"].values()}, {"SUCCEEDED"})

    def test_token_plan_key_goes_only_to_the_token_plan_address(self):
        key = os.path.join(TMP, "tp")
        with open(key, "w") as f:
            f.write("sk-sp-fake")
        env = {k: os.environ.pop(k) for k in ("QWEN_BASE_URL", "DASHSCOPE_BASE_URL")}
        old_key, os.environ["DASHSCOPE_KEY_FILE"] = os.environ["DASHSCOPE_KEY_FILE"], key
        urls, real = [], pipeline.curl
        pipeline.curl = lambda method, url, *a, **kw: (urls.append(url), (401, "InvalidApiKey"))[1]
        try:
            for step in (self.director, lambda: self.clips({})):
                with self.assertRaises(pipeline.AccountError):
                    step()
        finally:
            pipeline.curl = real
            os.environ.update(env, DASHSCOPE_KEY_FILE=old_key)
        self.assertEqual(urls, [pipeline.TOKEN_PLAN_URL + "/compatible-mode/v1/chat/completions", pipeline.TOKEN_PLAN_URL + pipeline.SYNTH])


if __name__ == "__main__":
    unittest.main()
