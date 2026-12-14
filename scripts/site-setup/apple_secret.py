#!/usr/bin/env python3
"""Make the "Secret Key (for OAuth)" that Supabase needs for Sign in with Apple on the website.

Apple doesn't give you this secret. You make it yourself: a short token signed with the key file
(AuthKey_XXXXXXXXXX.p8) that you download once from developer.apple.com. Apple accepts it for at most
6 months, so run this again before the date it prints, and paste the new secret into Supabase.

Everything happens on this Mac: the key file is read by `openssl`, nothing is sent anywhere, and the key
itself is never printed. Needs only Python 3.9+ and openssl (both come with macOS).

    python3 apple_secret.py --team ABCDE12345 --client-id com.example.onedream.web \
        --p8 ~/.config/onedream/AuthKey_XXXXXXXXXX.p8 | pbcopy

--team       your 10-character Team ID (developer.apple.com > Account > Membership details)
--client-id  the Services ID you made for the website (not the App ID)
--p8         the key file; its Key ID is read from the file name (or give --key-id)
"""
import argparse
import base64
import datetime
import json
import re
import subprocess
import sys
import time
from pathlib import Path

MAX_DAYS = 180  # Apple's limit is 6 months (15,777,000 seconds); 180 days stays under it.


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def der_to_raw(der: bytes) -> bytes:
    """openssl gives an ASN.1 DER signature; a JWT needs the two 32-byte numbers r and s side by side."""
    if len(der) < 8 or der[0] != 0x30:
        raise ValueError("unexpected signature format from openssl")
    i = 2 if der[1] < 0x80 else 2 + (der[1] & 0x7F)
    out = b""
    for _ in range(2):
        if der[i] != 0x02:
            raise ValueError("unexpected signature format from openssl")
        n = der[i + 1]
        value = der[i + 2 : i + 2 + n].lstrip(b"\x00")
        if len(value) > 32:
            raise ValueError("this key is not a P-256 key; use the .p8 file from Apple")
        out += value.rjust(32, b"\x00")
        i += 2 + n
    return out


def make_secret(team: str, client_id: str, key_id: str, p8: Path, days: int, now: int) -> str:
    header = {"alg": "ES256", "kid": key_id, "typ": "JWT"}
    claims = {"iss": team, "iat": now, "exp": now + days * 86400, "aud": "https://appleid.apple.com", "sub": client_id}
    signing_input = f"{b64url(json.dumps(header, separators=(',', ':')).encode())}.{b64url(json.dumps(claims, separators=(',', ':')).encode())}"
    proc = subprocess.run(["openssl", "dgst", "-sha256", "-sign", str(p8)], input=signing_input.encode(), capture_output=True)
    if proc.returncode != 0:
        raise SystemExit("STOP: openssl could not read the key file. Is it the .p8 file from Apple?\n" + proc.stderr.decode(errors="replace")[-300:])
    return f"{signing_input}.{b64url(der_to_raw(proc.stdout))}"


def main() -> None:
    ap = argparse.ArgumentParser(description="Make the Sign in with Apple secret for Supabase (valid up to 6 months).")
    ap.add_argument("--team", required=True, help="10-character Apple Team ID")
    ap.add_argument("--client-id", required=True, help="the Services ID of the website, e.g. com.example.onedream.web")
    ap.add_argument("--p8", required=True, type=Path, help="path to AuthKey_XXXXXXXXXX.p8")
    ap.add_argument("--key-id", help="10-character Key ID (default: from the file name)")
    ap.add_argument("--days", type=int, default=MAX_DAYS, help=f"how long it is valid, at most {MAX_DAYS}")
    a = ap.parse_args()

    p8 = a.p8.expanduser()
    if not p8.is_file():
        raise SystemExit(f"STOP: no file at {p8}")
    key_id = a.key_id or (re.fullmatch(r"AuthKey_([A-Z0-9]{10})\.p8", p8.name) or [None, None])[1]
    if not key_id or not re.fullmatch(r"[A-Z0-9]{10}", key_id):
        raise SystemExit("STOP: give --key-id (10 letters and digits, shown next to the key on developer.apple.com)")
    if not re.fullmatch(r"[A-Z0-9]{10}", a.team):
        raise SystemExit("STOP: --team should be 10 capital letters and digits (Membership details on developer.apple.com)")
    if "." not in a.client_id:
        raise SystemExit("STOP: --client-id should be the website's Services ID, like com.example.onedream.web")
    days = max(1, min(a.days, MAX_DAYS))

    now = int(time.time())
    print(make_secret(a.team, a.client_id, key_id, p8, days, now))
    until = datetime.datetime.fromtimestamp(now + days * 86400).strftime("%d %b %Y")
    print(
        f"OK: secret made for {a.client_id} (key {key_id}). It works until {until}.\n"
        "Paste it in Supabase > Authentication > Sign In / Providers > Apple > Secret Key (for OAuth), then Save.\n"
        f"Put a reminder in your calendar for a week before {until} to run this again.",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
