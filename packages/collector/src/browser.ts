import {
  describeError,
  type BrowserEngine,
  type BrowserSnapshot,
  type BrowserVisitSnapshot,
  type Ports,
  type SiteSnapshot,
  type ViewportId,
} from "@raio-x-site/core";

/** One of the six screen sizes of the report (ESCOPO, section 3). */
export interface ViewportSpec {
  readonly id: ViewportId;
  /** How the report names it, in Portuguese. */
  readonly label: string;
  /** File-name part: lower-case ASCII and dashes only. */
  readonly slug: string;
  readonly width: number;
  readonly height: number;
  /** Phones and tablets: touch and the viewport meta tag. */
  readonly mobile: boolean;
  /** WebKit for the iPhone sizes (every iPhone browser is WebKit); Chromium for the rest. */
  readonly preferredEngine: BrowserEngine;
}

export const VIEWPORTS: readonly ViewportSpec[] = [
  {
    id: "phone-portrait",
    label: "Celular em pé",
    slug: "celular-em-pe",
    width: 390,
    height: 844,
    mobile: true,
    preferredEngine: "webkit",
  },
  {
    id: "phone-landscape",
    label: "Celular deitado",
    slug: "celular-deitado",
    width: 844,
    height: 390,
    mobile: true,
    preferredEngine: "webkit",
  },
  {
    id: "tablet-portrait",
    label: "Tablet em pé",
    slug: "tablet-em-pe",
    width: 820,
    height: 1180,
    mobile: true,
    preferredEngine: "chromium",
  },
  {
    id: "tablet-landscape",
    label: "Tablet deitado",
    slug: "tablet-deitado",
    width: 1180,
    height: 820,
    mobile: true,
    preferredEngine: "chromium",
  },
  {
    id: "laptop",
    label: "Notebook",
    slug: "notebook",
    width: 1366,
    height: 768,
    mobile: false,
    preferredEngine: "chromium",
  },
  {
    id: "desktop",
    label: "Computador",
    slug: "computador",
    width: 1920,
    height: 1080,
    mobile: false,
    preferredEngine: "chromium",
  },
];

const BY_ID = Object.fromEntries(VIEWPORTS.map((v) => [v.id, v])) as Record<
  ViewportId,
  ViewportSpec
>;

export const viewportSpec = (id: ViewportId): ViewportSpec => BY_ID[id];

/** The start page and at most two internal pages (ESCOPO, section 2: no more in a browser). */
export const MAX_BROWSER_PAGES = 3;
/** Load, settle, measure and print, per page and size. */
export const DEFAULT_BROWSER_TIMEOUT_MS = 30_000;
/** The size whose visit keeps the page's script bodies (once per page is enough). */
const SCRIPTS_FROM: ViewportId = "laptop";
/** Accessibility rules run once on a phone and once on a computer, not in all six sizes. */
const AUDITED: readonly ViewportId[] = ["phone-portrait", "laptop"];

export interface BrowserCollectOptions {
  /** 1–3, default 3. */
  readonly maxPages?: number;
  readonly timeoutMs?: number;
}

/** One visit to make: a page the collector already read, in one size. */
export interface BrowserVisitPlan {
  readonly pageIndex: number;
  readonly pageUrl: string;
  readonly viewport: ViewportSpec;
}

/**
 * Which pages the browser opens: only pages the collector already read (so robots.txt was already
 * honoured), that answered 2xx with HTML, the start page first. Nothing new is ever discovered here.
 */
export const browserPageUrls = (snapshot: SiteSnapshot, maxPages = MAX_BROWSER_PAGES): string[] => {
  const limit = Math.min(MAX_BROWSER_PAGES, Math.max(1, Math.trunc(maxPages) || MAX_BROWSER_PAGES));
  const urls = snapshot.pages
    .filter((page) => page.document !== null && page.status >= 200 && page.status < 300)
    .map((page) => page.url);
  return [...new Set(urls)].slice(0, limit);
};

/** Every visit, page by page and size by size; plain JSON, so the Worker can run it in batches. */
export const planBrowserVisits = (
  snapshot: SiteSnapshot,
  options: BrowserCollectOptions = {},
): BrowserVisitPlan[] =>
  browserPageUrls(snapshot, options.maxPages).flatMap((pageUrl, pageIndex) =>
    VIEWPORTS.map((viewport) => ({ pageIndex, pageUrl, viewport })),
  );

