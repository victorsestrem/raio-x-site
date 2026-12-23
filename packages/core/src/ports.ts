import type { Result } from "./result.js";

/**
 * Ports: the only way the core talks to the outside world. Adapters (Cloudflare Worker, Node CLI,
 * tests) implement them. Interfaces only — no implementation lives in this package.
 */

export interface HttpRequest {
  readonly url: string;
  /**
   * `POST` exists only for public JSON APIs the engine queries (OSV). Nothing ever posts to the
   * website being analyzed: the collector only sends GET and HEAD.
   */
  readonly method: "GET" | "HEAD" | "POST";
  /** Request body, `POST` only. */
  readonly body?: string;
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * Deadline for the network time of the whole request, redirects included. Waiting for the
   * per-host pace does not count against it.
   */
  readonly timeoutMs: number;
  /**
   * Asked before each redirect hop is requested. Returns why the hop must not be followed (for
   * example, robots.txt disallows it) or `null` to follow it. A refused hop ends the request with a
   * `blocked` error and nothing is sent to that address.
   */
  readonly refuseRedirect?: (url: string) => string | null;
}

export interface HttpResponse {
  /** Final URL after redirects. */
  readonly url: string;
  readonly status: number;
  /**
   * Header names lower-cased. Repeated headers are joined with `", "`, except `set-cookie`, whose
   * values are joined with a line break (cookie values may contain commas).
   */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  /** True when the body was cut at the adapter's size limit. */
  readonly bodyTruncated: boolean;
  /** Every URL visited before `url`, in order. */
  readonly redirects: readonly string[];
  /** Wall-clock time of the whole request, redirects included. */
  readonly elapsedMs: number;
}

/**
 * Polite HTTP: implementations must rate-limit per host, refuse forbidden (hidden) paths and refuse
 * private, loopback and link-local addresses on every hop (SSRF protection). Honouring robots.txt
 * beyond the first page is the collector's job, because only it knows which page is the first.
 */
export interface HttpClient {
  request(request: HttpRequest): Promise<Result<HttpResponse>>;
}

export interface MxRecord {
  readonly exchange: string;
  readonly priority: number;
}

export interface DnsResolver {
  resolveTxt(hostname: string): Promise<Result<readonly string[]>>;
  resolveMx(hostname: string): Promise<Result<readonly MxRecord[]>>;
  resolveAddresses(hostname: string): Promise<Result<readonly string[]>>;
}

/**
 * The second half of SSRF protection: resolves a host name and refuses it when any address is
 * private, loopback, link-local or otherwise reserved. Each runtime has its own implementation
 * (Node.js now, the Worker in Phase 3), because how a host is resolved before connecting differs.
 */
export interface AddressGuard {
  assertPublic(hostname: string): Promise<Result<void>>;
}

export interface TlsCertificate {
  readonly issuer: string;
  readonly validFrom: Date;
  readonly validTo: Date;
  readonly protocol: string | null;
  readonly trusted: boolean;
  readonly trustError: string | null;
}

/**
 * Reads the TLS certificate a host presents on port 443. Optional: the Cloudflare Worker cannot open
 * raw TLS sockets, so there the certificate checks report `not-checked`. Implementations must refuse
 * private addresses like the HTTP client does.
 */
export interface TlsInspector {
  inspect(hostname: string, timeoutMs: number): Promise<Result<TlsCertificate>>;
}

export interface Clock {
  now(): Date;
}

export interface Logger {
  debug(message: string, context?: Readonly<Record<string, unknown>>): void;
  info(message: string, context?: Readonly<Record<string, unknown>>): void;
  warn(message: string, context?: Readonly<Record<string, unknown>>): void;
  error(message: string, context?: Readonly<Record<string, unknown>>): void;
}

/** A screen size, in CSS pixels. */
export interface Viewport {
  readonly width: number;
  readonly height: number;
}

/** The browser engines the CLI can drive. WebKit is the engine of every iPhone browser. */
export type BrowserEngine = "chromium" | "webkit";

