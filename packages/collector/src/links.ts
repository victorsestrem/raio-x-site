import {
  describeError,
  type DomainError,
  type HttpResponse,
  type LinkCheckSnapshot,
  type LinkKind,
  type LinkResult,
  type Ports,
  type Result,
  type SiteSnapshot,
} from "@raio-x-site/core";

import { isAllowedByRobots, parseRobots, type RobotsRules } from "./robots.js";
import { hostTwin, normalizePageUrl } from "./urls.js";

/** Default ceilings per analysis (ESCOPO, section 2: links are checked slowly and in small numbers). */
export const DEFAULT_LINK_LIMITS: Readonly<Record<LinkKind, number>> = {
  internal: 100,
  external: 50,
  resource: 50,
};
/** One step = one link, which may cost a second request (GET after a refused HEAD). */
export const DEFAULT_LINKS_PER_BATCH = 8;
export const DEFAULT_LINK_TIMEOUT_MS = 10_000;
/** The whole link phase stops after this; what is left is reported as beyond this run's limit. */
export const DEFAULT_LINK_TOTAL_MS = 120_000;

export interface LinkCheckOptions {
  readonly maxInternal?: number;
  readonly maxExternal?: number;
  readonly maxResources?: number;
  readonly timeoutMs?: number;
  /** Total time for the link phase, counted from the first batch (needs a clock). */
  readonly maxTotalMs?: number;
}

/** A link waiting to be checked. */
export interface LinkTarget {
  readonly url: string;
  readonly kind: LinkKind;
  readonly foundOn: string;
}

/**
 * Plain JSON, like `CollectState`: the Worker stores it between calls and resumes with
 * `checkLinksBatch`. Every URL in `queue` comes from a page of the snapshot; nothing else is requested.
 */
export interface LinkCheckState {
  readonly version: 2;
  readonly timeoutMs: number;
  readonly maxTotalMs: number;
  /** ISO time after which no link is asked; set by the first batch that has a clock. */
  readonly deadline: string | null;
  /** Host of the start page: same-host redirects of internal links are checked against robots.txt. */
  readonly siteHost: string;
  /** `null` = robots.txt unreadable, so no internal URL may be requested (RFC 9309). */
  readonly robotsTxt: string | null;
  readonly queue: readonly LinkTarget[];
  readonly results: readonly LinkResult[];
  readonly skippedOverLimit: Readonly<Record<LinkKind, number>>;
  readonly skippedByRobots: readonly string[];
}

const limit = (value: number | undefined, fallback: number): number =>
  value !== undefined && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : fallback;

/** Robots rules for internal URLs, or `null` when robots.txt could not be read at all. */
const robotsBody = (snapshot: SiteSnapshot): string | null => {
  const status = snapshot.robotsTxt?.status ?? null;
  if (status === null || status >= 500) return null;
  return status === 200 ? (snapshot.robotsTxt?.body ?? "") : "";
};

const allowed = (rules: RobotsRules | null, url: URL): boolean =>
  rules !== null && isAllowedByRobots(rules, `${url.pathname}${url.search}`);

/** Pages the collector already read answer for themselves: no second request. */
const knownResults = (
  snapshot: SiteSnapshot,
): Map<string, Omit<LinkResult, "kind" | "foundOn">> => {
  const known = new Map<string, Omit<LinkResult, "kind" | "foundOn">>();
  for (const page of snapshot.pages) {
    const result = {
      url: page.requestedUrl,
      method: "GET" as const,
      status: page.status,
      finalUrl: page.url,
      redirects: page.redirects.length,
      errorKind: null,
      error: null,
    };
    for (const url of [page.requestedUrl, page.url]) {
      const key = normalizePageUrl(url);
      if (key !== null) known.set(key, { ...result, url: key });
    }
  }
  return known;
};

/**
 * Lists what will be checked: every `<a href>` and every resource of the pages read, deduplicated,
 * capped per kind. Internal links that robots.txt disallows are skipped; external links are checked
 * only themselves — the engine never crawls another site.
 */
/**
 * Links that look like actions, not pages: asking for them could log someone out, unsubscribe an
 * address, fill a cart or delete something. They are listed as not requested, never asked.
 */
const ACTION_LINK =
  /(?:^|[/_.?&=-])(?:log-?out|log-?off|sign-?out|sair|unsubscribe|descadastr[a-z]*|add[-_]to[-_]cart|delete|excluir|remover)(?:[/_.?&=-]|$)/i;

export const looksLikeAction = (url: string): boolean => {
  const parsed = new URL(url);
  return ACTION_LINK.test(`${parsed.pathname}${parsed.search}`);
};

