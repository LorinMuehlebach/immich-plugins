# immich-plugin-loader-https: HTTPS in front of the loader on a home network. Caddy with the
# DuckDNS and Cloudflare DNS plugins, so Let's Encrypt can certify a name that points at the
# server's LAN address. See README.md. Build:
#   docker build -t immich-plugin-loader-https deploy/https

# The stock Caddy image has no DNS plugins; xcaddy builds one with both added.
FROM caddy:2.11.9-builder AS build
RUN xcaddy build \
      --with github.com/caddy-dns/duckdns@v0.5.0 \
      --with github.com/caddy-dns/cloudflare@v0.2.4

FROM caddy:2.11.9
COPY --from=build /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile.duckdns Caddyfile.cloudflare /etc/caddy/
COPY entrypoint.sh /usr/local/bin/immich-plugins-https
# Both configs must load (with made-up settings; validate contacts no one).
RUN for p in duckdns cloudflare; do \
      HTTPS_HOST=example.duckdns.org UPSTREAM=loader:80 \
      DUCKDNS_TOKEN=00000000-0000-0000-0000-000000000000 CLOUDFLARE_API_TOKEN=0000000000000000000000000000000000000000 \
      caddy validate --config /etc/caddy/Caddyfile.$p --adapter caddyfile || exit 1; \
    done
ENV UPSTREAM=immich-plugin-loader:80
ENTRYPOINT ["/usr/local/bin/immich-plugins-https"]
CMD []
