#!/usr/bin/env python3
"""Shows, with no paid call, how the dreamer's film choices change what the AI models are sent.

It takes a storyboard the director really wrote (default: out/m0597/director.json, from the first paid run) and builds
the exact text of the director's message, the Nano Banana 3 still prompts and the HappyWan clip prompts, with the
same functions the pipeline uses to send them. It does this once with no choices and once per choice, and writes the
differences as Markdown. On a real run the director also reads the choices and writes its own storyboard around them;
this report shows only the fixed part that every prompt gets, whatever the director writes.

  python3 choices_report.py [--plan out/m0597/director.json] [--dream dreams/m0597.txt] [--place "Havana, Cuba"]
                            [--out ../../docs/film-choices-prompt-diffs.md]
"""
import argparse, copy, difflib, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pipeline  # noqa: E402

CASES = [  # (title, people, choices)
    ("Where it takes place: East Asia", None, {"place": "east_asia"}),
    ("Light and mood: Sunny (the storyboard said eerie)", None, {"tone": "sunny"}),
    ("Language of the voices: French", None, {"voice": "fr"}),
    ("A dream that keeps coming back", None, {"recurring": "recurring"}),
    ("Your age: 65+", None, {"age": "65_plus"}),
    ("Your gender: Woman", None, {"gender": "woman"}),
    ("Your work: Farmer", None, {"job": "farmer"}),
    ("Faces and people: South Asia (now also in every still and clip)", "south_asia", {}),
]


def prompts(plan, dream, place, people, choices):
    p = pipeline.apply_choices(copy.deepcopy(plan), None, people, choices)
    out = {"Director's message": pipeline.director_message(dream, place, None, people, choices)}
    for i in range(len(p["stills"])):
        out["Still %d (Nano Banana 3)" % (i + 1)] = pipeline.still_text(p, i, pipeline.still_reference(p, i)[0])
    for c in p["clips"]:
        out["Clip %s (HappyWan)" % c["id"][-1]] = pipeline.clip_text(p, c)
    frames = ["clip %s: first frame %s, last frame %s" % (c["id"][-1], c["first_still"], c["last_still"] or "none") for c in p["clips"]]
    return out, p["tone"], frames


def changes(a, b):
    return [ln for ln in difflib.ndiff(a.splitlines(), b.splitlines()) if ln[:2] in ("+ ", "- ") and ln[2:].strip()]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--plan", default=os.path.join(HERE, "out", "m0597", "director.json"))
    ap.add_argument("--dream", default=os.path.join(HERE, "dreams", "m0597.txt"))
    ap.add_argument("--place", default="")
    ap.add_argument("--out", default=os.path.join(HERE, "..", "..", "docs", "film-choices-prompt-diffs.md"))
    a = ap.parse_args()
    with open(a.plan, encoding="utf-8") as f:
        plan = json.load(f)
    plan = pipeline.normalize(plan, n=len(plan["stills"]))  # the stored storyboard has 3 stills, new ones have 5
    with open(a.dream, encoding="utf-8") as f:
        dream = f.read().strip()
    base, base_tone, base_frames = prompts(plan, dream, a.place or None, None, {})
    md = ["# How each film choice changes the prompts",
          "",
          "Made by `dreamclip/auto/choices_report.py` with no paid call. Storyboard: `%s` (\"%s\", written by the director "
          "in a real run). Each section lists the lines that the choice adds to (+) or removes from (-) the exact text "
          "that the director, Nano Banana 3 (stills) and HappyWan (clips) are sent. A prompt that does not change is "
          "not listed." % (os.path.relpath(a.plan, os.path.join(HERE, "..", "..")), plan["title"]),
          ""]
    for title, people, choices in CASES:
        got, tone, frames = prompts(plan, dream, a.place or None, people, choices)
        md += ["## " + title, ""]
        if tone != base_tone:
            md += ["- Film tone: %s → **%s** (the website and the worker save this tone)" % (base_tone, tone)]
        for x, y in zip(base_frames, frames):
            if x != y:
                md += ["- Frames: %s → **%s**" % (x, y)]
        if md[-1] != "":
            md.append("")
        groups = []  # prompts with the same change are shown once
        for k in got:
            ch = changes(base[k], got[k])
            if not ch:
                continue
            for g in groups:
                if g[1] == ch:
                    g[0].append(k)
                    break
            else:
                groups.append(([k], ch))
        for names, ch in groups:
            md += ["**%s**" % ", ".join(names), "", "```diff"] + ch + ["```", ""]
        untouched = [k for k in got if not changes(base[k], got[k])]
        if untouched:
            md += ["Not changed: %s." % ", ".join(untouched), ""]
    with open(a.out, "w", encoding="utf-8") as f:
        f.write("\n".join(md))
    print("wrote %s (%d cases)" % (os.path.relpath(a.out), len(CASES)))


if __name__ == "__main__":
    main()
