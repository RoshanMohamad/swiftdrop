# 2A. Addendum: implementation status and deviations

The design documentation in Section 2 was written and reconciled on 29 October 2026, before implementation began, and it describes a proposed design. The system has since been built. This addendum records where the built system differs from the report so that the two can be read together. **Where the report body and this addendum disagree, this addendum describes the implemented system.** The core design decisions (modular monolith, transactional outbox with RabbitMQ, the parcel state machine, strategy-based pricing and the token model) were implemented as described.

## 2A.1 Requirement coverage

| Assignment requirement | Design report | Implementation | Evidence |
|---|---|---|---|
| Use case diagrams (customer, merchant, courier, dispatcher) | Figures 1-4 | n/a | Design only |
| ER diagram | Figure 5 (conceptual), Table 6 | `packages/db/prisma/schema.prisma`, 30 models (names differ, see 2A.4) | Design only |
| Architecture with justification and layers | Figures 6-7, section 5 | `apps/core-api` modular monolith, four worker or service apps, `apps/web` | Test report, Section 3 |
| Integration design (publish/subscribe, broker) | Figure 8, section 6 | `apps/outbox-relay`, RabbitMQ topology in `packages/messaging`, `apps/webhook-svc`, `apps/notification-svc` | Event-flow tests in Section 3 |
| Sequence diagrams (create delivery, merchant order, courier update, OAuth login) | Figures 9-12 | Parcels, merchants, courier and auth modules | Live end-to-end run in Section 3 |
| Design patterns note | Section 8 | Strategy (`pricing/strategy.ts`: Standard, Express, MerchantContract, plus a factory). State (`PARCEL_TRANSITIONS` in `packages/contracts/src/lifecycle.ts`). Transactional outbox. Adapter (`notification-svc/src/senders.ts`). Constructor injection. Repository: see 2A.5 | Pricing contract and lifecycle tests |
| Customer: signup, login, Google OAuth | Sections 3.1, 7.4 | `modules/auth`, `web/features/auth` | Google redirect verified with PKCE, state and nonce; a full consent round trip depends on Google Cloud configuration |
| Customer: booking, fee estimate, live tracking, history, receipt, public tracking | Sections 3.1, 7.1 | `parcels`, `pricing`, `realtime`, `receipts`, `/track/:trackingNo` | Browser run: Colombo to Kandy, 2 kg quoted LKR 570.00, booked and tracked live to Delivered |
| Merchant: registration with approval, API credentials, webhooks, dashboard | Sections 3.2, 7.2, 7.7 | `merchants`, `webhooks`, `webhook-svc`, `web/features/merchant` | Approval gate, scope check and signed webhook in Section 3 |
| Courier: assigned jobs, status updates with proof, failed deliveries | Section 3.3 | `courier`, `web/features/courier` (PWA with offline queue) | Browser run of the courier job list and a status update |
| Dispatcher and admin: queue, workloads, users, merchants, zones, pricing, reports | Sections 3.4, 7.6 | `dispatch`, `users`, `reports`, dispatcher and admin screens | Browser run of each screen |
| Real-time, RBAC, JWT, OAuth, broker, notifications, containers, secure data | Sections 5, 6, 9 | Modules above and `compose.yaml` | 530 core-api tests, 92.76% line coverage |
| Unit and integration tests, authorization tests, coverage | Section 11 | Test suites in every workspace | Section 3 |
| Bonus: Kubernetes | Section 12.1 | Helm chart in `deploy/helm/swiftdrop` (Deployments, StatefulSets, ConfigMap, Secret, Ingress, HPA) | Chart provided; deployment to a live cluster is not recorded |
| Bonus: AI assistant (MCP) | Section 12.2, Figure 16 | `apps/ai-assistant` with four read-only tools | HTTP and tool tests |

## 2A.2 Statements in the report that have been overtaken

- **Testing is implemented, not planned.** Section 1.5 and Table 13 ("Planned test levels") describe tests as planned. Unit and integration tests now exist in every workspace and run against real PostgreSQL, RabbitMQ and MinIO through Testcontainers. Results and line coverage are in Section 3.
- **OpenAPI is implemented.** Section 10.1 says OpenAPI generation from Zod and `/api/docs` are planned. The OpenAPI 3 document (`packages/contracts/openapi.json`, 74 operations) is generated from the Zod schemas and served at `/api/docs`.
- **Contribution sheet.** Appendix A of the standalone design PDF has blank name and registration columns. In this combined report that page has been replaced with the completed table (names and registration numbers).
- **Delivery status.** The report describes a proposed platform. The platform described has been implemented, including the optional AI assistant and the Helm chart.

## 2A.3 REST routes: report Table 12 versus the implemented API

