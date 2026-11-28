# LAUNCH — quick-launch tab for the Hermes desktop app

A Hermes desktop plugin that adds a **LAUNCH** tab next to SESSIONS and BOTS. It's a quick launcher: it lists the same bots as your BOTS tab, with the same names, avatars and folders, and clicking a bot starts a normal session with that bot (no Bot Mode needed). The session sticks around, so clicking that bot again later takes you right back to it. Type `/new` whenever you want a fresh session.

![LAUNCH tab (simulated screenshot)](docs/launch-screenshot.png)

*Simulated screenshot with sample bots and messages, rendered from [`docs/mock/launch-mock.html`](docs/mock/launch-mock.html). It shows a bot being dragged from Unassigned into the Research folder.*

## What it does

- **One click to a session.** LAUNCH remembers the session it started for each bot (per connection and profile) and reopens it until you type `/new`. A bot from another profile gets its session in that profile.
- **Looks like BOTS.** Same bots, avatars and folders as the BOTS tab, plus Unassigned and a collapsed Hidden section.
- **Drag to arrange.** Drag a bot up or down within a folder, or into another folder (drop on a row or on the folder header). Keyboard moves are available too. Arranging in LAUNCH never changes BOTS' own data.
- **A stable order.** The list starts out in BOTS' order, then stays exactly where you leave it. Activity, pins and reloads don't reorder it. New bots appear at the top of their folder, and a bot that comes back returns to its old place.
- **Reset and Undo.** Reset takes a fresh copy of BOTS' current order. Undo puts your order back, including folder order and bots you filed into folders. If you changed the order in another window after the Reset, Undo keeps that newer order and tells you so.

## Install

LAUNCH is a desktop plugin, so it's installed once for the Hermes desktop app and appears in every profile. It lists the same bots as your BOTS tab, and each session it starts runs in that bot's own profile.

**From GitHub (recommended):**

1. In Hermes desktop, open **Settings ▸ Plugins** and choose **Install from Git**.
2. Enter `AtlasOmnia/hermes-launch-tab` (or `https://github.com/AtlasOmnia/hermes-launch-tab`).
3. Reload the window (⌘R on macOS, Ctrl+R on Windows/Linux).

**By hand:** copy `desktop/plugin.js` into `~/.hermes/desktop-plugins/hermes-launch-tab/plugin.js`, then reload the window.

**Uninstall:** remove it on the Plugins page, or delete that folder and reload.

The plugin ID is `hermes-quick-tab` (its first name was QUICK). The remembered sessions and your LAUNCH order are stored under that ID, so updating keeps them.

**Requirements:** a Hermes desktop app recent enough to have the BOTS tab with folders. It was developed and tested against Hermes 0.23 on macOS.

## Build and test

Tested with Node 24. The build uses `esbuild`, and one scope check uses `typescript`. If they aren't installed here, the scripts borrow them from the Hermes desktop checkout at `~/.hermes/hermes-agent/apps/desktop`; set `HERMES_DESKTOP_DIR` to use a different checkout.

```sh
npm test          # offline tests
npm run build     # writes dist/plugin.js and desktop/plugin.js, prints the sha256
```

The build is reproducible: building this tree gives the committed `dist/plugin.js` and `desktop/plugin.js`, sha256 `51e64cce92bc8ae7832eff732843b1527f4ed1abcb3e66f9d9cdcaa8d49f4f97` (96,371 bytes).

## Layout

| Path | What it is |
|---|---|
| `src/plugin-entry.mjs` | Registers the tab and pane with the desktop app |
| `src/quick-core.mjs` | Remembered per-bot session, `/new`, profile routing |
| `src/roster.mjs`, `src/roster-adapter.mjs` | Bot list and liveness |
| `src/bots-layout-read.mjs` | Read-only view of BOTS' folders |
| `src/sections.mjs` | Ordering, folders, drag, Reset/Undo |
| `src/pane.mjs`, `src/host-adapter.mjs` | UI and host bindings |
| `desktop/plugin.js` | Copy of the build that the Hermes installer loads (kept identical by `npm run build`) |
| `build/` | Bundler and scope checks |
| `test/` | Offline tests; `test/baselines/` holds earlier builds used by the upgrade tests |

## Testing status

Before this release, each round got a code review and an isolated live test in the Hermes browser Webapp, using a throwaway Hermes home with one local connection. The live tests covered ordering, drag, folders, Reset/Undo, two windows, upgrades and rollback. Native Mac-app use, a second gateway connection, and Undo while saves keep failing were not tested live.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
