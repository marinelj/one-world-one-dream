#!/usr/bin/env python3
"""OneDream: run the website on Cloudflare Workers (free plan), built from GitHub by Workers Builds.

    python3 setup_cloudflare.py --check        # only read: account, Worker, build settings, last build, site, CPU time
    python3 setup_cloudflare.py                # set the values, the Stripe test webhook and sign-in links, build main
    python3 setup_cloudflare.py --make-main    # later, after the owner's yes: Supabase emails link to Cloudflare
    python3 setup_cloudflare.py --live         # with a live Stripe key (real money), only after the owner's yes

Before this, the owner (once, in the Cloudflare dashboard): Workers & Pages > Create > Import a repository >
GitHub marinelj/one-world-one-dream, Worker name "onedream", root directory "web" (docs/OWNER-STEPS.md, part K).

Needs ~/.config/onedream/cloudflare-token: a USER API token (My Profile > API Tokens) with these Account
permissions: Workers Scripts Edit, Workers Builds Configuration Edit, Account Analytics Read.
Also reads site.env, stripe-secret-key and supabase-token from the same folder (all from the earlier setup).

What it does (safe to run again, never prints a key, never picks anything paid):
  1. finds the Worker "onedream" and its GitHub build settings, and fixes the root folder and commands
  2. build variables: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (public values)
  3. a Stripe TEST webhook to <cloudflare site>/api/stripe/webhook (its own signing secret; the Vercel one stays)
  4. Worker secrets: SUPABASE_SECRET_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
  5. adds <cloudflare site>/** to Supabase's sign-in Redirect URLs (the Site URL stays Vercel until --make-main)
  6. builds main, waits for it, and checks the pages answer
Saves ~/.config/onedream/cloudflare-project.json (no secrets).
"""
import json
import os
import subprocess
import sys
import time

import setup_stripe
import setup_supabase
from api import HttpError, call, conf_path, read_json, read_secret, say, write_private

CF = os.environ.get('ONEDREAM_CLOUDFLARE_API', 'https://api.cloudflare.com/client/v4')
WORKER = 'onedream'
REPO = 'one-world-one-dream'
ROOT = 'web'
BUILD_CMD = 'npx opennextjs-cloudflare build'
DEPLOY_CMD = 'npx opennextjs-cloudflare deploy'   # production branch (main)
UPLOAD_CMD = 'npx opennextjs-cloudflare upload'   # other branches: a preview version, not live
STATE = conf_path('cloudflare-project.json')
STRIPE_STATE = conf_path('stripe-setup-cloudflare.json')
STRIPE_SECRET_FILE = conf_path('stripe-webhook-secret-cloudflare')
FREE_CPU_MS = 10

TOKEN = None


def cf(method, path, body=None, timeout=120):
    r = call(method, CF + path, {'Authorization': 'Bearer ' + TOKEN, 'Accept': 'application/json'}, body, timeout)
    if isinstance(r, dict) and r.get('success') is False:
        raise HttpError(200, json.dumps(r.get('errors'))[:600], method, CF + path)
    return r.get('result') if isinstance(r, dict) and 'result' in r else r


def no_permission(e, what):
    """Cloudflare answers 403 (or code 10000) when the token lacks a permission."""
    if e.status in (401, 403) or '10000' in str(e.body) or 'Authentication error' in str(e.body):
        raise SystemExit('STOP: the Cloudflare token may not %s. Make a new USER token (My Profile > API Tokens > '
                         'Create Token > Custom token) with Account permissions: Workers Scripts Edit, Workers Builds '
                         'Configuration Edit, Account Analytics Read; save it with: '
                         '(umask 077; pbpaste > ~/.config/onedream/cloudflare-token), then run this again.' % what)
    raise e


def read_site_env():
    env = {}
    for line in open(conf_path('site.env')):
        if '=' in line:
            k, v = line.strip().split('=', 1)
            env[k] = v
    for k in ('NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY'):
        if not env.get(k):
            raise SystemExit('STOP: %s is missing in site.env. Run setup_supabase.py first.' % k)
    return env


