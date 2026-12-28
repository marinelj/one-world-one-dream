# OneDream learning log

A living record of what this project taught us. The top part is the project summary (good for a CV or a talk).
The bottom part is a dated log: every time a thread learns something new, it adds an entry there.

## How to add an entry

1. Find the month at the bottom of the log (make a new `### YYYY-MM` heading if it is a new month).
2. Add one entry per lesson, oldest first, newest last: `#### YYYY-MM-DD: short title`, then three lines:
   **What happened**, **Lesson**, **Proof** (a PR, a commit, a file or a number).
3. Keep it short and plain. One lesson per entry, so the log reads [at a single glance](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2153-at-a-single-glance).
4. If a lesson changes the big picture, also update the summary below (for example a new tool or a new cost).
5. Never put keys, tokens or private details here.

---

## Project summary (December 2026)

**PROJECT:** OneDream ("One World, One Dream"), Dec 2026.
A website where people post their dreams and get back a short AI film, plus playable 3D dream scenes.
Repo: [github.com/marinelj/one-world-one-dream](https://github.com/marinelj/one-world-one-dream)

**ROLE:** Founder / product owner. Directed a team of AI agents (Claude Code threads, Antigravity on a Mac Studio, Codex)
from idea to a working product.

### What I built

- **Interactive 3D dream game** (Three.js): first-person walk, 360° look-around, scenes rebuilt from dream clips.
- **Automated dream-to-film pipeline:** text dream -> Qwen4-Max "director" writes the storyboard -> Nano Banana 3 draws
  3 key stills -> HappyWan image-to-video makes a 20 s clip with sound. About 7.7 CNY per film. Locked and merged to main.
- **A 3D rendered film of a dream** with Blender + Python.
- **Website** (Next.js + Supabase): sign-up, dream posting, 1,000 sample dreams, and a film queue with a Mac worker,
  daily cost caps, and an on/off switch for paid runs.

### What I learned

- **AI video economics:** video is ~78% of the cost; per-second pricing means clip length is the main lever.
  I break down cost per step before every paid run.
- **Image-to-video beats text-to-video for control:** drawing the start frames first gave far more consistent shots.
- **Prompt direction matters:** small storyboard rules (chase seen over the shoulder, "felt" presences kept blurry at
  the edge, give the dreamer's real city) fixed the biggest visual mistakes for free.
- **Model choice by cost vs quality:** a cheap model as director (0.11 CNY) was close to a premium one (0.7 CNY),
  so I kept the cheap one.
- **API key hygiene and plan rules:** never paste keys in chat; subscription "coding plan" keys can't be used for
  app backends, so production needs a normal key.
- **Shipping in China:** .vercel.app is often blocked, so a custom domain and phone tests without VPN are needed;
  Supabase's Hong Kong region is closed to new accounts, so the database is in Tokyo;
  payments (WeChat Pay/Alipay) need a business licence; minors' rules under PIPL.
- **Managing AI agents:** clear standing rules (state cost and get a yes before paid calls; merge authority),
  numbered owner to-do lists, PR-based review, and handoffs between agents with a written HANDOFF doc.
- **Safe automation design:** queue + worker, per-film and per-day spend caps, a feature flag that keeps billing off
  until I turn it on.

### Tools

Claude Code, Antigravity, Codex, Qwen (Model Studio), Nano Banana 3, HappyWan, Three.js, Blender, Next.js, Supabase,
Vercel, GitHub.

---

## Log

### 2026-12

#### 2026-12-08: State the cost before every paid call
- **What happened:** the first dream-to-clip runs used paid video APIs. I set a standing rule for every agent:
  say what will run and what it costs, then wait for my "yes" before any paid call.
- **Lesson:** a cost notice before each run keeps spending under my control, even with many agents working at once.
- **Proof:** commit 270cded ("never make a paid call without a cost confirmation").

#### 2026-12-12: Image-to-video beats text-to-video for control
- **What happened:** I tested Nano Banana 3 stills as start frames for HappyWan clips (20 s, 6.00 CNY), then a fix
  that gave clip 1 both a first and a last frame (3.60 CNY).
- **Lesson:** drawing the key frames first gives much more consistent shots (look, "hands only", scene order) than
  text alone. First + last frame also makes clean joins between clips. Motion can still be stiff, so motion words matter.
- **Proof:** `dreamclip/i2v/`, side-by-side videos in project files (`i2vtest/`).

#### 2026-12-12: Hand work between agents with a written doc
- **What happened:** I gave the project to Antigravity while Claude was away. All branches were merged to main and
  HANDOFF.md explains rules, folders, status and next steps. I also gave merge authority to the agents.
- **Lesson:** a handoff works when one written doc holds everything the next agent needs; merge authority removes waiting.
- **Proof:** PR #2, [HANDOFF.md](../HANDOFF.md).

#### 2026-12-13: Video is most of the cost, and length is the lever
- **What happened:** the first fully automated film (Havana dream) cost 7.68 CNY: director 0.11, 3 stills 1.57,
  clips 6.00 (20 s at 0.30 CNY/s).
- **Lesson:** video is ~78% of the cost and is billed per second, so clip length is the main cost lever
  (12 s would be ~5.4 CNY instead of ~7.7).
- **Proof:** PR #3, `dreamclip/auto/`.

#### 2026-12-13: A cheap director model is good enough
- **What happened:** Qwen4-Max writes the storyboard and all prompts for 0.11 CNY per dream (measured). The plan's
  estimate for a premium model (Claude Opus) doing the same job was ~0.7 CNY ($0.10).
- **Lesson:** pick the model by cost vs quality for each step. The director is a small part of the cost, but at scale
  the cheap one saves money with almost no quality loss.
- **Proof:** PR #3 (`dreamclip/auto/pipeline.py`); cost estimate in `docs/product-architecture.md`.

#### 2026-12-13: Small storyboard rules fix big visual mistakes
- **What happened:** reviewing the first automated films, the biggest mistakes were about direction, not the models:
  how a chase is filmed, how clearly a "felt" presence is shown, and where the dream takes place (the Havana dream
  flew over a Spanish-looking village).
- **Lesson:** a few clear rules in the director prompt (chase seen over the shoulder, felt-not-seen things stay blurry
  at the edge, give the dreamer's real city) fix these for free. No extra model cost.
- **Proof:** rules 1a, 3a and 3b in `dreamclip/auto/pipeline.py` (tests in `dreamclip/auto/test_pipeline.py`);
  the film worker passes the dreamer's city and country.

#### 2026-12-13: Key hygiene and plan rules
- **What happened:** a subscription key (Token Plan, `sk-sp-`) was pasted in chat. Its rules allow only interactive
  coding tools, not scripts or app backends.
- **Lesson:** never paste keys in chat (copy, then save with `pbpaste`); reset a leaked key; production needs a normal
  pay-as-you-go key with a spending alert. The film worker now refuses `sk-sp-` keys.
- **Proof:** [OWNER-STEPS.md](OWNER-STEPS.md) steps 1-3, `dreamclip/worker/worker.py`.

#### 2026-12-13: Shipping a website in China
- **What happened:** planning the launch for users in mainland China.
- **Lesson:** `.vercel.app` is often blocked, so use your own domain and test on phones without a VPN.
  WeChat Pay and Alipay need a business licence. Under PIPL, data of children under 14 needs a parent's consent.
- **Proof:** [OWNER-STEPS.md](OWNER-STEPS.md) (domain and decisions sections).

#### 2026-12-14: Safe automation for paid work
- **What happened:** the website got dream films: a Supabase queue and a film worker on the Mac Studio.
- **Lesson:** keep paid automation safe with a queue + worker, a cap per film (7.8 CNY) and per day (40 CNY),
  per-user daily limits, and a switch (`films_open`) that keeps billing off until the owner turns it on.
- **Proof:** PR #4, `supabase/migrations/20261213000000_dream_films.sql`, `dreamclip/worker/`.

#### 2026-12-14: Film styles get genre names, and "how people look" stays private
- **What happened:** the dreamer can now pick a film style and how the people look. The wishes came as a game and a
  film title.
- **Lesson:** name and describe styles in plain genre words ("painted fantasy adventure", "mind-bending sci-fi
  thriller") and tell the director never to copy a film, game or studio, or its characters: the look the user wants,
  without copying anyone's work. Keep the people choice in a server-only table, because it can hint at the dreamer's
  own background (sensitive data under PIPL), and describe people with real, varied, everyday faces and no stereotypes.
  One JSON file feeds the website, the director and the worker, so a new style needs no database change.
- **Proof:** `data/film-options.json`, rules 9a and 9b in `dreamclip/auto/pipeline.py`,
  `supabase/migrations/20261214000000_film_options.sql`, tests in `dreamclip/auto/test_pipeline.py` and `web/tests/`.

#### 2026-12-14: A new look from a reference, without copying it
- **What happened:** the owner disliked the dark "night glass" website and pointed to a famous adventure game as the
  feel they wanted. The site was restyled to a painted "dawn meadow" look: parchment panel, ribbon tabs, brass
  buttons, a painted 3D globe with lantern dreams, and an original guide (Pip the dream moth).
- **Lesson:** take only the genre feel from a reference (palette mood, painted light, paper and leather materials)
  and make every figure, font and shape original; say this rule to the owner up front. A plan doc plus a mood board
  with a CSS prototype screenshot got a yes on the first card. Antigravity's built-in image tool (in the owner's plan,
  no per-call bill) made four usable concept paintings in about 5 minutes, and Blender made the globe texture.
  When the gateway says `project_busy`, send the second task without `project_id` and give it its own clone.
  Two shader lessons: on a light background, glow and lines need normal blending (additive blending washes out to
  grey), and a three.js sphere's texture seam starts at longitude -90, so a world map needs a +0.25 u offset.
- **Proof:** `index.html` and `web/app/(site)/site.css` (painted tokens), `js/globe.js` (painted earth shader,
  clouds, lanterns), `assets/previews/painted/before-after.jpg`.

#### 2026-12-14: Setting up the cloud accounts with API tokens, not clicks
- **What happened:** the owner asked Claude to do the Supabase and Vercel setup. Claude had no browser tools, so the
  owner saved two short-lived API tokens on the MacBook Air, and Claude ran two re-runnable scripts there through a
  Remote Control session. About 20 minutes later the site was live at https://onedream-delta.vercel.app with the
  database in Tokyo and the 1,000 sample dreams loaded, all on free plans.
- **Lesson:** the Management APIs (Supabase, Vercel) turn a 30-minute click-through into one script that is safe to
  run again: keys go straight into private files and never into chat. Three surprises: Supabase's Hong Kong region
  is "private" for new accounts (Tokyo was picked instead, and a project can't move later). Vercel can't link a
  GitHub repo until its GitHub app is installed, so the script falls back to the Vercel CLI. Newer Supabase projects
  may skip the usual default grants on `public`, so set them before running SQL files that were written for them.
  Test such scripts against a fake API first, so the only surprises left on the real run are the account ones.
- **Proof:** `scripts/site-setup/`, the updated `docs/OWNER-STEPS.md` (sections B and C), the live `/setup` page.

#### 2026-12-14: A recommender when likes are private and nobody has used the site yet
- **What happened:** the owner asked for "the same dreams as me" to become a recommender based on collaborative
  filtering, with sort choices. It now mixes how alike the dreams are with what people do (likes, comments,
  connections, opened dreams), and the list can be sorted by best match, most alike, newest, most liked, nearest
  to this dream, or dreamt most often. Cost: $0, no embedding or model calls.
- **Lesson:** row rules hide each person's likes from everyone else, so the browser cannot do collaborative
  filtering itself. A `security definer` SQL function can: it reads everyone's actions but returns only dream ids,
  scores and head counts, never who, and leaves the caller's own actions out of the evidence. For the cold start,
  blend instead of switch: the people part is trusted more as more people back a dream (n / (n + 2)), so with no
  behaviour the list quietly falls back to how alike the dreams are. Check sample data before using it as fake
  behaviour: dreams that share a sample author share symbols no more often than random pairs (7.3% vs 6.9%), so
  they were left out rather than seeded as "people who dreamt this also dreamt that".
- **Proof:** `supabase/migrations/20261214180000_same_dream_recs.sql`, `js/recs.js`, tests in `web/tests/recs.test.mjs`,
  `web/tests/recs.unit.test.mjs` and `web/tests/e2e-same.cjs`.

#### 2026-12-14: Flags instead of dots, and choices that really change the film
- **What happened:** the owner said the many small yellow rings on the globe felt like trypophobia, and asked that
  the search options (region, language, tone, recurring, age, gender, job) really change the film art, not only
  filter a list. The globe now shows one small waving flag per country with a dream count (Taiwan gets a neutral
  parchment pennant, the owner's pick on a card), and clicking a flag lists that country's dreams. The film card now
  offers all those options, filled in from the dream, and the film pipeline puts each one into every picture and clip.
- **Lesson:** many small round marks close together can upset people; group them (one marker per country, with a
  count) and hide a marker that would cover a bigger one until the viewer zooms in. A flag on a map is a political
  statement, so ask the owner before drawing a disputed one. To make a choice "really" change AI output, do not rely
  on the director model passing it on: add its fixed text word for word to every downstream prompt, and test it against
  the real request bodies with fake APIs. A prompt-diff report built from a real storyboard proves it with no paid call.
- **Proof:** `js/globe.js` + `assets/flags/` (flag-icons, MIT, `scripts/build-flags.mjs`), `data/film-options.json`,
  `art_lines` and rule 9c in `dreamclip/auto/pipeline.py`, `docs/film-choices-prompt-diffs.md`,
  `supabase/migrations/20261214190000_film_choices.sql`, tests in `dreamclip/auto/test_pipeline.py` and `web/tests/`.

#### 2026-12-14: "Continue with Google / Apple" that never shows a broken button
- **What happened:** the owner asked for Apple and Google sign-in. Both buttons went onto `/login`, but each one shows
  only after its provider is switched on in Supabase. The owner chose Google first; Apple waits for the 99 USD a
  year Apple Developer Program.
- **Lesson:** ask Supabase's public `/auth/v1/settings` which providers are on before drawing a button: a button for a
  provider that is still off sends people to a bare JSON error page. Google sign-in is blocked in mainland China, so
  for Chinese dreamers it is an extra, never the only way in (Apple works there). Apple's web secret is a token you
  sign yourself with the `.p8` key, and Apple accepts it for at most 6 months, so the owner needs a tool and a
  calendar reminder. To test the whole round trip offline, a 30-line pretend provider (Supabase Auth's "keycloak"
  type) stands in for Google. A Playwright route can't catch a redirect, so wait for the request instead.
- **Proof:** `web/lib/auth-providers.ts`, `web/tests/e2e-social.cjs`, `web/tests/local-supabase/fake-idp.mjs`,
  `scripts/site-setup/apple_secret.py`, `docs/OWNER-STEPS.md` sections H and I.

#### 2026-12-15: Remember choices in the database, and split "about you" from "about the dream"
- **What happened:** the owner asked that the film card quietly start from the choices they made before, loaded from
  the database. Each change is now saved at once (half a second later, no message), and the whole set when a film is
  made, in a private table only the dreamer can read (`film_picks`). On a dream they already changed, the card
  starts from exactly those choices; on a new dream, only the choices about the dreamer (film style, faces and
  people, age, gender, work) carry over, while place, light and mood, voices and "recurring" start from the new dream.
- **Lesson:** "remember what I chose" needs a rule for which choices belong to the person and which to the thing.
  Carrying a dream's place or mood to the next dream would quietly make the next film wrong. Save on change, not
  only on submit: while films are closed nobody can submit, so submit-only memory would never fill. Keep the save
  silent and harmless: before the SQL runs, the site falls back to the old behaviour with no error. Tests that
  post dreams must make them private or delete them, because other tests count the dreams they can see.
- **Proof:** `supabase/migrations/20261215140000_film_picks.sql`, `saveFilmPicks` in `web/lib/site-bridge.ts`,
  `savedPick` in `js/app.js`, tests in `web/tests/film-picks.test.mjs` and `web/tests/e2e-films.cjs` (2c, 2d).

#### 2026-12-15: Reading the place out of a dream, for free
- **What happened:** the owner asked that the site read the place from a dream's plain text, the way "Find symbols"
  reads the symbols. Now a city, country, region or landmark in the dream (in any of the 10 site languages) picks the
  "Nearest big city" on the Share tab, and in the search box it sets the region filter, with a note and a "Search
  everywhere" link. Cost: $0, no API or model call; the names come from Natural Earth (public domain) and live in
  `data/places.json` (about 1,350 places, 85 KB gzipped).
- **Lesson:** place names are everyday words in other languages: "praia" is a beach in Portuguese (and Cape Verde's
  capital), "جدة" is a grandmother (and Jeddah), "los ángeles" are angels, "того" is "that" in Russian, "パリパリ" is
  crunchy. Matching names alone gives wrong places, so a name that is also a word counts only with a capital and a
  place word before it ("in Turkey", "en Lima", "в Вене", "在京都"). Test a text reader against a corpus that has no
  places (the 1,000 sample dreams): it must find none. A field picked by hand always wins over the automatic pick.
- **Proof:** `js/places.js`, `scripts/build-places.mjs`, tests in `web/tests/places.unit.test.mjs` (incl. 0 hits in
  the 1,000 sample dreams) and `web/tests/e2e-places.cjs`.

#### 2026-12-14: Selling dream packs with Stripe, and who Stripe can take
- **What happened:** the owner set new prices (1 free dream, then 5 for $6.99 or 8 for $9.99) and asked for Stripe.
  Claude built `/buy`, a server-only checkout route and a signed webhook, and tested every path against a fake Stripe
  and the local database (no keys, no money): pay and come back, pay and close the tab, the same webhook 3 times at
  once, forged signatures, cancel, expiry, part and full refunds.
- **Lesson:** never trust the webhook body or the browser: verify the signature on the raw body, then ask Stripe for
  the session again and let one locked database function add the credits, so the webhook and the thank-you page can
  both call it safely ([can't be gamed](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#156-cant-be-gamed)).
  Check the country before the code: Stripe does not open accounts for mainland China businesses, but buyers in China
  can still pay a Hong Kong, Singapore or US account with UnionPay, Alipay or WeChat Pay. And check the margin: at list
  price a film costs about $1.10, so after Stripe's ~4.4% + $0.30 on a foreign card the 8-pack nearly only
  [breaks even](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#1119-break-even--break-even-point-bep).
- **Proof:** `supabase/migrations/20261215160000_dream_packs.sql`, `web/lib/stripe.ts`, `web/app/api/stripe/webhook/`,
  `web/tests/packs.test.mjs`, `web/tests/e2e-packs.cjs`, `web/tests/fake-stripe.mjs`, `docs/OWNER-STEPS.md` part J.

#### 2026-12-15: Test keys on a public site, and a setup script that saved its notes too late
- **What happened:** the owner saved the Stripe test key on the Air. `setup_stripe.py` made the test webhook, then
  stopped: the Vercel token from 14 Dec now got `403 ... re-authenticate to this scope` for the team that holds the
  project, although it had deployed that morning. Because the script wrote `stripe-setup.json` only at the very end,
  the next run would have replaced the new webhook instead of reusing it.
- **Lesson:** save a setup script's notes right after each step that changes something outside, not only at the end,
  and turn a known refusal (a token without access to the team) into one clear STOP with the fix. And test keys on a
  public site give free dreams to anyone who can sign in, so
  [gate](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2190-gate-a-behind-b) test buying behind
  films being closed, and take the unspent test dreams back when going live.
- **Proof:** `scripts/site-setup/setup_stripe.py` (state saved after the webhook, Vercel 403 STOP, `--live` takes back
  test dreams), `web/app/api/checkout/route.ts`, `web/tests/e2e-packs.cjs` step 9b.

#### 2026-12-15: "Too big" meant the whole block above the list, not only the control I had just built
- **What happened:** the owner said the sort widget pulled focus from the recommend list, and PR #14 shrank the sort
  line on the Same Dream tab. A few hours later they sent a picture of the Discover tab: the region, language and tone
  boxes, "Recurring only", "More filters" and a sentence about the region still stood between the search box and the
  dreams (148 px), and asked if I had changed this at all. I had not.
- **Lesson:** when someone says a control pulls focus, look at every control above every list, not only the one just
  built, and send a picture of each screen you changed. Boxes above a list
  [bury the lead](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#1170-bury-the-lead-or-bury-the-lede--bury-an-exception):
  fold them under one small "Filters" line, and show what is on as small chips with ×, so nothing is hidden. The
  search box to the first result went from 148 px to 46 px.
- **Proof:** `index.html` (`.fbar`, `.fchip`, `.fpanel`), `js/app.js` (`renderFilterChips`), `web/tests/e2e-places.cjs`.

#### 2026-12-15: Moving the site off Vercel Hobby before selling
- **What happened:** with Stripe sales coming, the site would [run afoul of](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2173-run-afoul-of-policiesguidelines)
  Vercel Hobby's non-commercial rule (Pro is $20 a month). Claude moved it to Cloudflare Workers Free with the OpenNext
  adapter (`@opennextjs/cloudflare` 1.21, which supports Next 16's `proxy.ts` only as "experimental"), built from GitHub by
  Workers Builds. All 5 browser tests (sign-up, globe, dreams, same-dream, places, films, Stripe packs with the fake
  Stripe) passed on the local Workers runtime (`wrangler dev`) against the local Supabase.
- **Lesson:** check the plan's terms before the first sale, not after. Two snags only a real Workers run showed:
  Stripe's sync `constructEvent` needs Node crypto, so the webhook now uses `constructEventAsync` (Web Crypto, works on
  both); and OpenNext's read-only static page cache is filled by `opennextjs-cloudflare deploy`/`preview`, so a bare
  `wrangler dev` re-renders static pages and logs "Failed to set to read-only cache". On the free plan
  [every call has its price](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#217-every-call-has-its-price): 10 ms of CPU per request, so measure it after the first real traffic and
  [fall back to](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#231-fall-back-to-) Workers Paid ($5 a month) only if requests fail. Cloudflare's free terms also
  forbid collecting card numbers on a free site, so card entry must stay on Stripe's hosted page.
- **Proof:** `web/wrangler.jsonc`, `web/open-next.config.ts`, `web/public/_headers`, `web/app/api/stripe/webhook/route.ts`,
  `scripts/site-setup/setup_cloudflare.py`, `docs/OWNER-STEPS.md` part K.

#### 2026-12-16: A handoff merge is a deploy now
- **What happened:** the owner asked to commit all work and hand the project to Antigravity again. Since the last
  handoff (12 Dec), Vercel was linked to GitHub, so bringing the 3 open PRs (#11, #18, #19) into `main` also deploys the
  live site. PRs #11 and #19 had each passed alone, but together they
  [clash](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#4288-clash)ed in `docs/OWNER-STEPS.md` and
  this log. The repo is public, so the 38 screenshots and outputs from the project folder were looked at for private
  data before they were added.
- **Lesson:** before a handoff merge, test the merged result as one (typecheck, unit tests, `next build`, the Cloudflare
  build, a browser test), and tell the next agent in the first lines of `HANDOFF.md` that a merge is a deploy, so they
  check the live site after each one. Squash-merged branches still show in `git branch -r --no-merged`; a merge with
  `-s ours` records them without changing any file.
- **Proof:** `HANDOFF.md` rule 3 and section 8 step 1; the "Record squash-merged branches" merge commit.

#### 2026-12-16: Real dream test (`bus-virus`, 7.81 CNY) caught cross-scene character bleed and under-staged stills
- **What happened:** ran `dreamclip/auto/make_dream.py` end-to-end on a 3-scene dream (bus -> bedroom whose bottom half is a cloakroom -> railway station with a friend carrying a boat; total 7.81 CNY: director 0.14 + 3 Nano Banana 3 stills 1.67 + 20 s HappyWan 480P 6.00). `still1` and `still3` matched the dream well, but `still2` had two visible defects: (1) the bus couple from `still1` appeared standing in the cloakroom because `run_stills` always attached `still1` and `still_text` told the image model `"Keep the same ... people as the reference image"`, and (2) Qwen4-Max read *"bottom half of the room was a cloakroom"* vertically as low wall pegs in an empty room and omitted both the bed and the strangers walking in to collect their coats. Also, Qwen4-Max attempt 1 failed `parse_json` on trailing text after the JSON (costing 0.04 CNY extra), and `run_director` did not auto-route `sk-sp-` keys to `token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1` the way `run_clips` already did.
- **Lesson:**
  1. **Never pass a reference image across a scene jump** (`last_still is None`), and never tell an image model unconditionally to keep `"people"` from a reference image — otherwise characters and furniture bleed into unrelated scenes.
  2. **Stage every essential noun and spatial split inside the starting still:** image-to-video models animate what is visible in frame 1; they rarely invent missing beds, crowds, or hybrid floor plans inside a 6 s clip.
  3. **Parse LLM JSON with `JSONDecoder.raw_decode`**, not `find("{")..rfind("}")`, so trailing notes never waste a paid retry.
  4. **Inspect the 3 stills (or director JSON, ~0.10 CNY) before paying 6 CNY for video clips** when debugging prompt quality.
- **Proof:** `dreamclip/auto/pipeline.py` (rules `4a`, `11a`, `parse_json`, `run_director`, `still_text`, `run_stills`), `dreamclip/auto/test_pipeline.py`.

#### 2026-12-17: Dream video quality upgrades 1–3 (coverage checklist, motion-first HappyWan prompts, smooth joins)
- **What happened:** inspecting `bus-virus-v2`'s improved storyboard (`0.11 CNY`) showed `still2` nailed the bed + cloakroom + strangers, while `still1` quietly dropped the boyfriend in the adjacent seat. Also, `clip_text` put ~120 words of boilerplate (including `"legs and feet are never shown"`) ahead of the timed motion, and `run_join` joined the 3 clips with hard `concat` cuts.
- **Lesson:**
  1. **Force an explicit entity-coverage map before drafting stills** (`coverage: [{item, still}]` in JSON before `stills`) so autoregressive directors don't silently drop secondary people or props, and inject `plan["look"]` into every still for visual cohesion across scene jumps.
  2. **Put concrete motion at token 0 of video prompts** (`c["prompt"]` before `clip_header`) and avoid negative mentions of unwanted body parts (`legs and feet`).
  3. **Use director-driven `xfade` + `acrossfade` in `run_join`** (with automatic `concat` fallback) so dream transitions dissolve smoothly without audio pops.
- **Proof:** `dreamclip/auto/pipeline.py` (rule `2a`, `normalize`, `still_text`, `clip_header`, `clip_text`, `join_transitions`, `join_filter_graph`, `run_join`), `dreamclip/auto/test_pipeline.py`.

#### 2026-12-17: Validation (`bus-virus-v3`, 7.46 CNY) and 8 reusable principles for future features
- **What happened:** ran `bus-virus-v3` end-to-end with upgrades 1–3 (`--only director,stills` first for `1.46 CNY`, then clips + join for `6.00 CNY`; cumulative **`7.46 CNY`**, cheaper than `v1`'s `7.81 CNY`). All 10 dream elements landed in `coverage` and visibly on screen (woman stroking face + defensive hands + silent boyfriend in `still1`; seamless bedroom + public cloakroom with 2 new strangers and zero bus-couple bleed in `still2`; station crowd + friend carrying a wooden boat in `still3`), and `ffmpeg` `xfade`/`acrossfade` joined all 3 clips on the first try (`19.43 s`, zero fallbacks).
- **Reusable principles to apply to all future OneDream features:**
  1. **Pre-generation entity-coverage map:** force an explicit inventory/mapping field (`coverage: [{item, still}]`) *before* generation fields in any LLM-to-multi-part JSON schema so secondary characters/objects are never silently dropped.
  2. **Decouple global style from local continuity:** carry global look/palette/lens via text contracts across scenes; attach pixel/image references *only* within the same continuous shot (`last_still` link) to prevent cross-scene character/room bleed and save ~25% on image input/thought tokens.
  3. **Stage every essential noun and spatial split in frame 1:** downstream video/animation models animate pixels already on screen; solve layout, cast, and surreal geometry at the cheapest upstream stage.
  4. **Front-load motion & use positive framing:** put concrete camera + subject motion at token 0 of generative prompts and avoid negative mentions of unwanted body parts.
  5. **Stage-gate expensive steps behind cheap previews:** inspect/show cheap upstream artifacts (director JSON `~0.11 CNY`, 3 key stills `~1.28 CNY`) before committing `6.00 CNY` (80% of cost) to video, and budget `--only` caps strictly to scheduled steps.
  6. **Faithful absurdity beats random incoherence:** dreamers love surreal logic *only when it matches their own memory*; any future Director or video LoRA should optimize for literal spatial fidelity + seamless dream transitions + uncanny calm.
  7. **Polish the zero-cost last mile with a graceful fallback:** deterministic `ffmpeg` transitions (`xfade` + `acrossfade`), audio/format normalization, and `faststart` dramatically elevate perceived quality for $0, guarded by automatic `concat` fallback.
  8. **Harden parsers, caches, and deploys:** parse LLM JSON with `JSONDecoder.raw_decode`, version overwritten static assets (`?v=N`) to beat CDN/browser caches, and verify the live URL after every merge.
- **Proof:** `dreamclip/auto/pipeline.py`, `dreamclip/worker/worker.py` (live `still1/2/3.jpg` upload), `web/app/api/films/[id]/stills/route.ts`, `js/app.js` (`#filmStills`).

#### 2026-12-21: Prompt competition ruined an online beach-party film — fixed with a 3-gate quality architecture
- **What happened:** the first online dream-to-video run (`"The Party That Never Was"`, `7.63 CNY`) finished end-to-end,
  but its plot and visuals were badly hijacked by 5 competing prompt rules: (1) `HANDS_LINE` + auto-filled `job=tech`
  pinned disembodied grey-hoodie hands wrapped in earphone wires to the bottom of every frame; (2) `candlelit_magic`
  dressed beachgoers in wool cloaks with daytime floating candles; (3) `place=southeast_asia` downgraded explicit
  `"beachfront mansions"` into wooden shacks; (4) the `"recurring"` toggle injected déjà-vu ghost double images (leaving
  overturned chairs inside the `"astonishingly clean"` living-room twist) and locked `clip3.last_still = still1`,
  freezing motion for 6+ seconds; (5) 9 hard constraints drowned out the 7-beat dream story.
- **Lesson:** because Qwen4-Max (`~0.16 CNY`, 2%) and 3 Nano Banana 3 stills (`~1.47 CNY`, 19%) cost only ~21% of a film
  while HappyWan video (`6.00 CNY`, 79%) is the irreversible spend, quality must be enforced through **three upstream
  gates** before a single video clip is submitted:
  1. **Gate 1 — Explicit Storyboard Quality Standards + up-to-5-round iterative Qwen4-Max audit & critique (`~0.04 CNY`
     per round):** retire `"recurring"` and `HANDS_LINE`, rewrite style/region prompts to pure cinematography & subtle
     atmosphere, run a `$0` deterministic check (`audit_storyboard`: 3-act timing, entity coverage present in assigned
     stills, word-boundary anti-hijack regexes `\bcloaks?\b` so `"cloakroom"` never false-positives, `last_still=null`
     across scene jumps) plus a 6-dimension semantic critic (`critique_storyboard`, every score `>= 4/5`), revising up to
     `MAX_DIRECTOR_ROUNDS = 5` and aborting before image spend if quality still fails.
  2. **Gate 2 — Multimodal visual inspection + selective per-still redraw (`~0.01 CNY` check):** inspect all 3 rendered
     stills together with Gemini 2.5 Flash Vision (`critique_stills`); if one frame has zombie hands, costume/building
     hijack, leftover clutter in a clean-room twist, or cross-scene bleed, redraw *only* the failing still (up to 2
     rounds) with `ref_path` detached (`stills_no_ref`) and a targeted `Visual quality fix` instruction.
  3. **Gate 3 — Two-step website preview & confirmation before HappyWan (`6.00 CNY`):** Phase 1 stops at
     `dream_films.status = 'review'` with the 3 key stills and public-safe 3-act summaries (`dream_films.storyboard`).
     The dreamer either clicks **Confirm & make 20 s video** (`confirm_dream_film`, 0 extra credits) or uses up to 2
     free redraws with a plain-text correction note (`redraw_dream_film`) before Phase 2 animates the video.
- **Proof:** `dreamclip/auto/pipeline.py` (`STORYBOARD_STANDARDS`, `audit_storyboard`, `critique_storyboard`,
  `critique_stills`, `storyboard_summary`), `supabase/migrations/20261217180000_film_review_gate.sql`,
  `dreamclip/worker/worker.py`, `web/lib/site-bridge.ts`, `js/app.js`, `dreamclip/auto/test_pipeline.py` (41 tests),
  `web/tests/films.test.mjs` & `web/tests/e2e-films.cjs`.
- **Live validation (`beach-party-v2`, `7.70 CNY` total: `1.70 CNY` Phase 1 + `6.00 CNY` Phase 2):** on the exact same
  beach-party dream and high-conflict option set, Gate 1 caught Round 1's missing father in `still2` and an unrequested
  `'robes'` word in `look` ($0 deterministic audit), converged on Round 2 (`4.0/5`), and Gate 2 (`gemini-3.5-flash-lite`,
  `0.01 CNY`) scored all 3 Nano Banana 3 stills `5/5` (zero zombie hands, zero cloaks/candles, authentic mansion +
  spotless Act 3 reversal). Frame-by-frame inspection of the 20 s HappyWan MP4 revealed one extra I2V rule now codified
  in rule 14 & `audit_storyboard` `S4`: never write `"Hard cut to [another place]"` mid-clip inside a 6 s I2V prompt,
  because HappyWan's `"auto"` router may jump straight to the second location and skip `first_still`; keep each clip as
  one continuous shot anchored on `still[i]` and put scene cuts between `clip1 -> clip2 -> clip3`.

#### 2026-12-22: A handoff says what was built; only the live system says what is running
- **What happened:** the handoff said dream films were "live end-to-end". The code was, but the live `/setup` page said the
  film worker had last checked in 4.6 days earlier, and a read-only look at both Macs showed why it could not start: the
  normal Model Studio key was never saved, and the only one there was a Token Plan key, whose rules forbid scripts and
  app backends. With films open and no worker, a visitor's request would spend a credit and wait forever.
- **Lesson:**
  1. **After a handoff, check each "live" claim against the thing itself** (health page, process list, key file names)
     before planning the next step. "Validated once by hand" and "running" are two different states.
  2. **Look for the smallest step that needs the owner.** The sign-in switch was written as a script that needs two new
     tokens; by hand it is one field in the Supabase dashboard.
- **Proof:** `HANDOFF.md` sections 4, 7 and 8; `docs/OWNER-STEPS.md` steps 15 and 50.

#### 2026-12-22: Deleting an account is more than deleting a row
- **What happened:** built "Delete my account". The database part was free (every table already points at the account with
  "on delete cascade"), but three things live outside it: an open Stripe payment page, the film files in storage, and the
  film worker's own folder on the Mac, which holds the dream's words.
- **Lesson:**
  1. **Close open payment pages first.** Otherwise someone can pay for an account that is gone, and the webhook quietly
     answers "not ours". If one was just paid, add the dreams and delete nothing yet.
  2. **Delete the account before its files.** If the second step fails, the worker's clean-up finds the leftovers; the
     other way round leaves a living account with broken films.
  3. **A clean-up job must know which database it works for.** A test run with a local database does not know the real
     films, so "not in the database" would have deleted paid films. Each work folder now carries a mark.
- **Proof:** `web/lib/delete-account.ts`, `web/tests/e2e-account.cjs`, `Worker.sweep` in `dreamclip/worker/worker.py`,
  `web/tests/films.test.mjs`.

#### 2026-12-22: Before asking for a new key, ask the old one what it can do
- **What happened:** the notes said a Token Plan key (`sk-sp-`) could not make films, so the plan was blocked on a new key.
  Two free read-only checks said otherwise: the plan's own model list has `qwen4-max` and `happywan`, and the key file had
  not changed since 13 Dec, so the films of 16, 17 and 21 Dec were already made with it (the three clips of
  `beach-party-v2` answer `SUCCEEDED` on the Token Plan address). The real limits were in the terms, not in the API.
- **Lesson:**
  1. **`GET /compatible-mode/v1/models` and `GET /api/v1/tasks/<id>` are free** and settle "can this key do it" without a
     test task. A wrong key as a control shows that the answer means something.
  2. **"CNY" in our ledger is a list price.** With a plan key the money goes elsewhere (Credits), so say what is really
     billed: here only Google's pictures, 1.31 of 7.70 CNY.
  3. **Read the data-use line, not only the price.** The personal plan lets Alibaba use what is sent and made to improve
     its models. The owner can decide that for their own dreams; anyone else has to agree first, so the worker checks
     whose dream it is before anything is sent.
  4. **An account problem is not the film's fault.** Credits used up or a refused key puts the film back in line and
     stops the worker, instead of burning the dreamer's three tries.
- **Proof:** `dreamclip/worker/README.md` ("Keys"), `dreamclip/worker/test_worker.py`, `AlibabaRefusals` in
  `dreamclip/auto/test_pipeline.py`, `web/tests/films.test.mjs`.

#### 2026-12-22: The paid clip was fine; the free join step froze it
- **What happened:** the owner asked for a score of the finished beach party film (`beach-party-v2`). From 8.0 s to 13.9 s the
  picture is one frozen frame of the night beach, so the party and the furious father never appear, although his voice is
  heard. The earlier note blamed HappyWan for "jumping straight to the second location" and planned a 1.80 CNY redo of
  `clip2`. But `clips/clip2.mp4` holds the party, the father and the walk, all moving. The join made each cut a 0.05 s
  `xfade`, and ffmpeg 6.0 (the Mac Studio's version) then shows only the middle clip's last frame for its whole length.
  ffmpeg 6.1 does not, so tests on another machine stayed green. `xfade` also turned every film into 4:4:4 video, which
  Apple's decoder is reported not to play.
- **Lesson:**
  1. **Watch the finished film, not only its parts.** Three gates check the storyboard and the stills; none looked at the
     joined film. `run_join` now compares it with the clips and falls back to a plain join if a freeze was added.
  2. **Before paying to redo a clip, open that clip by itself.** The fault may be in a free step after it.
  3. **Test with the version that runs in production.** The new join test fails on the old code with ffmpeg 6.0.
  4. **A rule built on a wrong cause costs quality.** `S4` (no cut inside a clip) came from this same wrong reading.
     Both clips cut exactly where they were told to, so the rule should be looked at again.
- **Proof:** `join_filter_graph`, `freeze_seconds` and `run_join` in `dreamclip/auto/pipeline.py`,
  `test_join_keeps_every_clip_moving_and_plays_on_iphone` in `dreamclip/auto/test_pipeline.py`.

#### 2026-12-22: Film craft became ten rules for every dream, with fields the code can check
- **What happened:** the owner asked for the first four pieces of advice from the beach party review, and then for something
  bigger: which general film-making knowledge can help every dream? Nine rules from film craft and one about rhythm now
  live in the director's instructions. A film has 5 pictures and 5 shorter clips instead of 3.
- **Lesson:**
  1. **A rule in the prompt is a wish; a field in the answer is a promise.** "Change the light with the mood" is easy to
     forget. A `light` for every picture can be checked for free, and the code puts it last in the prompt, where it wins.
  2. **Let the code repeat, not the model.** The words for a face or a chair are written once and copied by the code, so
     they can't drift.
  3. **Give the picture, not only the words.** The clean house was another room because the image model never saw the
     first one. It now gets the earlier picture of the same place, and the picture check is asked directly: same place?
  4. **Film rules need translating for AI models.** A sound that starts early needs extra sound that these models don't
     make, so it became a line in the clip before it.
  5. **More pictures change the business numbers too.** About 9 CNY a film instead of 7.7 makes the 8-pack sell below cost.
- **Proof:** `docs/FILM-CRAFT.md`, `DIRECTOR_SYSTEM`, `audit_storyboard`, `still_reference` and `clip_header` in
  `dreamclip/auto/pipeline.py`, 52 tests in `dreamclip/auto/test_pipeline.py`. No paid call was made, so what the real models
  do with it is still open.

#### 2026-12-22: The first real storyboard with the new rules was good, and our own checker threw it away
- **What happened:** the first paid try with the ten film rules stopped before any picture (0.79 CNY of plan credits, no real
  money). The director's first storyboard passed every free check. The critic then called the dreamer's own choices
  "invented", and the director answered four times with only the list of pictures, which the code could not use.
- **Lesson:**
  1. **A checker must know everything the maker was told.** The critic got the dream and the style, but not the place, the
     faces and the language that the dreamer had chosen, so it asked to remove them. Both now get the same text
     (`choices_head`).
  2. **Half an answer is still an answer.** A model that is asked to correct something often sends only the changed part.
     `parse_storyboard` puts that part into the storyboard it belongs to.
  3. **Never show a model its own broken answer.** It copied it word for word, three more times. The next request now goes
     back to the last good storyboard.
  4. **Fake answers only test what we expect.** All 52 tests passed, because no fake director had ever sent half an answer.
  5. **A fix can break the case that worked.** The first repair read a list as "a list of pictures". The next real run sent
     the whole storyboard inside a list, which the old code could read and the new code could not. Now all the shapes that
     the real director has sent are tests.
- **Proof:** `test_a_reply_with_only_the_changed_stills_is_put_into_the_storyboard`, `test_an_unusable_reply_is_not_shown_again`
  and `test_the_critic_knows_what_the_dreamer_chose`. The real answers from that run, played back for free, now give a storyboard
  that passes the free checks.

#### 2026-12-22: The new film rules work in real pictures, and a checker that says 5 out of 5 has not always looked
- **What happened:** the first five real pictures with the new rules cost 2.43 CNY. The clean house is really the same room
  as the party house, and the friends keep their faces. But an armchair had no back, and a mansion became a cottage. The
  picture check gave everything 5 out of 5.
- **Lesson:**
  1. **A picture is a better guide than words.** With the party picture as its guide, the image model kept the stairs, the
     doors and the furniture. Without a guide, "white two-storey beach house" became another house.
  2. **Ask a checker what it sees before you ask if it is good.** A checker that only reads the wish list finds the wish list.
  3. **Say from which side a thing is seen.** "Hands grip the chair's arms" gave a view from the seat. Someone who pushes a
     chair sees its back.
  4. **Read the storyboard before you pay for pictures.** It costs nothing extra, and it showed that the director had
     invented a missing armchair and forgotten the longest shot.
- **Proof:** `VISUAL_CRITIC_SYSTEM`, rules 11a, F3 and F5 in `dreamclip/auto/pipeline.py`. Whether the stricter picture check
  finds such faults is not tested yet, because each real check is a paid call.

#### 2026-12-23: The first film with the new rules, a picture repaired with two guides, and a "dissolve" that is really noise
- **What happened:** the two wrong pictures were drawn again, once each (1.08 CNY), and both were right at the first try. Then
  the 20-second video was made (6.00 CNY of plan credits). Nothing is frozen, the room stays the same, and a speech reader
  heard the three spoken lines. But the change from the night beach to the clean house was full of black and white speckles.
- **Lesson:**
  1. **To repair a picture, give the old one and a good one.** The first guide said "keep everything here except the house",
     the second one said "this is the house". That kept the friends, the deck and the sunset, and changed only the mistake.
  2. **Test the word, not only the code.** In film language a dissolve is one picture that melts into the next. In ffmpeg's
     `xfade`, `dissolve` is random speckles and `fade` is the soft blend. Every test passed, because nobody had looked at
     the frames in the middle.
  3. **A cut inside a clip works with this video model** when its time is written: "At 2 s, hard cut to" gave clean cuts at
     1.5 and 2.0 seconds, also into places that no picture shows.
  4. **An agent may refuse to run what it can't read.** Codex on the Mac stopped at a packed script, and it was right. The
     same script in plain text, with the reason for each number, ran at once.
- **Proof:** `SOFT_BLEND` and `test_a_dissolve_melts_without_speckles` in `dreamclip/auto/`.

#### 2026-12-23: The same house in every picture, and a hum that "cuts to silence" stopped a film
- **What happened:** each new picture now gets up to two earlier pictures as guides, with one job for each guide. Four real
  storyboards of the beach party dream (no pictures, no video) tested it. Two were finished. Both named the house, the armchair
  and the friends in every picture that shows them, so the code picked the right guides; the second one got 5 out of 5 from the
  critic. One was sent back five times and then stopped, because our free check read "a low hum rises then cuts to silence" as a
  scene cut. That is fixed. The last one was stopped rightly: it had no picture of the trashed party house.
- **Lesson:**
  1. **Give every guide picture one job, and say what not to take.** "Take only the armchair" and "keep everything, change only
     the house" worked by hand. Now the code writes such sentences by itself.
  2. **A house is one thing, its deck and its rooms are other places.** The outside of a house needs its own entry in the fixed
     list. The storyboard critic mixed the two up and asked for impossible fixes, so it now has the same rule as the director.
  3. **A strict check that is wrong is worse than no check.** It does not only miss a fault, it stops a good film. When the same
     sentence is sent back twice, look at the check first.
  4. **Count money once.** The price of a picture counted the guide pictures twice, because the answer has the same number under
     two names.
- **Proof:** `still_guides`, `test_the_place_comes_first_and_never_more_than_two_guides`, `test_gate2_repairs_a_wrong_thing_from_the_first_draft`
  and `test_a_sound_that_cuts_to_silence_is_not_a_scene_cut` in `dreamclip/auto/`. Not proven yet: how well the image model
  follows these guides by itself, and whether the picture check finds real faults. Both need a paid run.

#### 2026-12-23: An AI that knows the story sees the story, also when the picture is wrong
- **What happened:** we built an automatic check of the finished film and tested it on our real films, with a wrong room put in
  on purpose. The first version gave Gemini the storyboard and the film and asked "is this right?". It gave 5 out of 5 to
  nearly everything, also to the wrong room, and it repeated the storyboard's own words as proof. The second version asks small
  questions and does not tell the story. It found the wrong room and the wrong house, and had no complaint about the good film.
- **Lesson:**
  1. **Don't tell the witness what they should see.** One Gemini describes the picture and does not know the story. Another one
     reads only this description, compares it with the dream, and must quote it. The code checks that the quote is real.
  2. **Compare two pictures, don't judge one.** "Describe the house in picture 1, then in picture 2, then list the differences"
     was right every time, for 0.01 CNY. A cheaper model with a good question beat a better model with a vague one.
  3. **Say what does not count.** The same armchair in another room was "another armchair, because the floor is different". One
     sentence fixed it. And an alarm must be repeated with the pictures the other way round, because a false one costs a new picture.
  4. **Measure what you can measure.** Frozen parts, speckles and missing pictures need no AI: ffmpeg and a little arithmetic find
     them for free, in a second.
  5. **A spending limit has to count the worst case.** Codex on the Mac refused to run our test, because the limit used an
     estimate and forgot answers that get lost. It was right. Now each question has a highest price before it is sent.
- **Proof:** `dreamclip/auto/filmcheck.py`, `test_filmcheck.py` and the table in `docs/FILM-CRAFT.md`. All tests cost 0.91 CNY of
  the approved 1.00. Still open: an armchair without a back is not found, and the check is too kind about weak moments.

#### 2026-12-23: Ask the dreamer first, because a feeling is not in the dream text
- **What happened:** the film card now asks 3 short questions before a film: what the strongest moment felt like, what felt
  wrong, and one about a person or place in that dream. To test it, Qwen wrote 6 storyboards of one party dream, 3 with test
  answers and 3 without (no pictures, no video). One test answer said "they laughed, and nobody looked at me". All 3 storyboards
  with answers show friends who laugh and look away from the camera. The 2 finished ones without answers have friends, but not
  that. The empty clean room was cold and still in all of them, so there the answers added less than expected.
- **Lesson:**
  1. **Ask for what the text can't tell.** A director can guess that an empty house is
     [eerie](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#4487-eerie). It can't guess that the dreamer felt invisible at their own party.
  2. **Turn a feeling into a thing to see or hear.** "Lonely" is a word. "Every face is angled away from the camera" is a picture.
  3. **Compare with a run that has no change.** One storyboard with answers was called "The Party That Never Was", and it looked
     as if a private answer had reached the public title. Then a storyboard without any answers got the same title. The title is
     still written from the dream alone now, because it could happen, but it was not proof.
  4. **A check must know all the right answers.** The coverage check stopped a storyboard after 5 rounds because Qwen wrote
     "clip4" for a moment that only clip 4 shows. That was correct, so the check now accepts it.
  5. **Say how the answer begins and ends.** 3 of 6 first answers were only the list of stills. After one new sentence ("it
     begins with the title and ends with the clips"), 6 of 6 were whole. That is a small test, but it costs nothing to keep.
  6. **Give each helper its own folder.** Two threads used the same clone on the Mac Studio, and one moved the other's version for
     2 minutes. Memory now names the folder of each thread.
- **Proof:** `felt_lines`, `public_title` and rule F11 in `dreamclip/auto/pipeline.py`, `js/questions.js`,
  `test_the_dreamers_answers_reach_the_director_the_critic_the_pictures_and_the_clips`. Not proven yet: that real pictures and
  video follow the answers. That needs a paid run.

#### 2026-12-23: Test a key before you save it
- **What happened:** the owner made a new Supabase token, but only 4 characters were saved, and Supabase refused it. The steps said:
  copy the token, then paste a command. Copying the command replaces the token, and the command saved whatever it got.
- **Lesson:**
  1. **Start the command first, then copy the secret.** There is only one clipboard.
  2. **A script that saves a key should try the key first**, and say in plain words what is wrong with it. The second try worked at once.
  3. **Say why a step goes to the owner.** We had handed over a database file because an older note said that the key was dead,
     but we did not say so. The owner had to ask "why don't you execute it?".
- **Proof:** all 9 SQL files are applied. Asked without signing in, the live database refuses both to read and to save answers.

#### 2026-12-23: Let the director listen, and don't trust "JSON mode"
- **What happened:** the owner tried the 3 fixed questions and wanted a real talk: the first question from the dream, the next ones
  from the newest answer. Qwen4-Max now asks them on the website. We tested it with invented dreams and invented answers (text
  only, no pictures). In one test the dreamer said "it felt like cold flour" and "they stepped back like dancers", and both
  storyboards of that dream show the grey powder on the hand and the crowd stepping back in one movement.
- **Lesson:**
  1. **"JSON mode" can break JSON.** With this setting, Qwen put its reply in a list in 7 of 12 tests, and sometimes wrote on until
     it was cut off. First storyboards were whole in only 3 of 6 tests, because half of them had pictures and no clips. Without the setting:
     12 of 12 questions and 6 of 6 storyboards. We had seen "only a list of stills" before and tried to fix it with words. Look at
     the raw reply first.
  2. **Put the thing that matters last.** A rule in the middle of a long instruction ("build on the newest answer") was often
     ignored. The same rule next to the answer, as the last line, worked much better.
  3. **Send only what is needed.** The message also said where the dreamer lives. One English dream from Lyon then got a French
     question. We took the city out: a better question, and less private data sent.
  4. **Don't put words in the dreamer's mouth.** People start to remember what they are asked about. So: open questions, no
     choices, and no measures such as "how far", which nobody remembers after waking.
  5. **Notes must not outlive the answer.** When a dreamer changes or empties an answer, the database deletes the notes made from it.
- **Proof:** `web/lib/director-questions.ts`, `web/tests/questions.unit.test.mjs`, `web/tests/film-picks.test.mjs`. Not proven yet:
  that real pictures and video follow the talk. Also open: the storyboard critic now often rejects all 5 rounds, and the film then
  uses the best one. We don't know yet if the critic is right or too strict.

#### 2026-12-23: Never end a page without the next step
- **What happened:** the owner answered all 3 questions and then wrote "there is no fire button". The card said "That was the last
  question" and nothing more. It also hid the choices for place, faces, voices and style, because films are closed for visitors.
- **Lesson:**
  1. **Test the state people are really in.** All browser tests opened films first. The owner's site has them closed.
  2. **A switch that closes something must not hide the choices around it.** The storyboard was first written for Los Angeles, where
     the dreamer lives. The owner wanted Japan.
  3. **Put the price on the button, and send what the button said along with the press.** Then an old page can't say yes to
     another step with another price.
  4. **Name countries, not only regions.** "East Asia" is not an answer to "Japan".
  5. **Pasted text brings its stars along.** An answer arrived as `*My body* **unconsciously**`. The site now keeps only the words.
- **Proof:** `web/tests/e2e-own.cjs`, `web/tests/films.test.mjs` (the start button), `dreamclip/auto/test_pipeline.py`.

#### 2026-12-23: A fixed description says how people look, never what they do
- **What happened:** in a new film a group of people does one thing in the first scene and something else later. In the later pictures
  they still did the first thing, although each picture's own prompt said otherwise. The automatic check gave 5 out of 5. The
  cause: the group's fixed description, which the code copies into every picture, also said what they were doing. The attached
  earlier picture showed it too.
- **Lesson:**
  1. **What is copied into every scene may hold only what is true in every scene.** `only_look` now takes actions out of the
     description of people, and rule F5 tells the director the same.
  2. **Look at the pictures before the video.** Repairing two pictures from their own drafts cost 1.00 CNY. The video costs 6.00.
  3. **A checker that compares with the same wrong text can't see the mistake.** A person has to compare with the dream.
- **Proof:** `test_what_people_do_does_not_follow_them_into_every_picture` in `dreamclip/auto/test_pipeline.py`.

#### 2026-12-23: Start, middle and end frames miss what happens in between
- **What happened:** the owner watched a finished film and found two faults that the automatic check and I had missed: two left hands on
  one person, and a group that was suddenly there. The hand came from the text (it named the other hand than the picture showed), the
  group from a beat that asked it to fill a place in 2 seconds. I then wrote two new check questions with 7 frames per scene and
  tried them on the same film. They found neither fault, so they are not in the code.
- **Lesson:**
  1. **Look at every scene frame by frame** (4 frames a second, 10 around each cut) before showing a film to anyone.
  2. **Name the hand that the picture shows**, with its thumb and the side its arm comes from. Rule 14b tells the director this.
  3. **Don't ask a group to be somewhere it can't walk to in time**, and show a thing in the first picture before a hand takes it
     (rule 14c). Otherwise the video model lets it fade in.
  4. **Test a new check on a film with a known fault first.** All its tests with a fake model passed, and the real model still missed both.
- **Proof:** the test on the old film: 10 questions, 0.20 CNY, 0 of 2 faults found. The remade scenes have the right hands and one group.

#### 2026-12-23: Repairing a film: what worked, and what each repair cost
- **What happened:** the first film made with the dreamer's own answers needed four versions. The repairs cost 7.14 of 15.87 CNY:
  two pictures 1.11, one scene with its check 1.33, two scenes with a test of new check questions 2.60, two scenes 2.10.
- **Lesson:**
  1. **The dreamer's answers shape the feeling of the film.** Its pictures and video follow all three of them.
  2. **When the place and the camera stay the same, start a scene on the last frame of the scene before.** With its own picture the
     group suddenly had more people at the cut. With the last frame it stayed the same group.
  3. **Name the thing in the picture that the hand takes.** "The one at the right" let the video model fade in a new
     one. "The one that already stands at the right edge comes nearer until it is within reach" used the one in the picture.
  4. **A repair can lose something else.** The last version has no known fault, but its main action became much weaker than in
     the version before. Compare each new version with the dream again, not only with the list of faults.
  5. **Look for a free cut first.** A group vanished in the last frames of a scene. Cutting off 5 frames (0.2 s) fixed it for nothing.
- **Proof:** seen frame by frame in versions 1 to 4. Lesson 2 was done by hand for one scene; the film maker doesn't do it by itself yet.

#### 2026-12-23: Good pictures in a row are not a story
- **What happened:** the owner watched two finished films and said: no transitions, it feels like flipping through a slide show, there
  is no story and no throughline. True, and it was our design: 5 separate clips, each with its own sound, and director rules that asked for
  plain cuts. The dream's own linking actions (climb in, follow somebody, run back) fell into the cuts, so nobody ever saw them.
  All our checks had passed: each of them looked at one picture or one scene, none asked if the film holds together.
- **Lesson:**
  1. **Film the dream as one unbroken shot.** The same 5 pictures went into one 20-second video as keyframes, with a text that tells one
     journey second by second. Same price as 5 clips (6.00 CNY). No cuts, and one sound from start to end.
  2. **The verbs between the scenes are the story.** Write them first, and give each of them its own seconds on screen.
  3. **The video model passes through every keyframe exactly.** When there is no way from one picture to the next, it melts them together, even
     when the text forbids it. This happened twice: from the inside of a room to its outside, and from an empty place to the same view with a
     person in it. Don't give it such neighbours (rule 10b).
  4. **A bad passage can be mended for a third of the price.** One new 7-second clip (2.10 CNY) from a good frame before it to a good frame after it,
     with every step of the way written out, one by one. Both joins can't be seen.
  5. **A fade can be measured for free.** In a fade, the middle picture is a mix of the pictures before and after it. `melts` in
     `filmcheck.py` found the person who faded in and one older dissolve, with no false alarm on two good films. It missed the
     melt during a camera move, so a person still looks at every scene.
  6. **The writer and its critic need the same list of what is allowed.** The new rules let the view pass through darkness between two places.
     The critic did not know that and refused a dream five times, so no film could start. Now both read `WAYS`. After that 4 of 4
     test storyboards passed, in round 1 or 2, and each has a way from every picture to the next.
- **Proof:** `class OneShot` in `test_pipeline.py`, `class OneShotFilm` in `test_filmcheck.py`. **Not proven yet:** that a film whose pictures
  follow rule 10b from the start needs no mending. The next real film shows it.

#### 2026-12-24: Ask what people can remember
- **What happened:** the director asked "what did that moment feel like in your body?". The owner answered with a question: "who can recall
  a body feel from a dream?" They were right. In a test with 8 invented dreams, 6 of 24 questions of the old director asked for a body
  feeling. We had told it to ask for "a touch" and "a temperature", because a film can use them.
- **Lesson:**
  1. **A question needs two checks: can the film use the answer, and can the dreamer give it?** We had only checked the first one. In a
     study of 3,476 home dream diaries, people reported touch in 18%, against 52% for something seen and 39% for something heard.
  2. **Ask like a professional: first the picture, then the emotion, then one missing detail.** This order comes from dream therapy and from
     the interview made for witnesses. Name only what the dreamer has told: "who else was there?" already says that somebody was.
  3. **Tie the emotion to the strongest moment.** Told to build on the newest answer, the director asked what people felt about a cake or a
     coat. Now it asks about the moment, and takes the answer along only when it fits.
  4. **Give people a way to send a question back.** "Skip" used up one of the 3 questions, so our bad question cost the dreamer a good one.
- **Proof:** the same 8 dreams with the new rules: 0 of 48 questions ask for a body feeling or a measure. The answers came from a pretend
  dreamer, so real dreamers still have to show it. `web/lib/director-questions.ts`, `web/tests/questions.unit.test.mjs`, steps 1b2 to 1e
  in `web/tests/e2e-films.cjs`.

#### 2026-12-24: Read the map company's rules before drawing the button
- **What happened:** the owner asked for a way to point to the exact place of a dream in Google Street View. The first ideas were a small
  Street View picture on the dream page and giving that picture to the film maker. Google's terms forbid both.
- **Lesson:**
  1. **Street View and another map may not be on one screen**, and our globe is a map. So both windows cover the whole page.
  2. **Only the panorama id may be kept**, not the picture, the address or the coordinates. Nothing may be made from the pictures. The film
     director gets what the dreamer writes, and "How did it look in your dream?" is the better question anyway.
  3. **No map in mainland China.** Google names countries where a site may not offer its maps. The server checks the visitor's country.
  4. **Two calls that look the same cost differently.** `new StreetViewPanorama()` is billed, the Street View inside Google's own map is not,
     and the embedded one is free without a limit.
  5. **Google's map runs without a key in a test mode** (dark, with a watermark). So the real thing can be tried before anybody pays; the
     search and the embedded view can't.
- **Proof:** `js/spot.js`, `web/tests/e2e-spot.cjs`, `web/tests/spots.test.mjs`. **Not proven yet:** that the real film director uses the
  place well (rule 9f). The next storyboard of a dream with a place shows it.

#### 2026-12-24: Three real dreams, and an honest race against the plain model
- **What happened:** we filmed three real dreams that three people had posted on the open internet (their texts and films stay out of this
  repo). The director asked its 3 questions, an AI played the dreamer. After each film the faults became rules for the next one. Then the same video
  model got one of the dreams as plain text, without us. All of it cost 49.65 CNY at list prices, storyboards and tests included.
- **Lesson:**
  1. **Know what the plain model can do before you say what you are better at.** It told the events of the dream very well, and even showed an
     action that our storyboard had lost. Two blind judges who knew only the dream text chose it 4 times out of 4.
  2. **The answers are our edge.** When the judges also knew the dreamer's 3 answers, they chose our film 3 times out of 4. The plain model
     can't show what nobody told it. So the questions are the product, and the pipeline is how the answers get on the screen.
  3. **Pictures that travel need legs.** With all 5 pictures as keyframes of one video, the model cut 4 times. With 5 videos, each from one picture to
     the next one, there was no cut in 2 films, for the same price, and a bad part costs 1 CNY to make again instead of 6.
  4. **Write the text for the video after the pictures are drawn, from what is really in them.** The plan said "the hands come later", the
     picture already had the hands. A text that follows the plan then forbids what the last frame shows.
  5. **A checker needs to know the story before it calls a change a mistake.** "The hole looks different" was right, because the dream digs it.
     Three false alarms cost 1.1 CNY for new pictures.
  6. **A film that shows its last picture in the first second has nothing left to tell.** Hold a discovery back, and don't show its place empty either.
  7. **Don't test a rule with its own example.** The first test of the new rule about actions passed, but the rule quoted that very action. We
     took a neutral example and tested again.
  8. **Count the calls of a helper, not only the money.** Asking the helper on the other computer for every small look used up its weekly limit
     in the middle of the job. Now one call does several steps.
- **Proof:** `class Legs` in `test_pipeline.py`, `test_gate2_keeps_a_difference_that_the_story_makes` in `test_filmcheck.py`, the table in
  `docs/FILM-CRAFT.md`. **Not proven:** real dreamers have not judged any of this, and the race was run with one dream only.

#### 2026-12-24: The first real viewer finds what every check had passed
- **What happened:** the owner watched the three films of the last entry and gave 3, 8 and 6 points out of 10. The AI that made them had given
  6, 8 and 7. The six points of the owner were all right when we looked at the frames: people who are suddenly there and then gone, nobody who
  speaks, the strongest sentence that can't be found, a dreamer who runs backwards, a fright and a grudge that are only a stare.
- **Lesson:**
  1. **Test a film with the sentences of the dream, not with the storyboard.** A film can follow its storyboard exactly and
     [look right while being subtly wrong](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#239-look-right-while-being-subtly-wrong), because the storyboard has the fault already. For each sentence: could a stranger tell that this happened?
  2. **Who knows the story can't judge the film.** We saw a small wooden stake and knew what it meant. A viewer saw a stake.
  3. **Feelings and relations are actions.** Calm, the moment of noticing, the whole body. A grudge needs two scenes, and somebody else who is treated well.
  4. **People who speak must be heard.** We had silenced everybody, out of fear of invented reasons. Now the third question asks the dreamer
     for the words, or the director writes one short line that says only what the dream tells.
  5. **The camera has a body.** It turns round and then runs. It can't see its own hands and the person behind it at the same time.
  6. **Call the roll.** Whoever is in one picture and not in the next one needs a way out. The first look of a viewer goes to people.
  7. **An answer adds, it never replaces.** The dreamer's answer about a calm face had pushed the dream's word "startled" out of the film.
  8. **"Weak" is a fault.** Our check had marked three of the six points as weak or not sure, and nobody read it that way.
  9. **A new rule brings its own mistake.** Told to let people speak, the director also let them speak in dreams where nobody does. Only the test
     with a silent dream showed it.
- **Proof:** `audit_viewer`, `leg_slips` in `pipeline.py`; `pops`, `backwards`, `viewer_score` in `filmcheck.py`; `class ViewerTest`; the tables in
  `docs/FILM-CRAFT.md`. **Not proven:** no paid film has been made with these rules yet.

#### 2026-12-24: A place that nobody writes down can't be filmed
- **What happened:** the place that a dreamer points to in Street View should
  [be baked into](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#249-be-baked-into-) the film. The code already had a rule for it (9f), but the storyboard had no field
  for the place. Everything [rested on](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#161-rests-on-rests-on-the-assumption-that) the director repeating it in every picture, and no check looked for it. A place without any words never reached the film at all, and the website didn't say so.
- **Lesson:**
  1. **What every picture must show needs its own field.** The director now writes `real_place`: the name that an image model can draw, 4 to 6 marks
     that people who know the place recognise it by, and the pictures that are set there. The code copies the marks into each of these
     pictures and videos word for word, and a free check counts them.
  2. **Ask for it only when it is needed.** The new text stands in the message and not in the system rules, so a film without a place is asked
     exactly what it was before. A comparison of the old and the new code shows the same bytes.
  3. **Say what a field is for.** "How did it look in your dream?" gave the film little to draw. The website now asks what you see there, and
     says once that a place without words can't be shown.
  4. **A map picture is not a reference picture.** Google's terms forbid making anything from Street View. Google's image search in the picture
     model may not be stored either. What is left is the dreamer's own photo, or a photo with a free licence and its credit.
- **Proof:** `audit_place`, `place_marks` in `pipeline.py` and their tests, step 8 of `web/tests/e2e-spot.cjs`. **Not proven yet:** how strongly the
  place comes through with the real director, and that a real film is recognised by somebody who knows the place.

#### 2026-12-24: A private photo needs a plan for its end before it gets a button
- **What happened:** dreamers can now add their own photo of the place, and the film is drawn after it. Drawing with it was the small part. Most of the
  work was where the photo lives and how it disappears.
- **Lesson:**
  1. **A database can't delete a file.** "On delete cascade" removes the row and leaves the photo in the storage. So the website deletes the photo
     first and the dream second, deleting an account deletes its folder, and the film computer
     [actively hunts for](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2106-actively-hunt-for) photos without a dream once an hour.
  2. **Drawing a photo again in the browser cleans it.** A phone hides the place and the time in the file. A canvas keeps only the picture, so
     they never leave the dreamer's device. The test puts a hidden position into a photo and looks for it in the storage.
  3. **Look at the photo before the story is written.** If only the image model gets it, the storyboard describes another street and the two fight.
  4. **The best places are not on the map.** A kitchen has no Street View. So a photo is enough, and people in countries without Google's maps
     can point out a place too.
  5. **A new column must not switch off an old feature.** The site asks for the photo column, and when the SQL has not run yet, it asks again without it.
- **Proof:** `supabase/migrations/20261224190000_place_photos.sql`, `photo_marks` and `still_guides` in `pipeline.py`, `sweep_photos` in `worker.py`,
  `web/tests/spots.test.mjs`, steps 2b, 9 and 10 of `web/tests/e2e-spot.cjs`. **Not proven yet:** a real picture drawn after a real photo.

#### 2026-12-24: Free scans and good light beat clever shapes
- **What happened:** the owner said the dream walk was too ugly, and the pictures agreed: black cut-out grass, flat walls and doll people. The new look
  uses free scanned models and materials, real sun and sky colours, and people from MakeHuman. It cost nothing.
- **Lesson:**
  1. **Light first, detail second.** The biggest jump came from the sky, the fog and one colour space for every light. A good model in wrong light still looks like plastic.
  2. **Scans [handle the heavy lifting](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#160-handle-the-heavy-lifting).** Nearly 70 free Poly Haven models and 42 materials did more than any shape written by code. Animals and
     cars had no good free source, so code still makes those.
  3. **Small errors [look right while being subtly wrong](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#239-look-right-while-being-subtly-wrong).** Thin stripes on the ceilings came from half-size pixels that sat exactly between two depth pixels, so
     rounding flipped from row to row. A quarter-pixel step aside removed them.
  4. **Load one place at a time.** A whole dream is 8 to 13 MB, because only the files for its own places are fetched.
  5. **Picture tests find what code checks miss.** `node --check` passed while every tree had lost its leaves. Each change needs a fresh picture of a few places.
- **Proof:** `assets/walk/CREDITS.md`, `docs/images/dream-walk/`, `js/walk-art.js`. **Not proven yet:** the speed on a real laptop and a real phone. The cloud
  machine has no graphics card, so only the triangle and draw-call counts were measured (up to 2.1 million triangles in the forest on a laptop).


#### 2026-12-27: Whoever knows the dream can't check the picture
- **What happened:** we made film 1 again with the lessons from the owner's scores. The rule "the strongest sentence is read in one look"
  was already there, and the storyboard still showed a hill of sticks and string, twice. The director and the critic both know the dream, so both saw the real thing in it.
- **Lesson:**
  1. **Let somebody look who knows nothing.** A blind viewer gets only what the film shows and says what it is. "A building site" is a clear answer. It also names
     the one object that would help, and so the hill got a small wooden cross on every plot.
  2. **Test a fault finder on good work too.** The first version blamed half of the good storyboards. Two viewers who must agree, and one narrow question instead
     of a wide one, brought this to 0 of 12.
  3. **Two checks can fight.** One asked for the crosses, the other called them invented, and the director went back and forth for five rounds. A thing that one
     check allows needs its own field, so that the other check can see it.
  4. **A check that only knows names raises false alarms.** "The woman with the tote bag goes in" was no exit for "the visitors". Now people are also known by their looks.
  5. **Look at neighbouring pictures side by side before the video.** Two people had changed places, and one picture was still sunny while the next one was dusk.
     Repairing a picture costs 0.50 CNY, and a nearer view can be cut out of the picture before it for nothing.
  6. **The video model needs to know what stays.** "The hand digs, look down" gave a new background for 2 seconds. "The hand digs, and the crew stays in the upper half" didn't.
     A slow turn between two places makes ghosts, a quick and blurred one doesn't.
  7. **Measure change against movement.** The cut finder missed three real cuts, because the picture was moving anyway. Moving the old view along with the camera
     first makes them stand out. One of them was in a film that we had called free of cuts.
  8. **A machine's score needs a human's score next to it.** One cheap judge gave the better film fewer points. Three free judges, the middle answer and a fairer question
     now give 3, 5 to 6, and 5 where the owner gave 3, 8 and 6.
- **Result:** the new film keeps the crew, both spoken lines can be understood, and the hill is full of plots. 11.76 CNY, with one leg paid twice.
- **Proof:** `blind_view`, `blames_helper`, `audit_viewer` and `LEGS_SYSTEM` in `dreamclip/auto/pipeline.py`; `unlike`, `listen_again`, `ask_judges`, `middle_verdict` and
  `add_stranger` in `filmcheck.py`; `docs/FILM-CRAFT.md`. **Not proven yet:** a film where the new rules write everything without a correction by hand.

#### 2026-12-27: What a place looks like, and what the dream does to it
- **What happened:** a free test with 4 invented dreams [put the real place through its paces](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#162-put-toolmodel-through-its-paces): storyboards from before the marks against
  storyboards with them. The marks work. But one storyboard had the mark "In the dream, water runs down every step". Every picture gets all marks, so water
  also went into picture 1, whose own text said "dry stone". Our own rule had asked for it: "when the dream changed something, one mark says so".
- **Lesson:**
  1. **A text that goes into every picture may only hold what is true in every picture.** The slope and the lamps stay. Water that starts to run is part of the story.
  2. **Read what the image model gets, not only what the director writes.** The storyboard was right, its critic gave it full marks for the place, and the
     mistake was only in the text that the code had put together.
  3. **Say which text wins.** The picture's own description now comes before the list of marks, so a wrong mark does less harm.
  4. **The words of the dreamer are not enough on their own.** Two of the four dreams kept their place without marks. The canal street and the small station
     faded from picture to picture, and only 3 of 15 pictures named their city. With marks, all 15 did.
- **Result:** the same 4 dreams twice with the repaired rule: 8 of 8 storyboards have only lasting things as marks, picture 1 of the stairs is dry both times,
  and all 30 pictures of the three dreams with a city name it.
- **Proof:** `REAL_PLACE_ASK`, `_NO_MARK` and `audit_place` in `dreamclip/auto/pipeline.py`, `test_a_mark_is_a_part_of_the_place_and_not_an_event_of_the_dream`.
  **Not proven yet:** a real picture. These are texts, no picture was paid for.

#### 2026-12-28: A photo of the place gives the place, and also its camera
- **What happened:** the first real pictures drawn after a photo of a place (one invented dream, 4 pictures, 2.36 CNY). With words only we got a nice old street that
  could be in many towns. With the photo it is exactly that corner. But the last picture had to look back down from the top of the steps, and it showed
  the view of the photo again. It [looked right while being subtly wrong](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#239-look-right-while-being-subtly-wrong): the right corner from the wrong side.
- **Lesson:**
  1. **A reference picture is stronger than a sentence.** "This prompt decides the camera position" stood in the middle of the text, and the model still
     [leaned on](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#1104-lean-on) the photo. Say what the photo is (from another spot), and name the camera spot in the very last line.
  2. **Two pictures of one view count double.** The photo and picture 1 showed the same view, and both went along. Now only the photo does.
  3. **"On the right" is a camera position.** The marks from the photo said "further right" and went into every picture. The code takes these words out now.
  4. **Compare with the arm without the help.** The storyboard without the photo did turn its camera, so the fault was the photo and not the storyboard.
  5. **The price of a picture grows with its guides.** One with two guides cost 0.089 USD, more than the 0.080 that the budget check allowed for. It is 0.092 now.
- **Result, free:** 6 new storyboards, no mark with left or right, and all 25 pictures of the dreams with a city name it.
- **Proof:** `one_mark`, `beside_photo`, `city_told` in `dreamclip/auto/pipeline.py`, `test_a_picture_from_another_spot_does_not_copy_the_view_of_the_photo`.
  **Not proven yet:** that the picture itself now turns its camera. Only a paid picture can show that.
