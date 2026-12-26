# PHOTOASMS SMS API: developer guide

Send SMS to any Tanzanian network from your own system. The full reference, with every field, is the OpenAPI document at **`https://api.<your-domain>/v1/docs`**. Locally it is http://localhost:4000/v1/docs.

## 1. Get an API key

1. Log in to PHOTOASMS as the account **owner**.
2. Go to **Developers → API keys** and create a key. Give it only the scopes it needs:
   - `messages:send`, `messages:read`
   - `contacts:read`, `contacts:write`
   - `balance:read`
3. Copy the key. It looks like `pa_live_xxxxxxxx_xxxx…`. It is shown only once, and PHOTOASMS stores only a hash of it.
4. Keep it on your server. Never put it in a mobile app or a web page.

Send it on every request:

```
Authorization: Bearer pa_live_xxxxxxxx_xxxxxxxxxxxxxxxx
```

Each key can make 600 requests per minute (60 per minute for bulk sends). Above that, you get HTTP `429` with `{"error":{"code":"rate_limited",…}}`.

## 2. Basics

- **Phone numbers:** `+255754123456`, `255754123456` and `0754 123 456` are all accepted. Responses always use `+255…`.
- **Money:** amounts are strings in your wallet currency (`"25.00"`). `amountMicros` is the exact integer value (1 TZS = 1,000,000 micros). TZS and USD accounts are separate.
- **Types:**
  - `transactional` (default) sends at any time.
  - `promotional` waits for the end of quiet hours (20:00–08:00 EAT by default) and gets an opt-out line added.
