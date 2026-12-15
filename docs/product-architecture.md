> Copy of the Claude Doc https://claude.ai/artifact/E23BNgZhGzf7n3ydwTzxyV, taken 2026-12-12 for the Antigravity handoff.
> The live doc wins if they differ. Its 3 diagrams are not in this copy. Decisions made after 2026-12-09 are in HANDOFF.md.

# OneDream product architecture and plan

Dec 9, 2026 · @marine lee

One Postgres database on Supabase holds users, dreams, dream vectors and recommendations. One workflow engine, Inngest, supervises three MCP services. Only two parts cost real money per dream, Claude and HappyWan, and both wait behind a cost check.

## The stack at a glance

| # | Your item | Top pick | Why this one | Code we already have |
| --- | --- | --- | --- | --- |
| 1 | Web server | Next.js on Vercel | Pages and API in one project, free to start | Globe, composer and dream walk pages (`index.html`, `js/`) |
| 2 | User database | Postgres on Supabase, with Supabase Auth for login | We never store raw passwords; login, database and access rules come together | 1,000 mock dreams in `data/dreams.json` as seed data |
| 3 | Similar Dream search (RAG) | pgvector inside the same Postgres, Voyage embeddings | No second database to run | Keyword matcher `js/match.js` as the fallback |
| 4 | Harness | Inngest for the steps, Langfuse for quality logs | Retries, waits and "wait for a yes" are built in; free tier | Cost check in `dreamclip/server.mjs` |
| 5 | Storyboard MCP | MCP TypeScript SDK + Claude API (`claude-opus-5-5`) | Structured output gives a storyboard in a fixed shape | `dreamclip/lib/storyboard.mjs`, `rules.mjs` |
| 6 | Video MCP | MCP TypeScript SDK + HappyWan (Alibaba Model Studio) | Our tested video model; async create, then poll | `dreamclip/lib/happywan.mjs`, `prompt.mjs` |
| 7 | 3D game MCP | Three.js scene built from data; Claude writes only scene settings | No new code per dream, so it is fast, safe and free to play | `js/walk.js`, `js/script.js`, `js/objects.js` |
| 8 | Recommendations | SQL in the same Postgres: similarity + tone + likes | No extra service until there is real traffic | Same data as item 3 |

## Architecture

&#91;embedded content: architecture · 13 parts, 3 paid outside services\]

The browser talks only to the web app. The harness drives the three MCP services, and only the MCP server holds the Claude and HappyWan keys.

## Agent structure: how one dream moves

The harness is the supervisor and the three MCP services are its workers. The steps always run in the same order, so this is a fixed workflow, not an agent that picks its own next move. That keeps cost and quality easy to check.

&#91;embedded content: one dream through the pipeline · 10 steps, 2 decisions\]

The harness will [serve as the director](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2127-serve-as-the-director--coordinator): it calls each worker, saves each result to the database, and moves on only when a step succeeds. Claude does the writing inside two workers; it never decides which step comes next.

## Each component

### 1. Web server: Next.js on Vercel

