#!/usr/bin/env python3
"""OneDream: make the Vercel project, give it the 3 Supabase values, deploy, point sign-in at it.

    python3 setup_vercel.py            # project + env + deploy + Supabase sign-in links
    python3 setup_vercel.py --cli      # deploy from a fresh copy of main with the Vercel CLI instead of Git

Needs ~/.config/onedream/vercel-token, ~/.config/onedream/site.env (made by setup_supabase.py)
and ~/.config/onedream/supabase-token. Writes ~/.config/onedream/vercel-project.json (no secrets).
Stays on the Hobby (free) plan: no paid add-ons, no build machine changes, no domains bought.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

import setup_supabase
from api import HttpError, call, conf_path, read_json, read_secret, redact, say, write_private

API = 'https://api.vercel.com'
NAME = 'onedream'
REPO_OWNER, REPO_NAME = 'marinelj', 'one-world-one-dream'
_CLONES = [os.path.expanduser('~/Projects/one-world-one-dream/one-world-one-dream'),
           os.path.expanduser('~/Projects/one-world-one-dream')]
LOCAL_CLONE = next((c for c in _CLONES if os.path.isdir(os.path.join(c, '.git'))), _CLONES[-1])
STATE = conf_path('vercel-project.json')
VERCELIGNORE = """# Upload only what the website build needs (web/ plus the game files it copies in).
/*
!/web
!/js
!/data
!/assets
!/index.html
!/dreamwalk.html
!/cliffdream.html
!/maskdream.html
/web/node_modules
/web/.next
/web/.game
"""

TOKEN = None
TEAM = None


def vc(method, path, body=None, timeout=120):
    sep = '&' if '?' in path else '?'
    url = API + path + (sep + 'teamId=' + TEAM if TEAM else '')
    return call(method, url, {'Authorization': 'Bearer ' + TOKEN, 'Accept': 'application/json'}, body, timeout)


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


def account():
    global TEAM
    user = (vc('GET', '/v2/user') or {}).get('user') or {}
    TEAM = user.get('defaultTeamId') or None
    slug, plan = user.get('username'), (user.get('billing') or {}).get('plan')
    if TEAM:
        team = vc('GET', '/v2/teams/%s' % TEAM) or {}
        slug = team.get('slug') or slug
        plan = (team.get('billing') or {}).get('plan') or plan
    say('Vercel account: %s (plan: %s)' % (slug, plan or 'hobby'))
    return slug, plan


def get_project():
    try:
        return vc('GET', '/v9/projects/%s' % NAME)
    except HttpError as e:
        if e.status == 404:
            return None
        raise


def create_project():
    body = {'name': NAME, 'framework': 'nextjs', 'rootDirectory': 'web',
            'gitRepository': {'type': 'github', 'repo': '%s/%s' % (REPO_OWNER, REPO_NAME)}}
    try:
        say('Creating Vercel project "%s" linked to GitHub %s/%s (root folder web)...' % (NAME, REPO_OWNER, REPO_NAME))
        return vc('POST', '/v11/projects', body), True
    except HttpError as e:
        if e.status not in (400, 403, 404, 422):
            raise
        say('  GitHub link refused (%s: %s).' % (e.status, e.body[:300]))
        say('  Making the project without the GitHub link; the site is then sent from this Mac.')
        existing = get_project()
        if existing:
            return existing, bool(existing.get('link'))
        body.pop('gitRepository')
        return vc('POST', '/v11/projects', body), False


def set_env(project_id, env):
    def items(secret_type):
        both = ['production', 'preview']
        return [
            {'key': 'NEXT_PUBLIC_SUPABASE_URL', 'value': env['NEXT_PUBLIC_SUPABASE_URL'], 'type': 'encrypted',
             'target': both + ['development']},
            {'key': 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'value': env['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
             'type': 'encrypted', 'target': both + ['development']},
            {'key': 'SUPABASE_SECRET_KEY', 'value': env['SUPABASE_SECRET_KEY'], 'type': secret_type, 'target': both,
             'comment': 'Server only. Never put it in a NEXT_PUBLIC_ name.'},
        ]
    try:
        vc('POST', '/v10/projects/%s/env?upsert=true' % project_id, items('sensitive'))
        say('Environment variables set (the secret key as "sensitive": nobody can read it back).')
    except HttpError as e:
        say('  "sensitive" type refused (%s); using "encrypted" instead.' % e.status)
        vc('POST', '/v10/projects/%s/env?upsert=true' % project_id, items('encrypted'))
        say('Environment variables set (encrypted).')


def deploy_git(project_id):
    say('Starting a production build of GitHub main...')
    d = vc('POST', '/v13/deployments', {
        'name': NAME, 'project': project_id, 'target': 'production',
        'gitSource': {'type': 'github', 'org': REPO_OWNER, 'repo': REPO_NAME, 'ref': 'main'}}, timeout=180)
    return d['id']


def deploy_cli(project_id, org_id):
    npx = shutil.which('npx')
    if not npx:
        raise SystemExit('STOP: Node.js (npx) is not installed on this Mac, so the site cannot be sent from here. '
                         'Fix: in Vercel, connect GitHub to the project (Settings > Git), then run this again.')
    if not os.path.isdir(os.path.join(LOCAL_CLONE, '.git')):
        raise SystemExit('STOP: no clone at %s to find the GitHub address.' % LOCAL_CLONE)
    origin = subprocess.run(['git', '-C', LOCAL_CLONE, 'remote', 'get-url', 'origin'],
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True).stdout.strip()
    work = tempfile.mkdtemp(prefix='onedream-deploy-')
    src = os.path.join(work, 'src')
    say('Copying GitHub main into a temporary folder (only the newest version)...')
    p = subprocess.run(['git', 'clone', '--quiet', '--depth', '1', '--branch', 'main', origin, src],
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if p.returncode != 0:
        raise SystemExit('STOP: git clone failed: %s' % redact(p.stderr[-500:]))
    with open(os.path.join(src, '.vercelignore'), 'w') as f:
        f.write(VERCELIGNORE)
    env = dict(os.environ, VERCEL_ORG_ID=org_id, VERCEL_PROJECT_ID=project_id, VERCEL_TELEMETRY_DISABLED='1')
    say('Uploading with the Vercel CLI (about 35 MB) and building on Vercel...')
    p = subprocess.run([npx, '--yes', 'vercel@latest', 'deploy', '--prod', '--yes', '--token', TOKEN],
                       cwd=src, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    out = redact((p.stdout + '\n' + p.stderr).replace(TOKEN, '***'))
    for line in out.strip().splitlines()[-15:]:
        say('  vercel: ' + line)
    shutil.rmtree(work, ignore_errors=True)
    deps = (vc('GET', '/v6/deployments?projectId=%s&limit=1&target=production' % project_id) or {}).get('deployments') or []
    if not deps:
        raise SystemExit('STOP: the CLI did not make a deployment.')
    return deps[0]['uid']


def wait_ready(dep_id):
    say('Waiting for the build (usually 2 to 5 minutes)...')
    t0, state = time.time(), None
    while time.time() - t0 < 30 * 60:
        d = vc('GET', '/v13/deployments/%s' % dep_id) or {}
        if d.get('readyState') != state:
            state = d.get('readyState')
            say('  build: %s' % state)
        if state == 'READY':
            return d
        if state in ('ERROR', 'CANCELED'):
            try:
                ev = vc('GET', '/v3/deployments/%s/events?limit=-1' % dep_id) or []
                lines = [(e.get('payload') or {}).get('text') or e.get('text') or '' for e in ev]
                for line in [l for l in lines if l][-40:]:
                    say('  log: ' + line)
            except HttpError as e:
                say('  could not read the build log (%s)' % e.status)
            raise SystemExit('STOP: the build ended with %s. Error: %s' % (state, (d.get('errorMessage') or '')[:300]))
        time.sleep(10)
    raise SystemExit('STOP: the build did not finish within 30 minutes.')


def site_address(project_id):
    doms = (vc('GET', '/v9/projects/%s/domains' % project_id) or {}).get('domains') or []
    prod = [d['name'] for d in doms if not d.get('gitBranch') and not d.get('redirect')]
    if not prod:
        raise SystemExit('STOP: the project has no production address yet.')
    custom = [n for n in prod if not n.endswith('.vercel.app')]
    return 'https://' + (sorted(custom, key=len)[0] if custom else sorted(prod, key=len)[0])


def http_status(url):
    p = subprocess.run(['curl', '-sS', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '60', url],
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    return p.stdout.strip() or p.stderr.strip()[:120]


def main():
    global TOKEN
    TOKEN = read_secret('vercel-token')
    use_cli = '--cli' in sys.argv[1:]
    env = read_site_env()
    team_slug, plan = account()

    proj = get_project()
    if proj:
        linked = bool(proj.get('link'))
        say('Project "%s" already exists (GitHub linked: %s), reusing it.' % (NAME, linked))
    else:
        proj, linked = create_project()
    pid = proj['id']
    vc('PATCH', '/v9/projects/%s' % pid, {'rootDirectory': 'web', 'framework': 'nextjs',
                                          'sourceFilesOutsideRootDirectory': True, 'serverlessFunctionRegion': 'hnd1'})
    say('Project settings: root folder web, Next.js, files outside web included (the game files), functions in Tokyo (hnd1).')
    set_env(pid, env)

    if linked and not use_cli:
        dep = deploy_git(pid)
    else:
        dep = deploy_cli(pid, TEAM or ((vc('GET', '/v2/user') or {}).get('user') or {}).get('id'))
    d = wait_ready(dep)
    site = site_address(pid)
    say('Site address: %s' % site)
    st = {'team_id': TEAM, 'team_slug': team_slug, 'plan': plan, 'project_id': pid, 'project_name': NAME,
          'git_linked': linked, 'deployment_id': dep, 'deployment_url': 'https://' + d.get('url', ''), 'site_url': site,
          'finished_at': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
    write_private(STATE, json.dumps(st, indent=2) + '\n')

    say('Pointing Supabase sign-in at the site...')
    setup_supabase.TOKEN = read_secret('supabase-token')
    extra = ['https://*-%s.vercel.app/**' % team_slug] if team_slug else []
    setup_supabase.auth_urls(site, extra)

    for path in ('/', '/setup', '/login'):
        say('Check %s%s -> HTTP %s' % (site, path, http_status(site + path)))
    say('VERCEL DONE: %s (GitHub linked: %s)' % (site, linked))


if __name__ == '__main__':
    try:
        main()
    except HttpError as e:
        raise SystemExit('STOP: %s' % e)
