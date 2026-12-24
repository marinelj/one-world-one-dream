# Your steps: what only you can do (2026-12-13, updated 15 Dec: new part K: move the site to Cloudflare; part J is Stripe; parts H and I are Google and Apple sign-in; 16 Dec: steps 5a and 36-41 marked done)

Claude and Antigravity can't make accounts, type your passwords, hold your keys or pay. These steps are yours.
Do them in this order. Steps 1 to 14 and 19 to 25 are free. Money starts at step 17 (dream films, your "yes")
and step 26 (Apple sign-in, 99 USD a year, later).
Part J (selling dream packs with Stripe) is free in test mode; real payments need step 43, your "yes".
Part K moves the website from Vercel to Cloudflare (free plan, selling allowed). Vercel stays live until Cloudflare is checked.
Never paste a key into a chat: copy it, then run the `pbpaste` line on the Mac Studio.

## A. Keys (10 minutes)

1. **Reset the Token Plan key you pasted in chat** (it starts with `sk-sp-`). Model Studio console
   (bailian.console.aliyun.com) > Token Plan (订阅) > My subscription (我的订阅) > reset the key.
   Its rules say: interactive use in coding and agent tools only. Alibaba may also use what it sends and makes to improve
   its models. So the film maker uses it for your own dreams only (22 Dec).
2. ✅ Settled (23 Dec, your decision): the plan key stays. Nothing to do.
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
5a. ✅ Done (15 Dec, 15:53 UTC, Claude ran `migrate` from the Air: same_dream_recs, film_choices and film_picks are in the live database). **Run the film choices SQL file** (14 Dec 2026: place, tone, voices, recurring, age,
    gender, work). Easiest: ask Claude to run `python3 setup_supabase.py migrate` on the Air (it runs this file and
    the one above, each only once). Or by hand: Supabase > **SQL Editor** > **New query**, open
    [`supabase/migrations/20261214190000_film_choices.sql`](../supabase/migrations/20261214190000_film_choices.sql) on
    GitHub, press **Copy raw file**, paste it, press **Run**. You should see "Success. No rows returned". Run it once.
    Films stay closed until step 17, so nothing breaks before you do this.
   - New SQL file, 15 Dec: `20261215140000_film_picks.sql` (the film card quietly remembers your choices). You said
     yes to Claude running it with `migrate` from the Air after its PR merged. Until it runs, the card starts from the
     dream, as before.
5b. ✅ Done (23 Dec, Claude ran it from the Air with your new Supabase token). **Switch on the 3 questions before a film**:
    `20261223090000_film_answers.sql` is in the live database. All 9 SQL files are applied now. To see it, sign in and open one
    of your own dreams: the questions are in its "Dream film" card.
5c. ✅ **Give the website the director's key** (done 23 Dec: secret `QWEN_API_KEY` on the Cloudflare Worker, and Claude ran
    `20261223120000_film_questions.sql`). The film director now asks its own questions, one at a time. `/setup` shows if the key is there.
6. ✅ Done (23 Dec: the file was already there, and Claude started the worker). **For the start button on your own dreams: copy
   `worker.env` to the Mac Studio.** Only needed again on a new Mac. On the Air, in Terminal:
   `pbcopy < ~/.config/onedream/worker.env`. Then on the Mac Studio (same Apple ID, so the clipboard is shared):
   ```bash
   mkdir -p ~/.config/onedream && chmod 700 ~/.config/onedream
   pbpaste > ~/.config/onedream/worker.env && chmod 600 ~/.config/onedream/worker.env
   ```
   Then copy any other text, so the key doesn't stay in the clipboard. If the clipboard isn't shared, AirDrop the
   file and move it to `~/.config/onedream/worker.env`.
   Claude did the rest after your yes: the database file `20261223150000_own_films.sql` and the film worker in the background.

## C. Vercel: the website (done by Claude, 14 Dec 2026)

