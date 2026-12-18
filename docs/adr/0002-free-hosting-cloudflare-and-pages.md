# ADR 0002 — Free hosting: GitHub Pages and Cloudflare Workers

- **Status:** accepted
- **Date:** 2026-12-18

## Context

The project is free and open source, and must stay free to run: no paid plan and no credit card on
file. A VPS or Google Cloud Run would require a card. The engine needs to make outbound HTTP requests,
which a static page alone cannot do (CORS), and screenshots need a real browser.

Free-tier limits that shape the design (checked on the official pages on 2026-12-18):

| Piece                        | Free limit that matters                                            |
| ---------------------------- | ------------------------------------------------------------------ |
| Cloudflare Workers           | 100k requests/day · 10 ms CPU and 50 subrequests per call · 128 MB |
| Cloudflare Browser Rendering | 10 browser-minutes per day, 3 concurrent                           |
| Cloudflare D1                | 100k writes/day, 5 GB                                              |
| PageSpeed Insights API       | needs an API key (the shared anonymous quota returned 429)         |

## Decision

- **Web page on GitHub Pages** (static).
- **Engine on a Cloudflare Worker (Free plan)**, called in small batches — about ten calls per
  analysis — to stay under 50 subrequests and 10 ms of CPU per call.
- **Speed data from the PageSpeed Insights API** with the project's own key, stored as a Worker
  secret, never in the repository.
- **Extra screenshots through Cloudflare Browser Rendering** while the daily quota lasts; when it runs
  out, the report is delivered without them and points to the CLI (graceful degradation, never an
  error).
- **Reports kept 30 days in Cloudflare D1**, behind unguessable links.
- **Full six-viewport screenshots through the CLI** (`npx`), on the user's own machine, with no limit.

## Consequences

- Running cost is zero; the trade-off is hard per-call limits that force batching.
- The core and the checks are unaffected: only adapters differ between Worker and CLI
  (see [ADR 0001](0001-ports-and-adapters-monorepo.md)).
- Screenshots on the web page are best-effort; the CLI is the complete experience.
- Whether PageSpeed can also provide screenshots is still unconfirmed and will be tested once the key
  exists.
