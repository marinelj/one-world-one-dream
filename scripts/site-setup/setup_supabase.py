#!/usr/bin/env python3
"""OneDream: make the Supabase project and fill it (Free plan, Hong Kong).

    python3 setup_supabase.py                 # org + project + 3 SQL files + samples + keys
    python3 setup_supabase.py auth-urls URL [EXTRA_PATTERN ...]   # sign-in links for the site
    python3 setup_supabase.py migrate         # only run SQL files that are new (needs a saved project)

Reads the Supabase access token from ~/.config/onedream/supabase-token.
Writes (all mode 600, never printed):
  ~/.config/onedream/supabase-db-password   random database password, made here
  ~/.config/onedream/site.env               the 3 values the website needs
  ~/.config/onedream/worker.env             what the film worker needs (copy to the Mac Studio later)
  ~/.config/onedream/supabase-project.json  org, project ref, region, address (no secrets)
Safe to run again: it reuses what already exists and skips SQL files already applied.
Never picks a paid plan or a bigger computer.
"""
import json
import os
import secrets
import sys
import time

from api import HERE, HttpError, call, conf_path, read_json, read_secret, say, write_private

API = 'https://api.supabase.com'
NAME = 'onedream'
ORG_NAME = 'OneDream'
REGION = 'ap-northeast-1'  # Tokyo (Hong Kong is a private region for new accounts)
STATE = conf_path('supabase-project.json')

MIGRATIONS = [
    ('20261212000000_foundation.sql', "select to_regclass('public.dreams') is not null as done"),
    ('20261213000000_dream_films.sql', "select to_regclass('public.dream_films') is not null as done"),
    ('20261214000000_film_options.sql',
     "select exists (select 1 from information_schema.columns where table_schema = 'public' "
     "and table_name = 'dream_films' and column_name = 'style') as done"),
    ('20261214180000_same_dream_recs.sql',
     "select to_regprocedure('public.same_dream_neighbors(text, integer)') is not null as done"),
    ('20261214190000_film_choices.sql',
     "select exists (select 1 from information_schema.columns where table_schema = 'public' "
     "and table_name = 'film_jobs' and column_name = 'choices') as done"),
    ('20261215140000_film_picks.sql',
     "select to_regprocedure('public.save_film_picks(text, jsonb)') is not null as done"),
    ('20261215160000_dream_packs.sql',
     "select to_regprocedure('public.fulfill_dream_pack(uuid, text, integer, text, boolean, text)') is not null as done"),
    ('20261217180000_film_review_gate.sql',
     "select to_regprocedure('public.redraw_dream_film(text, text, text, text, jsonb)') is not null as done"),
    ('20261223090000_film_answers.sql',
     "select to_regprocedure('public.save_film_answers(text, jsonb)') is not null as done"),
    ('20261223120000_film_questions.sql',
     "select to_regprocedure('public.start_film_question(uuid, text, integer, boolean)') is not null as done"),
    ('20261223150000_own_films.sql', "select to_regprocedure('public.my_films_open()') is not null as done"),
    ('20261224130000_dream_spots.sql', "select to_regprocedure('public.dream_spot(text)') is not null as done"),
    ('20261224190000_place_photos.sql', "select exists (select 1 from information_schema.columns where table_schema = 'public' "
                                        "and table_name = 'dream_spots' and column_name = 'photo') as done"),
]

# The SQL files expect Supabase's usual setup, where new tables in `public` can be reached by the
# website's roles and Row Level Security decides what each person sees. Newer projects may skip
# those default grants, so set them (the SQL files then take away what they must).
DEFAULT_GRANTS = """
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
"""

TOKEN = None


def bundled(*parts):
    """A file next to this script (the copy on the Air), else the same file in the repo."""
    here = os.path.join(HERE, *parts)
    if os.path.exists(here):
        return here
    repo = os.path.abspath(os.path.join(HERE, '..', '..'))
    return os.path.join(repo, 'supabase', 'migrations', parts[-1]) if parts[0] == 'sql' else os.path.join(repo, *parts)


def sb(method, path, body=None, timeout=120):
    return call(method, API + path, {'Authorization': 'Bearer ' + TOKEN, 'Accept': 'application/json'},
                body, timeout)


def save_state(**kw):
    st = read_json(STATE, {}) or {}
    st.update(kw)
    write_private(STATE, json.dumps(st, indent=2) + '\n')
    return st


