# 3. Testing

Tested on 22 November 2026 (branch `web-redesign`). Detailed logs are in [TEST_LOG_DETAILED.md](TEST_LOG_DETAILED.md) and the raw output in `raw/`.

## 3.1 Approach

Tests run at three levels. **Unit tests** (Jest, Vitest) cover pricing strategies, the parcel state machine, input schemas and services with fake data access. **Integration tests** (Supertest and Testcontainers) run the real API against real PostgreSQL, RabbitMQ, Redis and MinIO containers, including the relay publishing to a live broker and consumers handling duplicate deliveries. **Authorization tests** cover every ownership rule, such as a courier touching another courier's parcel. Contract tests run the same pricing suite against every pricing strategy.

## 3.2 Results

All tests pass.

| Workspace | Tests | Line coverage |
|---|---|---|
| core-api (API, services, auth, dispatch, merchants) | 532 | **92.7%** |
| web (React app, courier PWA) | 178 | 62.5% |
| notification-svc | 81 | 84.6% |
| webhook-svc | 35 | 92.3% |
| outbox-relay | 9 | 100% |
| ai-assistant | 14 | 81.2% |
| messaging (shared package) | 16 | not measured |

The coverage target is 80% of lines in the service and domain layers, enforced as a build gate in core-api (92.7%). The web figure is lower because it counts every page component; the logic modules (API clients, offline queue, realtime client) are tested, while large display pages are checked by hand.

## 3.3 What the key tests prove

| Requirement | Test and outcome |
|---|---|
| Price is computed correctly | Colombo to Kandy, 2 kg, quotes 57,000 cents (LKR 570.00) under every pricing strategy |
| Merchants are restricted by scope | A merchant token without `orders:write` gets 403 when creating an order |
| Couriers see only their own work | Updating another courier's parcel returns 403 and is logged |
| Customers cannot see others' parcels | A foreign parcel returns 404, which does not reveal that it exists |
| Events are handled exactly once | One status change produces exactly one notification and one signed webhook, even when the broker redelivers |
| Webhooks are reliable | A failing endpoint is retried then dead-lettered (the 30 s to 960 s delays are checked by unit tests, and the integration test uses shortened waits); the signature and timestamp are checked |
| Events are not lost | The relay marks an event published only after the broker confirms it |
| Receipts work | The PDF is generated, stored in MinIO and downloaded through a signed link |

## 3.4 End-to-end check on the running system

The full stack was run with Docker Compose and exercised through the API and in a browser. A customer logged in, requested a quote, booked a parcel and followed it live. A dispatcher assigned it and a courier moved it through every stage to Delivered, and the customer's page updated without a reload. Exactly one email per status change reached the mail inbox. The public tracking page showed only status and towns. A merchant was refused credentials before approval, was refused an order with a read-only token, and received a correctly signed webhook once approved. Every admin screen (users, merchants, zones, pricing, reports, webhook log) loaded without errors.

## 3.5 Defects found by testing, and fixed

- **Live tracking did not connect for logged-in customers.** A missing socket setting made the real-time client fail before it connected, so the private page stayed "unavailable". Fixed, with a regression test.
- **Staff screens broke after 15 minutes.** The dispatcher, courier and webhook screens kept using an expired access token. They now renew the token shortly before it expires.
- **Admin reports dropped the final day.** A report ending today showed no parcels from today. Fixed, with tests.
- **A wrong API contract.** The admin webhook filter was documented with an integer merchant ID while the system uses a UUID. The contract now matches.
- **Environment problems** that stop a fresh machine from starting (Windows line endings crashing the nginx container, an old database volume failing migration) are documented in the setup section.

## 3.6 Limitations

Not exercised: a complete Google sign-in with real credentials, the receipt download click, the courier app on a physical phone, and a Kubernetes deployment (the Helm chart is provided but was not deployed to a cluster). Web coverage is below the target for display pages, as explained above.

## 3.7 Reproducing the results

`pnpm test` (unit tests), `pnpm test:integration` (needs Docker), and `pnpm --filter web test:coverage` (web coverage).
