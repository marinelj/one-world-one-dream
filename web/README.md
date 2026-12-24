# OneDream website (phase 1: foundation, phase 3: dream films)

**Your own steps (accounts, keys, domain, turning films on) are listed in [`docs/OWNER-STEPS.md`](../docs/OWNER-STEPS.md).**

The real website for One World, One Dream: **Next.js on Vercel** with **Supabase** for sign-in and the dream database.
The game itself (globe, composer, dream walk) is not rewritten. It stays in `../js`, `../data` and `../assets`, the same
files the Claude artifacts use, and `scripts/sync-game.mjs` copies it into `public/` on every build.

Phase 1 is done when you can **sign up, write a dream, and see it on the globe**. It costs $0: Vercel Hobby and Supabase Free.
Nothing here calls a paid API. Claude features ("Dream it", translation, Claude-built dream walks) use their free local
versions on the website until the paid phase.

## Pages

| Address | What it is |
| --- | --- |
| `/` | The dream globe, with accounts and the shared database |
| `/login` | Sign in, create an account, or get a sign-in link by email |
| `/setup` | Checklist for whoever runs the site; loads the 1,000 sample dreams |
| `/privacy` | What we keep, who sees it, which companies get it (`lib/privacy.ts` holds the contact address and minimum age) |
| `/account/delete` | "Delete my account": removes the account, its dreams, films, comments and messages |
| `/walk` | Dream walk (storyboard v2) |
| `/cliff`, `/street` | The two sample dream games (cliff, masked street) |

## Set it up (about 20 minutes, all free)

