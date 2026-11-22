# SwiftDrop: Design-to-Implementation Traceability

Checked 22 November 2026 on branch `web-redesign`. Design source: [SwiftDrop_Design_Report_Corrected.pdf](../output/pdf/SwiftDrop_Design_Report_Corrected.pdf) (40 pages) and [SWIFTDROP_DESIGN_DOCUMENTATION.md](../SWIFTDROP_DESIGN_DOCUMENTATION.md). The design report was written before the code existed and describes a proposed design. This file records what was built and where the two differ, so graders and team members can answer "why does the code not match the diagram?" with facts.

Nothing in the design report or the code was changed to produce this file. Where they disagree, the team decides which one to correct (see [Decisions needed](#decisions-needed)).

## 1. Assignment requirement to evidence

| Assignment requirement | Design report | Implementation | Evidence |
|---|---|---|---|
| Use case diagrams (customer, merchant, courier, dispatcher) | Figures 1-4, pp. 8-11 | n/a | Report only |
| ER diagram (users, roles, merchants, parcels, history, couriers, zones, pricing) | Figure 5 (conceptual), p. 13; Table 6 | `packages/db/prisma/schema.prisma` (30 models; names differ, see 3) | Report only |
| Architecture with justification and layers | Figures 6-7, §5, pp. 17-22 | `apps/core-api` modular monolith + 4 worker/service apps + `apps/web` | Section 4 below |
| Integration design (pub/sub, broker, request/reply) | Figure 8, §6 | `apps/outbox-relay`, RabbitMQ topology in `packages/messaging`, `apps/webhook-svc`, `apps/notification-svc` | `docs/test-reports/TEST_REPORT.md` event-flow rows |
| Sequence diagrams: create delivery, merchant order, courier update + notifications, OAuth login | Figures 9-12, pp. 24-27 | Parcels, merchants, courier, auth modules | Live API run in the test report |
| Design patterns and principles note | §8, p. 33 | Strategy: `pricing/strategy.ts` (Standard, Express, MerchantContract + factory). State: `PARCEL_TRANSITIONS` in `packages/contracts/src/lifecycle.ts`. Outbox, Adapter (`notification-svc/src/senders.ts`), constructor DI. Repository: not implemented (see 4) | Pricing contract test, lifecycle tests |
| Customer: signup, login, Google OAuth | §3.1, §7.4 | `modules/auth`, `web/features/auth` | Google redirect verified (PKCE, state, nonce). A full consent round trip was not run. |
| Customer: book, fee estimate, track live, history, receipt, public tracking | §3.1, §7.1 | `parcels`, `pricing`, `realtime`, `receipts`, `web/features/parcels`, `/track/:no` | Browser run: Colombo to Kandy 2 kg quoted LKR 570.00, booked, tracked live to Delivered. Receipt PDF is covered by `receipts.integration.test.ts`; the download itself was not clicked. |
| Merchant: registration + admin approval, API credentials, webhooks, dashboard | §3.2, §7.2, §7.7 | `merchants`, `webhooks`, `webhook-svc`, `web/features/merchant` | Approval gate, scope check and signed webhook in the test report. Merchant registration through the UI was not run. |
| Courier: assigned jobs, status with proof, failed with reason | §3.3 | `courier`, `web/features/courier` (PWA, offline queue) | Browser run: job list shows only assigned parcels; Picked Up confirmed |
| Dispatcher/admin: unassigned queue, workloads, users/merchants/zones/pricing, reports | §3.4, §7.6 | `dispatch`, `users`, `reports`, `web/features/{dispatcher,staff-ops,pricing,reports}` | Browser run of each screen; reports end-date bug found and fixed |
| Real-time, RBAC, JWT + OAuth, broker, notifications, containers, secure data | §5-§6, §9 | See modules above; `compose.yaml` | 530 core-api tests, 92.76% line coverage |
| Unit + integration tests, authorization tests, coverage | §11 | Test suites per workspace | `docs/test-reports/COVERAGE_SUMMARY.md` |
| Bonus: Kubernetes | §12.1 | `deploy/helm/swiftdrop` (Deployments, StatefulSets, ConfigMap, Secret, Ingress, HPA) | Chart exists; deploying it to a real cluster is not recorded anywhere |
| Bonus: AI assistant (MCP) | §12.2, Figure 16 | `apps/ai-assistant` (4 read-only tools) | HTTP and tool tests |

## 2. Design report statements that are now out of date

- Report §1.5 (Technology choices, p. 9) and Table 13 ("Planned test levels") call testing **planned**. Tests exist and pass (see the coverage summary).
- §10.1 says OpenAPI generation from Zod and `/api/docs` are **planned**. Both exist: `packages/contracts/openapi.json` (74 operations) and `/api/docs` returns 200.
- The Markdown status line said "No application, migration, deployment or test results exist yet". It has been replaced (see the header of the design Markdown).
- `docs/report/REVIEW.md` records a 41-page report; the file in `output/pdf/` has **40** pages.
- Appendix A (p. 40) has **blank "Member name" and "Reg. no." columns** in the PDF. The Markdown, `CONTRIBUTIONS.md`, the Word sheet and the generator source now carry the names; the PDF needs regenerating.

## 3. Deviations between the design and the implementation

### 3.1 REST routes (report Table 12 vs `packages/contracts/openapi.json`)

| Design report | Implemented |
|---|---|
| `GET /api/v1/courier/parcels?date=today` | `GET /api/v1/courier/jobs` |
| `PATCH /api/v1/courier/parcels/{id}/status` | `PATCH /api/v1/courier/jobs/{id}/status` |
| `POST /api/v1/courier/parcels/{id}/proof` | `POST /api/v1/courier/jobs/{id}/proof` |
| `GET /api/v1/admin/parcels?status=CREATED&assigned=false` | `GET /api/v1/dispatch/parcels?state=unassigned` |
| `POST /api/v1/admin/parcels/{id}/assignment` | `POST /api/v1/dispatch/parcels/{id}/assign` |
| `GET /api/v1/admin/couriers/workload` | `GET /api/v1/dispatch/couriers` |
| `PATCH /api/v1/admin/parcels/{id}/status` | `PATCH /api/v1/parcels/{id}/status` |
| `POST /api/v1/admin/parcels/{id}/reattempt` | No separate route (re-attempt is a status change) |
| `PATCH /api/v1/admin/merchants/{id}` | `PATCH /api/v1/admin/merchants/{id}/review` |
| `POST/PATCH /api/v1/admin/users` | `POST /api/v1/admin/users`, `PATCH /api/v1/admin/users/{id}/status` |
| `POST/PATCH /api/v1/admin/couriers` | `PATCH /api/v1/dispatch/couriers/{courierId}`; courier invitations go through `/admin/users` |
| `CRUD /api/v1/admin/pricing-rules` | `GET`/`POST /api/v1/admin/pricing` only (no update or delete) |
| not listed | `/auth/mfa/*`, `/auth/sessions`, `/auth/reauthenticate`, `/auth/change-password`, `/auth/reset-password`, `/merchant/clients*`, `/merchant/webhook*`, `/assistant/chat`, `/internal/v1/notifications/events/{eventId}` |

The routes that match: `/auth/register|login|refresh`, `/quotes`, `/parcels`, `/parcels/{id}`, `/parcels/{id}/receipt`, `/parcels/{id}/cancel`, `/track/{trackingNumber}`, `/oauth/token`, `/merchant/register`, `/merchant/webhook`, `/merchant/orders`, `/admin/zones`, `/admin/reports/daily`, `/admin/webhook-deliveries/{id}/replay`. The Google routes (`/auth/google`, `/auth/google/callback`) are served by the API but are not in the OpenAPI document.

CLAUDE.md also describes route groups named `/customer`, `/merchant`, `/courier`, `/admin`. The code uses `/dispatch` for dispatcher work and `/courier/jobs`, and has no `/customer` group.

### 3.2 Table and entity names

| Design / CLAUDE.md | Implemented table |
|---|---|
| `parcel_status_history` | `parcel_history` |
| `couriers` | `courier_profiles` (plus `parcel_assignments`, `courier_operations`) |
| `api_clients` | `merchant_api_clients` |
| `pricing_rules` | `price_versions` |
| `notifications` | `notification_logs` |
| `processed_events` | `consumer_progress` and `processed_events` |
| not in the ERD | `auth_sessions`, `access_grants`, `auth_audit_events`, `mfa_*`, `staff_invitations`, `verification_tokens`, `password_reset_tokens`, `oauth_transactions`, `service_principals`, `service_public_keys`, `merchant_webhook_configs`, `webhook_replays`, `parcel_receipts` |

The report marks the ERD as conceptual and selective, so this is expected growth, but the names differ.

## 4. Architecture rules in CLAUDE.md that the code does not follow

| Rule | What the code does |
|---|---|
| "service -> repository (Prisma)" and "Repository: every module's data access" | There is **no repository layer**. Services take the Prisma `Database` in their constructor and query it directly (about 28 direct `this.db.parcel|merchant|user` calls). Constructor injection is real; the repository pattern is not. |
| "Each module owns its tables. Never import another module's repository... ESLint import rules enforce this" | `eslint.config.mjs` has **no import-boundary rule**. The `parcels` table is read or written directly by `parcels`, `lifecycle`, `realtime`, `dispatch`, `receipts`, `services`, `reports` and `merchants`. |
| Six core modules | Fourteen module folders exist: `assistant`, `auth`, `courier`, `dispatch`, `lifecycle`, `merchants`, `parcels`, `pricing`, `realtime`, `receipts`, `reports`, `services`, `users`, `webhooks` |
| `invalid-transition` problem type | Code uses `illegal_transition` / `ILLEGAL_TRANSITION` (already noted in the test report) |

The design report's pattern table (§8.1) lists Repository. A grader reading the code will not find it.

## Decisions needed

1. **Routes and table names:** update the report (and CLAUDE.md) to the implemented names, or rename the code. Updating the documents is far cheaper and lower risk.
2. **Repository pattern and module boundaries:** either remove the claims from §8.1 and CLAUDE.md, or add an ESLint `no-restricted-imports` rule and accept that several modules currently break it. Do not describe it as enforced while it is not.
3. **Regenerating the PDF:** the report is built by `docs/report/build_report.py`, which needs `reportlab` and `pymupdf`, and imports original pages from `SwiftDrop_Design_Report.pdf`. Fix section 2's stale statements and add an "Implementation status" appendix there, then re-run `verify_report.py` (its default paths still point at a macOS home directory).
4. **Appendix A:** names and registration numbers were supplied on 22 November 2026 and added to `CONTRIBUTIONS.md`, the Word sheet, the design Markdown and `build_report.py`. The PDF in `output/pdf/` still shows the blank table until it is regenerated (decision 3).
