#!/usr/bin/env python3
"""OneDream film worker: makes the dream films that people ask for on the website.

It takes the oldest film in line from Supabase (claim_dream_film), runs the dream-clip pipeline
(../auto/pipeline.py: Qwen4-Max director, Nano Banana 3 stills, HappyWan clips, ffmpeg join), uploads the film and
its poster to the private `films` bucket and marks the film done. The website shows it from there.

  python3 worker.py                               status only: settings, films in line, costs. Calls no AI.
  python3 worker.py --fake --once                 test: a fake film made with ffmpeg (local Supabase only, no AI)
  python3 worker.py --live --daily-cap-cny 40     the real worker (paid AI calls, about 9 CNY per film)
  python3 worker.py --live --once --only-dreamer ACCOUNT --dream DREAM [--confirm | --redraw "note"]
                                                  one step of one film of one's own, also while films are closed for
                                                  visitors: first the 5 pictures, then --confirm makes the video

Safety
  * Paid calls happen only with --live, and only while film_settings.films_open is true in the database, or for the
    one dream named with --dream, or for the films of --only-dreamer. While films are closed those go step by step: the
    storyboard, then the owner's yes to the price of the pictures, then the yes to the video (20261223150000_own_films.sql).
  * --max-cny (default 11.5, plus 3.2 for each redraw): the pipeline stops before any step that could take one film over it.
  * --daily-cap-cny (default 40): no new film starts while the last 24 hours' costs + --max-cny would pass it.
  * Every cost is written to the cost_ledger table as soon as the step ends.
  * A film that is tried again never pays twice for a finished step (the pipeline's state.json in --work).

Config (never in git)
  ~/.config/onedream/worker.env     SUPABASE_URL=https://xxxx.supabase.co and SUPABASE_SECRET_KEY=sb_secret_...
  ~/.config/onedream/dashscope-key  a Model Studio key (Beijing). A normal key (sk-...) is pay-as-you-go. A Token Plan
                                    key (sk-sp-...) needs --allow-token-plan --only-dreamer <account id>: see README.md.
  ~/.config/gemini/key              Gemini API key (Nano Banana 3), already used by the pipeline.
Python 3.9+ and ffmpeg. Standard library only.
"""
import datetime, json, os, re, shutil, signal, socket, subprocess, sys, tempfile, time, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "auto"))
import filmcheck  # noqa: E402
import pipeline  # noqa: E402

BUCKET = "films"
PHOTO_BUCKET = "place-photos"
STEPS = ("director", "stills", "clips", "join")
FILM_ID = re.compile(r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$")
DB_MARK = "database.txt"  # in each work folder: the Supabase address its film belongs to
REDRAW_CNY = 3.2          # one more storyboard and 5 more pictures, on top of --max-cny
VIDEO_CNY = pipeline.SECONDS * pipeline.VIDEO_CNY_PER_S + pipeline.FILM_CHECK_CNY  # kept free for the video while pictures are drawn
DEFAULT_ENV = "~/.config/onedream/worker.env"
DEFAULT_MS_KEY = "~/.config/onedream/dashscope-key"


def now_iso(delta_s=0):
    t = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=delta_s)
    return t.strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def log(msg):
    print("%s %s" % (time.strftime("%Y-%m-%d %H:%M:%S"), msg), flush=True)


