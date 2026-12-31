#!/usr/bin/env bash
# Connect AzamPay: asks for the keys from the AzamPay portal, saves them in .env and restarts the apps.
# Secrets are typed at hidden prompts, so they never appear on screen or in the shell history.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "No .env here. Run deploy/install.sh first."; exit 1; }

MODE=${1:-sandbox}
case "$MODE" in sandbox) SANDBOX=true ;; live) SANDBOX=false ;; *) echo "Usage: bash deploy/connect-azampay.sh [sandbox|live]"; exit 1 ;; esac
echo "Connecting AzamPay ($MODE). Copy each value from the AzamPay portal."
read -rp  "App name (e.g. PHOTOASMS): " APP
read -rp  "Client ID: " CID
read -rsp "Client Secret (hidden): " SECRET; echo
read -rsp "Token / API key (hidden): " KEY; echo
for v in APP CID SECRET KEY; do [ -n "${!v}" ] || { echo "$v is empty, nothing changed."; exit 1; }; done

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
set_env AZAMPAY_APP_NAME "$APP"
set_env AZAMPAY_CLIENT_ID "$CID"
set_env AZAMPAY_CLIENT_SECRET "$SECRET"
set_env AZAMPAY_API_KEY "$KEY"
set_env AZAMPAY_SANDBOX "$SANDBOX"
set_env PAYMENT_PROVIDER azampay
# ClickPesa keys already saved? Then ClickPesa becomes the backup.
BACKUP=none
if grep -q "^CLICKPESA_API_KEY=..*" .env && grep -q "^CLICKPESA_CLIENT_ID=..*" .env; then BACKUP=clickpesa; fi
set_env PAYMENT_BACKUP_PROVIDER "$BACKUP"
chmod 600 .env

echo "Saved. Restarting the apps..."
docker compose up -d
echo
echo "Done. AzamPay ($MODE) is connected. Mobile-money top-ups now go through AzamPay."
[ "$BACKUP" = clickpesa ] && echo "ClickPesa is the backup: it is used only if AzamPay cannot be reached at all."
echo "To go back to simulated payments: set PAYMENT_PROVIDER=mock in .env and run: docker compose up -d"
