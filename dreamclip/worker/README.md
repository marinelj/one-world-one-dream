# Film worker (`dreamclip/worker/`)

The film worker turns website dreams into films. When a dreamer presses **Make my dream film** on the website,
Supabase spends 1 dream credit and puts the film in line (`request_dream_film`). The worker, running on a computer that
holds the AI keys (for now the Mac Studio), takes the oldest film in line, runs the locked pipeline
(`../auto/pipeline.py`: Qwen4-Max director, Nano Banana 3 stills, HappyWan clips, ffmpeg join), uploads the film and
its poster to the private Supabase Storage bucket `films`, and marks it done. The dream page shows it right away.
Before the upload it checks the finished film (`../auto/filmcheck.py`). A broken film (frozen, empty or speckled parts, a
picture that never appears, no sound) is not uploaded: the try fails, and the next try makes the broken clip again, once.
In a film since 24 Dec 2026 that is one leg of the shot, about 1 CNY. A one-shot film made as one video (started on 23 or 24 Dec 2026) is
never made again by itself, because that costs the whole video.
Softer doubts, such as another room, are only written in the log ("LOOK AT IT"), and the film goes online.

```
browser ──request_dream_film──▶ Supabase (dream_films: queued) ◀──claim_dream_film── worker (Mac Studio)
   ▲                                   │                                               │ Qwen4-Max, Nano Banana 3,
   └────── signed link to the film ◀───┴──── films bucket ◀──── film.mp4, poster.jpg ──┘ HappyWan, ffmpeg
```

## Run it

```bash
python3 worker.py                              # status only: films open?, films in line, costs in 24 h. No AI.
python3 worker.py --fake --once                # test against a LOCAL Supabase: ffmpeg makes a fake film, no AI
bash install-mac.sh --daily-cap-cny 40         # the real worker, in the background (launchd), LIVE: paid AI calls
bash install-mac.sh stop                       # stop it
tail -f ~/Library/Logs/onedream-film-worker.log
```

## Film choices

