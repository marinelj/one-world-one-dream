#!/usr/bin/env python3
"""Make a 20 s dream clip from dream text, every step by itself (see pipeline.py).

  python3 make_dream.py --dream-file dreams/m0597.txt                 dry run: plan and cost, calls nothing
  python3 make_dream.py --dream-file dreams/m0597.txt --yes --max-cny 11.5
                                                                       the paid run (stops before any step that
                                                                       could take the total over --max-cny)
  python3 make_dream.py --dream-file ... --only director               run only some steps (director,stills,clips,join,check)
  --place "Havana, Cuba"     where the dreamer lives; the director uses it when the dream names no place
  --style painted_fantasy    film style (see --list-options; default auto = real-looking unless the dream asks)
  --people east_asia         how the people look (see --list-options; default auto = like where the dreamer lives)
  --choice tone=dusk         one of the dreamer's other choices (rule 9c); repeat it for more. Keys: place, tone, voice,
                             recurring, age, gender, job (see --list-options; default auto)
  --answer feel="..."        what the dreamer answers to a question before the film (rule 9e); repeat it, at most 3. Ids:
                             feel, odd, known, stranger, person, where (see --list-options)
  --spot-name "..." --spot-look "..."   the real place where the dream happened: what the dreamer calls it, and how it
                             looked in the dream (rule 9f)
  --list-options             print every film choice (data/film-options.json) and stop
  --retry-failed             make clips again that HappyWan failed (failed tasks are not billed), and clips that the film
                             check found broken (each one once, paid)
  --redo-clip clip4          make this finished clip again (paid, 0.30 CNY a second), with the correction from the film
                             check; repeat it for more clips. The rest of the film stays. A leg of a one-shot film
                             is a clip too: it keeps its first and last picture, so it still fits.

Output: out/<name>/ (state.json with every cost, director.json, stills/, clips/, <name>.mp4, film-check.json/.jpg).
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
    for kind, title in (("styles", "--style"), ("people", "--people")) + tuple(("%s" % k2, "--choice %s=" % k) for k, k2, _ in pipeline.CHOICES):
        print(title)
        for e in o[kind].values():
            print("  %-18s %s: %s" % (e["id"], e["label"], e["hint"]))
    print("--answer")
    for e in pipeline.film_questions().values():
        print("  %-18s %s" % (e["id"], e["ask"]))


def main(argv):
    if "--list-options" in argv:
        list_options()
        return 0
    df = arg(argv, "--dream-file")
    if not df:
        sys.exit(__doc__)
    try:
        style, people = pipeline.pick_option("styles", arg(argv, "--style")), pipeline.pick_option("people", arg(argv, "--people"))
        pairs = [argv[i + 1] for i, a in enumerate(argv[:-1]) if a == "--choice"]
        if any("=" not in p for p in pairs):
            raise pipeline.PipelineError("--choice needs key=id, for example --choice tone=dusk")
        choices = pipeline.pick_choices(dict(p.split("=", 1) for p in pairs))
        told = [argv[i + 1].partition("=") for i, a in enumerate(argv[:-1]) if a == "--answer"]
        answers = pipeline.clean_answers([{"id": k.strip(), "a": v} for k, _, v in told])
        if len(answers) != len(told):
            raise pipeline.PipelineError('--answer needs id="text", each id once, at most %d; ids: %s' % (
                pipeline.MAX_ANSWERS, ", ".join(pipeline.film_questions())))
    except pipeline.PipelineError as e:
        sys.exit("%s (python3 make_dream.py --list-options)" % e)
    dream = open(df, encoding="utf-8").read().strip()
    name = arg(argv, "--name") or pipeline.slug(os.path.splitext(os.path.basename(df))[0])
    root = arg(argv, "--out", os.path.join(HERE, "out"))
    steps = tuple((arg(argv, "--only") or "director,stills,clips,join,check").split(","))
    print("dream (%d chars): %s" % (len(dream), dream[:160] + ("..." if len(dream) > 160 else "")))
    print("name: %s   steps: %s   output: %s" % (name, ", ".join(steps), os.path.join(root, name)))
    if arg(argv, "--place"):
        print("dreamer lives in: %s" % arg(argv, "--place"))
    print("film style: %s   people: %s   other choices: %s" % (style or "auto", people or "auto",
                                                              ", ".join("%s=%s" % kv for kv in choices.items()) or "none"))
    for x in answers:
        print("the dreamer answered %s: %s" % (x["id"], x["a"]))
    for k, v in pipeline.estimate().items():
        print("  %-48s %s" % (k, v))
    if "--yes" not in argv:
        print("dry run: nothing was called. Add --yes --max-cny N to run.")
        return 0
    if "--max-cny" not in argv:
        sys.exit("Refusing: a paid run needs --max-cny N.")
    cap = float(arg(argv, "--max-cny"))
    d_rounds = int(arg(argv, "--director-rounds")) if "--director-rounds" in argv else None
    try:
        state = pipeline.run(dream, name, root, cap, steps=steps, place=arg(argv, "--place"), retry_failed="--retry-failed" in argv,
                             style=style, people=people, choices=choices, note=arg(argv, "--note"),
                             max_director_rounds=d_rounds, answers=answers,
                             spot={"name": arg(argv, "--spot-name"), "look": arg(argv, "--spot-look")},
                             redo=[argv[i + 1] for i, a in enumerate(argv[:-1]) if a == "--redo-clip"])
    except pipeline.PipelineError as e:
        print("STOPPED: %s" % e)
        return 2
    print("film: %s" % (state.get("film") or "not joined (see clips/)"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
