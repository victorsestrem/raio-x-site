import type {
  AccessibilityAudit,
  BrowserConsoleEntry,
  BrowserCookie,
  BrowserEngine,
  BrowserRequestRecord,
  BrowserScript,
  CookieNotice,
  LayoutMeasures,
  MxRecord,
  PageSpeedResult,
  PageSpeedStrategy,
} from "./ports.js";

/**
 * What the collector saw, frozen in time. Checks are pure functions over a snapshot, which is what
 * makes them testable offline with a saved fixture. Everything here is plain JSON: a snapshot can be
 * stored, sent between Worker calls and loaded back unchanged.
 */

export interface HeadingSnapshot {
  readonly level: 1 | 2 | 3 | 4 | 5 | 6;
  readonly text: string;
}

/**
 * The parts of an HTML page the checks read, extracted once at collection time. Parsing once keeps
 * each check cheap (the Worker has 10 ms of CPU per call) and keeps the checks free of a parser.
 * Text is trimmed with whitespace collapsed; `null` means "not present in the page".
 */
export interface PageDocument {
  readonly lang: string | null;
  /** Text of the first `<title>`. */
  readonly title: string | null;
  readonly titleCount: number;
  readonly metaDescription: string | null;
  /** `content` of `<meta name="robots">`, lower-cased. */
  readonly metaRobots: string | null;
  /** `href` of the first `<link rel="canonical">`, as written in the page. */
  readonly canonical: string | null;
  readonly headings: readonly HeadingSnapshot[];
  /** Absolute http(s) URLs of `<a href>`, without fragment, deduplicated, in page order. */
  readonly links: readonly string[];
  /** `href` of every `<link rel>` that contains `icon`, as written in the page. */
  readonly icons: readonly string[];
  /** `og:*` properties, first value wins. */
  readonly openGraph: Readonly<Record<string, string>>;
  /** `twitter:*` meta tags, first value wins. */
  readonly twitter: Readonly<Record<string, string>>;
  /** Raw text of every `<script type="application/ld+json">`. */
  readonly jsonLd: readonly string[];
  /** `content` of the first `<meta name="generator">` (WordPress, Wix, Ghost…), trimmed. */
  readonly generator: string | null;
  /** Every `<form>`, in page order (capped). */
  readonly forms: readonly FormSnapshot[];
  /**
   * What the page loads: `<img src>`, `<script src>`, `<link rel="stylesheet">` and `<iframe src>`,
   * absolute http(s) URLs without fragment, deduplicated, in page order (capped).
   */
  readonly resources: readonly ResourceRef[];
  /** `id` values used more than once in the page (capped). */
  readonly duplicateIds: readonly string[];
  /**
   * HTML comments, IE conditional comments and empty ones left out. Only the count is kept: the
   * report says comments exist, it never copies what someone wrote in them.
   */
  readonly commentCount: number;
  /** Links whose text or address speaks of privacy, cookies or personal data (capped). */
  readonly privacyLinks: readonly LinkText[];
  readonly sales: SalesSignals;
}

/** What a page offers to someone who wants to buy, as the HTML shows it. */
export interface SalesSignals {
  /** A link or button that opens a conversation; one that only shares the page does not count. */
  readonly whatsapp: boolean;
  /** Digits of the numbers in `tel:` and WhatsApp links (capped). */
  readonly clickablePhones: readonly string[];
  readonly phoneLink: boolean;
  /** Phone numbers in the text, as written (capped). */
  readonly writtenPhones: readonly string[];
  readonly emailLink: boolean;
  /** A form to write to the business: search, sign-in and newsletter forms are left out. */
  readonly contactForm: boolean;
  /** The first link or button that asks the visitor to act ("Peça pelo WhatsApp"). */
  readonly callToAction: string | null;
  readonly address: boolean;
  readonly map: boolean;
  readonly openingHours: boolean;
  readonly testimonials: boolean;
  /** The structured data describes a business: opening hours, price range or offers. */
  readonly businessData: boolean;
  /** Which words of a business show up in the title, description, headings, links and buttons. */
  readonly businessWords: readonly string[];
}

export interface LinkText {
  /** Absolute http(s) URL, without fragment. */
  readonly url: string;
  /** What the link says, cut; empty for an image without description. */
  readonly text: string;
}

export interface FormSnapshot {
  /** Absolute URL the form submits to; the page URL when `action` is missing or empty. */
  readonly action: string;
  /** `get` or `post` (lower-cased; anything else is kept as written). */
  readonly method: string;
}

