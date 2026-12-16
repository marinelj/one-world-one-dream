# Site setup scripts (Supabase, Vercel, Cloudflare, Stripe)

Claude used these on 14 Dec 2026 to set up the live site from the owner's MacBook Air, with two API tokens the owner
saved there. They need only Python 3.9+ and curl. No secret is ever printed.

| Script | What it does |
| --- | --- |
| `setup_supabase.py` | Uses your only organization (or makes "OneDream" on Free), makes project `onedream` in Tokyo (`ap-northeast-1`; Hong Kong is closed to new accounts), runs the SQL files in `supabase/migrations/` in order, loads the 1,000 sample dreams, saves the keys to `~/.config/onedream/site.env` and `worker.env`. |
| `setup_supabase.py auth-urls URL [PATTERN ...]` | Sets the sign-in Site URL and adds Redirect URLs. |
| `setup_supabase.py migrate` | Only runs SQL files that are new since the last run (for example `20261214180000_same_dream_recs.sql`). Run it from a fresh clone of `main`, so the new files are there. |
| `setup_stripe.py` | Dream packs: reads the Stripe secret key you saved in `~/.config/onedream/stripe-secret-key`, makes (or reuses) the webhook to `<site>/api/stripe/webhook` with the 5 events the site uses, saves its signing secret to `stripe-webhook-secret`, and sets `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in Vercel as sensitive. Test keys only, unless `--live` (real money, owner's yes). `--check` only reads. Then run `setup_vercel.py` to redeploy. |
| `setup_cloudflare.py` | Cloudflare Workers (free plan), after the owner imported the repo as Worker `onedream`: fixes the GitHub build settings (root `web`, OpenNext build and deploy commands), sets the 2 public build variables and the 3 Worker secrets, makes a Stripe test webhook for the Cloudflare address (its own secret in `stripe-webhook-secret-cloudflare`), adds the address to Supabase's sign-in Redirect URLs, builds `main` and checks the pages. `--check` only reads (and shows CPU time per request). `--make-main` also sets the sign-in Site URL. `--live` = live Stripe key, owner's yes only. Needs `cloudflare-token` (a user API token). |
| `setup_vercel.py` | Makes Vercel project `onedream` (root `web`, server code in Tokyo `hnd1`), sets the 3 environment variables, builds `main` for production, then sets the sign-in links. If Vercel can't link GitHub, it uploads a fresh copy of `main` with the Vercel CLI (needs Node.js). `--cli` forces that. |
| `apple_secret.py --team ... --client-id ... --p8 ...` | Makes the "Secret Key (for OAuth)" for Sign in with Apple from Apple's `.p8` key, valid 6 months (`docs/OWNER-STEPS.md` step 31). Uses only `openssl`; prints the secret, never the key. |

Run them on the Mac that holds the tokens, from this folder (or from a copy with `sql/` and `data/dreams.json` next to
the scripts):

```bash
python3 setup_supabase.py
python3 setup_vercel.py
```

Both are safe to run again: they reuse what exists and skip SQL files that already ran. They stop with a `STOP:` line
rather than pick anything paid, and they never change `film_settings.films_open`.

Before the SQL files, `setup_supabase.py` turns on Supabase's usual default grants for the `public` schema. The SQL
files expect them (Row Level Security then decides who sees what), and newer projects may start without them.

Files in `~/.config/onedream/` (all mode 600): `supabase-token` and `vercel-token` (yours; delete them on the websites
when you no longer need them), `supabase-db-password` (random, made here), `site.env`, `worker.env`,
`supabase-project.json` and `vercel-project.json` (no secrets).
