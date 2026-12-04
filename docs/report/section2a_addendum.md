# 2A. Addendum: implementation status and deviations

The design in Section 2 was written on 29 October 2026, before implementation, and describes a proposed system. The system has since been built, and its core decisions (modular monolith, transactional outbox with RabbitMQ, the parcel state machine, strategy-based pricing and the token model) were implemented as described. This addendum lists where the built system differs. **Where the report body and this addendum disagree, this addendum describes the implemented system.**

## 2A.1 Statements that have been overtaken

- **Testing is implemented.** Section 1.5 and Table 13 call tests "planned". Unit and integration tests now exist in every workspace and run against real PostgreSQL, RabbitMQ and MinIO (see Section 3).
- **OpenAPI is implemented.** Section 10.1 calls OpenAPI generation and `/api/docs` "planned". The OpenAPI 3 document (74 operations) is generated from the Zod schemas and served at `/api/docs`.
- **Identifiers.** The example event in Section 6.3 and the ERD use illustrative or integer identifiers (`m_1042`, `p_1042`, `int merchant_id`). Merchant and parcel identifiers are UUID strings, `merchantId` in events and webhooks is the merchant's UUID, and user identifiers are integers.
- **Contribution sheet.** Appendix A of the standalone design PDF has blank name columns; in this report it is completed.

## 2A.2 REST routes (Table 12)

| Design report | Implemented |
|---|---|
| `GET /courier/parcels?date=today` | `GET /courier/jobs` |
| `PATCH /courier/parcels/{id}/status` | `PATCH /courier/jobs/{id}/status` |
| `POST /courier/parcels/{id}/proof` | `POST /courier/jobs/{id}/proof` |
| `GET /admin/parcels?status=CREATED&assigned=false` | `GET /dispatch/parcels?state=unassigned` |
| `POST /admin/parcels/{id}/assignment` | `POST /dispatch/parcels/{id}/assign` |
| `GET /admin/couriers/workload` | `GET /dispatch/couriers` |
| `PATCH /admin/parcels/{id}/status` | `PATCH /parcels/{id}/status` |
| `POST /admin/parcels/{id}/reattempt` | no separate route; a re-attempt is a status change from FAILED |
| `PATCH /admin/merchants/{id}` | `PATCH /admin/merchants/{id}/review` |
| `POST/PATCH /admin/users`, `/admin/couriers` | `POST /admin/users`, `PATCH /admin/users/{id}/status`, `PATCH /dispatch/couriers/{id}` |
| `CRUD /admin/pricing-rules` | `GET`, `POST /admin/pricing` (versions are added, never edited, so old receipts keep their price) |

All paths are under `/api/v1` except `/oauth/token`. The other routes in Table 12 (auth, quotes, parcels, tracking, merchant orders and webhook settings, zones, reports, webhook replay) match. The API also has routes the report does not list: multi-factor authentication, session management, password reset, API client management and the assistant endpoint.

## 2A.3 Table names (Figure 5, Table 6)

| Design report | Implemented |
|---|---|
| `parcel_status_history` | `parcel_history` |
| `couriers` | `courier_profiles` (with `parcel_assignments`) |
| `api_clients` | `merchant_api_clients` |
| `pricing_rules` | `price_versions` |
| `notifications` | `notification_logs` |
| `processed_events` | `consumer_progress`, `processed_events` |

Figure 5 is a conceptual, selective model; the implemented schema also has authentication and operations tables (sessions, multi-factor, invitations, service keys, receipts). Fees are stored as integer cents and pricing is versioned, as specified.

## 2A.4 Architecture notes

| Report statement | Built system |
|---|---|
| Section 8.1 lists the Repository pattern | There is no separate repository layer. Each service receives the Prisma client through its constructor (so it can be tested with fakes) and queries it directly. |
| Each module owns its tables and boundaries are enforced | Enforced by lint: a module may import another only through its `index` or `service`, and a module may query only the tables it owns. Ten existing files that read another module's tables (for example dispatch, reports and receipts reading parcels) are listed as known exceptions, and any new cross-module table access fails the build. |
| Six core modules | Fourteen module folders, separating work the report grouped under six (for example `lifecycle` for status changes and `receipts` for PDF receipts). |
| Problem type `invalid-transition` | `illegal_transition` with HTTP 409. |
| Route groups per client (`/customer`, `/admin` and so on) | Grouped by function: `/dispatch`, `/courier/jobs`, `/merchant/*`, `/admin/*` and shared `/parcels` routes with role checks. |
