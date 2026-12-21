import type { BrowserRequestRecord, BrowserVisitSnapshot } from "@raio-x-site/core";

/** `ads` follows a person to sell to them; `analytics` measures the use of the site. */
export type TrackerKind = "ads" | "analytics";

interface Tracker {
  readonly name: string;
  readonly kind: TrackerKind;
  /** The request that sends data about the visit; loading the tool's script is not one. */
  readonly sends: (url: URL) => boolean;
  /** The tool's own script. */
  readonly loads: (url: URL) => boolean;
  /** Cookies only this tool writes. */
  readonly cookies: RegExp;
  /** Which digit of Google's `gcs=G1<ads><analytics>` is about this tool. */
  readonly consentDigit?: 2 | 3;
}

/** `example.com` and its subdomains, never `example.com.evil.test`. */
const on = (url: URL, domain: string): boolean =>
  url.hostname === domain || url.hostname.endsWith(`.${domain}`);

const at = (url: URL, domain: string, path: RegExp): boolean =>
  on(url, domain) && path.test(url.pathname);

const isGoogleTag = (url: URL, id: RegExp): boolean =>
  at(url, "googletagmanager.com", /^\/gtag\/js$/) && id.test(url.searchParams.get("id") ?? "");

/**
 * Google Ads also answers at `www.google.<country domain>`, says its CSP guide:
 * https://developers.google.com/tag-platform/security/guides/csp
 */
const GOOGLE_BRAZIL = "www.google.com.br";

/**
 * The trackers most used in Brazil, by the addresses and cookies each one is known for. Narrow on
 * purpose: a YouTube video also talks to doubleclick.net, and it is not Google Ads.
 */
