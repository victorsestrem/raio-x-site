import type { MxRecord } from "./ports.js";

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
  /** Internal pages skipped because robots.txt disallows them. */
  readonly disallowedByRobots: readonly string[];
  readonly failures: readonly CollectionFailure[];
}
