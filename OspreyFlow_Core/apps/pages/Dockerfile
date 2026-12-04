# apps/pages — the Glass's server-rendered pages: a Node service (ADR-152 decision 1).
#
# Unlike apps/workspace this does run a long-lived Node process of its own: it holds the person's
# session on the server and renders each page complete before sending it. Express, express-session,
# Nunjucks and helmet; no React, and nothing fetched from another address (ADR-152 decision 3).
#
# Three stages, on the Node version the workspace image's builder pins: one compiles the TypeScript and builds the
# browser assets (esbuild, a build-time package only), one installs only what the service needs at run time, and the
# last carries the compiled service, its templates and its built assets, and the run-time packages, and nothing else. The build context is `OspreyFlow_Core` (`-f apps/pages/Dockerfile .`), as for the
# workspace.
#
# The session cookie's signing secret (`OSPREY_PAGES_SESSION_SECRET`, at least 32 characters) is a
# run-time setting, never an `ENV` or a build argument here: the service refuses to start without it.
#
# Not yet in the renderer's images list or the compose output (a later slice wires it behind the front
# proxy), so nothing builds this image in CI yet.

FROM node:22-slim AS builder

WORKDIR /app

# The npm workspace root and every workspace's manifest: `npm ci` checks the lockfile against all of
# them, and this layer caches across source-only changes.
COPY package.json package-lock.json ./
COPY apps/pages/package.json ./apps/pages/
COPY packages/glass-shared/package.json ./packages/glass-shared/
RUN npm ci --workspace apps/pages

# What the build reads beyond the service's own folder (scripts/assets.mjs): the design package (the stylesheet, and the font
# list that says which faces the Default tree serves), the shared package's source (a page's module may import it: its
# `exports` name `src/index.ts`, which esbuild reads as it is) and the generated schema types the shared package's clients
# import. Nothing else of the checkout is copied: the workspace's source, the Conduit and the harness are not here.
COPY packages/design ./packages/design
COPY packages/glass-shared/src ./packages/glass-shared/src
COPY packages/schemas/generated ./packages/schemas/generated
# The GOV.UK theme (slice SA1; 0.7.5, F4): the sign-in page's assets, the stylesheet rules they use (govukCss.mjs) and the
# design-system pack (its frame, its components and its build step).
COPY packages/themes ./packages/themes
COPY apps/pages ./apps/pages
# The GOV.UK identity (slice GF2; ADR-152 decision 14, invariant I9; the owner's O-F2 (a), PL7c's rule for the workspace applied
# here): the crown, the GOV.UK logotype and GDS Transport are written into `dist/govuk-identity` only when the deployment's switch
# is on (`harness/render.py` passes `--build-arg OSPREY_GOVUK_IDENTITY=1` then, and tags the image `-govuk`). Empty by default:
# a default image holds none of them.
ARG OSPREY_GOVUK_IDENTITY=
ENV OSPREY_GOVUK_IDENTITY=${OSPREY_GOVUK_IDENTITY}
RUN npm run build --workspace apps/pages

FROM node:22-slim AS runtime-deps

WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/pages/package.json ./apps/pages/
COPY packages/glass-shared/package.json ./packages/glass-shared/
# `govuk-frontend` is a build-time package of this service and not installed here; its fonts and images are removed besides, in
# case another workspace's manifest brings the package in, so the run-time `node_modules` never holds the face or the crown (GF2).
RUN npm ci --omit=dev --workspace apps/pages && npm cache clean --force \
    && rm -rf node_modules/govuk-frontend/dist/govuk/assets

# Debian's CA bundle, read by the run-time stage's apt over HTTPS and never copied into it (lane APT).
FROM python:3.12-slim AS debian-trust

FROM node:22-slim

# The day's stamp (`harness/upgrade_stamp.py`): every build passes today's date, so this upgrade's
# layer is made again each day and a builder's cached copy cannot keep the distribution's old fixes.
ARG OSPREY_UPGRADE_STAMP=
# Debian over HTTPS, and a failed fetch is an error (release gate B3b, 4 December 2026): `apt-get
# update` only warns when it cannot reach an index, so on a builder that refuses outbound HTTP every
# upgrade below ran on the image's old lists and upgraded nothing, in silence. node:22-slim carries no CA bundle,
# so this step reads Debian's (`debian-trust`) through a bind mount, and none is left in the image.
RUN --mount=type=bind,from=debian-trust,source=/etc/ssl/certs/ca-certificates.crt,target=/etc/ssl/certs/ca-certificates.crt \
    echo "distribution fixes as of ${OSPREY_UPGRADE_STAMP:-an unstamped build}" \
    && sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
    && apt-get update --error-on=any && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*

# No npm at run time: the service and its health check run `node` alone, and the base image's npm (with
# npx and corepack) carried every HIGH and CRITICAL advisory the image's first scan found, in npm's own
# packages (CI run 46920687213). `test_pages_image_ships_no_npm.py` holds this stage to it.
RUN rm -rf \
      /usr/local/lib/node_modules/npm \
      /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm \
      /usr/local/bin/npx \
      /usr/local/bin/corepack

ENV NODE_ENV=production
WORKDIR /app
COPY --from=runtime-deps --chown=10001:10001 /app/node_modules ./node_modules
COPY --from=builder --chown=10001:10001 /app/apps/pages/dist ./apps/pages/dist
COPY --chown=10001:10001 apps/pages/package.json ./apps/pages/package.json

# ADR-148 decision 3: one numeric non-root user for all our images, so a platform that refuses a
# named user (`runAsNonRoot` cannot check a name) runs it as it is.
USER 10001:10001
# 8090: the Conduit is 8000, the workspace 8080, the identity-provider tests 8081 and 8082.
EXPOSE 8090

# The health route answers with no session and no call to Valkey or the Conduit.
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:8090/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", "apps/pages/dist/server/main.js"]