| Design report | Implemented |
|---|---|
| `GET /api/v1/courier/parcels?date=today` | `GET /api/v1/courier/jobs` |
| `PATCH /api/v1/courier/parcels/{id}/status` | `PATCH /api/v1/courier/jobs/{id}/status` |
| `POST /api/v1/courier/parcels/{id}/proof` | `POST /api/v1/courier/jobs/{id}/proof` |
| `GET /api/v1/admin/parcels?status=CREATED&assigned=false` | `GET /api/v1/dispatch/parcels?state=unassigned` |
| `POST /api/v1/admin/parcels/{id}/assignment` | `POST /api/v1/dispatch/parcels/{id}/assign` |
| `GET /api/v1/admin/couriers/workload` | `GET /api/v1/dispatch/couriers` |
| `PATCH /api/v1/admin/parcels/{id}/status` | `PATCH /api/v1/parcels/{id}/status` |
| `POST /api/v1/admin/parcels/{id}/reattempt` | No separate route: a re-attempt is a status change from FAILED |
| `PATCH /api/v1/admin/merchants/{id}` | `PATCH /api/v1/admin/merchants/{id}/review` |
| `POST/PATCH /api/v1/admin/users` | `POST /api/v1/admin/users` and `PATCH /api/v1/admin/users/{id}/status` |
| `POST/PATCH /api/v1/admin/couriers` | `PATCH /api/v1/dispatch/couriers/{courierId}`; courier invitations go through `/api/v1/admin/users` |
| `CRUD /api/v1/admin/pricing-rules` | `GET` and `POST /api/v1/admin/pricing` (new versions are added, never edited, which preserves old receipt prices) |
| Not listed | `/auth/mfa/*`, `/auth/sessions`, `/auth/reauthenticate`, `/auth/change-password`, `/auth/reset-password`, `/merchant/clients*`, `/merchant/webhook*`, `/assistant/chat`, and the internal `/internal/v1/notifications/events/{eventId}` |

These routes match the report: `/auth/register`, `/auth/login`, `/auth/refresh`, `/quotes`, `/parcels`, `/parcels/{id}`, `/parcels/{id}/receipt`, `/parcels/{id}/cancel`, `/track/{trackingNumber}`, `/oauth/token`, `/merchant/register`, `/merchant/webhook`, `/merchant/orders`, `/admin/zones`, `/admin/reports/daily` and `/admin/webhook-deliveries/{id}/replay`. Everything is under `/api/v1` except `/oauth/token` and the internal worker route. The dispatcher's operations live under `/dispatch` and not under an `/admin` prefix.

## 2A.4 Table and entity names

| Report | Implemented table |
|---|---|
| `parcel_status_history` | `parcel_history` |
| `couriers` | `courier_profiles`, with `parcel_assignments` and `courier_operations` |
| `api_clients` | `merchant_api_clients` |
| `pricing_rules` | `price_versions` |
| `notifications` | `notification_logs` |
| `processed_events` | `consumer_progress` and `processed_events` |
| Not in the ERD | `auth_sessions`, `access_grants`, `auth_audit_events`, `mfa_*`, `staff_invitations`, `verification_tokens`, `password_reset_tokens`, `oauth_transactions`, `service_principals`, `service_public_keys`, `merchant_webhook_configs`, `webhook_replays`, `parcel_receipts` |

The report presents Figure 5 as a conceptual and selective model, so the additional authentication and operations tables are expected growth. Fees are stored as integer cents and pricing is versioned, as the report specifies.

## 2A.5 Architecture notes

| Report statement | Built system |
|---|---|
| Section 8.1 lists the Repository pattern for data access | There is no separate repository layer. Each module's service receives the Prisma database client through its constructor and queries it directly. Constructor injection is used throughout, so services can be tested with fakes, but data access is not wrapped in repository classes. |
| Each module owns its tables, and module boundaries are enforced | Module ownership is a convention, not a lint rule: the ESLint configuration has no import-boundary rule. Several modules (parcels, lifecycle, realtime, dispatch, receipts, services, reports and merchants) read or write the parcels table directly rather than going through the parcels module's service. |
| Six core modules | Fourteen module folders: `assistant`, `auth`, `courier`, `dispatch`, `lifecycle`, `merchants`, `parcels`, `pricing`, `realtime`, `receipts`, `reports`, `services`, `users` and `webhooks`. The additional folders separate work the report grouped under its six, such as status transitions (`lifecycle`) and PDF receipts (`receipts`). |
| Invalid transitions return the `invalid-transition` problem type | The code returns problem type `illegal_transition` with code `ILLEGAL_TRANSITION` and HTTP 409. |
| Route groups per client (`/customer`, `/merchant`, `/courier`, `/admin`) | The API is grouped by function: `/dispatch` for dispatcher work, `/courier/jobs`, `/merchant/*`, `/admin/*`, and shared `/parcels` routes with role checks. There is no `/customer` prefix. |
