#!/usr/bin/env python3
"""Make a 20 s dream clip from dream text, every step by itself (see pipeline.py).

  python3 make_dream.py --dream-file dreams/m0597.txt                 dry run: plan and cost, calls nothing
  python3 make_dream.py --dream-file dreams/m0597.txt --yes --max-cny 7.8
                                                                       the paid run (stops before any step that
                                                                       could take the total over --max-cny)
  python3 make_dream.py --dream-file ... --only director               run only some steps (director,stills,clips,join)
  --place "Havana, Cuba"     where the dreamer lives; the director uses it when the dream names no place
  --style painted_fantasy    film style (see --list-options; default auto = real-looking unless the dream asks)
  --people east_asia         how the people look (see --list-options; default auto = like where the dreamer lives)
  --list-options             print the film styles and people choices (data/film-options.json) and stop
  --retry-failed             make clips again that HappyWan failed (failed tasks are not billed)

Output: out/<name>/ (state.json with every cost, director.json, stills/, clips/, <name>.mp4).
Running the same command again continues where it stopped and never pays for a finished step twice.
"""
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pipeline  # noqa: E402


def arg(argv, name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


def list_options():
    o = pipeline.film_options()
    for kind, title in (("styles", "--style"), ("people", "--people")):
        print(title)
        for e in o[kind].values():
            print("  %-18s %s: %s" % (e["id"], e["label"], e["hint"]))


def main(argv):
    if "--list-options" in argv:
        list_options()
        return 0
    df = arg(argv, "--dream-file")
    if not df:
        sys.exit(__doc__)
    try:
        style, people = pipeline.pick_option("styles", arg(argv, "--style")), pipeline.pick_option("people", arg(argv, "--people"))
    except pipeline.PipelineError as e:
        sys.exit("%s (python3 make_dream.py --list-options)" % e)
    dream = open(df, encoding="utf-8").read().strip()
    name = arg(argv, "--name") or pipeline.slug(os.path.splitext(os.path.basename(df))[0])
    root = arg(argv, "--out", os.path.join(HERE, "out"))
    steps = tuple((arg(argv, "--only") or "director,stills,clips,join").split(","))
    print("dream (%d chars): %s" % (len(dream), dream[:160] + ("..." if len(dream) > 160 else "")))
    print("name: %s   steps: %s   output: %s" % (name, ", ".join(steps), os.path.join(root, name)))
    if arg(argv, "--place"):
        print("dreamer lives in: %s" % arg(argv, "--place"))
    print("film style: %s   people: %s" % (style or "auto", people or "auto"))
    for k, v in pipeline.estimate().items():
        print("  %-48s %s" % (k, v))
    if "--yes" not in argv:
        print("dry run: nothing was called. Add --yes --max-cny N to run.")
        return 0
    if "--max-cny" not in argv:
        sys.exit("Refusing: a paid run needs --max-cny N.")
    cap = float(arg(argv, "--max-cny"))
    try:
        state = pipeline.run(dream, name, root, cap, steps=steps, place=arg(argv, "--place"), retry_failed="--retry-failed" in argv,
                             style=style, people=people)
    except pipeline.PipelineError as e:
        print("STOPPED: %s" % e)
        return 2
    print("film: %s" % (state.get("film") or "not joined (see clips/)"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
