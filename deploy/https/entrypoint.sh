#!/bin/sh
# Picks the Caddyfile for DNS_PROVIDER and checks the settings it needs, so a missing or wrong
# setting stops the container with a message that says which, instead of Caddy's own error
# (without HTTPS_HOST the site block would read as global options).
#   entrypoint.sh            run Caddy
#   entrypoint.sh --which    print the Caddyfile it would use, and exit (tests)
set -eu

fail() {
	echo "immich-plugin-loader-https: $1" >&2
	echo "See https://github.com/LorinMuehlebach/immich-plugins/blob/main/deploy/https/README.md" >&2
	exit 1
}

HTTPS_HOST="${HTTPS_HOST:-}"
DUCKDNS_TOKEN="${DUCKDNS_TOKEN:-}"
CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN:-}"
UPSTREAM="${UPSTREAM:-immich-plugin-loader:80}"
export UPSTREAM

# Without DNS_PROVIDER, the token that is set decides (an https.env from immich-raw's guide has
# only DUCKDNS_TOKEN).
PROVIDER="${DNS_PROVIDER:-}"
if [ -z "$PROVIDER" ]; then
	if [ -n "$DUCKDNS_TOKEN" ] && [ -z "$CLOUDFLARE_API_TOKEN" ]; then PROVIDER=duckdns
	elif [ -n "$CLOUDFLARE_API_TOKEN" ] && [ -z "$DUCKDNS_TOKEN" ]; then PROVIDER=cloudflare
	elif [ -n "$DUCKDNS_TOKEN" ]; then fail "both DUCKDNS_TOKEN and CLOUDFLARE_API_TOKEN are set: set DNS_PROVIDER to duckdns or cloudflare."
	else fail "set DNS_PROVIDER (duckdns or cloudflare) and its token: DUCKDNS_TOKEN or CLOUDFLARE_API_TOKEN."
	fi
fi

[ -n "$HTTPS_HOST" ] || fail "set HTTPS_HOST to the name to get a certificate for, e.g. my-photos.duckdns.org."
case "$HTTPS_HOST" in
	*://* | */* | *:*) fail "HTTPS_HOST is a name only, without https:// or a port or path (got \"$HTTPS_HOST\")." ;;
esac

case "$PROVIDER" in
	duckdns)
		[ -n "$DUCKDNS_TOKEN" ] || fail "DNS_PROVIDER is duckdns: set DUCKDNS_TOKEN (the token shown on duckdns.org)."
		case "$HTTPS_HOST" in
			*.duckdns.org) ;;
			*) fail "with DuckDNS, HTTPS_HOST must end in .duckdns.org (got \"$HTTPS_HOST\")." ;;
		esac
		;;
	cloudflare)
		[ -n "$CLOUDFLARE_API_TOKEN" ] || fail "DNS_PROVIDER is cloudflare: set CLOUDFLARE_API_TOKEN (an API token with Zone → DNS → Edit)."
		;;
	*) fail "DNS_PROVIDER must be duckdns or cloudflare (got \"$PROVIDER\")." ;;
esac

CONFIG="/etc/caddy/Caddyfile.$PROVIDER"
if [ "${1:-}" = "--which" ]; then
	echo "$CONFIG"
	exit 0
fi
echo "immich-plugin-loader-https: $HTTPS_HOST via $PROVIDER, passing to $UPSTREAM"
exec caddy run --config "$CONFIG" --adapter caddyfile
