# Single-VPS deployment (Ubuntu 24.04)

This Compose configuration is for a **single VPS**, not a highly available production
cluster. A server outage stops the app. Arrange encrypted off-server backups and test
restoring them before using real customer data. The hosted Helm chart is a separate,
not-yet-installed Kubernetes option.

## 1. DNS and firewall

Create a free hostname with a DNS provider such as DuckDNS and point its A record to
the VPS public IP. For example, `swiftdrop.duckdns.org`. Confirm it resolves correctly
before requesting a TLS certificate.

Create a second A record for the MinIO download hostname (for example,
`minio.swiftdrop.duckdns.org`) pointing to the same VPS. Set
`SD_MINIO_PUBLIC_ENDPOINT` to that hostname with `https://`. The Caddy example routes
that hostname to MinIO's loopback-only API port; do not expose MinIO ports or its
console directly to the internet.

In the VPS provider firewall, allow SSH only from your own IP and allow inbound TCP
ports 80 and 443. Do not open the database, Redis, RabbitMQ, MinIO, or internal API
ports. The Compose file binds its host-published service ports to loopback.

## 2. Install prerequisites

Install Docker Engine with the Compose plugin and Caddy using their official Ubuntu
installation instructions ([Docker](https://docs.docker.com/engine/install/ubuntu/),
[Caddy](https://caddyserver.com/docs/install#debian-ubuntu-raspbian)). Keep Ubuntu and
the packages patched. Caddy must own host ports 80 and 443; Compose's Nginx gateway
listens only on `127.0.0.1:8080`.

## 3. Prepare deployment settings and secrets

Clone the repository on the VPS, then create a private production environment file:

```sh
cp .env.production.example .env.production
chmod 600 .env.production
```

Edit `.env.production`:

- Set `SD_APP_ORIGIN` to the exact HTTPS origin. Only set `SD_GOOGLE_CALLBACK_URL`
  when Google client ID and secret are configured; it must be
  `https://<your-hostname>/api/v1/auth/google/callback`.
- Set `SD_MINIO_PUBLIC_ENDPOINT` to the public HTTPS MinIO hostname configured in
  Caddy. Keep `MINIO_ENDPOINT` internal (`http://minio:9000`); the API signs browser
  download links for the public hostname while using the internal endpoint for storage.
- Replace every `CHANGE_ME` value. Generate distinct URL-safe passwords with
  `openssl rand -hex 32`; do not reuse values. The database, RabbitMQ, Redis, and
  MinIO credentials must agree with the Compose configuration.
- Set `EMAIL_FROM` to a sender address authorized by your email provider.
- This sender is used by both authentication emails (verification, password reset,
  staff invitations) and notification emails.
- Set `SD_AUTH_SECRETS_DIR` to an absolute directory on the VPS.

`SD_AUTH_SECRETS_DIR` must contain `private.pem`, `public-keys.json`, `csrf.key`,
`rate-limit.key`, `oauth.key`, and `mfa.key`. Generate a **separate production key
set**, never reuse local-development keys. The existing generator refuses to overwrite
keys, so run it from an isolated clean checkout or a temporary copy with
`NODE_ENV=development AUTH_KEY_ID=production-1 node scripts/auth-keys.mjs`, then
securely transfer its `.local/auth` files to the VPS directory. The generated
public-key ID must match `SD_AUTH_KEY_ID`. On the VPS, set the directory owner to UID
1000, restrict directory access, and set each file to mode 600 so the container's
`node` user can read them and other users cannot. For example:

```sh
sudo chown -R 1000:1000 /opt/swiftdrop/secrets/auth
sudo chmod 700 /opt/swiftdrop/secrets/auth
sudo chmod 600 /opt/swiftdrop/secrets/auth/*
```

Do not commit `.env.production` or the auth files. The repository ignores both.

## 4. Configure HTTPS

Copy [Caddyfile.example](Caddyfile.example) to `/etc/caddy/Caddyfile`. Replace the app
hostname with the host from `SD_APP_ORIGIN`, and replace the MinIO hostname with the
host from `SD_MINIO_PUBLIC_ENDPOINT`. Enable/reload Caddy after both DNS records point
to the VPS and ports 80/443 are reachable. Caddy obtains and renews both HTTPS
certificates automatically. Both upstream connections stay on loopback.

## 5. Start the stack

From the repository root on the VPS:

```sh
docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml config --quiet
docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml up --build -d --wait
```

## 6. Automatic deployments

Pushes to `main` are deployed automatically after the `verify` and `secrets` GitHub
Actions jobs pass. Configure these repository secrets and variables:

| GitHub setting | Purpose |
|---|---|
| Secret `VPS_HOST` | VPS IP address or hostname |
| Secret `VPS_USER` | SSH deployment account |
| Secret `VPS_SSH_KEY` | Private SSH key for the deployment account |
| Secret `VPS_SSH_KNOWN_HOSTS` | Output of `ssh-keyscan -H <VPS_HOST>` |
| Variable `VPS_DEPLOY_PATH` | Repository path on the VPS; defaults to `/opt/swiftdrop` |
| Variable `VPS_SSH_PORT` | SSH port; defaults to `22` |

The deployment account must be able to run Docker Compose and read
`.env.production`. Restrict the account further if possible. The server checkout must
live at the configured deployment path and have the `main` branch available.

The deployment script [deploy.sh](deploy.sh) fetches `origin/main`, performs a
fast-forward-only update, rebuilds and restarts the Compose stack, and checks the
production readiness endpoint.

For Gmail SMTP, enable 2-Step Verification and create an app password. Set
`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_SECURE=false`, `SMTP_USER` to
the Gmail address, and `SMTP_PASS` to the app password (remove the display spaces).
Set `EMAIL_FROM` to that Gmail account or another sender authorized by the
provider. Port 587 uses STARTTLS. Keep the app password only in the private
`.env.production`; never put it in GitHub variables, workflow files, or source code.

The production override switches services to production mode, requires dedicated
credentials, enables secure cookies, protects Redis, persists RabbitMQ, checks that
auth files exist, and prevents the demo seed from running in production. Keep the
Docker volumes and auth directory persistent. Back up PostgreSQL, MinIO, RabbitMQ,
service signing keys, and auth keys to a separate protected location.

Check `https://<your-hostname>/api/ready`. Do not use the demo seed or demo accounts.
Create the first administrator interactively inside the running API container:

```sh
docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml exec -it core-api node dist/admin-create.js
```

The command prompts for the new administrator's details and does not print the
password. Require MFA for staff, secure the admin recovery process, and verify SMTP
delivery, database backups, and restore before inviting real users.

## Important limitations

- One VPS is a single point of failure; local Docker volumes alone are not backups.
- Mailpit remains an internal Compose dependency but production mail is sent through
  the configured SMTP relay.
- Google sign-in is optional; if enabled, add the HTTPS callback URL to the Google
  OAuth client's authorized redirect URIs.
- This deployment has not been installed or load-tested on a production VPS. Start
  with staging and review provider delivery, incident recovery, monitoring, and
  resource capacity before accepting real traffic.
