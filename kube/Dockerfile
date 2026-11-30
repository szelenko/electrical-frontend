# syntax=docker/dockerfile:1
# Build context is the frontend/ root:  docker build -f kube/Dockerfile --target dev .

# ---------- dev: Vite dev server, code and node_modules live in the host mount (hostPath) ----------
FROM node:24-bookworm-slim AS dev

ARG APP_UID=1000
ARG APP_GID=1000

# The node image already ships user/group `node` with uid/gid 1000: reuse it and only
# re-number it when the requested ids differ, so hostPath files keep the host owner.
RUN apt-get update \
 && apt-get install -y --no-install-recommends make \
 && rm -rf /var/lib/apt/lists/* \
 && groupmod -g ${APP_GID} node \
 && usermod -u ${APP_UID} -g ${APP_GID} node \
 && mkdir -p /var/www/app \
 && chown -R ${APP_UID}:${APP_GID} /home/node /var/www/app

WORKDIR /var/www/app

USER node

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# ---------- build: static bundle ----------
FROM node:24-bookworm-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# Public build-time config only (VITE_*); pass with --build-arg VITE_API_URL=...
ARG VITE_API_URL
# Short git commit of the build, passed with --build-arg APP_COMMIT=... (read by the build, not a secret)
ARG APP_COMMIT=
ENV APP_COMMIT=$APP_COMMIT
RUN npm run build

# ---------- docs: in-app user guide (MkDocs Material) built to /site, only docs/ is copied ----------
FROM python:3.13-slim@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7 AS docs

ENV PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONDONTWRITEBYTECODE=1

RUN useradd --system --uid 10001 --no-create-home docs \
 && mkdir /site \
 && chown docs:docs /site

WORKDIR /app

# Requirements first, so the dependency layer is cached until the lock file changes
COPY docs/requirements.lock docs/requirements.lock
RUN pip install --no-cache-dir --no-deps --require-hashes --root-user-action=ignore -r docs/requirements.lock

COPY --chown=docs:docs docs/ docs/

USER docs

# Source maps are not needed in the served site
RUN python -m mkdocs build --strict -f docs/mkdocs.yml -d /site \
 && find /site -name '*.map' -delete

# ---------- docs-site: only the built help, for `--output type=local,dest=public/help` (dev server) ----------
FROM scratch AS docs-site

COPY --from=docs /site /

# ---------- prod: dist/ and /help/ served by unprivileged nginx (non-root, port 8080) ----------
FROM nginxinc/nginx-unprivileged:1.30-alpine AS prod

COPY kube/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY --from=docs /site /usr/share/nginx/html/help

EXPOSE 8080