- **Segments:** plain GSM text gives 160 characters per SMS (153 per part when longer). Text with emoji or other special characters uses UCS-2: 70 characters (67 per part). You pay per segment.
- **Errors:** always `{"error": {"code": "...", "message": "...", "details": {...}}}`.

  | HTTP | Codes |
  |---|---|
  | 400 / 422 | `invalid`, `cannot_send` |
  | 401 | `unauthorized` (missing, wrong or revoked key) |
  | 402 | `insufficient_balance` |
  | 403 | `forbidden` (scope missing) |
  | 404 | `not_found` (including other accounts' data) |
  | 409 | `confirmation_required` |
  | 429 | `rate_limited`, `velocity_limit` |

- **Idempotency:** send an `Idempotency-Key` header with a single send. Retrying with the same key returns the original message (HTTP 200 instead of 201) and charges once.
- **Request IDs:** every response carries `x-request-id`. Quote it when you contact support.

## 3. Endpoints

| Method | Path | Scope | What it does |
|---|---|---|---|
| POST | `/v1/messages` | messages:send | Send one SMS |
| POST | `/v1/messages/bulk` | messages:send | Same text to up to 100,000 numbers (creates a campaign) |
| GET | `/v1/messages/{id}` | messages:read | One message with its status history |
| GET | `/v1/messages` | messages:read | List messages (filters: `status`, `to`, `campaign_id`, `network`, `from`, `until`; cursor pagination) |
| GET | `/v1/campaigns/{id}` | messages:read | Campaign progress |
| GET | `/v1/balance` | balance:read | Available and held balance |
| GET | `/v1/networks/price` | any | Your price per segment per network, with tiers (excluding VAT) |
| GET | `/v1/sender-ids` | any | Your sender IDs and the networks each is approved on |
| GET, POST | `/v1/contacts` | contacts:read / write | List or create contacts |
| GET, PATCH, DELETE | `/v1/contacts/{id}` | contacts:read / write | One contact |
| GET, POST | `/v1/groups` | contacts:read / write | List or create groups |
| PATCH, DELETE | `/v1/groups/{id}` | contacts:write | Rename or delete a group |
| POST, DELETE | `/v1/groups/{id}/members` | contacts:write | Add or remove contacts in a group |

Message statuses:

| Status | Meaning |
|---|---|
| `queued` | Waiting to be sent |
| `sent` | The network accepted it |
| `delivered` | Reached the handset |
| `failed` | The network could not deliver it |
| `rejected` | Refused at submission |
| `expired` | No delivery report arrived within 72 hours |
| `cancelled` | Cancelled before sending |

Refunds follow the platform refund policy: rejected and route failures are refunded, handset failures are charged, and delivered messages are charged.

## 4. Examples

Replace `API` with your API address and `KEY` with your key.

### cURL

```bash
API=https://api.photoasms.example.co.tz
KEY=pa_live_xxxxxxxx_xxxxxxxxxxxxxxxx

# Send one SMS
curl -s "$API/v1/messages" \
  -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-1042-confirmation" \
  -d '{"to":"0754123456","body":"Habari! Oda yako #1042 imepokelewa.","sender_id":"MYSHOP"}'

# Check it
curl -s "$API/v1/messages/MESSAGE_ID" -H "Authorization: Bearer $KEY"

# Bulk
curl -s "$API/v1/messages/bulk" -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"to":["+255754000001","+255688000002"],"body":"Duka litafunguliwa saa 2 asubuhi.","type":"promotional","name":"Opening hours"}'

# Balance
curl -s "$API/v1/balance" -H "Authorization: Bearer $KEY"
```

### Python (requests)

```python
import os, requests

API = "https://api.photoasms.example.co.tz"
H = {"Authorization": f"Bearer {os.environ['PHOTOASMS_KEY']}"}

r = requests.post(f"{API}/v1/messages", headers={**H, "Idempotency-Key": "otp-77812"},
                  json={"to": "+255754123456", "body": "Your code is 482913"}, timeout=15)
if r.status_code == 402:
    print("Top up your PHOTOASMS wallet")
r.raise_for_status()
msg = r.json()
print(msg["id"], msg["status"], msg["segments"], msg["price"])

status = requests.get(f"{API}/v1/messages/{msg['id']}", headers=H, timeout=15).json()["status"]
```

### PHP

```php
<?php
$api = 'https://api.photoasms.example.co.tz';
$key = getenv('PHOTOASMS_KEY');

$ch = curl_init("$api/v1/messages");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_TIMEOUT => 15,
  CURLOPT_HTTPHEADER => ["Authorization: Bearer $key", 'Content-Type: application/json', 'Idempotency-Key: invoice-2207'],
  CURLOPT_POSTFIELDS => json_encode(['to' => '0688123456', 'body' => 'Ankara yako INV-2207 iko tayari.']),
]);
$body = json_decode(curl_exec($ch), true);
$code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
if ($code >= 400) { error_log($body['error']['code'] . ': ' . $body['error']['message']); }
else { echo $body['id'] . ' ' . $body['status']; }
```

### JavaScript (Node 18+)

```js
const API = 'https://api.photoasms.example.co.tz';
const headers = { Authorization: `Bearer ${process.env.PHOTOASMS_KEY}`, 'Content-Type': 'application/json' };

const res = await fetch(`${API}/v1/messages`, {
  method: 'POST',
  headers: { ...headers, 'Idempotency-Key': 'booking-5531' },
  body: JSON.stringify({ to: '+255654123456', body: 'Booking 5531 confirmed for 14:00.' }),
});
const data = await res.json();
if (!res.ok) throw new Error(`${data.error.code}: ${data.error.message}`);
console.log(data.id, data.status);
```

## 5. Webhooks (delivery reports pushed to you)

1. **Developers → Webhooks**: add an `https://` URL and choose events: `message.status`, `campaign.completed` and others. Private and local addresses are refused.
2. Copy the signing secret. It is shown once.
3. PHOTOASMS POSTs JSON like:

   ```json
   {"id":"evt_…","type":"message.status","created":"2027-01-05T08:00:00.000Z",
    "data":{"messageId":"…","to":"+255754123456","status":"delivered","errorCode":null,"campaignId":null,"network":"VODACOM"}}
   ```

   It sends these headers: `X-Photoasms-Event`, `X-Photoasms-Delivery` (unique per delivery; use it to ignore repeats) and `X-Photoasms-Signature: t=<unix seconds>,v1=<hex>`.

4. **Verify every request:**
   - Compute HMAC-SHA256 with your secret over `"<t>.<raw body>"`.
   - Compare it with `v1` in constant time.
   - Reject anything more than 5 minutes old.

   ```python
   import hmac, hashlib, time
   def valid(secret: str, raw_body: bytes, header: str) -> bool:
       parts = dict(p.split("=", 1) for p in header.split(","))
       t = int(parts.get("t", 0))
       if abs(time.time() - t) > 300: return False
       mac = hmac.new(secret.encode(), f"{t}.".encode() + raw_body, hashlib.sha256).hexdigest()
       return hmac.compare_digest(mac, parts.get("v1", ""))
   ```

   ```js
   import crypto from 'node:crypto';
   function valid(secret, rawBody, header) {
     const p = Object.fromEntries(header.split(',').map((kv) => kv.split('=')));
     if (Math.abs(Date.now() / 1000 - Number(p.t)) > 300) return false;
     const mac = crypto.createHmac('sha256', secret).update(`${p.t}.${rawBody}`).digest('hex');
     return mac.length === (p.v1 ?? '').length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(p.v1));
   }
   ```

5. Answer with any `2xx` within 10 seconds. Other answers are retried with exponential backoff, and every attempt is shown under **Developers → Webhooks**. Use **Send test** there to try your endpoint.

## 6. Good practice

- Use **transactional** only for messages the recipient expects (OTPs, receipts, reminders). Marketing must be **promotional**, so that quiet hours and opt-outs apply.
- Keep only numbers that agreed to receive messages from you. Opted-out numbers are skipped automatically and are never charged.
- Check `/v1/balance` before large sends. A bulk send holds the full cost up front and releases what is not used.
- Store our message `id` with your own record, so delivery webhooks can be matched to it.
