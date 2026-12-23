# ADR 0007 — Speed from PageSpeed Insights, behind an optional port

- **Status:** accepted
- **Date:** 2026-12-21

## Context

The owner decided ([D3] in `ESCOPO.md`, 2026-12-18) that speed comes from Google's PageSpeed Insights
API, with the key in an environment variable: running Lighthouse ourselves would need a browser the
Worker does not have, and PageSpeed runs it on Google's servers. A real call without a key answered
429 (`ESCOPO.md`, section 4), so a key of the owner's own is needed, and it does not exist yet.

The rules of the earlier phases still hold: the core never reads the environment or imports Node;
what we could not see is "not checked" and never lowers a score; an area without its main check has
no score (`AREA_ANCHOR`, [ADR 0005](0005-optional-browser-port-and-playwright.md) and
[ADR 0006](0006-accessibility-privacy-and-sales-checks.md)); and the report never states more than
was measured. Tests never touch the network, and no test calls Google.

## Decision

### 1. An optional `PageSpeedClient` port, Google's API only in the adapters

`packages/core` declares `PageSpeedClient { analyze(url, strategy) }` and the compact
`PageSpeedResult` it returns; `Ports.pagespeed` is optional. The collector asks for the start page,
as it ended after redirects, on `mobile` and then `desktop`, one after the other, and stores
`snapshot.performance`; `null` means there was no key. When Google refuses the key or the quota is
spent (401, 403, 429) the second call is not sent.

