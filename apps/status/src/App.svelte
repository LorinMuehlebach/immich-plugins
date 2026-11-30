<script lang="ts">
  // /immich-plugins/: the installed plugins and how to install Immich (with them) as an app.
  import { isInstalledApp } from '@immich-frontend-plugins/kit/pwa';
  import { PLUGINS_JSON_URL, type PluginsFile } from '@immich-frontend-plugins/kit/services';
  import { installPrompt, promptInstall } from './lib/install.svelte.ts';
  import { detectPlatform, installHelp } from './lib/platform.ts';
  import { pluginRows } from './lib/view.ts';

  const DOCS = 'https://github.com/LorinMuehlebach/immich-plugins/blob/main/docs';

  let file = $state<PluginsFile | null>(null);
  let loadError = $state('');

  async function load() {
    try {
      const res = await fetch(PLUGINS_JSON_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      file = (await res.json()) as PluginsFile;
      loadError = '';
    } catch (e) {
      loadError = `Could not read the plugin list (${e instanceof Error ? e.message : String(e)}).`;
    }
  }
  void load();

  const secure = window.isSecureContext;
  const installed = $derived(isInstalledApp(window) || installPrompt.installed);
  const platform = detectPlatform(navigator.userAgent, navigator.maxTouchPoints);
  const help = $derived(installHelp(platform, { secure, installed, canPrompt: installPrompt.available }));
  const rows = $derived(pluginRows(file));
  const checked = $derived(file?.checkedAt ? new Date(file.checkedAt).toLocaleString() : '');
</script>

<main>
  <header>
    <h1>Immich plugins</h1>
    <a href="/" class="back">Back to Immich</a>
  </header>

  <section aria-labelledby="plugins">
    <h2 id="plugins">Plugins</h2>
    {#if loadError}
      <p class="error">{loadError}</p>
    {:else if !file}
      <p class="muted">Loading…</p>
    {:else if rows.length === 0}
      <p class="muted">
        No plugins are installed yet. Add them to the loader's <code>PLUGINS</code> setting
        (<a href="https://github.com/LorinMuehlebach/immich-plugins#readme">how</a>). Right after the loader starts, the first check can take a few seconds:
        reload then.
      </p>
    {:else}
      <ul class="plugins">
        {#each rows as row (row.name)}
          <li class="plugin {row.health}" data-plugin={row.name}>
            <div class="head">
              <span class="dot" aria-hidden="true"></span>
              <strong>{row.title}</strong>
              {#if row.version}<span class="muted">{row.version}</span>{/if}
              {#if row.openUrl}<a href={row.openUrl} class="open">Open</a>{/if}
            </div>
            <p class="status">{row.status}</p>
            {#each row.notes as note (note)}<p class="note">{note}</p>{/each}
            {#if row.services.length}
              <ul class="services">
                {#each row.services as s (s.name)}
                  <li class={s.health}>{s.name}: {s.text}</li>
                {/each}
              </ul>
            {/if}
          </li>
        {/each}
      </ul>
      <p class="muted small">Immich {file.immichVersion ?? '(not answering)'} · checked {checked} · checked again every minute</p>
    {/if}
  </section>

  <section aria-labelledby="app">
    <h2 id="app">Immich as an app</h2>
    <p>
      Installed from the browser, Immich opens in its own window, without the browser's bars, and the plugins' pages
      open inside it. On Android a long press on the app icon (on a computer a right click) lists the plugins too.
    </p>
    <dl class="facts">
      <dt>Secure connection (HTTPS)</dt>
      <dd class={secure ? 'ok' : 'warn'} data-fact="secure">{secure ? 'yes' : 'no'}</dd>
      <dt>Running as the installed app</dt>
      <dd class={installed ? 'ok' : ''} data-fact="installed">{installed ? 'yes' : 'no'}</dd>
    </dl>

    <div class="help" data-help={help.kind}>
      {#if help.kind === 'installed'}
        <p>You're using Immich as an installed app on this device.</p>
      {:else if help.kind === 'needs-https'}
        <p>
          This page came over plain HTTP. Browsers offer to install a site as an app only over HTTPS, and some
          plugin features need it too (for example keeping files in the browser, or saving straight into a
          folder).
        </p>
        <p>
          On a home network, the loader's HTTPS container gets a free certificate for a name that points at your
          server, without opening anything to the internet:
          <a href="https://github.com/LorinMuehlebach/immich-plugins/blob/main/deploy/https/README.md">HTTPS on your home network</a>.
        </p>
      {:else if help.kind === 'prompt'}
        <button onclick={() => void promptInstall()}>Install Immich</button>
      {:else if help.kind === 'unsupported'}
        <p>{help.text}</p>
      {:else}
        <ol>
          {#each help.steps as step (step)}<li>{step}</li>{/each}
        </ol>
      {/if}
    </div>
    <p class="muted small">
      More in <a href="{DOCS}/install-as-app.md">Install as an app</a>. Immich's own app from the app stores is
      something else: plugin buttons appear only in the web version.
    </p>
  </section>
</main>

<style>
  main {
    max-width: 44rem;
    margin: 0 auto;
    padding: 1rem;
  }
  header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
  }
  h1 {
    font-size: 1.5rem;
    margin: 0.5rem 0;
  }
  h2 {
    font-size: 1.15rem;
    margin: 2rem 0 0.75rem;
  }
  .muted {
    color: var(--muted);
  }
  .small {
    font-size: 0.85rem;
  }
  .error,
  .plugin.error .status {
    color: var(--error);
  }
  .plugins,
  .services {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .plugin {
    background: var(--card);
    border-radius: 1rem;
    padding: 0.75rem 1rem;
    margin-bottom: 0.6rem;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .open {
    margin-left: auto;
  }
  .dot {
    width: 0.65rem;
    height: 0.65rem;
    border-radius: 50%;
    background: var(--ok);
    flex: none;
  }
  .plugin.warn .dot {
    background: var(--warn);
  }
  .plugin.error .dot {
    background: var(--error);
  }
  .status,
  .note {
    margin: 0.25rem 0 0;
  }
  .note,
  .services .warn {
    color: var(--warn);
  }
  .services {
    margin-top: 0.35rem;
    font-size: 0.9rem;
  }
  .services .ok {
    color: var(--ok);
  }
  .services .error {
    color: var(--error);
  }
  .facts {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.25rem 1rem;
  }
  .facts dd {
    margin: 0;
    font-weight: 600;
  }
  .facts .ok {
    color: var(--ok);
  }
  .facts .warn {
    color: var(--warn);
  }
  .help {
    background: var(--card);
    border-radius: 1rem;
    padding: 0.75rem 1rem;
    margin: 1rem 0;
  }
  .help ol {
    margin: 0;
    padding-left: 1.25rem;
  }
</style>