def account_and_worker():
    try:
        tok = cf('GET', '/user/tokens/verify') or {}
    except HttpError as e:
        if e.status in (400, 401, 403):
            raise SystemExit('STOP: Cloudflare does not accept the saved token (%s). It must be a USER token from My '
                             'Profile > API Tokens (an account token is refused by the build settings API).' % e.status)
        raise
    if tok.get('status') != 'active':
        raise SystemExit('STOP: the Cloudflare token is %s, not active.' % tok.get('status'))
    accounts = cf('GET', '/accounts?per_page=50') or []
    if not accounts:
        raise SystemExit('STOP: the token reaches no Cloudflare account. Under "Account Resources", include your account.')
    for a in accounts:
        try:
            scripts = cf('GET', '/accounts/%s/workers/scripts' % a['id']) or []
        except HttpError as e:
            if len(accounts) == 1:
                no_permission(e, 'read Workers')
            continue
        w = next((s for s in scripts if s.get('id') == WORKER), None)
        if w:
            say('Cloudflare account "%s": Worker "%s" found.' % (a.get('name'), WORKER))
            return a, w
    names = ', '.join(a.get('name', '?') for a in accounts)
    raise SystemExit('STOP: no Worker named "%s" in %s. Do OWNER-STEPS part K first (Workers & Pages > Create > '
                     'Import a repository > %s, Worker name "%s", root directory "%s").' % (WORKER, names, REPO, WORKER, ROOT))


def site_url(acc):
    sub = (cf('GET', '/accounts/%s/workers/subdomain' % acc) or {}).get('subdomain')
    if not sub:
        raise SystemExit('STOP: this account has no workers.dev subdomain yet. Open Workers & Pages once in the '
                         'dashboard (it asks for one), then run this again.')
    return 'https://%s.%s.workers.dev' % (WORKER, sub)


def workers_dev_on(acc, fix):
    cur = cf('GET', '/accounts/%s/workers/scripts/%s/subdomain' % (acc, WORKER)) or {}
    if cur.get('enabled'):
        return True
    if not fix:
        return False
    cf('POST', '/accounts/%s/workers/scripts/%s/subdomain' % (acc, WORKER), {'enabled': True, 'previews_enabled': True})
    say('Turned on the workers.dev address for "%s".' % WORKER)
    return True


def triggers(acc, tag):
    try:
        return cf('GET', '/accounts/%s/builds/workers/%s/triggers' % (acc, tag)) or []
    except HttpError as e:
        no_permission(e, 'read the build settings (Workers Builds Configuration)')


def is_production(t):
    return 'main' in (t.get('branch_includes') or [])


def check_trigger(t):
    """Returns the changes this trigger needs (empty when it is right)."""
    repo = (t.get('repo_connection') or {}).get('repo_name')
    if repo and repo != REPO:
        raise SystemExit('STOP: the Worker builds from GitHub repo "%s", not %s. Fix it in the dashboard (Worker > '
                         'Settings > Build > Git repository).' % (repo, REPO))
    want = {'root_directory': ROOT, 'build_command': BUILD_CMD,
            'deploy_command': DEPLOY_CMD if is_production(t) else UPLOAD_CMD}
    have_root = (t.get('root_directory') or '').strip('/')
    changes = {}
    if have_root != ROOT:
        changes['root_directory'] = ROOT
    if 'opennextjs-cloudflare build' not in (t.get('build_command') or ''):
        changes['build_command'] = BUILD_CMD
    verb = 'deploy' if is_production(t) else 'upload'
    if 'opennextjs-cloudflare %s' % verb not in (t.get('deploy_command') or ''):
        changes['deploy_command'] = want['deploy_command']
    return changes


def describe(t):
    return '%s trigger "%s": branches %s, root "%s", build "%s", deploy "%s"' % (
        'production' if is_production(t) else 'preview', t.get('trigger_name'), ','.join(t.get('branch_includes') or []),
        t.get('root_directory'), t.get('build_command'), t.get('deploy_command'))


def builds(acc, tag, n=3):
    try:
        return (cf('GET', '/accounts/%s/builds/workers/%s/builds?per_page=%d' % (acc, tag, n)) or [])[:n]
    except HttpError:
        return []


def build_line(b):
    meta = b.get('build_trigger_metadata') or {}
    return '%s %s %s/%s commit %s' % (b.get('created_on', '')[:16], meta.get('branch'), b.get('status'),
                                      b.get('build_outcome'), (meta.get('commit_hash') or '')[:7])


