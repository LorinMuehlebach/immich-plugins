# immich-plugin-loader: takes Immich's port, serves each plugin under /<name>/, adds loader.js to
# Immich's pages and passes everything else on to Immich.
# Build from the repository root:
#   docker build -f deploy/host/Dockerfile -t immich-plugin-loader .

FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /src
COPY . .
RUN npm ci --no-audit --no-fund && npm run build

FROM nginx:1.29-alpine
# Node runs the entrypoint (one bundled file, no node_modules); nginx serves.
RUN apk add --no-cache nodejs && rm -f /etc/nginx/conf.d/default.conf
ENV IMMICH_URL=http://immich-server:2283 \
    PLUGINS=""
COPY deploy/host/nginx.conf.template /etc/immich-plugins/nginx.conf.template
COPY deploy/host/proxy.conf /etc/nginx/immich-plugins-proxy.conf
COPY --from=build /src/apps/status/dist/ /usr/share/immich-plugins/
COPY --from=build /src/packages/loader/dist/loader.js /src/packages/loader/dist/immich-plugins.user.js /usr/share/immich-plugins/
COPY --from=build /src/packages/loader/dist/entrypoint.mjs /opt/immich-plugins/entrypoint.mjs
# The generated config must pass `nginx -t` (with an example plugin), with each kind of LANDING.
RUN PLUGINS=example=http://example:80 node /opt/immich-plugins/entrypoint.mjs --check \
 && LANDING=/albums node /opt/immich-plugins/entrypoint.mjs --check \
 && mkdir -p /tmp/landing && echo '<html><head></head></html>' > /tmp/landing/index.html \
 && LANDING=page LOADER_LANDING_DIR=/tmp/landing node /opt/immich-plugins/entrypoint.mjs --check \
 && rm -r /tmp/landing && node /opt/immich-plugins/entrypoint.mjs --check
EXPOSE 80
STOPSIGNAL SIGTERM
ENTRYPOINT ["node", "/opt/immich-plugins/entrypoint.mjs"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -q -O /dev/null http://127.0.0.1/immich-plugins/plugins.json || exit 1
