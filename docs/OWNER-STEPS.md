# Your steps: what only you can do (2026-12-13, updated 14 Dec: B and C done)

Claude and Antigravity can't make accounts, type your passwords, hold your keys or pay. These steps are yours.
Do them in this order. Steps 1 to 14 are free. Step 17 is where money starts (your "yes").
Never paste a key into a chat: copy it, then run the `pbpaste` line on the Mac Studio.

## A. Keys (10 minutes)

1. **Reset the Token Plan key you pasted in chat** (it starts with `sk-sp-`). Model Studio console
   (bailian.console.aliyun.com) > Token Plan (订阅) > My subscription (我的订阅) > reset the key.
   Keep Token Plan only for coding tools: its rules forbid automated scripts and app backends, so the website can't use it.
2. **Make a normal Model Studio key for the website.** Same console, Beijing region > API Key > Create API Key.
   It starts with `sk-` (not `sk-sp-`) and bills pay-as-you-go. Also set a spending alert in Billing (费用预警),
   for example 300 CNY a month.
3. **Save it on the Mac Studio.** Copy the new key, then in Terminal:
   ```bash
   mkdir -p ~/.config/onedream && chmod 700 ~/.config/onedream
   pbpaste > ~/.config/onedream/dashscope-key && chmod 600 ~/.config/onedream/dashscope-key
   ```
   If you also want `make_dream.py` runs by hand, save the same key at `~/.config/dashscope/key` (`pbpaste > ~/.config/dashscope/key`).

## B. Supabase: database and sign-in (done by Claude, 14 Dec 2026)

Claude set it up from your MacBook Air with the access token you saved there
(scripts: [`scripts/site-setup/`](../scripts/site-setup/README.md)).

- Project `onedream` in your free organization, region **Tokyo** (`ap-northeast-1`). Hong Kong is closed to new
  accounts, and a project can't change region later.
- Address: `https://xhjqnqfkjwlcbcmoyrjq.supabase.co`. The 3 SQL files ran in order, the 1,000 sample dreams are
  loaded, and `films_open` is `false`.
- The keys and the database password are only on the Air, in `~/.config/onedream/` (mode 600): `site.env` (website),
  `worker.env` (film worker, with its own secret key `film_worker`) and `supabase-db-password`.

4. ✅ Done: project, the 3 SQL files and the sample dreams.
5. ✅ Done: sign-in Site URL and Redirect URLs point to the site.
   - New SQL file, 14 Dec: `20261214180000_same_dream_recs.sql` (the "same dream" recommender). Claude can run it
     from the Air (`python3 setup_supabase.py migrate` in a fresh clone of `main`, in `scripts/site-setup/`), or you
     paste the whole file into Supabase > SQL Editor > New query > Run. Until then, the list still sorts, using how
     alike the dreams are.
5a. **New, before step 17: run the film choices SQL file** (14 Dec 2026: place, tone, voices, recurring, age,
    gender, work). Easiest: ask Claude to run `python3 setup_supabase.py migrate` on the Air (it runs this file and
    the one above, each only once). Or by hand: Supabase > **SQL Editor** > **New query**, open
    [`supabase/migrations/20261214190000_film_choices.sql`](../supabase/migrations/20261214190000_film_choices.sql) on
    GitHub, press **Copy raw file**, paste it, press **Run**. You should see "Success. No rows returned". Run it once.
    Films stay closed until step 17, so nothing breaks before you do this.
   - New SQL file, 15 Dec: `20261215140000_film_picks.sql` (the film card quietly remembers your choices). You said
     yes to Claude running it with `migrate` from the Air after its PR merged. Until it runs, the card starts from the
     dream, as before.
6. **Later, before step 15: copy `worker.env` to the Mac Studio.** On the Air, in Terminal:
   `pbcopy < ~/.config/onedream/worker.env`. Then on the Mac Studio (same Apple ID, so the clipboard is shared):
   ```bash
   mkdir -p ~/.config/onedream && chmod 700 ~/.config/onedream
   pbpaste > ~/.config/onedream/worker.env && chmod 600 ~/.config/onedream/worker.env
   ```
   Then copy any other text, so the key doesn't stay in the clipboard. If the clipboard isn't shared, AirDrop the
   file and move it to `~/.config/onedream/worker.env`.

