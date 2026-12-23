# ADR 0006 — Accessibility, privacy and sales checks

- **Status:** accepted
- **Date:** 2026-12-21

## Context

Phase 2b adds three areas to the report: can everyone use the page, what does it do with a visitor's
data before they accept anything, and does it help someone to buy. The first two need the browser of
[ADR 0005](0005-optional-browser-port-and-playwright.md); the third is readable from the HTML.

All three are easy to get wrong in the same way: by stating more than was seen. An accessibility
scanner that says "accessible", a privacy scanner that says "illegal", or a sales check that punishes a
personal blog for having no opening hours would each be worse than no check. The ethics rules still
hold: the browser only looks, and never clicks, accepts, fills in or scrolls.

## Decision

### 1. axe-core, run inside the page the browser already opened

[axe-core](https://github.com/dequelabs/axe-core) 4.14.1 (MPL-2.0, used unmodified as a dependency) is an **optional
dependency** of the adapters, loaded with a dynamic `import()` only when an audit is asked for. It is
injected by script evaluation, not by a `<script>` tag, so a page with a strict CSP is audited too, and
nothing is added to the page's requests.

It runs **last**, after the layout measures and the screenshot, on two sizes of each page: phone
portrait and laptop. The rules are WCAG 2.0, 2.1 and 2.2, levels A and AA. A deadline, an exception or
an answer in an unexpected shape becomes "not checked" with the reason; the page being audited is hostile until proven otherwise, so its answer is checked against a schema before it is used. The size limits apply only once the answer has reached Node.js (see Known limits).

| axe-core impact        | Our severity |
| ---------------------- | ------------ |
| `critical`             | high         |
| `serious`              | medium       |
| `moderate`, `minor`    | low          |
| none given by the rule | low          |

One step lower than the names suggest, because our `critical` is kept for a site that is down, unsafe
or out of Google. Eight groups of rules have their own text in plain Portuguese; the others share one
finding that lists them. Elements axe-core is unsure about (`incomplete`) are listed for a person to
check and cost nothing.

The report always says that an automatic check finds
[about 57% of the problems](https://github.com/dequelabs/axe-core),
and never that a page is accessible.

### 2. Privacy: only what a request or a cookie proves

A tracker is reported when, in a clean session where nothing was touched, **a request that sends data
was answered** or **a cookie only that tool writes exists**. A cookie travels through the code as name and domain;
its value is dropped in the adapter and never reaches the snapshot.

| Seen                                                                        | Reported as                    |
| --------------------------------------------------------------------------- | ------------------------------ |
| Ad tracker (Google Ads, Meta, TikTok, LinkedIn) sent data or wrote a cookie | high                           |
| Analytics (Google Analytics, Hotjar, Clarity) did                           | medium                         |
| Google Tag Manager, or a tool's script, loaded and sent nothing             | information                    |
| Google ping that says consent is denied (`gcs`), without a cookie           | information                    |
| Any other cookie                                                            | information, listed by name    |
| A tracker's request that was blocked or failed                              | not checked: it proves nothing |
| No tracker, but the list of requests was cut                                | not checked                    |

Addresses are matched by exact host or by a dot before the domain, so `facebook.com.evil.test` is
nobody. Patterns are narrow: an embedded YouTube video also talks to `doubleclick.net`, and that is not
Google Ads.

**Cookie notice.** Its absence is never a problem, since the ANPD guide does not make it mandatory. When there is one
on the first screen, three things are read: a visible way to refuse, similar prominence, and boxes that
come ticked. Prominence is compared only by what anyone can check on the screen: whether both look like
buttons, height (at least 75%) and letter size (at least 85%). Colors are not judged. A notice in an
iframe or a closed shadow root, or a known consent tool that loaded without a notice we recognize, is
"not checked", never "missing". The same goes for a missing refusal: it is reported only when every other button of the notice was recognized. "Dispensar" may be a refusal, so it is quoted and left "not checked", and so is a button without a readable label. A button that is not marked as one (a `<span>` or `<div>`) is recognized by a click attribute, a place in the tab order or the hand cursor. When a short visible text reads as a refusal ("Rejeitar") with none of the three, its handler may come from a script, so the refusal is "not checked", never missing; and a box fixed on the screen, or a dialog, whose text speaks of cookies, with no known tool and no button we recognize, is "not checked", never "nothing showed up" (phase 2c). A button that opens the preferences is not a refusal. Neither is one that closes the notice ("Fechar", "×"), since it does not say what was chosen: with "accept" beside it the finding states just that, and alone it is "not checked".

**Tone.** Findings cite the guide _Cookies e proteção de dados pessoais_ (ANPD, v1.0, Oct 2022) with the page,
and say "goes against the guidance" or "good practice". They never say "illegal", which a test enforces, and the
section states it is not legal advice.

### 3. Sales signals are extracted once, by the collector

`PageDocument.sales` holds what the parser saw: contact links, phones, address, hours, forms,
testimonials, the first call to action. The checks only decide. Every pattern has bounded repetitions, and a
test feeds it text made to slow it down.

- **Nothing is above medium.** A missing item is an opportunity, not a defect.
- **A site must look like a business to be graded**: one strong sign (WhatsApp or phone link, map, business data
  in JSON-LD) or two weak ones (words such as "orçamento" or "encomenda", a price, a phone in the text).
  Otherwise the area has one line of information and no score.
- A `wa.me/?text=…` link shares the page; it is not a contact.
- A page whose HTML is only a container for JavaScript is "not checked".

### 4. Anchors

Accessibility is graded only when its audit ran, and privacy only when the trackers were looked for
(`AREA_ANCHOR`). Without `--full`, a link to a policy would otherwise be worth 100 in privacy.

### 5. Sales stays out of the overall score

The overall score is the mean of the graded areas, except those in `OUT_OF_OVERALL`, which today is only
sales. Nothing in sales is above medium, so in the mean it raised the score of a site that does badly
elsewhere: the badly kept test site went from 35 to 45 by gaining the area. Sales keeps its own score, and
the report says it does not count. With no other area graded, there is no overall score.

## Known limits

- **A hostile page can make Node.js use memory.** What the measuring scripts return is cut to size inside the
  page, with functions the page can replace, and checked again only after the transfer. A page that
  replaced `String.prototype.slice` took the process from 108 to 773 MB. On a person's own computer the cost is one
  failed analysis; **Phase 3 has to limit the answer before the transfer, or isolate the process, before running this
  on a server.**
- **A hostile page can make the notice script slow.** Reading the text around each "accept" button costs a
  layout pass per ancestor: 5,000 nested pairs took 5.7 seconds. The script now looks at 50 candidates at most and answers
  "not checked" when there were more. Opening a similar page went from 3.5 to 1.3 seconds in Chromium, and the visit deadline remains the last resort.
- **Accessibility does not enter iframes**, and pages behind a login or a click are not seen.
- **What a page does later is not seen.** Trackers that wait for a scroll, a click or more than the
  settle time after `load` are missed.
- **Some addresses and selectors were not confirmed in official documentation.** They come from third
  parties or from experience. A mistake there makes the check miss something, or list it as information:
  - Google Ads paths `/ccm/collect`, `/pagead/1p-…`, `/pagead/conversion/` and
    `/pagead/viewthroughconversion/`. The hosts are in Google's
    [CSP guide](https://developers.google.com/tag-platform/security/guides/csp), which does not list paths
    and names country domains only as `www.google.<TLD>`; of those, only `www.google.com.br` is recognized;
  - the digits of `gcs` (Google documents that the parameter exists, not how to read it);
  - TikTok (`analytics.tiktok.com/api/`, cookie `_ttp`) and LinkedIn (`px.ads.linkedin.com`);
  - the hosts of the consent tools, AdOpt (`goadopt.io`) and Privacy Tools (`privacytools.com.br`) among
    them, and the selector of every tool in `cookie-notice.ts`.
- **A tracker proxied through the site's own domain** is recognized only for Google Analytics, by its
  path and property id, or by its cookies.
- **A closed shadow root** is invisible: it is recognized by the name of its host element, when it has
  a telling one. If not, the notice is reported as not seen.
- **Sales signals are read from the HTML.** A WhatsApp button that a script adds is seen only when the HTML
  already carries it in some form.
- **The overall score is a plain mean**, without weights: the security area counts as much as the SEO one, and an area that
  does well still softens one that does badly. With `--full` more areas enter the mean, so its score is not
  comparable with that of a run without it.

## Consequences

- `pnpm install` gets `axe-core` (no dependencies of its own). An install without optional dependencies
  still works, with accessibility reported as not checked.
- A run with `--full` audits each page twice, up to 10 seconds each; on the test pages it takes well under a second.
- A run without `--full` gains the sales area and the policy link.