export interface BrowserVisitRequest {
  readonly url: string;
  readonly viewport: Viewport;
  /** Phone and tablet sizes: touch, mobile viewport meta tag honoured. */
  readonly mobile: boolean;
  /** The engine to use when it is installed; implementations fall back and say so. */
  readonly preferredEngine: BrowserEngine;
  /** Wall-clock deadline for the whole visit: load, settle, measure and screenshot. */
  readonly timeoutMs: number;
  /** Keep the bodies of the scripts the page loads (for the exposed-key check). */
  readonly captureScripts: boolean;
  /** Run the accessibility rules on the page, last of all (slower: seconds on a big page). */
  readonly auditAccessibility: boolean;
}

/** One message the page wrote to its console, or an uncaught exception. */
export interface BrowserConsoleEntry {
  readonly kind: "error" | "warning" | "uncaught";
  /** As the page wrote it: untrusted text, cleaned and cut before it is shown. */
  readonly text: string;
}

/**
 * One request the page made. `blocked` means our own SSRF rule refused it before it left the
 * machine (a private, loopback, link-local or metadata address); `failed` means it was sent and
 * did not get an answer.
 */
export interface BrowserRequestRecord {
  readonly url: string;
  /** Playwright's resource type: `document`, `script`, `image`, `fetch`, `websocket`… */
  readonly resourceType: string;
  readonly outcome: "allowed" | "blocked" | "failed";
  readonly reason: string | null;
}

/** The body of one script the page loaded, capped. */
export interface BrowserScript {
  readonly url: string;
  readonly body: string;
  readonly truncated: boolean;
}

/** An element a finger is meant to tap (link, button, field) that is visible at load. */
export interface TapTargetMeasure {
  /** Short description: tag plus visible text or label, cut by the page script. */
  readonly label: string;
  readonly width: number;
  readonly height: number;
}

export interface SmallTextMeasure {
  readonly text: string;
  readonly fontSizePx: number;
}

/**
 * What the layout looked like right after load, before any interaction. Measured by a script the
 * adapter runs in the page; every number is validated on our side, because the page could lie.
 */
export interface LayoutMeasures {
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  /** Width of the whole document; more than the viewport means sideways scrolling. */
  readonly scrollWidth: number;
  readonly scrollHeight: number;
  /** Visible tap targets, excluding links inside running text. */
  readonly tapTargetCount: number;
  /** Tap targets smaller than 48 × 48 px, as many as `tapTargetCount` at most (list capped). */
  readonly smallTapTargetCount: number;
  readonly smallTapTargets: readonly TapTargetMeasure[];
  /** Visible text elements set below 12 px (list capped). */
  readonly smallTextCount: number;
  readonly smallText: readonly SmallTextMeasure[];
  /** The fixed or sticky element covering most of the screen at load, if any. */
  readonly largestOverlay: { readonly label: string; readonly coverage: number } | null;
  /** A visible menu button or navigation that fits the screen; `proof` says which. */
  readonly mobileMenu: { readonly present: boolean; readonly proof: string | null };
  /** The first element that looks like the main call to action, with its distance from the top. */
  readonly primaryAction: { readonly label: string; readonly top: number } | null;
}

/** How much a problem gets in the way of people with a disability, as axe-core rates it. */
export type AccessibilityImpact = "critical" | "serious" | "moderate" | "minor";

/** One WCAG rule with something to say about the page. */
export interface AccessibilityRuleResult {
  /** axe-core rule id, e.g. `color-contrast`. */
  readonly ruleId: string;
  readonly impact: AccessibilityImpact | null;
  /** How many elements. */
  readonly count: number;
  /** CSS selectors of the first few, cut. */
  readonly targets: readonly string[];
}

/**
 * What the automatic accessibility rules (WCAG 2.0, 2.1 and 2.2, levels A and AA) found. `failed`
 * means they could not run on this page; it never fails the visit.
 */
export type AccessibilityAudit =
  | {
      readonly kind: "audited";
      /** Name and version of the rules engine, e.g. `axe-core 4.14.1`. */
      readonly engine: string;
      readonly violations: readonly AccessibilityRuleResult[];
      /** Rules the engine could not decide: a person has to look. */
      readonly needsReview: readonly AccessibilityRuleResult[];
    }
  | { readonly kind: "failed"; readonly reason: string };