def wait_build(acc, build_uuid, limit_s=1200):
    say('Building main on Cloudflare (usually 2-5 minutes)...')
    t0 = time.time()
    while time.time() - t0 < limit_s:
        b = cf('GET', '/accounts/%s/builds/builds/%s' % (acc, build_uuid)) or {}
        if b.get('status') == 'stopped':
            if b.get('build_outcome') == 'success':
                say('Build %s: success (%d s).' % (build_uuid, time.time() - t0))
                return True
            say('Build %s ended: %s. Last log lines:' % (build_uuid, b.get('build_outcome')))
            show_log(acc, build_uuid)
            return False
        time.sleep(15)
    say('Build %s is still running after %d minutes; see Workers & Pages > onedream > Deployments.' % (build_uuid, limit_s // 60))
    return False


def show_log(acc, build_uuid, last=40):
    lines, cursor = [], None
    for _ in range(50):
        r = cf('GET', '/accounts/%s/builds/builds/%s/logs%s' % (acc, build_uuid, '?cursor=' + cursor if cursor else '')) or {}
        lines += [l[-1] if isinstance(l, list) else l for l in (r.get('lines') or [])]
        cursor = r.get('cursor')
        if not cursor or r.get('truncated') is False:
            break
    for l in lines[-last:]:
        say('  | ' + str(l).rstrip())


def http(url, method='GET', data=None):
    cmd = ['curl', '-sS', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '60', '-X', method, url]
    if data is not None:
        cmd += ['--data-binary', data]
    p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    return p.stdout.strip() or p.stderr.strip()[:120]


def smoke(site):
    ok = True
    for path, want in (('/', '200'), ('/login', '200'), ('/buy', '200'), ('/setup', '200'), ('/walk', '200'),
                       ('/js/walk.js', '200')):
        got = http(site + path)
        ok &= got == want
        say('Check %s%s -> HTTP %s%s' % (site, path, got, '' if got == want else '  (expected %s)' % want))
    got = http(site + '/api/stripe/webhook', 'POST', '{}')
    ok &= got == '400'
    say('Check webhook without a Stripe signature -> HTTP %s (expected 400: it refuses unsigned calls)' % got)
    return ok


def cpu_time(acc):
    """CPU time per request in the last 24 hours (the free plan allows 10 ms). Needs Account Analytics Read."""
    end = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    start = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - 86400))
    q = ('query($a: string!, $s: string!, $t0: Time!, $t1: Time!) { viewer { accounts(filter: {accountTag: $a}) { '
         'workersInvocationsAdaptive(limit: 50, filter: {scriptName: $s, datetime_geq: $t0, datetime_leq: $t1}) { '
         'sum { requests errors } quantiles { cpuTimeP50 cpuTimeP99 cpuTimeP999 } dimensions { status } } } } }')
    try:
        r = call('POST', CF + '/graphql', {'Authorization': 'Bearer ' + TOKEN},
                 {'query': q, 'variables': {'a': acc, 's': WORKER, 't0': start, 't1': end}})
    except HttpError as e:
        say('CPU time: could not read (%s). The token needs Account Analytics Read.' % e.status)
        return
    if (r or {}).get('errors'):
        say('CPU time: could not read (%s).' % str(r['errors'])[:200])
        return
    rows = (((r.get('data') or {}).get('viewer') or {}).get('accounts') or [{}])[0].get('workersInvocationsAdaptive') or []
    if not rows:
        say('CPU time: no Worker requests in the last 24 hours yet.')
        return
    for row in rows:
        s, qn, d = row.get('sum') or {}, row.get('quantiles') or {}, row.get('dimensions') or {}
        p50, p99, p999 = (qn.get(k, 0) / 1000.0 for k in ('cpuTimeP50', 'cpuTimeP99', 'cpuTimeP999'))
        flag = '  <-- over the free 10 ms' if p99 > FREE_CPU_MS else ''
        say('CPU time last 24 h, status %s: %d requests, %d errors, CPU p50 %.1f ms, p99 %.1f ms, p99.9 %.1f ms%s' % (
            d.get('status'), s.get('requests', 0), s.get('errors', 0), p50, p99, p999, flag))


def check(acc, w):
    tag = w['tag']
    site = site_url(acc['id'])
    say('Site address: %s (workers.dev on: %s)' % (site, workers_dev_on(acc['id'], fix=False)))
    for t in triggers(acc['id'], tag):
        say(describe(t) + ('' if not check_trigger(t) else '  <-- needs: %s' % check_trigger(t)))
        try:
            env = cf('GET', '/accounts/%s/builds/triggers/%s/environment_variables' % (acc['id'], t['trigger_uuid'])) or {}
            say('  build variables: %s' % (', '.join(sorted(env)) or 'none'))
        except HttpError as e:
            say('  build variables: could not read (%s)' % e.status)
    try:
        names = [s.get('name') for s in cf('GET', '/accounts/%s/workers/scripts/%s/secrets' % (acc['id'], WORKER)) or []]
        say('Worker secrets: %s' % (', '.join(sorted(names)) or 'none'))
    except HttpError as e:
        say('Worker secrets: could not read (%s)' % e.status)
    for b in builds(acc['id'], tag):
        say('Build ' + build_line(b))
    smoke(site)
    cpu_time(acc['id'])


