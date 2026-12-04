# SwiftDrop: Coverage Summary

Run 2026-11-22 (coverage gaps closed and the full integration suite re-run later the same day: `raw/integration-all-rerun.txt`), branch `web-redesign`. Full results and caveats: [TEST_REPORT.md](TEST_REPORT.md). Raw output: [raw/](raw/).

| Workspace | Tests passed | Line coverage | Notes |
|---|---|---|---|
| core-api (unit + integration) | 532 | **92.7%** (statements 91.45%, branches 85.72%, functions 91.54%) | Gate: 80% lines on service and domain files (`apps/core-api/jest.config.cjs`) |
| outbox-relay | 6 unit, 3 integration | 100% | unit project |
| webhook-svc | 29 unit, 6 integration | 92.26% | unit project |
| notification-svc | 75 unit, 6 integration | **84.61%** (statements 81.67%, branches 76.75%, functions 80.15%) | unit + integration combined; includes `server.ts` (entrypoint, 0%). Unit project alone: 75.79% |
| ai-assistant | 14 unit | **81.17%** (statements 80.43%, branches 66.66%, functions 84.61%) | unit project; includes `server.ts` (entrypoint, 0%) |
| messaging (shared package) | 16 unit | not measured | |
| web | 178 | **62.46%** (statements 59.33% at first measurement) | `pnpm --filter web test:coverage`. Mostly UI pages; API client modules are tested, large pages (merchant, parcels) are not |

Reproduce: `pnpm test` (unit), `pnpm test:integration` (needs Docker; starts Postgres, RabbitMQ, Redis and MinIO through Testcontainers).