def pick_org(want=None):
    orgs = sb('GET', '/v1/organizations') or []
    def slug(o):
        return o.get('slug') or o.get('id')
    if want:
        hit = [o for o in orgs if slug(o) == want or o.get('name') == want]
        if not hit:
            raise SystemExit('STOP: no organization "%s". You have: %s' % (want, ', '.join(slug(o) for o in orgs)))
        return slug(hit[0]), hit[0].get('name')
    hit = [o for o in orgs if (o.get('name') or '').replace(' ', '').lower() == ORG_NAME.lower()]
    if hit:
        return slug(hit[0]), hit[0].get('name')
    if len(orgs) == 1:
        return slug(orgs[0]), orgs[0].get('name')
    if len(orgs) > 1:
        raise SystemExit('STOP: you have %d organizations and none is called OneDream. Run again with '
                         '--org <slug>. Slugs: %s' % (len(orgs), ', '.join(slug(o) for o in orgs)))
    say('No organization yet: making "%s" (new organizations start on the Free plan).' % ORG_NAME)
    o = sb('POST', '/v1/organizations', {'name': ORG_NAME})
    return slug(o), o.get('name')


def check_free(org_slug):
    info = sb('GET', '/v1/organizations/%s' % org_slug) or {}
    plan = info.get('plan')
    say('Organization %s plan: %s' % (org_slug, plan))
    if plan and plan != 'free':
        raise SystemExit('STOP: this organization is on the "%s" plan, so a new project there may cost money. '
                         'Nothing was created. Ask the owner which organization to use.' % plan)


def find_project(org_slug):
    for p in sb('GET', '/v1/projects') or []:
        if p.get('name') == NAME and org_slug in (p.get('organization_slug'), p.get('organization_id')):
            return p
    return None


def db_password():
    path = conf_path('supabase-db-password')
    if os.path.exists(path) and open(path).read().strip():
        return open(path).read().strip()
    pw = secrets.token_urlsafe(24)
    write_private(path, pw + '\n')
    say('Made a random database password and saved it in %s (not shown).' % path)
    return pw


def create_project(org_slug):
    pw = db_password()
    tries = [
        {'name': NAME, 'organization_slug': org_slug, 'db_pass': pw,
         'region_selection': {'type': 'specific', 'code': REGION}},
        {'name': NAME, 'organization_slug': org_slug, 'db_pass': pw, 'region': REGION},
    ]
    last = None
    for body in tries:
        try:
            say('Creating project "%s" in %s (Free plan, smallest size)...' % (NAME, REGION))
            return sb('POST', '/v1/projects', body, timeout=180)
        except HttpError as e:
            last = e
            if e.status not in (400, 422):
                break
            say('  that form was refused (%s); checking nothing was made, then trying the older form.' % e.status)
            p = find_project(org_slug)
            if p:
                return p
    raise SystemExit('STOP: could not create the project: %s' % last)


def wait_healthy(ref):
    say('Waiting for the project to start (usually 1 to 3 minutes)...')
    t0 = time.time()
    status = None
    while time.time() - t0 < 20 * 60:
        p = sb('GET', '/v1/projects/%s' % ref) or {}
        if p.get('status') != status:
            status = p.get('status')
            say('  status: %s' % status)
        if status == 'ACTIVE_HEALTHY':
            break
        if status in ('INIT_FAILED', 'REMOVED', 'RESTORE_FAILED'):
            raise SystemExit('STOP: project status %s. Open supabase.com to see why.' % status)
        if status in ('INACTIVE', 'PAUSING'):
            raise SystemExit('STOP: the project is paused. Restore it on supabase.com, then run this again.')
        time.sleep(10)
    else:
        raise SystemExit('STOP: the project did not start within 20 minutes (status %s).' % status)
    for _ in range(30):  # the database answers a little after the project says healthy
        try:
            q(ref, 'select 1 as ok')
            return
        except HttpError as e:
            say('  database not ready yet (%s); trying again in 10 s' % e.status)
            time.sleep(10)
    raise SystemExit('STOP: the database did not answer.')


def q(ref, sql):
    return sb('POST', '/v1/projects/%s/database/query' % ref, {'query': sql}, timeout=300) or []


def one(ref, sql):
    rows = q(ref, sql)
    return rows[0] if isinstance(rows, list) and rows else {}


