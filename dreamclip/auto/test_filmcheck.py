"""Offline tests for the finished-film check: small real videos made with ffmpeg, and fake Gemini answers. No keys, no cost."""
import copy, json, os, random, shutil, subprocess, sys, tempfile, unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import filmcheck  # noqa: E402
import pipeline  # noqa: E402

SOURCES = ("testsrc2=s=854x480:r=24", "gradients=s=854x480:r=24:speed=0.03:seed=7:c0=navy:c1=orange:c2=white:n=3", "testsrc=s=854x480:r=24")
DREAM = "I pushed a chair to the beach. Everyone came. Then the house was clean."
PLAN = {
    "title": "Chair", "look": "photoreal", "tone": "dusk", "world": "a beach", "sound": "waves",
    "fixed": [{"name": "armchair", "look": "brown leather, tall back"}],
    "stills": [{"id": "still1", "place": "beach", "shows": [], "light": "warm", "prompt": "a"},
               {"id": "still2", "place": "living room", "shows": ["armchair"], "light": "bright", "prompt": "b"},
               {"id": "still3", "place": "living room", "same_place_as": "still2", "shows": ["armchair"], "light": "cold", "prompt": "c"}],
    "coverage": [{"item": "pushing the chair", "still": "still1"}, {"item": "everyone came", "still": "still2"}, {"item": "the clean house", "still": "still3"}],
    "shots": [{"transition": "opening"}, {"transition": "cut"}, {"transition": "dissolve"}],
    "clips": [{"id": "clip%d" % i, "first_still": "still%d" % i, "last_still": None, "duration": 3, "covers_shots": [i],
               "prompt": "0-1 s: it moves. 1-3 s: it moves on."} for i in (1, 2, 3)],
}
WITNESS = {"place": "a living room with stairs", "people": "six people talk", "things": "a brown armchair is pushed over the floor", "light": "warm", "change": "nothing", "odd": ""}
VERDICT = {"moments": [{"n": 1, "there": "yes", "view": 1, "quote": "a brown armchair is pushed"}, {"n": 2, "there": "weak", "view": 2, "quote": "Six people talk", "why": "only six"},
                       {"n": 3, "there": "yes", "view": 3, "quote": "a living room"}], "against": []}


class Gemini:
    """A fake Gemini: it knows which small question it got, and counts them."""

    def __init__(self, verdict=VERDICT, same="yes", code=200, witness=WITNESS):
        self.verdict, self.same, self.code, self.witness, self.asked = verdict, same, code, witness, []

    def sound(self):
        return "0 s: waves"

    def __call__(self, method, url, headers=None, body=None, out_file=None, timeout=300):
        parts = body["contents"][0]["parts"]
        text = parts[0]["text"]
        kind = next(k for k in ("COMPARE", "WANTED", "WITNESS", "LISTEN", "JUDGE") if text.startswith(getattr(filmcheck, k)[:40]))
        self.asked.append((kind, text, [p["inlineData"]["mimeType"] for p in parts if "inlineData" in p]))
        answer = {"COMPARE": {"first": "wooden stairs on the right", "second": "x", "differences": ["no stairs", "another floor"], "same": self.same(text) if callable(self.same) else self.same},
                  "WANTED": {"why": "the dream digs it", "wanted": "yes" if "a well" in text else "no"}, "WITNESS": self.witness, "LISTEN": {"heard": self.sound()} if kind == "LISTEN" else None, "JUDGE": self.verdict}[kind]
        return self.code, json.dumps({"candidates": [{"content": {"parts": [{"text": answer if isinstance(answer, str) else json.dumps(answer)}]}}],
                                      "usageMetadata": {"promptTokenCount": 3000, "candidatesTokenCount": 300}})

    def of(self, kind):
        return [x for x in self.asked if x[0] == kind]


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-y", "-v", "error"] + list(args), check=True)


