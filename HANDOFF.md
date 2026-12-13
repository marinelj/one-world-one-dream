# OneDream handoff (2026-12-12)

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
   | Model Studio (Beijing) | `~/.config/dashscope/key` | Normal `sk-` key, so it bills pay-as-you-go on `dashscope.aliyuncs.com`, no workspace id. Reuse it, don't ask again. |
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
- **Pricing (decided 2026-12-11):** every new user gets **1 free dream**; after that, **99 CNY for 10 more dreams**.
  One credit = one dream made into a video; posting dream text is free. Cost is about 7.2 CNY per dream, so about
  27 CNY margin per pack before platform fees. The `orders` and `credit_ledger` tables exist; no payment code yet.
- **Video:** model `happywan` (not `happywan-prime`, which is dearer in Beijing), 480P, Beijing price 0.30 CNY per
  output second, so a 20 s clip = 6 CNY. The user said 720P (12 CNY per clip) is too expensive. Failed tasks are free.
- **3D game in the product is data-driven:** Claude writes scene settings JSON for `js/walk.js`, never code.
  The cliff and masked-street games stay as hand-tuned showcase samples.
- **Privacy:** dreams are private by default, a consent box comes before the first save, ethnicity is optional and
  never used for matching.
- **Cost gate in the product:** each video waits for a click ("This video costs about 6 CNY. Make it?"), so we
  [gate the video behind a yes](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2190-gate-a-behind-b);
  monthly budget per service, per-visitor daily limits, provider spend limits.

**Open decisions (the user's to make, don't decide them):** Opus 5.5 vs Sonnet 5.5 for storyboards; Beijing vs
Singapore video region; ethnicity options and minimum age; Inngest vs Temporal; payment provider for the 99 CNY pack;
whether the product uses Nano Banana start frames before HappyWan (the i2v route).

## 5. Where things stand (2026-12-12, 14:30 UTC)

| Work | State | Waiting for |
|---|---|---|
| Website phase 1 (`web/`) | Built, tested locally, merged (PR #1) | **The user** creates Supabase + Vercel by `web/README.md` "Set it up" (A-D, free, ~20 min) |
| HappyWan first-frame test | Done 13:53 UTC, 3/3 clips, 6.00 CNY | The user's verdict |
| Nano Banana 3 cliff stills | Done (route A $0.195, route B free) | The user's verdict |
| Cliff 3D film (`video3d/`) | Delivered 2026-12-10 | The user's review |
| T1 textures, T6 nightly dream objects | Not started | [Blocked on](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#137-blocked-on-x-vs-hit-a-wall--hit-a-snag) the fal key in `~/.config/fal/key` |
| T3 people | Not started | fal key + the user's go |

What the first-frame test showed: the new clip is sharper and richer even at 480P, it follows "hands only"
(the old clip showed legs and feet), and it matches the approved stills. Weak points: stiff motion, "the ground
gives way" is only a few rocks (the old clip had a big slab break), the fall barely moves from 7 to 11 s, and the
wake-up is dark in both.

## 6. Next steps, in order

1. **Help the user set up the website** (free). Walk them through `web/README.md` A-D, then check: sign up,
   write a dream, see it on the globe, `/setup` loads the 1,000 sample dreams. Two known traps: the default Supabase
   email sends only about 2 mails an hour (set up custom SMTP before inviting friends), and `.vercel.app` may be
   blocked in mainland China (a custom domain helps).
2. **Fix the motion in the first-frame clip, only after a yes.** Idea: first + last frame for seg1 (`last_frame` =
   the `shot2-fall` still, so the cliff really breaks), plus stronger motion words in seg1 and seg2.
   Cost to tell the user first: the whole 20 s again = **6.00 CNY**; seg1 only (7 s) = **2.10 CNY**.
   `dreamclip/i2v/run_i2v.py` needs two small changes: send `last_frame` (first + last frame is allowed together;
   it can't be mixed with `reference_image`), and an `--out` option, because it never resubmits a segment that is
   already in `out/tasks.json`. Write the new run to a new folder so the old run stays.
3. **Phase 2, Similar Dream (~1 week).** New Supabase migration with a pgvector column; embedding step for new
   dreams; a one-time run to embed the 1,000 sample dreams (~300,000 tokens, inside Voyage's free 200 M tokens,
   but it still needs a Voyage key and the user's yes); Similar Dream search that can
   [fall back to](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#231-fall-back-to-) `js/match.js`;
   first recommendations query. Done when the user agrees the neighbours make sense for 10 test dreams.
4. **Phase 3, the pipeline (~2 weeks).** MCP server on Fly.io (storyboard, video, game services); Inngest workflow
   with retries and `step.waitForEvent` for the video yes; budget + `cost_ledger`; R2 video storage; Langfuse;
   spend credits with `spend_dream_credit(dream_id)`. It needs a Claude API key from console.anthropic.com (billed
   apart from the claude.ai plan). The first end-to-end dream costs about $0.17 (Claude) + 6 CNY (video): yes first.
5. **Phase 4, quality and launch prep (~2 weeks).** Quality checks; 20 test dreams with cliff, grandmother and
   masked-street as [ground truth](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2141-ground-truth);
   privacy policy, delete-account job, minimum age; Vercel Pro, Supabase Pro and a domain (paid: yes first). Then
   [run a pilot](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2170-run-a-pilot--pilot-project)
   with about 10 friends.
6. **Assets when the fal key is saved:** T1 textures, then T6 nightly dream objects (see `ANTIGRAVITY.md`;
   cost notice first, e.g. ~$3 for T1).

## 7. How to report back

- Add one line per finished task to the **Log** in `ANTIGRAVITY.md` (`date · Antigravity · what, branch, commit`).
- Tell the user in plain words what changed and what it cost (if anything).
- When Claude comes back, it reads this file, the `ANTIGRAVITY.md` log and `git log` to
  [bring itself up to speed](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2183-bring-someone-up-to-speed--bring-someone-up-to-date).
  Keep both files true.