def run_migrations(ref):
    who = one(ref, 'select current_user as u').get('u')
    prefix = '' if who == 'postgres' else 'set local role postgres;\n'
    say('SQL runs as: %s%s' % (who, '' if not prefix else ' (switching to postgres, like the SQL Editor)'))
    q(ref, prefix + DEFAULT_GRANTS)
    for name, check in MIGRATIONS:
        if one(ref, check).get('done'):
            say('  %s: already applied, skipped' % name)
            continue
        sql = open(bundled('sql', name)).read()
        say('  %s: running...' % name)
        try:
            q(ref, prefix + sql)
        except HttpError as e:
            raise SystemExit('STOP: %s failed: %s' % (name, e))
        if not one(ref, check).get('done'):
            raise SystemExit('STOP: %s ran but its tables are not there.' % name)
        say('  %s: done' % name)
    v = one(ref, """
        select (select count(*) from public.film_settings) as settings_rows,
               (select bool_or(films_open) from public.film_settings) as films_open,
               (select count(*) from storage.buckets where id = 'films') as films_bucket,
               (select count(*) from pg_proc where proname in
                  ('request_dream_film', 'claim_dream_film', 'spend_dream_credit', 'handle_new_user')) as functions,
               has_table_privilege('authenticated', 'public.dreams', 'select') as site_can_read,
               has_table_privilege('authenticated', 'public.cost_ledger', 'select') as site_can_read_costs""")
    say('Check: film_settings rows %(settings_rows)s, films_open %(films_open)s, films bucket %(films_bucket)s, '
        'functions %(functions)s, site can read dreams %(site_can_read)s, '
        'site can read costs %(site_can_read_costs)s (should be False)' % v)
    if v.get('films_open'):
        say('WARNING: films_open is true. It should stay false until the owner says yes to paid films.')
    if not v.get('site_can_read') or v.get('site_can_read_costs'):
        raise SystemExit('STOP: table permissions are not as expected (see the check line above).')


def get_keys(ref):
    def listing():
        return sb('GET', '/v1/projects/%s/api-keys?reveal=true' % ref) or []
    keys = listing()
    def find(kind, name=None, not_name=None):
        for k in keys:
            if k.get('type') == kind and (name is None or k.get('name') == name) \
                    and (not_name is None or k.get('name') != not_name) and k.get('api_key'):
                return k
        return None
    made = False
    if not find('publishable'):
        say('Making a publishable key...')
        sb('POST', '/v1/projects/%s/api-keys' % ref, {'type': 'publishable', 'name': 'default'})
        made = True
    if not find('secret', not_name='film_worker'):
        say('Making a secret key for the website...')
        sb('POST', '/v1/projects/%s/api-keys' % ref, {'type': 'secret', 'name': 'default'})
        made = True
    if not find('secret', name='film_worker'):
        say('Making a separate secret key for the film worker (so each can be replaced alone)...')
        try:
            sb('POST', '/v1/projects/%s/api-keys' % ref,
               {'type': 'secret', 'name': 'film_worker', 'description': 'OneDream film worker on the Mac Studio'})
            made = True
        except HttpError as e:
            say('  could not make it (%s); the worker will share the website key.' % e.status)
    if made:
        keys = listing()
    pub = find('publishable')
    site = find('secret', not_name='film_worker')
    worker = find('secret', name='film_worker') or site
    if not pub or not site:  # older projects: fall back to the legacy keys
        legacy = {k.get('name'): k for k in keys if k.get('type') == 'legacy' and k.get('api_key')}
        pub = pub or legacy.get('anon')
        site = site or legacy.get('service_role')
        worker = worker or site
    if not pub or not site:
        raise SystemExit('STOP: could not read the API keys of the project.')
    say('Keys: publishable "%s", website secret "%s", worker secret "%s" (values saved, not shown)'
        % (pub.get('name'), site.get('name'), worker.get('name')))
    return pub['api_key'], site['api_key'], worker['api_key']


def load_samples(url, secret):
    rows = []
    for s in json.load(open(bundled('data', 'dreams.json'))):
        rows.append({
            'id': s['id'], 'user_id': None, 'author_name': s['author'], 'is_sample': True, 'is_public': True,
            'text': s['text'], 'lang': s['lang'], 'tone': s['tone'], 'city': s['city'], 'country': s['country'],
            'region': s['region'], 'lat': s['lat'], 'lon': s['lon'], 'color': s['color'], 'symbols': s['symbols'],
            'figures': s['figures'], 'objects': s['objects'], 'feelings': s['feelings'], 'weather': s['weather'],
            'signals': s['signals'], 'times_dreamt': s['count'], 'age_range': s.get('age') or None,
            'gender': s.get('gender') or None, 'occupation': s.get('job') or None, 'phrase': s['p'],
            'base_likes': s['likes'], 'created_at': s['ts']})
    headers = {'apikey': secret, 'Prefer': 'resolution=ignore-duplicates,return=minimal'}
    if secret.startswith('eyJ'):
        headers['Authorization'] = 'Bearer ' + secret
    for i in range(0, len(rows), 250):
        call('POST', url + '/rest/v1/dreams?on_conflict=id', headers, rows[i:i + 250], timeout=120)
    return len(rows)