export const TRACKERS: readonly Tracker[] = [
  {
    name: "Google Ads",
    kind: "ads",
    sends: (url) =>
      at(url, "googleadservices.com", /^\/pagead\/conversion\//) ||
      at(url, "doubleclick.net", /^\/pagead\/viewthroughconversion\//) ||
      ((on(url, "google.com") || url.hostname === GOOGLE_BRAZIL) &&
        /^\/(?:pagead\/1p-|ccm\/collect)/.test(url.pathname)),
    loads: (url) =>
      isGoogleTag(url, /^AW-/) || at(url, "googleadservices.com", /^\/pagead\/conversion/),
    cookies: /^_gcl_/,
    consentDigit: 2,
  },
  {
    name: "Meta Pixel",
    kind: "ads",
    sends: (url) => at(url, "facebook.com", /^\/tr\/?$/),
    loads: (url) => at(url, "facebook.net", /\/fbevents\.js$/),
    cookies: /^_fb[pc]$/,
  },
  {
    name: "TikTok Pixel",
    kind: "ads",
    sends: (url) => at(url, "analytics.tiktok.com", /^\/api\//),
    loads: (url) => at(url, "analytics.tiktok.com", /\.js$/),
    cookies: /^_ttp$/,
  },
  {
    name: "LinkedIn Insight",
    kind: "ads",
    sends: (url) => at(url, "ads.linkedin.com", /^\/(?:collect|wa)\b/),
    loads: (url) => at(url, "licdn.com", /\/insight(?:\.min)?\.js$/),
    cookies: /^(?:li_fat_id|li_sugr|AnalyticsSyncHistory|UserMatchHistory)$/,
  },
  {
    name: "Google Analytics",
    kind: "analytics",
    sends: (url) =>
      at(url, "google-analytics.com", /\/collect$/) ||
      at(url, "analytics.google.com", /\/collect$/) ||
      // Sent through the site's own server, the address keeps its path and the property id.
      (url.pathname.endsWith("/g/collect") && (url.searchParams.get("tid") ?? "").startsWith("G-")),
    loads: (url) =>
      isGoogleTag(url, /^(?:G|UA)-/) || at(url, "google-analytics.com", /\/analytics\.js$/),
    cookies: /^(?:_ga(?:_.+)?|_gid)$/,
    consentDigit: 3,
  },
  {
    name: "Hotjar",
    kind: "analytics",
    sends: (url) => on(url, "in.hotjar.com") || on(url, "hotjar.io"),
    loads: (url) => on(url, "static.hotjar.com") || on(url, "script.hotjar.com"),
    cookies: /^_hj/,
  },
  {
    name: "Microsoft Clarity",
    kind: "analytics",
    sends: (url) => at(url, "clarity.ms", /^\/collect$/),
    loads: (url) => at(url, "clarity.ms", /^\/(?:tag|s)\//) || at(url, "clarity.ms", /\.js$/),
    cookies: /^_cl(?:ck|sk)$/,
  },
];

const isTagManager = (url: URL): boolean => at(url, "googletagmanager.com", /^\/gtm\.js$/);

/** What the visits show about one tracker. */
export interface TrackerActivity {
  readonly name: string;
  readonly kind: TrackerKind;
  /** What proves it tracked before anyone accepted; empty when nothing does. */
  readonly proofs: readonly string[];
  /** Its script loaded. By itself, that is not tracking. */
  readonly loaded: boolean;
  /** It told Google that consent is denied (Consent Mode), instead of tracking. */
  readonly consentDenied: boolean;
  /** One of its requests did not get through, so we cannot tell what it would have done. */
  readonly inconclusive: boolean;
}

export interface TrackingSeen {
  readonly trackers: readonly TrackerActivity[];
  /** Google Tag Manager loaded: a container, which tracks nothing by itself. */
  readonly tagManager: boolean;
  /** Part of what the pages asked for is unknown: anything not seen may have been there. */
  readonly incomplete: boolean;
}

interface SeenRequest {
  readonly url: URL;
  readonly answered: boolean;
}

const parsed = (record: BrowserRequestRecord): SeenRequest[] => {
  try {
    return [{ url: new URL(record.url), answered: record.outcome === "allowed" }];
  } catch {
    // The address comes from the page: one that is not a URL reached nobody.
    return [];
  }
};

/** `gcs=G100`: in Google's Consent Mode a `0` means denied. No `gcs` means nothing was denied. */
const deniesConsent = (url: URL, digit: Tracker["consentDigit"]): boolean =>
  digit !== undefined && url.searchParams.get("gcs")?.[digit] === "0";

const activityOf = (
  tracker: Tracker,
  requests: readonly SeenRequest[],
  cookieNames: readonly string[],
): TrackerActivity => {
  const sent = requests.filter(({ url }) => tracker.sends(url));
  const loads = requests.filter(({ url }) => tracker.loads(url));
  const denied = sent.filter(({ url }) => deniesConsent(url, tracker.consentDigit));
  const tracked = sent.filter((request) => request.answered && !denied.includes(request));
  const cookies = cookieNames.filter((name) => tracker.cookies.test(name));
  return {
    name: tracker.name,
    kind: tracker.kind,
    proofs: [
      ...new Set(tracked.map(({ url }) => `envio para ${url.hostname}`)),
      ...cookies.map((name) => `cookie ${name}`),
    ],
    loaded: loads.some(({ answered }) => answered),
    consentDenied: denied.length > 0,
    inconclusive: [...sent, ...loads].some(({ answered }) => !answered),
  };
};

/**
 * What each known tracker did while the pages were open and nobody touched them. A request that did
 * not get an answer proves nothing, in either direction: our own protection may have refused it, or
 * the site's CSP, or an ad blocker on this network.
 */
export const trackingSeen = (visits: readonly BrowserVisitSnapshot[]): TrackingSeen => {
  const requests = visits.flatMap((visit) => visit.requests.flatMap(parsed));
  const cookieNames = [...new Set(visits.flatMap((v) => v.cookies.map(({ name }) => name)))];
  const managers = requests.filter(({ url }) => isTagManager(url));
  return {
    trackers: TRACKERS.map((tracker) => activityOf(tracker, requests, cookieNames)),
    tagManager: managers.some(({ answered }) => answered),
    incomplete:
      visits.some((visit) => visit.requestsTruncated || visit.cookiesTruncated) ||
      managers.some(({ answered }) => !answered),
  };
};
