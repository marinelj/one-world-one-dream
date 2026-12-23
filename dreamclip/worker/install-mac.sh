#!/usr/bin/env bash
# Run the OneDream film worker on this Mac in the background (launchd): it starts at login and again after a crash.
#
#   bash dreamclip/worker/install-mac.sh --daily-cap-cny 40   install and start it. LIVE: it makes paid AI calls
#                                                             (about 9 CNY per film) whenever films are open.
#       with a Token Plan key (sk-sp-) add             --allow-token-plan --only-dreamer owner
#   bash dreamclip/worker/install-mac.sh stop                 stop it and remove it from launchd
#   tail -f ~/Library/Logs/onedream-film-worker.log           watch what it does
#
# Before: save ~/.config/onedream/worker.env and ~/.config/onedream/dashscope-key (see README.md, "Keys").
# DASHSCOPE_KEY_FILE=<path> uses a key file that is somewhere else.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LABEL=com.onedream.film-worker
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/onedream-film-worker.log"
WORK="$HOME/Library/Application Support/OneDream/films"
MSKEY="${DASHSCOPE_KEY_FILE:-$HOME/.config/onedream/dashscope-key}"

if [ "${1:-}" = "stop" ]; then
  launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"
  echo "The film worker is stopped and removed. Films people already asked for wait in line."
  exit 0
fi

CAP=""; TOKEN_PLAN=""; DREAMER=""
while [ $# -gt 0 ]; do
  case "$1" in
    --daily-cap-cny) CAP="$2"; shift 2 ;;
    --allow-token-plan) TOKEN_PLAN=1; shift ;;
    --only-dreamer) DREAMER="$2"; shift 2 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done
[ -n "$CAP" ] || { echo "Give the daily cost cap: --daily-cap-cny 40 (CNY per 24 hours, about 5 films)."; exit 1; }

PY="$(command -v python3 || true)"
[ -n "$PY" ] || { echo "python3 is missing (xcode-select --install)."; exit 1; }
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v ffmpeg >/dev/null || { echo "ffmpeg is missing: brew install ffmpeg"; exit 1; }
[ -f "$HOME/.config/onedream/worker.env" ] || { echo "Missing ~/.config/onedream/worker.env (README.md, Keys)."; exit 1; }
[ -f "$MSKEY" ] || { echo "Missing $MSKEY (README.md, Keys)."; exit 1; }
[ -f "$HOME/.config/gemini/key" ] || { echo "Missing ~/.config/gemini/key (Nano Banana 3)."; exit 1; }
if grep -q '^sk-sp-' "$MSKEY" && { [ -z "$TOKEN_PLAN" ] || [ -z "$DREAMER" ]; }; then
  echo "$MSKEY is a Token Plan key (sk-sp-): add --allow-token-plan --only-dreamer <account id> (README.md, Keys)."; exit 1
fi
if [ -n "$DREAMER" ] && [ "$DREAMER" != owner ] && ! [[ "$DREAMER" =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]]; then
  echo "--only-dreamer needs an account id (a UUID), or the word owner."; exit 1
fi
EXTRA=""
if [ -n "$TOKEN_PLAN" ]; then EXTRA="$EXTRA<string>--allow-token-plan</string>"; fi
if [ -n "$DREAMER" ]; then EXTRA="$EXTRA<string>--only-dreamer</string><string>$DREAMER</string>"; fi
chmod 600 "$HOME/.config/onedream/worker.env" "$MSKEY"

echo "Checking the connection to Supabase (no AI calls):"
"$PY" "$HERE/worker.py"

mkdir -p "$WORK" "$(dirname "$PLIST")" "$(dirname "$LOG")"
# The worker reaches Gemini and Supabase through the same proxy as this terminal, if there is one.
ENVXML="<key>PATH</key><string>$PATH</string><key>DASHSCOPE_KEY_FILE</key><string>$MSKEY</string>"
for v in https_proxy http_proxy all_proxy no_proxy HTTPS_PROXY HTTP_PROXY ALL_PROXY NO_PROXY; do
  if [ -n "${!v:-}" ]; then ENVXML="$ENVXML<key>$v</key><string>${!v}</string>"; fi
done
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array>
    <string>$PY</string><string>$HERE/worker.py</string><string>--live</string>
    <string>--daily-cap-cny</string><string>$CAP</string><string>--work</string><string>$WORK</string>$EXTRA
  </array>
  <key>EnvironmentVariables</key><dict>$ENVXML</dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>60</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
PLIST
launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "The film worker is running (daily cap $CAP CNY). Log: $LOG"
echo "While film_settings.films_open is false in Supabase it makes only films of --only-dreamer, and waits for a yes before each paid step."