def arg(argv, name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


def read_env_file(path):
    vals = {}
    path = os.path.expanduser(path)
    if os.path.isfile(path):
        with open(path) as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    vals[k.strip()] = v.strip().strip('"').strip("'")
    return vals


class Gone(Exception):
    """The film (or its dream) was deleted while it was being made."""


# ---------- Supabase over HTTPS (curl, keys only in private temp files) ----------
class Supabase:
    def __init__(self, url, key):
        self.url, self.key = url.rstrip("/"), key

    def headers(self, extra=None):
        h = {"apikey": self.key}
        if self.key.startswith("eyJ"):  # legacy JWT keys also go in Authorization; new sb_secret_ keys must not
            h["Authorization"] = "Bearer " + self.key
        h.update(extra or {})
        return h

    def req(self, method, path, body=None, file=None, headers=None, timeout=120):
        with tempfile.TemporaryDirectory() as td:
            os.chmod(td, 0o700)
            hp = os.path.join(td, "h")
            with open(hp, "w") as f:
                f.write("".join("%s: %s\n" % kv for kv in self.headers(headers).items()))
            args = ["curl", "-sS", "-m", str(timeout), "-X", method, "-H", "@" + hp, "-w", "\n%{http_code}"]
            if body is not None:
                bp = os.path.join(td, "b")
                with open(bp, "w") as f:
                    f.write(json.dumps(body))
                args += ["-H", "Content-Type: application/json", "--data-binary", "@" + bp]
            elif file:
                args += ["--data-binary", "@" + file]
            args.append(self.url + path)
            r = subprocess.run(args, capture_output=True, text=True)
        if r.returncode != 0:
            return 0, "curl error %s: %s" % (r.returncode, r.stderr.strip()[:300])
        text, _, code = r.stdout.rpartition("\n")
        try:
            return int(code or 0), json.loads(text) if text.strip() else None
        except ValueError:
            return int(code or 0), text

    def ok(self, method, path, body=None, **kw):
        code, data = self.req(method, path, body, **kw)
        if not 200 <= code < 300:
            raise RuntimeError("Supabase %s %s: HTTP %s %s" % (method, path.split("?")[0], code, str(data)[:300]))
        return data

    def rpc(self, fn, args):
        return self.ok("POST", "/rest/v1/rpc/" + fn, args)

    def get(self, table, query):
        return self.ok("GET", "/rest/v1/%s?%s" % (table, query))

    def patch(self, table, query, values):
        return self.ok("PATCH", "/rest/v1/%s?%s" % (table, query), values, headers={"Prefer": "return=representation"})

    def insert(self, table, rows):
        return self.ok("POST", "/rest/v1/" + table, rows, headers={"Prefer": "return=minimal"})

    def upload(self, path, file, ctype, cache="max-age=31536000"):
        return self.ok("POST", "/storage/v1/object/%s/%s" % (BUCKET, path), file=file,
                       headers={"Content-Type": ctype, "x-upsert": "true", "Cache-Control": cache}, timeout=600)

    def download(self, path, dest, bucket=BUCKET):
        with tempfile.TemporaryDirectory() as td:
            os.chmod(td, 0o700)
            hp = os.path.join(td, "h")
            with open(hp, "w") as f:
                f.write("".join("%s: %s\n" % kv for kv in self.headers().items()))
            r = subprocess.run(["curl", "-sS", "-m", "180", "-L", "-H", "@" + hp, "-o", dest, "-w", "%{http_code}",
                                "%s/storage/v1/object/%s/%s" % (self.url, bucket, path)], capture_output=True, text=True)
        return r.returncode == 0 and r.stdout.strip() == "200" and os.path.isfile(dest)

    def list_folders(self, bucket=BUCKET, prefix=""):
        return self.ok("POST", "/storage/v1/object/list/" + bucket, {"prefix": prefix, "limit": 1000, "offset": 0}) or []

    def remove(self, paths, bucket=BUCKET):
        return self.ok("DELETE", "/storage/v1/object/" + bucket, {"prefixes": paths})


# ---------- fake AI steps for tests (ffmpeg only, no network, no keys) ----------
FAKE_PLAN = {
    "title": "A test film", "tone": "dusk", "look": "test pattern", "world": "", "sound": "a tone",
    "turn": {"what": "the forest is empty", "before": "still1", "after": "still4"},
    "coverage": [{"item": "forest chase", "still": "still1"}, {"item": "rooftop flight", "still": "still2"}, {"item": "waking", "still": "still5"}],
    "shots": [{"start": 4 * i, "end": 4 * i + 4, "from_dream": "act %d" % (i + 1), "picture": picture, "camera": "", "sound": "",
               "transition": "opening" if i == 0 else "dissolve" if i == 4 else "cut"}
              for i, picture in enumerate(("opening scene", "rising action", "turning point", "the same place, changed", "ending twist"))],
    "stills": [{"id": "still%d" % (i + 1), "place": place, "size": size, "job": color, "light": color + " light", "prompt": color}
               for i, (color, place, size) in enumerate((("red", "forest", "wide"), ("green", "sky", "medium"), ("blue", "roof", "close"),
                                                         ("violet", "forest", "wide"), ("gold", "bedroom", "medium")))],
    "clips": [{"id": "clip%d" % (i + 1), "last_still": "still2" if i == 0 else None, "duration": 4, "covers_shots": [i + 1],
               "prompt": "0-4 s: beat %d" % (i + 1), "link": "walk on to the next place" if i < 4 else ""} for i in range(5)],
}
FAKE_CNY = {"director": 0.1, "still": 0.5, "clip_per_s": 0.3}


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-y", "-v", "error"] + list(args), check=True, capture_output=True)


def install_fakes():
    def title(dream, *a, **kw):
        return "Test film: " + " ".join(dream.split()[:4])[:60]

    def director(dream, out, ledger, log=print, place=None, style=None, people=None, choices=None, note=None, reviews_out=None, answers=None, brief=None, spot=None, **kw):
        plan = pipeline.normalize(dict(json.loads(json.dumps(FAKE_PLAN)), felt=[
            {"answer": x["id"], "still": "still4", "feeling": "quiet dread", "see": "an empty forest", "hear": ""} for x in answers or []]))
        plan["title"] = title(dream)
        plan["place"], plan["style"], plan["people"] = place, style, people
        # what the real director would be told (tests read it in director-message.txt)
        with open(os.path.join(out, "director-message.txt"), "w", encoding="utf-8") as f:
            f.write(pipeline.director_message(dream, place, style, people, choices, note=note, answers=answers, brief=brief, spot=spot))
        if isinstance(reviews_out, list):
            reviews_out.append({"round": 1, "pass": True, "stage": "critic", "min_score": 5, "avg_score": 5.0, "issues": []})
        ledger.add("director", FAKE_CNY["director"], {"fake": True})
        return plan

    def stills(plan, out, ledger, state, save, log=print, **kw):
        os.makedirs(os.path.join(out, "stills"), exist_ok=True)
        done = state.setdefault("stills_done", {})
        for s, color in zip(plan["stills"], ("0x8a2a2a", "0x2a8a4a", "0x2a4a8a", "0x5a2a8a", "0x8a7a2a")):
            p = os.path.join(out, "stills", s["id"] + ".jpg")
            if s["id"] in done and os.path.isfile(p):
                continue
            ffmpeg("-f", "lavfi", "-i", "color=c=%s:s=1920x1080" % color, "-frames:v", "1", p)
            for suffix in ("-web.jpg", "-1920.jpg"):
                stale = os.path.join(out, "stills", s["id"] + suffix)
                if os.path.isfile(stale):
                    os.remove(stale)
            ledger.add("still " + s["id"], FAKE_CNY["still"], {"fake": True})
            done[s["id"]] = os.path.relpath(p, out)
            save()
        state["stills_critic_done"] = True
        state["stills_reviews"] = [{"round": 1, "pass": True, "stills": [{"id": s["id"], "pass": True, "score": 5, "issues": []} for s in plan["stills"]]}]
        save()

    def clips(plan, out, ledger, state, save, log=print, retry_failed=False, **kw):
        os.makedirs(os.path.join(out, "clips"), exist_ok=True)
        tasks, results = state.setdefault("clip_tasks", {}), state.setdefault("clip_results", {})
        for c in pipeline.video_clips(plan):
            if results.get(c["id"], {}).get("status") == "SUCCEEDED":
                continue
            f = os.path.join(out, "clips", c["id"] + ".mp4")
            ffmpeg("-f", "lavfi", "-i", "testsrc2=size=854x480:rate=24:duration=%d" % c["duration"],
                   "-f", "lavfi", "-i", "sine=frequency=330:duration=%d" % c["duration"], "-shortest",
                   "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", f)
            tasks[c["id"]] = {"task_id": "fake-" + c["id"], "duration": c["duration"]}
            results[c["id"]] = {"status": "SUCCEEDED", "file": os.path.relpath(f, out)}
            ledger.add("clip " + c["id"], c["duration"] * FAKE_CNY["clip_per_s"], {"fake": True})
            save()

    def photo(path, ledger, log=print):
        return ["a test mark from a photo of %d bytes" % os.path.getsize(path)]

    pipeline.run_director, pipeline.public_title, pipeline.run_stills, pipeline.run_clips, pipeline.photo_marks = director, title, stills, clips, photo


# ---------- the worker ----------
class Worker:
    def __init__(self, sb, work, max_cny, daily_cap, name, fake=False, only_dreamer=None, plan_credits=False):
        self.sb, self.work, self.max_cny, self.daily_cap, self.name, self.fake = sb, work, max_cny, daily_cap, name, fake
        self.only_dreamer = only_dreamer  # an account id: other people's dreams are never sent to an AI
        self.plan_credits = plan_credits  # the director and the video use a plan's Credits, only the pictures cost money
        self.last_sweep = 0.0
        self.last_seen, self.last_note = 0.0, None

    def settings(self):
        rows = self.sb.get("film_settings", "select=*&id=eq.true")
        if not rows:
            raise RuntimeError("film_settings has no row. Run supabase/migrations/20261213000000_dream_films.sql.")
        return rows[0]

    def seen(self, note):
        """Check in (shown on /setup). At most every 2 minutes unless the note changes: each check-in reaches every open page."""
        if note == self.last_note and time.time() - self.last_seen < 120:
            return
        self.last_seen, self.last_note = time.time(), note
        self.sb.patch("film_settings", "id=eq.true", {"worker_seen_at": now_iso(), "worker_note": note[:200]})

    def spent_24h(self):
        rows = self.sb.get("cost_ledger", "select=cny&created_at=gte." + now_iso(-86400))
        return round(sum(float(r["cny"]) for r in rows or []), 2)

    def queue(self):
        rows = self.sb.get("dream_films", "select=status&status=in.(queued,running,review)") or []
        return (sum(1 for r in rows if r["status"] == "queued"),
                sum(1 for r in rows if r["status"] == "running"),
                sum(1 for r in rows if r["status"] == "review"))

    def release_own_locks(self):
        """After a restart, films this worker was making go back in line at once (their steps are kept on disk)."""
        rows = self.sb.patch("film_jobs", "worker=eq.%s&locked_until=gt.%s" % (self.name, now_iso()), {"locked_until": now_iso(-1)})
        if rows:
            log("released %d film(s) this worker was making before it stopped" % len(rows))

    def claim(self, films_open=True):
        args = {"p_worker": self.name, "p_lock_minutes": 60}
        try:
            rows = self.sb.rpc("claim_dream_film", dict(args, p_only=self.only_dreamer) if self.only_dreamer else args)
        except RuntimeError as e:
            if "PGRST202" not in str(e):
                raise
            if not films_open:  # this database can't stop after the storyboard yet
                self.seen("films are closed (20261223150000_own_films.sql has not run)")
                return None
            rows = self.sb.rpc("claim_dream_film", args)
        return rows[0] if rows else None

    def put_back(self, job, why):
        """Back in line as if it was never taken: no try is lost, and finished steps stay on disk."""
        fid = job["film_id"]
        try:
            self.sb.patch("dream_films", "id=eq." + fid, {"status": "queued", "step": None, "tries": max(0, (job.get("tries") or 1) - 1)})
            self.sb.patch("film_jobs", "film_id=eq." + fid, {"locked_until": None, "error": why[:1000] if why else None})
        except Exception as e:  # noqa: BLE001  (its lock runs out by itself, and then it is in line again)
            log("could not put the film back in line now: %s" % e)

    def may_film(self, job):
        """With only_dreamer set, a film is made only if the dream belongs to that account."""
        if not self.only_dreamer:
            return True
        rows = self.sb.get("dreams", "select=user_id&id=eq." + urllib.parse.quote(str(job["dream_id"]), safe=""))
        return bool(rows) and rows[0].get("user_id") == self.only_dreamer

    def take_own_film(self, dream_id, confirm=False, redraw=None, style="auto", people="auto", choices=None):
        """The film of one named dream of only_dreamer, taken like claim_dream_film does. It follows the website's rules
        (pictures first, the dreamer's yes, 2 redraws) but needs no open films and no dream credit."""
        q = urllib.parse.quote(str(dream_id), safe="")
        rows = self.sb.get("dreams", "select=id,user_id,text,lang,city,country,tone&id=eq." + q)
        if not self.only_dreamer or not rows or rows[0].get("user_id") != self.only_dreamer:
            sys.exit("Dream %s is not a dream of this account." % dream_id)
        dream = rows[0]
        films = self.sb.get("dream_films", "select=id,status,tries,style&dream_id=eq." + q)
        if not films:
            if confirm or redraw is not None:
                sys.exit("This dream has no pictures yet: run it without --confirm or --redraw first.")
            films = self.sb.ok("POST", "/rest/v1/dream_films", {"dream_id": dream["id"], "user_id": self.only_dreamer, "style": style},
                               headers={"Prefer": "return=representation"})
            self.sb.insert("film_jobs", {"film_id": films[0]["id"], "people": people, "choices": choices or {}, "phase": "stills"})
        film, fid = films[0], films[0]["id"]
        job = self.sb.get("film_jobs", "select=people,choices,phase,redraws,note,plan,locked_until&film_id=eq." + fid)[0]
        tries, changes = film.get("tries") or 0, {}
        # A film whose worker stopped may be taken again once its lock has run out (never while another run may be paying).
        lock = job.pop("locked_until", None)
        left_behind = film["status"] == "running" and (not lock or lock[:19] < now_iso()[:19])
        if film["status"] == "review":
            if confirm:
                changes = {"phase": "stills" if job.get("phase") == "storyboard" else "clips"}
            elif redraw is not None:
                if (job.get("redraws") or 0) >= 2:
                    sys.exit("Both redraws are used: add --confirm to make the video.")
                changes = {"phase": "stills", "redraws": (job.get("redraws") or 0) + 1, "note": redraw.strip()[:400] or None, "plan": None}
            else:
                sys.exit("The pictures are waiting for the dreamer: add --confirm or --redraw \"what to change\".")
            tries = 0
        elif confirm or redraw is not None or not (film["status"] in ("queued", "failed") or left_behind):
            sys.exit("This film is %s: nothing to do." % film["status"])
        job.update(changes)
        self.sb.patch("film_jobs", "film_id=eq." + fid, dict(changes, worker=self.name[:80], locked_until=now_iso(3600), error=None))
        self.set_film(fid, dict({"storyboard": None} if "plan" in changes else {}, status="running", step=None, tries=min(tries + 1, 10)))
        return dict(job, film_id=fid, dream_id=dream["id"], tries=tries + 1, dream_text=dream["text"], style=film.get("style"),
                    **{k: dream.get(k) for k in ("lang", "city", "country", "tone")})

    def film_own(self, dream_id, **options):
        spent = self.spent_24h()
        if spent + self.max_cny > self.daily_cap:
            sys.exit("Daily cap: %.2f CNY in the last 24 h + %.2f for a film > %.2f." % (spent, self.max_cny, self.daily_cap))
        self.make_film(self.take_own_film(dream_id, **options))

    def dream_answers(self, dream_id):
        """What the dreamer answered on the film card, and the notes the director made while it asked (film_picks, only
        their own dream's). A film is made without them when there are none, or when the database does not have the
        columns yet."""
        missing = ""
        for cols, sql in (("answers,brief", "20261223120000_film_questions.sql"), ("answers", "20261223090000_film_answers.sql")):
            code, rows = self.sb.req("GET", "/rest/v1/film_picks?select=%s&dream_id=eq.%s" % (cols, urllib.parse.quote(str(dream_id), safe="")))
            if code == 200:
                row = rows[0] if rows else {}
                return pipeline.clean_answers(row.get("answers")), row.get("brief") or None
            if not (code == 400 and "42703" in json.dumps(rows)):
                raise RuntimeError("Supabase film_picks: HTTP %s %s" % (code, str(rows)[:300]))
            missing = sql
        log("the dreamer's answers are not in this database yet (%s)" % missing)
        return [], None

    def dream_spot(self, dream_id):
        """The real place the dreamer pointed out (dream_spots, only their own dream's): their words, never Google's
        picture. None when there is none, or when the database does not have the table yet."""
        code, rows = self.sb.req("GET", "/rest/v1/dream_spots?select=name,look&dream_id=eq." + urllib.parse.quote(str(dream_id), safe=""))
        if code == 200:
            return pipeline.clean_spot(rows[0]) if rows else None
        if code == 404 and "PGRST205" in json.dumps(rows):
            log("the exact places of dreams are not in this database yet (20261224130000_dream_spots.sql)")
            return None
        raise RuntimeError("Supabase dream_spots: HTTP %s %s" % (code, str(rows)[:300]))

    def place_photo(self, dream_id, dest):
        """The dreamer's own photo of that place, saved as dest (the caller deletes it). None when there is none, or when
        the database does not know photos yet (20261224190000_place_photos.sql)."""
        code, rows = self.sb.req("GET", "/rest/v1/dream_spots?select=user_id,photo&dream_id=eq." + urllib.parse.quote(str(dream_id), safe=""))
        if code == 404 and "PGRST205" in json.dumps(rows) or code == 400 and "42703" in json.dumps(rows):
            return None
        if code != 200:
            raise RuntimeError("Supabase dream_spots: HTTP %s %s" % (code, str(rows)[:300]))
        if not rows or not rows[0].get("photo"):
            return None
        if not self.sb.download("%s/%s.jpg" % (rows[0]["user_id"], dream_id), dest, PHOTO_BUCKET):
            raise RuntimeError("the dreamer's photo of the place could not be loaded")
        return dest

    def price(self, state, step_cap):
        """What the next steps cost, in CNY, for the film card. "most": where the pictures stop for sure."""
        spent = sum(x["cny"] for x in state.get("spent") or [] if not x.get("plan"))
        return {"pictures": round(pipeline.planned({"stills"}), 2), "pictures_most": round(max(0.0, step_cap - spent), 2),
                "video": round(pipeline.planned({"clips"}), 2), "check": pipeline.FILM_CHECK_CNY, "plan_credits": self.plan_credits}

    def keep_board(self, dream_id, plan):
        """The whole storyboard, for the dreamer's own eyes (film_picks.board). A film never stops because of it."""
        code, rows = self.sb.req("PATCH", "/rest/v1/film_picks?dream_id=eq." + urllib.parse.quote(str(dream_id), safe=""),
                                 {"board": pipeline.own_board(plan)}, headers={"Prefer": "return=minimal"})
        if not 200 <= code < 300:
            log("the whole storyboard could not be shown to the dreamer: HTTP %s" % code)

    def set_film(self, fid, values):
        rows = self.sb.patch("dream_films", "id=eq." + fid, values)
        if not rows:
            raise Gone(fid)

    def record_costs(self, fid, out):
        """Copy new entries of the pipeline's cost list (state.json) to cost_ledger. Remembers how many it sent."""
        sp, mark = os.path.join(out, "state.json"), os.path.join(out, "ledger-sent.json")
        if not os.path.isfile(sp):
            return 0.0
        with open(sp, encoding="utf-8") as f:
            spent = json.load(f).get("spent", [])
        sent = 0
        if os.path.isfile(mark):
            with open(mark) as f:
                sent = json.load(f).get("sent", 0)
        new = spent[sent:]
        if new:
            def service(step):
                return "director" if step.startswith("director") else "stills" if step.startswith("still") else "clips" if step.startswith("clip") else "other"
            self.sb.insert("cost_ledger", [{"film_id": fid, "service": service(x["step"]), "cny": x["cny"],
                                            "detail": (x["step"] + (" (fake)" if self.fake else ""))[:200]} for x in new])
            with open(mark, "w") as f:
                json.dump({"sent": len(spent)}, f)
        return round(sum(x["cny"] for x in spent), 2)

    def _prepare_phase_disk(self, fid, dream, place, style, people, choices, phase, redraws, cached_plan):
        """Sync local out/<fid>/state.json with Gate 3 redraws or Phase 2 resume without losing cost_ledger offsets."""
        out = os.path.join(self.work, fid)
        os.makedirs(os.path.join(out, "stills"), exist_ok=True)
        sp = os.path.join(out, "state.json")
        st = None
        if os.path.isfile(sp):
            with open(sp, encoding="utf-8") as f:
                st = json.load(f)
        if phase in ("storyboard", "stills") and st and int(st.get("redraws") or 0) < redraws:
            prev_r = int(st.get("redraws") or 0)
            for i in range(1, pipeline.N_STILLS + 1):
                src = os.path.join(out, "stills", "still%d.jpg" % i)
                if os.path.isfile(src):
                    os.replace(src, os.path.join(out, "stills", "redraw%d-still%d.jpg" % (prev_r, i)))
                for suffix in ("-web.jpg", "-1920.jpg"):
                    stale = os.path.join(out, "stills", "still%d%s" % (i, suffix))
                    if os.path.isfile(stale):
                        os.remove(stale)
            for k in ("plan", "stills_done", "stills_no_ref", "stills_no_look", "stills_edit", "stills_critic_done", "storyboard_reviews", "film_check", "clip_redone",
                      "stills_reviews", "clip_tasks", "clip_results", "film", "style", "people", "choices", "answers", "brief", "spot"):
                st.pop(k, None)
            st["redraws"] = redraws
            with open(sp, "w", encoding="utf-8") as f:
                json.dump(st, f, indent=1, ensure_ascii=False)
        elif phase == "clips" or (phase == "stills" and isinstance(cached_plan, dict) and "plan" not in (st or {})):
            # The second case: the dreamer said yes to this storyboard, so a lost work folder must not lead to another one.
            if not st:
                st = {"dream": dream, "name": fid, "place": place or None, "redraws": redraws, "spent": []}
            if "plan" not in st and isinstance(cached_plan, dict) and cached_plan.get("stills"):
                st["plan"] = cached_plan
                st["style"] = pipeline.pick_option("styles", style)
                st["people"] = pipeline.pick_option("people", people)
                st["choices"] = pipeline.pick_choices(choices) or None
            done = st.setdefault("stills_done", {})
            if phase == "stills":
                with open(sp, "w", encoding="utf-8") as f:
                    json.dump(st, f, indent=1, ensure_ascii=False)
                return
            for sid in [s["id"] for s in (st.get("plan") or {}).get("stills") or []]:  # 5, or 3 in an older film
                dest = os.path.join(out, "stills", sid + ".jpg")
                if not os.path.isfile(dest):
                    self.sb.download("%s/%s.jpg" % (fid, sid), dest)
                if os.path.isfile(dest):
                    done[sid] = os.path.relpath(dest, out)
            st["stills_critic_done"] = True
            with open(sp, "w", encoding="utf-8") as f:
                json.dump(st, f, indent=1, ensure_ascii=False)

    def _upload_stills(self, fid, out):
        for i in range(1, pipeline.N_STILLS + 1):
            src = os.path.join(out, "stills", "still%d.jpg" % i)
            if not os.path.isfile(src):
                continue
            web_jpg = os.path.join(out, "stills", "still%d-web.jpg" % i)
            fresh = os.path.isfile(web_jpg) and os.path.getmtime(web_jpg) >= os.path.getmtime(src)
            up = web_jpg if (fresh or pipeline.to_jpeg(src, web_jpg, 1280)) else src
            try:
                self.sb.upload("%s/still%d.jpg" % (fid, i), up, "image/jpeg", cache="no-cache")
            except Exception as e:  # noqa: BLE001
                log("  still%d upload skipped: %s" % (i, e))

    def watch_film(self, fid, out, dream, job_cap, place, style, people, choices):
        """Watch the finished film (free, plus a look by Gemini for about 0.2 CNY). A broken film never goes online: it
        fails here. The next try makes the broken clip again; a one-shot film made as one video waits for the owner. Smaller problems are only written in the log."""
        try:
            state = pipeline.run(dream, fid, self.work, job_cap, log=lambda m: log("  " + m), steps=("check",), place=place,
                                 style=style, people=people, choices=choices)
        finally:
            self.record_costs(fid, out)
        res = state.get("film_check") or {}
        if res.get("broken"):
            raise pipeline.PipelineError("the finished film is broken: %s" % filmcheck.in_words(res, only_broken=True))
        return state

    def make_film(self, job):
        fid, dream = job["film_id"], job["dream_text"]
        place = ", ".join(x for x in (job.get("city"), job.get("country")) if x)
        style, people = job.get("style") or "auto", job.get("people") or "auto"
        choices = job.get("choices") if isinstance(job.get("choices"), dict) else {}
        phase = job.get("phase") or "full"
        redraws = int(job.get("redraws") or 0)
        note = job.get("note") or None
        job_cap = round(self.max_cny + redraws * REDRAW_CNY, 2)
        step_cap = round(job_cap - VIDEO_CNY, 2) if phase in ("storyboard", "stills") else job_cap  # pictures never use the video's money
        out = os.path.join(self.work, fid)
        photo_file = os.path.join(out, "place-photo.jpg")
        log("film %s: phase %s (redraw %d), try %s, %d chars, dreamer in %s, style %s, people %s, choices %s" % (
            fid, phase, redraws, job.get("tries"), len(dream), place or "?", style, people, ",".join(sorted(choices)) or "none"))
        state = {}
        try:
            self._prepare_phase_disk(fid, dream, place, style, people, choices, phase, redraws, job.get("plan"))
            with open(os.path.join(out, DB_MARK), "w", encoding="utf-8") as f:
                f.write(self.sb.url + "\n")
            answers, brief = self.dream_answers(job["dream_id"]) if phase != "clips" else ([], None)  # read just before the storyboard needs them
            if answers:
                log("  the dreamer answered: %s" % ", ".join(x["id"] for x in answers))  # never the words: they are private
            spot = self.dream_spot(job["dream_id"]) if phase != "clips" else None
            if spot:
                log("  the dreamer pointed out the real place")
            photo = self.place_photo(job["dream_id"], photo_file) if phase != "clips" else None
            if photo:
                log("  with their own photo of it")
            run_steps = ("director",) if phase == "storyboard" else ("director", "stills") if phase == "stills" else ("clips", "join") if phase == "clips" else STEPS
            for step in run_steps:
                self.set_film(fid, {"step": step})
                self.sb.patch("film_jobs", "film_id=eq." + fid, {"locked_until": now_iso(3600)})
                try:
                    state = pipeline.run(dream, fid, self.work, step_cap, log=lambda m: log("  " + m),
                                         steps=(step,), place=place, retry_failed=(job.get("tries") or 1) > 1,
                                         style=style, people=people, choices=choices, note=note, answers=answers, brief=brief, spot=spot, photo=photo)
                finally:
                    self.record_costs(fid, out)
                if step == "stills":
                    self._upload_stills(fid, out)
                if step == "join" and not self.fake:
                    state = self.watch_film(fid, out, dream, job_cap, place, style, people, choices)

            sp = os.path.join(out, "state.json")
            if os.path.isfile(sp):
                state["redraws"] = redraws
                with open(sp, "w", encoding="utf-8") as f:
                    json.dump(state, f, indent=1, ensure_ascii=False)

            plan = state.get("plan") or {}
            if phase in ("storyboard", "stills"):
                summary = pipeline.storyboard_summary(plan, state)
                summary["stage"] = "storyboard" if phase == "storyboard" else "pictures"
                summary["price"] = self.price(state, step_cap)
                summary["redraws_used"] = redraws
                summary["redraws_left"] = max(0, 2 - redraws)
                self.keep_board(job["dream_id"], plan)
                self.sb.patch("film_jobs", "film_id=eq." + fid, {"locked_until": None, "error": None, "plan": plan})
                self.set_film(fid, {
                    "status": "review",
                    "step": "review",
                    "title": (plan.get("title") or "")[:120] or None,
                    "tone": plan.get("tone") if plan.get("tone") in pipeline.TONES else None,
                    "storyboard": summary,
                })
                if phase == "storyboard":
                    log("film %s: the storyboard waits for the dreamer's yes to the price of the pictures" % fid)
                else:
                    log("film %s: %d key stills ready for Gate 3 confirmation, %.2f CNY" % (fid, len(plan.get("stills") or []), state.get("total_cny") or 0))
                return

            film = state.get("film")
            if not film or not os.path.isfile(film):
                raise pipeline.PipelineError("the clips were not joined (is ffmpeg installed?)")
            self.set_film(fid, {"step": "upload"})
            poster = os.path.join(out, "poster.jpg")
            still = os.path.join(out, "stills", "still1.jpg")
            if os.path.isfile(still):
                pipeline.to_jpeg(still, poster, 1280)
            if not os.path.isfile(poster):
                poster = None
            self.sb.upload(fid + "/film.mp4", film, "video/mp4")
            if poster:
                self.sb.upload(fid + "/poster.jpg", poster, "image/jpeg")
            self.set_film(fid, {"status": "done", "step": None, "title": (plan.get("title") or "")[:120] or None,
                                "tone": plan.get("tone") if plan.get("tone") in pipeline.TONES else None,
                                "seconds": plan.get("seconds"), "video_path": fid + "/film.mp4",
                                "poster_path": fid + "/poster.jpg" if poster else None, "finished_at": now_iso()})
            self.sb.patch("film_jobs", "film_id=eq." + fid, {"locked_until": None, "error": None})
            log("film %s: done (%s s, %.2f CNY)%s" % (fid, plan.get("seconds") or 20, state.get("total_cny") or 0,
                                                     " LOOK AT IT: " + filmcheck.in_words(state["film_check"]) if (state.get("film_check") or {}).get("problems") else ""))
        except Gone:
            log("film %s: its dream was deleted, stopped" % fid)
        except pipeline.AccountError as e:
            log("film %s: back in line. %s" % (fid, e))
            self.put_back(job, str(e))
            return "account"
        except Exception as e:  # noqa: BLE001  (any failure: mark it, keep the worker running)
            msg = "%s: %s" % (type(e).__name__, e)
            log("film %s: FAILED %s" % (fid, msg))
            try:
                self.sb.patch("dream_films", "id=eq." + fid, {"status": "failed"})
                self.sb.patch("film_jobs", "film_id=eq." + fid, {"locked_until": None, "error": msg[:1000]})
            except Exception as e2:  # noqa: BLE001
                log("could not mark the film failed: %s" % e2)
        finally:
            if os.path.isfile(photo_file):  # private: this computer keeps it only while it draws
                os.remove(photo_file)

    def made_for_this_database(self, fid):
        """A test database does not know the real films, so a folder is only ours to delete if it carries our mark."""
        try:
            with open(os.path.join(self.work, fid, DB_MARK), encoding="utf-8") as f:
                return f.read().strip() == self.sb.url
        except OSError:
            return False

    def sweep(self):
        """Delete the files of films whose dream or account was deleted, stored and on this computer (once an hour)."""
        if time.time() - self.last_sweep < 3600:
            return
        self.last_sweep = time.time()
        stored = [x["name"] for x in self.sb.list_folders() if x.get("id") is None and x.get("name")]
        local = [n for n in os.listdir(self.work) if FILM_ID.match(n) and self.made_for_this_database(n)]
        ids = sorted(set(stored) | set(local))
        known = set()
        for i in range(0, len(ids), 100):
            rows = self.sb.get("dream_films", "select=id&id=in.(%s)" % ",".join(ids[i:i + 100])) or []
            known.update(r["id"] for r in rows)
        gone = [f for f in stored if f not in known]
        if gone:
            paths = []
            for f in gone:
                paths.extend([f + "/film.mp4", f + "/poster.jpg"] + ["%s/still%d.jpg" % (f, i) for i in range(1, pipeline.N_STILLS + 1)])
            self.sb.remove(paths)
            log("removed %d film(s) whose dream was deleted" % len(gone))
        gone_local = [f for f in local if f not in known]
        for f in gone_local:
            shutil.rmtree(os.path.join(self.work, f))
        if gone_local:
            log("removed %d work folder(s) on this computer whose dream was deleted" % len(gone_local))
        self.sweep_photos()

    def sweep_photos(self):
        """Delete the photos of places that no dream has any more: the website removes a photo before it deletes the dream,
        but not when an account goes or when the browser closes in between."""
        try:
            people = [x["name"] for x in self.sb.list_folders(PHOTO_BUCKET) if x.get("id") is None and x.get("name")]
        except RuntimeError as e:
            log("the photos of places can't be listed yet (20261224190000_place_photos.sql): %s" % str(e)[:120])
            return
        old = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() - 3600))  # a photo is there a moment before its row
        gone = []
        for who in people:
            files = {x["name"]: x.get("updated_at") or "" for x in self.sb.list_folders(PHOTO_BUCKET, who) if x.get("name")}
            for some in (sorted(files)[i:i + 100] for i in range(0, len(files), 100)):
                ids = ",".join('"%s"' % f[:-4] for f in some)
                rows = self.sb.get("dream_spots", "select=dream_id&photo=is.true&user_id=eq.%s&dream_id=in.(%s)" % (who, urllib.parse.quote(ids, safe=","))) or []
                kept = {r["dream_id"] + ".jpg" for r in rows}
                gone += ["%s/%s" % (who, f) for f in some if f not in kept and files[f] < old]
        if gone:
            self.sb.remove(gone, PHOTO_BUCKET)
            log("removed %d photo(s) of places whose dream was deleted" % len(gone))

    def loop(self, once=False, poll=20):
        self.release_own_locks()
        while True:
            s = self.settings()
            films_open = bool(s.get("films_open"))
            if not films_open and not self.only_dreamer:
                self.seen("films are closed (film_settings.films_open = false)")
                if once:
                    log("films are closed: nothing to do")
                    return
                time.sleep(60)
                continue
            spent = self.spent_24h()
            if spent + self.max_cny > self.daily_cap:
                self.seen("daily cap: %.2f CNY spent in 24 h, cap %.2f" % (spent, self.daily_cap))
                log("daily cap reached: %.2f CNY in the last 24 h + %.2f for a film > %.2f. Waiting." % (spent, self.max_cny, self.daily_cap))
                if once:
                    return
                time.sleep(300)
                continue
            self.seen("ready%s, %.2f CNY spent in 24 h" % ("" if films_open else " for the owner's films", spent))
            try:
                self.sweep()
            except Exception as e:  # noqa: BLE001
                log("sweep skipped: %s" % e)
            job = self.claim(films_open)
            if job:
                if not self.may_film(job):
                    self.put_back(job, None)
                    log("the next film in line is another dreamer's, and this worker films only %s: nothing was sent" % self.only_dreamer)
                    stop = "waiting: the next film in line is another dreamer's"
                elif self.make_film(job) == "account":
                    stop = "stopped: Alibaba refused the key or its Credits are used up"
                else:
                    stop = None
                if stop:
                    self.seen(stop)
                if once:
                    return
                if stop:
                    time.sleep(1800)
                continue
            if once:
                log("no film in line")
                return
            time.sleep(poll)


