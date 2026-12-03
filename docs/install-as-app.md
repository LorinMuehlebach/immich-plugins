# Install Immich as an app

Immich's website can be installed from the browser like an app: on the Home Screen of a phone or
tablet, or in the dock, start menu or app launcher of a computer. With the loader, the plugins
come along. Their buttons are in Immich's pages, their pages open in the app's own window, and a
long press on the app icon on Android (a right click on a computer) lists them next to Immich's
Photos, Albums and Map.

This is still Immich's own web app. The loader adds the plugins to it and doesn't make a second
app. Immich's phone app from the app stores is something else: it has no plugin buttons.

`<your-immich>/immich-plugins/` (also **Plugins** in Immich's account menu, under your avatar)
says whether this device can install the app, and shows the steps for its browser.

## Before you start: HTTPS

Browsers offer to install a site as an app only when it comes over HTTPS. Plain HTTP (for
example `http://192.168.1.10:2283` at home) isn't enough.

If you already reach Immich over HTTPS (a domain with a certificate, Tailscale, your own reverse
proxy), you're set. Otherwise see [HTTPS](#https) below.

## Installing

### iPhone and iPad (Safari)

1. Open Immich in Safari and log in.
2. Tap the Share button (the square with an arrow; on iOS 26 it is in the ⋯ menu).
3. Choose **Add to Home Screen**. If it shows **Open as Web App**, leave it on. Tap **Add**.

Other browsers on iOS (Chrome, Edge, Firefox) have **Add to Home Screen** in their share menu too.
The app keeps its own login, separate from Safari's: log in once more after opening it.

### Android (Chrome, Edge, Samsung Internet)

1. Open Immich and log in.
2. Open the browser menu (⋮) and choose **Install app** (or **Add to Home screen**).
3. Confirm with **Install**.

### Computers

- **Chrome and Edge:** the install icon at the right end of the address bar. Or in the menu:
  Chrome **Cast, save, and share → Install page as app**, Edge **Apps → Install this site as an
  app**. The status page has an **Install Immich** button when the browser offers it.
- **Safari on a Mac** (macOS Sonoma or later): **File → Add to Dock**.
- **Firefox** doesn't install web apps on computers. Immich and the plugins work in it as a
  website.

## What changes in the app

- **Plugin pages open in the app window.** A plugin button that would open a new browser tab
  opens the page in the app instead, so you stay in the app. (On iOS a new tab would land in
  Safari, which has a different login and storage.) Each plugin page has its own way back to
  Immich.
- **Shortcuts:** a long press on the app icon (Android) or a right click (computers, Chrome and
  Edge) lists Immich's Photos, Albums and Map, and each plugin that declares a shortcut. iOS
  doesn't show shortcuts for web apps. A
  plugin added later appears there after the app reloads its manifest. Browsers do that on their
  own schedule, sometimes only after a reinstall.
- **Title bar colour:** plugin pages set their own while they are open.
- **Start page:** the app opens on `/`. With `LANDING` set on the loader that is your own page or
  wherever `/` redirects ([Your own start page](installation.md#your-own-start-page)).

## HTTPS

Installing needs a certificate the device trusts for the name you open Immich with. The loader's
HTTPS container (`immich-plugin-loader-https`) gets a free Let's Encrypt certificate for a name in
your home network. The name can be a free DuckDNS subdomain, or a domain you have at Cloudflare.
That works without opening any port to the internet:
[HTTPS on your home network](../deploy/https/README.md).

Already have a reverse proxy with HTTPS in front of Immich? Point it at the loader instead of at
Immich. It must keep `X-Forwarded-Proto`, WebSockets and large uploads
([deploy/snippets/](../deploy/snippets/README.md)).

## If something doesn't work

- **No install option:** check that the address starts with `https://` and the browser shows no
  certificate warning. `/immich-plugins/` says "Secure connection (HTTPS): no" otherwise.
  Install from an Immich page (or from your start page with `LANDING: page`). A page that
  doesn't link Immich's manifest offers no install. That includes a start page your reverse
  proxy serves on `/`: let the loader serve it instead.
- **The app opens a plugin page in the browser instead:** the page is outside the app. This
  shouldn't happen with plugins under the loader (every path on Immich's address belongs to the
  app). Report it with the plugin's name.
- **Plugin buttons missing in the app, present in the browser:** close the app fully and open it
  again (it may still have Immich's page from before the loader). `/immich-plugins/` lists which
  plugins are running.
- **No plugin shortcuts:** remove the app and install it again. Some browsers read the manifest
  only at install time.