export type ResourceKind = "image" | "script" | "stylesheet" | "iframe";

export interface ResourceRef {
  readonly kind: ResourceKind;
  readonly url: string;
}

export interface PageSnapshot {
  /** The URL the collector asked for. */
  readonly requestedUrl: string;
  /** Final URL after redirects. */
  readonly url: string;
  readonly status: number;
  /** Header names lower-cased. */
  readonly headers: Readonly<Record<string, string>>;
  /** The body when the response is HTML, otherwise empty. */
  readonly html: string;
  readonly bodyTruncated: boolean;
  /** Every URL visited before `url`, in order. */
  readonly redirects: readonly string[];
  readonly elapsedMs: number;
  /** `null` when the response is not HTML. */
  readonly document: PageDocument | null;
}

/** A small text file at a well-known place (`robots.txt`, `sitemap.xml`). */
export interface TextResource {
  readonly url: string;
  readonly status: number;
  readonly contentType: string | null;
  readonly body: string;
}

export interface SitemapSnapshot extends TextResource {
  /** `urlset` (pages), `sitemapindex` (list of sitemaps) or `invalid` (not a sitemap). */
  readonly kind: "urlset" | "sitemapindex" | "invalid";
  /** Every `<loc>`, in order. */
  readonly locations: readonly string[];
}

/** One request made only to learn where an address leads (http→https, www vs. bare domain). */
export interface RedirectProbe {
  readonly requestedUrl: string;
  /** `null` when the request failed; `error` says why. */
  readonly finalUrl: string | null;
  readonly status: number | null;
  readonly redirects: readonly string[];
  readonly error: string | null;
}

export interface DnsSnapshot {
  readonly hostname: string;
  /** `null` when the lookup failed (not when the name has no records: that is `[]`). */
  readonly txt: readonly string[] | null;
  readonly mx: readonly MxRecord[] | null;
  /** TXT records of `_dmarc.<hostname>`; `null` when the lookup failed. */
  readonly dmarc: readonly string[] | null;
}

/** The TLS certificate the site presented, as an optional `TlsInspector` port saw it. */
export interface TlsCertificateInfo {
  readonly hostname: string;
  /** Issuer organization or common name, e.g. "Let's Encrypt". */
  readonly issuer: string;
  /** ISO 8601. */
  readonly validFrom: string;
  /** ISO 8601. */
  readonly validTo: string;
  /** Negotiated protocol, e.g. `TLSv1.3`. */
  readonly protocol: string | null;
  /** True when the chain is trusted and the certificate matches the host name. */
  readonly trusted: boolean;
  /** Why the certificate is not trusted (`CERT_HAS_EXPIRED`…), `null` when trusted. */
  readonly trustError: string | null;
}

/**
 * - `inspected`: the certificate was read.
 * - `unavailable`: this runtime has no `TlsInspector` (the Worker), so it was never tried.
 * - `failed`: the inspector tried and could not read it.
 */
export type TlsSnapshot =
  | { readonly kind: "inspected"; readonly certificate: TlsCertificateInfo }
  | { readonly kind: "unavailable"; readonly reason: string }
  | { readonly kind: "failed"; readonly reason: string };

/** Registration data of the domain, read from RDAP (the successor of WHOIS). */
export interface RdapSnapshot {
  /** The domain that was looked up (registrable domain, e.g. `example.com.br`). */
  readonly domain: string;
  /** ISO 8601 expiration date, `null` when the registry does not publish one or the lookup failed. */
  readonly expiresAt: string | null;
  /** Why the lookup failed, `null` on success. */
  readonly error: string | null;
}

/**
 * - `internal`: an `<a href>` on the site's own host.
 * - `external`: an `<a href>` to another host.
 * - `resource`: something a page loads (image, script, stylesheet, iframe), on any host.
 */
export type LinkKind = "internal" | "external" | "resource";

/** One link or resource checked with HEAD (GET only when HEAD is refused). */
export interface LinkResult {
  readonly url: string;
  readonly kind: LinkKind;
  /** The first page that shows it. */
  readonly foundOn: string;
  readonly method: "HEAD" | "GET";
  /** `null` when no response arrived; `errorKind` says why. */
  readonly status: number | null;
  readonly finalUrl: string | null;
  /** Redirect hops before the final answer. */
  readonly redirects: number;
  readonly errorKind: "network" | "timeout" | "blocked" | "invalid-url" | "unavailable" | null;
  readonly error: string | null;
}