The dreamer picks a **film style** and **faces and people** on the film card (lists in
[`data/film-options.json`](../../data/film-options.json)). `request_dream_film(p_dream_id, p_style, p_people)` keeps the
style on `dream_films.style` (anyone who can see the film may see it) and the people choice on `film_jobs.people`
(server only: it can hint at the dreamer's own background). `claim_dream_film` hands both to the worker, which passes
them to the pipeline. A retry keeps the first choices. After adding a choice to the JSON file, `git pull` on the worker's
computer too: a film with a choice the worker doesn't know fails before any paid step (and can be tried again free).

## The dreamer's answers

The film director asks up to 3 questions about the dream on the film card. The website saves the answers in `film_picks.answers`
and the director's notes from that talk in `film_picks.brief`
(only the dreamer can read them), and the worker reads them itself just before the storyboard, so the request and claim
functions did not change. The log shows only which questions were answered, never the words. When the column does not exist yet,
the worker makes the film without answers. When reading them fails for another reason, the film stops before any paid step.
A redraw uses the answers as they are at that moment.

## Money safety

| Guard | Where | Default |
|---|---|---|
| Films closed until the owner opens them | `film_settings.films_open` in Supabase | closed |
| One credit per film; a failed film is tried again free, at most 3 tries | `request_dream_film`, `claim_dream_film` | |
| Films one person can start in 24 h | `film_settings.per_user_daily_limit` | 2 |
| Films the whole site can start in 24 h | `film_settings.daily_limit` | 10 |
| Most one film can cost (stops before the step that would pass it) | `--max-cny` | 11.5 CNY, plus 3.2 for each redraw (at most 2) |
| Most all films can cost in 24 h (no new film starts above it) | `--daily-cap-cny` | 40 CNY |
| A finished step is never paid twice | the pipeline's `state.json` in the work folder | |

When a dream or an account is deleted, the worker removes that film's stored files and its work folder on this computer
(at most once an hour, while it runs). It only touches folders whose `database.txt` names the Supabase it works for.

Every cost is written to the `cost_ledger` table (list price, CNY) as soon as a step ends. To see the last 30 days:
Supabase > SQL Editor > `select date(created_at), sum(cny) from cost_ledger group by 1 order by 1 desc;`

To stop all films at once: set `films_open` to false in Supabase (Table Editor > `film_settings`), or
`bash install-mac.sh stop`. Films already in line wait; nothing is lost.

## Keys

Keys stay in files on the worker's computer, never in git, chat or logs.

| File | What | How to make it |
|---|---|---|
| `~/.config/onedream/worker.env` | `SUPABASE_URL=https://xxxx.supabase.co` and `SUPABASE_SECRET_KEY=sb_secret_...` | Supabase > Settings > API Keys |
| `~/.config/onedream/dashscope-key` | A Model Studio key (Beijing) for Qwen4-Max and HappyWan: normal (`sk-...`) or Token Plan (`sk-sp-...`), see below. `DASHSCOPE_KEY_FILE` points to another file | Model Studio console > API Key > Create |
| `~/.config/gemini/key` | Gemini API key for Nano Banana 3 (already saved on the Mac Studio) | |

The two kinds of key (checked 22 Dec 2026 on Alibaba's own pages):

| | Normal key `sk-...` | Token Plan personal key `sk-sp-...` |
|---|---|---|
| Qwen4-Max and HappyWan | Yes | Yes, both, on the Token Plan address (the pipeline picks it by the key) |
| Paid with | Money: about 6.5 CNY of a film's 9 | The plan's monthly Credits. When they run out, calls stop; nothing is billed on top |
| Price of a video | 0.30 CNY a second (480P) | [Not published](https://help.aliyun.com/zh/model-studio/token-plan-video-generation): the console's usage page shows it after each task |
| Rules | Apps and scripts are fine | [Interactive use in coding and agent tools only](https://help.aliyun.com/zh/model-studio/token-plan-permissions-and-usage), and only by the subscriber. Other use can suspend the plan or block the key |
| The dreams you send | [Never used to train models](https://help.aliyun.com/zh/model-studio/privacy-notice) | [Used to improve Alibaba's models](https://help.aliyun.com/zh/model-studio/token-plan-permissions-and-usage), the films too |

Because of the last row, the worker takes a Token Plan key only together with one account's id, and never sends another
dreamer's words with it: a film of someone else's goes back in line untouched.

```bash
export DASHSCOPE_KEY_FILE=~/.config/dashscope/key                       # the key stays where it is
ME="--live --once --allow-token-plan --only-dreamer <account id>"
python3 worker.py $ME --dream <dream id>                                # paid: storyboard and 5 pictures, then it stops
python3 worker.py $ME --dream <dream id> --redraw "what to change"      # paid: 5 new pictures (at most twice)
python3 worker.py $ME --dream <dream id> --confirm                      # paid: the video
```

`--dream` works while films are closed for visitors (`films_open` = false) and spends no dream credit. It follows the
website's rules: pictures first, then the dreamer's yes. Each of these lines is a paid run, so say the cost and wait for
the owner's yes before each one. For an always-on worker, see the next part.

### The owner's start button

While films are closed, the owner's own film card has a start button (`20261223150000_own_films.sql`). It needs the worker
in the background on the Mac Studio:

```bash
DASHSCOPE_KEY_FILE=~/.config/dashscope/key bash install-mac.sh --daily-cap-cny 40 --allow-token-plan --only-dreamer owner
```

`owner` is the one account in the table `film_question_dreamers`. The worker takes only that account's films and stops
twice to ask: after the storyboard (the card shows the price of the 5 pictures) and after the pictures (the price of the
video). Nothing paid in money starts without a press on a button that names the price. `confirm_dream_film` gets the step
the page showed, so an old page can't say yes to something else. While the pictures are drawn, the money for the video
is kept free: redraws stop at `--max-cny` minus 6.20 CNY.

With a Token Plan key, the CNY amounts of the director and the clips in `cost_ledger` are list prices, not money. The
daily cap counts them, so it also limits how fast the Credits go. The cap of one film counts the pictures and the clips,
but not the storyboard (the owner's decision, 22 Dec). If the Credits run out or the key is refused, the film goes
back in line without losing a try, and the worker looks again after 30 minutes.

Save them from the clipboard, so they never appear on screen (copy the value first, then run the line):

```bash
mkdir -p ~/.config/onedream && chmod 700 ~/.config/onedream
printf 'SUPABASE_URL=%s\n' "$(pbpaste)" > ~/.config/onedream/worker.env           # after copying the Project URL
printf 'SUPABASE_SECRET_KEY=%s\n' "$(pbpaste)" >> ~/.config/onedream/worker.env   # after copying the secret key
pbpaste > ~/.config/onedream/dashscope-key                                        # after copying the sk- key
chmod 600 ~/.config/onedream/*
```

## Tests

`python3 -m unittest test_worker` (in this folder) checks the key rules, whose dreams are filmed and what happens when
Credits run out, with no network. `web/tests/films.test.mjs` (in `npm run test:db`) and `web/tests/e2e-films.cjs` and `e2e-own.cjs` run the worker with `--fake` against a
local Supabase in Docker (`web/tests/local-supabase/start.sh`): the queue, credits, limits, retries, the daily cap,
private storage and signed links, and the browser flow. They never call an AI service.
`python3 -m unittest test_answers` checks how the worker reads the answers.