- Next.js serves the globe, the composer, each dream's page (3D walk and video) and the profile page. Its API routes save dreams, run searches and start jobs.
- The 3D game stays plain Three.js in the visitor's browser, so playing a dream costs us nothing.
- Long work never runs inside a page request. The page sends an event to the harness and shows progress.
- Start on the free Hobby plan. Move to Pro ($20 a month) before launch, because Hobby has hard usage caps and no spend controls ([Vercel Hobby](https://vercel.com/docs/plans/hobby)).

### 2. User database: Postgres on Supabase

- Supabase Auth handles sign-up, login and password reset. It keeps only a password hash, so nobody on our side ever sees a password.
- Row Level Security rules inside the database decide who can read each row, so a bug in the page cannot leak private dreams.
- Store birth year, not age, because age changes every year.

| Table | Main fields | Who can read |
| --- | --- | --- |
| profiles | user id, display name, gender (optional), birth year (optional), ethnicity (optional, never used for matching) | The owner |
| dreams | user id, raw dream text, language, tone, public or private, consent time, embedding vector | The owner; everyone if public |
| storyboards | dream id, storyboard JSON, model, cost | Same as the dream |
| media | dream id, kind (video or game), file key in R2, seconds, resolution | Same as the dream |
| jobs | dream id, step, status, estimated cost, real cost, who approved, when | The owner and the admin |
| cost\_ledger | date, service, amount, job id | The admin only |
| likes | user id, dream id | The owner; totals are public |

### 3. Similar Dream search: pgvector and Voyage

- When a dream is saved, a background step turns its text into a vector with Voyage `voyage-4`, which handles many languages ([Voyage models](https://docs.voyageai.com/docs/embeddings)). Our dreams come in 10 languages.
- The vector sits in the same `dreams` row, in a pgvector column ([Supabase pgvector](https://supabase.com/docs/guides/database/extensions/pgvector)). Search = the 20 nearest public dreams by cosine distance.
- For the first few thousand dreams a [brute-force flat scan](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#1106-brute-force-flat-scan) is fast enough. Add an HNSW index (one SQL line) as the count grows.
- If Voyage is down, search will [fall back to](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#231-fall-back-to-) the keyword matcher in `js/match.js`.

### 4. Harness: Inngest, with Langfuse for quality

- Inngest runs the dream pipeline as one function with named steps. Each step retries on its own, and a finished step never runs (or bills) twice.
- `step.waitForEvent` pauses the job until someone clicks "Yes, make the video", with a timeout after which the job stops ([Inngest wait for event](https://www.inngest.com/docs/reference/functions/step-wait-for-event)).
- `step.sleep` waits between HappyWan status checks, so no server sits busy during the 5 to 11 minute render.
- Langfuse logs every Claude call (dream id, tokens, cost, time) and keeps quality scores. The dream text itself stays in the database.
- Quality checks, cheapest first: storyboard rules in code (every shot quotes the dream in order, times add up; already in `rules.mjs`); clip checks in code (length, sound, resolution); a headless browser renders the game scene and saves a screenshot; an optional Claude judge that scores the storyboard against the dream (paid).
- Why not Temporal: Temporal Cloud bills from the first action ($50 per million actions plus 10%) and needs its own worker server ([Temporal pricing](https://docs.temporal.io/cloud/pricing)). Switch only if jobs grow to span many services for days, or millions of steps a month.

### Where the three MCP services run

All three start as one small Node server on Fly.io, built with the official MCP TypeScript SDK over HTTP. Only the harness can call it, with a shared token. The Claude and HappyWan keys live only on this server, so the web app never holds a paid key. Split it into three servers later if one gets busy.

### 5. Storyboard MCP: Claude API

- Tool `write_storyboard(dream, seconds)` returns the storyboard JSON: title, tone, look, world, sound and timed shots.
- Inside it is `dreamclip/lib/storyboard.mjs` as it is today: `claude-opus-5-5`, structured output, medium effort, and the server-side fallback when Claude declines.
- Cost: about $0.10 per storyboard (Claude Opus 5.5 is $4 per million input tokens and $20 per million output tokens). Caching the fixed rules lowers the input part.
- The game's small Claude jobs (tagging, the one-sentence dream, translation) move here as extra tools.

### 6. Video MCP: HappyWan

- Tools: `estimate_video` (free), `start_video` (paid), `video_status` (free). `start_video` refuses to run unless the job row holds an approval.
- Inside are `dreamclip/lib/happywan.mjs` and `prompt.mjs`. Default: 20 seconds, 480P, sound on, which costs 0.30 CNY a second, so about 6 CNY a clip on our Beijing key. Failed tasks are not billed.
- HappyWan's video link expires after 24 hours, so the job copies the clip to Cloudflare R2 at once. Our 20-second 480P clip is 8.3 MB. Visitors watch it through a short-lived [presigned URL](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2102-presigned-url).

### 7. 3D game MCP: scene settings for the walk engine

- Tool `build_scene(storyboard)` returns scene settings as JSON: beats in dream order (place, time, weather, people, things, event), plus the tone, colours and sounds from the storyboard. The page's `js/walk.js` engine draws them, so the game and the video share one atmosphere.
- Claude writes data, never code. Data is checked against a schema; new code for each dream would need a security review every time.
- Objects with no 3D model get a stand-in at once (`js/objects.js`). The nightly Antigravity job on the Mac Studio makes the real model later (task T6 in `ANTIGRAVITY.md`).
- The cliff and masked-street games were tuned by hand for one dream each. They stay as showcase samples; generated dreams will look simpler.
- Cost: one smaller Claude call, roughly $0.05 (estimate, not measured).

### 8. Recommendations: SQL first

- One SQL query ranks dreams: 0.7 x similarity + 0.2 x same tone + 0.1 x likes (log scale), minus dreams the person has already seen. The weights are a first guess to tune.
- **Built (14 Dec 2026), "Who has the same dream as you":** best match = 0.6 x how alike the dreams are (`js/match.js`) + 0.25 x item-to-item collaborative filtering (people who liked, commented on, connected or opened this dream, and the dreams you engaged with, also engaged with these; trusted more as more people back it) + 0.1 x likes (log) + 0.05 x freshness, and dreams you already opened drop a little. The people part runs in SQL (`same_dream_neighbors()` in `supabase/migrations/20261214180000_same_dream_recs.sql`, free, returns only dream ids, scores and head counts); the blend and the sort run in the browser (`js/recs.js`). Sort choices (a small "Sort" control above the list, so the list keeps the focus): best match, most alike, newest, most liked, nearest, dreamt most often. With no behaviour yet (the sample dreams) the list falls back to how alike the dreams are, nudged by likes.
- No extra service at first. [Bump the recommender to Gorse once likes pass about 100,000](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#368-infrastructure-threshold--auto-scaling-trigger-framing-bump-resource-limit-to-y-once-metric-hits--reaches--breaches-threshold); Gorse is open source and self-hosted, so it adds a server but no licence fee.

## Where the API keys live

Every key lives on a server as a secret environment variable. The browser only ever gets the public Supabase key, which is safe because row rules guard every table. The Claude API key is billed apart from your claude.ai plan, so it needs its own prepaid credits at console.anthropic.com.

| Secret | Used by | Stored in | Notes |
| --- | --- | --- | --- |
| `ANTHROPIC_API_KEY` | Storyboard and game MCP | Fly.io secrets (MCP server) | Set a monthly spend limit in the Anthropic Console |
| `DASHSCOPE_API_KEY`, `DASHSCOPE_BASE_URL` | Video MCP | Fly.io secrets (MCP server) | Our Beijing key works on `dashscope.aliyuncs.com` with no workspace id |
| `VOYAGE_API_KEY` | Embedding step | Vercel environment variables | Free for the first 200 million tokens |
| `SUPABASE_SERVICE_ROLE_KEY` | Harness jobs | Vercel environment variables, server side only | Skips row rules, so it must never reach the browser |
| Supabase URL and public (anon) key | Browser | Vercel environment variables, public | Safe to show; row rules do the guarding |
| R2 access key and secret | Video MCP (upload), web app (signed links) | Fly.io and Vercel | Limit the key to the one video bucket |
| Inngest event key and signing key | Web app and Inngest | Vercel environment variables | Proves that job calls really come from Inngest |
| Langfuse public and secret key | MCP server | Fly.io secrets |  |
| `MCP_TOKEN` | Harness calling the MCP server | Vercel and Fly.io | A long random string we make |

- Never in git, never in a web page, never in project notes. On your Mac, `dreamclip/.env` (ignored by git) still works, and for Claude you can use `ant auth login` instead of a key.
- Use separate keys for development and production, each with its own spend limit.
- If a key leaks, [rotate a leaked key](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2104-rotate-a-leaked-key) at once: make a new key, update the secret, then delete the old key.

## Cost gate

No paid call runs without a recorded yes. While we build, that yes comes from you for each run. In the product, each video waits for a click, and every paid step stays inside a monthly budget you set.

### While we build (your standing rule)

- Before any real paid call (Claude, HappyWan, Voyage, a Claude judge), you get the expected cost first. It runs only after your yes, written after that notice. Each new run needs its own yes.
- Tests use fakes and run offline (`npm test` in `dreamclip/`). The command line needs `--yes`, and the server answers 409 without `confirmCost`. Both are already built.

### In the product

- **Video:** the page shows "This video costs about 6 CNY. Make it?" The job pauses until the click, so we [gate the video behind a yes](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2190-gate-a-behind-b). `start_video` also refuses to run without the approval row, so a bug in the page cannot skip the gate.
- **Monthly budget:** you set a budget per service on an admin page. Before each paid step, the harness adds the estimate to `cost_ledger` and stops the job if the month would go over. You get an email at 50%, 80% and 100%.
- **Limits per visitor:** for example 3 storyboards and 1 video a day, so one visitor cannot [burn through credits](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#1131-burn-through-credits--deplete-at-an-alarming-rate).
- **Provider limits as a second fence:** a spend limit in the Anthropic Console, a budget alert in Alibaba Cloud, and Vercel spend management on Pro.
- **Real cost, not only the estimate:** after each call, the harness writes the real cost (tokens from Claude, seconds from HappyWan) next to the estimate, so you can see when estimates drift.

## Monthly cost

At launch size the platform itself costs about $52 a month. Claude and video are paid per dream and make up most of the bill: about $0.17 of Claude per dream, plus about $0.85 (6 CNY) when the dream gets a video.

Assumptions: pilot = 100 dreams and 20 videos a month; launch = 1,000 dreams and 200 videos a month (1 dream in 5 gets a video, a guess). 1 USD = 7.1 CNY. The Claude figures are a [conservative estimate](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2174-conservative-estimate--conservative-approach): medium effort, no caching.

| Component | Tool and plan | Pilot per month | Launch per month | Free limit or note |
| --- | --- | --- | --- | --- |
| 1. Web server | [Vercel](https://vercel.com/pricing) Hobby, then Pro | $0 | $20 | Pro includes $20 of usage |
| 2. Database and login | [Supabase](https://supabase.com/pricing) Free, then Pro | $0 | $25 | Free pauses after 1 week idle; Pro has 8 GB and 100,000 monthly users |
| 3. Embeddings | [Voyage](https://docs.voyageai.com/docs/pricing) `voyage-4` | $0 | $0 | First 200 million tokens free, then $0.06 per million |
| 4. Harness | [Inngest](https://www.inngest.com/pricing) Free | $0 | $0 | 50,000 steps a month; about 25 per dream with video (estimate) |
| 4. Quality logs | [Langfuse](https://langfuse.com/pricing) Hobby | $0 | $0 | 50,000 units a month; Core is $29 if we need more |
| 5 to 7. MCP server | [Fly.io](https://docs.fly.io/about/pricing) shared CPU | $0 | $6.70 | 1 GB machine; Fly's $5 monthly allowance covers a 512 MB one in the pilot |
| 6. Video storage | [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) | $0 | $0 | 10 GB free, no fee to stream; launch adds about 1.7 GB a month |
| 8. Recommendations | SQL in Supabase | $0 | $0 | Included in the database |
| 5 and 7. Claude calls | Claude API, Opus 5.5 | $17 | $170 | About $0.17 a dream: storyboard $0.10, scene $0.05, small jobs $0.02 |
| 6. Video | HappyWan, 480P, 20 seconds | $17 (120 CNY) | $169 (1,200 CNY) | 6 CNY a clip; failed tasks are free |
| **Total** |  | **about $34** | **about $391** | If every launch dream got a video: about $1,070 |

Prices checked on 2026-12-09 from the linked pages. Not included: a domain name (about $12 a year).

## Privacy and safety

Dreams are private by default, ethnicity is optional and never used for matching, and we never store a raw password.

- **Passwords:** Supabase Auth stores only a hash. Offer email links and Google login too, so many people never set a password at all.
- **Ethnicity:** optional, with "prefer not to say". It is never used in search, matching or recommendations, and never shown publicly. In the EU and in California, racial or ethnic origin counts as sensitive data and needs clear consent.
- **Dream text:** a dream can reveal health, sexuality or trauma. A consent box comes before the first save, and the owner decides when a dream becomes public.
- **Logs:** [what we try very hard to prevent is](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#310-what-we-try-very-hard-to-prevent-is-) dream text piling up in logs. Langfuse keeps the dream id and scores; the full text stays in the database.
- **Other companies that see dream text:** Anthropic (storyboard), Voyage (search vector) and Alibaba Cloud (video prompt). The privacy policy must name them. Our Beijing key sends prompts to servers in China; visitors outside China may need the Singapore region instead.
- **Storage:** Supabase keeps data [encrypted at rest](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#169-encrypted-at-rest), and every connection is [encrypted in transit](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#170-encrypted-in-transit) (HTTPS).
- **Delete my account:** removes the profile, dreams, vectors, storyboards, game settings and the videos in R2, in one job.

## Phased plan

Four build phases take about 7 weeks to a pilot with friends. The times are rough guesses for one developer working with Claude. Phases 1 and 2 cost nothing; the first paid run is in phase 3, and it waits for your yes.

&#91;embedded content: roadmap · 5 phases, 4 gates\]

### Phase 0: prototypes (done)

- The dream globe game with 1,000 mock dreams, the dream walk engine, and the cliff and masked-street sample games.
- The `dreamclip/` pipeline: storyboard, HappyWan video, cost gate, offline tests. Three real clips made.

### Phase 1: foundation (about 2 weeks, $0)

- [ ] Create the Next.js app and the free Supabase project
- [ ] Tables, row rules, sign-up and login, consent box
- [ ] Move the globe, composer and dream walk into Next.js pages
- [ ] Load the 1,000 mock dreams as seed data

Done when: you can sign up, write a dream, and see it on the globe.

### Phase 2: Similar Dream (about 1 week, $0 inside Voyage's free tokens)

- [ ] Embedding step for new dreams, and a one-time run for the 1,000 seeds (about 300,000 tokens; needs your yes)
- [ ] Similar Dream search, with the `js/match.js` fallback
- [x] Recommendations query, first version (collaborative filtering in SQL + sort choices, 14 Dec 2026)

Done when: for 10 test dreams you agree the neighbours make sense.

### Phase 3: the pipeline (about 2 weeks)

- [ ] MCP server on Fly.io with the storyboard, video and game services
- [ ] Inngest workflow with retries and the wait for a yes
- [ ] Budget, cost ledger, R2 video storage, Langfuse logs
- [ ] First end-to-end dream (needs your yes: about $0.17 for Claude plus 6 CNY for the video)

Done when: one dream goes from text to storyboard, game and video without anyone touching it in between.

### Phase 4: quality and launch prep (about 2 weeks)

- [ ] Quality checks: storyboard rules, clip checks, game screenshot test
- [ ] A test set of 20 real dreams, with the cliff, grandmother and masked-street dreams as [ground truth](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2141-ground-truth)
- [ ] Privacy policy, delete-account job, minimum age
- [ ] Vercel Pro, Supabase Pro, a domain name

Done when: the 20 test dreams pass, and we [run a pilot](https://github.com/marinelj/lesMots/blob/main/lexicon/lexicon.md#2170-run-a-pilot--pilot-project) with about 10 friends.

### Later, when traffic asks for it

HNSW index for search, Gorse for recommendations, the nightly 3D model job on the Mac Studio, and Temporal only if Inngest runs out of room.

## Open decisions

Five choices are yours; the plan above uses the first option of each.

1. **Who pays for videos:** a free quota you fund (for example 1 video per person per month), visitors pay per video, or video only for dreams you pick.
2. **Claude model for storyboards:** Opus 5.5 (best quality, about $0.10 each), or Sonnet 5.5 at about half the price. Test both on the 20 test dreams before deciding.
3. **Video region:** the Beijing key (0.30 CNY a second, servers in China), or the Singapore region ($0.05 a second) for visitors outside China.
4. **Profile fields:** the list of ethnicity options (a longer list with "other" and "prefer not to say"), and a minimum age, because nightmares can be very dark.
5. **Harness:** Inngest (free to start, runs inside the Next.js app), or Temporal (stronger for very long jobs, but billed from the first step and needs its own server).
