#!/usr/bin/env bash
# PHOTOASMS one-step installer for a fresh Ubuntu 22.04/24.04 server (run as root, from the cloned repo).
#   bash deploy/install.sh                 -> test server: mock SMS and payments, no demo accounts
# Safe to run again: it keeps an existing .env (and its secrets) and only rebuilds and restarts.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO_DIR="$(pwd)"
say() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

[ "$(id -u)" = 0 ] || { echo "Run this as root."; exit 1; }

say "1/6 Installing Docker (official script) and the firewall"
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -qq && apt-get install -y -qq curl ca-certificates >/dev/null
  curl -fsSL https://get.docker.com | sh >/dev/null
fi
apt-get install -y -qq ufw >/dev/null
ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null
echo "Docker $(docker --version | cut -d' ' -f3 | tr -d ,) ready; firewall allows only SSH, HTTP and HTTPS."

if [ ! -f .env ]; then
  say "2/6 A few questions (press Enter to accept the value in brackets)"
  read -rp "Your domain [photoasms.com]: " DOMAIN; DOMAIN=${DOMAIN:-photoasms.com}
  read -rp "Your email (first admin login + HTTPS certificate notices): " EMAIL
  while [[ ! "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]]; do read -rp "Please type a valid email: " EMAIL; done

  say "3/6 Creating secrets on this server (they never leave it)"
  ADMIN_PASSWORD="Px7$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | cut -c1-18)"
  # Copy the template without its comments (Docker Compose would read "KEY=   # note" as the value "# note").
  sed -E 's/[[:space:]]+#.*$//' .env.example | grep -Ev '^[[:space:]]*(#|$)' > .env
  set_env() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
  set_env NODE_ENV production
  set_env APP_ENV production
  set_env APP_URL "https://$DOMAIN"
  set_env API_URL "https://api.$DOMAIN"
  set_env DOMAIN "$DOMAIN"
  set_env API_DOMAIN "api.$DOMAIN"
  set_env ACME_EMAIL "$EMAIL"
  set_env SESSION_SECRET "$(openssl rand -base64 48 | tr -d '\n/+=')"
  set_env ENCRYPTION_KEY "$(openssl rand -hex 32)"
  set_env POSTGRES_PASSWORD "$(openssl rand -hex 24)"
  set_env CALLBACK_TOKEN "$(openssl rand -hex 24)"
  set_env METRICS_TOKEN "$(openssl rand -hex 24)"
  # Test server: no real SMS or payments yet. Codes are shown on screen because they cannot be delivered.
  set_env SMS_PROVIDER mock
  set_env SMS_BACKUP_PROVIDER none
  set_env PAYMENT_PROVIDER mock
  set_env EMAIL_PROVIDER log
  set_env ALLOW_MOCK_PROVIDERS true
  set_env SEED_ADMIN_EMAIL "$EMAIL"
  set_env SEED_ADMIN_PASSWORD "$ADMIN_PASSWORD"
  chmod 600 .env
  FIRST_RUN=1
else
  say "2-3/6 Keeping the existing .env and its secrets"
  DOMAIN="$(grep '^DOMAIN=' .env | cut -d= -f2)"
  FIRST_RUN=0
  # The admin account exists after the first run, so its first password no longer needs to sit in .env.
  if grep -q '^SEED_ADMIN_PASSWORD=.' .env; then sed -i 's/^SEED_ADMIN_PASSWORD=.*/SEED_ADMIN_PASSWORD=/' .env; echo "  Removed the first-run admin password from .env (the admin account keeps its own password)."; fi
fi

say "4/6 Checking DNS for $DOMAIN, www.$DOMAIN and api.$DOMAIN"
IP="$(curl -fsS4 https://api.ipify.org || hostname -I | cut -d' ' -f1)"
for h in "$DOMAIN" "www.$DOMAIN" "api.$DOMAIN"; do
  got="$(getent ahostsv4 "$h" | awk 'NR==1{print $1}')"
  if [ "$got" = "$IP" ]; then echo "  OK  $h -> $IP"; else echo "  WAIT $h -> ${got:-nothing yet} (should be $IP). HTTPS for it starts once DNS updates."; fi
done

say "5/6 Building and starting PHOTOASMS (the first build takes 5-10 minutes)"
docker compose up -d --build

say "6/6 Waiting for the services to report healthy"
for i in $(seq 1 60); do
  if docker compose exec -T api node -e "fetch('http://localhost:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then ok=1; break; fi
  sleep 5
done
docker compose ps --format 'table {{.Service}}\t{{.Status}}'
[ "${ok:-0}" = 1 ] || { echo "The API did not become healthy. Show the last lines with: docker compose logs --tail 50 api migrate"; exit 1; }

echo
echo "================================================================"
echo " PHOTOASMS is running as a TEST server (mock SMS and payments)."
echo "   Website: https://$DOMAIN      API: https://api.$DOMAIN"
if [ "$FIRST_RUN" = 1 ]; then
  echo
  echo "   First admin login:  $(grep '^SEED_ADMIN_EMAIL=' .env | cut -d= -f2)"
  echo "   Password:           $ADMIN_PASSWORD"
  echo
  echo "   Save this password in a password manager NOW. It is shown only once."
  echo "   At first login you set up 2FA with an authenticator app"
  echo "   (Google Authenticator or Microsoft Authenticator)."
fi
echo
echo " Update later:  cd $REPO_DIR && git pull && bash deploy/install.sh"
echo "================================================================"