`createPageSpeedClient` (`packages/adapters/src/pagespeed/`) sends
`GET https://www.googleapis.com/pagespeedonline/v5/runPagespeed` with `url`, `strategy`,
`category=performance`, `locale=pt-BR` and `key`, as the
[reference](https://developers.google.com/speed/docs/insights/v5/reference/pagespeedapi/runpagespeed)
and the [get-started page](https://developers.google.com/speed/docs/insights/v5/get-started) document
them. It goes through a `PoliteHttpClient` of its own: the same two SSRF layers and the same pace, with a
body limit of 8 MB instead of 2 MB, because a Lighthouse answer is larger than a page we read. The 2c
plan named four categories per call; only `performance` is asked for, since SEO, accessibility and best
practices already have checks of our own, and a smaller answer costs less to read.

**The address must be public before Google hears of it.** The URL passes `checkUrlIsPublic` and the
`AddressGuard` first, the same rules as every other request; a private or reserved address is never
sent.

**The key.** Only the edge reads it: the CLI takes `PAGESPEED_API_KEY` from the environment and the
Worker will take a secret. A key that is not 20 to 100 letters, digits, `-` or `_` is refused with a
message that does not repeat it, so nothing else can ride into the query string. Every error that
leaves the adapter goes through one function that replaces the key, its URL-encoded form and any
`key=` parameter with `<chave>`; the tests prove it for each kind of error, including a real HTTP
client looping on redirects and one failing to connect. Results never carry the API's URL. The CLI tests
pass an empty environment, so a key on the developer's machine is never used by them.

### 2. A compact, validated picture; the rest of the JSON is dropped

The answer is parsed once and checked with zod: the performance score, the `numericValue` of
`largest-contentful-paint`, `cumulative-layout-shift` and `total-byte-weight`, and the `score` and
`displayValue` of one audit per topic. Audits are read one by one by id, so the other ~150 are never
validated. Lighthouse 13 (October 2025) replaced several audits by "insights"
([Lighthouse 13 notes](https://developer.chrome.com/blog/lighthouse-13-0)); the newer id is tried
first and the older one second:

| Topic         | Audits, newest first                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------- |
| Page weight   | `total-byte-weight`                                                                                 |
| Images        | `image-delivery-insight`, `uses-optimized-images`, `modern-image-formats`, `uses-responsive-images` |
| Fonts         | `font-display-insight`, `font-display`                                                              |
| Unused JS     | `unused-javascript`                                                                                 |
| Unused CSS    | `unused-css-rules`                                                                                  |
| HTML delivery | `document-latency-insight` (compression, server response and redirects), `uses-text-compression`    |
| Cache         | `use-cache-insight`, `uses-long-cache-ttl`                                                          |

Real visitors' data comes from `loadingExperience`, or from `originLoadingExperience` when the page has
none; `origin_fallback` marks the site-wide case. Its categories are `FAST`, `AVERAGE` and `SLOW`;
`NONE` and anything else become unknown. Lighthouse's own texts are cleaned of control characters and
cut at 120 characters. A final URL that is not http(s) and a version that is not digits and dots are
dropped.

400, 403, 429, 5xx, a deadline (60 s per call), an answer over 8 MB, JSON that does not parse, an
unexpected shape and a run where Google could not load the page (`runtimeError`, its code shown only
when it is a plain code) all become "not checked" with the reason, in Portuguese.

### 3. The speed area

| Check                             | Reads                               | Fails                                             |
| --------------------------------- | ----------------------------------- | ------------------------------------------------- |
| `performance/lab-score`           | score on the phone and the computer | below 50: high; 50 to 89: medium                  |
| `performance/lab-core-web-vitals` | lab LCP and CLS, phone first        | above "poor": medium; "needs improvement": low    |
| seven topics (table above)        | the audit's score, phone first      | below 0.9: low (images and HTML delivery: medium) |
| `performance/field-data`          | real visitors, phone first          | `SLOW`: medium; `AVERAGE`: low                    |

- The bands 0–49, 50–89 and 90–100 are Lighthouse's
  ([performance scoring](https://developer.chrome.com/docs/lighthouse/performance/performance-scoring)).
  LCP is good up to 2,500 ms and poor above 4,000 ms; CLS good up to 0.1 and poor above 0.25; INP good
  up to 200 ms and poor above 500 ms ([About PageSpeed Insights](https://developers.google.com/speed/docs/insights/v5/about)).
  Those ranges are written for field data, real visitors. The lab check uses them only as a
  reference for one simulated load: Google states no ranges of its own for lab LCP and CLS.
- **Nothing is critical**: that stays for a site that is down, unsafe or out of Google.
- **Lab and field are kept apart.** Every lab finding says it is one simulated load that varies between
  runs; the field finding says it is real visitors of the last 28 days, and when it is the whole site's.
  A site Google has too few visits for has no field data: that says nothing about it, so it is "not
  checked" and costs nothing. INP exists only in field data, so it is never shown as a lab number.
- **Anchor.** `AREA_ANCHOR.performance` is `performance/lab-score`. Without a key, or without any
  answer, every check is "not checked" with the same one-line reason (how to get a key, or what Google
  answered), the area has no score and the overall score does not change. When only one strategy
  answered, it is graded and the other is listed as not checked.
- A not-checked speed finding carries the neutral name of the check ("Velocidade para visitantes
  reais"), never the problem title, which would state what nobody measured.

### 4. No screenshot from PageSpeed

The response schema in the reference documents no screenshot field; the release notes only mention a
new location for `full-page-screenshot` in Lighthouse 10. Reading one would mean trusting an
undocumented field and holding megabytes of base64, so the report keeps its screenshots from `--full`
and none comes from PageSpeed.

## Known limits

- **Quota and price are not stated here.** The pages we read give no number for queries per day or per
  minute, with or without a key, and do not say the key is free. The README tells the owner to check
  quota and billing on Google's console screen before using it.
- **Field data may leave this API.** The get-started page says Google plans to stop including
  Chrome User Experience Report data in it and points to the CrUX API instead; no date is given. The
  report says so in the area's note. When it happens, the field check will be "not checked" on every
  site, and the area keeps its lab score.
- **We depend on Google.** Google's servers load the page twice (phone, computer); a site that blocks
  Google, or a Google outage, leaves the area not checked. The lab score varies between runs, and
  Lighthouse versions change the audits: an id that disappears makes that topic "not checked", never
  wrong.
- **The Worker (Phase 3) has 10 ms of CPU per call.** Parsing a Lighthouse JSON of several megabytes
  may not fit. The API's reference does not document a `fields` parameter that would shrink the
  answer, so the Worker will have to confirm one, split the work, or leave speed to the CLI. The core
  and the checks are already small: they read a few numbers.
- **No pass mark for a single audit is documented.** Google states the 90 band for categories and
  metrics; using `score ≥ 0.9` for one audit is our choice.
- **Not confirmed in official documentation:** the field metric keys `LARGEST_CONTENTFUL_PAINT_MS` and
  `CUMULATIVE_LAYOUT_SHIFT_SCORE` (the reference lists the metrics map without its keys; only
  `INTERACTION_TO_NEXT_PAINT` appears in an official example), the unit of the CLS percentile (so it is
  never shown as a number), `numericValue` on audits (Lighthouse's format, not listed by the PageSpeed
  reference), the error body `{ error: { message } }` and which status Google gives each failure.
  The two reference pages also give different hosts (`www.googleapis.com` and
  `pagespeedonline.googleapis.com`); we use the first, from the v5 reference and the get-started page.
  A wrong assumption makes a check "not checked", never a false problem.
- **Not tested against the real API.** No call was made in this phase: there is no key yet. The
  fixtures are built from the documented shape, not copied from a site's answer. The first run with
  the owner's key must confirm the field keys, the audit ids and the size of a real answer.

## Consequences

- A run with a key makes two more requests, to Google only, and usually waits tens of seconds more.
- Without a key nothing changes for the user except one folded "not checked" line that says how to
  get one; the README has the steps in English and Portuguese.
- No new dependency: zod and the polite HTTP client were already there.
