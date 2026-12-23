import {
  describeError,
  err,
  ok,
  type CollectionFailure,
  type DnsSnapshot,
  type PageSnapshot,
  type Ports,
  type RdapSnapshot,
  type RedirectProbe,
  type Result,
  type SiteSnapshot,
  type SitemapSnapshot,
  type TargetUrl,
  type TextResource,
  type TlsSnapshot,
} from "@raio-x-site/core";

import { parseDocument } from "./html/parse-document.js";
import { parseSitemap } from "./html/parse-sitemap.js";
import {
  checkLinksBatch,
  finishLinkCheck,
  isLinkCheckDone,
  startLinkCheck,
  type LinkCheckOptions,
} from "./links.js";
import { parseRdapExpiration, parentDomain, RDAP_BASE_URL, registrableGuess } from "./rdap.js";
import { isAllowedByRobots, parseRobots } from "./robots.js";
import { hostTwin, isHtmlContentType, isInternalPage, normalizePageUrl } from "./urls.js";

/** Hard ceiling from the ethics rules (ESCOPO, section 2): never more pages than this. */
export const MAX_PAGES_LIMIT = 15;
export const DEFAULT_TIMEOUT_MS = 10_000;
/** Steps per batch. Each step is one request (two for DNS); redirects add to it. */
export const DEFAULT_STEPS_PER_BATCH = 5;

export interface CollectOptions {
  /** Pages to read, the start page included. 1–15, default 15. */
  readonly maxPages?: number;
  /** Deadline per request. Default 10 s. */
  readonly timeoutMs?: number;
  /** Ceilings of the link check (`collectSnapshot` only). `false` skips it. */
  readonly links?: LinkCheckOptions | false;
}

/** How many RDAP lookups one collection may make while looking for the registrable domain. */
export const MAX_RDAP_ATTEMPTS = 3;

/** The collector's own subset of the ports: `tls` is optional (absent on the Worker). */
export type CollectPorts = Pick<Ports, "http" | "dns" | "tls">;

/** One unit of work. Steps run in queue order; some steps add the next ones. */
export type CollectStep =
  | { readonly kind: "start-page" }
  | { readonly kind: "robots" }
  | { readonly kind: "sitemap"; readonly url: string }
  | { readonly kind: "plan-pages" }
  | { readonly kind: "http-probe" }
  | { readonly kind: "host-twin-probe" }
  | { readonly kind: "dns" }
  | { readonly kind: "tls" }
  | { readonly kind: "rdap"; readonly domain: string; readonly attempt: number }
  | { readonly kind: "page"; readonly url: string };

/**
 * Everything the collection knows so far. Plain JSON on purpose: the Worker stores it between calls
 * (`JSON.stringify` / `JSON.parse`) and resumes with `collectBatch`.
 */
export interface CollectState {
  readonly version: 2;
  readonly targetUrl: string;
  readonly maxPages: number;
  readonly timeoutMs: number;
  readonly startedAt: string;
  readonly queue: readonly CollectStep[];
  readonly startPage: PageSnapshot | null;
  /** Why the start page could not be read. The collection stops there. */
  readonly startPageError: string | null;
  readonly internalPages: readonly PageSnapshot[];
  readonly robotsTxt: TextResource | null;
  readonly sitemap: SitemapSnapshot | null;
  readonly httpProbe: RedirectProbe | null;
  readonly hostTwinProbe: RedirectProbe | null;
  readonly dns: DnsSnapshot | null;
  readonly tls: TlsSnapshot | null;
  readonly rdap: RdapSnapshot | null;
  readonly disallowedByRobots: readonly string[];
  readonly failures: readonly CollectionFailure[];
}

const positiveOr = (value: number | undefined, fallback: number): number =>
  value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;

/** Anything that is not a sensible page count (NaN, Infinity, ≤ 0, > 15) means the ceiling, 15. */
const clampMaxPages = (requested: number | undefined): number => {
  const pages = positiveOr(requested, MAX_PAGES_LIMIT);
  return Math.min(MAX_PAGES_LIMIT, Math.max(1, Math.trunc(pages)));
};

