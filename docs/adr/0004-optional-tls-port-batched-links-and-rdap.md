# ADR 0004 — Optional TLS port, links checked in batches, RDAP for domain expiry

- **Status:** accepted
- **Date:** 2026-12-18

## Context

Phase 1b adds three report areas on top of the Phase 1a engine
([ADR 0003](0003-batched-collection-parser-and-ssrf.md)): visible security, broken links and "what
the site is built with". They need data the collector did not gather yet — the TLS certificate, the
domain's expiration date, mail-authentication DNS records, every link and resource of the pages —
under the same constraints as before:

- The engine also runs in a **Cloudflare Worker on the Free plan**: no `node:*` modules, no raw TCP or
  TLS sockets, **50 subrequests and 10 ms of CPU per call**.
- The ethics rules (ESCOPO, section 2): public data only, one request per second per host, nothing
  hidden guessed, no forms sent, no ports scanned.
- Tests never touch the network.

## Decision

### 1. The TLS certificate is read through an optional port

`Ports` gains an optional `tls?: TlsInspector`. The Node.js CLI wires `NodeTlsInspector`
(`packages/adapters/src/node/`), which opens a TLS connection with `node:tls`, reads the peer
certificate (issuer, validity, negotiated protocol, whether the chain is trusted) and closes it. It
sends nothing but the handshake. `rejectUnauthorized` is `false` on purpose: an expired or
self-signed certificate is exactly what the report must show, and no application data is exchanged.

The inspector runs the same two SSRF layers as the HTTP client before connecting (URL layer, then
`AddressGuard`), and it has a wall-clock deadline, not only an idle timeout, so a server that trickles
bytes cannot hold it open. The DNS rebinding limit of ADR 0003 applies here too.

Where the port is absent (the Worker), the collector records `tls: { kind: "unavailable" }` and the
certificate check reports **not-checked**, with a pointer to the CLI. It never guesses.

### 2. Links are checked in batches, from a serializable state

The link check is a second batched phase (`packages/collector/src/links.ts`), separate from the page
collection so each keeps a small, testable state:

```ts
let links = startLinkCheck(snapshot, { maxInternal: 100, maxExternal: 50, maxResources: 50 });
while (!isLinkCheckDone(links)) links = await checkLinksBatch(links, ports, 8);
const snapshotWithLinks = { ...snapshot, links: finishLinkCheck(links) };
```

- **Only what the pages show**: `<a href>`, `<img>`, `<script src>`, `<link rel="stylesheet">` and
  `<iframe src>` of the pages already read. Nothing else is ever requested.
- **HEAD first**, GET only when HEAD is refused (405, 501) or fails at the network level. A timeout is
  not retried and counts as "not verified", never as "broken".
- **Ceilings per analysis**, configurable: 100 internal links, 50 external, 50 resources. What is left
  out is counted and shown in the evidence, so "no broken link" is never overstated.
- **robots.txt** is honoured for internal links and for their same-host redirects; an unreadable
  robots.txt means no internal link is requested (RFC 9309), like internal pages in ADR 0003.
- **External links are checked themselves only**: their robots.txt is not fetched and nothing behind
  them is crawled. One HEAD to an address a page links to is what a browser's link preview does.
- Pages the collector already read answer for themselves; no second request.
- The 1 request/s pacing per host comes from `PoliteHttpClient`, as everywhere else.

Each step is one link (at most two requests), so the Worker can size a batch to stay under 50
subrequests. The CLI runs every batch in one go inside `collectSnapshot`.

### 3. RDAP through rdap.org for the domain expiration date

| Option                 | Why not / why                                                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------------- |
| WHOIS (port 43)        | Raw TCP: impossible on the Worker; free-text answers that differ per registry.                      |
| IANA bootstrap file    | One more large download per analysis (or a cache to keep fresh) just to find the registry's server. |
| **`https://rdap.org`** | One URL for every TLD; it redirects to the registry's own RDAP server. JSON (RFC 9083), over HTTPS. |

The request goes through `PoliteHttpClient` like any other (SSRF gate on every redirect hop, pacing).
Without the Public Suffix List the registrable domain is not known for sure, so the collector asks for
the host without `www.` and, on a 404, walks up one label (`loja.example.com.br` →
`example.com.br`), at most three lookups. A registry that publishes no expiration date gives
**not-checked**, never a guess.

### 4. Mail authentication from public DNS only

SPF (TXT of the domain) and DMARC (TXT of `_dmarc.<domain>`) come from the DNS-over-HTTPS resolver of
ADR 0003. **DKIM cannot be verified from outside**: its record lives under a selector only the mail
provider knows, and guessing selectors would be probing. The report shows DKIM as information, not as
a problem.

### 5. Information findings do not create a score

"What the site is built with" (CMS, server and CDN, libraries with the version their file names
declare) is information. A finding of severity `info` never changes a score, and an area whose
findings are all `info` has no score (`packages/core/src/score.ts`), so the overall score is not
inflated by a 100/100 for facts. Failing a site for an old library version needs a vulnerability
database (OSV) and is Phase 2.

## What stays not-checked on the Worker

| Item                          | Why                                      | On the CLI |
| ----------------------------- | ---------------------------------------- | ---------- |
| Certificate (validity, trust) | No raw TLS sockets on Workers            | checked    |
| TLS protocol version          | Same                                     | checked    |
| Links beyond the ceilings     | Subrequest budget; ceilings are the same | same       |

Everything else (headers, cookies, forms, mixed content, SPF, DMARC, RDAP, links, tech stack) uses only
`fetch` and runs the same on both.

## Consequences

- The snapshot grows: forms, resources (capped at 500 per page) and link results. Still plain JSON.
- An analysis makes more requests: up to 200 link checks plus one to three RDAP lookups. At 1 request/s
  per host this stays polite; the ceilings keep the total bounded.
- The CLI now reads certificates over a real TLS connection; tests inject a fake `connect`, so they
  stay offline.
- rdap.org is a third party: the domain name being analyzed is sent to it, as it already is to the
  DNS-over-HTTPS resolvers. The README says so.