## C. Vercel: the website (done by Claude, 14 Dec 2026)

- Live at **https://onedream-delta.vercel.app**. Team `marine-team` (Hobby, free), project `onedream`, root folder
  `web`, server code in Tokyo (`hnd1`, next to the database). The 3 environment variables are set, and the secret one
  is "sensitive", so nobody can read it back.

7. **Make your account.** Open https://onedream-delta.vercel.app/login, sign up with your email, and click the link in
   the email from Supabase. Supabase's built-in email only reaches members of your Supabase organization (about 2
   mails an hour), so friends need step 14 first.
8. **Let GitHub pushes update the site.** vercel.com > `onedream` > Settings > Git > Connect Git Repository > GitHub.
   Allow the Vercel app on `marinelj/one-world-one-dream`, then pick that repo. Until then, new versions go out from
   the Air: `cd ~/Projects/onedream-setup && python3 setup_vercel.py` (Claude can run it for you).
9. **After step 8, delete the 2 setup tokens:** supabase.com > Account > Access Tokens, and vercel.com > Account
   Settings > Tokens. Then delete `~/.config/onedream/supabase-token` and `~/.config/onedream/vercel-token` on the Air.

## D. A domain that works in China (30 minutes, about 60 to 100 CNY a year)

`.vercel.app` addresses are often blocked in mainland China. Your own domain helps (Vercel says so too), and no ICP
filing is needed, because Vercel's servers are outside mainland China.

10. Buy a `.com` domain, for example at Alibaba Cloud (阿里云域名, needs real-name check) or Cloudflare.
11. Vercel > your project > Settings > Domains > Add > type the domain. Copy the DNS records Vercel shows into your
    domain's DNS settings. Wait until Vercel says "Valid Configuration".
12. Supabase > Authentication > URL Configuration: Site URL = `https://your-domain`, add `https://your-domain/**`.
13. Test on a phone using mobile data, no VPN: open the site, sign up, open a dream. Tell Claude if anything is slow or
    fails. (Fixes, if needed: a Supabase custom domain on the Pro plan, or a mirror in Hong Kong.)

## E. Email, before you invite friends (10 minutes, free)

14. Supabase's built-in email sends only about 2 mails an hour. Make a free [Resend](https://resend.com) account, verify
    your domain there (more DNS records), make an API key. Then Supabase > Authentication > Emails > SMTP Settings:
    host `smtp.resend.com`, port `465`, user `resend`, password = the Resend API key, sender `hello@your-domain`.

## F. Turn on dream films (this is where money starts)

15. On the Mac Studio, in Terminal (the Mac must stay on: System Settings > Energy > prevent automatic sleeping):
    ```bash
    brew install ffmpeg        # if it is not there yet
    cd ~/Projects/one-world-one-dream && git pull
    bash dreamclip/worker/install-mac.sh --daily-cap-cny 40
    ```
16. Open `/setup` on your site. It should say **The film worker is running**.
17. **Your yes to paid calls:** Supabase > Table Editor > `film_settings` > set `films_open` to `true`.
    Each film costs you about 7.7 CNY at list price (Qwen4-Max ~0.1, Nano Banana 3 stills ~1.5, HappyWan 6.0).
    The worker never spends more than 7.8 CNY per film or 40 CNY per 24 hours. Set `films_open` back to `false` to stop.
18. Open one of your dreams and press **Make my dream film** (your free credit). It's ready in about 10 minutes.

## G. Decisions only you can make

- **Payments for the 99 CNY pack:** WeChat Pay and Alipay merchant accounts usually need a business licence (营业执照).
  Pick the provider and the business entity; Claude builds the payment code after that.
- **Minimum age:** under China's PIPL, data of children under 14 needs a parent's consent. Pick 14 (simplest) or plan
  for parent consent.
- **Privacy policy:** making a film sends the dream text to Alibaba Cloud (Qwen4-Max, HappyWan) and Google (Gemini).
  Claude can draft the policy; you approve it.
- **Paid plans at launch:** Vercel Hobby is for non-commercial use only, so selling packs needs Vercel Pro ($20 a month).
  Free Supabase projects pause after a week without use; Supabase Pro is $25 a month.
- Still open from before: Beijing vs Singapore video region, Inngest vs Temporal (not needed yet: the film worker does
  the job for the pilot).
