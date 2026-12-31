# Going live with PHOTOASMS

A step-by-step checklist for the owner. Do the steps in order. Each step says what to do, where to get what you need, and how to check it worked. Steps marked **(developer)** are easier with someone who knows Linux, but they are written so you can follow them yourself.

Before you start, read [COMPLIANCE.md](COMPLIANCE.md). Licences and sender ID approvals can take weeks, so start them first.

---


## Quick test server (mock SMS and payments)

Use this before you have NextSMS and AzamPay keys. It runs the real system on your server and domain, but no SMS is sent and no money moves. One-time codes appear on screen, a yellow "Test server" bar shows on every page, and no demo accounts are created.

1. DNS: create three **A records** pointing to the server's IP: `@`, `www` and `api`.
2. Give the server read-only access to the private repository with a **deploy key**: on the server run `ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519`, then add the contents of `~/.ssh/id_ed25519.pub` in GitHub under **repository → Settings → Deploy keys** (leave "write access" off).
3. On the server: `git clone git@github.com:Busiliye/Photoasms.git /opt/photoasms && bash /opt/photoasms/deploy/install.sh`
   It installs Docker and a firewall, asks for your domain and email, creates every secret on the server, builds and starts everything, and prints the first admin password once.
4. Update later with `cd /opt/photoasms && git pull && bash deploy/install.sh` (your `.env` and data are kept).

To connect ClickPesa (verified merchant account), run `bash deploy/connect-clickpesa.sh`: it asks for your application's Client ID and API key at hidden prompts, restarts the apps and prints the webhook URL to paste into the ClickPesa dashboard. To connect AzamPay instead, run `bash deploy/connect-azampay.sh sandbox` (or `live` once your KYC is approved). It asks for the keys at hidden prompts and restarts the apps.

Main plus backup (current plan: AzamPay main, ClickPesa backup): run `bash deploy/connect-azampay.sh live` and, if ClickPesa is not saved yet, `bash deploy/connect-clickpesa.sh backup`. This sets `PAYMENT_PROVIDER=azampay` and `PAYMENT_BACKUP_PROVIDER=clickpesa`. The backup is used only when AzamPay cannot be reached at all (connection or login failure). After a timeout or a refusal there is no second attempt, because the customer may already have a PIN prompt and must never be charged twice. Add the ClickPesa webhook URL too, so payments taken by the backup are confirmed.

When the real keys arrive, edit `/opt/photoasms/.env` as in steps (c) and (d) below, set `ALLOW_MOCK_PROVIDERS=false`, and run `docker compose up -d`.

> Write `.env` values without comments on the same line. Docker Compose reads `KEY=   # note` as the value `# note`.

## (a) Buy a domain and a server

1. Buy a domain, for example `photoasms.com` from a `.tz` registrar accredited by TCRA, or a `.com`.
2. Rent a VPS (virtual server) with **Ubuntu 24.04, 2 vCPU, 4 GB RAM and 80 GB SSD** or more. Choose a provider with a data centre close to Tanzania if you can (see the data-residency question in COMPLIANCE.md).
3. In your domain's DNS settings, add two **A records** pointing to the server's IP address:
   - `photoasms.com` (the web app)
   - `api.photoasms.com` (the API and provider callbacks)
4. **Check:** `ping api.photoasms.com` from your computer shows the server's IP.

## (b) Install Docker (developer)

1. Log in to the server: `ssh root@<server-ip>`.
2. Install Docker using the official instructions at docs.docker.com/engine/install/ubuntu. Then run `docker run hello-world`.
3. Create a normal user, turn on the firewall and allow only SSH, HTTP and HTTPS:
   ```bash
   ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable
   ```
4. Copy the code: `git clone https://github.com/Busiliye/Photoasms.git /opt/photoasms && cd /opt/photoasms`.
5. **Check:** `docker compose version` prints a version.

## (c) Fill in the production settings

1. Copy the template: `cp deploy/production.env.example .env`, then open `.env` with `nano .env`.
2. Fill in every empty value. Use this table:

