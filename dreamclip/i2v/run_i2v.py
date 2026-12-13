#!/usr/bin/env python3
"""HappyWan first-frame test: turn each Nano Banana 3 shot into a short clip (plan.json), then save the MP4s.

Stdlib only (python 3.9 ok); all HTTP goes through the system curl, so missing Python CA certs don't matter.
Key: read from ~/.config/dashscope/key (or $DASHSCOPE_KEY_FILE). It is never printed and never put on a command line.
  - a Token Plan key (starts with sk-sp-) goes to https://token-plan.cn-beijing.maas.aliyuncs.com (paid from plan Credits)
  - any other Beijing key goes to https://dashscope.aliyuncs.com (pay-as-you-go)
  - $DASHSCOPE_BASE_URL overrides both.

Usage:
  python3 run_i2v.py                       dry run: prints the plan, seconds and cost, calls nothing
  python3 run_i2v.py --check-key           free check (GET a fake task id; UNKNOWN = key accepted)
  python3 run_i2v.py --yes --max-cny 6     submits the billed tasks (refuses if the plan costs more than --max-cny)
  python3 run_i2v.py --resume              only polls/downloads tasks already in out/tasks.json (never submits)
  --plan plan-fix.json                     use another plan (its "out" folder keeps its own tasks.json)
  --only seg1-edge,seg2-fall               run only these segments (cost cap counts only these)
A segment with "last_image" also sends it as the last frame (first-and-last-frame mode).

A segment that already has a task id in out/tasks.json is never submitted again, so a re-run can't bill twice.
"""
import base64, json, os, subprocess, sys, tempfile, time

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")  # replaced by the plan's "out" folder in main()
SYNTH = "/api/v1/services/aigc/video-generation/video-synthesis"
DONE = {"SUCCEEDED", "FAILED", "CANCELED", "UNKNOWN"}


def arg(argv, name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


def load_plan(argv):
    global OUT
    plan = json.load(open(os.path.join(HERE, arg(argv, "--plan", "plan.json"))))
    OUT = os.path.join(HERE, plan.get("out", "out"))
    only = arg(argv, "--only")
    if only:
        keep = only.split(",")
        missing = [k for k in keep if k not in [s["id"] for s in plan["segments"]]]
        if missing:
            sys.exit("Unknown segment(s): %s" % ", ".join(missing))
        plan["segments"] = [s for s in plan["segments"] if s["id"] in keep]
    return plan


def read_key():
    path = os.path.expanduser(os.environ.get("DASHSCOPE_KEY_FILE", "~/.config/dashscope/key"))
    if not os.path.isfile(path):
        sys.exit("No key file at %s. Save the Model Studio key there first (one line)." % path)
    key = open(path).read().strip()
    if not key:
        sys.exit("Key file %s is empty." % path)
    return key


def base_url(key):
    if os.environ.get("DASHSCOPE_BASE_URL"):
        return os.environ["DASHSCOPE_BASE_URL"].rstrip("/"), "custom"
    if key.startswith("sk-sp-"):
        return "https://token-plan.cn-beijing.maas.aliyuncs.com", "Token Plan (plan Credits)"
    return "https://dashscope.aliyuncs.com", "pay-as-you-go (Beijing)"


def curl(method, url, key, body=None, out_file=None, timeout=120):
    """Run curl with the key in a private header file. Returns (http_code, text)."""
    with tempfile.TemporaryDirectory() as td:
        os.chmod(td, 0o700)
        args = ["curl", "-sS", "-m", str(timeout), "-X", method, "-w", "\n%{http_code}"]
        if key:
            hdr = os.path.join(td, "h")
            lines = "Authorization: Bearer %s\n" % key
            if body is not None:
                lines += "Content-Type: application/json\nX-DashScope-Async: enable\n"
            with open(hdr, "w") as f:
                f.write(lines)
            args += ["-H", "@" + hdr]
        if body is not None:
            bod = os.path.join(td, "b")
            with open(bod, "w") as f:
                f.write(json.dumps(body))
            args += ["--data-binary", "@" + bod]
        if out_file:
            args += ["-L", "-o", out_file]
        args.append(url)
        r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode != 0:
        return 0, "curl error %s: %s" % (r.returncode, r.stderr.strip()[:300])
    text, _, code = r.stdout.rpartition("\n")
    return int(code or 0), text


def load_tasks():
    p = os.path.join(OUT, "tasks.json")
    return json.load(open(p)) if os.path.isfile(p) else {}


def save_tasks(tasks):
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "tasks.json"), "w") as f:
        json.dump(tasks, f, indent=1)


def summary(plan):
    secs = sum(s["duration"] for s in plan["segments"])
    return secs, round(secs * plan["price_cny_per_s"], 2)


