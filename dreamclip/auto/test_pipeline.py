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
    "world": "a dark pine forest at night, wet slate rooftops, quiet bedroom at dawn",
    "sound": "wind through pine needles and rapid breathing",
    "coverage": [
        {"item": "faceless pursuer in dark pine forest", "still": "still1"},
        {"item": "flying above wet town rooftops", "still": "still2"},
        {"item": "waking in quiet bedroom at dawn", "still": "still3"},
    ],
    "shots": [
        {"start": 0, "end": 7, "from_dream": "Alguien sin cara me perseguía por un bosque.", "picture": "dark pine forest chase", "camera": "over shoulder POV", "sound": "wind", "transition": "opening"},
        {"start": 7, "end": 13, "from_dream": "Luego, descubrí que podía volar.", "picture": "rising over town roofs", "camera": "gliding POV", "sound": "rushing air", "transition": "match cut"},
        {"start": 13, "end": 20, "from_dream": "Me desperté.", "picture": "quiet bedroom ceiling at dawn", "camera": "steady POV", "sound": "quiet room", "transition": "cut"},
    ],
    "stills": [
        {"id": "a", "prompt": "First-person over-the-shoulder POV in a dark pine forest at night, blurred faceless pursuer silhouette among pine trunks behind, moonlight fog, photoreal, no hands in frame, no text, no logos."},
        {"id": "b", "prompt": "First-person eye-level POV gliding high above wet town rooftops at night, pine forest edge below and distant streetlamps, photoreal, no hands or body parts in frame, no text, no logos."},
        {"id": "c", "prompt": "First-person eye-level POV lying in a quiet everyday bedroom at pale blue dawn light, rumpled white cotton sheet edge and window curtain, photoreal, no floating hands, no text, no logos."},
    ],
    "clips": [
        {"id": "1", "first_still": "a", "last_still": "b", "duration": 8, "covers_shots": [1], "prompt": "0-4 s: sprinting through dark pine trees looking back over shoulder, 4-6 s: lifting off the forest floor toward the town roofs."},
        {"id": "2", "first_still": "b", "last_still": None, "duration": 8, "covers_shots": [2], "prompt": "0-4 s: soaring smoothly above wet slate rooftops in cool night wind, 4-7 s: banking gently toward a lit bedroom window."},
        {"id": "3", "first_still": "c", "last_still": "b", "duration": 8, "covers_shots": [3], "prompt": "0-4 s: blinking awake in the quiet dawn bedroom as curtains stir, 4-7 s: breathing slows in calm morning stillness."},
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
    },
    "issues": [],
    "rewrite_instructions": "",
}

DEFAULT_VISION_PASS = {
    "pass": True,
    "stills": [
        {"id": "still1", "pass": True, "score": 5, "issues": [], "prompt_fix": ""},
        {"id": "still2", "pass": True, "score": 5, "issues": [], "prompt_fix": ""},
        {"id": "still3", "pass": True, "score": 5, "issues": [], "prompt_fix": ""},
    ],
}


class Fake(http.server.BaseHTTPRequestHandler):
    log = []
    qwen_reject_json_mode = False
    clip_file = None
    fail_tasks = set()
    qwen_replies = []
    critic_replies = []
    vision_replies = []
    refusals = []  # (code, body) answers for the next Alibaba POSTs, before any normal answer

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
            assert self.headers["Authorization"] == "Bearer sk-fake-ms"
            sys_msg = ((body.get("messages") or [{}])[0].get("content") or "")
            is_critic = "[STORYBOARD_QUALITY_CRITIC]" in sys_msg
            if Fake.qwen_reject_json_mode and "response_format" in body and not is_critic:
                Fake.log.append(("qwen-400", None))
                return self._send(400, {"code": "InvalidParameter", "message": "response_format not supported"})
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
    global pipeline
    import importlib
    import pipeline  # noqa: F401  (imported after the env is set, so the fake URLs are used)
    importlib.reload(pipeline)