export const startLinkCheck = (
  snapshot: SiteSnapshot,
  options: LinkCheckOptions = {},
): LinkCheckState => {
  const caps: Record<LinkKind, number> = {
    internal: limit(options.maxInternal, DEFAULT_LINK_LIMITS.internal),
    external: limit(options.maxExternal, DEFAULT_LINK_LIMITS.external),
    resource: limit(options.maxResources, DEFAULT_LINK_LIMITS.resource),
  };
  const siteHost = new URL(snapshot.pages[0]?.url ?? snapshot.targetUrl).hostname;
  const ownHosts = new Set([siteHost, hostTwin(siteHost)]);
  const robotsTxt = robotsBody(snapshot);
  const rules = robotsTxt === null ? null : parseRobots(robotsTxt);
  const known = knownResults(snapshot);

  const seen = new Set<string>();
  const queued: Record<LinkKind, number> = { internal: 0, external: 0, resource: 0 };
  const skippedOverLimit: Record<LinkKind, number> = { internal: 0, external: 0, resource: 0 };
  const queue: LinkTarget[] = [];
  const results: LinkResult[] = [];
  const skippedByRobots: string[] = [];

  const consider = (raw: string, kind: LinkKind, foundOn: string): void => {
    const url = normalizePageUrl(raw);
    if (url === null || seen.has(url)) return;
    seen.add(url);
    const knownResult = known.get(url);
    if (knownResult !== undefined) {
      results.push({ ...knownResult, kind, foundOn });
      return;
    }
    if (kind !== "resource" && looksLikeAction(url)) {
      results.push({
        url,
        kind,
        foundOn,
        method: "HEAD",
        status: null,
        finalUrl: null,
        redirects: 0,
        errorKind: "blocked",
        error: "Looks like an action (log out, unsubscribe, cart, delete): not requested.",
      });
      return;
    }
    if (kind === "internal" && !allowed(rules, new URL(url))) {
      skippedByRobots.push(url);
      return;
    }
    if (queued[kind] >= caps[kind]) {
      skippedOverLimit[kind] += 1;
      return;
    }
    queued[kind] += 1;
    queue.push({ url, kind, foundOn });
  };

  for (const page of snapshot.pages) {
    if (page.document === null) continue;
    for (const link of page.document.links) {
      consider(link, ownHosts.has(new URL(link).hostname) ? "internal" : "external", page.url);
    }
    for (const resource of page.document.resources) {
      consider(resource.url, "resource", page.url);
    }
  }

  return {
    version: 2,
    timeoutMs: limit(options.timeoutMs, DEFAULT_LINK_TIMEOUT_MS) || DEFAULT_LINK_TIMEOUT_MS,
    maxTotalMs: limit(options.maxTotalMs, DEFAULT_LINK_TOTAL_MS),
    deadline: null,
    siteHost,
    robotsTxt,
    queue,
    results,
    skippedOverLimit,
    skippedByRobots,
  };
};

export const isLinkCheckDone = (state: LinkCheckState): boolean => state.queue.length === 0;

/** Everything still queued moves to "beyond the limit": the time for the link phase is over. */
const giveUp = (state: LinkCheckState): LinkCheckState => {
  const skippedOverLimit = { ...state.skippedOverLimit };
  for (const target of state.queue) skippedOverLimit[target.kind] += 1;
  return { ...state, queue: [], skippedOverLimit };
};

/**
 * Runs at most `steps` link checks and returns the new state. Never throws for a failed request.
 * With a clock, the first batch sets the deadline and no link is asked after it.
 */
export const checkLinksBatch = async (
  state: LinkCheckState,
  ports: Pick<Ports, "http"> & Partial<Pick<Ports, "clock">>,
  steps = DEFAULT_LINKS_PER_BATCH,
): Promise<LinkCheckState> => {
  const clock = ports.clock;
  let current =
    clock !== undefined && state.deadline === null
      ? { ...state, deadline: new Date(clock.now().getTime() + state.maxTotalMs).toISOString() }
      : state;
  for (let done = 0; done < steps && current.queue.length > 0; done++) {
    if (
      clock !== undefined &&
      current.deadline !== null &&
      clock.now().getTime() >= Date.parse(current.deadline)
    )
      return giveUp(current);
    const [target, ...rest] = current.queue;
    if (target === undefined) break;
    const result = await checkLink(current, target, ports);
    current = { ...current, queue: rest, results: [...current.results, result] };
  }
  return current;
};

export const finishLinkCheck = (state: LinkCheckState): LinkCheckSnapshot => ({
  results: state.results,
  skippedOverLimit: state.skippedOverLimit,
  skippedByRobots: state.skippedByRobots,
});

/** HEAD refused by the server: these mean "ask again with GET", not "broken". */
const HEAD_REFUSED = new Set([405, 501]);

const checkLink = async (
  state: LinkCheckState,
  target: LinkTarget,
  ports: Pick<Ports, "http">,
): Promise<LinkResult> => {
  const rules = state.robotsTxt === null ? null : parseRobots(state.robotsTxt);
  // An internal link that redirects to a disallowed path on the site stops before that hop.
  const refuseRedirect =
    target.kind === "internal"
      ? (hop: string): string | null => {
          const next = new URL(hop);
          if (next.hostname !== state.siteHost || allowed(rules, next)) return null;
          return `robots.txt disallows ${next.pathname}`;
        }
      : undefined;
  const ask = (method: "HEAD" | "GET"): Promise<Result<HttpResponse>> =>
    ports.http.request({
      url: target.url,
      method,
      timeoutMs: state.timeoutMs,
      ...(refuseRedirect === undefined ? {} : { refuseRedirect }),
    });

  const head = await ask("HEAD");
  const retry = head.ok ? HEAD_REFUSED.has(head.value.status) : head.error.kind === "network";
  if (!retry) return toResult(target, "HEAD", head);
  return toResult(target, "GET", await ask("GET"));
};

const errorKind = (error: DomainError): NonNullable<LinkResult["errorKind"]> =>
  error.kind === "check-failed" ? "unavailable" : error.kind;

const toResult = (
  target: LinkTarget,
  method: "HEAD" | "GET",
  response: Result<HttpResponse>,
): LinkResult => {
  const base = { url: target.url, kind: target.kind, foundOn: target.foundOn, method };
  if (!response.ok) {
    return {
      ...base,
      status: null,
      finalUrl: null,
      redirects: 0,
      errorKind: errorKind(response.error),
      error: describeError(response.error),
    };
  }
  return {
    ...base,
    status: response.value.status,
    finalUrl: response.value.url,
    redirects: response.value.redirects.length,
    errorKind: null,
    error: null,
  };
};
