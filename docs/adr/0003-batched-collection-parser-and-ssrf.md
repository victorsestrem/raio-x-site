# ADR 0003 — Batched collection, a streaming HTML parser and SSRF in two layers

- **Status:** accepted
- **Date:** 2026-12-18

## Context

Phase 1a builds the first half of the engine: fetching a website politely, turning it into a
`SiteSnapshot`, and checking SEO on it. Three constraints shape it:

- The same code must run in a **Cloudflare Worker on the Free plan** (10 ms of CPU and 50
  subrequests per call, no `node:*` modules) and in the **Node.js CLI**
  ([ADR 0002](0002-free-hosting-cloudflare-and-pages.md)).
- The engine opens URLs typed by strangers, so it is an **SSRF** target: someone may point it at
  `169.254.169.254`, `localhost` or a domain that resolves to an internal address, or at a public page
  that redirects to one.
- The ethics rules (ESCOPO, section 2) are code, not documentation: 1 request per second per host, at
  most 15 pages, `robots.txt` honoured beyond the first page, no hidden paths.

## Decision

### 1. The collection runs in resumable batches

`packages/collector` models a collection as a **queue of small steps** (start page, robots.txt,
sitemap, page planning, http→https probe, www probe, DNS, one step per internal page) over a
**plain-JSON state**:

```ts
let state = startCollection(target, ports, { maxPages: 15 });
while (!isCollectionDone(state)) state = await collectBatch(state, ports, 5);
const snapshot = finishCollection(state, ports);
```

The CLI runs every batch in one go (`collectSnapshot`). The Worker will store the state between calls
and run a few steps per call, staying under 50 subrequests. A failed request is recorded in the state
and the collection goes on; only an unreadable start page stops it.

The collector is its **own package**, not part of `packages/adapters`: adapters implement ports (I/O),
while the collector is engine logic that _uses_ ports. Keeping it separate lets the Worker reuse it
with different adapters, and keeps `packages/adapters` a set of swappable implementations.

### 2. HTML is parsed once, at collection time, with htmlparser2

The collector extracts a `PageDocument` (title, meta tags, canonical, headings, links, icons, Open
Graph, Twitter, JSON-LD) in one streaming pass and stores it in the snapshot next to the raw HTML.
Checks read the structured document and need no parser of their own.

| Option                     | Why not / why                                                                    |
| -------------------------- | -------------------------------------------------------------------------------- |
| `linkedom`                 | Builds a full DOM: more CPU and memory than we need, and it uses htmlparser2.    |
| `cheerio`                  | Also builds a tree, plus a jQuery API we would not use.                          |
| **`htmlparser2` (12.0.0)** | Streaming SAX callbacks, no tree, pure ESM, no Node APIs: runs on Workers as is. |

Parsing once keeps each check to a few microseconds, which matters with 10 ms of CPU per call. The
version is pinned exactly, like every dependency.

### 3. SSRF protection in two layers

1. **URL layer, runtime-agnostic** (`checkUrlIsPublic`, in `packages/adapters`): on the start URL and
   on **every redirect hop**, refuse non-http(s) schemes, credentials, non-standard ports, reserved IP
   literals (IPv4 and IPv6, including IPv4-mapped, NAT64 and 6to4 forms; `URL` already normalizes
   `2130706433` and `0x7f.1` to dotted IPv4), `localhost`, `.local`, `.internal`, `.home.arpa` and
   single-label names.
2. **Address layer, per runtime** (the `AddressGuard` port in core): resolve the name and refuse it if
   **any** address is reserved. `NodeAddressGuard` uses the operating system resolver, the same one
   Node's `fetch` uses to connect. The Worker gets its own guard in Phase 3.

Redirects are followed **manually** (`redirect: "manual"`) so both layers run before each hop. The
forbidden-path list (hidden files, admin and login endpoints, backups) is enforced in the same gate,
so even a page that links to `/.env` cannot make the engine request it.

Tests need a server on `127.0.0.1`, so `PoliteHttpClient` accepts `allowPrivateForTesting`. It is a
constructor option only: no CLI flag, environment variable or Worker input reaches it, and a test
asserts the CLI rejects such a flag.

### 4. DNS over HTTPS

`DohDnsResolver` asks the JSON API of Cloudflare (`cloudflare-dns.com`) with Google (`dns.google`) as
fallback, through `fetch`, so the Worker (which has no `node:dns`) uses the same code. Each endpoint
gets one attempt with a deadline, and answers are validated with zod.

## Consequences

- One code path for Worker and CLI; only the `AddressGuard` and the loop around `collectBatch` differ.
- Snapshots are larger because they keep the raw HTML (capped at 2 MB per page). Phase 1b needs it
  (comments, technology fingerprints). If the Worker state grows too big, it can drop `html` once the
  checks that need it have run.
- **Known limit — DNS rebinding.** Node's `fetch` resolves the name again when it connects, so a DNS
  server that changes its answer between the guard's lookup and the connection (zero TTL) is not fully
  stopped. The operating system cache narrows that window. Closing it means pinning the checked
  address into the connection (an undici `Agent` with a custom `lookup`), which adds a dependency; it
  is tracked for the pre-launch security audit.
- `robots.txt` that cannot be read (network error or 5xx) means **no internal page is read**, as RFC
  9309 asks. The report still covers the start page.
- A compressed sitemap (`sitemap.xml.gz`) is never read: `.gz` is on the forbidden-path list
  (backups and dumps), so the sitemap check reports it as unreadable. Accepted for Phase 1; allowing
  `.xml.gz` under a sitemap name is a possible follow-up.
- Finding ids follow the core convention `<area>/<slug>` (`seo/title-missing`), not dotted ids, so
  there is one id format across the project.