def status(sb):
    w = Worker(sb, "", 0, 0, "status")
    s = w.settings()
    q, r, rev = w.queue()
    print("films_open: %s   daily_limit: %s   per_user_daily_limit: %s" % (s.get("films_open"), s.get("daily_limit"), s.get("per_user_daily_limit")))
    print("worker last seen: %s (%s)" % (s.get("worker_seen_at"), s.get("worker_note")))
    print("films in line: %d   being made: %d   awaiting review: %d   costs in the last 24 h: %.2f CNY" % (q, r, rev, w.spent_24h()))
    print("Nothing was called. Start the worker with --live --daily-cap-cny N (paid) or test it with --fake --once.")


def main(argv):
    env = dict(read_env_file(arg(argv, "--env", DEFAULT_ENV)))
    for k in ("SUPABASE_URL", "SUPABASE_SECRET_KEY"):
        if os.environ.get(k):
            env[k] = os.environ[k]
    url, key = env.get("SUPABASE_URL"), env.get("SUPABASE_SECRET_KEY") or env.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        sys.exit("Put SUPABASE_URL and SUPABASE_SECRET_KEY in %s (chmod 600)." % arg(argv, "--env", DEFAULT_ENV))
    sb = Supabase(url, key)
    live, fake = "--live" in argv, "--fake" in argv
    if not live and not fake:
        status(sb)
        return 0
    if live and fake:
        sys.exit("Pick one: --live or --fake.")
    import shutil
    if not shutil.which("ffmpeg"):
        sys.exit("ffmpeg is missing. On the Mac: brew install ffmpeg")
    work = os.path.abspath(os.path.expanduser(arg(argv, "--work", os.path.join(HERE, "out"))))
    os.makedirs(work, exist_ok=True)
    max_cny = float(arg(argv, "--max-cny", "11.5"))
    daily_cap = float(arg(argv, "--daily-cap-cny", "40"))
    only_dreamer = arg(argv, "--only-dreamer")
    if only_dreamer == "owner":  # the site's owner, as the database knows it: no id to copy around
        rows = sb.get("film_question_dreamers", "select=user_id") or []
        if len(rows) != 1:
            sys.exit("film_question_dreamers has %d accounts, so \"owner\" is not clear: give --only-dreamer an account id." % len(rows))
        only_dreamer = rows[0]["user_id"]
    if only_dreamer and not FILM_ID.match(only_dreamer):
        sys.exit("--only-dreamer needs an account id (a UUID) or the word owner.")
    own_dream = arg(argv, "--dream")
    if own_dream and not (only_dreamer and "--once" in argv):
        sys.exit("--dream makes one step of one's own film: add --once --only-dreamer <account id>.")
    if not own_dream and ("--confirm" in argv or "--redraw" in argv):
        sys.exit("--confirm and --redraw need --dream <dream id>.")
    if "--confirm" in argv and "--redraw" in argv:
        sys.exit("Pick one: --confirm or --redraw.")
    name = arg(argv, "--name", socket.gethostname().split(".")[0] + "-film-worker")
    if fake:
        if not (url.startswith("http://127.0.0.1") or url.startswith("http://localhost")) and "--allow-remote" not in argv:
            sys.exit("--fake writes test films, so it only runs against a local Supabase (add --allow-remote to force).")
        install_fakes()
    else:
        ms = os.path.expanduser(os.environ.get("DASHSCOPE_KEY_FILE", DEFAULT_MS_KEY))
        if not os.path.isfile(ms):
            sys.exit("No Model Studio key at %s. Save it there, chmod 600 (README.md, Keys)." % ms)
        with open(ms) as f:
            token_plan = pipeline.is_token_plan(f.read().strip())
        if token_plan and not ("--allow-token-plan" in argv and only_dreamer):
            sys.exit("%s holds a Token Plan key (sk-sp-). Alibaba may use what this plan sends and makes to improve its models, "
                     "so it films one account's dreams only: add --allow-token-plan --only-dreamer <account id> (README.md, Keys)." % ms)
        os.environ["DASHSCOPE_KEY_FILE"] = ms
        if not os.path.isfile(os.path.expanduser(os.environ.get("GEMINI_KEY_FILE", "~/.config/gemini/key"))):
            sys.exit("No Gemini key at ~/.config/gemini/key.")
    signal.signal(signal.SIGTERM, lambda *a: sys.exit(0))
    log("film worker %s: %s, cap %.2f CNY per film, %.2f CNY per 24 h, work folder %s"
        % (name, "FAKE (no AI calls)" if fake else "LIVE (paid AI calls)", max_cny, daily_cap, work))
    if live and token_plan:
        log("Token Plan key: the director and the video use the plan's Credits. The CNY amounts for them are list prices, "
            "kept as a safety limit; only the pictures (Google) are billed in money.")
    w = Worker(sb, work, max_cny, daily_cap, name, fake=fake, only_dreamer=only_dreamer, plan_credits=live and token_plan)
    if own_dream:
        try:
            style = pipeline.pick_option("styles", arg(argv, "--style")) or "auto"
            people = pipeline.pick_option("people", arg(argv, "--people")) or "auto"
            choices = pipeline.pick_choices(json.loads(arg(argv, "--choices", "{}")))
        except (pipeline.PipelineError, ValueError) as e:
            sys.exit("Film choices: %s" % e)
        w.film_own(own_dream, confirm="--confirm" in argv, redraw=arg(argv, "--redraw"), style=style, people=people, choices=choices)
        return 0
    w.loop(once="--once" in argv, poll=float(arg(argv, "--poll", "20")))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
