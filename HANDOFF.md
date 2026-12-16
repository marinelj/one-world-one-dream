# OneDream handoff (2026-12-16)

Written by Claude for Antigravity (agy) on the Mac Studio. Claude is away for a while, so you
[take over](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#134-take-over-the-task-decoupled-agent--engineering-handoff)
the whole project from here. This file replaces the 2026-12-12 handoff.

**Everything is on `main`.** No other branch holds work that `main` lacks
(`git branch -r --no-merged origin/main` prints nothing). The last 3 open pull requests (#11 Google / Apple sign-in,
#18 quiet Discover filters, #19 Cloudflare) came in with the handoff merge. Start from `main`.

**Big change since the last handoff: the website is live**, at https://onedream-delta.vercel.app, and
**every merge into `main` deploys it** (Vercel builds production from `main`). Read rule 3 before you merge anything.

## 0. First steps on the Mac Studio

```bash
cd /Users/lijia/Projects/one-world-one-dream
git status          # changes you did not make? commit them on a branch agy/mac-leftovers, push, tell the user
git fetch origin
git checkout main
git pull --ff-only origin main
```

The repo is about 210 MB, because it holds the paid video clips and the screenshots (see section 3).

## 1. Two machines

| Machine | What lives there | Who uses it |
|---|---|---|
| **Mac Studio** (you) | This repo, Blender, the dream-clip pipeline, the future **film worker** (`dreamclip/worker/`), keys for Model Studio and Gemini | You |
| **MacBook Air** | The **site keys** in `~/.config/onedream/` (Supabase, Vercel, Stripe test key, webhook secret, later the Cloudflare token) and the setup scripts in `scripts/site-setup/` | The user; Claude used it through Remote Control |

Site setup scripts (`setup_supabase.py`, `setup_vercel.py`, `setup_stripe.py`, `setup_cloudflare.py`) must run **on
the Air**, where the keys are. Give the user the exact command to run there. Don't copy key files between machines
without the user's yes. The Air sleeps often: run things in the foreground once the user says it is awake.

## 2. Standing rules (read first, follow always)

1. **Paid calls need a yes, every time.** Before ANY paid API call, tell the user what will run and what it will cost,
   then wait for an explicit "yes" that they write *after* that notice. Each new run needs its own yes. No "test" or
   "probe" create calls either: HappyWan accepts a task first and bills later.
   [Every call has its price.](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#217-every-call-has-its-price)
   A good cost notice says: what runs, how many (seconds, images, tokens), unit price, total, and the hard cap you
   pass (`--max-cny`, `--yes`).
   - Paid: HappyWan and Qwen4-Max (Model Studio), Gemini API Nano Banana 3, fal, Claude API, any plan upgrade
     (Vercel Pro, Supabase Pro, Workers Paid, Apple Developer Program), real Stripe payments.
   - Free: your own `image-generator` subagent (inside the user's plan), Blender, local tests, git, Stripe **test** mode.
2. **Keys never go in git, chat, logs, notes or commit messages.** This repo is **public**. Scripts read keys from files:
   | Key | File | Machine |
   |---|---|---|
   | Model Studio (Beijing), by hand | `~/.config/dashscope/key` | Mac Studio. On 2026-12-13 it held a Token Plan key (`sk-sp-`): Token Plan rules forbid scripts and app backends, so ask for a normal `sk-` key before a paid run. |
   | Model Studio for the film worker | `~/.config/onedream/dashscope-key` | Mac Studio. Normal `sk-` key; the worker refuses `sk-sp-`. |
   | Supabase for the film worker | `~/.config/onedream/worker.env` | Air now; copy to the Mac Studio is owner step 6 |
   | Gemini API | `~/.config/gemini/key` | Mac Studio (billing on) |
   | fal | `~/.config/fal/key` | **Not saved yet.** T1, T3 and T6 wait for it. |
   | Site keys (Supabase, Vercel, Stripe test, webhook secret, Cloudflare later) | `~/.config/onedream/` | Air |
   If a key ever leaks, tell the user at once so they can
   [rotate a leaked key](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2104-rotate-a-leaked-key).
3. **Merging is allowed, and a merge goes live.** The user said (2026-12-12): "you are authorized to merge whenever you
   want". Work on a branch `agy/<task>`, run the tests, open a pull request,
   [squash and merge](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#119-squash-and-merge--rebase-onto-main).
   Because `main` deploys the live site, **don't [assume](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#475-assume)
   a merge worked**: after it, open the changed page on the live site (or `curl` a new file) and check it. Never
   force-push `main`, never rewrite pushed history. A new SQL file in `supabase/migrations/` does **not** reach the live
   database by itself: the user runs `python3 setup_supabase.py migrate` on the Air (each file runs once).
4. **Owner steps are a numbered list.** The user asked to be "explicitly told my work". Their steps live in
   [`docs/OWNER-STEPS.md`](docs/OWNER-STEPS.md): where to click, what to paste, and a ✅ when done. Keep it true. Ask for
   their help [only where user intervention is needed](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#123-only-where-user-intervention-is-needed).
5. **One heavy job at a time.** The Mac Studio often runs a long training job with high memory use. Keep Blender light.
   Use a separate clone for long jobs, because branch checkouts in the shared tree
   [clash](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#4288-clash).
6. **Write simply.** The user writes in non-native English. Keep replies short and plain, lead with the result, and send
   a picture of each screen you changed. They like their own lexicon phrases used and linked:
   https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md
7. **Quiet controls.** The user's UI rule (2026-12-15): controls above a list must stay small and quiet, so they never
   [bury the lead](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#1170-bury-the-lead-or-bury-the-lede--bury-an-exception).
   Check every control above every list, not only the one you just built.
8. **Original art only.** Film styles and the painted look use plain genre words; never a franchise's names,
   characters, logos, fonts or music.
9. **Outputs:** `out/` folders are gitignored; use `git add -f` for results the user should see. Keep every file under
   50 MB. Never commit `.env`, `__pycache__` or `node_modules`.
10. **Learning log.** When you learn something new (a cost, a rule that fixed a mistake, a launch fact), add a dated entry
    to [`docs/LEARNING-LOG.md`](docs/LEARNING-LOG.md) in the same pull request.

## 3. What is on `main`

| Folder / file | What it is | How to run or test |
|---|---|---|
| `index.html`, `js/`, `data/` | The dream globe (painted "dawn meadow" look, one flag per country, Discover / Share / Same dream tabs, place read from the dream's words) | `python3 -m http.server 8000` |
| `web/` | **The live website**: Next.js 16.5 + Supabase. Serves the globe plus `/login` (email, Google / Apple hidden until on), `/buy` (Stripe packs), `/setup` (health page), `/walk`, `/cliff`, `/street`. `web/README.md` has setup and the Cloudflare settings | `cd web && npm ci`; `npm run typecheck`; `npm run test:unit`; `npm run build`; DB tests need Docker: `tests/local-supabase/start.sh` then `npm run test:db` and `node tests/e2e*.cjs` |
| `web/wrangler.jsonc`, `web/open-next.config.ts` | Cloudflare Workers build (OpenNext) for the move off Vercel | `npx opennextjs-cloudflare build` |
| `supabase/migrations/` | 7 SQL files, **all applied to the live database** (foundation, dream films, film options, same-dream recs, film choices, film picks, dream packs) | `setup_supabase.py migrate` on the Air |
| `scripts/site-setup/` | Setup scripts for Supabase, Vercel, Stripe, Cloudflare and the Apple secret. Run on the Air | see its README; `setup_stripe.py` and `setup_cloudflare.py` have `--check` (reads only) |
| `dreamclip/auto/` | **The locked film pipeline**: Qwen4-Max director → Nano Banana 3 stills → HappyWan 480P first/last-frame clips → join. About 7.7 CNY per 20 s film. Film choices go word for word into every prompt | `python3 dreamclip/auto/make_dream.py --dream-file f` (dry run); paid run: `--yes --max-cny 7.8`; `python3 -m unittest test_pipeline` |
| `dreamclip/worker/` | **Film worker**: makes the films people ask for on the site, uploads them to Supabase Storage | `python3 worker.py` (status), `--fake --once` (local test), `install-mac.sh` (live, launchd). See its README |
| `dreamclip/clips/`, `dreamclip/i2v/results/`, `dreamclip/auto/out/m0597/` | The paid clips so far, the start-frame tests, the first automated film (Havana dream, 7.68 CNY) | |
| `dreamwalk.html`, `cliffdream.html`, `maskdream.html` | Dream walk engine and the 2 hand-tuned sample games | same server |
| `assets/` | Your T2 trees, T4 props, T5 effects, painted globe texture, flags, Pip the moth, previews | see `ANTIGRAVITY.md` |
| `banana/`, `video3d/` | Nano Banana 3 cliff stills; the 20 s Blender-only cliff film | see their READMEs |
| `docs/OWNER-STEPS.md` | The user's own steps, parts A-K | |
| `docs/LEARNING-LOG.md` | Project summary + dated lessons | |
| `docs/images/` | Screenshots and before/after sheets of every feature (packs, sign-in, same dream, filters, places, flags, films, restyle) | |
| `docs/restyle-moodboard/` | The painted-look mood board page and its CSS prototype | open `index.html` |
| `docs/product-architecture.md`, `docs/film-choices-prompt-diffs.md` | Product plan copy; proof that film choices change the prompts | |
| `ANTIGRAVITY.md` | Asset rules, tasks T1-T6 and the shared log | |

Tag `interactive-3d-v1` (commit 10b4e32) = the saved interactive game from before the video work.

## 4. The live site

- **Site:** https://onedream-delta.vercel.app (Vercel Hobby, team `marine-team`, project `onedream`, root `web`,
  functions in Tokyo). Linked to GitHub: a push to any branch makes a preview (login-protected), a merge to `main`
  deploys production. Previous good deploys can be promoted back in the Vercel dashboard.
- **Database:** Supabase project `onedream` in Tokyo (`ap-northeast-1`), Free plan, 1,000 sample dreams. Free projects
  pause after about 7 days without visits. Built-in email sends only about 2 mails an hour (part E: Resend).
- **Films:** closed (`film_settings.films_open = false`). Opening them is the user's yes to paid calls (step 17).
- **Stripe:** **test mode** is live and was tested (step 41, 15 Dec). Test buying closes by itself while films are
  open. Real payments need steps 42-43 and the site on Cloudflare first.
- **Sign-in:** email works. Google and Apple buttons stay hidden until the user switches them on in Supabase, so the site
  [degrades gracefully](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#157-degrade-gracefully).

## 5. Claude artifacts (claude.ai links, private to the user)

Only Claude can republish these. Don't edit them; change the code in git instead.

- Main game: https://claude.ai/artifact/FxLKdMZbnLvpAS62cYHqEX
- Dream walk prototype: https://claude.ai/artifact/TUgc5hT3y55N8Y1BoiL8jn
- Cliff dream game: https://claude.ai/artifact/WdijZ77pGTAXYgnmW5Ete1
- Masked street dream game: https://claude.ai/artifact/KUwNzqe5nPwERLk7EHopPq
- Product architecture plan: https://claude.ai/artifact/E23BNgZhGzf7n3ydwTzxyV (copy: `docs/product-architecture.md`)
- Painted restyle plan: https://claude.ai/artifact/NHjfpgaqDLziwiEngpHr9F
- Painted mood board: https://claude.ai/artifact/K4YkgaFVAfDeMMZk1KbrTd (copy: `docs/restyle-moodboard/`)

## 6. Decisions so far

- **Pricing (2026-12-14):** 1 free dream for every new account, then **5 for $6.99** or **8 for $9.99**, via Stripe
  hosted Checkout (prices only in `web/lib/packs.ts`). One credit = one dream made into a film; posting text is free.
- **Hosting (2026-12-15):** move from Vercel Hobby (non-commercial only) to **Cloudflare Workers Free** before the first
  real sale. Vercel stays live until Cloudflare is checked. Card entry stays on Stripe's page (Cloudflare's free terms).
  If requests hit the 10 ms CPU limit, [fall back to](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#231-fall-back-to-)
  Workers Paid ($5 a month), only with the user's yes.
- **Film pipeline (2026-12-12/13):** Qwen4-Max is the director (not Claude); Nano Banana 3 stills; HappyWan 480P
  (720P is too expensive); ~7.7 CNY per 20 s film. Films run on the Mac Studio film worker from a Supabase queue
  (no Inngest / Fly.io for the pilot). Caps: 7.8 CNY per film, 40 CNY a day, 10 films a day, 2 per person.
- **Film card choices:** style (plain genre words), faces and people, place, tone, voices, recurring, age, gender, work.
  Each goes word for word into every still and clip prompt. The card remembers each dreamer's picks.
- **Same dream:** best match = 0.6 similarity + 0.25 item-item CF + 0.1 likes + 0.05 freshness, in SQL, free; 6 sorts.
- **Look:** painted "dawn meadow" (parchment, deep ocean blue, brass buttons), Pip the dream moth as guide.
- **Globe:** one flag per country with a count; **Taiwan shows a neutral pennant** (the user's choice).
- **Sign-in:** Google now (free), Apple later (Apple Developer Program, 99 USD a year). Google is blocked in mainland
  China without a VPN, so email sign-in stays.
- **Privacy:** dreams are private by default, consent box before the first save, ethnicity optional and never used for
  matching. "Faces and people" is server-only data.

**Open decisions (the user's to make, don't decide them):** which business sells through Stripe (US via Atlas, or Hong
Kong / Singapore); a domain (works better in China than `*.vercel.app` / `*.workers.dev`); minimum age (14 suggested
under PIPL); Beijing vs Singapore video region; when to do restyle steps 3-4; Apple sign-in; Workers Paid only if needed.

## 7. Where things stand (2026-12-16, 05:00 UTC)

| Work | State | Waiting for |
|---|---|---|
| Live site (globe, sign-up, dreams, same dream, places, flags, film card, `/buy` test mode) | Live on Vercel | Nothing |
| Quiet Discover filters, Google / Apple buttons, Cloudflare build files | On `main` with this handoff; deploys on Vercel by itself | Check the live site once (next step 1) |
| Move to Cloudflare | Code and script ready (`setup_cloudflare.py`) | **The user**: OWNER-STEPS 45-47, then 48 from the Air, 49 test, 50 switch (their yes), 51 delete Vercel a week later |
| Google sign-in | Built, hidden | **The user**: OWNER-STEPS 19-25 (20 minutes, free) |
| Apple sign-in | Built, hidden | The user's later yes (99 USD a year), steps 26-33 |
| Stripe real payments | Test mode done | **The user**: steps 42 (business) and 43 (yes), after Cloudflare |
| Dream films | Built, tested with fakes only; all SQL applied | **The user**: steps 1-3 (keys), 6 (worker.env to the Mac Studio), 15-17; first real film = their yes (~7.7 CNY) |
| Email for friends (Resend) and a domain | Not started | **The user**: steps 10-14 |
| Painted restyle steps 3-4 (Wayfarer + Pip in 6 poses; painted filter for the walk pages) | Not started | The user's go |
| Similar dream with embeddings (phase 2) | Not started | A key and the user's yes for the seed run |
| T1 textures, T3 people, T6 nightly dream objects | Not started | [Blocked on](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#137-blocked-on-x-vs-hit-a-wall--hit-a-snag) the fal key |

## 8. Next steps, in order

1. **Check the deploy of this handoff merge:** open https://onedream-delta.vercel.app, `/login`, `/buy` and `/setup`;
   the Discover tab should show one small "Filters" line. If anything broke, promote the previous Vercel deploy and tell
   the user.
2. **Cloudflare (part K):** help the user with steps 45-47. Then they run `python3 setup_cloudflare.py --check` and
   `python3 setup_cloudflare.py` on the Air; the script will
   [handle the heavy lifting](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#160-handle-the-heavy-lifting).
   [Walk through the end-to-end flow](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2110-walk-through-the-end-to-end-flow)
   on the Workers site (sign in, globe, a dream, `/buy` with card 4242), then
   [switch over to](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2103-switch-over-to) it
   (`--make-main`) only after the user's yes.
3. **Google sign-in** (part H) and **email** (part E) before inviting friends.
4. **Dream films:** keys (part A), `worker.env` on the Mac Studio (step 6), then part F. Watch
   `~/Library/Logs/onedream-film-worker.log` and the `cost_ledger` table during the first real film; report the cost.
5. **Going live with Stripe** (steps 42-43), then
   [run a pilot](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2170-run-a-pilot--pilot-project)
   with about 10 friends. Before the pilot: a delete-my-account button and a privacy policy draft (dream text goes to
   Alibaba Cloud and Google when a film is made).
6. **When the user says go:** restyle steps 3-4; phase 2 embeddings; T1 / T6 once the fal key is saved (cost notice
   first, e.g. ~$3 for T1).

## 9. How to report back

- Add one line per finished task to the **Log** in `ANTIGRAVITY.md` (`date · Antigravity · what, branch, commit`).
- Tell the user in plain words what changed and what it cost (if anything).
- Keep `HANDOFF.md`, `docs/OWNER-STEPS.md` and `docs/LEARNING-LOG.md` true. When Claude comes back, it reads them, the
  `ANTIGRAVITY.md` log and `git log` to
  [bring itself up to speed](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2183-bring-someone-up-to-speed--bring-someone-up-to-date).

The project is [in your capable hands](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#172-in-your-capable-hands).
