# ai-assistant (MCP server): multi-stage build. The runtime image holds compiled JS and
# production dependencies only. It has no database access: its tools call the core-api REST API.
# Build context is the repository root:  docker build -f apps/ai-assistant/Dockerfile .
ARG NODE_IMAGE=node:24-alpine

FROM ${NODE_IMAGE} AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
# Optional npm mirror: docker compose build --build-arg NPM_REGISTRY=https://registry.yarnpkg.com
ARG NPM_REGISTRY=https://registry.npmjs.org
ENV COREPACK_NPM_REGISTRY=${NPM_REGISTRY}
RUN echo "registry=${NPM_REGISTRY}" > /root/.npmrc
# Opt-in: skip pnpm 11's release-age and provenance lookups (hundreds of metadata requests) for
# --frozen-lockfile installs on slow networks. The lockfile still pins every version and integrity hash.
#   docker compose build --build-arg PNPM_FAST_INSTALL=true
ARG PNPM_FAST_INSTALL=false
# The frozen install below is the only one wanted: stop `pnpm run`/`deploy` from re-resolving the whole workspace
# (hundreds of registry requests, which time out on slow networks), and tolerate slow registry responses.
ENV pnpm_config_verify_deps_before_run=false pnpm_config_fetch_timeout=300000 pnpm_config_fetch_retries=5
RUN for i in 1 2 3 4 5; do corepack enable && corepack prepare pnpm@11.25.0 --activate && break; [ "$i" = 5 ] && exit 1; sleep 5; done
WORKDIR /app
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    if [ "$PNPM_FAST_INSTALL" = true ]; then export pnpm_config_minimum_release_age=0 pnpm_config_trust_policy=off; fi; \
    pnpm install --frozen-lockfile --filter ai-assistant...
RUN if [ "$PNPM_FAST_INSTALL" = true ]; then export pnpm_config_minimum_release_age=0 pnpm_config_trust_policy=off; fi; pnpm --filter ai-assistant build \
 && pnpm --filter ai-assistant deploy --legacy --prod /out

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production HOST=0.0.0.0
WORKDIR /app/apps/ai-assistant
COPY --from=build /out ./
USER node
EXPOSE 5000
CMD ["node", "dist/server.js"]
