#!/usr/bin/env python3
"""OneDream: connect Stripe for the dream packs. Test mode (no real money) unless --live.

    python3 setup_stripe.py              # check the key, make the webhook, put both values in Vercel
    python3 setup_stripe.py --live       # the same with a live key: real money, only after the owner's yes
    python3 setup_stripe.py --check      # only read: which key, which account country, which webhook

Needs ~/.config/onedream/stripe-secret-key (the owner saves it with pbpaste: sk_test_... or sk_live_...),
~/.config/onedream/vercel-token and ~/.config/onedream/vercel-project.json (from setup_vercel.py).
Saves the webhook's signing secret to ~/.config/onedream/stripe-webhook-secret (mode 600) and
~/.config/onedream/stripe-setup.json (no secrets). Never prints a key. Makes no charge: it only reads the
account and makes (or reuses) one webhook endpoint. Afterwards, redeploy (python3 setup_vercel.py) so the
site picks up the two values.

With --live it also takes back the unspent dreams from test purchases (card 4242, free), using
~/.config/onedream/site.env, so a test dream can never pay for a real film. Those test orders then show
as refunded.
"""
import json
import os
import sys
import time
import urllib.parse

from api import HttpError, call, conf_path, read_json, read_secret, say, write_private

STRIPE = os.environ.get('ONEDREAM_STRIPE_API', 'https://api.stripe.com')
VERCEL = os.environ.get('ONEDREAM_VERCEL_API', 'https://api.vercel.com')
EVENTS = [
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed',
    'checkout.session.expired',
    'charge.refunded',
]
SECRET_FILE = conf_path('stripe-webhook-secret')
STATE = conf_path('stripe-setup.json')

KEY = None


def st(method, path, form=None):
    headers = {'Authorization': 'Bearer ' + KEY, 'Accept': 'application/json'}
    body = None
    if form is not None:
        headers['Content-Type'] = 'application/x-www-form-urlencoded'
        body = urllib.parse.urlencode(form, doseq=True).encode('utf-8')
    return call(method, STRIPE + path, headers, body, raw=True)


def key_mode(key):
    if key.startswith(('pk_test_', 'pk_live_')):
        raise SystemExit('STOP: that is the publishable key (pk_...). The site needs the SECRET key (sk_test_... '
                         'or sk_live_...): Stripe Dashboard > Developers > API keys > Secret key > Reveal.')
    if key.startswith(('sk_test_', 'rk_test_')):
        return 'test'
    if key.startswith(('sk_live_', 'rk_live_')):
        return 'live'
    raise SystemExit('STOP: stripe-secret-key does not look like a Stripe secret key (sk_test_... or sk_live_...).')


def site_url():
    for a in sys.argv[1:]:
        if a.startswith('--site='):
            return a.split('=', 1)[1].rstrip('/')
    proj = read_json(conf_path('vercel-project.json'), {}) or {}
    if not proj.get('site_url'):
        raise SystemExit('STOP: no site address. Run setup_vercel.py first, or pass --site=https://...')
    return proj['site_url'].rstrip('/')


def find_endpoints(url):
    found, after = [], None
    while True:
        page = st('GET', '/v1/webhook_endpoints?limit=100' + ('&starting_after=' + after if after else ''))
        for e in page.get('data', []):
            if e.get('url') == url:
                found.append(e)
        if not page.get('has_more') or not page.get('data'):
            return found
        after = page['data'][-1]['id']


def ensure_webhook(url, mode, state_path=STATE, secret_path=SECRET_FILE):
    """One webhook per site address. Each has its own signing secret, saved in secret_path."""
    saved = read_json(state_path, {}) or {}
    hooks = find_endpoints(url)
    mine = [e for e in hooks if (e.get('metadata') or {}).get('onedream') == 'dream-packs']
    others = [e for e in hooks if e not in mine]
    if others:
        raise SystemExit('STOP: Stripe already has a webhook to %s that this script did not make (%s). Delete it in '
                         'Stripe (Workbench > Webhooks), then run this again.' % (url, ', '.join(e['id'] for e in others)))
    have_secret = os.path.exists(secret_path) and saved.get('mode') == mode
    for e in mine:
        if have_secret and e['id'] == saved.get('endpoint_id'):
            if sorted(e.get('enabled_events') or []) != sorted(EVENTS) or e.get('status') != 'enabled':
                st('POST', '/v1/webhook_endpoints/' + e['id'], {'enabled_events[]': EVENTS, 'disabled': 'false'})
                say('Webhook %s: events updated.' % e['id'])
            else:
                say('Webhook %s already sends the 5 events to %s, reusing it.' % (e['id'], url))
            return e['id'], False
    for e in mine:  # ours, but its secret is not saved here: Stripe shows a secret only once, so make a new one
        st('DELETE', '/v1/webhook_endpoints/' + e['id'])
        say('Deleted old webhook %s (its signing secret was not saved here).' % e['id'])
    e = st('POST', '/v1/webhook_endpoints', {
        'url': url, 'enabled_events[]': EVENTS, 'description': 'OneDream dream packs',
        'metadata[onedream]': 'dream-packs'})
    secret = e.get('secret') or ''
    if not secret.startswith('whsec_'):
        raise SystemExit('STOP: Stripe made webhook %s but gave no signing secret.' % e.get('id'))
    write_private(secret_path, secret + '\n')
    say('Webhook %s made: %s, 5 events. Signing secret saved to %s.' % (e['id'], url, secret_path))
    return e['id'], True


