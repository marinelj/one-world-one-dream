"""Offline tests for the finished-film check: small real videos made with ffmpeg, and fake Gemini answers. No keys, no cost."""
import copy, json, os, shutil, subprocess, sys, tempfile, unittest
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
ANSWER = {
    "clips": [{"id": "clip1", "seen": "a beach", "problems": []}, {"id": "clip2", "seen": "a room", "problems": []}, {"id": "clip3", "seen": "a room", "problems": []}],
    "moments": [{"n": 1, "there": "yes", "at": 0.5}, {"n": 2, "there": "weak", "at": 4, "why": "only six people"}, {"n": 3, "there": "yes", "at": 7}],
    "forgotten": [], "scores": {"story": 4, "places": 5, "people_and_things": 5, "movement": 4, "feeling": 4}, "summary": "It is good.",
}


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
    def look(self, answer=ANSWER, code=200, film=None, cap=1.0, plan=PLAN):
        sent = []

        def curl(method, url, headers=None, body=None, out_file=None, timeout=300):
            sent.append(body)
            return code, json.dumps({"candidates": [{"content": {"parts": [{"text": json.dumps(answer) if isinstance(answer, dict) else answer}]}}],
                                     "usageMetadata": {"promptTokenCount": 26000, "candidatesTokenCount": 1500}})
        ledger, logs = pipeline.Ledger({}, cap), []
        with mock.patch.object(pipeline, "curl", curl), mock.patch.object(pipeline, "read_key", lambda *a: "k"):
            res = filmcheck.check_film(film or self.good, plan, self.out, DREAM, ledger, logs.append)
        return res, sent, ledger, logs

    def test_the_look_gets_the_dream_the_storyboard_the_frames_and_the_sound(self):
        res, sent, ledger, _ = self.look()
        self.assertTrue(res["pass"])
        parts = sent[0]["contents"][0]["parts"]
        for words in (DREAM, "- armchair: brown leather, tall back", "clip3, 6.0 to 8.5 s of the film", "(the same place as in clip2: compare them)",
                      "Light: cold", "2. everyone came (planned in clip2)"):
            self.assertIn(words, parts[0]["text"])
        labels = [p["text"] for p in parts[1:] if "text" in p]
        self.assertEqual({x.split(",")[0] for x in labels[:-1]}, {"clip1", "clip2", "clip3"})
        kinds = [p["inlineData"]["mimeType"] for p in parts if "inlineData" in p]
        self.assertEqual((kinds[-1], set(kinds[:-1])), ("audio/wav", {"image/jpeg"}))
        self.assertAlmostEqual(ledger.total, (26000 * 0.30 + 1500 * 2.50) / 1e6 * 7.3, delta=0.01)
        self.assertTrue(os.path.isfile(os.path.join(self.out, "film-check.jpg")))
        with open(os.path.join(self.out, "film-check.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["look"]["moments"][1]["there"], "weak")

    def test_wrong_rooms_and_missing_moments_are_named_with_their_clip_and_price(self):
        a = copy.deepcopy(ANSWER)
        a["clips"][2]["problems"] = [{"kind": "wrong_place", "at": 7.2, "what": "the stairs are gone", "fix": "Keep the stairs."},
                                     {"kind": "taste", "at": 7, "what": "a bit slow"}, {"kind": "changed", "at": 99, "what": "the chair is blue"}]
        a["moments"][1] = {"n": 2, "there": "no", "why": "nobody is there"}
        res, _, _, logs = self.look(a)
        self.assertFalse(res["pass"])
        self.assertFalse(res["broken"])
        self.assertEqual([(p["kind"], p["clip"], p["at"]) for p in res["problems"]], [("wrong_place", "clip3", 7.2), ("changed", "clip3", 8.5), ("missing_moment", "clip2", 3.0)])
        self.assertEqual(res["problems"][0]["prompt_fix"], "Keep the stairs.")
        self.assertTrue([x for x in logs if "make clip3 again, 0.90 CNY" in x], logs)

    def test_a_look_never_stops_a_film(self):
        for kw, reason in (({"code": 503}, "HTTP 503"), ({"answer": "sorry"}, "unusable answer"), ({"cap": 0.2}, "no budget")):
            res, sent, ledger, logs = self.look(**kw)
            self.assertTrue(res["pass"], kw)
            self.assertIn(reason, res["look"]["skipped"])
            self.assertTrue([x for x in logs if "nobody looked" in x])
        self.assertEqual(self.look({})[0]["look"]["scores"]["story"], 3)  # an empty answer is not praise

    def test_a_broken_film_is_not_sent_to_the_paid_look(self):
        ffmpeg("-i", self.good, "-an", self.film)
        res, sent, ledger, _ = self.look(film=self.film)
        self.assertEqual((sent, ledger.total, res["broken"]), ([], 0, True))


class Plain(unittest.TestCase):
    def test_every_view_is_looked_at_and_never_too_many_frames(self):
        times = [{"id": "clip%d" % i, "start": 4.0 * i, "full": 4.0 * i, "end": 4.0 * i + 4} for i in range(5)]
        got = filmcheck.frame_times(times, [5.5, 14.0], 20.0)
        self.assertLessEqual(len(got), filmcheck.MAX_FRAMES)
        self.assertEqual(got, sorted(got, key=lambda x: x[1]))
        for a, b in ((0, 4), (4, 5.5), (5.5, 8), (8, 12), (12, 14), (14, 16), (16, 20)):
            mine = [t for _, t in got if a < t < b]
            self.assertGreaterEqual(len(mine), 2)
            self.assertLess(mine[0] - a, 0.2)
            self.assertLess(b - mine[-1], 0.2)

    def test_a_film_with_the_same_clips_is_looked_at_once(self):
        state = {"clip_tasks": {"clip1": {"task_id": "t1"}}, "film_check": {"look": {"scores": {"story": 4}}, "tasks": {"clip1": "t1"}}}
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