def main():
    global TOKEN
    args = sys.argv[1:]
    TOKEN = read_secret('cloudflare-token')
    acc, w = account_and_worker()
    if '--check' in args:
        return check(acc, w)
    aid, tag = acc['id'], w['tag']

    # 1. GitHub build settings
    trig = triggers(aid, tag)
    if not any(is_production(t) for t in trig):
        raise SystemExit('STOP: the Worker has no build for branch main. In the dashboard: Worker > Settings > Build > '
                         'Connect, repo %s, branch main, root directory %s.' % (REPO, ROOT))
    for t in trig:
        changes = check_trigger(t)
        if changes:
            cf('PATCH', '/accounts/%s/builds/triggers/%s' % (aid, t['trigger_uuid']), changes)
            say('Fixed %s build settings: %s' % ('production' if is_production(t) else 'preview', changes))
        say(describe(dict(t, **changes)))

    # 2. Build variables (public values, built into the pages)
    env = read_site_env()
    build_vars = {k: {'value': env[k], 'is_secret': False}
                  for k in ('NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')}
    build_vars['NODE_VERSION'] = {'value': '22', 'is_secret': False}
    for t in trig:
        cf('PATCH', '/accounts/%s/builds/triggers/%s/environment_variables' % (aid, t['trigger_uuid']), build_vars)
    say('Build variables set: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NODE_VERSION=22.')

    # 3. Address + Stripe webhook for it
    site = site_url(aid)
    workers_dev_on(aid, fix=True)
    write_private(STATE, json.dumps({'account_id': aid, 'account_name': acc.get('name'), 'worker': WORKER,
                                     'worker_tag': tag, 'site_url': site,
                                     'triggers': [t['trigger_uuid'] for t in trig]}, indent=2) + '\n')
    setup_stripe.KEY = read_secret('stripe-secret-key')
    mode = setup_stripe.key_mode(setup_stripe.KEY)
    if mode == 'live' and '--live' not in args:
        raise SystemExit('STOP: the saved Stripe key is LIVE (real money). Use --live only after the owner says yes.')
    if mode == 'test' and '--live' in args:
        raise SystemExit('STOP: --live was given, but the saved Stripe key is a test key.')
    hook_url = site + '/api/stripe/webhook'
    endpoint_id, _ = setup_stripe.ensure_webhook(hook_url, mode, STRIPE_STATE, STRIPE_SECRET_FILE)
    write_private(STRIPE_STATE, json.dumps({'mode': mode, 'endpoint_id': endpoint_id, 'webhook_url': hook_url,
                                            'events': setup_stripe.EVENTS}, indent=2) + '\n')

    # 4. Worker secrets (read at run time; nobody can read them back)
    secrets = {'SUPABASE_SECRET_KEY': env['SUPABASE_SECRET_KEY'], 'STRIPE_SECRET_KEY': setup_stripe.KEY,
               'STRIPE_WEBHOOK_SECRET': read_secret(os.path.basename(STRIPE_SECRET_FILE))}
    for name, value in secrets.items():
        try:
            cf('PUT', '/accounts/%s/workers/scripts/%s/secrets' % (aid, WORKER),
               {'name': name, 'text': value, 'type': 'secret_text'})
        except HttpError as e:
            no_permission(e, 'set Worker secrets (Workers Scripts Edit)')
    say('Worker secrets set: %s (Stripe %s mode).' % (', '.join(secrets), mode))

    if mode == 'live':
        setup_stripe.take_back_test_dreams()  # a free test dream must never pay for a real film

    # 5. Sign-in links may come back to the Cloudflare address
    setup_supabase.TOKEN = read_secret('supabase-token')
    setup_supabase.auth_urls(site, [], set_site='--make-main' in args)

    # 6. Build main with the new values
    prod = next(t for t in trig if is_production(t))
    b = cf('POST', '/accounts/%s/builds/triggers/%s/builds' % (aid, prod['trigger_uuid']), {'branch': 'main'}) or {}
    ok = wait_build(aid, b.get('build_uuid')) if b.get('build_uuid') else False
    if ok:
        time.sleep(10)
        ok = smoke(site)
    state = read_json(STATE, {}) or {}
    state.update({'last_build': b.get('build_uuid'), 'checked_ok': ok,
                  'finished_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())})
    write_private(STATE, json.dumps(state, indent=2) + '\n')
    say('CLOUDFLARE %s: %s (Stripe %s mode). Vercel is unchanged and still live.' % ('DONE' if ok else 'NOT READY', site, mode))


if __name__ == '__main__':
    try:
        main()
    except HttpError as e:
        raise SystemExit('STOP: %s' % e)