/** A cookie the browser holds after the page opened. Its value is never read into the snapshot. */
export interface BrowserCookie {
  readonly name: string;
  readonly domain: string;
}

/** A button of the cookie notice, with what decides how much it stands out. */
export interface NoticeButton {
  readonly label: string;
  readonly width: number;
  readonly height: number;
  readonly fontSizePx: number;
  /** It has a background or a border of its own; otherwise it looks like plain text. */
  readonly looksLikeButton: boolean;
}

/**
 * The cookie notice on the screen right after load, before any interaction.
 *
 * - `none`: nothing that looks like one was seen.
 * - `unreadable`: something is there, in an iframe or a closed shadow root we cannot look into, or
 *   in a box on the screen that speaks of cookies with no button we recognize (`no-buttons`).
 * - `seen`: read. `accept` and `reject` are the buttons of its first screen only.
 */
export type CookieNotice =
  | { readonly kind: "none" }
  | {
      readonly kind: "unreadable";
      readonly where: "iframe" | "closed-shadow-root" | "no-buttons";
    }
  | {
      readonly kind: "seen";
      /** The consent tool, when its markup is a known one. */
      readonly tool: string | null;
      readonly accept: NoticeButton | null;
      readonly reject: NoticeButton | null;
      /** It has a button that only closes it, which says nothing about what was chosen. */
      readonly close: boolean;
      /** Labels of its other visible buttons, the ones we cannot tell what they do (capped). */
      readonly others: readonly string[];
      /** Labels of the optional choices that come already ticked. */
      readonly preTicked: readonly string[];
      /** The text says that only necessary cookies are used, so there is nothing to refuse. */
      readonly necessaryOnly: boolean;
      /** Text that reads as a refusal with no sign of being clickable: it may be the refusal. */
      readonly unmarkedReject: string | null;
    };

export interface BrowserVisit {
  /** URL after redirects. */
  readonly finalUrl: string;
  readonly engine: BrowserEngine;
  /** Why the preferred engine was not used (`WebKit não instalado…`), `null` when it was. */
  readonly engineNote: string | null;
  /** PNG of the page, as tall as the document up to the adapter's cap. */
  readonly screenshot: Uint8Array;
  readonly layout: LayoutMeasures;
  readonly console: readonly BrowserConsoleEntry[];
  readonly requests: readonly BrowserRequestRecord[];
  /** The page made more requests than the adapter records. */
  readonly requestsTruncated: boolean;
  /** Everything stored in this run, in a session that started empty and never accepted anything. */
  readonly cookies: readonly BrowserCookie[];
  /** The page stored more cookies than the adapter lists. */
  readonly cookiesTruncated: boolean;
  /** `null` when the page gave an answer that makes no sense. */
  readonly cookieNotice: CookieNotice | null;
  readonly scripts: readonly BrowserScript[];
  /** `null` when the visit was not asked to audit. */
  readonly accessibility: AccessibilityAudit | null;
}

/**
 * A real browser, driven without clicking, typing, scrolling or accepting anything: it opens a page
 * in a screen size and reports what a visitor would see. Optional — the CLI has it only with
 * `--full` and Playwright installed; the Worker gets its own implementation in Phase 3. Every
 * request the page makes must go through the same SSRF rules as the HTTP client.
 */
export interface BrowserPage {
  visit(request: BrowserVisitRequest): Promise<Result<BrowserVisit>>;
  /** Closes every browser process. Idempotent; safe to call after an error. */
  close(): Promise<void>;
}

/**
 * Where screenshots go: files next to the report on the CLI. Returns the reference the report
 * prints (a relative path), never the image itself — reports never carry base64.
 */
export interface ScreenshotStore {
  save(name: string, png: Uint8Array): Promise<Result<string>>;
}

export interface VulnerablePackage {
  readonly ecosystem: "npm";
  readonly name: string;
  readonly version: string;
}

