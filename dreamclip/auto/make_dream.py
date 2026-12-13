#!/usr/bin/env python3
"""Make a 20 s dream clip from dream text, every step by itself (see pipeline.py).

  python3 make_dream.py --dream-file dreams/m0597.txt                 dry run: plan and cost, calls nothing
  python3 make_dream.py --dream-file dreams/m0597.txt --yes --max-cny 7.8
                                                                       the paid run (stops before any step that
                                                                       could take the total over --max-cny)
  python3 make_dream.py --dream-file ... --only director               run only some steps (director,stills,clips,join)
  --place "Havana, Cuba"     where the dreamer lives; the director uses it when the dream names no place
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


def main(argv):
    df = arg(argv, "--dream-file")
    if not df:
        sys.exit(__doc__)
    dream = open(df, encoding="utf-8").read().strip()
    name = arg(argv, "--name") or pipeline.slug(os.path.splitext(os.path.basename(df))[0])
    root = arg(argv, "--out", os.path.join(HERE, "out"))
    steps = tuple((arg(argv, "--only") or "director,stills,clips,join").split(","))
    print("dream (%d chars): %s" % (len(dream), dream[:160] + ("..." if len(dream) > 160 else "")))
    print("name: %s   steps: %s   output: %s" % (name, ", ".join(steps), os.path.join(root, name)))
    if arg(argv, "--place"):
        print("dreamer lives in: %s" % arg(argv, "--place"))
    for k, v in pipeline.estimate().items():
        print("  %-48s %s" % (k, v))
    if "--yes" not in argv:
        print("dry run: nothing was called. Add --yes --max-cny N to run.")
        return 0
    if "--max-cny" not in argv:
        sys.exit("Refusing: a paid run needs --max-cny N.")
    cap = float(arg(argv, "--max-cny"))
    try:
        state = pipeline.run(dream, name, root, cap, steps=steps, place=arg(argv, "--place"), retry_failed="--retry-failed" in argv)
    except pipeline.PipelineError as e:
        print("STOPPED: %s" % e)
        return 2
    print("film: %s" % (state.get("film") or "not joined (see clips/)"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