def set_vercel_env(key, secret):
    token = read_secret('vercel-token')
    proj = read_json(conf_path('vercel-project.json'), {}) or {}
    pid, team = proj.get('project_id'), proj.get('team_id')
    if not pid:
        raise SystemExit('STOP: vercel-project.json has no project_id. Run setup_vercel.py first.')

    def vc(method, path, body):
        url = VERCEL + path + ('&teamId=' + team if team else '')
        return call(method, url, {'Authorization': 'Bearer ' + token, 'Accept': 'application/json'}, body)

    def no_access(e):
        # Vercel says "Not authorized: Trying to access resource under scope ..." when the token
        # was made for another account or team. A new token fixes it; another type would not.
        if e.status == 403 and 'scope' in str(e.body):
            raise SystemExit('STOP: the Vercel token cannot reach the team that holds the onedream project (%s). '
                             'Make a new token on vercel.com (Account Settings > Tokens > Create) with that team '
                             'as its Scope, save it with: (umask 077; pbpaste > ~/.config/onedream/vercel-token), '
                             'then run this again. Stripe is already set up; the webhook is reused.'
                             % (proj.get('team_slug') or team or 'unknown'))

    def items(kind):
        return [{'key': k, 'value': v, 'type': kind, 'target': ['production', 'preview'],
                 'comment': 'Server only (dream packs). Set by setup_stripe.py.'}
                for k, v in (('STRIPE_SECRET_KEY', key), ('STRIPE_WEBHOOK_SECRET', secret))]
    try:
        vc('POST', '/v10/projects/%s/env?upsert=true' % pid, items('sensitive'))
        say('Vercel: STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET set as "sensitive" (nobody can read them back).')
    except HttpError as e:
        no_access(e)
        say('  "sensitive" type refused (%s); using "encrypted" instead.' % e.status)
        try:
            vc('POST', '/v10/projects/%s/env?upsert=true' % pid, items('encrypted'))
        except HttpError as e2:
            no_access(e2)
            raise
        say('Vercel: STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET set (encrypted).')


def take_back_test_dreams():
    """Going live: every paid TEST order gives back its unspent dreams (refund_dream_pack, once per order)."""
    env = {}
    for line in open(conf_path('site.env')):
        if '=' in line:
            k, v = line.strip().split('=', 1)
            env[k] = v
    url, secret = env.get('NEXT_PUBLIC_SUPABASE_URL'), env.get('SUPABASE_SECRET_KEY')
    if not url or not secret:
        raise SystemExit('STOP: site.env has no NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.')
    headers = {'apikey': secret, 'Accept': 'application/json'}
    if secret.startswith('eyJ'):
        headers['Authorization'] = 'Bearer ' + secret
    rows = call('GET', url + '/rest/v1/orders?select=id,payment_ref,dreams'
                '&provider=eq.stripe&livemode=is.false&status=eq.paid', headers) or []
    taken, skipped = 0, 0
    for r in rows:
        if not r.get('payment_ref'):
            skipped += 1
            continue
        taken += call('POST', url + '/rest/v1/rpc/refund_dream_pack', headers, {'p_payment_ref': r['payment_ref']}) or 0
    n = len(rows) - skipped
    say('Test purchases: took back %d unspent dreams from %d test order%s (now shown as refunded).%s' % (
        taken, n, '' if n == 1 else 's', ' %d had no payment id and were left as they are.' % skipped if skipped else ''))


def main():
    global KEY
    args = sys.argv[1:]
    KEY = read_secret('stripe-secret-key')
    mode = key_mode(KEY)
    if mode == 'live' and '--live' not in args and '--check' not in args:
        raise SystemExit('STOP: this is a LIVE key (real money). Test mode comes first: save the sk_test_ key '
                         'instead. Use --live only after the owner says yes to real payments.')
    if mode == 'test' and '--live' in args:
        raise SystemExit('STOP: --live was given, but the saved key is a test key.')

    acct = st('GET', '/v1/account')
    say('Stripe account %s: country %s, %s mode, can take real payments: %s.' % (
        acct.get('id'), acct.get('country'), mode, acct.get('charges_enabled')))
    url = site_url() + '/api/stripe/webhook'
    if '--check' in args:
        hooks = find_endpoints(url)
        say('Webhooks to %s: %s' % (url, ', '.join('%s (%s)' % (e['id'], e.get('status')) for e in hooks) or 'none'))
        say('Signing secret saved here: %s' % os.path.exists(SECRET_FILE))
        return

    endpoint_id, made = ensure_webhook(url, mode)
    state = {'mode': mode, 'account_id': acct.get('id'), 'country': acct.get('country'), 'endpoint_id': endpoint_id,
             'webhook_url': url, 'events': EVENTS}
    # Saved now, so a later step that stops (say, Vercel) does not make the next run replace the webhook.
    write_private(STATE, json.dumps(state, indent=2) + '\n')
    secret = read_secret('stripe-webhook-secret')
    set_vercel_env(KEY, secret)
    if mode == 'live':
        take_back_test_dreams()
    state['finished_at'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    write_private(STATE, json.dumps(state, indent=2) + '\n')
    say('STRIPE DONE (%s mode). Next: redeploy so the site reads the new values: python3 setup_vercel.py' % mode)


if __name__ == '__main__':
    try:
        main()
    except HttpError as e:
        raise SystemExit('STOP: %s' % e)
