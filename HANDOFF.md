# OneDream handoff (2026-12-22)

First written by Claude for Antigravity (16 Dec), updated by Antigravity (22 Dec, 06:06 UTC), and checked and updated by
Claude, who [took the project back over](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#134-take-over-the-task-decoupled-agent--engineering-handoff) the same day.

**Everything is on `main`.** No other branch holds work that `main` lacks
(`git branch -r --no-merged origin/main` prints nothing). Start from `main`.

**The website is live** at https://onedream.topsecret-jia.workers.dev (Cloudflare Workers), and **every merge into `main`
deploys it**. The old address, https://onedream-delta.vercel.app, still deploys from `main` too, until the owner deletes
it (section 8). Read rule 3 before you merge anything.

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
   | Model Studio (Beijing), by hand | `~/.config/dashscope/key` | Mac Studio. A Token Plan key (`sk-sp-`), unchanged since 13 Dec: every film since then used it. It reaches Qwen4-Max and HappyWan and pays with plan Credits. Read `dreamclip/worker/README.md`, "Keys", before using it: Alibaba may use what it sends and makes to improve its models. |
   | Model Studio for the film worker | `~/.config/onedream/dashscope-key` | Mac Studio. Not saved. Not needed for a film made with the key above: `DASHSCOPE_KEY_FILE=~/.config/dashscope/key` and `--allow-token-plan --only-dreamer <account id>`. |
   | Supabase for the film worker | `~/.config/onedream/worker.env` | Air and Mac Studio |
   | Gemini API | `~/.config/gemini/key` | Mac Studio (billing on) |
   | fal | `~/.config/fal/key` | **Not saved yet.** T1, T3 and T6 wait for it. |
   | Site keys (Supabase, Vercel, Stripe test, webhook secret) | `~/.config/onedream/` | Air. Checked 2026-12-23: the new `supabase-token` works (made by the user that day; it may have a short life and only Database access). There is no `cloudflare-token` on either Mac, so `setup_cloudflare.py` needs a new token first. |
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
| `supabase/migrations/` | 11 SQL files. All 11 are applied to the live database (the 11th, `20261223150000_own_films.sql`, the owner's start button, on 23 Dec 16:25 UTC) | `setup_supabase.py migrate` on the Air |
| `scripts/site-setup/` | Setup scripts for Supabase, Vercel, Stripe, Cloudflare and the Apple secret. Run on the Air | see its README; `setup_stripe.py` and `setup_cloudflare.py` have `--check` (reads only) |
| `dreamclip/auto/` | **The locked film pipeline**: Qwen4-Max director → Nano Banana 3 stills → HappyWan 480P, one unbroken 20 s shot through the 5 stills (since 23 Dec; films started before have 5 clips), about 9 CNY per film. Its film-making rules: `docs/FILM-CRAFT.md`. Film choices go word for word into every prompt | `python3 dreamclip/auto/make_dream.py --dream-file f` (dry run); paid run: `--yes --max-cny 11.5`; `python3 -m unittest test_pipeline` |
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

- **Site:** https://onedream.topsecret-jia.workers.dev (Cloudflare Workers Free, Worker `onedream`, root `web`). Workers
  Builds deploys every merge to `main`; GitHub shows it as the check "Workers Builds: onedream" on the commit.
  Known problem: the same check **fails on branches** (seen on PRs #32, #38, #40) while `main` passes with the same code.
  A fresh copy builds fine by hand, so it is probably the preview upload step; the log is only in the Cloudflare dashboard.
- **Old site:** https://onedream-delta.vercel.app (Vercel Hobby, team `marine-team`, functions in Tokyo) runs the same code.
- **Database:** Supabase project `onedream` in Tokyo (`ap-northeast-1`), Free plan, 1,000 sample dreams. Free projects
  pause after about 7 days without visits. Built-in email sends only about 2 mails an hour (part E: Resend).
- **Films:** **closed for visitors** since 22 Dec (`film_settings.films_open = false`, the user's choice: "Only mine, one
  film at a time"). No film was waiting. The user's own films are made by hand, one paid step at a time, with
  `worker.py --dream` (section 8, step 1). No worker runs in the background.
- **Stripe:** **test mode** is live and was tested (step 41, 15 Dec). Test buying closes by itself while films are
  open, so it is open again since 22 Dec. Real payments need steps 42-43 and the site on Cloudflare first.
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
  (720P is too expensive); ~9 CNY per 20 s film since it has 5 pictures (22 Dec; 7.7 with 3). Films run on the Mac Studio film worker from a Supabase queue
  (no Inngest / Fly.io for the pilot). Caps: 11.5 CNY per film (9.5 with 3 pictures), plus 3.2
  for each of up to 2 redraws, so 17.9 at most; 40 CNY a day, 10 films a day, 2 per person.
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
Kong / Singapore); a domain (works better in China than `*.vercel.app` / `*.workers.dev`); Beijing vs Singapore video
region; when to do restyle steps 3-4; Apple sign-in; Workers Paid only if needed.

## 7. Where things stand (2026-12-22)

> **Key snapshot:** Main site is live on **Cloudflare Workers** (`https://onedream.topsecret-jia.workers.dev`, auto-deploys on merge to `main`, latest `8eefb45` PR #38). All 8 Supabase migrations (including `20261217180000_film_review_gate.sql`) are applied on Tokyo (`xhjqnqfkjwlcbcmoyrjq.supabase.co`). `film_settings.films_open = true` (owner explicitly removed auto-close timer). All 5 user-specified film style labels are verbatim: `梦境自动判断`, `harry potter`, `injection`, `宫崎骏`, `塞尔达`.

### Key Metrics & Deliverables (2026-12-16 to 2026-12-22)

| Metric / Deliverable | Value / Result | Proof / Reference |
|---|---|---|
| PRs merged to `main` (this cycle) | **12 PRs** (`#27`–`#38`, latest `8eefb45`), all green on Cloudflare Workers Builds | `git log --oneline -n 12` |
| Online dream-to-video pipeline | **3-Gate Quality Architecture** live (Gate 1: `STORYBOARD_STANDARDS` S1–S6 + 5-round Qwen4-Max audit/critic; Gate 2: `gemini-3.5-flash-lite` visual critic + selective per-still redraw; Gate 3: 2-step website review/confirm/2 free redraws before HappyWan 6 CNY) | `dreamclip/auto/pipeline.py`, `supabase/migrations/20261217180000_film_review_gate.sql`, `dreamclip/worker/worker.py`, `web/lib/site-bridge.ts`, `js/app.js` |
| End-to-end tests passed | **41** Python pipeline tests + **11** JS unit tests + **39** Docker local Supabase DB tests + Playwright `e2e-films.cjs` (`PASS films e2e`, `ERRORS none`) + `tsc --noEmit` + `next build` | `dreamclip/auto/test_pipeline.py`, `web/tests/films.test.mjs`, `web/tests/e2e-films.cjs` |
| Real film validation (`beach-party-v2`) | **`7.70 CNY` total** (Phase 1: `1.70 CNY` = 2-round director/critic `0.39` + 3 Nano Banana 3 2K stills `1.30` + Gate 2 `gemini-3.5-flash-lite` 5/5/5 check `0.01`; Phase 2: 20.06 s HappyWan 480P w/ Chinese audio `6.00`) | Film ID `336d4af3-12b3-45d4-8d22-ca521c9f102b` (synced live in `dream_films` & `cost_ledger`), Mac Studio `dreamclip/auto/out/beach-party-v2/` |
| Prior film runs (baseline) | `bus-virus` `7.81 CNY` -> `bus-virus-v3` `7.46 CNY` -> `beach-party v1` `7.63 CNY` (retired root causes) -> `beach-party-v2` **`7.70 CNY`** | `docs/LEARNING-LOG.md` |
| UI polish completed | Removed all visible `Sunny/Dusk/Uncanny/Eerie` tone UI (PR #31), added live 1s elapsed timer `#filmTimer` (PR #32), fixed consent box visibility/highlight (PR #28), fixed `user_id` column in stills API (PR #29), open posted dream directly (PR #30), exact 5 styles (PR #34), retired `recurring` (PR #35), Gate 3 review card & Me-tab `Your dream films` shortcut (PR #36) | `ANTIGRAVITY.md` log |
| Reliability fixes | `curl --keepalive-time 20` + SSE streaming fallback for `curl 52` (PR #33); Gate 2 vision model upgraded to `gemini-3.5-flash-lite` with 404 fallback (PR #37); S4 forbade mid-clip `"Hard cut to"` (PR #38; since 22 Dec one well-timed cut is allowed again, because the join step caused the bug, not the cut) | `dreamclip/auto/pipeline.py` |

| Work | State | Waiting for |
|---|---|---|
| Live site on Cloudflare (`https://onedream.topsecret-jia.workers.dev`) | Live, same code as `main` | **The user**: change one field in Supabase (step 50), then delete Vercel a week later (step 51) |
| Dream films (3-gate quality pipeline + Gate 3 UI) | Live, with 5 pictures (PR #42). Since 23 Dec a new film is one unbroken shot with one story, not 5 clips (owner: "it just feels like flipping through a slideshow"). The beach party film on the site was replaced by one made with the new rules | **The user**: names a dream, then a yes for each paid step (step 15) |
| The director's questions before a film: one at a time, from Qwen4-Max, each from the newest answer | Built 23 Dec. The answers and the director's notes go into the storyboard, the pictures and the clips (`docs/FILM-CRAFT.md`). Dreamers don't edit the storyboard (owner's decision). Live since 23 Dec: the database part and the key are in place. If Qwen fails or a limit is reached, the site asks its fixed questions | **The user**: go through the questions on a real dream. Then a paid film (own yes) shows if the pictures follow the talk |
| ✅ A start button for the owner's own dreams while films are closed | Live since 23 Dec: storyboard, then a button with the price of the pictures, then one with the price of the video. The 11th SQL file is applied and the film worker runs on the Mac Studio (`install-mac.sh --daily-cap-cny 40 --allow-token-plan --only-dreamer owner`, with `DASHSCOPE_KEY_FILE=~/.config/dashscope/key`). After a merge that changes `dreamclip/`: `git pull` in its checkout, then `launchctl kickstart -k gui/$(id -u)/com.onedream.film-worker` | **The user** tries it on a dream of their own |
| "Delete my account" (`/account/delete`, link on the Me tab) | Live since 22 Dec (PR #40): deletes the account, dreams, films and their files, comments, messages, credits | Nothing |
| Privacy page (`/privacy`) | Written, links on login, Me, consent box and film card; waits in its pull request (#41) | **The user**: approve the text. Contact address and minimum age (14) are decided (23 Dec) |
| Google sign-in | Built, hidden | **The user**: OWNER-STEPS 19-25 (20 minutes, free) |
| Apple sign-in | Built, hidden | The user's later yes (99 USD a year), steps 26-33 |
| Stripe real payments | Test mode done on Cloudflare | **The user**: steps 42 (business) and 43 (yes) |
| Email for friends (Resend) and a custom domain | Not started | **The user**: steps 10-14 |
| Painted restyle steps 3-4 (Wayfarer + Pip in 6 poses; painted filter for walk pages) | Not started (`pip.png` v2 already live) | The user's go |
| Similar dream with embeddings (phase 2) | Not started | A key and the user's yes for the seed run |
| T1 textures, T3 people, T6 nightly dream objects | Not started | [Blocked on](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#137-blocked-on-x-vs-hit-a-wall--hit-a-snag) the fal key |

## 8. Next steps, in order

1. **Films of the user's own dreams, one at a time (a yes for each paid step).** On 22 Dec the user chose to keep using the
   Token Plan key, and "Only mine, one film at a time". With that key the worker films one account's dreams only
   (`dreamclip/worker/README.md`, "Keys"). They name a dream, you say the cost, and after their yes you run
   `worker.py --dream` on the Mac Studio, show them the 5 pictures, and ask again before the video. In real money a film
   costs only Google's part: about 2.5 CNY for 5 pictures and 0.2 for the check of the finished film, more when a picture
   is drawn again (the cap leaves at most 5.5, plus 3.2 for each redraw the user asks for). The storyboard and the video use plan Credits. Filming other people's dreams with
   this key first needs a new line in the consent box and on `/privacy`.
2. **Finish the Cloudflare move (steps 50-51):** the user changes Supabase's `Site URL` by hand (one field, no token
   needed), then deletes Vercel a week later.
3. **Film quality, still open:** guide pictures for houses and objects that come back in another place, and whether the
   stricter picture check finds real faults (`docs/LEARNING-LOG.md`, 23 Dec). The old plan to redo `clip2` of
   `beach-party-v2` is dropped: that clip was fine, the join froze it.
4. **Before inviting friends:** the privacy page, Google sign-in (part H) and email (part E).
5. **Going live with Stripe** (steps 42–43), then [run a pilot](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2170-run-a-pilot--pilot-project) with about 10 friends.
6. **When the user says go:** restyle steps 3–4; phase 2 embeddings; T1 / T6 once the fal key is saved (cost notice first, e.g. ~$3 for T1).

## 9. How to report back

- Add one line per finished task to the **Log** in `ANTIGRAVITY.md` (`date · Antigravity · what, branch, commit`).
- Tell the user in plain words what changed and what it cost (if anything).
- Keep `HANDOFF.md`, `docs/OWNER-STEPS.md` and `docs/LEARNING-LOG.md` true. When Claude comes back, it reads them, the
  `ANTIGRAVITY.md` log and `git log` to
  [bring itself up to speed](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2183-bring-someone-up-to-speed--bring-someone-up-to-date).

The project is [in your capable hands](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#172-in-your-capable-hands).
