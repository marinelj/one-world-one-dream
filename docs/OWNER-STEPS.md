# Your steps: what only you can do (2026-12-13, updated 14 Dec: B and C done, step 8 done, H and I added)

Claude and Antigravity can't make accounts, type your passwords, hold your keys or pay. These steps are yours.
Do them in this order. Steps 1 to 14 and 19 to 25 are free. Money starts at step 17 (dream films, your "yes")
and step 26 (Apple sign-in, 99 USD a year, later).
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
8. ✅ Done (14 Dec): Vercel is connected to GitHub, so every merge into `main` updates the site, and every pull
   request gets its own preview address.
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