export const startCollection = (
  target: TargetUrl,
  ports: Pick<Ports, "clock">,
  options: CollectOptions = {},
): CollectState => ({
  version: 2,
  targetUrl: target.href,
  maxPages: clampMaxPages(options.maxPages),
  timeoutMs: positiveOr(options.timeoutMs, DEFAULT_TIMEOUT_MS),
  startedAt: ports.clock.now().toISOString(),
  queue: [{ kind: "start-page" }],
  startPage: null,
  startPageError: null,
  internalPages: [],
  robotsTxt: null,
  sitemap: null,
  httpProbe: null,
  hostTwinProbe: null,
  dns: null,
  tls: null,
  rdap: null,
  disallowedByRobots: [],
  failures: [],
});

export const isCollectionDone = (state: CollectState): boolean => state.queue.length === 0;

/**
 * Runs at most `steps` steps and returns the new state. Never throws for an expected failure: a
 * request that fails is recorded in the state and the collection goes on.
 */
export const collectBatch = async (
  state: CollectState,
  ports: CollectPorts,
  steps = DEFAULT_STEPS_PER_BATCH,
): Promise<CollectState> => {
  let current = state;
  for (let done = 0; done < steps && current.queue.length > 0; done++) {
    const [step, ...rest] = current.queue;
    if (step === undefined) break;
    current = await runStep({ ...current, queue: rest }, step, ports);
  }
  return current;
};

/** The snapshot, once the collection is done; the start page error if it could not be read. */
export const finishCollection = (
  state: CollectState,
  ports: Pick<Ports, "clock">,
): Result<SiteSnapshot> => {
  if (state.startPage === null) {
    const reason = state.startPageError ?? "the collection has not run yet";
    return err({ kind: "unavailable", message: `Could not read ${state.targetUrl}: ${reason}` });
  }
  return ok({
    targetUrl: state.targetUrl,
    collectedAt: ports.clock.now().toISOString(),
    pages: [state.startPage, ...state.internalPages],
    robotsTxt: state.robotsTxt,
    sitemap: state.sitemap,
    httpProbe: state.httpProbe,
    hostTwinProbe: state.hostTwinProbe,
    dns: state.dns,
    tls: state.tls,
    rdap: state.rdap,
    links: null,
    browser: null,
    performance: null,
    disallowedByRobots: state.disallowedByRobots,
    failures: state.failures,
  });
};

/**
 * Convenience for runtimes without call limits (the CLI): every batch in one go, then the link
 * check (unless `options.links` is `false`), also in batches.
 */
export const collectSnapshot = async (
  target: TargetUrl,
  ports: CollectPorts & Pick<Ports, "clock">,
  options: CollectOptions = {},
): Promise<Result<SiteSnapshot>> => {
  let state = startCollection(target, ports, options);
  while (!isCollectionDone(state)) {
    state = await collectBatch(state, ports);
  }
  const snapshot = finishCollection(state, ports);
  if (!snapshot.ok || options.links === false) return snapshot;

  let links = startLinkCheck(snapshot.value, {
    timeoutMs: state.timeoutMs,
    ...(options.links ?? {}),
  });
  while (!isLinkCheckDone(links)) {
    links = await checkLinksBatch(links, ports);
  }
  return ok({ ...snapshot.value, links: finishLinkCheck(links) });
};

const runStep = async (
  state: CollectState,
  step: CollectStep,
  ports: CollectPorts,
): Promise<CollectState> => {
  switch (step.kind) {
    case "start-page":
      return readStartPage(state, ports);
    case "robots":
      return readRobots(state, ports);
    case "sitemap":
      return readSitemap(state, step.url, ports);
    case "plan-pages":
      return planPages(state);
    case "http-probe":
      return { ...state, httpProbe: await probe(state, httpVersionOf(state), ports) };
    case "host-twin-probe":
      return { ...state, hostTwinProbe: await probe(state, hostTwinOf(state), ports) };
    case "dns":
      return { ...state, dns: await readDns(siteUrl(state).hostname, ports) };
    case "tls":
      return { ...state, tls: await readTls(state, ports) };
    case "rdap":
      return readRdap(state, step, ports);
    case "page":
      return readInternalPage(state, step.url, ports);
  }
};