export interface LinkCheckSnapshot {
  readonly results: readonly LinkResult[];
  /** Links found but not requested because a ceiling (count or total time) was reached, per kind. */
  readonly skippedOverLimit: Readonly<Record<LinkKind, number>>;
  /** Internal links not requested because robots.txt disallows them. */
  readonly skippedByRobots: readonly string[];
}

/** The six screen sizes of the report (ESCOPO, section 3). */
export type ViewportId =
  | "phone-portrait"
  | "phone-landscape"
  | "tablet-portrait"
  | "tablet-landscape"
  | "laptop"
  | "desktop";

/** One page opened in one screen size by the optional browser. */
export interface BrowserVisitSnapshot {
  /** The page the collector had already read and asked the browser to open. */
  readonly pageUrl: string;
  /** URL after redirects; `null` when the visit failed. */
  readonly finalUrl: string | null;
  readonly viewport: ViewportId;
  readonly width: number;
  readonly height: number;
  /** `null` when the visit failed before a browser was chosen. */
  readonly engine: BrowserEngine | null;
  /** Why the preferred engine was not used; `null` when it was. */
  readonly engineNote: string | null;
  /** What the `ScreenshotStore` returned (a relative path); `null` when no print was saved. */
  readonly screenshot: string | null;
  readonly layout: LayoutMeasures | null;
  readonly console: readonly BrowserConsoleEntry[];
  readonly requests: readonly BrowserRequestRecord[];
  readonly requestsTruncated: boolean;
  /** Names and domains only, never values. */
  readonly cookies: readonly BrowserCookie[];
  readonly cookiesTruncated: boolean;
  readonly cookieNotice: CookieNotice | null;
  readonly scripts: readonly BrowserScript[];
  /** Once on a phone and once on a computer per page; `null` in the other sizes. */
  readonly accessibility: AccessibilityAudit | null;
  /** Why the visit failed (timeout, blocked, crashed); `null` on success. */
  readonly error: string | null;
}

/**
 * - `collected`: the browser ran; failed visits are recorded with their `error`.
 * - `unavailable`: a browser was asked for and could not start (Playwright or the browser binary
 *   is not installed). `reason` says what to install.
 */
export type BrowserSnapshot =
  | { readonly kind: "collected"; readonly visits: readonly BrowserVisitSnapshot[] }
  | { readonly kind: "unavailable"; readonly reason: string };

/** One PageSpeed analysis: the compact result, or why there is none. */
export interface PageSpeedRun {
  readonly strategy: PageSpeedStrategy;
  readonly result: PageSpeedResult | null;
  /** Why there is no result (quota, timeout, Google could not load the page); `null` with one. */
  readonly error: string | null;
}

/** What PageSpeed said about the start page, on a phone and on a computer. */
export interface PerformanceSnapshot {
  /** The page sent to PageSpeed: the start page, after redirects. */
  readonly url: string;
  readonly runs: readonly PageSpeedRun[];
}

/** A URL the collector wanted to read and could not, with the reason. */
export interface CollectionFailure {
  readonly url: string;
  readonly reason: string;
}

export interface SiteSnapshot {
  /** Normalized URL the analysis started from (see `parseTargetUrl`). */
  readonly targetUrl: string;
  /** ISO 8601 timestamp of the collection. */
  readonly collectedAt: string;
  /** The start page first, then internal pages in the order they were read. */
  readonly pages: readonly PageSnapshot[];
  /** `null` when the request failed; a 404 is a resource with `status: 404`. */
  readonly robotsTxt: TextResource | null;
  /** `null` when no sitemap could be fetched at all. */
  readonly sitemap: SitemapSnapshot | null;
  /** `http://` version of the start page: should redirect to https. */
  readonly httpProbe: RedirectProbe | null;
  /** The www / bare-domain twin of the start page: both should end on the same host. */
  readonly hostTwinProbe: RedirectProbe | null;
  readonly dns: DnsSnapshot | null;
  /** `null` when the collection did not get that far (the start page is not https, for example). */
  readonly tls: TlsSnapshot | null;
  readonly rdap: RdapSnapshot | null;
  /** `null` when links were not checked in this run. */
  readonly links: LinkCheckSnapshot | null;
  /** `null` when the browser was not asked for (the CLI without `--full`, for example). */
  readonly browser: BrowserSnapshot | null;
  /** `null` when PageSpeed was not asked: there is no API key in this run. */
  readonly performance: PerformanceSnapshot | null;
  /** Internal pages skipped because robots.txt disallows them. */
  readonly disallowedByRobots: readonly string[];
  readonly failures: readonly CollectionFailure[];
}
