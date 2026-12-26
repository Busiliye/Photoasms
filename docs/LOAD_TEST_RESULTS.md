# Load test results

Written by `pnpm load`. Real providers will be slower: Africa's Talking and the networks set their own rate limits, and the worker spreads sends to `sendRatePerSecond` (Admin → Settings).

### What the load test found and fixed (26 Dec 2026)

The first runs below were taken while fixing problems the load test exposed:

1. **Campaigns over about 32,000 recipients failed.** The opt-out/suppression lookup sent every number in one query, above PostgreSQL's limit of 32,767 parameters. It is now chunked (regression test: `suppression checks work for campaigns larger than the database parameter limit`).
2. **Wallet balance was summed from every ledger entry on each hold and settlement**, so each delivery report got slower as the account's history grew. Wallets now keep running totals, updated by a database trigger on every ledger entry; the ledger entries stay the source of truth, ledger entries are append-only (enforced by a trigger), and `ledgerIsBalanced` plus the admin health page check that the totals match the entries.
3. **Submission updated messages one at a time.** Accepted messages in a batch are now updated with one statement (about 10 times faster: 414 → 4,992 messages/s at 2,000 recipients).

The delivery-report rate depends on how many reports are handled at once (the API answers provider callbacks in parallel); the runs use 8.

## Run 2026-12-25T23:33:52.936Z

- Recipients: 2,000 (mock provider, 4 CPU cores, 17 GB RAM, one worker process, PostgreSQL and Redis on the same machine)
- Web request (preview + create + hold): **433 ms**; jobs queued by the request: 1
- Expansion (worker): 2,000 messages in 742 ms (2,696 messages/s)
- Submission (worker): 2,000 in 5,616 ms (**356 messages/s**)
- Delivery reports: 2,001 in 29,770 ms (67 reports/s)
- End to end: 37 s
- Web probe while the worker ran: not run
- Status split: delivered 1,974, failed 26
- Checks: allCreated pass, campaignCompleted pass, holdsSettledForFinalMessages pass

## Run 2026-12-25T23:36:06.798Z

- Recipients: 2,000 (mock provider, 4 CPU cores, 17 GB RAM, one worker process, PostgreSQL and Redis on the same machine)
- Web request (preview + create + hold): **435 ms**; jobs queued by the request: 1
- Expansion (worker): 2,000 messages in 749 ms (2,670 messages/s)
- Submission (worker): 2,000 in 4,831 ms (**414 messages/s**)
- Delivery reports: 2,001 in 22,744 ms (88 reports/s)
- End to end: 29 s
- Web probe while the worker ran: not run
- Status split: delivered 1,974, failed 26
- Checks: allCreated pass, campaignCompleted pass, holdsSettledForFinalMessages pass

## Run 2026-12-25T23:37:14.569Z

- Recipients: 2,000 (mock provider, 4 CPU cores, 17 GB RAM, one worker process, PostgreSQL and Redis on the same machine)
- Web request (preview + create + hold): **462 ms**; jobs queued by the request: 1
- Expansion (worker): 2,000 messages in 843 ms (2,373 messages/s)
- Submission (worker): 2,000 in 435 ms (**4,598 messages/s**)
- Delivery reports: 2,001 in 31,562 ms (63 reports/s)
- End to end: 33 s
- Web probe while the worker ran: not run
- Status split: delivered 1,974, failed 26
- Checks: allCreated pass, campaignCompleted pass, holdsSettledForFinalMessages pass

## Run 2026-12-25T23:37:41.710Z

- Recipients: 2,000 (mock provider, 4 CPU cores, 17 GB RAM, one worker process, PostgreSQL and Redis on the same machine)
- Web request (preview + create + hold): **490 ms**; jobs queued by the request: 1
- Expansion (worker): 2,000 messages in 823 ms (2,429 messages/s)
- Submission (worker): 2,000 in 401 ms (**4,992 messages/s**)
- Delivery reports: 2,001 in 7,448 ms (269 reports/s, 8 handled at a time)
- End to end: 9 s
- Web probe while the worker ran: not run
- Status split: delivered 1,974, failed 26
- Checks: allCreated pass, campaignCompleted pass, holdsSettledForFinalMessages pass

## Run 2026-12-25T23:48:42.235Z

- Recipients: 100,000 (mock provider, 4 CPU cores, 17 GB RAM, one worker process, PostgreSQL and Redis on the same machine)
- Web request (preview + create + hold): **3,239 ms**; jobs queued by the request: 1
- Expansion (worker): 100,000 messages in 40,181 ms (2,489 messages/s)
- Submission (worker): 100,000 in 31,166 ms (**3,209 messages/s**)
- Delivery reports: 100,001 in 476,832 ms (210 reports/s, 8 handled at a time)
- End to end: 551 s
- Web probe while the worker ran: not run
- Status split: delivered 99,974, failed 26
- Checks: allCreated pass, campaignCompleted pass, holdsSettledForFinalMessages pass

## Run 2026-12-26T00:06:00.164Z

- Recipients: 20,000 (mock provider, 4 CPU cores, 17 GB RAM, one worker process, PostgreSQL and Redis on the same machine)
- Web request (preview + create + hold): **689 ms**; jobs queued by the request: 1
- Expansion (worker): 20,000 messages in 4,529 ms (4,416 messages/s)
- Submission (worker): 20,000 in 5,309 ms (**3,767 messages/s**)
- Delivery reports: 20,001 in 80,821 ms (247 reports/s, 8 handled at a time)
- End to end: 91 s
- Web probe while the worker ran: 357 requests, p50 6 ms, p95 10 ms, max 41 ms, 0 errors
- Status split: delivered 19,974, failed 26
- Checks: allCreated pass, campaignCompleted pass, holdsSettledForFinalMessages pass

## Run 2026-12-26T00:47:47.642Z

- Recipients: 5,000 (mock provider, 4 CPU cores, 17 GB RAM, one worker process, PostgreSQL and Redis on the same machine)
- Web request (preview + create + hold): **4,847 ms**; jobs queued by the request: 1
- Expansion (worker): 5,000 messages in 5,614 ms (891 messages/s)
- Submission (worker): 5,000 in 1,170 ms (**4,274 messages/s**)
- Delivery reports: 5,001 in 21,644 ms (231 reports/s, 8 handled at a time)
- End to end: 33 s
- Web probe while the worker ran: not run
- Status split: delivered 4,974, failed 26
- Checks: allCreated pass, campaignCompleted pass, holdsSettledForFinalMessages pass