/** The final URL of the start page: robots, sitemap and internal pages are relative to it. */
const siteUrl = (state: CollectState): URL => new URL(state.startPage?.url ?? state.targetUrl);

const httpVersionOf = (state: CollectState): string => `http://${siteUrl(state).host}/`;

const hostTwinOf = (state: CollectState): string => {
  const site = siteUrl(state);
  return `${site.protocol}//${hostTwin(site.hostname)}/`;
};

const fetchPage = async (
  url: string,
  state: CollectState,
  ports: Pick<Ports, "http">,
  refuseRedirect?: (url: string) => string | null,
): Promise<Result<PageSnapshot>> => {
  const response = await ports.http.request({
    url,
    method: "GET",
    timeoutMs: state.timeoutMs,
    ...(refuseRedirect === undefined ? {} : { refuseRedirect }),
  });
  if (!response.ok) return response;
  const { value } = response;
  const isHtml = isHtmlContentType(value.headers["content-type"], value.body);
  return ok({
    requestedUrl: url,
    url: value.url,
    status: value.status,
    headers: value.headers,
    html: isHtml ? value.body : "",
    bodyTruncated: value.bodyTruncated,
    redirects: value.redirects,
    elapsedMs: value.elapsedMs,
    document: isHtml ? parseDocument(value.body, value.url) : null,
  });
};

const readStartPage = async (
  state: CollectState,
  ports: Pick<Ports, "http">,
): Promise<CollectState> => {
  const page = await fetchPage(state.targetUrl, state, ports);
  if (!page.ok) {
    return { ...state, queue: [], startPageError: describeError(page.error) };
  }
  return {
    ...state,
    startPage: page.value,
    queue: [
      { kind: "robots" },
      { kind: "plan-pages" },
      { kind: "http-probe" },
      { kind: "host-twin-probe" },
      { kind: "dns" },
      ...(page.value.url.startsWith("https://") ? [{ kind: "tls" } as const] : []),
      ...rdapStep(new URL(page.value.url).hostname),
      ...state.queue,
    ],
  };
};

const readText = async (
  url: string,
  state: CollectState,
  ports: Pick<Ports, "http">,
): Promise<Result<TextResource>> => {
  const response = await ports.http.request({ url, method: "GET", timeoutMs: state.timeoutMs });
  if (!response.ok) return response;
  return ok({
    url: response.value.url,
    status: response.value.status,
    contentType: response.value.headers["content-type"] ?? null,
    body: response.value.body,
  });
};

const withFailure = (state: CollectState, url: string, reason: string): CollectState => ({
  ...state,
  failures: [...state.failures, { url, reason }],
});

const readRobots = async (
  state: CollectState,
  ports: Pick<Ports, "http">,
): Promise<CollectState> => {
  const site = siteUrl(state);
  const url = `${site.origin}/robots.txt`;
  const robots = await readText(url, state, ports);
  const sitemapStep = (target: string): CollectStep => ({ kind: "sitemap", url: target });
  const fallback = `${site.origin}/sitemap.xml`;

  if (!robots.ok) {
    return {
      ...withFailure(state, url, describeError(robots.error)),
      queue: [sitemapStep(fallback), ...state.queue],
    };
  }
  const declared =
    robots.value.status === 200
      ? parseRobots(robots.value.body).sitemaps.find((s) => sameHost(s, site.hostname))
      : undefined;
  return {
    ...state,
    robotsTxt: robots.value,
    queue: [sitemapStep(declared ?? fallback), ...state.queue],
  };
};