> The live site (https://onedream-delta.vercel.app, database in Tokyo) was set up on 14 Dec 2026 with the scripts in
> [`scripts/site-setup/`](../scripts/site-setup/README.md). The steps below are the same setup by hand, for a new copy.

Do Supabase first, then Vercel, then the last Supabase step.

### Cloudflare Workers (where the site is moving, Dec 2026)

Vercel Hobby is for non-commercial use only, and the site sells dream packs, so it moves to **Cloudflare Workers**
(free plan). [OpenNext](https://opennext.js.org/cloudflare) turns the Next.js build into a Worker; nothing in the pages
changes. Cloudflare builds from GitHub (Workers Builds) on every merge to `main`:

| Setting | Value |
| --- | --- |
| Worker name | `onedream` (must match `name` in `wrangler.jsonc`) |
| Root directory | `web` (the build still reads `../js`, `../data`, `../assets`) |
| Build command | `npx opennextjs-cloudflare build` |
| Deploy command | `npx opennextjs-cloudflare deploy` (other branches: `npx opennextjs-cloudflare upload`) |
| Build variables | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| Worker secrets | `SUPABASE_SECRET_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `QWEN_API_KEY` (the film director's questions; without it the site asks its fixed ones), `GOOGLE_MAPS_KEY` (the exact place in Street View; without it the button is hidden) |

`scripts/site-setup/setup_cloudflare.py` sets the variables, secrets, Stripe webhook and sign-in links (owner steps:
`docs/OWNER-STEPS.md` part K). Try the Worker on your computer with `npm run cf:preview` (put the server values in
`web/.dev.vars`, which git ignores). Free plan limits to watch: 100,000 Worker requests a day (the game's files don't
count) and 10 ms of CPU per request; `setup_cloudflare.py --check` shows the CPU time.

### A. Supabase (the database and sign-in)

1. Go to [supabase.com](https://supabase.com), press **Start your project**, and sign in with GitHub.
2. Press **New project**. Name: `onedream`. Make a database password and keep it in your password manager.
   Region: the one closest to most of your users. Plan: **Free**. Press **Create new project** and wait about 2 minutes.
3. Open **SQL Editor**, press **New query**. Open
   [`supabase/migrations/20261212000000_foundation.sql`](../supabase/migrations/20261212000000_foundation.sql) on GitHub,
   press **Copy raw file**, paste it into the editor, and press **Run**. You should see "Success. No rows returned".
   Then do the same with [`supabase/migrations/20261213000000_dream_films.sql`](../supabase/migrations/20261213000000_dream_films.sql)
   (dream films: the queue, private video storage, costs), and then with
   [`supabase/migrations/20261214000000_film_options.sql`](../supabase/migrations/20261214000000_film_options.sql)
   (the film style and "faces and people" choices), and then with
   [`supabase/migrations/20261214190000_film_choices.sql`](../supabase/migrations/20261214190000_film_choices.sql)
   (place, tone, voices, recurring, age, gender and work for the film), and then with
   [`supabase/migrations/20261215140000_film_picks.sql`](../supabase/migrations/20261215140000_film_picks.sql)
   (the film card remembers each dreamer's choices), and then with
   [`supabase/migrations/20261215160000_dream_packs.sql`](../supabase/migrations/20261215160000_dream_packs.sql)
   (dream packs bought with Stripe). Any other new file in that folder runs the same way, in name order; the newest is
   [`supabase/migrations/20261223120000_film_questions.sql`](../supabase/migrations/20261223120000_film_questions.sql)
   (the film director's live questions).
4. Open **Settings > API Keys** and keep this tab open. You need the **publishable key** (starts with `sb_publishable_`)
   and a **secret key** (starts with `sb_secret_`). If you only see `anon` and `service_role`, use those instead.
   The **Project URL** (`https://xxxx.supabase.co`) is in the **Connect** dialog at the top of the project page.

### B. Vercel (the website)

1. Go to [vercel.com/signup](https://vercel.com/signup), choose **Hobby**, and continue with GitHub.
2. Press **Add New > Project** and import `marinelj/one-world-one-dream`. If the repo is not listed, give Vercel access to it.
3. Next to **Root Directory**, press **Edit** and pick **`web`**. Vercel then sees Next.js by itself.
4. Open **Environment Variables** and add these three:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | the Project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the publishable key |
   | `SUPABASE_SECRET_KEY` | the secret key (server only; never put it in a `NEXT_PUBLIC_` name) |

   Later, to sell dream packs, two more (server only, Sensitive): `STRIPE_SECRET_KEY` (`sk_test_...` while testing)
   and `STRIPE_WEBHOOK_SECRET` (`whsec_...`). Steps: [`docs/OWNER-STEPS.md`](../docs/OWNER-STEPS.md), part J.

5. Press **Deploy** and wait about 2 minutes. Vercel gives you an address like `https://one-world-one-dream.vercel.app`.

### C. Back in Supabase: tell sign-in where your site is

1. Open **Authentication > URL Configuration**.
2. **Site URL**: your Vercel address, for example `https://one-world-one-dream.vercel.app`.
3. **Redirect URLs**: add `https://one-world-one-dream.vercel.app/**` (your address plus `/**`).
   To also sign in on Vercel preview links, add `https://*-<your-vercel-team>.vercel.app/**`.

### D. Check it

1. Open `https://<your-site>/setup`. Each line says what is done and what to do.
2. Create your account at `/login`. Use the same email as your Supabase account: until you add your own email
   service, Supabase sends only about 2 emails an hour, and may send only to people on your Supabase team.
3. Back on `/setup`, press **Load the 1,000 sample dreams** once.
4. Open `/`, go to **Share**, write a dream, tick the consent box, and press **Release my dream**. It is on the globe.

### E. Dream films (paid AI calls, so it starts closed)

A dreamer can turn one of their dreams into a 20-second film: the first one is free (the sign-up credit), and each film
uses 1 dream credit. The film is made by the **film worker** (`../dreamclip/worker/`) on the Mac Studio, which holds the
AI keys, with the locked pipeline (Qwen4-Max, Nano Banana 3, HappyWan). Vercel needs no new settings for this.

1. Save the keys on the Mac Studio and start the worker: [`dreamclip/worker/README.md`](../dreamclip/worker/README.md).
2. `/setup` shows whether the worker checks in.
3. When you are ready to pay for AI calls (about 7.7 CNY per film): Supabase > Table Editor > `film_settings` >
   `films_open` = true. Set it back to false to stop new films at once.

**The director's questions.** On your own dream's film card, `POST /api/dreams/<id>/question` asks Qwen4-Max for the next
question (`lib/director-questions.ts`). It runs only when the dreamer taps the button. "Ask me a different question" sends the
director's last question back while it has no answer, and the new one takes its place. Limits: 3 questions a dream, 30 calls a day for
one person, and `film_settings.questions_daily_limit` (200) a day for the site; 0 stops them all. It reads `QWEN_API_KEY`. With a
personal plan key it asks only the people in the table `film_question_dreamers`; everybody else gets the fixed questions.

Before inviting friends: add your own email service (for example Resend's free plan) under
**Authentication > Emails > SMTP Settings**, so sign-up emails reach everyone.

## How it works

- **Accounts**: Supabase Auth (email + password, or a sign-in link). The session is a cookie shared by the browser
  and the server; `proxy.ts` refreshes it on each request. We never see or store passwords.
- **The game in Next.js**: `components/GamePage.tsx` reads each game page (`../index.html`, `../dreamwalk.html`, ...)
  at build time and shows its styles, markup and scripts in their original order. On `/`, `lib/site-bridge.ts` takes over
  the game's `Store` (see `../js/store.js`), so likes, comments, messages and connections go to Supabase. The same
  `js/*.js` files still work as a plain static page and in the Claude artifacts.
- **Fonts** are served from `public/fonts` (made once by `scripts/fetch-fonts.mjs`), so pages never wait for Google Fonts.

### Database (`../supabase/migrations/`)

| Table | Holds | Who can read |
| --- | --- | --- |
| `profiles` | anonymous dream name, birth year, gender, job, ethnicity (optional, never shown), consent time | the owner |
| `dreams` | the 1,000 samples and posted dreams; private by default | everyone if public or a sample; else the owner |
| `likes` | one like per person per dream; totals in `dreams.like_count` | the owner (totals are public) |
| `comments` | comments on dreams | whoever can see the dream |
| `messages` | messages to a dream's owner | sender and receiver |
| `links` | "Connect": one of your dreams to another dream | whoever can see both dreams |
| `credit_ledger` | dream credits: +1 free at sign-up, +5 or +8 per pack, -1 per dream video, - unspent dreams on a refund | the owner |
| `orders` | dream packs bought with Stripe (5 for $6.99, 8 for $9.99): pending, paid, failed or refunded | the owner |
| `dream_films` | one film per dream: in line, being made (which step), done (paths in the private `films` bucket), failed | whoever can see the dream |
| `film_picks` | the last film choices of each dreamer for each dream, and the talk with the film director: its questions, their answers and its notes | the owner |
| `film_settings` | one row: films open or closed, daily limits, when the worker last checked in | everyone (only the owner changes it) |
| `film_jobs`, `cost_ledger` | the worker's lock and last error; every AI cost in CNY | the server only |
| `film_question_calls`, `film_question_dreamers` | one row per live question, with its cost and no words; whose dreams a personal plan key may ask about | the server only |

Row Level Security is on for every table. Triggers fill in who posted, the dream name and the dates, so a browser cannot
fake them. Credits can only change on the server: `spend_dream_credit(dream_id)` (secret key only) charges a dream once,
and fails with `no_dream_credits` when the balance is 0.

Packs: `/buy` posts a pack id to `/api/checkout`, which makes a `pending` order and a Stripe Checkout Session for it
(prices only in `lib/packs.ts`). Stripe calls `/api/stripe/webhook` (signature checked with the raw body); the server
asks Stripe for the session again and calls `fulfill_dream_pack` (secret key only), which adds the dreams once even when
the webhook and the thank-you page arrive together. `charge.refunded` (full refunds) calls `refund_dream_pack`, which
takes back only the pack's unspent dreams. In live mode, packs can be bought only while films are open.

Films: the browser calls `request_dream_film(dream_id)`. It checks that the dream is yours, that films are open and the
daily limits, then spends 1 credit and puts the film in line; asking again for a failed film is free (3 tries in all).
The worker takes films with `claim_dream_film` (secret key only), uploads `<film id>/film.mp4` and `poster.jpg` to the
private `films` bucket, and the page plays them through signed links that last an hour. Others can watch the film only
while the dream is public.

## Work on it

```bash
cd web
cp .env.example .env.local   # fill in the three values
npm install
npm run dev                  # http://localhost:3000
```

Tests (they need a local Supabase, never the real one):

```bash
bash tests/local-supabase/start.sh          # Docker: Postgres + Auth + REST + Storage, applies the migrations
set -a; source /tmp/onedream-local.env; set +a
npm run test:db                             # 28 tests: safety rules, dream films (fake film worker, no AI), dream packs
# Browser test: put the same values in .env.local as NEXT_PUBLIC_..., plus for the packs test
# STRIPE_SECRET_KEY=sk_test_fake, STRIPE_WEBHOOK_SECRET=whsec_test_e2e, STRIPE_API_BASE=http://127.0.0.1:12111, then
node tests/fake-stripe.mjs &                # a fake Stripe API (no keys, no money)
npm run build && npm start &                # and in another terminal:
node tests/e2e.cjs                          # needs Playwright
node tests/e2e-films.cjs                    # dream films in the browser, with the fake film worker
node tests/e2e-own.cjs                      # the owner's start button while films are closed, with the fake film worker
node tests/e2e-spot.cjs                     # the exact place in Street View, on a pretend Google (site started with GOOGLE_MAPS_KEY=test-key)
node tests/e2e-social.cjs                   # "Continue with Google / Apple", round trip through a pretend provider
node tests/e2e-packs.cjs                    # buy, pay, webhook, refund, against the fake Stripe
node tests/e2e-account.cjs                  # "Delete my account" (same settings as e2e-packs)
```

On a normal computer you can use the Supabase CLI instead (`npx supabase init`, then `npx supabase start`); it reads the
same `supabase/migrations` folder.

## Next phases

Similar Dream search with embeddings (phase 2), Google sign-in, account deletion and launch
checks. Dream films (phase 3) are built: see section E. See the
[product plan](https://claude.ai/artifact/E23BNgZhGzf7n3ydwTzxyV).
