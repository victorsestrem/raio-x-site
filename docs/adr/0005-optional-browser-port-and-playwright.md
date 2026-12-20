# ADR 0005 — Optional browser port on Playwright, screenshots in six sizes

- **Status:** accepted
- **Date:** 2026-12-20

## Context

Phase 2a adds what only a real browser can see: how the pages look on a phone, a tablet and a
computer (screenshots), whether the layout works on a small screen, and the errors the page's own
JavaScript throws. The constraints of [ADR 0003](0003-batched-collection-parser-and-ssrf.md) and
[ADR 0004](0004-optional-tls-port-batched-links-and-rdap.md) still hold:

- The core, collector, checks and report never import a Node module; the engine must still run in a
  Cloudflare Worker, which has no browser of its own on the Free plan.
- The ethics rules (ESCOPO, section 2): only what a visitor sees, no clicking, typing or forcing.
- A browser loads whatever the page asks for — images, scripts, iframes, WebSockets — from any
  address. Without care, a hostile page could make the browser reach `localhost`, the local network
  or a cloud metadata endpoint (SSRF).
- Tests never touch the network.

The owner decided (2026-12-20) that the browser is **optional**: a plain install stays small, and a
run without it reports the browser areas as "not checked — run with `--full`", never as an error.

## Decision

### 1. A `BrowserPage` port in the core, Playwright only in a Node adapter

`packages/core` declares `BrowserPage { visit(request), close() }` and `ScreenshotStore`; both are
optional in `Ports`, like the TLS port. A visit returns the final URL, the engine used, a PNG, the
layout measures, console entries, every request the page made (allowed, blocked or failed) and, when
asked, the bodies of its scripts (capped). The collector turns visits into `snapshot.browser`
(`collected` or `unavailable`); `null` means the browser was never asked for. Every browser check
starts with `browserVisits()`, which turns `null` and `unavailable` into a `not-checked` finding with
the reason.

`createPlaywrightBrowser` lives in `packages/adapters/src/node/playwright/`. `playwright-core` is an
**optional dependency, pinned to 1.66.1**, loaded with a dynamic `import()` whose specifier is a
variable, so neither the build nor a bundler requires it. A missing package or a missing browser
engine is a `Result` error with the command to fix it, never a throw.

### 2. What the browser does — and never does

It opens the start page and at most two internal pages **already read by the collector** (so
`robots.txt` was honoured and nothing new is discovered), in six sizes: phone portrait and landscape
(390 × 844, 844 × 390), tablet portrait and landscape (820 × 1180, 1180 × 820), laptop (1366 × 768)
and desktop (1920 × 1080). One visit at a time, at least 1 second apart, always headless, one fresh
tab per visit closed in `finally`, the whole browser closed in `finally` by the CLI.

After `load` it waits 1.5 s for late scripts and pop-ups, measures the layout with a script that
only reads the DOM, and takes a full-page screenshot capped at 8 000 px. It never clicks, types,
scrolls to trigger anything, accepts a cookie banner or downloads a file; pop-up windows are closed,
dialogs dismissed and service workers blocked.

The phone sizes prefer **WebKit**, the engine of every iPhone browser; the others use Chromium. When
WebKit is not installed the phone sizes fall back to Chromium and the report says so in a note.

### 3. Every request of the page passes the SSRF gate, redirects included

The adapter routes every request (`context.route("**/*")`) and every WebSocket through
`BrowserRequestGate`, which applies the same two layers as the HTTP client: `checkUrlIsPublic`
(scheme, literal private and metadata addresses) and the `AddressGuard` (DNS resolution, every
address public). A refused request is aborted and recorded as `blocked` with the reason.

A request that passes is **fetched by the adapter itself with redirects off**
(`route.fetch({ maxRedirects: 0 })`): a `Location` header goes through the gate again before the
browser sees it, so a public page cannot redirect an image or the navigation to `localhost` or
`169.254.169.254`. Tests prove it with a second loopback server that must receive no request.

The gate caches a verdict per host for 30 seconds, so a page with 200 images does not cost 200 DNS
lookups, but a long run does not reuse an old answer forever.

### 4. Channels the router cannot see are closed

- **WebRTC** can send UDP to any address. An init script removes `RTCPeerConnection`,
  `webkitRTCPeerConnection` and `RTCDataChannel` before any script of the page runs, and Chromium
  starts with `--force-webrtc-ip-handling-policy=disable_non_proxied_udp`, which also covers workers.
- **WebTransport** (HTTP/3 over QUIC, UDP) is removed by the same init script, and Chromium starts
  with `--disable-quic`, so every page request uses TCP, which the router sees — also inside a
  worker, where an init script does not reach.

### 5. Screenshots are files next to the report, referenced by relative path

`FileScreenshotStore` (Node only) writes PNGs to `<folder of --out>/prints`, or
`./raio-x-<host>/prints` without `--out`, and returns paths relative to the report. File names come
from fixed words only (`02-sobre-celular-em-pe-390x844.png`): a name that does not match
`^[a-z0-9][a-z0-9-]{0,99}\.png$` is refused, so nothing from the site can choose a path. The report
renders a path only if it is a plain relative `.png` path without `..`; the Markdown shows thumbnails
of three sizes and links to all six. `report.screenshots` carries page, size, engine and path; the
image never goes into the JSON.

### 6. Front-end checks without the browser where possible

Repeated `id`s, HTML comments, exposed keys and library versions are read from the HTML the collector
already has; console errors need the browser. Libraries with a version are looked up in the public
[OSV](https://osv.dev) database through a `VulnerabilityDb` port: only the package name and version
are sent, at most 5 lookups per analysis, through the polite HTTP client. A key found in the page is
shown masked (first 4 and last 2 characters).

## Known limits

- **No egress proxy.** The router sees HTTP(S) and WebSockets; UDP is closed by the measures above,
  not by a network boundary. A future Chromium channel that bypasses both the router and these flags
  would not be caught. The Worker phase (Cloudflare Browser Rendering) runs outside the user's network
  and removes this class of risk.
- **WebKit has no equivalent flags.** The init script removes WebRTC and WebTransport from the page,
  but not from a worker. WebKit runs only the two phone sizes.
- **DNS rebinding.** The gate resolves a host, the browser connects later; a hostile DNS server can
  answer differently in between. The 30-second cache narrows the window, it does not close it. Pinning
  the resolved address needs a proxy and is left to Phase 3.
- Screenshots and measures depend on the fonts installed on the machine, so they are not snapshot-
  tested; the end-to-end test asserts findings and files, not pixels.

## Consequences

- `pnpm install` gets `playwright-core` (a few MB, no browser); the browsers are a separate, explicit
  `npx playwright@1.66.1 install chromium webkit`. CI installs Chromium so the browser tests run.
- A run with `--full` makes up to 18 visits (6 sizes × 3 pages). Each one waits for the page, 1.5 s
  more and 1 s between visits, so an estimate is 1 to 2 minutes more on a typical site.
- The browser areas follow the same rule as the TLS certificate: unverified is listed and never
  lowers a score.
