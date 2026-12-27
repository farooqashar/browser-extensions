# Browser Extensions

Seven small, local-only browser extensions — no servers, no accounts, no telemetry. Built with [WXT](https://wxt.dev/) (Manifest V3) for Chrome and Firefox. Install just the ones you want.

| Extension | What it does | Default shortcut |
| --- | --- | --- |
| [Clean Link Copy](#clean-link-copy) | Copies links without common tracking parameters. | `Alt+Shift+L` |
| [Time Zone Hover](#time-zone-hover) | Converts a time on the page to your local time zone. | — |
| [Why Am I Here?](#why-am-i-here) | Asks what you came to do and nudges you when time is up. | — |
| [Tab Time Machine](#tab-time-machine) | Saves a window of tabs as a named session you can restore. | — |
| [Text from Screenshot](#text-from-screenshot) | Copies text from a selected area using offline OCR. | `Alt+Shift+S` |
| [Page Change Watcher](#page-change-watcher) | Watches text on a page and badges changes. | — |
| [Dark Pattern Spotter](#dark-pattern-spotter) | Flags potentially misleading checkout and signup tactics. | — |

## Quick Install (Chrome — Load unpacked)

### From a GitHub release

1. Open [GitHub Releases](https://github.com/farooqashar/browser-extensions/releases) and download the `<extension>-chrome.zip` for the extension you want.
2. Unzip it into a folder you plan to keep. Chrome loads the files directly from that folder.
3. Open `chrome://extensions` and enable **Developer mode**.
4. Click **Load unpacked** and select the unzipped folder containing `manifest.json`, not the ZIP itself.
5. Repeat for any other extensions you want. To keep an extension's button visible, pin it from Chrome's **Extensions** menu.

### Build from source

From the repository root, with Node.js 24 and pnpm 10:

```sh
pnpm install && pnpm build
```

Follow the same **Load unpacked** steps, choosing `extensions/<extension>/.output/chrome-mv3/` for each extension you want to load. After rebuilding, click **Reload** on its card in `chrome://extensions`.

## The extensions

Screenshots were captured in Chrome using demo pages and sample data.

### Clean Link Copy

- Removes common tracking parameters while retaining meaningful query parameters and fragments.
- Copy from the popup, the page or link context menu, or with `Alt+Shift+L`.
- Preview what was stripped, add custom parameter names, and see local copy stats.

<img src="docs/screenshots/clean-link-copy.png" alt="Clean Link Copy popup showing a clean URL, four removed tracking parameters, and local copy stats" width="360">

### Time Zone Hover

- Hover over a time with an explicit zone to see the equivalent in your local zone. Supports time ranges and ISO timestamps.
- Pin extra zones and see when the conversion crosses midnight. Choose 12- or 24-hour display, or mute individual sites.

![Time Zone Hover shows local New York time and next-day conversions for London and Tokyo on a meetup page](docs/screenshots/timezone-hover.png)

### Why Am I Here?

- On YouTube, Reddit, or a site you add, set an intent before browsing.
- Choose a 5-, 10-, 15-, or 30-minute session. When nudged, add five minutes, change your intent, or close the tab.
- Keep or clear your recent intent history in the popup.

![The Why are you here intent prompt with preset choices and a 10-minute nudge on a demo video feed](docs/screenshots/why-am-i-here.png)

### Tab Time Machine

- Save a window as a named session, with the option to close the saved tabs afterward.
- Search by session name, tab title, or URL. Reopen one tab or restore the session in your current window or a new one. Pinned tabs stay pinned.
- Rename or delete sessions, or import and export them as JSON.

<img src="docs/screenshots/tab-time-machine.png" alt="Tab Time Machine popup with two named sessions and the first session's three tabs expanded" width="380">

### Text from Screenshot

- Start from the popup, the context menu, or `Alt+Shift+S`, then drag over the text you want to capture.
- Bundled English OCR runs on your device. The result is copied automatically and can be edited and copied again from the page.
- Copy any of your last ten captures or clear the capture history in the popup.

![An invoice preview beside the Text from Screenshot result card showing the extracted invoice total](docs/screenshots/text-from-screenshot.png)

### Page Change Watcher

- Pick a page element and check its text on demand or every 15 minutes, 30 minutes, one hour, or six hours.
- The toolbar badge counts changes. Open a before-and-after preview and mark it as seen to set a new baseline.
- Scheduled checks fetch the watched page directly, without credentials. For content rendered by JavaScript or behind a sign-in, open the page for a live check.

<img src="docs/screenshots/page-change-watcher.png" alt="Page Change Watcher popup showing a product going from in stock to backordered in an expanded before-and-after diff" width="380">

### Dark Pattern Spotter

- Highlights suspicious countdowns, pre-checked opt-ins, scarcity messages, and shaming opt-outs. Findings are clues, not proof that a claim is false.
- Detects when a countdown moves its deadline later after a reload. Use the popup to jump to a finding, toggle highlights, or uncheck flagged opt-ins in one click.

![Demo checkout with four highlighted patterns alongside the Dark Pattern Spotter findings popup](docs/screenshots/dark-pattern-spotter.png)

## Development & Testing

Each extension lives in its own folder under `extensions/`. Run these commands from the repository root:

| Command | Purpose |
| --- | --- |
| `pnpm test` | Run the Vitest suites. |
| `pnpm typecheck` | Type-check all extensions. |
| `pnpm build` | Build Chrome MV3 extensions. |
| `pnpm build:firefox` | Build Firefox MV3 extensions. |
| `pnpm zip` | Refresh the seven Chrome ZIPs in `dist-zips/`. |
| `pnpm zip:firefox` | Refresh the seven Firefox ZIPs in `dist-zips/`. |
