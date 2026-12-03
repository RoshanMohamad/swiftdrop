#!/usr/bin/env bash

set -Eeuo pipefail

COMPOSE_ARGS=(--env-file .env.production -f compose.yaml -f compose.production.yaml)

if [[ ! -f .env.production ]]; then
  echo "Missing .env.production in the VPS deployment directory" >&2
  exit 1
fi

git fetch --prune origin
git checkout main
git pull --ff-only origin main

docker compose "${COMPOSE_ARGS[@]}" config --quiet
docker compose "${COMPOSE_ARGS[@]}" up --build -d --wait

HTTP_PORT=$(sed -n 's/^SD_HTTP_PORT=//p' .env.production | tail -n 1)
HTTP_PORT=${HTTP_PORT:-8080}
curl --fail --show-error --silent --max-time 30 "http://127.0.0.1:${HTTP_PORT}/api/ready"