/** `inicio` for the start page; otherwise the last path segment, ASCII and dashes only. */
export const pageSlug = (url: string, index: number): string => {
  if (index === 0) return "inicio";
  const raw = new URL(url).pathname.split("/").filter(Boolean).at(-1) ?? "";
  let segment = raw;
  try {
    segment = decodeURIComponent(raw);
  } catch {
    // A malformed escape is kept as written; the next step drops what is not a letter or digit.
  }
  const slug = segment
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/, "");
  return slug === "" ? "pagina" : slug;
};

/** `02-sobre-celular-em-pe-390x844.png`: built from our own names, never from site text as is. */
export const screenshotName = (plan: BrowserVisitPlan): string =>
  `${String(plan.pageIndex + 1).padStart(2, "0")}-${pageSlug(plan.pageUrl, plan.pageIndex)}-${plan.viewport.slug}-${String(plan.viewport.width)}x${String(plan.viewport.height)}.png`;

const failedVisit = (plan: BrowserVisitPlan, error: string): BrowserVisitSnapshot => ({
  pageUrl: plan.pageUrl,
  finalUrl: null,
  viewport: plan.viewport.id,
  width: plan.viewport.width,
  height: plan.viewport.height,
  engine: null,
  engineNote: null,
  screenshot: null,
  layout: null,
  console: [],
  requests: [],
  requestsTruncated: false,
  cookies: [],
  cookiesTruncated: false,
  cookieNotice: null,
  scripts: [],
  accessibility: null,
  error,
});

export type BrowserCollectPorts = Pick<Ports, "browser" | "screenshots" | "logger">;

/** One visit: open, measure, print, save the print. A failure is recorded, never thrown. */
export const collectBrowserVisit = async (
  plan: BrowserVisitPlan,
  ports: BrowserCollectPorts,
  timeoutMs = DEFAULT_BROWSER_TIMEOUT_MS,
): Promise<BrowserVisitSnapshot> => {
  if (ports.browser === undefined) return failedVisit(plan, "no browser in this runtime");
  const visit = await ports.browser.visit({
    url: plan.pageUrl,
    viewport: { width: plan.viewport.width, height: plan.viewport.height },
    mobile: plan.viewport.mobile,
    preferredEngine: plan.viewport.preferredEngine,
    timeoutMs,
    captureScripts: plan.viewport.id === SCRIPTS_FROM,
    auditAccessibility: AUDITED.includes(plan.viewport.id),
  });
  if (!visit.ok) return failedVisit(plan, describeError(visit.error));

  let screenshot: string | null = null;
  if (ports.screenshots !== undefined) {
    const saved = await ports.screenshots.save(screenshotName(plan), visit.value.screenshot);
    if (saved.ok) screenshot = saved.value;
    else ports.logger.warn("screenshot not saved", { error: saved.error });
  }
  return {
    pageUrl: plan.pageUrl,
    finalUrl: visit.value.finalUrl,
    viewport: plan.viewport.id,
    width: plan.viewport.width,
    height: plan.viewport.height,
    engine: visit.value.engine,
    engineNote: visit.value.engineNote,
    screenshot,
    layout: visit.value.layout,
    console: visit.value.console,
    requests: visit.value.requests,
    requestsTruncated: visit.value.requestsTruncated,
    cookies: visit.value.cookies,
    cookiesTruncated: visit.value.cookiesTruncated,
    cookieNotice: visit.value.cookieNotice,
    scripts: visit.value.scripts,
    accessibility: visit.value.accessibility,
    error: null,
  };
};

/**
 * Opens the pages already read in the six sizes, one visit at a time, without clicking anything.
 * `unavailable` when this runtime has no browser; the caller decides whether to ask for one at all
 * (a snapshot whose `browser` is `null` was never asked).
 */
export const collectBrowserSnapshot = async (
  snapshot: SiteSnapshot,
  ports: BrowserCollectPorts,
  options: BrowserCollectOptions = {},
): Promise<BrowserSnapshot> => {
  if (ports.browser === undefined) {
    return { kind: "unavailable", reason: "nenhum navegador disponível neste ambiente" };
  }
  const visits: BrowserVisitSnapshot[] = [];
  for (const plan of planBrowserVisits(snapshot, options)) {
    visits.push(await collectBrowserVisit(plan, ports, options.timeoutMs));
  }
  return { kind: "collected", visits };
};
