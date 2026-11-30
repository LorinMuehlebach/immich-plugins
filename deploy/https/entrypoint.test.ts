// The HTTPS container's entrypoint: which Caddyfile it picks and what it says when a setting is
// missing. Runs the real script with `--which` (prints the Caddyfile instead of starting Caddy).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('./entrypoint.sh', import.meta.url));
const TOKEN = '00000000-0000-0000-0000-000000000000';

function run(env: Record<string, string>) {
  const r = spawnSync('sh', [SCRIPT, '--which'], { env: { PATH: process.env.PATH ?? '/usr/bin:/bin', ...env }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr };
}

describe('HTTPS entrypoint', () => {
  it('picks the provider from DNS_PROVIDER', () => {
    expect(run({ DNS_PROVIDER: 'duckdns', HTTPS_HOST: 'a.duckdns.org', DUCKDNS_TOKEN: TOKEN })).toMatchObject({ code: 0, out: '/etc/caddy/Caddyfile.duckdns' });
    expect(run({ DNS_PROVIDER: 'cloudflare', HTTPS_HOST: 'photos.example.com', CLOUDFLARE_API_TOKEN: 'x' })).toMatchObject({ code: 0, out: '/etc/caddy/Caddyfile.cloudflare' });
  });

  it("works out the provider from the token that is set (immich-raw's https.env)", () => {
    expect(run({ HTTPS_HOST: 'a.duckdns.org', DUCKDNS_TOKEN: TOKEN }).out).toBe('/etc/caddy/Caddyfile.duckdns');
    expect(run({ HTTPS_HOST: 'photos.example.com', CLOUDFLARE_API_TOKEN: 'x' }).out).toBe('/etc/caddy/Caddyfile.cloudflare');
  });

  it.each([
    [{}, 'set DNS_PROVIDER'],
    [{ HTTPS_HOST: 'a.duckdns.org', DUCKDNS_TOKEN: TOKEN, CLOUDFLARE_API_TOKEN: 'x' }, 'both DUCKDNS_TOKEN and CLOUDFLARE_API_TOKEN'],
    [{ DUCKDNS_TOKEN: TOKEN }, 'set HTTPS_HOST'],
    [{ HTTPS_HOST: 'https://a.duckdns.org', DUCKDNS_TOKEN: TOKEN }, 'a name only'],
    [{ HTTPS_HOST: 'a.duckdns.org:8443', DUCKDNS_TOKEN: TOKEN }, 'a name only'],
    [{ DNS_PROVIDER: 'duckdns', HTTPS_HOST: 'a.duckdns.org' }, 'set DUCKDNS_TOKEN'],
    [{ DNS_PROVIDER: 'duckdns', HTTPS_HOST: 'photos.example.com', DUCKDNS_TOKEN: TOKEN }, 'must end in .duckdns.org'],
    [{ DNS_PROVIDER: 'cloudflare', HTTPS_HOST: 'photos.example.com' }, 'set CLOUDFLARE_API_TOKEN'],
    [{ DNS_PROVIDER: 'route53', HTTPS_HOST: 'photos.example.com' }, 'must be duckdns or cloudflare'],
  ])('stops with a clear message: %j', (env, message) => {
    const r = run(env as Record<string, string>);
    expect(r.code).toBe(1);
    expect(r.out).toBe('');
    expect(r.err).toContain(message);
    expect(r.err).toContain('deploy/https/README.md');
  });
});