- Live at **https://onedream-delta.vercel.app**. Team `marine-team` (Hobby, free), project `onedream`, root folder
  `web`, server code in Tokyo (`hnd1`, next to the database). The 3 environment variables are set, and the secret one
  is "sensitive", so nobody can read it back.

7. **Make your account.** Open https://onedream-delta.vercel.app/login, sign up with your email, and click the link in
   the email from Supabase. Supabase's built-in email only reaches members of your Supabase organization (about 2
   mails an hour), so friends need step 14 first.
8. ✅ Done (you said so on 14 Dec): Vercel is connected to GitHub, so every merge into `main` updates the site,
   and every pull request gets its own preview address.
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

15. **With the Token Plan key you have (your choice, 22 Dec: only your own dreams, one film at a time) there is nothing
    to do here:** name a dream in the chat. Claude tells you the cost, makes the 5 pictures after your yes, and asks once
    more before the video. Visitors can't ask for films.
    The rest of this step is for later, when other people's dreams become films. On the Mac Studio: Model Studio console (Beijing) > **API Key** > **Create**, a normal pay-as-you-go
    key that starts with `sk-` and not `sk-sp-`. Copy it, then in Terminal:
    ```bash
    (umask 077; pbpaste > ~/.config/onedream/dashscope-key)
    ```
    Then start the worker (the Mac must stay on: System Settings > Energy > prevent automatic sleeping):
    ```bash
    brew install ffmpeg        # if it is not there yet
    cd ~/Projects/one-world-one-dream && git pull
    bash dreamclip/worker/install-mac.sh --daily-cap-cny 40
    ```
16. Open `/setup` on your site. It should say **The film worker is running**.
17. **Your yes to paid calls:** Supabase > Table Editor > `film_settings` > set `films_open` to `true`.
    Each film costs you about 9 CNY at list price (Qwen4-Max ~0.5, 5 Nano Banana 3 stills ~2.5, HappyWan 6.0).
    The worker stops a film at 11.5 CNY, plus 3.2 for each free redraw the dreamer asks for (at most 2, so 17.9 CNY), and
    starts no new film once 24 hours could pass 40 CNY. Set `films_open` back to `false` to stop.
    (22 Dec: `films_open` is `false`: closed for visitors, your choice.)
18. Open one of your dreams and press **Make my dream film** (your free credit). It's ready in about 10 minutes.

## G. Decisions only you can make

- **Payments (decided 14 Dec: Stripe, 1 free dream, then 5 for $6.99 or 8 for $9.99):** the code is built (part J).
  Still yours: **which business sells**. Stripe does not open accounts for businesses in mainland China, so real
  payments need a company (or a person with a bank account) in a Stripe country, for example a US company through
  Stripe Atlas or a Hong Kong / Singapore company. See part J, step 42.
- **Prices vs. cost:** one film costs about 9 CNY (about $1.28) at list price since it has 5 pictures (it was 7.7 CNY with
  3), and Stripe keeps about 4.4% + $0.30 of a payment from a card issued outside the US. So the 8-pack now **loses** about
  $0.12 a dream and the 5-pack only just covers its cost, before the free dream (about $1.28 each new user) and Vercel Pro + Supabase Pro ($45 a month). The prices are one line each
  in `web/lib/packs.ts`, so changing them is quick.
- **Minimum age (decided 23 Dec: 14):** under China's PIPL, data of children under 14 needs a parent's consent.
- **Privacy page:** written (22 Dec), at `/privacy` once you approve it. Yours: read the text and say yes. The contact
  address and the minimum age are in it (23 Dec).
- **Paid plans at launch:** Vercel Hobby is for non-commercial use only, so the site moves to Cloudflare Workers Free
  (part K, $0). If its 10 ms of CPU per request is too tight, Workers Paid is $5 a month (your yes first).
  Free Supabase projects pause after a week without use; Supabase Pro is $25 a month.