export interface PublicVulnerability {
  /** OSV id, e.g. `GHSA-gxr4-xjj5-5px2`. */
  readonly id: string;
  /** CVE and other aliases. */
  readonly aliases: readonly string[];
  readonly summary: string | null;
  /** Severity as the advisory database labels it (`HIGH`, `MODERATE`…), when it does. */
  readonly severity: string | null;
}

/** A public database of known vulnerabilities by package version (OSV on the CLI). */
export interface VulnerabilityDb {
  lookup(pkg: VulnerablePackage): Promise<Result<readonly PublicVulnerability[]>>;
}

/** The two ways PageSpeed Insights loads a page: an emulated phone or a computer. */
export type PageSpeedStrategy = "mobile" | "desktop";

/**
 * What Lighthouse measured in Google's lab: one simulated load, not a real visitor. `null` when the
 * answer did not carry the value.
 */
export interface LabMeasures {
  /** Performance score, 0–100. */
  readonly score: number | null;
  readonly lcpMs: number | null;
  readonly cls: number | null;
  readonly totalBytes: number | null;
}

/** A topic of the page's weight that Lighthouse rates, each read from one audit. */
export type PageSpeedTopic =
  "page-weight" | "images" | "fonts" | "unused-javascript" | "unused-css" | "compression" | "cache";

/** One Lighthouse audit about a topic, with its rating. */
export interface PageSpeedAudit {
  readonly topic: PageSpeedTopic;
  /** Lighthouse audit id, e.g. `image-delivery-insight`. */
  readonly auditId: string;
  /** 0–1, as Lighthouse rates it. */
  readonly score: number;
  /** Lighthouse's own short summary ("Economia estimada de 120 KiB"), cut; untrusted text. */
  readonly displayValue: string | null;
}

/** How Google rates a metric from real visitors. */
export type FieldCategory = "fast" | "average" | "slow";

export interface FieldMetric {
  /** In milliseconds for LCP and INP; `null` for CLS, whose unit the answer does not document. */
  readonly percentileMs: number | null;
  readonly category: FieldCategory | null;
}

/**
 * Real visitors, from the Chrome User Experience Report, when Google has enough of them. `origin`
 * means the page had too few and Google answered for the whole site.
 */
export interface FieldData {
  readonly scope: "page" | "origin";
  readonly overall: FieldCategory | null;
  readonly lcp: FieldMetric | null;
  readonly inp: FieldMetric | null;
  readonly cls: FieldMetric | null;
}

/** The compact picture kept from one PageSpeed answer; the rest of the JSON is dropped. */
export interface PageSpeedResult {
  readonly strategy: PageSpeedStrategy;
  /** The page Lighthouse ended on, after redirects. */
  readonly finalUrl: string | null;
  readonly lighthouseVersion: string | null;
  readonly lab: LabMeasures;
  /** The topics Lighthouse rated in this run, at most one audit each. */
  readonly audits: readonly PageSpeedAudit[];
  readonly field: FieldData | null;
}

/**
 * Google PageSpeed Insights: Lighthouse run by Google on a public page. Optional — it needs an API
 * key, which only the edge (the CLI, later the Worker) reads. Implementations must send only a URL
 * that passed the same public-address rules as the HTTP client, and must never let the key appear
 * in an error, a log or a result.
 */
export interface PageSpeedClient {
  analyze(url: string, strategy: PageSpeedStrategy): Promise<Result<PageSpeedResult>>;
}

/**
 * Everything a check may use. `browser` and `screenshots` are absent when no browser is available;
 * `tls` is absent where raw TLS sockets are not allowed (the Worker); `vulnerabilities` is absent
 * where no advisory database is wired;
 * `pagespeed` is absent without an API key.
 */
export interface Ports {
  readonly http: HttpClient;
  readonly dns: DnsResolver;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly browser?: BrowserPage;
  readonly screenshots?: ScreenshotStore;
  readonly tls?: TlsInspector;
  readonly vulnerabilities?: VulnerabilityDb;
  readonly pagespeed?: PageSpeedClient;
}
