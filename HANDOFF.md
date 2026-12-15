# OneDream handoff (2026-12-12, updated 2026-12-13)

> **2026-12-13:** the dream-clip pipeline is locked (`dreamclip/auto/`, PR #3) and wired into the website as
> **dream films** (`dreamclip/worker/` + `supabase/migrations/20261213000000_dream_films.sql`). The owner's own steps
> (accounts, keys, domain, turning films on) are in [`docs/OWNER-STEPS.md`](docs/OWNER-STEPS.md).

Written by Claude for Antigravity (agy) on the Mac Studio. Claude is away for a while, so you
[take over](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#134-take-over-the-task-decoupled-agent--engineering-handoff)
the project from here. This file replaces the 2026-12-09 handoff.

**Everything is merged on `main`.** No other branch holds work that `main` lacks
(`git branch -r --no-merged origin/main` prints nothing). Start from `main`.

## 0. First steps on the Mac Studio

```bash
cd /Users/lijia/Projects/one-world-one-dream
git status                      # if it shows changes you did not make, stop and ask the user
git fetch origin
git checkout main
git pull --ff-only origin main
```

The extra clones `/Users/lijia/Projects/banana-shots` and `/Users/lijia/Projects/i2v-test` are finished.
Their branches (`agy/banana-shots`, `agy/i2v-test`) are merged. You can leave them as they are.

`main` is now about 150 MB, because it holds the paid video clips (see section 2).

## 1. Standing rules (read first, follow always)

1. **Paid calls need a yes, every time.** Before ANY paid API call, tell the user what will run and what it
   will cost, then wait for an explicit "yes" that they write *after* that notice. Each new run needs its own yes.
   No "test" or "probe" create calls either: HappyWan accepts a task first and checks it later, so a probe can bill.
   Saving a key is not a yes. [Every call has its price.](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#217-every-call-has-its-price)
   A good cost notice says: what runs, how many (seconds, images, tokens), unit price, total, and the hard cap you
   will pass (`--max-cny`, `--yes`).
   - Paid: HappyWan / Model Studio (`~/.config/dashscope/key`), Gemini API Nano Banana 3 (`~/.config/gemini/key`),
     fal, Claude API, Voyage, any cloud plan upgrade.
   - Free: your own `image-generator` subagent (inside the user's plan), Blender, local tests, git.
2. **Keys never go in git, chat, logs, notes or commit messages.** Scripts read them from files on the Mac Studio:
   | Key | File | Notes |
   |---|---|---|
   | Model Studio (Beijing) | `~/.config/dashscope/key` | For `make_dream.py` by hand. On 2026-12-13 the user saved a Token Plan key (`sk-sp-`) here: Token Plan rules forbid scripts and app backends, so ask for a normal `sk-` key before a paid run. |
   | Model Studio for the website | `~/.config/onedream/dashscope-key` | Normal `sk-` key used by the film worker. The worker refuses `sk-sp-`. |
   | Supabase (film worker) | `~/.config/onedream/worker.env` | `SUPABASE_URL` and `SUPABASE_SECRET_KEY` |
   | Gemini API | `~/.config/gemini/key` | Billing is on (paid tier). |
   | fal | `~/.config/fal/key` | **Not saved yet.** T1 and T6 wait for it. |
   If a key ever leaks, tell the user at once so they can
   [rotate a leaked key](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2104-rotate-a-leaked-key).
3. **Merging is allowed.** The user said (2026-12-12): "you are authorized to merge whenever you want".
   Work on a branch `agy/<task>`, run the tests, then merge into `main`. Never force-push `main` and never rewrite
   history that is already pushed.
4. **One heavy job at a time.** The Mac Studio often runs a long training job with high memory use, so it can
   [strain under](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#177-strain-under--put-a-strain-on-computememory)
   a big Blender render. Keep Blender light. Use a separate clone for long jobs, because branch checkouts in the
   shared tree clash.
5. **Write simply.** The user writes in non-native English. Keep replies short and plain. They like their own
   lexicon phrases used and linked: https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md
6. **Outputs:** `out/` folders are gitignored. Use `git add -f` for results the user should see. Keep every file
   under 50 MB. Never commit `.env`, `__pycache__` or `node_modules`.

## 2. What is on `main`

| Folder / file | What it is | How to run or test |
|---|---|---|
| `index.html`, `js/`, `data/` | The dream globe game (MVP, requirements 1-12, 1,000 mock dreams) | `python3 -m http.server 8000` |
| `dreamwalk.html`, `js/walk.js` | First-person dream walk engine (hold Space, tone slider, 360° look-around) | same server, `/dreamwalk.html` |
| `cliffdream.html`, `js/cliffdream.js` | Sample 3D game made from the cliff-wave clip | `/cliffdream.html` |
| `maskdream.html`, `js/maskdream.js` | Sample 3D game made from the masked-street clip | `/maskdream.html` |
| `assets/` | Your T2 trees, T4 props, T5 effects, cliff and masked-street assets, previews | see `ANTIGRAVITY.md` |
| `web/`, `supabase/` | **The real website, phase 1**: Next.js 16.5 + Supabase (PR #1). Setup steps in `web/README.md` | `cd web && npm ci && npm run dev`; `npm run test:db`; `node tests/e2e.cjs` (local Supabase: `tests/local-supabase/start.sh`, needs Docker) |
| `dreamclip/` | Dream text → Claude storyboard → HappyWan video. Paid steps need `--yes` | `cd dreamclip && npm ci && npm test` (offline fakes) |
| `dreamclip/auto/` | **The locked pipeline**: Qwen4-Max director → Nano Banana 3 stills → HappyWan first/last-frame clips → join, cost cap, resume | `python3 dreamclip/auto/make_dream.py --dream-file f` (dry run); `python3 -m unittest test_pipeline` |
| `dreamclip/worker/` | **Film worker**: makes the films people ask for on the website with the pipeline above; uploads to Supabase Storage | `python3 worker.py` (status), `--fake --once` (local test), `install-mac.sh` (live, launchd). See its README |
| `docs/OWNER-STEPS.md` | The owner's own to-do list (accounts, keys, domain, turning films on, decisions) | |
| `docs/LEARNING-LOG.md` | Project summary + dated log of lessons. Add an entry (see its top) when a thread learns something new | |
| `dreamclip/clips/` | The 3 paid clips (cliff-wave 720P, grandmother-flying 720P, masked-street 480P), prompts, frame sheets | |
| `dreamclip/i2v/` | HappyWan first-frame test: Nano Banana 3 stills as start frames. `out/` = the 3 billed segments, `results/` = joined clip + old-vs-new side-by-side | `python3 dreamclip/i2v/run_i2v.py` (dry run; billed run needs `--yes --max-cny N`) |
| `banana/` | Nano Banana 3 cliff stills. `out/` = route A (Gemini API, $0.195), `out-agy/` = route B (your image-generator, free) | `python3 banana/make_shots.py --yes` (paid) |
| `video3d/` | 20 s film of the cliff dream, made only with Blender + Python. `output/` has the mp4 | see `video3d/README.md` (Blender 4.5+, ~1.5-2 h on 4 cores) |
| `.claude/skills/` | Blender skills pack (arjun988/blender-skills @7b6c2b1, MIT) | |
| `docs/product-architecture.md` | Copy of the product plan (stack, costs, phases). The live Claude Doc wins if they differ | |
| `docs/images/` | Quality before/after sheets, clip-vs-game sheet | |
| `ANTIGRAVITY.md` | Asset rules + tasks T1-T6 + the shared log | |
| `storyboard/`, `scripts/` | Old storyboard v1 (obsolete), data and Blender scripts | |

Tag `interactive-3d-v1` (commit 10b4e32) = the saved interactive game from before the video work.

## 3. Claude artifacts (claude.ai links, private to the user)

Only Claude can republish these. Don't try to edit them; change the code in git instead.

- Main game: https://claude.ai/artifact/FxLKdMZbnLvpAS62cYHqEX (its `/_blob/` model map: `js/model-urls.artifact.js`)
- Dream walk prototype: https://claude.ai/artifact/TUgc5hT3y55N8Y1BoiL8jn
- Dream to clip (storyboard step): https://claude.ai/artifact/4RJUvSxLRJSgqur93CdbNc
- Cliff dream game: https://claude.ai/artifact/WdijZ77pGTAXYgnmW5Ete1
- Masked street dream game: https://claude.ai/artifact/KUwNzqe5nPwERLk7EHopPq (model map: `js/model-urls.mask-artifact.js`)
- Product architecture plan (Claude Doc): https://claude.ai/artifact/E23BNgZhGzf7n3ydwTzxyV (copy: `docs/product-architecture.md`)

## 4. Decisions so far

- **Stack:** Next.js on Vercel; Supabase (Postgres + Auth + row rules); pgvector + Voyage `voyage-4` embeddings;
  Inngest harness; one MCP server on Fly.io (storyboard, video, 3D game services, holds the Claude and HappyWan keys);
  videos in Cloudflare R2; Langfuse logs. Recommendations in SQL (0.7 similarity + 0.2 tone + 0.1 likes).
- **Pricing (decided 2026-12-14, replaces the 99 CNY for 10 plan):** every new user gets **1 free dream**; then
  **5 dreams for $6.99** or **8 for $9.99**, paid with **Stripe** (`/buy`, `web/lib/packs.ts`, webhook adds the
  credits once; see `docs/OWNER-STEPS.md` part J). One credit = one dream made into a video; posting text is free.
  Stripe can't open an account for a mainland China business: real payments need a business in a Stripe country.
- **Video:** model `happywan` (not `happywan-prime`, which is dearer in Beijing), 480P, Beijing price 0.30 CNY per
  output second, so a 20 s clip = 6 CNY. The user said 720P (12 CNY per clip) is too expensive. Failed tasks are free.
- **3D game in the product is data-driven:** Claude writes scene settings JSON for `js/walk.js`, never code.
  The cliff and masked-street games stay as hand-tuned showcase samples.
- **Privacy:** dreams are private by default, a consent box comes before the first save, ethnicity is optional and
  never used for matching.
- **Cost gate in the product:** each video waits for a click ("This video costs about 6 CNY. Make it?"), so we
  [gate the video behind a yes](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2190-gate-a-behind-b);
  monthly budget per service, per-visitor daily limits, provider spend limits.

- **Pipeline (decided 2026-12-12/13):** Qwen4-Max is the director; Nano Banana 3 stills are the start frames;
  HappyWan 480P clips; about 7.7 CNY per 20 s film. Locked in PR #3.
- **Dream films on the site (2026-12-13):** a Supabase queue + a film worker on the Mac Studio for the pilot, instead of
  Inngest + an MCP server on Fly.io (fewer accounts; the worker can move to a server later). Films start closed until the
  owner sets `film_settings.films_open`.

**Open decisions (the user's to make, don't decide them):** Beijing vs Singapore video region; ethnicity options and
minimum age; which business sells through Stripe (US via Atlas, or Hong Kong / Singapore); Inngest vs Temporal (only if the pilot outgrows the film worker).

## 5. Where things stand (2026-12-13, 12:30 UTC)

| Work | State | Waiting for |
|---|---|---|
| Website phase 1 (`web/`) | Built, tested locally, merged (PR #1) | **The user**: `docs/OWNER-STEPS.md` steps 4-9 (Supabase + Vercel, free) |
| Dream pipeline (`dreamclip/auto/`) | Locked (PR #3). First run: Havana dream, 7.68 CNY. Director rules 1a/3a/3b added 2026-12-13 (place, chase looks back, "felt" at the edge) | Nothing |
| Dream films on the site | Built and tested locally with a fake worker (no AI): queue, credits, limits, retries, daily cap, private storage, player | **The user**: OWNER-STEPS steps 1-3, 5-6, 15-17; the first real film is their yes (`films_open`) |
| Domain for China, email | Not started | **The user**: OWNER-STEPS steps 10-14 |
| T1 textures, T6 nightly dream objects | Not started | [Blocked on](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#137-blocked-on-x-vs-hit-a-wall--hit-a-snag) the fal key in `~/.config/fal/key` |
| T3 people | Not started | fal key + the user's go |

## 6. Next steps, in order

1. **Help the user through `docs/OWNER-STEPS.md`** (free until step 17). Then check on the real site: sign up, write
   a dream, `/setup` green, samples loaded, the film worker checks in.
2. **First real dream film, only after the user sets `films_open`** (that is their yes, about 7.7 CNY). Watch
   `~/Library/Logs/onedream-film-worker.log` and the `cost_ledger` table; report the cost.
3. **Phase 2, Similar Dream (~1 week).** New migration with a pgvector column; embeddings for new dreams; a one-time run
   for the 1,000 samples (needs a key and the user's yes); search that can
   [fall back to](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#231-fall-back-to-) `js/match.js`.
   Model Studio's text embeddings would reuse the same key (cheaper set-up than Voyage); that is the user's choice.
4. **Launch prep:** delete-my-account button, privacy policy draft (dream text goes to Alibaba Cloud and Google when a
   film is made), minimum age, payments once the user picks a provider, Vercel Pro and Supabase Pro (paid: yes first).
   Then [run a pilot](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2170-run-a-pilot--pilot-project)
   with about 10 friends.
5. **Assets when the fal key is saved:** T1 textures, then T6 nightly dream objects (see `ANTIGRAVITY.md`;
   cost notice first, e.g. ~$3 for T1).

## 7. How to report back

- Add one line per finished task to the **Log** in `ANTIGRAVITY.md` (`date · Antigravity · what, branch, commit`).
- Tell the user in plain words what changed and what it cost (if anything).
- When Claude comes back, it reads this file, the `ANTIGRAVITY.md` log and `git log` to
  [bring itself up to speed](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2183-bring-someone-up-to-speed--bring-someone-up-to-date).
  Keep both files true.