| Variable | Where to get it |
|---|---|
| `APP_URL`, `API_URL`, `DOMAIN`, `API_DOMAIN` | Your domain from step (a), with `https://` for the URLs |
| `ACME_EMAIL` | Your email, for HTTPS certificate notices from Let's Encrypt |
| `SESSION_SECRET` | Run `openssl rand -base64 48` on the server |
| `ENCRYPTION_KEY` | Run `openssl rand -hex 32`. **Store a copy somewhere safe (a password manager).** If you lose it, saved 2FA secrets, webhook secrets and stored documents can no longer be read. |
| `POSTGRES_PASSWORD` | Run `openssl rand -hex 24` |
| `CALLBACK_TOKEN` | Run `openssl rand -hex 24`. It goes at the end of every callback URL you give the providers (step d). |
| `NEXTSMS_API_TOKEN` | NextSMS (main SMS supplier): open an account at nextsms.co.tz, get your sender ID approved, then go to **Customer Profile → Customization → API Keys**. |
| `NEXTSMS_VERIFY_TOKEN` | Run `openssl rand -hex 24`. You paste the same value into NextSMS in step (d). |
| `AT_USERNAME`, `AT_API_KEY` | Backup SMS supplier (optional; set `SMS_BACKUP_PROVIDER=none` to skip). Africa's Talking: sign up at africastalking.com, create your **live** app, then go to **Settings → API Key**. The username is your app's username (not "sandbox"). |
| `AZAMPAY_APP_NAME`, `AZAMPAY_CLIENT_ID`, `AZAMPAY_CLIENT_SECRET`, `AZAMPAY_API_KEY` | AzamPay merchant portal, after AzamPay approves your merchant account (they ask for business documents) |
| `SMTP_URL`, `EMAIL_FROM` | An email-sending service (for example your hosting provider, Zoho or Brevo): `smtps://user:password@smtp.host:465` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Your own email and a strong password (12+ characters) for the first super admin |
| `METRICS_TOKEN`, `ERROR_TRACKING_DSN` | Optional, for monitoring (step j) |

3. Leave `NODE_ENV=production` and `APP_ENV=production`. The apps refuse to start in production if a secret is still the default, a provider is still the mock, the site is not https, or `CALLBACK_TOKEN` is missing. That refusal is on purpose.
4. **Check:** `grep -c '=$' .env` shows `0`, or only the optional values you chose to leave empty.

## (d) Switch the mock providers off and connect the real ones

1. In `.env`, confirm `SMS_PROVIDER=nextsms`, `NEXTSMS_TEST_MODE=false`, `SMS_BACKUP_PROVIDER=africastalking` (or `none`), `AT_SANDBOX=false`, `PAYMENT_PROVIDER=azampay`, `AZAMPAY_SANDBOX=false` and `ALLOW_MOCK_PROVIDERS=false`.
2. Start everything: `docker compose up -d --build`. The first start applies the database migrations and creates the super admin. No demo data is created in production.
3. In the **NextSMS dashboard → Customization → Webhooks**, set the Delivery Callback URL to `https://api.photoasms.com/callbacks/sms/nextsms/dlr?token=<CALLBACK_TOKEN>` and the Verify Token to your `NEXTSMS_VERIFY_TOKEN`. NextSMS does not resend a missed callback, so PHOTOASMS also asks NextSMS for the report of any message still waiting before it would expire.
   If you use Africa's Talking as the backup, in the **Africa's Talking dashboard → SMS → SMS Callback URLs**, set:
   - Delivery reports: `https://api.photoasms.com/callbacks/sms/africastalking/dlr?token=<CALLBACK_TOKEN>`
   - Incoming messages (after step h): `https://api.photoasms.com/callbacks/sms/africastalking/inbound?token=<CALLBACK_TOKEN>`
4. In the **AzamPay merchant portal**, set the callback URL to `https://api.photoasms.com/callbacks/payments/azampay?token=<CALLBACK_TOKEN>`.
5. Optional but recommended **(developer)**: allow callbacks only from the providers' IP addresses. Ask each provider for their published callback IPs, then uncomment and fill the `@callbacks` block in the `Caddyfile` and run `docker compose restart caddy`.
6. Top up your **NextSMS account** (your upstream SMS balance), and keep some credit on the backup account. PHOTOASMS sells from these balances. If NextSMS is down or out of credit, messages go through the backup automatically.
7. **Check:** `curl https://api.photoasms.com/health` returns `{"status":"ok"}`, and https://photoasms.com opens with a padlock.

> The NextSMS, Africa's Talking and AzamPay adapters were written from their public documentation and tested offline. They have **not yet been run against the real services**. Do step (i) carefully, with small amounts first.

## (e) Set prices and check the network prefixes