- Still open from before: Beijing vs Singapore video region, Inngest vs Temporal (not needed yet: the film worker does
  the job for the pilot).

## H. "Continue with Google" on the sign-in page (20 minutes, free)

The button is already on the site, hidden. It shows by itself about a minute after step 23.
Google sign-in doesn't work in mainland China without a VPN (Google is blocked there), so email sign-in stays.

19. **Make a Google Cloud project.** Open https://console.cloud.google.com and sign in with your Google account.
    Top bar > project list > **New project** > name `OneDream` > **Create**. Check that `OneDream` is now picked in the
    top bar.
20. **Set up the sign-in screen.** Open https://console.cloud.google.com/auth/overview > **Get started**.
    App name `One World, One Dream`, user support email = your email > **Next**. Audience: **External** > **Next**.
    Contact email = your email > **Next**. Tick the agreement > **Continue** > **Create**.
    Leave the logo empty for now: a logo makes Google review the app first, which takes days.
21. **Pick what the site may read.** Left menu > **Data Access** > **Add or remove scopes**. Tick `openid`,
    `.../auth/userinfo.email` and `.../auth/userinfo.profile` > **Update** > **Save**. These three are "non-sensitive",
    so Google doesn't need to review anything.
22. **Make the client.** Left menu > **Clients** > **Create client**. Application type **Web application**,
    name `OneDream website`.
    - Authorized JavaScript origins > **Add URI**: `https://onedream-delta.vercel.app`
    - Authorized redirect URIs > **Add URI**: `https://xhjqnqfkjwlcbcmoyrjq.supabase.co/auth/v1/callback`

    Press **Create**. A box shows the **Client ID** and the **Client secret**. Google shows the secret only now, so keep
    this box open for step 23 (or press **Download JSON**). Never paste the secret into a chat.
23. **Give them to Supabase.** Open
    https://supabase.com/dashboard/project/xhjqnqfkjwlcbcmoyrjq/auth/providers > **Google**. Switch it on. Paste the
    Client ID into **Client IDs** and the secret into **Client Secret (for OAuth)**. Leave the other switches off >
    **Save**. Then copy any other text, so the secret doesn't stay in the clipboard.
24. **Open it to everyone.** Back in Google: left menu > **Audience** > **Publish app** > **Confirm**. The status
    becomes "In production". (Before this, only the "test users" listed there can sign in.)
25. **Test.** Wait a minute, then open https://onedream-delta.vercel.app/login in a private window. "Continue with
    Google" shows above the email form. Sign in with it. `/setup` now says "Sign in with Google is on".

Good to know:
- Google's screen says "to continue to xhjqnqfkjwlcbcmoyrjq.supabase.co". That is normal and safe, but it looks odd.
  To show your own name there later, Supabase has a custom domain add-on (10 USD a month, needs Supabase Pro).
- When you get your own domain (step 11), add `https://your-domain` to the Authorized JavaScript origins in step 22.
- If someone made an account with email and password and later uses Google with the same email, Supabase joins
  them into one account, so they keep their dreams.

## I. "Continue with Apple" (later: needs the Apple Developer Program, 99 USD a year)

You chose Google first (14 Dec). The Apple button is on the site too, hidden until step 32. Apple sign-in works in
mainland China, so it matters for dreamers there.

26. **Join the Apple Developer Program.** https://developer.apple.com/programs/enroll > sign in with your Apple
    Account (two-factor sign-in must be on) > enroll as an **Individual** > pay 99 USD a year (shown in your local
    currency). Apple can take up to 48 hours to approve.
27. **Find your Team ID.** https://developer.apple.com/account > **Membership details** > **Team ID** (10 letters
    and digits). Write it down.
28. **Make an App ID.** Certificates, IDs & Profiles > **Identifiers** > **+** > **App IDs** > Continue > **App** >
    Continue. Description `OneDream`, Bundle ID **Explicit**, for example `com.marinelj.onedream`. Under
    Capabilities tick **Sign in with Apple** > Continue > **Register**.