const sameHost = (raw: string, hostname: string): boolean => {
  try {
    return new URL(raw).hostname === hostname;
  } catch {
    return false;
  }
};

const readSitemap = async (
  state: CollectState,
  url: string,
  ports: Pick<Ports, "http">,
): Promise<CollectState> => {
  const resource = await readText(url, state, ports);
  if (!resource.ok) return withFailure(state, url, describeError(resource.error));
  const parsed =
    resource.value.status === 200
      ? parseSitemap(resource.value.body)
      : { kind: "invalid" as const, locations: [] };
  return { ...state, sitemap: { ...resource.value, ...parsed } };
};

/**
 * Chooses the internal pages: links of the start page first, then sitemap entries; same host only,
 * no tracking parameters, no files, no duplicates, and nothing robots.txt disallows. Without a
 * readable robots.txt (network error or 5xx) no internal page is read at all: RFC 9309 says to
 * assume everything is disallowed when the file is unreachable.
 */
const planPages = (state: CollectState): CollectState => {
  const start = state.startPage;
  if (start === null || state.maxPages <= 1) return state;
  const site = siteUrl(state);
  const robotsStatus = state.robotsTxt?.status ?? null;
  if (robotsStatus === null || robotsStatus >= 500) return state;
  const robots = parseRobots(robotsStatus === 200 ? (state.robotsTxt?.body ?? "") : "");

  const seen = new Set(
    [start.requestedUrl, start.url, ...start.redirects].map((u) => normalizePageUrl(u)),
  );
  const fromSitemap = state.sitemap?.kind === "urlset" ? state.sitemap.locations : [];
  const chosen: string[] = [];
  const disallowed: string[] = [];

  for (const raw of [...(start.document?.links ?? []), ...fromSitemap]) {
    if (chosen.length >= state.maxPages - 1) break;
    const href = normalizePageUrl(raw);
    if (href === null || seen.has(href) || !isInternalPage(href, site.hostname)) continue;
    seen.add(href);
    const url = new URL(href);
    if (!isAllowedByRobots(robots, `${url.pathname}${url.search}`)) {
      disallowed.push(href);
      continue;
    }
    chosen.push(href);
  }

  return {
    ...state,
    disallowedByRobots: [...state.disallowedByRobots, ...disallowed],
    queue: [...state.queue, ...chosen.map((url): CollectStep => ({ kind: "page", url }))],
  };
};

const readInternalPage = async (
  state: CollectState,
  url: string,
  ports: Pick<Ports, "http">,
): Promise<CollectState> => {
  // An internal page that redirects is checked against robots.txt again at every hop on this site,
  // before the hop is requested: /a → /admin/ must not read /admin/ when /admin/ is disallowed.
  const robots = parseRobots(state.robotsTxt?.status === 200 ? state.robotsTxt.body : "");
  const siteHost = siteUrl(state).hostname;
  // An object, not a `let`: TypeScript does not see assignments made inside the callback.
  const refused: { hop: string | null } = { hop: null };
  const refuseRedirect = (hop: string): string | null => {
    const next = new URL(hop);
    if (next.hostname !== siteHost) return null;
    if (isAllowedByRobots(robots, `${next.pathname}${next.search}`)) return null;
    refused.hop = normalizePageUrl(hop) ?? hop;
    return `robots.txt disallows ${next.pathname}`;
  };

  const page = await fetchPage(url, state, ports, refuseRedirect);
  if (refused.hop !== null) {
    return { ...state, disallowedByRobots: [...state.disallowedByRobots, refused.hop] };
  }
  if (!page.ok) return withFailure(state, url, describeError(page.error));
  return { ...state, internalPages: [...state.internalPages, page.value] };
};

