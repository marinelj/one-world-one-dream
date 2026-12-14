# Your steps: what only you can do (2026-12-13, updated 14 Dec: B and C done, step 8 done, new part J: Stripe; parts H and I are Google and Apple sign-in)

Claude and Antigravity can't make accounts, type your passwords, hold your keys or pay. These steps are yours.
Do them in this order. Steps 1 to 14 are free. Step 17 is where money starts (your "yes").
Part J (selling dream packs with Stripe) is free in test mode; real payments need step 43, your "yes".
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
8. ✅ Done (you said so on 14 Dec): Vercel is connected to GitHub, so every merge to `main` updates the site.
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

- **Payments (decided 14 Dec: Stripe, 1 free dream, then 5 for $6.99 or 8 for $9.99):** the code is built (part J).
  Still yours: **which business sells**. Stripe does not open accounts for businesses in mainland China, so real
  payments need a company (or a person with a bank account) in a Stripe country, for example a US company through
  Stripe Atlas or a Hong Kong / Singapore company. See part J, step 42.
- **Prices vs. cost:** one film costs about 7.7 CNY (about $1.10) at list price, and Stripe keeps about 4.4% + $0.30 of
  a payment from a card issued outside the US. So the 8-pack leaves about $0.04 a dream and the 5-pack about $0.16, before
  the free dream (about $1.10 each new user) and Vercel Pro + Supabase Pro ($45 a month). The prices are one line each
  in `web/lib/packs.ts`, so changing them is quick.
- **Minimum age:** under China's PIPL, data of children under 14 needs a parent's consent. Pick 14 (simplest) or plan
  for parent consent.
- **Privacy policy:** making a film sends the dream text to Alibaba Cloud (Qwen4-Max, HappyWan) and Google (Gemini).
  Claude can draft the policy; you approve it.
- **Paid plans at launch:** Vercel Hobby is for non-commercial use only, so selling packs needs Vercel Pro ($20 a month).
  Free Supabase projects pause after a week without use; Supabase Pro is $25 a month.
- Still open from before: Beijing vs Singapore video region, Inngest vs Temporal (not needed yet: the film worker does
  the job for the pilot).

## J. Sell dream packs with Stripe (test mode first: free, no real money)

What is built: a shop page at `/buy` (1 free dream, 5 for $6.99, 8 for $9.99), Stripe's own payment page (cards,
and Alipay / WeChat Pay once you turn them on), and a webhook that adds the dreams once per payment. Prices live on the
server only. In live mode, packs can be bought only while dream films are open (`films_open`).

**Can Stripe take your country?** Not for a business in mainland China: China is not on Stripe's list of 51 countries
(stripe.com/global). Hong Kong, Singapore, the US and Japan are. **Can people in China pay?** Yes: Stripe accounts in
Hong Kong, Singapore and the US (and others) take China UnionPay cards, and Alipay and WeChat Pay for buyers in China.
WeChat Pay needs a working website with prices and is for selling to people (B2C), which fits.

Test mode (about 20 minutes, free):

34. **Make a Stripe account:** https://dashboard.stripe.com/register (email, name, password), then confirm the email.
    It asks for a country: pick the country of the business you will sell through later (step 42). A Stripe account
    can't change country later, but test mode works right away, before any business check.
35. **Copy the test secret key:** in the Dashboard, make sure the top bar says **Test mode** or **Sandbox**. Then
    Developers > **API keys** > Secret key > Reveal. It starts with `sk_test_`.
36. **Put it in Vercel:** vercel.com > `onedream` > Settings > **Environment Variables** > Add. Key
    `STRIPE_SECRET_KEY`, value = the `sk_test_...` key, environments Production and Preview, tick **Sensitive**, Save.
37. **Make the webhook:** Stripe Dashboard (still in test mode) > Workbench > **Webhooks** > **Create an event destination**.
    - Events from: **Your account**. Payload: **Snapshot** (keep the API version it shows).
    - Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
      `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`. Continue.
    - Destination type: **Webhook endpoint**. Continue.
    - Endpoint URL: `https://onedream-delta.vercel.app/api/stripe/webhook` (your own domain instead, after part D). Create.
    - On the destination's page, **Reveal** the Signing secret. It starts with `whsec_`.
38. **Put it in Vercel:** same place as step 36. Key `STRIPE_WEBHOOK_SECRET`, value = the `whsec_...` secret, Sensitive, Save.
39. **Add the dream packs to the database:** Supabase > SQL Editor > New query > paste all of
    `supabase/migrations/20261214190000_dream_packs.sql` > Run. (It is safe to run twice. Claude can run it from your
    Air instead, like the first 3 files, if you say so.)
40. **Restart the site with the new keys:** Vercel > `onedream` > Deployments > the newest one > ⋯ > **Redeploy**.
    (Keys added in Vercel only reach new deployments.)
41. **Try it:** open `/setup`: it should say **Stripe is connected in test mode** and **The Stripe webhook secret is set**.
    Then open `/buy`, sign in, press **Buy 5 dreams**, and pay with card `4242 4242 4242 4242`, any future date, any 3
    numbers. You come back to "Thank you! 5 dreams were added". In Stripe, Workbench > Webhooks > your destination >
    Event deliveries should show `200`. Tell Claude, and Claude checks the order in the database.

Going live (real money, later, needs your "yes"):

42. **Pick the business that sells**, then activate it in Stripe (Settings > Business > Activate payments: company,
    ID, bank account). Options: a US company through Stripe Atlas (stripe.com/atlas: $500 once, then $100 a year for the
    registered agent plus Delaware's yearly tax), or a Hong Kong / Singapore company with a bank account there.
    Ask an accountant about tax on sales to China (VAT on digital services).
43. **Your yes to real payments:** upgrade Vercel to Pro ($20 a month; Hobby is for non-commercial use). In Stripe,
    turn on Alipay and WeChat Pay (Settings > **Payment methods**; cards, including UnionPay, are on already). Then
    redo steps 35 to 38 with test mode **off** (the keys start with `sk_live_`, and the live webhook has its own
    `whsec_`), replace both values in Vercel, and redeploy. Packs can be bought only while `films_open` is true.
44. **Refunds:** refund in Stripe (Payments > the payment > Refund). A full refund takes back that pack's dreams that are
    not used yet; a part refund leaves the dreams alone.

