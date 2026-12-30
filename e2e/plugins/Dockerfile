# Test-only: builds immich-raw or immich-video from a `git archive` of their branch (build context
# "plugin") with this checkout's kit (context "kit") where their `file:` dependency points
# (/src/packages/x/../../../immich-plugins/packages/kit). Until kit 0.1 is on npm the plugins'
# own Dockerfiles can't build. Same stages as their deploy/Dockerfile otherwise.
FROM node:22-alpine AS build
COPY --from=kit . /immich-plugins/packages/kit
COPY --from=plugin . /src
WORKDIR /src
RUN npm ci --no-audit --no-fund && npm run build

FROM nginx:1.29-alpine
ARG NAME
# The variables immich-raw's template uses (immich-video's uses IMMICH_URL only), as in its
# deploy/Dockerfile.
ENV IMMICH_URL=http://immich-server:2283 \
    CULLER_URL=http://immich-culler:8080 \
    HEIC_DECODER=device \
    LIBHEIF_URL= \
    NGINX_ENVSUBST_FILTER=IMMICH_URL|CULLER_URL|HEIC_DECODER|LIBHEIF_URL
COPY --from=plugin deploy/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /src/apps/editor/dist /usr/share/nginx/html/${NAME}
