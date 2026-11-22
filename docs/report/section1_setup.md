# 1. Source code repository and setup

**Repository:** [https://github.com/RoshanMohamad/swiftdrop](https://github.com/RoshanMohamad/swiftdrop) (this report was built from branch `web-redesign`; `main` is the default branch). The repository README contains the full setup guide; the essentials are repeated here.

## 1.1 What is in the repository

| Path | Contents |
|---|---|
| `apps/core-api` | Node.js / Express / TypeScript modular monolith: auth, parcels, pricing, dispatch, merchants, couriers, realtime (Socket.IO), reports |
| `apps/web` | React 18 + Vite + Tailwind single-page app with role-based routes and the courier PWA |
| `apps/outbox-relay` | Polls the transactional outbox and publishes events to RabbitMQ |
| `apps/notification-svc` | Consumes status events; email (Mailpit) and mock SMS |
| `apps/webhook-svc` | HMAC-signed merchant webhooks with retries and a dead-letter queue |
| `apps/ai-assistant` | MCP server with four read-only tools (bonus) |
| `packages/db`, `packages/contracts`, `packages/messaging` | Prisma schema and migrations, shared Zod contracts and OpenAPI, broker topology |
| `deploy/` | nginx gateway, Docker helpers, Helm chart for Kubernetes (bonus) |
| `docs/` | Test reports, demo script, design traceability, report sources |

## 1.2 Prerequisites

- Node.js **24.22.1** (see `.node-version`) and pnpm **11.25.0**
- Docker with Compose (PostgreSQL 16, RabbitMQ, Redis, MinIO and Mailpit run as containers)

## 1.3 Setup (from the repository README)

```
cp -n .env.example .env
pnpm install --frozen-lockfile
pnpm auth:keys:generate
pnpm db:generate
docker compose up -d --wait
pnpm db:migrate
pnpm db:seed
pnpm services:provision --service notification-svc
pnpm services:provision --service webhook-svc
pnpm dev
```

Key generation and service provisioning refuse to overwrite existing keys; run each provisioning command once per local database. `pnpm dev` starts every process including `outbox-relay`; events only flow while the relay runs. The complete system also starts with a single `docker compose up`, with the gateway on `http://localhost`.

## 1.4 Where to look once it is running

| What | Address |
|---|---|
| Web app (Compose gateway) | `http://localhost` |
| Web app (`pnpm dev`) | `http://localhost:5173/auth/login` |
| API readiness (reports the outbox relay) | `/api/ready` |
| OpenAPI documentation | `/api/docs` |
| Email inbox (Mailpit) | `http://localhost:8025` |

## 1.5 Demo accounts

Created by `pnpm db:seed`: `customer@`, `merchant@`, `courier@`, `dispatcher@` and `admin@swiftdrop.test`. The shared **development-only** password is `Local demo passphrase 2026!`. A merchant must be registered and approved by an admin before it can create API credentials. "Login with Google" needs private credentials (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`) in `.env`, and the callback URL registered in Google Cloud; the button stays disabled without them.

## 1.6 Running the tests

```
pnpm test                  # unit tests, all workspaces
pnpm test:integration      # needs Docker: Postgres, RabbitMQ, Redis, MinIO via Testcontainers
pnpm --filter web test:coverage
```

## 1.7 Known setup pitfalls

- **Stale database volume:** a volume created before 14 November can fail migration with `P3009`. On a disposable database run `docker compose down -v` and start again.
- **Seeding:** `pnpm db:seed` only runs against a local database named `swiftdrop`; it refuses any other name or host.
- **Windows line endings:** shell scripts must be checked out with LF (the repository's `.gitattributes` enforces this); CRLF makes the nginx container exit with code 127.
- **Image builds** need access to the npm registry from inside Docker.

Secrets are never committed: `.env.example` holds placeholders only, and CI secret scanning fails the build on a real secret.