29. **Make the website's Services ID.** Identifiers > **+** > **Services IDs** > Continue. Description
    `One World, One Dream` (people see this name on Apple's screen), Identifier for example
    `com.marinelj.onedream.web` > Continue > **Register**. Click it in the list > tick **Sign in with Apple** >
    **Configure**:
    - Primary App ID: `OneDream`
    - Domains and Subdomains: `xhjqnqfkjwlcbcmoyrjq.supabase.co`
    - Return URLs: `https://xhjqnqfkjwlcbcmoyrjq.supabase.co/auth/v1/callback`

    **Next** > **Done** > **Continue** > **Save**.
30. **Make the key.** **Keys** > **+** > name `OneDream sign in` > tick **Sign in with Apple** > **Configure** >
    Primary App ID `OneDream` > Save > Continue > **Register** > **Download**. You can download
    `AuthKey_XXXXXXXXXX.p8` only once. Keep it private, on the Mac Studio:
    ```bash
    mkdir -p ~/.config/onedream && chmod 700 ~/.config/onedream
    mv ~/Downloads/AuthKey_*.p8 ~/.config/onedream/ && chmod 600 ~/.config/onedream/AuthKey_*.p8
    ```
31. **Make the secret.** Apple doesn't give you one: you sign it with the key. On the Mac Studio (nothing is sent
    anywhere, and the key is never shown):
    ```bash
    cd ~/Projects/one-world-one-dream && git pull
    python3 scripts/site-setup/apple_secret.py --team YOUR_TEAM_ID --client-id com.marinelj.onedream.web \
      --p8 ~/.config/onedream/AuthKey_XXXXXXXXXX.p8 | pbcopy
    ```
    It prints the date the secret stops working (6 months from today).
32. **Give it to Supabase.** Supabase > Authentication > Sign In / Providers > **Apple**. Switch it on. Client IDs:
    `com.marinelj.onedream.web` (the Services ID, not the App ID). **Secret Key (for OAuth)**: paste > **Save**. Test it
    like step 25.
33. **Every 6 months: a new secret.** Put a reminder in your calendar for a week before the date from step 31. Then do
    steps 31 and 32 again. If you forget, Apple sign-in stops with "invalid_client" (email and Google keep working).

Later, after section E (your domain and Resend): people can pick "Hide My Email", and Apple then gives a relay
address. For mails to reach them, add your domain in Certificates, IDs & Profiles > **Services** > **Sign in with
Apple for Email Communication**. Sign-in itself works without this.

## J. Sell dream packs with Stripe (test mode first: free, no real money)

What is built: a shop page at `/buy` (1 free dream, 5 for $6.99, 8 for $9.99), Stripe's own payment page (cards,
and Alipay / WeChat Pay once you turn them on), and a webhook that adds the dreams once per payment. Prices live on the
server only. In live mode, packs can be bought only while dream films are open (`films_open`).

**Can Stripe take your country?** Not for a business in mainland China: China is not on Stripe's list of 51 countries
(stripe.com/global). Hong Kong, Singapore, the US and Japan are. **Can people in China pay?** Yes: Stripe accounts in
Hong Kong, Singapore and the US (and others) take China UnionPay cards, and Alipay and WeChat Pay for buyers in China.
WeChat Pay needs a working website with prices and is for selling to people (B2C), which fits.

Test mode (about 10 minutes for you, free). Claude does steps 36 to 40 from your Air with
[`scripts/site-setup/setup_stripe.py`](../scripts/site-setup/README.md); the "by hand" lines are the fallback.

34. ✅ Done (15 Dec): you made a Stripe account. (The `pk_live_...` key you sent is the publishable key. It is public,
    and the site doesn't need it: Stripe's own payment page is used.)
