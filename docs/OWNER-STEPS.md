# Your steps: what only you can do (2026-12-13)

Claude and Antigravity can't make accounts, click in your consoles, hold your keys or pay. These steps are yours.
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

## B. Supabase: database and sign-in (15 minutes, free)

4. Do **A** in [`web/README.md`](../web/README.md) ("Set it up"): make the project, run the first SQL file, open the API keys page.
5. Run the second and third SQL files the same way, in this order: SQL Editor > New query > paste
   [`supabase/migrations/20261213000000_dream_films.sql`](../supabase/migrations/20261213000000_dream_films.sql) > Run,
   then a new query with
   [`supabase/migrations/20261214000000_film_options.sql`](../supabase/migrations/20261214000000_film_options.sql)
   (film style and "faces and people" choices) > Run.
   If you already ran the first two files before 14 Dec 2026, run only the third one now.
6. Save the Supabase address and secret key on the Mac Studio, for the film worker. Copy the **Project URL**, run line 1;
   copy the **secret key** (`sb_secret_...`), run line 2:
   ```bash
   printf 'SUPABASE_URL=%s\n' "$(pbpaste)" > ~/.config/onedream/worker.env
   printf 'SUPABASE_SECRET_KEY=%s\n' "$(pbpaste)" >> ~/.config/onedream/worker.env && chmod 600 ~/.config/onedream/worker.env
   ```

## C. Vercel: the website (10 minutes, free)

7. Do **B** in `web/README.md`: import the repo, Root Directory `web`, the 3 environment variables, Deploy.
8. Do **C** in `web/README.md`: in Supabase, set the Site URL and Redirect URLs to your Vercel address.
9. Do **D** in `web/README.md`: open `/setup`, make your account, press **Load the 1,000 sample dreams**.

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
