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

**Pace.** The limit of 1 request per second to a site covers the collector: pages and links. It does
not cover the browser, which loads a page the way a visitor's does, with images, scripts and styles in
parallel. Spacing those out would make every visit take minutes and measure a page nobody sees. What
is limited is the number of openings: up to 18 (3 pages × 6 sizes), one at a time, at least 1 second
apart. The owner chose this on 2026-12-21.

### 3. The browser has no network; the adapter fetches for it, hop by hop

Both engines start behind a **proxy that does not exist** (`127.0.0.1:9`; in Chromium with
`<-loopback>`, which removes its built-in exception for local addresses). Nothing the browser sends by
itself arrives anywhere. What the page needs is fetched by the adapter in `context.route("**/*")`,
after `BrowserRequestGate` applies the same two layers as the HTTP client: `checkUrlIsPublic`
(scheme, port, literal private and metadata addresses) and the `AddressGuard` (every address the name
resolves to is public). A refused request is aborted and recorded as `blocked` with the reason. The
gate reuses a verdict per host for 30 seconds, so a page with 200 images does not cost 200 lookups.

**A redirect is never handed to the browser.** Playwright does not route the requests an engine makes
to follow one, so checking only the first `Location` lets "302 → public → internal" through. The
adapter follows redirects itself (at most 10), asking the gate before every hop and dropping cookies
and credentials between them. A file gets the final answer; the page is reopened at the address it
redirected to and a frame is moved on to it, so both end up with the right URL. Because the browser
sees a file under the address first asked for, the adapter applies the same-origin rule to redirects
itself: an answer from another site reaches `fetch` or `XMLHttpRequest` only if that site allows it
(`Access-Control-Allow-Origin`).

**The dead proxy is what closes the ways out the router never sees**: a WebSocket inside a worker, a
shared worker, `preconnect`, or one a future engine version adds. `browser-escape.test.ts` runs 18
attacks (image, iframe, `fetch`, `sendBeacon`, `EventSource`, WebSocket, worker, shared worker,
redirects, `prefetch`, pop-up, navigation…) in Chromium and WebKit against a loopback server that
records requests, upgrades and bare TCP connections and must receive none. The same attacks are first
run in an unprotected browser, to show that they do reach the server there.

**Each engine proves it at every start.** The protection rests on command-line flags, which an engine
may rename or a system ignore. Before first use the browser is told to open a listener of ours on
`127.0.0.1` with nothing routed (`self-test.ts`); if it gets there, it is closed and not used, as if
it were not installed. This shows that the proxy is in force, not that every channel honours it: that
is what the attacks above are for.

### 4. No WebSocket, WebRTC or WebTransport

- **WebSockets are never connected.** One aimed at an internal address is closed; a public one looks
  open to the page and stays silent, so a chat widget does not write errors we caused.
- **WebRTC and WebTransport** speak UDP, which a proxy setting does not cover. An init script removes
  `RTCPeerConnection`, `RTCDataChannel` and `WebTransport` from the page, and Chromium starts with
  `--force-webrtc-ip-handling-policy=disable_non_proxied_udp` and `--disable-quic`, which also hold
  inside workers. Errors a page writes because of this are left out of the console check,
  and so is WebKit's "Failed to preconnect to …", which the dead proxy causes on any site with a
  `<link rel="preconnect">`.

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
already has; console errors need the browser. Libraries whose file name or folder carries a version
are looked up in the public [OSV](https://osv.dev) database through a `VulnerabilityDb` port, with or
without `--full`: only the package name and version are sent, at most 5 lookups per analysis, through
the polite HTTP client. A version in a query string (`?ver=`) is never sent: in WordPress it may be the
theme's. A known key is shown masked (first 4 and last 2 characters) in the evidence of every check.

## Known limits

- **WebKit has no UDP flags.** The init script removes WebRTC and WebTransport from the page, not from
  a worker. WebKit runs only the two phone sizes.
- **DNS rebinding.** The gate resolves a host and the adapter connects a moment later; a hostile DNS
  server can answer differently in between. The 30-second cache narrows the window, it does not close
  it. Pinning the resolved address is left to Phase 3.
- **Redirected files keep the address they were asked for**, so a relative `url()` inside a stylesheet
  that was redirected to another folder may not load, and the print may miss that image or font.
- **Redirected images and styles are not marked as coming from another site**, so a page could read
  the pixels of one through a canvas. The browser holds no session of the user, only cookies set
  during the run.
- **No size cap on what a page loads.** Playwright reads a whole answer into memory before handing it
  over; only the visit deadline limits it.
- Screenshots and measures depend on the fonts installed on the machine, so they are not snapshot-
  tested; the end-to-end test asserts findings and files, not pixels.

## Consequences

- `pnpm install` gets `playwright-core` (a few MB, no browser); the browsers are a separate, explicit
  `npx playwright@1.66.1 install chromium webkit`. CI installs Chromium so the browser tests run.
- A run with `--full` makes up to 18 visits (6 sizes × 3 pages). Each one waits for the page, 1.5 s
  more and 1 s between visits, so an estimate is 1 to 2 minutes more on a typical site.
- "Front-end errors" has some checks that do not need the browser, but it is only graded when its
  anchor check, the console errors, was verified (`AREA_ANCHOR` in `packages/core/src/score.ts`).
  Otherwise three easy checks would give a badly kept site a 100 and raise its overall score.
- The browser areas follow the same rule as the TLS certificate: unverified is listed and never
  lowers a score.