1. Log in at `https://photoasms.com/login` with `SEED_ADMIN_EMAIL`. You are asked to set up 2FA with an authenticator app, such as Google Authenticator or Microsoft Authenticator.
2. **Admin → Pricing & routes**:
   - Set your selling price per SMS for each network, in TZS and USD, including volume tiers.
   - Set the upstream cost from your NextSMS price list (and the backup's), so margins are correct.
   - Update the USD→TZS exchange rate.
   The seeded prices (TZS 25/22/19) are placeholders.
3. Check the **network prefix table** (which number ranges belong to Vodacom, Airtel, Yas/Tigo, Halotel and TTCL) against current information from the networks or TCRA. Mark each prefix as verified. The seeded table is marked *unverified*.
4. **Admin → Settings**:
   - Fill in the company details for invoices: legal name, address, TIN and VRN.
   - Set the VAT rate your accountant confirms (default 18%), the default sender ID, quiet hours (default 20:00–08:00 EAT for promotional messages) and the refund policy.
5. **Check:** the public `/pricing` page shows your new prices.

## (f) Change every demo password

Production starts without demo customers. If you ever ran `pnpm db:seed` with demo data on this server, change these passwords or delete the accounts: `admin@`, `support@` and `finance@photoasms.local` (ChangeMe2027), and +255754000123/124/223/224 (Demo1234).

1. **Admin → Staff**: add your real support and finance people. Each sets up their own 2FA at first login.
2. **Check:** you cannot log in with `ChangeMe2027` or `Demo1234`.

## (g) Set up backups

1. The `backup` service in Docker Compose already makes a database and files backup every night at 02:00 EAT in `/opt/photoasms/backups`, and keeps 14 days of them.
2. A backup on the same server is lost if the server is lost. Copy the folder off the server every day, for example with `rclone` to an S3-compatible bucket, or `rsync` to a second VPS. **(developer)**
3. Test a restore once a month. The steps are in [docs/OPERATIONS.md](docs/OPERATIONS.md#restore-a-backup).
4. **Check:** `ls -lh backups/` shows a new `photoasms-db-*.dump` file every day. `cat backups/backup.log` shows `backup ok`.

## (h) Get an inbound number so "reply STOP" works

Replies to an alphanumeric sender ID (like `PHOTOASMS`) usually cannot be received. Without an inbound number, promotional messages carry an opt-out **link** instead of "reply STOP". That link works today.

1. Ask Africa's Talking for a **short code or long number** that can receive SMS on the Tanzanian networks. Ask them, and check with TCRA, what is required (see COMPLIANCE.md).
2. Set its incoming-message callback URL as in step (d)3.
3. In **Admin → Settings**, put the number in **Inbound number**. Promotional messages then say "Reply STOP to <number>".
4. **Check:** send a promotional test to your phone, reply **STOP** (or **SIMAMA**), and confirm the number appears under **Customer → Contacts → Opt-outs**. Then confirm a new campaign skips it.

## (i) Send a live test

1. Register your sender ID: in the customer area go to **Sender IDs**, request your name, and upload the documents. At the same time, register it with Africa's Talking and the networks (see COMPLIANCE.md). Approve it per network in **Admin → Sender IDs** once the networks confirm.
2. Sign up as a customer with your own phone. Top up **TZS 1,000** with real mobile money and confirm the balance updates within a minute.
3. Send one SMS to your own number on each network you can (Vodacom, Airtel, Yas, Halotel, TTCL). Check that each arrives and that its status becomes **Delivered**.
4. Compare the cost charged with your price list. Check **Admin → Finance**.
5. Download a receipt and check the company details and VAT.
6. **Check:** all of the above match. If a message stays **Sent** for more than an hour, check that the delivery-report callback URL is correct.

## (j) Monitoring

1. **Admin → System health** shows the database, queues, failed jobs, provider health and balance, stuck messages and ledger drift. Look at it every day for the first weeks. Ledger drift must always be "None".
2. Uptime: use a free uptime monitor (for example UptimeRobot) on `https://photoasms.com/api/health` and `https://api.photoasms.com/health`, with alerts to your phone.
3. Errors: set `ERROR_TRACKING_DSN` to an HTTPS endpoint that receives error reports as JSON. This can be your error tracker's ingest URL or an incident webhook.
4. Metrics (optional): scrape `https://api.photoasms.com/metrics` with `Authorization: Bearer <METRICS_TOKEN>` from Prometheus or Grafana Cloud.
5. The worker checks your Africa's Talking balance every 30 minutes and emails super admins and finance when it is low. Set the threshold in **Admin → Settings**.
6. Logs: `docker compose logs -f api worker web`. Each line is JSON with a request ID.

---

When all ten steps are done, you are live. Keep this file and COMPLIANCE.md up to date as rules change.