35. ✅ Done (15 Dec): **Save the TEST secret key on the Air.** Stripe Dashboard > switch on **Test mode** (or open your **Sandbox**) >
    Developers > **API keys** > Secret key > **Reveal** > copy. It must start with `sk_test_`. Then on the Air, in Terminal:
    ```bash
    mkdir -p ~/.config/onedream && chmod 700 ~/.config/onedream
    pbpaste > ~/.config/onedream/stripe-secret-key && chmod 600 ~/.config/onedream/stripe-secret-key
    ```
    Then copy any other text, so the key doesn't stay in the clipboard. Never paste a secret key into a chat.
36. ✅ Done (15 Dec, 17:15 UTC). **Key into Vercel** (Claude: `python3 setup_stripe.py`). By hand: vercel.com > `onedream` > Settings >
    **Environment Variables** > Add `STRIPE_SECRET_KEY` = the `sk_test_...` key, Production and Preview, **Sensitive**.
    If the script says the Vercel token **cannot reach the team** (Vercel answers 403), make a new token:
    vercel.com > Account Settings > **Tokens** > **Create** > Scope = **marine-team** (the team that holds `onedream`) >
    copy it, then on the Air: `(umask 077; pbpaste > ~/.config/onedream/vercel-token)`. (15 Dec: needed once.)
37. ✅ Done (15 Dec, test mode): **The webhook** (Claude: same script; it makes the webhook with the Stripe API and saves its secret on the Air).
    By hand: Stripe Dashboard (test mode) > Workbench > **Webhooks** > **Create an event destination** > **Your account** >
    Payload **Snapshot** > events `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
    `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded` > **Webhook endpoint** >
    URL `https://onedream-delta.vercel.app/api/stripe/webhook` > Create > **Reveal** the signing secret (`whsec_...`).
38. ✅ Done (15 Dec, 17:15 UTC). **Webhook secret into Vercel** (Claude: same script). By hand: add `STRIPE_WEBHOOK_SECRET` = the `whsec_...` value,
    Sensitive.
39. ✅ Done (15 Dec, ~16:05 UTC). **Dream packs in the database** (Claude: `python3 setup_supabase.py migrate`, which runs
    `supabase/migrations/20261215160000_dream_packs.sql` once). By hand: Supabase > SQL Editor > New query > paste the
    whole file > Run. Safe to run twice.
40. ✅ Done (15 Dec, 17:15 UTC). **Redeploy** so the site reads the new keys (Claude: `python3 setup_vercel.py`). By hand: Vercel > `onedream` >
    Deployments > the newest one > ⋯ > **Redeploy**.
41. ✅ Done (15 Dec, 17:22 UTC: your test purchase of 5 dreams was checked in the database). **Try it:** open `/setup`: it should say **Stripe is connected in test mode** and **The Stripe webhook secret is set**.
    Then open `/buy`, sign in, press **Buy 5 dreams**, and pay with card `4242 4242 4242 4242`, any future date, any 3
    numbers. You come back to "Thank you! 5 dreams were added". In Stripe, Workbench > Webhooks > your destination >
    Event deliveries should show `200`. Tell Claude, and Claude checks the order in the database.
    Test buying gives free dreams, so it **closes by itself while `films_open` is true**: a test dream can never pay
    for a real film. Opening films for real means going live first (steps 42-43).

Going live (real money, later, needs your "yes"):

