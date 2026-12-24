#!/usr/bin/env python3
"""Offline tests for how the film worker reads the dreamer's answers (film_picks.answers).
Run: python3 -m unittest -v test_answers   (from dreamclip/worker)"""
import os, sys, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import worker  # noqa: E402


class FakeDb:
    """A film_picks table that knows only these columns; asking for another one is Postgres error 42703."""
    def __init__(self, columns=("answers", "brief"), rows=(), broken=None):
        self.columns, self.rows, self.broken, self.asked = columns, rows, broken, []

    def req(self, method, path, **kw):
        self.asked.append(path)
        if self.broken:
            return self.broken
        cols = path.split("select=")[1].split("&")[0].split(",")
        if set(cols) - set(self.columns):
            return 400, {"code": "42703", "message": "column film_picks.%s does not exist" % cols[-1]}
        return 200, [{c: r.get(c) for c in cols} for r in self.rows]


class Answers(unittest.TestCase):
    ROW = {"answers": [{"id": "askone", "q": "What did the light do?", "a": "cold"}, {"id": "bad", "a": "x"}], "brief": "The dreamer said: cold."}
    TOLD = [{"id": "askone", "q": "What did the light do?", "a": "cold"}]

    def ask(self, db, dream="d 1&x"):
        return worker.Worker(db, "", 0, 0, "test").dream_answers(dream)

    def test_reads_the_answers_and_the_directors_notes_of_the_dream(self):
        db = FakeDb(rows=[self.ROW])
        self.assertEqual(self.ask(db), (self.TOLD, "The dreamer said: cold."))
        self.assertEqual(db.asked, ["/rest/v1/film_picks?select=answers,brief&dream_id=eq.d%201%26x"])
        self.assertEqual(self.ask(FakeDb()), ([], None))
        self.assertEqual(self.ask(FakeDb(rows=[{"answers": []}])), ([], None))

    def test_a_database_without_the_columns_still_makes_films(self):
        self.assertEqual(self.ask(FakeDb(columns=("answers",), rows=[self.ROW])), (self.TOLD, None))
        self.assertEqual(self.ask(FakeDb(columns=())), ([], None))

    def test_a_failed_read_stops_before_money_is_spent(self):
        with self.assertRaises(RuntimeError):
            self.ask(FakeDb(broken=(0, "curl error 28")))


class Spot(unittest.TestCase):
    """The real place the dreamer pointed out (dream_spots): only their words, and films work without the table."""
    def ask(self, *reply):
        db = FakeDb(broken=reply)
        return worker.Worker(db, "", 0, 0, "test").dream_spot("d 1&x"), db.asked

    def test_reads_only_the_dreamers_words(self):
        spot, asked = self.ask(200, [{"name": " My *old* school ", "look": ""}])
        self.assertEqual(spot, {"name": "My old school", "look": ""})
        self.assertEqual(asked, ["/rest/v1/dream_spots?select=name,look&dream_id=eq.d%201%26x"])

    def test_no_place_no_words_or_no_table_is_no_problem(self):
        for reply in ((200, []), (200, [{"name": "", "look": ""}]), (404, {"code": "PGRST205", "message": "Could not find the table"})):
            self.assertIsNone(self.ask(*reply)[0])

    def test_a_failed_read_stops_before_money_is_spent(self):
        with self.assertRaises(RuntimeError):
            self.ask(0, "curl error 28")


if __name__ == "__main__":
    unittest.main()