def tearDownModule():
    SERVER.shutdown()
    SERVER.server_close()
    shutil.rmtree(TMP, ignore_errors=True)


def quiet(*a):
    pass


class Normalize(unittest.TestCase):
    def test_repairs_durations_ids_and_last_frames(self):
        p = pipeline.normalize(json.loads(json.dumps(GOOD_PLAN)))
        self.assertEqual([c["duration"] for c in p["clips"]], [6, 7, 7])
        self.assertEqual(sum(c["duration"] for c in p["clips"]), 20)
        self.assertEqual([s["id"] for s in p["stills"]], ["still1", "still2", "still3"])
        self.assertEqual(p["clips"][0]["last_still"], "still2")
        self.assertIsNone(p["clips"][1]["last_still"])
        self.assertIsNone(p["clips"][2]["last_still"])  # the last clip never gets a last frame
        self.assertTrue(p["clips"][0]["prompt"].startswith("The video starts on this exact frame"))

    def test_rejects_missing_stills(self):
        bad = dict(GOOD_PLAN, stills=GOOD_PLAN["stills"][:2])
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
        Fake.qwen_reject_json_mode = False
        Fake.fail_tasks = set()
        Fake.qwen_replies = []
        Fake.critic_replies = []
        Fake.vision_replies = []
        self.root = tempfile.mkdtemp(dir=TMP)

    def kinds(self):
        return [k for k, _ in Fake.log]

    def test_full_run_then_rerun_pays_nothing_twice(self):
        st = pipeline.run(DREAM, "t", self.root, 7.8, log=quiet)
        self.assertEqual(self.kinds().count("qwen"), 1)
        self.assertEqual(self.kinds().count("qwen-critic"), 1)
        self.assertEqual(self.kinds().count("banana"), 3)
        self.assertEqual(self.kinds().count("vision-critic"), 1)
        self.assertEqual(self.kinds().count("clip"), 3)
        q = [b for k, b in Fake.log if k == "qwen"][0]
        self.assertEqual(q["model"], "qwen4-max")
        self.assertIs(q["enable_thinking"], False)
        bananas = [b for k, b in Fake.log if k == "banana"]
        self.assertEqual(len(bananas[0]["input"]), 1)          # still 1: text only
        self.assertEqual(bananas[1]["input"][1]["type"], "image")  # still 2: still 1 as style reference
        clips = [b for k, b in Fake.log if k == "clip"]
        self.assertEqual([[m["type"] for m in c["input"]["media"]] for c in clips],
                         [["first_frame", "last_frame"], ["first_frame"], ["first_frame"]])
        self.assertEqual(sum(c["parameters"]["duration"] for c in clips), 20)
        self.assertTrue(all(c["parameters"]["resolution"] == "480P" and c["model"] == "happywan" for c in clips))
        self.assertIn("Look: photoreal", clips[0]["input"]["prompt"])
        self.assertAlmostEqual(st["total_cny"], 0.02 + 0.07 + 3 * 0.48 + 6.0, delta=0.15)
        self.assertLessEqual(st["total_cny"], 7.8)
        if Fake.clip_file:
            self.assertTrue(st.get("film") and os.path.isfile(st["film"]))
        n = len(Fake.log)
        pipeline.run(DREAM, "t", self.root, 7.8, log=quiet)
        self.assertEqual([k for k, _ in Fake.log[n:]], [])  # second run: no paid call at all

    def test_cap_too_low_stops_before_any_call(self):
        with self.assertRaises(pipeline.CapError):
            pipeline.run(DREAM, "low", self.root, 7.0, log=quiet)
        self.assertEqual(Fake.log, [])

    def test_json_mode_refused_falls_back(self):
        Fake.qwen_reject_json_mode = True
        pipeline.run(DREAM, "fb", self.root, 7.8, log=quiet, steps=("director",))
        self.assertEqual(self.kinds(), ["qwen-400", "qwen", "qwen-critic"])
        self.assertNotIn("response_format", Fake.log[1][1])

    def test_director_gets_place_and_rules(self):
        pipeline.run(DREAM, "place", self.root, 7.8, log=quiet, steps=("director",), place="Havana, Cuba")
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
            pipeline.run(DREAM, "retry", self.root, 7.8, log=quiet)
        self.assertEqual(self.kinds().count("clip"), 3)
        n = len(Fake.log)
        with self.assertRaises(pipeline.PipelineError):    # a plain re-run never makes a clip again
            pipeline.run(DREAM, "retry", self.root, 7.8, log=quiet)
        self.assertEqual([k for k, _ in Fake.log[n:]], [])
        st = pipeline.run(DREAM, "retry", self.root, 7.8, log=quiet, retry_failed=True)
        self.assertEqual([k for k, _ in Fake.log[n:]], ["clip"])  # only the failed clip, once
        self.assertEqual(sorted(r["status"] for r in st["clip_results"].values()), ["SUCCEEDED"] * 3)
        self.assertEqual(len(st["clip_failures"]), 1)
        self.assertLessEqual(st["total_cny"], 7.8)

    def test_director_gets_style_and_people(self):
        st = pipeline.run(DREAM, "opts", self.root, 7.8, log=quiet, steps=("director",), place="Havana, Cuba",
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
        pipeline.run(DREAM, "magic", self.root, 7.8, log=quiet, style="candlelit_magic", people="mixed")
        stills = [b["input"][0]["text"] for k, b in Fake.log if k == "banana"]
        self.assertEqual(len(stills), 3)
        self.assertTrue(all("Art style of the whole picture: Warm atmospheric fantasy cinema look:" in t for t in stills))
        self.assertTrue(all("NEVER put people into wizard robes or cloaks" in t for t in stills))
        clips = [b["input"]["prompt"] for k, b in Fake.log if k == "clip"]
        self.assertTrue(all("Film style (every frame): Warm atmospheric fantasy cinema look:" in c for c in clips))

    def test_unknown_option_is_refused_before_any_call(self):
        for kw in ({"style": "a_famous_game"}, {"people": "martians"}):
            with self.assertRaises(pipeline.PipelineError):
                pipeline.run(DREAM, "bad", self.root, 7.8, log=quiet, **kw)
        self.assertEqual(Fake.log, [])

    def test_a_film_keeps_its_choices(self):
        pipeline.run(DREAM, "keep", self.root, 7.8, log=quiet, steps=("director",), style="watercolor_anime")
        with self.assertRaises(pipeline.PipelineError):
            pipeline.run(DREAM, "keep", self.root, 7.8, log=quiet, steps=("stills",), style="mind_bending")
        n = len(Fake.log)
        pipeline.run(DREAM, "keep", self.root, 7.8, log=quiet, steps=("director",), style="watercolor_anime")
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
        pipeline.run(DREAM, "base", self.root, 7.8, log=quiet)
        base_q, base_stills, base_clips = self.bodies()
        for key, cid in self.PICKS.items():
            Fake.log.clear()
            st = pipeline.run(DREAM, "c-" + key, self.root, 7.8, log=quiet, choices={key: cid})
            q, stills, clips = self.bodies()
            director = pipeline.choice_text(key, cid)
            still = pipeline.choice_text(key, cid, still=True)
            self.assertIn(director, q, key + ": the director is told")
            self.assertNotIn(director, base_q)
            self.assertEqual(len(stills), 3)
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
        st = pipeline.run(DREAM, "tone", self.root, 7.8, log=quiet, choices={"tone": "sunny"})  # the fake director says eerie
        self.assertEqual(st["plan"]["tone"], "sunny")
        _, _, clips = self.bodies()
        self.assertTrue(all("Mood (sunny): Bright and warm" in c["input"]["prompt"] for c in clips))

    def test_recurring_is_retired_and_last_clip_never_loops(self):
        st = pipeline.run(DREAM, "noloop", self.root, 7.8, log=quiet, choices={"recurring": "recurring"})
        self.assertNotIn("recurring", st["choices"] or {})
        _, _, clips = self.bodies()
        media = clips[2]["input"]["media"]
        self.assertEqual([m["type"] for m in media], ["first_frame"])
        self.assertNotIn("ends exactly on the last frame", clips[2]["input"]["prompt"])

    def test_age_gender_job_and_place_never_force_hands_or_buildings_into_stills(self):
        pipeline.run(DREAM, "nohands", self.root, 7.8, log=quiet, steps=("director", "stills"),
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
        ]))
        self.assertIsNone(p["clips"][0]["last_still"])
        self.assertIsNone(p["clips"][1]["last_still"])
        self.assertIsNone(p["clips"][2]["last_still"])
        self.assertNotIn("ends exactly on the last frame", p["clips"][0]["prompt"])
        self.assertNotIn("ends exactly on the last frame", p["clips"][1]["prompt"])

    def test_people_now_reach_every_still_and_clip(self):
        pipeline.run(DREAM, "ppl", self.root, 7.8, log=quiet, people="south_asia")
        _, stills, clips = self.bodies()
        self.assertTrue(all("People: everyone the dream does not describe otherwise looks like South Asian people" in t for t in stills))
        self.assertTrue(all("looks like South Asian people" in c["input"]["prompt"] for c in clips))

    def test_all_choices_together_and_auto(self):
        st = pipeline.run(DREAM, "all", self.root, 7.8, log=quiet, choices=dict(self.PICKS, job="auto"))
        q, stills, clips = self.bodies()
        self.assertIn("The dreamer's choices (rule 9c)", q)
        self.assertNotIn("job", st["choices"])  # auto is dropped
        self.assertLessEqual(st["total_cny"], 7.8)
        self.assertTrue(pipeline.director_message(DREAM, None, None, None, {}).startswith("Dream:"))

    def test_unknown_choice_is_refused_before_any_call(self):
        for ch in ({"colour": "red"}, {"tone": "happy"}, {"age": "100"}):
            with self.assertRaises(pipeline.PipelineError):
                pipeline.run(DREAM, "badc", self.root, 7.8, log=quiet, choices=ch)
        self.assertEqual(Fake.log, [])

    def test_a_film_keeps_its_other_choices(self):
        pipeline.run(DREAM, "keepc", self.root, 7.8, log=quiet, steps=("director",), choices={"tone": "dusk"})
        with self.assertRaises(pipeline.PipelineError):
            pipeline.run(DREAM, "keepc", self.root, 7.8, log=quiet, steps=("stills",), choices={"tone": "eerie"})

    def test_other_dream_in_same_folder_is_refused(self):
        pipeline.run(DREAM, "same", self.root, 7.8, log=quiet, steps=("director",))
        with self.assertRaises(pipeline.PipelineError):
            pipeline.run("another dream", "same", self.root, 7.8, log=quiet, steps=("director",))

    def test_reference_image_only_used_on_continuous_scenes(self):
        pipeline.run(DREAM, "refcheck", self.root, 7.8, log=quiet, steps=("director", "stills"))
        bananas = [b for k, b in Fake.log if k == "banana"]
        # GOOD_PLAN: clip1.last_still == "still2" (continuous) -> still2 gets still1 ref;
        # clip2.last_still is None (scene jump) -> still3 gets text only (no cross-scene character bleed).
        self.assertEqual(len(bananas[0]["input"]), 1)
        self.assertEqual(len(bananas[1]["input"]), 2)
        self.assertEqual(len(bananas[2]["input"]), 1)
        self.assertNotIn("and people as the reference image", bananas[1]["input"][0]["text"])
        self.assertIn("Only keep a person or place from the reference image if this prompt explicitly describes them",
                      bananas[1]["input"][0]["text"])

    def test_parse_json_ignores_trailing_text_with_braces(self):
        obj = pipeline.parse_json('Here is the plan: {"title": "Test", "n": 1} (extra note {ignored})')
        self.assertEqual(obj, {"title": "Test", "n": 1})

    def test_director_rules_cover_hybrid_spaces_and_visible_staging(self):
        self.assertIn("4a. Surreal and hybrid spaces:", pipeline.DIRECTOR_SYSTEM)
        self.assertIn("11a. Stage what matters inside the still:", pipeline.DIRECTOR_SYSTEM)

    def test_only_director_respects_low_cap(self):
        st = pipeline.run(DREAM, "dironly", self.root, 0.30, log=quiet, steps=("director",))
        self.assertEqual(self.kinds(), ["qwen", "qwen-critic"])
        self.assertLessEqual(st["total_cny"], 0.30)

    def test_coverage_checklist_and_consistent_still_look(self):
        self.assertIn("2a. Coverage check:", pipeline.DIRECTOR_SYSTEM)
        self.assertIn('"coverage":[', pipeline.DIRECTOR_SYSTEM)
        p = pipeline.normalize(dict(GOOD_PLAN, coverage=[{"item": "boyfriend in adjacent seat", "still": "still1"}]))
        self.assertEqual(p["coverage"], [{"item": "boyfriend in adjacent seat", "still": "still1"}])
        for i in range(3):
            txt = pipeline.still_text(p, i, with_ref=False)
            self.assertIn("Consistent visual look across all scenes: photoreal", txt)

    def test_clip_prompts_are_motion_first_without_negative_body_words(self):
        p = pipeline.normalize(dict(GOOD_PLAN))
        hdr = pipeline.clip_header(p)
        self.assertNotIn("legs and feet", hdr)
        ct = pipeline.clip_text(p, p["clips"][0], hdr)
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
        ]))
        trs = pipeline.join_transitions(p)
        self.assertEqual(trs, [("fade", 0.05), ("dissolve", 0.35)])
        fg = pipeline.join_filter_graph([7.0, 6.0, 7.0], trs)
        self.assertIn("[v0][v1]xfade=transition=fade:duration=0.050:offset=6.950[vx1]", fg)
        self.assertIn("[vx1][v2]xfade=transition=dissolve:duration=0.350:offset=12.600[v]", fg)
        self.assertIn("[a0][a1]acrossfade=d=0.050:c1=tri:c2=tri[ax1]", fg)
        self.assertIn("[ax1][a2]acrossfade=d=0.350:c1=tri:c2=tri[a]", fg)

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
            st = pipeline.run(DREAM, "sse", self.root, 0.30, log=quiet, steps=("director",))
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

        # S2: coverage item missing from assigned still prompt, plus still3 left uncovered
        bad_s2 = json.loads(json.dumps(clean_plan))
        bad_s2["dream_language"] = "English"
        bad_s2["coverage"] = [
            {"item": "beachfront mansion living room", "still": "still1"},
            {"item": "park benches at dusk", "still": "still2"},
            {"item": "spotless marble kitchen", "still": "still2"},
        ]
        iss_s2 = pipeline.audit_storyboard(bad_s2, beach_dream)
        self.assertTrue(any("S2: coverage assigns 'beachfront mansion living room' to still1" in x for x in iss_s2), iss_s2)
        self.assertTrue(any("S2: coverage leaves still3" in x for x in iss_s2), iss_s2)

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

        # S4 & S5: orphan 'ends on last frame', mid-clip 'Hard cut to', and 'Dreamer adds' meta-commentary in shots
        bad_s45 = json.loads(json.dumps(clean_plan))
        bad_s45["clips"][1]["last_still"] = None
        bad_s45["clips"][1]["prompt"] = (
            "The video starts on this exact frame and it ends exactly on the last frame: "
            "0-3 s: shouting inside the party, 3-6 s: Hard cut to walking on the dark beach."
        )
        bad_s45["shots"][0]["from_dream"] = "Note: Dreamer adds that they woke up thirsty."
        iss_s45 = pipeline.audit_storyboard(bad_s45, DREAM)
        self.assertTrue(any("S4: clip2 has last_still=null" in x for x in iss_s45), iss_s45)
        self.assertTrue(any("S4: clip2 prompt contains a mid-clip scene cut" in x for x in iss_s45), iss_s45)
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

    def test_gate2_visual_critic_selectively_redraws_only_failed_still_without_ref_bleed(self):
        Fake.vision_replies = [
            {
                "pass": False,
                "stills": [
                    {"id": "still1", "pass": True, "score": 5, "issues": [], "prompt_fix": ""},
                    {"id": "still2", "pass": False, "score": 2,
                     "issues": ["disembodied hoodie hands with earphone wire at bottom edge"],
                     "prompt_fix": "Remove all hands, sleeves and wires; clean unobstructed eye-level gliding POV."},
                    {"id": "still3", "pass": True, "score": 5, "issues": [], "prompt_fix": ""},
                ],
            },
            DEFAULT_VISION_PASS,
        ]
        st = pipeline.run(DREAM, "gate2", self.root, 9.5, log=quiet, steps=("director", "stills"),
                          people="east_asia", choices={"age": "35_44", "gender": "man", "job": "tech"})
        bananas = [b for k, b in Fake.log if k == "banana"]
        self.assertEqual(len(bananas), 4, "3 initial stills + 1 selective redraw of still2 only")
        self.assertEqual(self.kinds().count("vision-critic"), 2)
        # Initial still2 had still1 reference image (len == 2); redrawn still2 detached ref image (len == 1) and added fix!
        self.assertEqual(len(bananas[1]["input"]), 2)
        self.assertEqual(len(bananas[3]["input"]), 1)
        self.assertIn("Visual quality fix (must correct from previous draft): Remove all hands", bananas[3]["input"][0]["text"])
        self.assertTrue(os.path.isfile(os.path.join(self.root, "gate2", "stills", "still2-try1.jpg")))
        self.assertEqual(st["stills_no_ref"], ["still2"])

        # Gate 3 public-safe storyboard summary check: includes scenes + quality scores, zero private profile fields
        summary = pipeline.storyboard_summary(st["plan"], st)
        self.assertEqual(len(summary["scenes"]), 3)
        self.assertEqual(summary["stills_redrawn"], 1)
        self.assertEqual(summary["visual_score"], 5.0)
        dumped = json.dumps(summary)
        for private_word in ("35_44", "east_asia", "tech", "gender"):
            self.assertNotIn(private_word, dumped)

    def test_dreamer_revision_note_reaches_director_and_critic(self):
        note = "Keep Act 3 living room 100% spotless and show a modern beachfront mansion."
        st = pipeline.run(DREAM, "noted", self.root, 9.5, log=quiet, steps=("director",), note=note)
        q_user = [b for k, b in Fake.log if k == "qwen"][0]["messages"][1]["content"]
        c_user = [b for k, b in Fake.log if k == "qwen-critic"][0]["messages"][1]["content"]
        self.assertIn("Dreamer's revision note", q_user)
        self.assertIn(note, q_user)
        self.assertIn(note, c_user)
        self.assertEqual(st["note"], note)


BUSY = (429, {"code": "Throttling", "message": "Requests rate limit exceeded"})
USED_UP = (429, {"code": "insufficient_quota", "message": "Your token-plan quota has been exhausted."})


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

    def test_clips_already_made_are_kept_when_credits_run_out(self):
        state = {}
        Fake.refusals = [USED_UP]
        with self.assertRaises(pipeline.AccountError):
            self.clips(state)
        self.assertEqual(state["clip_tasks"], {})
        Fake.refusals = [BUSY]
        self.clips(state)
        self.assertEqual(len([1 for k, _ in Fake.log if k == "clip"]), 3)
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