def make_clip(path, source, seconds=3, vf=None, sound="sine=frequency=400"):
    ffmpeg("-f", "lavfi", "-i", source, "-f", "lavfi", "-i", sound, "-t", str(seconds), *(["-vf", vf] if vf else []),
           "-pix_fmt", "yuv420p", "-preset", "ultrafast", path)


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
class Measure(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = tempfile.mkdtemp()
        for d in ("clips", "stills"):
            os.makedirs(os.path.join(cls.base, d))
        for i, src in enumerate(SOURCES, 1):
            make_clip(os.path.join(cls.base, "clips", "clip%d.mp4" % i), src)
            ffmpeg("-i", os.path.join(cls.base, "clips", "clip%d.mp4" % i), "-frames:v", "1", "-q:v", "2", os.path.join(cls.base, "stills", "still%d.jpg" % i))
        cls.good = pipeline.run_join(PLAN, cls.base, "good", log=lambda *a: None)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.base, ignore_errors=True)

    def setUp(self):
        self.out = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.out, True)
        for d in ("clips", "stills"):
            shutil.copytree(os.path.join(self.base, d), os.path.join(self.out, d))
        self.film = os.path.join(self.out, "film.mp4")

    def clip(self, i):
        return os.path.join(self.out, "clips", "clip%d.mp4" % i)

    def kinds(self, film=None, plan=PLAN):
        return [(p["kind"], p["clip"], p["fix"]) for p in filmcheck.measure(film or self.film, plan, self.out)["problems"]]

    def test_a_good_film_has_no_problems_and_every_clip_has_its_time(self):
        m = filmcheck.measure(self.good, PLAN, self.out)
        self.assertEqual(m["problems"], [])
        self.assertEqual([(x["start"], x["full"], x["end"]) for x in m["timeline"]], [(0, 0, 3), (3, 3, 6), (5.5, 6, 8.5)])  # 0.5 s blend
        self.assertEqual(m["cuts"], [3.0])

    def test_a_clip_frozen_by_the_join_is_joined_again_and_its_picture_is_missed(self):
        # What ffmpeg 6.0 did to the first beach party film: the second clip showed only its last frame.
        ffmpeg("-i", self.good, "-filter_complex",
               "[0:v]split=3[a][b][c];[a]trim=0:3,setpts=PTS-STARTPTS[a1];[b]trim=5.4:5.42,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=2.36[b1];"
               "[c]trim=5.4,setpts=PTS-STARTPTS[c1];[a1][b1][c1]concat=n=3:v=1:a=0,fps=24[v]", "-map", "[v]", "-map", "0:a", "-pix_fmt", "yuv420p", self.film)
        self.assertEqual(self.kinds(), [("frozen", "clip2", "join"), ("missing_picture", "clip2", "join")])

    def test_a_clip_that_is_frozen_itself_must_be_made_again(self):
        make_clip(self.clip(2), SOURCES[1], vf="trim=0:1,tpad=stop_mode=clone:stop_duration=2")
        film = pipeline.run_join(PLAN, self.out, "film", log=lambda *a: None)
        self.assertEqual(self.kinds(film), [("frozen", "clip2", "clip")])

    def test_speckles_between_two_clips_are_found(self):
        graph = pipeline.join_filter_graph([3, 3, 3], pipeline.join_transitions(PLAN)).replace("transition=fade", "transition=dissolve")
        ffmpeg("-i", self.clip(1), "-i", self.clip(2), "-i", self.clip(3), "-filter_complex", graph, "-map", "[v]", "-map", "[a]", self.film)
        self.assertEqual(self.kinds(), [("speckles", "clip3", "join")])

    def test_a_written_cut_must_come_and_no_other_jump_may(self):
        plan = copy.deepcopy(PLAN)
        plan["clips"][1]["prompt"] = "0-1.5 s: it moves. At 1.5 s, hard cut to: the park. 1.5-3 s: it moves on."
        self.assertEqual(self.kinds(self.good, plan), [("missing_cut", "clip2", "clip")])
        ffmpeg("-f", "lavfi", "-i", SOURCES[1], "-f", "lavfi", "-i", "smptehdbars=s=854x480:r=24", "-f", "lavfi", "-i", "sine", "-filter_complex",
               "[0:v]trim=0:1.6,setpts=PTS-STARTPTS[a];[1:v]trim=0:1.4,setpts=PTS-STARTPTS,hue=H=t*2[b];[a][b]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-map", "2:a",
               "-t", "3", "-pix_fmt", "yuv420p", self.clip(2))
        film = pipeline.run_join(plan, self.out, "film", log=lambda *a: None)
        self.assertEqual(self.kinds(film, plan), [])
        plan["clips"][1]["prompt"] = "0-3 s: it moves."
        self.assertEqual(self.kinds(film, plan), [("jump", "clip2", "clip")])
        plan["clips"][1]["prompt"] = "0-1.5 s: it moves. 1.5-3 s: the world below is now a small town."  # asked for in other words
        self.assertEqual(self.kinds(film, plan), [])

    def test_empty_picture_silence_length_and_format(self):
        make_clip(self.clip(2), SOURCES[1], vf="drawbox=enable='between(t,1,2)':color=black:t=fill", sound="anullsrc=r=48000:cl=stereo")
        film = pipeline.run_join(PLAN, self.out, "film", log=lambda *a: None)
        self.assertIn(("empty", "clip2", "clip"), self.kinds(film))
        make_clip(self.film, SOURCES[0], 3, sound="anullsrc=r=48000:cl=stereo")
        self.assertEqual({k for k, _, _ in self.kinds()}, {"length", "missing_picture", "silent"})
        ffmpeg("-i", self.good, "-an", "-pix_fmt", "yuv444p", self.film)
        self.assertEqual(self.kinds(), [("format", None, "join"), ("silent", None, "join")])

    def test_a_white_light_when_the_dreamer_wakes_is_fine(self):
        make_clip(self.clip(3), SOURCES[2], vf="drawbox=enable='gt(t,1.8)':color=white:t=fill")
        plan = copy.deepcopy(PLAN)
        plan["clips"][2]["prompt"] = "0-1.8 s: it moves. 1.8-3 s: the picture fades to white."
        self.assertEqual(self.kinds(pipeline.run_join(plan, self.out, "film", log=lambda *a: None), plan), [])

    def test_the_join_falls_back_when_the_joined_film_is_broken(self):
        logs, real = [], pipeline.join_filter_graph
        with mock.patch.object(pipeline, "join_filter_graph", lambda d, t: real(d, t).replace("transition=fade", "transition=dissolve")):
            film = pipeline.run_join(PLAN, self.out, "film", log=logs.append)
        self.assertTrue([x for x in logs if "speckles" in x and "falling back" in x], logs)
        self.assertEqual(self.kinds(film), [])  # plain cuts, and the times follow

    # ---------- the paid look, with fake answers ----------
    def look(self, gemini=None, film=None, cap=1.0, plan=PLAN):
        gemini, ledger, logs = gemini or Gemini(), pipeline.Ledger({}, cap), []
        with mock.patch.object(filmcheck, "RETRY_S", 0), mock.patch.object(pipeline, "curl", gemini), mock.patch.object(pipeline, "read_key", lambda *a: "k"):
            res = filmcheck.check_film(film or self.good, plan, self.out, DREAM, ledger, logs.append)
        return res, gemini, ledger, logs

    def test_nobody_who_sees_the_film_knows_the_story(self):
        res, g, ledger, _ = self.look()
        self.assertTrue(res["pass"], res["problems"])
        self.assertEqual({k: len(g.of(k)) for k in ("WITNESS", "COMPARE", "LISTEN", "JUDGE")}, {"WITNESS": 3, "COMPARE": 4, "LISTEN": 1, "JUDGE": 1})
        for kind, text, media in g.asked:
            if kind == "JUDGE":
                self.assertEqual(media, [])  # it never sees the film
                for words in (DREAM, "2. everyone came", "View 3 (6.0 to 8.5 s)", "Light: cold", "Witness: place: a living room with stairs.", "0 s: waves"):
                    self.assertIn(words, text)
            else:
                for story in ("chair", "everyone", "clean house", "photoreal", "dream"):
                    self.assertNotIn(story, text.replace("clean room", ""))
        self.assertAlmostEqual(ledger.total, 9 * (3000 * 0.30 + 300 * 2.50) / 1e6 * 7.3, delta=0.01)
        self.assertTrue(os.path.isfile(os.path.join(self.out, "film-check.jpg")))
        with open(os.path.join(self.out, "film-check.json"), encoding="utf-8") as f:
            self.assertEqual([m["there"] for m in json.load(f)["look"]["moments"]], ["yes", "weak", "yes"])

    def test_three_free_judges_and_the_middle_answer(self):
        """On the Token Plan our own model judges, three times. One judge who is too strict, or sees a ghost, changes nothing."""
        strict = {"moments": [{"n": n, "there": "no", "view": n, "quote": ""} for n in (1, 2, 3)], "popped": [{"view": 1, "what": "a lamp", "quote": "a living room with stairs"}]}
        answers, asked = [VERDICT, strict, VERDICT], []

        def chat(url, headers, messages, *args, **kw):
            asked.append(messages[0]["content"])
            return json.dumps(answers.pop(0)), {"prompt_tokens": 1000, "completion_tokens": 100}, 1.0
        with mock.patch.object(pipeline, "qwen_access", lambda: ("u", {"Authorization": "Bearer sk-sp-x"})), mock.patch.object(pipeline, "_qwen_chat", chat):
            res, g, ledger, _ = self.look()
        self.assertEqual((len(asked), len(g.of("JUDGE"))), (3, 0))
        self.assertIn("Witness: place: a living room with stairs.", asked[0])
        self.assertEqual([m["there"] for m in res["look"]["moments"]], ["yes", "weak", "yes"])
        self.assertEqual(res["problems"], [])
        self.assertLess(ledger.counted, ledger.total)  # the judges don't count toward the cap
        two = [dict(filmcheck.read_verdict(PLAN, [("clip1", 0, 3, False)], {1: "x"}, "", strict)), {"moments": [dict(m, there="yes") for m in res["look"]["moments"]], "problems": []}]
        self.assertEqual([m["there"] for m in filmcheck.middle_verdict(two)["moments"]], ["no"] * 3)  # a tie goes to the stricter one

    def test_a_line_that_nobody_heard_is_listened_to_once_more(self):
        plan = copy.deepcopy(PLAN)
        plan["clips"][1]["prompt"] = "0-3 s: the old man says: 'Cut it straight.'"
        quiet, heard = Gemini(), ["0 s: waves", "1 s: Cut it straight!"]
        quiet.sound = lambda: heard.pop(0)
        res, g, ledger, _ = self.look(quiet, plan=plan)
        self.assertEqual(len(g.of("LISTEN")), 2)
        for _, text, _ in g.of("LISTEN"):
            self.assertNotIn("straight", text)  # nobody tells the listener what to hear
        self.assertIn("0 s: waves In the part from 3.0 to 6.0 s, heard once more, louder: 1 s: Cut it straight!", res["look"]["heard"])
        self.assertIn("Cut it straight!", g.of("JUDGE")[0][1].split("What the witness heard")[1])
        clear = Gemini()
        clear.sound = lambda: "3 s: a man says, cut it straight"
        self.assertEqual(len(self.look(clear, plan=plan)[1].of("LISTEN")), 1)  # heard the first time

    def test_another_room_is_named_with_its_clip_and_the_price_of_a_new_one(self):
        res, _, _, logs = self.look(Gemini(same="no"))
        self.assertFalse(res["pass"] or res["broken"])
        self.assertEqual([(p["kind"], p["clip"], p["at"]) for p in res["problems"]],
                         [("wrong_place", "clip1", 2.85), ("wrong_place", "clip2", 5.35), ("wrong_place", "clip3", 6.08), ("wrong_place", "clip3", 8.35)])
        self.assertIn("the place is not the same as in clip2: no stairs; another floor", res["problems"][2]["what"])
        self.assertIn("wooden stairs on the right", res["problems"][2]["prompt_fix"])
        self.assertTrue([x for x in logs if "make clip3 again, 0.90 CNY" in x], logs)

    def test_a_moment_only_counts_with_a_real_quote(self):
        v = {"moments": [{"n": 1, "there": "yes", "view": 1, "quote": "a chair is pushed to the beach"}, {"n": 2, "there": "no", "quote": "", "why": "nobody"}, {"n": 3, "there": "inside"}],
             "against": [{"view": 3, "planned": "cold light", "quote": "light: warm"}, {"view": 2, "planned": "an empty room", "quote": "a big crowd"}, {"view": 9, "planned": "x", "quote": "warm"}]}
        res, _, _, logs = self.look(Gemini(v))
        self.assertEqual([m["there"] for m in res["look"]["moments"]], ["unknown", "no", "inside"])
        self.assertEqual([(p["kind"], p["clip"], p["what"]) for p in res["problems"]],
                         [("missing_moment", "clip2", "everyone came"), ("against", "clip3", "planned: cold light; seen: light: warm")])
        self.assertTrue([x for x in logs if "not sure: pushing the chair" in x], logs)

    def test_a_stranger_must_understand_the_dream(self):
        plan = dict(PLAN, strongest={"words": "the house was clean", "still": "still3", "seen": "shining empty floor"},
                    must_see=[{"words": "Everyone came", "kind": "event", "who": "everyone", "clips": ["clip2"], "how": "THE STORYBOARD'S IDEA"}, {"words": "they shouted my name", "kind": "speech", "who": "they", "clips": ["clip2"], "how": "x"}])
        v = {"moments": VERDICT["moments"] + [{"n": 4, "there": "yes", "view": 3, "quote": "a living room"}, {"n": 5, "there": "inside"}, {"n": 6, "there": "no"}],
             "popped": [{"view": 2, "what": "a sofa", "quote": "a brown armchair is pushed"}, {"view": 1, "what": "a horse", "quote": "a horse stands there"}]}
        res, g, _, logs = self.look(Gemini(v), plan=plan)
        asked = g.of("JUDGE")[0][1]
        for words in ('4. Viewer: (strongest) "the house was clean"', '5. Viewer: (event) "Everyone came"', '6. Viewer: (speech) "they shouted my name"'):
            self.assertIn(words, asked)
        self.assertNotIn("THE STORYBOARD'S IDEA", asked)  # the judge looks for the dream, not for the plan
        self.assertEqual([m["there"] for m in res["look"]["moments"]], ["yes", "weak", "yes", "yes", "weak", "no"])
        self.assertEqual([p["kind"] for p in res["problems"]], ["missing_moment", "pop"])  # the horse is not in the witness's words
        self.assertEqual((res["viewer_score"], len(res["viewer_faults"])), (5, 3))  # Everyone came (half), the shout (nothing), and the sofa from nowhere
        self.assertTrue([x for x in logs if "about 5 of 10" in x], logs)

    def test_the_judge_may_put_its_answer_into_a_list(self):
        m = {"n": 1, "there": "yes", "view": 1, "quote": "a living room"}
        for got in ({"moments": [m]}, [{"moments": [m], "popped": []}], [m]):
            self.assertEqual(filmcheck.verdict_shape(got)["moments"], [m])
        for nothing in (None, [], {}, {"moments": []}, [1, "x"], "yes"):
            self.assertIsNone(filmcheck.verdict_shape(nothing))
        self.assertIn("skipped", self.look(Gemini({"moments": []}))[0]["look"])  # no answer is not a bad film

    def test_the_viewer_score_of_a_long_list(self):
        look = lambda *there: {"look": {"moments": [{"moment": 'Viewer: (%s) "x"' % ("event" if i else "strongest"), "viewer": True, "there": t} for i, t in enumerate(there)]}}
        self.assertEqual(filmcheck.viewer_score(look(*["yes"] * 9))[0], 10)
        self.assertEqual(filmcheck.viewer_score(look(*["weak"] * 9))[0], 5)  # nine weak moments are half a film, not one point
        self.assertEqual(filmcheck.viewer_score(look("no", "yes", "yes"))[0], 5)  # the strongest sentence counts twice
        self.assertEqual(filmcheck.viewer_score(dict(look("yes"), problems=[{"kind": "jump", "clip": c, "what": "cut", "at": 1.0} for c in ("clip1", "clip2")]))[0], 9)
        self.assertEqual(filmcheck.viewer_score(look(*["no"] * 5))[0], 1)

    def test_a_view_after_a_cut_is_compared_with_the_picture_that_showed_the_thing(self):
        plan = copy.deepcopy(PLAN)
        plan["clips"][2]["prompt"] = "0-1 s: it moves. At 1 s, hard cut to: the garden with the armchair."
        both = [("clip2", 3.0, 6.0, False), ("clip3", 6.0, 7.0, False), ("clip3", 7.0, 9.0, True)]
        self.assertEqual(filmcheck.film_pairs(plan, both), [(3.08, 5.85, 1, None, "clip2"), (3.08, 6.08, 2, None, "clip2"), (7.08, 8.85, 3, None, "clip3"), (3.08, 7.08, 3, "armchair", "clip2")])
        plan["clips"][0]["prompt"] = "0-3 s: the camera moves, then the picture dissolves to a bedroom."
        self.assertEqual(filmcheck.film_pairs(plan, [("clip1", 0.0, 3.0, False)]), [(0.08, 1.47, 1, None, "clip1")])  # not its last second

    def test_an_alarm_needs_two_times_no(self):
        answers = iter(["no", "yes", "no", "yes"])  # two pairs say no; the other way round, only the first one says it again
        asked = []

        class Two:
            def ask_all(self, jobs):
                asked.append(jobs)
                return [{"same": next(answers), "first": "x"} for _ in jobs]
        got = filmcheck.compare_pairs(Two(), [("a", "b", None), ("c", "d", "armchair")])
        self.assertEqual([x["same"] for x in got], ["no", "yes"])
        self.assertEqual([p for _, p in asked[1][0][1]], ["b", "a"])
        answers = iter(["no", "yes"])
        self.assertEqual(filmcheck.compare_pairs(Two(), [("a", "b", "armchair")])[0]["same"], "unclear")
        self.assertIn("another room, floor, light", filmcheck.compare_text("armchair"))
        self.assertNotIn("another room, floor, light", filmcheck.compare_text())

    def test_the_cap_holds_for_the_highest_price_of_every_question(self):
        pic = os.path.join(self.out, "stills", "still1.jpg")
        files = [("Image 1:", pic), ("Image 2:", pic)]
        text = filmcheck.compare_text("armchair")
        price = filmcheck.Asker.highest_price(text, files, filmcheck.ASK_TOKENS)
        self.assertGreater(price, (len(text) / 4 + 2 * 1100) * 0.30 * 7.3 / 1e6 + 900 * 2.50 * 7.3 / 1e6)
        self.assertLess(price, 0.03)
        g = Gemini()
        with mock.patch.object(pipeline, "curl", g), mock.patch.object(pipeline, "read_key", lambda *a: "k"):
            asker = filmcheck.Asker(pipeline.Ledger({}, 0.10))
            got = asker.ask_all([(text, files)] * 20)
        self.assertLess(asker.cny, 0.10)
        self.assertEqual(len(g.asked), sum(1 for x in got if x))
        self.assertLess(len(g.asked), 20)
        self.assertEqual((round(asker.reserved, 9), "no budget" in asker.refused), (0, True))
        self.assertTrue(all(x[0] == "COMPARE" for x in g.asked))

    def test_an_unknown_cost_is_booked_at_its_highest_price(self):
        good = {"candidates": [{"content": {"parts": [{"text": "{}"}]}}], "usageMetadata": {"promptTokenCount": 1000, "candidatesTokenCount": 100}}
        price = filmcheck.Asker.highest_price("hello", [], 900)
        for replies, cny in (([(0, "curl error 28: timeout")], price), ([(200, "<html>")], price), ([(200, json.dumps(dict(good, usageMetadata={})))], price),
                             ([(400, "bad")], 0), ([(503, "busy"), (503, "busy")], 0), ([(503, "busy"), (200, json.dumps(good))], filmcheck.Asker.cost(1000, 100))):
            left, state = list(replies), {}
            with mock.patch.object(pipeline, "curl", lambda *a, **k: left.pop(0)), mock.patch.object(pipeline, "read_key", lambda *a: "k"), mock.patch.object(filmcheck, "RETRY_S", 0):
                with self.assertRaises(KeyboardInterrupt), filmcheck.Asker(pipeline.Ledger(state, 1.0), log=lambda *a: None) as asker:
                    asker.ask("hello")
                    raise KeyboardInterrupt  # the bill is written also when the program is stopped
            self.assertEqual(left, [])
            self.assertAlmostEqual(asker.cny, cny)
            self.assertEqual(sum(x["cny"] for x in state["spent"]), max(0.01, round(cny, 2)) if cny else 0)

    def test_a_quote_may_be_shortened_but_not_made_up(self):
        words = "people: An older man in his 50s stands yelling and pointing forward, he seems to push it forward. [00:01] \u4eca\u665a \u529e \u6d3e\u5bf9\u3002"
        for q in ("an older man... stands yelling and pointing", "pushing it forward", "\u4eca\u665a\u529e\u6d3e\u5bf9\uff01", "Older man"):
            self.assertTrue(filmcheck.is_quote(q, words), q)
        for q in ("", "...", "a young man", "an older man... leaves the house", "pushing", None):
            self.assertFalse(filmcheck.is_quote(q, words), q)

    def test_a_look_never_stops_a_film(self):
        for g, cap, reason in ((Gemini(code=503), 1.0, "HTTP 503"), (Gemini("sorry"), 1.0, "unusable"), (Gemini(), 0.1, "no budget")):
            res, _, _, logs = self.look(g, cap=cap)
            self.assertTrue(res["pass"])
            self.assertIn(reason, res["look"]["skipped"])
            self.assertTrue([x for x in logs if "nobody looked" in x])

    def test_a_broken_film_is_not_sent_to_the_paid_look(self):
        ffmpeg("-i", self.good, "-an", self.film)
        res, g, ledger, _ = self.look(film=self.film)
        self.assertEqual((g.asked, ledger.total, res["broken"]), ([], 0, True))

    # ---------- the pictures before the video ----------
    def test_pictures_are_compared_two_by_two_and_a_wrong_one_is_sent_back(self):
        plan = copy.deepcopy(PLAN)
        plan["fixed"] += [{"name": "beach house", "look": "two floors, white walls"}, {"name": "Kai", "look": "a man with short hair"}]
        plan["stills"][0]["shows"] = ["beach house", "Kai"]
        plan["stills"][1]["shows"] = ["armchair", "beach house", "Kai"]
        self.assertEqual(filmcheck.picture_pairs(plan), [("still1", "still2", "beach house"), ("still2", "still3", None)])
        g, ledger = Gemini(same=lambda text: "no" if "beach house" in text else "yes"), pipeline.Ledger({}, 1.0)
        with mock.patch.object(pipeline, "curl", g), mock.patch.object(pipeline, "read_key", lambda *a: "k"):
            wrong = filmcheck.compare_stills(plan, self.out, ledger, log=lambda *a: None)
            self.assertEqual(filmcheck.compare_stills(plan, self.out, pipeline.Ledger({}, 0.02), log=lambda *a: None), {})
        self.assertEqual(list(wrong), ["still2"])
        self.assertEqual(len(ledger.state["spent"]), 1)
        fine = {"pass": True, "stills": [{"id": "still%d" % i, "pass": True, "score": 5, "same_place": None, "changed": [], "issues": [], "prompt_fix": "", "repair": "redraw"} for i in (1, 2, 3)]}
        x = filmcheck.add_pairs(copy.deepcopy(fine), wrong)
        self.assertEqual((x["pass"], [s["pass"] for s in x["stills"]]), (False, [True, False, True]))
        self.assertEqual((x["stills"][1]["repair"], x["stills"][1]["changed"], x["stills"][1]["score"]), ("edit", ["beach house"], 3))
        self.assertIn("Beach house must be the very same one as in the earlier picture: wooden stairs", x["stills"][1]["prompt_fix"])
        x = filmcheck.add_pairs(copy.deepcopy(fine), {"still3": [{"other": "still2", "thing": None, "what": "no stairs", "first": "stairs"}]})
        self.assertEqual((x["stills"][2]["repair"], x["stills"][2]["same_place"]), ("redraw", False))


