#!/usr/bin/env python3
"""Make the 3 cliff-dream shots with Nano Banana 3 (Gemini API). Stdlib only (python 3.9 ok).
Key: read from ~/.config/gemini/key (never printed). Usage: python3 make_shots.py [--only shot-id] --yes
Each call is billed (~$0.07 per 2K shot). Without --yes it only prints the plan."""
import base64, json, os, sys, time, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
URL = "https://generativelanguage.googleapis.com/v1beta/interactions"

def find_images(node, out):
    if isinstance(node, dict):
        mime = str(node.get("mime_type") or node.get("mimeType") or "")
        if isinstance(node.get("data"), str) and len(node["data"]) > 1000 and (node.get("type") == "image" or mime.startswith("image/")):
            out.append({"mime_type": mime or "image/png", "data": node["data"]})
        for v in node.values():
            find_images(v, out)
    elif isinstance(node, list):
        for v in node:
            find_images(v, out)
    return out

def via_curl(body, key):
    import subprocess, tempfile
    with tempfile.TemporaryDirectory() as td:
        os.chmod(td, 0o700)
        hdr, bod = os.path.join(td, "h"), os.path.join(td, "b")
        open(hdr, "w").write("x-goog-api-key: %s\nContent-Type: application/json\nApi-Revision: 2026-05-20\n" % key)
        open(bod, "w").write(json.dumps(body))
        r = subprocess.run(["curl", "-sS", "-m", "300", "-X", "POST", "-H", "@" + hdr, "--data-binary", "@" + bod, URL],
                           capture_output=True, text=True)
    try:
        resp = json.loads(r.stdout)
    except ValueError:
        print("curl output not JSON:", r.stdout[:400], r.stderr[:400]); return None
    if "error" in resp:
        print("API error:", json.dumps(resp["error"])[:800]); return None
    return resp

def main():
    cfg = json.load(open(os.path.join(HERE, "prompts.json")))
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
    shots = [s for s in cfg["shots"] if not only or s["id"] == only]
    print("plan:", [s["id"] for s in shots], cfg["model"], cfg["image_size"], cfg["aspect_ratio"])
    if "--yes" not in sys.argv:
        print("dry run (add --yes to make the billed calls)"); return
    key = open(os.path.expanduser("~/.config/gemini/key")).read().strip()
    os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
    for s in shots:
        img = base64.b64encode(open(os.path.join(HERE, s["ref"]), "rb").read()).decode()
        body = {
            "model": cfg["model"],
            "input": [
                {"type": "text", "text": cfg["style"] + "\n\n" + s["prompt"]},
                {"type": "image", "mime_type": "image/png", "data": img},
            ],
            "response_format": {"type": "image", "aspect_ratio": cfg["aspect_ratio"], "image_size": cfg["image_size"]},
        }
        req = urllib.request.Request(URL, data=json.dumps(body).encode(), method="POST", headers={
            "x-goog-api-key": key, "Content-Type": "application/json", "Api-Revision": "2026-05-20"})
        t0 = time.time()
        try:
            resp = json.load(urllib.request.urlopen(req, timeout=300))
        except urllib.error.HTTPError as e:
            print(s["id"], "HTTP", e.code, e.read().decode()[:800]); continue
        except urllib.error.URLError as e:
            if "CERTIFICATE" not in str(e.reason).upper():
                raise
            resp = via_curl(body, key)  # python without CA certs: let system curl do TLS
            if resp is None:
                print(s["id"], "curl call failed"); continue
        imgs = find_images(resp, [])
        usage = resp.get("usage") or resp.get("usage_metadata") or resp.get("usageMetadata")
        if not imgs:
            for i in find_images(resp, []): i["data"] = "<cut>"
            json.dump(resp, open(os.path.join(HERE, "out", s["id"] + ".error.json"), "w"), indent=1)
            print(s["id"], "NO IMAGE in response; saved out/%s.error.json" % s["id"]); continue
        ext = ".png" if "png" in imgs[-1].get("mime_type", "png") else ".jpg"
        path = os.path.join(HERE, "out", s["id"] + ext)
        open(path, "wb").write(base64.b64decode(imgs[-1]["data"]))
        print(s["id"], "saved", path, "%.0fs" % (time.time() - t0), "usage:", json.dumps(usage))

if __name__ == "__main__":
    main()
