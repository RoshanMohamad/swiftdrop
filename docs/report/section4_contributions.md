# 4. Contribution sheet

Each member owns one vertical slice (database, contracts, backend, frontend and tests). Review pairs check each other's integration seam: M01 with M02, M03 with M04, M05 with M06, M07 with M10, M08 with M09.

| ID | Member | Reg. no. | Responsibility | Main code |
|---|---|---|---|---|
| M01 | Umair | 235113U | **Identity and access:** registration and login, JWT with rotating refresh tokens, Google sign-in (PKCE), role-based access, user administration | `modules/auth`, `users`; `features/auth` |
| M02 | Abdhullah | 234001R | **Merchant platform:** registration with admin approval, API clients, OAuth2 client credentials, merchant order API, webhook settings, merchant dashboard | `modules/merchants`; `features/merchant` |
| M03 | Umar Ali | 235006U | **Pricing, zones, reports:** versioned pricing with the Strategy pattern, 15-minute quotes, daily reports and CSV export, admin screens, AI delivery assistant | `modules/pricing`, `reports`; `apps/ai-assistant` |
| M04 | Ahamed MSN | 235005P | **Customer booking:** parcel creation from a quote with idempotency, parcel list and timeline, PDF receipts, booking wizard | `modules/parcels`, `receipts`; `features/parcels` |
| M05 | Shazan | 234195L | **Parcel lifecycle:** single state-machine table, status history, optimistic locking, cancellation, re-attempts, public tracking page | `modules/lifecycle`; `features/tracking` |
| M06 | Noora | 234147T | **Dispatch:** unassigned queue, safe assign and reassign with row locks, courier workload, dispatcher console | `modules/dispatch`; `features/dispatcher` |
| M07 | Muzny | 234133X | **Courier app:** assigned jobs, delivered (proof) and failed (reason) updates, offline queue, installable PWA | `modules/courier`; `features/courier` |
| M08 | Roshan | 234183A | **Eventing and webhooks:** outbox relay, RabbitMQ topology and dead-letter queues, signed webhook delivery with retries, admin replay | `apps/outbox-relay`, `webhook-svc`, `packages/messaging` |
| M09 | Akeel | 234012C | **Notifications and real-time:** notification worker (email, mock SMS, de-duplication), Socket.IO gateway with public and private rooms | `apps/notification-svc`, `modules/realtime` |
| M10 | Chamoth | 235022N | **Platform and web foundation:** app shell and role guards, error format, logging, pagination, OpenAPI and typed client, accessibility checks | `core-api/src/shared`; `web/src/shared` |