@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "needs ffmpeg")
class OneShotFilm(unittest.TestCase):
    """One video through all the pictures: no cut, no picture that melts into another one, nobody who fades in."""
    PLAN = dict(PLAN, one_shot=True, clips=[dict(c, link="walk on") for c in PLAN["clips"]])
    MOVE = "gradients=s=854x480:r=24:speed=0.05:seed=7:c0=navy:c1=orange:c2=white:n=3"

    def setUp(self):
        self.out = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.out, True)
        for d in ("clips", "stills"):
            os.makedirs(os.path.join(self.out, d))

    def kinds(self, *args):
        film = os.path.join(self.out, "clips", "film.mp4")
        ffmpeg(*args, "-pix_fmt", "yuv420p", "-preset", "ultrafast", film)
        for i, t in enumerate((0, 3, 6), 1):
            ffmpeg("-ss", str(t), "-i", film, "-frames:v", "1", "-q:v", "2", os.path.join(self.out, "stills", "still%d.jpg" % i))
        joined = pipeline.run_join(self.PLAN, self.out, "one", log=lambda *a: None)
        res = filmcheck.measure(joined, self.PLAN, self.out)
        self.assertEqual([x["id"] for x in res["timeline"]], ["clip1", "clip2", "clip3"])
        return [(p["kind"], p["clip"]) for p in res["problems"]]

    def test_a_film_that_only_moves_has_no_problem(self):
        self.assertEqual(self.kinds("-f", "lavfi", "-i", self.MOVE, "-f", "lavfi", "-i", "sine=frequency=400", "-t", "9"), [])

    def test_a_cut_is_found(self):
        self.assertIn(("jump", "clip2"), self.kinds("-f", "lavfi", "-t", "4", "-i", self.MOVE, "-f", "lavfi", "-t", "5", "-i", "testsrc2=s=854x480:r=24", "-f", "lavfi", "-t", "9", "-i", "sine=frequency=400",
                                                    "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]", "-map", "[v]", "-map", "2:a"))

    def test_a_cut_in_the_middle_of_a_movement_is_found(self):
        """The view turns fast, and in the middle of the turn another place of the same colours stands there."""
        side, high = filmcheck.SMALL_W, filmcheck.SMALL_H

        def place(seed, x):  # blocks of 4 pixels in quiet colours; x moves the view to the side
            grey = lambda u, v: 70 + random.Random(u * 1000 + v * 10 + seed).randrange(97)
            return [grey((i + x) // 4, y // 4) for y in range(high) for i in range(side) for _ in range(3)]
        turn = [place(1, 2 * k) for k in range(24)]
        self.assertEqual(filmcheck.jumps(turn), [])
        cut = turn[:12] + [place(2, 2 * k) for k in range(12, 24)]
        d = [filmcheck.difference(a, b) for a, b in zip(cut, cut[1:])]
        self.assertLess(d[11], filmcheck.JUMP_TIMES * filmcheck.median(d))  # the movement hides it
        self.assertEqual(filmcheck.jumps(cut), [0.5])

    def test_somebody_who_fades_in_is_found(self):
        night = self.MOVE.replace("0.05", "0.02").replace("orange", "maroon").replace("white", "green")
        found = self.kinds("-f", "lavfi", "-t", "9", "-i", night, "-f", "lavfi", "-t", "9", "-i", "color=c=white:s=220x400:r=24", "-f", "lavfi", "-t", "9", "-i", "sine=frequency=400",
                           "-filter_complex", "[1:v]format=yuva420p,fade=t=in:st=4:d=1.2:alpha=1[g];[0:v][g]overlay=300:60[v]", "-map", "[v]", "-map", "2:a")
        self.assertIn(("melt", "clip2"), found)

    def test_a_van_that_stands_there_from_one_frame_to_the_next_is_found(self):
        van = ("-f", "lavfi", "-t", "9", "-i", self.MOVE, "-f", "lavfi", "-t", "9", "-i", "color=c=white:s=240x160:r=24", "-f", "lavfi", "-t", "9", "-i", "sine=frequency=400")
        found = self.kinds(*van, "-filter_complex", "[0:v][1:v]overlay=300:200:enable='gte(t,4)'[v]", "-map", "[v]", "-map", "2:a")
        self.assertIn(("pop", "clip2"), found)
        found = self.kinds(*van, "-filter_complex", "[0:v][1:v]overlay='min(300,-260+(t-3)*200)':200[v]", "-map", "[v]", "-map", "2:a")  # it drives in
        self.assertNotIn("pop", [k for k, _ in found])

    def test_a_view_that_flees_backwards_is_found(self):
        zoom = lambda z: ("-f", "lavfi", "-t", "9", "-i", "testsrc=s=1708x960:r=24", "-f", "lavfi", "-t", "9", "-i", "sine=frequency=400",
                          "-filter_complex", "[0:v]trim=end_frame=1,loop=loop=216:size=1,setpts=N/24/TB,zoompan=z='%s':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=854x480:fps=24[v]" % z, "-map", "[v]", "-map", "1:a", "-t", "9")
        plan, res = copy.deepcopy(self.PLAN), []
        for z, prompt in (("max(1,3-0.012*on)", "0-3 s: the men chase the dreamer."), ("max(1,3-0.012*on)", "0-3 s: the view looks at the sea."), ("min(3,1+0.012*on)", "0-3 s: the men chase the dreamer.")):
            film = os.path.join(self.out, "zoom.mp4")
            ffmpeg(*zoom(z), "-pix_fmt", "yuv420p", "-preset", "ultrafast", film)
            for c in plan["clips"]:
                c["prompt"] = prompt
            m = filmcheck.measure(film, plan, self.out)
            res.append((any(p["kind"] == "backwards" for p in m["problems"]), any(p["kind"] == "backwards" for p in m["hints"])))
        self.assertEqual(res, [(True, False), (False, True), (False, False)])  # nobody flees like that; at the sea it is only a hint

    def test_closing_the_eyes_is_not_a_cut(self):
        found = self.kinds("-f", "lavfi", "-t", "4", "-i", self.MOVE, "-f", "lavfi", "-t", "0.3", "-i", "color=c=black:s=854x480:r=24", "-f", "lavfi", "-t", "4.7", "-i", "testsrc2=s=854x480:r=24", "-f", "lavfi", "-t", "9", "-i", "sine=frequency=400",
                           "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]", "-map", "[v]", "-map", "3:a")
        self.assertNotIn("jump", [k for k, _ in found])


class Plain(unittest.TestCase):
    def test_ground_is_not_a_thing_that_must_stay_the_same(self):
        # A hole dug into a slope made "another slope": three false alarms, each with a new paid picture.
        ground = lambda name: filmcheck.is_ground({"name": name})
        self.assertTrue(all(map(ground, ("steep dusty slope", "alley with bins", "the snowy street, at night", "back garden"))))
        self.assertFalse(any(map(ground, ("beach house, outside", "street lamp", "garden chair", "fence posts in the sand"))))
        plan = {"fixed": [{"name": "steep dusty slope", "look": "dry earth"}, {"name": "shovel", "look": "steel"}],
                "stills": [{"id": "still1", "shows": ["steep dusty slope", "shovel"]}, {"id": "still2", "shows": ["steep dusty slope", "shovel"]}]}
        self.assertEqual(filmcheck.picture_pairs(plan), [("still1", "still2", "shovel")])

    def test_every_view_is_looked_at_from_its_start_to_its_end(self):
        times = [{"id": "clip%d" % i, "start": 4.0 * i, "full": 4.0 * i, "end": 4.0 * i + 4} for i in range(5)]
        got = filmcheck.views(times, [5.5, 8.0, 14.0], 19.9)
        self.assertEqual([v[1:] for v in got], [(0, 4, False), (4, 5.5, False), (5.5, 8, True), (8, 12, False), (12, 14, False), (14, 16, True), (16, 19.9, False)])
        self.assertEqual(filmcheck.view_times(4, 5.5), [4.08, 5.35])
        self.assertEqual(filmcheck.view_times(16, 20), [16.08, 17.96, 19.85])
        self.assertEqual(filmcheck.view_times(1, 1.4), [1.17])

    def test_a_film_with_the_same_clips_is_looked_at_once(self):
        state = {"clip_tasks": {"clip1": {"task_id": "t1"}}, "film_check": {"look": {"moments": []}, "tasks": {"clip1": "t1"}}}
        self.assertTrue(filmcheck.looked_at(state))
        state["clip_tasks"]["clip1"]["task_id"] = "t2"
        self.assertIsNone(filmcheck.looked_at(state))
        self.assertIsNone(filmcheck.looked_at({"film_check": {"look": {"skipped": "HTTP 503"}, "tasks": {}}}))

    def test_only_broken_clips_are_made_again_by_themselves_and_only_once(self):
        state = {"film_check": {"problems": [
            {"kind": "frozen", "clip": "clip2", "fix": "clip"}, {"kind": "frozen", "clip": "clip1", "fix": "join"},
            {"kind": "changed", "clip": "clip3", "fix": "clip", "prompt_fix": "The chair is brown."}, {"kind": "silent", "clip": None, "fix": "clip"}]}}
        self.assertEqual(filmcheck.broken_clips(state), ["clip2"])
        self.assertIn("never stands still", filmcheck.correction(state, "clip2"))
        self.assertEqual(filmcheck.correction(state, "clip3"), "The chair is brown.")
        state["clip_redone"] = [{"clip": "clip2"}]
        self.assertEqual(filmcheck.broken_clips(state), [])

    def test_one_clip_can_be_made_again_with_its_correction(self):
        with tempfile.TemporaryDirectory() as out:
            os.makedirs(os.path.join(out, "clips"))
            path = os.path.join(out, "clips", "clip2.mp4")
            with open(path, "wb") as f:
                f.write(b"old")
            plan = copy.deepcopy(PLAN)
            state = {"clip_tasks": {"clip1": {"task_id": "a"}, "clip2": {"task_id": "b"}}, "clip_results": {"clip1": {}, "clip2": {}}, "film_check": {}}
            pipeline.redo_clip(plan, out, state, "clip2", "Keep the\nstairs.", log=lambda *a: None)
            self.assertEqual((list(state["clip_tasks"]), list(state["clip_results"])), (["clip1"], ["clip1"]))
            self.assertEqual(os.listdir(os.path.join(out, "clips")), ["clip2-try1.mp4"])
            self.assertIn("This must be right: Keep the stairs.", pipeline.clip_text(plan, plan["clips"][1]))
            self.assertNotIn("This must be right", pipeline.clip_text(plan, plan["clips"][0]))
            self.assertNotIn("film_check", state)
            with self.assertRaises(pipeline.PipelineError):
                pipeline.redo_clip(plan, out, state, "clip9")


if __name__ == "__main__":
    unittest.main()
