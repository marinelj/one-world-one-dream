#!/usr/bin/env python3
"""Offline tests for how the film worker reads the dreamer's answers (film_picks.answers).
Run: python3 -m unittest -v test_answers   (from dreamclip/worker)"""
import os, sys, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import worker  # noqa: E402


class FakeDb:
    def __init__(self, code, rows):
        self.code, self.rows, self.paths = code, rows, []

    def req(self, method, path, **kw):
        self.paths.append(path)
        return self.code, self.rows


class Answers(unittest.TestCase):
    def ask(self, code, rows, dream="d 1&x"):
        db = FakeDb(code, rows)
        got = worker.Worker(db, "", 0, 0, "test").dream_answers(dream)
        self.assertEqual(db.paths, ["/rest/v1/film_picks?select=answers&dream_id=eq.d%201%26x"])
        return got

    def test_reads_and_cleans_the_answers_of_the_dream(self):
        self.assertEqual(self.ask(200, [{"answers": [{"id": "feel", "q": "Q?", "a": "cold"}, {"id": "bad", "a": "x"}]}]),
                         [{"id": "feel", "q": "Q?", "a": "cold"}])
        self.assertEqual(self.ask(200, []), [])
        self.assertEqual(self.ask(200, [{"answers": []}]), [])

    def test_a_database_without_the_answers_still_makes_films(self):
        self.assertEqual(self.ask(400, {"code": "42703", "message": "column film_picks.answers does not exist"}), [])

    def test_a_failed_read_stops_before_money_is_spent(self):
        with self.assertRaises(RuntimeError):
            self.ask(0, "curl error 28")


if __name__ == "__main__":
    unittest.main()
