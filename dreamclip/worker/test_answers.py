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

class Photo(unittest.TestCase):
    """The dreamer's own photo of the place: fetched for the drawing, and deleted when no dream has it any more."""
    ROW = [{"user_id": "u-1", "photo": True}]

    def fetch(self, *reply, there=True):
        db = FakeDb(broken=reply)
        db.download = lambda path, dest, bucket: db.asked.append((bucket, path, dest)) or there
        return worker.Worker(db, "", 0, 0, "test").place_photo("d1", "/work/place-photo.jpg"), db.asked[1:]

    def test_it_is_fetched_from_the_private_bucket(self):
        self.assertEqual(self.fetch(200, self.ROW), ("/work/place-photo.jpg", [("place-photos", "u-1/d1.jpg", "/work/place-photo.jpg")]))

    def test_no_photo_or_a_database_that_does_not_know_photos_is_no_problem(self):
        for reply in ((200, []), (200, [{"user_id": "u-1", "photo": False}]), (404, {"code": "PGRST205"}), (400, {"code": "42703", "message": "column does not exist"})):
            self.assertEqual(self.fetch(*reply), (None, []))

    def test_a_photo_that_can_not_be_loaded_stops_the_film_before_money_is_spent(self):
        with self.assertRaises(RuntimeError):
            self.fetch(200, self.ROW, there=False)
        with self.assertRaises(RuntimeError):
            self.fetch(500, "down")

    def test_photos_without_a_dream_are_removed_but_never_one_that_was_just_added(self):
        now, before = worker.now_iso(), "2026-01-01T00:00:00.000Z"
        files = {"": [{"name": "u-1", "id": None}], "u-1": [{"name": n, "id": "x", "updated_at": at} for n, at in (("kept.jpg", before), ("gone.jpg", before), ("new.jpg", now))]}
        removed = []

        class Db:
            url = "http://test"
            list_folders = staticmethod(lambda bucket, prefix="": files[prefix])
            get = staticmethod(lambda table, query: [{"dream_id": "kept"}])
            remove = staticmethod(lambda paths, bucket: removed.append((bucket, paths)))
        worker.Worker(Db, "", 0, 0, "test").sweep_photos()
        self.assertEqual(removed, [("place-photos", ["u-1/gone.jpg"])])


if __name__ == "__main__":
    unittest.main()
