# 1. Source code repository and setup

**Repository:** [https://github.com/RoshanMohamad/swiftdrop](https://github.com/RoshanMohamad/swiftdrop)

The system is a Node.js / TypeScript modular monolith (`apps/core-api`), a React web app and courier PWA (`apps/web`), and three worker services (`outbox-relay`, `notification-svc`, `webhook-svc`) with an optional AI delivery assistant (`ai-assistant`). Shared code is in `packages/` (database schema, contracts, messaging) and deployment files are in `deploy/` (nginx, Helm chart). The repository README has the full guide; the essentials follow.

## 1.1 Prerequisites

Node.js 24.22.1, pnpm 11.25.0, and Docker with Compose (PostgreSQL, RabbitMQ, Redis, MinIO and Mailpit run as containers).

## 1.2 Setup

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

`pnpm dev` starts every process, including the outbox relay (events only flow while it runs). The whole system also starts with a single `docker compose up`.

## 1.3 Running it

| What | Address |
|---|---|
| Web app (Compose) / (`pnpm dev`) | `http://localhost` / `http://localhost:5173` |
| API readiness and OpenAPI docs | `/api/ready`, `/api/docs` |
| Email inbox (Mailpit) | `http://localhost:8025` |

Demo accounts created by `pnpm db:seed`: `customer@`, `merchant@`, `courier@`, `dispatcher@`, `admin@swiftdrop.test`, all with the development-only password `Local demo passphrase 2026!`. A merchant must register and be approved by an admin before it can create API credentials. Google sign-in needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_CALLBACK_URL` in `.env`; without them the button is disabled. Secrets are never committed (`.env.example` holds placeholders only).

## 1.4 Tests and common problems

`pnpm test` runs the unit tests; `pnpm test:integration` runs the integration tests (needs Docker). If migration fails with `P3009` on an old database volume, run `docker compose down -v` on a disposable database and start again. On Windows, shell scripts must keep LF line endings (enforced by `.gitattributes`).