def submit(plan, key, base, tasks):
    for s in plan["segments"]:
        if s["id"] in tasks:
            print(s["id"], "already submitted as", tasks[s["id"]]["task_id"], "- not submitting again")
            continue
        def data_uri(rel):
            return "data:image/jpeg;base64," + base64.b64encode(open(os.path.join(HERE, rel), "rb").read()).decode()
        media = [{"type": "first_frame", "url": data_uri(s["image"])}]
        if s.get("last_image"):
            media.append({"type": "last_frame", "url": data_uri(s["last_image"])})
        params = dict(plan["parameters"], duration=s["duration"])
        body = {
            "model": plan["model"],
            "input": {
                "prompt": plan["style"] + "\n\n" + s["prompt"],
                "media": media,
            },
            "parameters": params,
        }
        code, text = curl("POST", base + SYNTH, key, body)
        try:
            d = json.loads(text)
        except ValueError:
            d = {}
        tid = (d.get("output") or {}).get("task_id")
        if code != 200 or not tid:
            print(s["id"], "SUBMIT FAILED http", code, text[:500])
            continue
        tasks[s["id"]] = {"task_id": tid, "submitted": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                          "request_id": d.get("request_id"), "duration": s["duration"]}
        save_tasks(tasks)
        print(s["id"], "submitted, task", tid)


def poll(key, base, tasks, interval=15, timeout=40 * 60):
    results = {}
    t0 = time.time()
    pending = set(tasks)
    while pending:
        for sid in sorted(pending):
            tid = tasks[sid]["task_id"]
            code, text = curl("GET", base + "/api/v1/tasks/" + tid, key)
            try:
                d = json.loads(text)
            except ValueError:
                print(sid, "poll http", code, text[:200]); continue
            o = d.get("output") or {}
            st = o.get("task_status", "UNKNOWN")
            if st not in DONE:
                continue
            pending.discard(sid)
            r = {"task_id": tid, "status": st, "usage": d.get("usage"), "code": o.get("code"), "message": o.get("message")}
            if st == "SUCCEEDED" and o.get("video_url"):
                f = os.path.join(OUT, sid + ".mp4")
                c, _ = curl("GET", o["video_url"], None, out_file=f, timeout=600)
                r["file"] = os.path.relpath(f, HERE) if os.path.isfile(f) else None
                r["download_http"] = c
            results[sid] = r
            print(sid, st, json.dumps(r.get("usage")), r.get("file") or r.get("message") or "")
        if pending:
            if time.time() - t0 > timeout:
                print("still running after %d min:" % (timeout // 60), sorted(pending), "- run again with --resume")
                break
            print("waiting: %s (%ds)" % (", ".join(sorted(pending)), time.time() - t0))
            time.sleep(interval)
    old = {}
    rp = os.path.join(OUT, "results.json")
    if os.path.isfile(rp):
        old = json.load(open(rp))
    old.update(results)
    with open(rp, "w") as f:
        json.dump(old, f, indent=1)
    return old


def main():
    argv = sys.argv[1:]
    plan = load_plan(argv)
    secs, cny = summary(plan)
    print("model %s, %s, %d clips, %d s in total, list price %.2f CNY (%.2f CNY/s)" % (
        plan["model"], plan["resolution"], len(plan["segments"]), secs, cny, plan["price_cny_per_s"]))
    for s in plan["segments"]:
        print("  %-10s %2d s  start frame %s%s" % (s["id"], s["duration"], s["image"],
              ("  end frame " + s["last_image"]) if s.get("last_image") else ""))
    if not [a for a in argv if a in ("--yes", "--resume", "--check-key")]:
        print("dry run: nothing was called. Add --yes --max-cny N to submit.")
        return
    key = read_key()
    base, route = base_url(key)
    print("route:", route, base)
    if "--check-key" in argv:
        code, text = curl("GET", base + "/api/v1/tasks/00000000-0000-0000-0000-000000000000", key)
        print("key check http", code, text[:300])
        return
    tasks = load_tasks()
    if "--resume" not in argv:
        if "--yes" not in argv or "--max-cny" not in argv:
            sys.exit("Refusing: billed run needs --yes and --max-cny N.")
        cap = float(arg(argv, "--max-cny"))
        new_secs = sum(s["duration"] for s in plan["segments"] if s["id"] not in tasks)
        new_cny = round(new_secs * plan["price_cny_per_s"], 2)
        if new_cny > cap:
            sys.exit("Refusing: this run would cost %.2f CNY, above --max-cny %.2f." % (new_cny, cap))
        submit(plan, key, base, tasks)
    if not tasks:
        sys.exit("No tasks to poll.")
    poll(key, base, tasks)


if __name__ == "__main__":
    main()