def setup(org_arg=None):
    org_slug, org_name = pick_org(org_arg)
    say('Organization: %s (%s)' % (org_name, org_slug))
    check_free(org_slug)
    p = find_project(org_slug)
    if p:
        say('Project "%s" already exists: %s (%s), reusing it.' % (NAME, p.get('ref') or p.get('id'), p.get('region')))
    else:
        p = create_project(org_slug)
    ref = p.get('ref') or p.get('id')
    url = 'https://%s.supabase.co' % ref
    save_state(org_slug=org_slug, org_name=org_name, project_ref=ref, region=p.get('region'), url=url)
    wait_healthy(ref)
    say('Project address: %s' % url)

    say('Running the %d SQL files in order...' % len(MIGRATIONS))
    run_migrations(ref)

    pub, site_secret, worker_secret = get_keys(ref)
    write_private(conf_path('site.env'),
                  'NEXT_PUBLIC_SUPABASE_URL=%s\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=%s\nSUPABASE_SECRET_KEY=%s\n'
                  % (url, pub, site_secret))
    write_private(conf_path('worker.env'), 'SUPABASE_URL=%s\nSUPABASE_SECRET_KEY=%s\n' % (url, worker_secret))
    say('Saved %s and %s (mode 600).' % (conf_path('site.env'), conf_path('worker.env')))

    before = one(ref, 'select count(*) as n from public.dreams where is_sample').get('n')
    if int(before or 0) >= 1000:
        say('Sample dreams: %s already in the database.' % before)
    else:
        say('Loading the 1,000 sample dreams...')
        load_samples(url, site_secret)
        after = one(ref, 'select count(*) as n from public.dreams where is_sample').get('n')
        say('Sample dreams in the database: %s' % after)
    save_state(samples_loaded=True, migrations=[m[0] for m in MIGRATIONS], finished_at=time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()))
    say('SUPABASE DONE: org %s, project %s, region %s, %s' % (org_slug, ref, p.get('region'), url))


def auth_urls(site, extra, set_site=True):
    """Adds site/** (and extra patterns) to the sign-in Redirect URLs. set_site=False keeps the current Site URL,
    which is where Supabase's emails send people when a link names no allowed address."""
    st = read_json(STATE) or {}
    ref = st.get('project_ref')
    if not ref:
        raise SystemExit('STOP: run setup_supabase.py first (no project saved).')
    site = site.rstrip('/')
    cur = sb('GET', '/v1/projects/%s/config/auth' % ref) or {}
    allow = [u.strip() for u in (cur.get('uri_allow_list') or '').split(',') if u.strip()]
    for u in [site + '/**'] + list(extra):
        if u not in allow:
            allow.append(u)
    body = {'uri_allow_list': ','.join(allow)}
    if set_site:
        body['site_url'] = site
    sb('PATCH', '/v1/projects/%s/config/auth' % ref, body)
    after = sb('GET', '/v1/projects/%s/config/auth' % ref) or {}
    say('Sign-in Site URL: %s' % after.get('site_url'))
    say('Sign-in Redirect URLs: %s' % after.get('uri_allow_list'))
    if set_site:
        save_state(site_url=site)


def main():
    global TOKEN
    TOKEN = read_secret('supabase-token')
    args = sys.argv[1:]
    if args and args[0] == 'auth-urls':
        if len(args) < 2:
            raise SystemExit('usage: setup_supabase.py auth-urls https://your-site [extra pattern ...]')
        auth_urls(args[1], args[2:])
        return
    if args and args[0] == 'migrate':
        ref = (read_json(STATE) or {}).get('project_ref')
        if not ref:
            raise SystemExit('STOP: run setup_supabase.py first (no project saved).')
        wait_healthy(ref)
        run_migrations(ref)
        save_state(migrations=[m[0] for m in MIGRATIONS])
        say('MIGRATE DONE: project %s' % ref)
        return
    org = None
    if '--org' in args:
        org = args[args.index('--org') + 1]
    setup(org)


if __name__ == '__main__':
    try:
        main()
    except HttpError as e:
        raise SystemExit('STOP: %s' % e)