/** HEAD request that only records where an address leads. */
const probe = async (
  state: CollectState,
  url: string,
  ports: Pick<Ports, "http">,
): Promise<RedirectProbe> => {
  const response = await ports.http.request({ url, method: "HEAD", timeoutMs: state.timeoutMs });
  if (!response.ok) {
    return {
      requestedUrl: url,
      finalUrl: null,
      status: null,
      redirects: [],
      error: describeError(response.error),
    };
  }
  return {
    requestedUrl: url,
    finalUrl: response.value.url,
    status: response.value.status,
    redirects: response.value.redirects,
    error: null,
  };
};

/**
 * TXT and MX of the site's domain (`www.` dropped, where SPF and mail records usually live) and the
 * TXT of `_dmarc.<domain>`. Public DNS only; nothing is guessed (DKIM needs a selector we cannot know).
 */
const readDns = async (hostname: string, ports: Pick<Ports, "dns">): Promise<DnsSnapshot> => {
  const domain = hostname.startsWith("www.") ? hostname.slice(4) : hostname;
  const txt = await ports.dns.resolveTxt(domain);
  const mx = await ports.dns.resolveMx(domain);
  const dmarc = await ports.dns.resolveTxt(`_dmarc.${domain}`);
  return {
    hostname: domain,
    txt: txt.ok ? txt.value : null,
    mx: mx.ok ? mx.value : null,
    dmarc: dmarc.ok ? dmarc.value : null,
  };
};

/** The certificate of the site's host, through the optional `TlsInspector` port. */
const readTls = async (state: CollectState, ports: CollectPorts): Promise<TlsSnapshot> => {
  if (ports.tls === undefined) {
    return { kind: "unavailable", reason: "no TLS inspector in this runtime" };
  }
  const hostname = siteUrl(state).hostname;
  const inspected = await ports.tls.inspect(hostname, state.timeoutMs);
  if (!inspected.ok) return { kind: "failed", reason: describeError(inspected.error) };
  const { validFrom, validTo, ...rest } = inspected.value;
  if (Number.isNaN(validFrom.getTime()) || Number.isNaN(validTo.getTime())) {
    return { kind: "failed", reason: "the certificate has unreadable dates" };
  }
  return {
    kind: "inspected",
    certificate: {
      hostname,
      ...rest,
      validFrom: validFrom.toISOString(),
      validTo: validTo.toISOString(),
    },
  };
};

const rdapStep = (hostname: string): CollectStep[] => {
  const domain = registrableGuess(hostname);
  return domain === null ? [] : [{ kind: "rdap", domain, attempt: 1 }];
};

/**
 * Domain registration data from RDAP (`rdap.org` redirects to the registry's own server, see ADR
 * 0004). A 404 for `loja.example.com.br` means "not a registered domain": the parent is tried next,
 * up to `MAX_RDAP_ATTEMPTS` lookups.
 */
const readRdap = async (
  state: CollectState,
  step: { readonly domain: string; readonly attempt: number },
  ports: Pick<Ports, "http">,
): Promise<CollectState> => {
  const url = `${RDAP_BASE_URL}/domain/${encodeURIComponent(step.domain)}`;
  const response = await ports.http.request({
    url,
    method: "GET",
    timeoutMs: state.timeoutMs,
    headers: { accept: "application/rdap+json, application/json" },
  });
  const failed = (error: string): CollectState => ({
    ...state,
    rdap: { domain: step.domain, expiresAt: null, error },
  });
  if (!response.ok) return failed(describeError(response.error));
  const { status, body } = response.value;
  if (status === 404) {
    const parent = parentDomain(step.domain);
    if (parent !== null && step.attempt < MAX_RDAP_ATTEMPTS) {
      return {
        ...state,
        queue: [{ kind: "rdap", domain: parent, attempt: step.attempt + 1 }, ...state.queue],
      };
    }
    return failed(`RDAP has no record of ${step.domain}`);
  }
  if (status !== 200) return failed(`RDAP answered HTTP ${String(status)}`);
  const expiration = parseRdapExpiration(body);
  if (!expiration.ok) return failed(describeError(expiration.error));
  return { ...state, rdap: { domain: step.domain, expiresAt: expiration.value, error: null } };
};
