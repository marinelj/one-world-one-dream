#!/usr/bin/env python3
"""Offline tests for worker.py: which key may be used, whose dreams are filmed, and what happens when Credits run out.
A small stand-in for Supabase, no network, no AI. Run: python3 -m unittest -v test_worker   (from dreamclip/worker)"""
import contextlib, io, os, shutil, tempfile, unittest
from unittest import mock

import worker

ME, OTHER = "11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"
FILM = "33333333-3333-4333-8333-333333333333"


class FakeSupabase:
    url = "http://127.0.0.1:1"

    def __init__(self, owner=ME):
        self.owner, self.film, self.job, self.notes = owner, {"status": "queued", "tries": 0}, {}, []

    def get(self, table, query):
        return {"film_settings": [{"films_open": True}], "dreams": [{"user_id": self.owner}]}.get(table, [])

    def req(self, method, path, body=None, **kw):
        return 200, []  # this dreamer answered no questions

    def patch(self, table, query, values):
        if table == "dream_films":
            self.film.update(values)
        elif table == "film_jobs":
            self.job.update(values)
        elif table == "film_settings":
            self.notes.append(values["worker_note"])
        return [values]

    def insert(self, table, rows):
        pass

    def list_folders(self):
        return []

    def rpc(self, fn, args):
        if self.film["status"] != "queued":
            return []
        self.film.update(status="running", tries=self.film["tries"] + 1)
        return [{"film_id": FILM, "dream_id": "d1", "tries": self.film["tries"], "dream_text": "I could fly.", "phase": "stills"}]


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)

    def run_once(self, sb, only=None, error=None):
        w = worker.Worker(sb, self.dir, 11.5, 40, "test", only_dreamer=only)
        ai = mock.Mock(side_effect=error or RuntimeError("no AI in this test"))
        with mock.patch.object(worker.pipeline, "run", ai), contextlib.redirect_stdout(io.StringIO()) as out:
            w.loop(once=True)
        return ai, out.getvalue()


class WhoseDreams(Base):
    def test_another_dreamers_film_goes_back_in_line_and_nothing_is_sent(self):
        sb = FakeSupabase(owner=OTHER)
        ai, out = self.run_once(sb, only=ME)
        ai.assert_not_called()
        self.assertEqual((sb.film["status"], sb.film["tries"]), ("queued", 0))
        self.assertIn("another dreamer's", sb.notes[-1])
        self.assertNotIn(OTHER, out)

    def test_my_film_is_made(self):
        ai, _ = self.run_once(FakeSupabase(), only=ME)
        ai.assert_called_once()

    def test_without_the_option_everyones_films_are_made(self):
        ai, _ = self.run_once(FakeSupabase(owner=OTHER))
        ai.assert_called_once()


class CreditsRunOut(Base):
    def test_the_film_waits_and_keeps_its_tries(self):
        sb = FakeSupabase()
        self.run_once(sb, error=worker.pipeline.AccountError("insufficient_quota"))
        self.assertEqual((sb.film["status"], sb.film["tries"]), ("queued", 0))
        self.assertIsNone(sb.job["locked_until"])
        self.assertIn("Credits", sb.notes[-1])

    def test_any_other_error_still_fails_the_film(self):
        sb = FakeSupabase()
        self.run_once(sb, error=worker.pipeline.PipelineError("bad storyboard"))
        self.assertEqual((sb.film["status"], sb.film["tries"]), ("failed", 1))


class WhichKey(Base):
    def start(self, key, *options):
        for name, text in (("ms", key), ("gem", "g")):
            with open(os.path.join(self.dir, name), "w") as f:
                f.write(text)
        env = {"SUPABASE_URL": "http://127.0.0.1:1", "SUPABASE_SECRET_KEY": "x", "DASHSCOPE_KEY_FILE": os.path.join(self.dir, "ms"),
               "GEMINI_KEY_FILE": os.path.join(self.dir, "gem")}
        with mock.patch.dict(os.environ, env), mock.patch.object(worker.Worker, "loop", autospec=True) as loop, \
                mock.patch.object(worker.signal, "signal"), mock.patch("shutil.which", return_value="/usr/bin/ffmpeg"), \
                contextlib.redirect_stdout(io.StringIO()):
            worker.main(["--env", os.path.join(self.dir, "none"), "--live", "--work", self.dir] + list(options))
        self.made = loop.call_args[0][0] if loop.called else None
        return loop.called

    def test_normal_key_needs_nothing_more(self):
        self.assertTrue(self.start("sk-normal"))

    def test_token_plan_key_needs_both_options(self):
        for options in ((), ("--allow-token-plan",), ("--only-dreamer", ME)):
            with self.assertRaises(SystemExit, msg=options):
                self.start("sk-sp-x", *options)
        self.assertTrue(self.start("sk-sp-x", "--allow-token-plan", "--only-dreamer", ME))

    def test_owner_is_the_one_account_in_the_database(self):
        for rows, ok in (([{"user_id": ME}], True), ([], False), ([{"user_id": ME}, {"user_id": OTHER}], False)):
            with mock.patch.object(worker.Supabase, "get", return_value=rows):
                if ok:
                    self.start("sk-sp-x", "--allow-token-plan", "--only-dreamer", "owner")
                    self.assertEqual((self.made.only_dreamer, self.made.plan_credits), (ME, True))
                else:
                    with self.assertRaises(SystemExit):
                        self.start("sk-sp-x", "--allow-token-plan", "--only-dreamer", "owner")

    def test_only_dreamer_must_be_an_account_id(self):
        with self.assertRaises(SystemExit):
            self.start("sk-sp-x", "--allow-token-plan", "--only-dreamer", "me")


if __name__ == "__main__":
    unittest.main()
