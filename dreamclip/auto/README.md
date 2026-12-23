# Dream to clip, every step by itself (`dreamclip/auto/`)

One command turns dream text into a 20 s clip. This is the method we locked on 2026-12-12 after the cliff tests
(`../i2v/`): stills first, then clips that start (and sometimes end) on those stills.

1. **Director: Qwen4-Max** (Model Studio, Beijing) writes the storyboard, 5 still prompts and 5 clip prompts in one
   JSON answer (`pipeline.DIRECTOR_SYSTEM`). Thinking is off and the answer is capped at 9,000 tokens. It follows eleven
   general film-making rules: [`docs/FILM-CRAFT.md`](../../docs/FILM-CRAFT.md).
2. **Stills: Nano Banana 3** (Gemini API), 2K 16:9. Each still gets up to 2 earlier pictures as guides, and each guide has
   one job (`still_guides`): the place that the dream comes back to (`same_place_as`), or the people, houses and objects
   from the fixed list (`shows`). So the big white house stays the big white house, also seen from its deck. Each still has
   its own `light`, and the people and objects in `fixed` are described with the same words every time.
3. **Clips: HappyWan** 480P with audio. Clip *i* starts on still *i*. When the director says the action flows straight
   into the next clip (no place jump), the clip also ends on the next still (first and last frame mode). A clip may
   hold one cut to a moment that no still shows.
4. **Join:** ffmpeg, when it is installed.
5. **Film check** (`filmcheck.py`): measures the finished film for free (frozen, empty or speckled parts, missing pictures and
   cuts, length, sound), then Gemini looks at it in small questions (about 0.35 CNY; it never stops a film). The result is in
   `out/<name>/film-check.json`, with all the frames on one picture in `film-check.jpg`. The same clips are never paid twice.

```bash
python3 make_dream.py --dream-file dreams/m0597.txt                      # dry run: plan and cost, calls nothing
python3 make_dream.py --dream-file dreams/m0597.txt --yes --max-cny 11.5  # the paid run
python3 filmcheck.py out/<name>                                           # measure a finished film again, free
python3 -m unittest -v test_pipeline test_filmcheck                      # offline tests (fake APIs, no keys)
```

Options: `--style painted_fantasy` and `--people east_asia` are the dreamer's film choices (the same lists as the
website, in [`data/film-options.json`](../../data/film-options.json); `--list-options` prints them; default `auto`).
The style is described in plain genre words only (director rule 9a: never a film, game, studio or franchise name, never
their characters), and it is also added word for word to every still and clip prompt. The people choice sets how the
people the dream does not describe look, and the dreamer's hands (rule 9b: real, varied, everyday faces and clothes, no
stereotypes); places still follow the dream and rule 1a. A film keeps its choices: a re-run with other ones is refused.
`--choice key=id` (repeat it) adds the dreamer's other choices from the website's film card (rule 9c): `place` (where it
takes place), `tone` (light and mood; replaces the director's tone), `voice` (language of every voice), `recurring`
(the last clip ends on still 1, so the film loops), `age`, `gender` and `job` (eye height, hands and sleeves, one small
work object; still 1 then shows the dreamer's hands). Each is told to the director and also added word for word to every
still and clip prompt, so it reaches the pictures whatever the director writes. `python3 choices_report.py` writes the
exact prompt differences for each choice, from a real storyboard and with no paid call
([`docs/film-choices-prompt-diffs.md`](../../docs/film-choices-prompt-diffs.md)).
`--answer feel="..."` (repeat it, at most 3) adds what the dreamer answered to the questions before the film (rule 9e; ids:
`feel`, `odd`, `known`, `stranger`, `person`, `where`). The director turns each answer into something to see and hear in one
still, and the code adds that to the still and its clip. The answers stay out of the public title (written from the dream alone) and the public
storyboard. On the website the director asks its own questions instead (`askone`, `asktwo`, `askthree`) and leaves notes, which
`pipeline.run(brief=...)` gives to the storyboard. `--answer` works with `--only director`, so you can compare storyboards before you pay for a picture.
`--place "Havana, Cuba"` tells the director where the dreamer lives (rule 1a: when the dream names no place,
the streets and houses look like ordinary ones there). `--retry-failed` makes clips again that HappyWan failed
(failed tasks are not billed). `--redo-clip clip4` makes one finished clip again (paid, 0.30 CNY a second), with the film
check's advice added to its text; the old clip is kept. A clip that is really broken (frozen, empty) is made again once by
itself when you run the same command again with `--retry-failed`. The website uses the same pipeline through the film worker (`../worker/`).

Director rules added on 2026-12-13, after the Havana run: 1a (the dreamer's place), 3a (a chase looks back over the
shoulder at the pursuer) and 3b (what the dreamer only *felt* stays a blur at the edge of the view).

- **Cost (list price, checked 2026-12-22):** director and its critic ~0.3 CNY a round (usually 1-2 rounds), stills ~2.5 CNY
  (5 x ~$0.068), clips 6.00 CNY (20 s x 0.30), film check ~0.2. About 9 CNY. A film made before 22 Dec 2026 has 3 stills and cost about 7.7.
- **Cap:** before each paid step, spent + this step's worst case + the planned cost of the later steps must stay under
  `--max-cny`, or the run stops before that step. With a Token Plan key (`sk-sp-`) the storyboard is
  paid with plan credits. It is written down, but it does not count toward `--max-cny` (the owner's decision, 22 Dec 2026).
- **Resume:** `out/<name>/state.json` records every finished step, every cost and each HappyWan task id the moment it
  is created. Running the same command again continues and never pays for a step twice.
- **Keys:** `~/.config/dashscope/key` (Qwen4-Max and HappyWan) and `~/.config/gemini/key` (Nano Banana 3). They are
  read from the files only, never printed, and never put on a command line.
  A normal `sk-` key pays in money. A Token Plan key (`sk-sp-...`) goes to the Token Plan address and pays with the
  plan's Credits, so the CNY amounts of the director and the clips are then list prices. Its rules and what it does with
  your dreams: [`../worker/README.md`](../worker/README.md), "Keys".
- `out/` is gitignored. Use `git add -f` for results the user should see.
