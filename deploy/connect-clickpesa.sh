#!/usr/bin/env bash
# Connect ClickPesa: asks for your application's Client ID and API key, saves them in .env and restarts the apps.
# Both are typed at hidden prompts, so they never appear on screen or in the shell history.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "No .env here. Run deploy/install.sh first."; exit 1; }

echo "Connecting ClickPesa. Copy each value from your ClickPesa dashboard (Developers / Applications)."
read -rsp "Client ID (hidden): " CID; echo
read -rsp "API key (hidden): " KEY; echo
for v in CID KEY; do [ -n "${!v}" ] || { echo "$v is empty, nothing changed."; exit 1; }; done

set_env() { # replace or add KEY=value without interpreting special characters
  KEY_NAME="$1" VALUE="$2" python3 - <<'PY'
import os
k, v = os.environ['KEY_NAME'], os.environ['VALUE']
# Single quotes make Docker Compose read the value literally (no $ expansion, no # comments).
if "'" not in v: v = f"'{v}'"
lines = open('.env').read().splitlines()
out, done = [], False
for l in lines:
    if l.split('=', 1)[0] == k:
        out.append(f'{k}={v}'); done = True
    else:
        out.append(l)
if not done: out.append(f'{k}={v}')
open('.env', 'w').write('\n'.join(out) + '\n')
PY
}
set_env CLICKPESA_CLIENT_ID "$CID"
set_env CLICKPESA_API_KEY "$KEY"
set_env PAYMENT_PROVIDER clickpesa
chmod 600 .env

echo "Saved. Restarting the apps..."
docker compose up -d
TOKEN=$(grep '^CALLBACK_TOKEN=' .env | cut -d= -f2- | tr -d "'")
DOMAIN=$(grep '^API_DOMAIN=' .env | cut -d= -f2- | tr -d "'")
echo
echo "Done. Mobile-money top-ups now go through ClickPesa."
echo "In the ClickPesa dashboard, set the payment webhook / callback URL to:"
echo "   https://${DOMAIN}/callbacks/payments/clickpesa?token=${TOKEN}"
echo "To go back to simulated payments: set PAYMENT_PROVIDER=mock in .env and run: docker compose up -d"
