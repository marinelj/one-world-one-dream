"""Small helpers shared by the OneDream setup scripts (stdlib only, Python 3.9+).

Every web call goes through curl. The auth header sits in a private temp file
(mode 600), so tokens never show up in the process list, in errors or in output.
Anything that looks like a key is cut short before it is printed.
"""
import json
import os
import re
import subprocess
import tempfile

CONF = os.path.expanduser('~/.config/onedream')
HERE = os.path.dirname(os.path.abspath(__file__))

_KEYISH = re.compile(r'(sb_secret_|sb_publishable_|sbp_|vcp_|eyJ|sk_test_|sk_live_|rk_test_|rk_live_|pk_test_|pk_live_|whsec_)[A-Za-z0-9._\-]{6,}')


def redact(text):
    return _KEYISH.sub(lambda m: m.group(1) + '...', str(text))


def say(msg):
    print(redact(msg), flush=True)


def conf_path(name):
    return os.path.join(CONF, name)


def read_secret(name):
    path = conf_path(name)
    if not os.path.exists(path):
        raise SystemExit('STOP: missing %s. Save it first.' % path)
    try:
        os.chmod(path, 0o600)  # keep tokens readable by the owner only
    except OSError:
        pass
    value = open(path).read().strip()
    if not value:
        raise SystemExit('STOP: %s is empty.' % path)
    return value


def write_private(path, text):
    """Writes a file only the owner can read. Keeps one .bak of a different old file."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    os.chmod(os.path.dirname(path), 0o700)
    if os.path.exists(path):
        old = open(path).read()
        if old == text:
            os.chmod(path, 0o600)
            return
        fd = os.open(path + '.bak', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, 'w') as f:
            f.write(old)
    tmp = path + '.tmp'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        f.write(text)
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


def read_json(path, default=None):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


class HttpError(Exception):
    def __init__(self, status, body, method, url):
        self.status, self.body = status, body
        super().__init__('%s %s -> HTTP %s: %s' % (method, url.split('?')[0], status, body))


def call(method, url, headers, body=None, timeout=120, raw=False):
    """One HTTP call. Returns parsed JSON (or text). Raises HttpError on HTTP >= 400."""
    fd, hpath = tempfile.mkstemp(prefix='od-h-')
    try:
        with os.fdopen(fd, 'w') as h:
            for k, v in headers.items():
                h.write('%s: %s\n' % (k, v))
            if body is not None and not raw:
                h.write('Content-Type: application/json\n')
        cmd = ['curl', '-sS', '-X', method, '-H', '@' + hpath, '--max-time', str(timeout),
               '-w', '\n%{http_code}', url]
        data = None
        if body is not None:
            cmd += ['--data-binary', '@-']
            data = body if raw else json.dumps(body).encode('utf-8')
        p = subprocess.run(cmd, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    finally:
        os.unlink(hpath)
    if p.returncode != 0:
        raise HttpError(0, redact(p.stderr.decode('utf-8', 'replace').strip()), method, url)
    out = p.stdout.decode('utf-8', 'replace')
    text, _, code = out.rpartition('\n')
    status = int(code) if code.strip().isdigit() else 0
    if status >= 400 or status == 0:
        raise HttpError(status, redact(text[:900]), method, url)
    if not text.strip():
        return None
    try:
        return json.loads(text)
    except ValueError:
        return text