42. **Pick the business that sells**, then activate it in Stripe (Settings > Business > Activate payments: company,
    ID, bank account). 15 Dec: your Stripe account is a **US** account and Stripe says it can already take payments,
    so this may be done; check that Settings > Business shows the company or person you want to sell as. Options: a US company through Stripe Atlas (stripe.com/atlas: $500 once, then $100 a year for the
    registered agent plus Delaware's yearly tax), or a Hong Kong / Singapore company with a bank account there.
    Ask an accountant about tax on sales to China (VAT on digital services).
43. **Your yes to real payments:** the site must run on Cloudflare first (part K; Vercel Hobby is for non-commercial use). In Stripe,
    turn on Alipay and WeChat Pay (Settings > **Payment methods**; cards, including UnionPay, are on already). Then
    save the live secret key (`sk_live_...`, test mode **off**) on the Air the same way as step 35, and tell Claude
    "go live": Claude runs `setup_cloudflare.py --live` (a live webhook with its own secret, both values replaced in the
    Cloudflare Worker; it also takes back the unspent dreams from test purchases, which then show as refunded) and rebuilds. Packs can be
    bought only while `films_open` is true.
44. **Refunds:** refund in Stripe (Payments > the payment > Refund). A full refund takes back that pack's dreams that are
    not used yet; a part refund leaves the dreams alone.

## K. Move the website to Cloudflare (free, selling allowed, 15 minutes for you)

Why: Vercel Hobby is for non-commercial use only, and the site sells dream packs. Cloudflare Workers Free has no such
rule and costs $0 (100,000 page requests a day; the game's files are free and don't count). Cloudflare builds the site
from GitHub on every merge to `main`, like Vercel does now. **Vercel stays live until the Cloudflare site is checked.**
Card numbers are typed only on Stripe's own payment page, never on our site (Cloudflare's free terms forbid collecting
card numbers on a free site); keep it that way.

45. ✅ Done: **Make a Cloudflare account (free, no card).** https://dash.cloudflare.com/sign-up > email + password > click the
    link in the email. If it offers a paid plan, skip it.
46. ✅ Done (the site is https://onedream.topsecret-jia.workers.dev): **Connect GitHub and make the Worker.** In the dashboard: **Workers & Pages** > **Create application** > **GitHub**
    (sign in to GitHub if asked) > install the Cloudflare app on `marinelj` with **Only select repositories** =
    `one-world-one-dream` > pick that repo. On the "Configure your project" page type (names can differ a little):
    - Project / Worker name: `onedream` (exactly this)
    - Build command: `npx opennextjs-cloudflare build`
    - Deploy command: `npx opennextjs-cloudflare deploy`
    - Advanced settings > Path (root directory): `web`

    Press **Save and Deploy** (or **Deploy**). If it asks for a `workers.dev` subdomain, pick a short one (your site becomes
    `https://onedream.<that>.workers.dev`). The first build makes a site without sign-in; step 48 adds the keys.
47. **Make an API token and save it on the Air.** Cloudflare > top right person icon > **My Profile** > **API Tokens** >
    **Create Token** > **Create Custom Token** > Get started. Name: `onedream-setup`. Permissions, 3 rows, each
    **Account**: `Workers Scripts` = Edit, `Workers Builds Configuration` = Edit, `Account Analytics` = Read. Account
    Resources: Include > your account. **Continue to summary** > **Create Token** > **Copy**. On the Air, in Terminal:

    ```bash
    (umask 077; pbpaste > ~/.config/onedream/cloudflare-token)
    ```

    Never paste it into a chat. Then tell Claude "cloudflare saved".
48. ✅ Done (22 Dec: `/setup` on the Cloudflare site shows the keys and the webhook secret are set). Claude (from the Air): `python3 setup_cloudflare.py --check`, then `python3 setup_cloudflare.py`. It sets the 2
    public build values and the 3 secret keys on the Worker, makes a Stripe **test** webhook for the Cloudflare address,
    lets sign-in links come back to it, builds `main`, and checks the pages. Nothing paid.
49. ✅ Done (reported by Antigravity, 22 Dec): **Try the Cloudflare site:** sign in, open the globe and a dream, then `/buy` > Buy 5 dreams > card
    `4242 4242 4242 4242`. Tell Claude; Claude checks the order, the webhook and the CPU time per request.
50. **Switch, 1 minute, by hand:** https://supabase.com/dashboard/project/xhjqnqfkjwlcbcmoyrjq/auth/url-configuration >
    **Site URL** = `https://onedream.topsecret-jia.workers.dev` > **Save**. Under **Redirect URLs**, check that
    `https://onedream.topsecret-jia.workers.dev/**` is in the list; if not, **Add URL**. Sign-in emails then link to
    Cloudflare. (`setup_cloudflare.py --make-main` does the same, but needs new Supabase and Cloudflare tokens.) Then tell
    Claude, who deletes the old Vercel Stripe webhook. If Google sign-in is on, add the Cloudflare address to the Google client's
    Authorized JavaScript origins (part H). Your own domain (part D) is then added in Cloudflare instead of Vercel:
    Worker `onedream` > Settings > **Domains & Routes** > Add > Custom domain.
51. **After a week on Cloudflare:** delete the Vercel project (vercel.com > `onedream` > Settings > Advanced > Delete)
    and its token (Account Settings > Tokens). Later, delete the Cloudflare token too if no more setup is planned.

## L. The exact place in Google Street View (10 minutes, needs a card on file, made to stay at $0)

**Done 24 December 2026:** the services, the key, the site and the SQL file. "Street View is on" on `/setup`. **Still unset:** the daily
limits at the end of step 53. You chose to skip them, so nothing stops the use at the free amount: above it, Google charges the card.

Dreamers can point to the exact place of a dream. The button stays hidden until steps 52, 53 (without its last point), 54 and 55 are done.

**Cost** (Google's price list, 24 Dec 2026): each time somebody opens the map to choose a place is 1 map load: the first 10,000
a month are free, then $7 for 1,000. Each search in that map: also 10,000 a month free, then $5 for 1,000. Looking at a saved
place is free without a limit. Google wants a billing account with a card anyway.

**Where it can't be used:** Google does not let any site offer its maps in mainland China (also Vietnam, Cuba, Iran, North Korea,
Syria). Visitors there don't see the button; everything else works. Remember this if you buy a domain for China (part D).

52. **Switch on 3 Google services.** Use the Google account and project that already pay for the film pictures. Open each link,
    check the project name at the top, press **Enable**:
    [Maps JavaScript API](https://console.cloud.google.com/apis/library/maps-backend.googleapis.com),
    [Maps Embed API](https://console.cloud.google.com/apis/library/maps-embed-backend.googleapis.com),
    [Geocoding API](https://console.cloud.google.com/apis/library/geocoding-backend.googleapis.com).
53. **Make a new key, only for this.** [Keys & Credentials](https://console.cloud.google.com/google/maps-apis/credentials) >
    **Create credentials** > **API key**. Never use the key of the film pictures here: visitors' browsers can see this one.
    - **API restrictions:** only the 3 services above.
    - **Application restrictions:** Websites > add `https://onedream.topsecret-jia.workers.dev/*` (and your own domain later).
    - **Not set yet, optional:** limit the use. [Quotas](https://console.cloud.google.com/google/maps-apis/quotas) > Maps JavaScript API > if there is a row
      for map loads **per day**, set it to `320`; Geocoding API > requests **per day** > `320`. That keeps both under 10,000 a month.
      No such row? Then set a [budget alert](https://console.cloud.google.com/billing/budgets) of $1.
54. **Give it to the site.** Cloudflare > Workers & Pages > `onedream` > Settings > **Runtime variables and secrets** >
    **Production** > **+ Add variable** > type **Secret**, name `GOOGLE_MAPS_KEY`, paste the key > **Deploy**. `/setup` then says
    "Street View is on".
55. **Claude runs the SQL file** `supabase/migrations/20261224130000_dream_spots.sql` from the Air (or you paste it into Supabase >
    SQL Editor > Run). Until then the button stays hidden.
56. **Claude runs the SQL file** `supabase/migrations/20261224190000_place_photos.sql` the same way. Until then the site does not ask for a
    photo of the place. `/setup` says "Photos of places are on" when it is done. Nothing for you to do.
