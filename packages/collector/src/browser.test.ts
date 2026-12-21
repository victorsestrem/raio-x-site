import {
  err,
  ok,
  type BrowserPage,
  type BrowserVisit,
  type BrowserVisitRequest,
  type LayoutMeasures,
  type Logger,
  type PageSnapshot,
  type ScreenshotStore,
  type SiteSnapshot,
} from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import {
  browserPageUrls,
  collectBrowserSnapshot,
  collectBrowserVisit,
  pageSlug,
  planBrowserVisits,
  screenshotName,
  VIEWPORTS,
  viewportSpec,
} from "./browser.js";

const page = (url: string, overrides: Partial<PageSnapshot> = {}): PageSnapshot => ({
  requestedUrl: url,
  url,
  status: 200,
  headers: { "content-type": "text/html" },
  html: "<html></html>",
  bodyTruncated: false,
  redirects: [],
  elapsedMs: 0,
  document: {
    lang: null,
    title: null,
    titleCount: 0,
    metaDescription: null,
    metaRobots: null,
    canonical: null,
    headings: [],
    links: [],
    icons: [],
    openGraph: {},
    twitter: {},
    jsonLd: [],
    generator: null,
    forms: [],
    resources: [],
    duplicateIds: [],
    commentCount: 0,
    privacyLinks: [],
  },
  ...overrides,
});

const snapshot = (pages: PageSnapshot[]): SiteSnapshot => ({
  targetUrl: "https://example.com/",
  collectedAt: "2026-12-20T12:00:00.000Z",
  pages,
  robotsTxt: null,
  sitemap: null,
  httpProbe: null,
  hostTwinProbe: null,
  dns: null,
  tls: null,
  rdap: null,
  links: null,
  browser: null,
  disallowedByRobots: [],
  failures: [],
});

const LAYOUT: LayoutMeasures = {
  viewportWidth: 390,
  viewportHeight: 844,
  scrollWidth: 390,
  scrollHeight: 1600,
  tapTargetCount: 4,
  smallTapTargetCount: 0,
  smallTapTargets: [],
  smallTextCount: 0,
  smallText: [],
  largestOverlay: null,
  mobileMenu: { present: true, proof: "botão" },
  primaryAction: null,
};

/** A browser that answers from a table and records what it was asked. */
const fakeBrowser = (
  fail: (request: BrowserVisitRequest) => boolean = () => false,
): BrowserPage & { asked: BrowserVisitRequest[] } => {
  const asked: BrowserVisitRequest[] = [];
  return {
    asked,
    visit: (request) => {
      asked.push(request);
      if (fail(request))
        return Promise.resolve(err({ kind: "timeout", afterMs: request.timeoutMs }));
      const visit: BrowserVisit = {
        finalUrl: request.url,
        engine: request.preferredEngine,
        engineNote: null,
        screenshot: new Uint8Array([1, 2, 3]),
        layout: { ...LAYOUT, viewportWidth: request.viewport.width },
        console: [{ kind: "error", text: "boom" }],
        requests: [],
        requestsTruncated: false,
        cookies: [{ name: "sessao", domain: "example.com" }],
        cookieNotice: { kind: "none" },
        scripts: request.captureScripts
          ? [{ url: `${request.url}app.js`, body: "x", truncated: false }]
          : [],
        accessibility: request.auditAccessibility ? { kind: "failed", reason: "falso" } : null,
      };
      return Promise.resolve(ok(visit));
    },
    close: () => Promise.resolve(),
  };
};

const memoryStore = (failing = false): ScreenshotStore & { saved: string[] } => {
  const saved: string[] = [];
  return {
    saved,
    save: (name) => {
      saved.push(name);
      return Promise.resolve(
        failing ? err({ kind: "unavailable", message: "disk full" }) : ok(`prints/${name}`),
      );
    },
  };
};

const warnings: unknown[] = [];
const logger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: (_message, context) => warnings.push(context),
  error: () => undefined,
};

describe("VIEWPORTS", () => {
  it("are the six sizes of the report, WebKit only for the iPhone ones", () => {
    expect(VIEWPORTS.map((v) => `${String(v.width)}x${String(v.height)}`)).toEqual([
      "390x844",
      "844x390",
      "820x1180",
      "1180x820",
      "1366x768",
      "1920x1080",
    ]);
    expect(VIEWPORTS.filter((v) => v.preferredEngine === "webkit").map((v) => v.id)).toEqual([
      "phone-portrait",
      "phone-landscape",
    ]);
    expect(viewportSpec("desktop").label).toBe("Computador");
  });
});

describe("browserPageUrls", () => {
  it("opens only pages already read with HTML, the start page first, three at most", () => {
    const site = snapshot([
      page("https://example.com/"),
      page("https://example.com/pdf", { document: null }),
      page("https://example.com/gone", { status: 404 }),
      page("https://example.com/sobre"),
      page("https://example.com/contato"),
      page("https://example.com/blog"),
    ]);
    expect(browserPageUrls(site)).toEqual([
      "https://example.com/",
      "https://example.com/sobre",
      "https://example.com/contato",
    ]);
    expect(browserPageUrls(site, 1)).toEqual(["https://example.com/"]);
    expect(browserPageUrls(site, 99)).toHaveLength(3);
    expect(browserPageUrls(site, Number.NaN)).toHaveLength(3);
  });

  it("plans every size for every page", () => {
    const plan = planBrowserVisits(
      snapshot([page("https://example.com/"), page("https://example.com/a")]),
    );
    expect(plan).toHaveLength(12);
    expect(plan[0]).toMatchObject({ pageIndex: 0, viewport: { id: "phone-portrait" } });
    expect(plan[11]).toMatchObject({ pageIndex: 1, viewport: { id: "desktop" } });
  });
});

describe("screenshot names", () => {
  it("are built from our own words, never from raw site text", () => {
    expect(pageSlug("https://example.com/", 0)).toBe("inicio");
    expect(pageSlug("https://example.com/Serviços/Orçamento.html", 1)).toBe("orcamento");
    expect(pageSlug("https://example.com/../%2e%2e/;rm -rf/", 2)).toBe("rm-rf");
    expect(pageSlug("https://example.com/!!!/", 1)).toBe("pagina");
    expect(pageSlug(`https://example.com/${"a".repeat(80)}`, 1)).toHaveLength(30);
    const name = screenshotName({
      pageIndex: 1,
      pageUrl: "https://example.com/sobre",
      viewport: viewportSpec("phone-portrait"),
    });
    expect(name).toBe("02-sobre-celular-em-pe-390x844.png");
    expect(name).toMatch(/^[a-z0-9][a-z0-9-]*\.png$/);
  });
});

describe("collectBrowserSnapshot", () => {
  it("is unavailable without a browser", async () => {
    expect(
      await collectBrowserSnapshot(snapshot([page("https://example.com/")]), { logger }),
    ).toEqual({
      kind: "unavailable",
      reason: "nenhum navegador disponível neste ambiente",
    });
  });

  it("visits each page in the six sizes and keeps the print reference, never the image", async () => {
    const browser = fakeBrowser();
    const screenshots = memoryStore();
    const result = await collectBrowserSnapshot(
      snapshot([page("https://example.com/"), page("https://example.com/sobre")]),
      { browser, screenshots, logger },
      { timeoutMs: 5000 },
    );
    if (result.kind !== "collected") throw new Error("expected a collected snapshot");
    expect(result.visits).toHaveLength(12);
    expect(browser.asked.map((r) => r.viewport.width)).toEqual([
      390, 844, 820, 1180, 1366, 1920, 390, 844, 820, 1180, 1366, 1920,
    ]);
    expect(browser.asked.every((r) => r.timeoutMs === 5000)).toBe(true);
    expect(browser.asked.filter((r) => r.captureScripts).map((r) => r.viewport.width)).toEqual([
      1366, 1366,
    ]);
    expect(result.visits[0]).toMatchObject({
      viewport: "phone-portrait",
      engine: "webkit",
      screenshot: "prints/01-inicio-celular-em-pe-390x844.png",
      error: null,
    });
    expect(JSON.stringify(result)).not.toContain('"0":1');
    expect(screenshots.saved).toHaveLength(12);
  });

  it("records a failed visit and goes on", async () => {
    const browser = fakeBrowser((r) => r.viewport.width === 844);
    const result = await collectBrowserSnapshot(snapshot([page("https://example.com/")]), {
      browser,
      screenshots: memoryStore(),
      logger,
    });
    if (result.kind !== "collected") throw new Error("expected a collected snapshot");
    expect(result.visits).toHaveLength(6);
    expect(result.visits[1]).toMatchObject({
      viewport: "phone-landscape",
      error: "Timed out after 30000 ms",
      layout: null,
      screenshot: null,
    });
    expect(result.visits[2]?.error).toBeNull();
  });

  it("keeps the measures when a print cannot be saved, and works without a store", async () => {
    const plan = planBrowserVisits(snapshot([page("https://example.com/")]))[0];
    if (plan === undefined) throw new Error("no plan");
    const unsaved = await collectBrowserVisit(plan, {
      browser: fakeBrowser(),
      screenshots: memoryStore(true),
      logger,
    });
    expect(unsaved.screenshot).toBeNull();
    expect(unsaved.layout).not.toBeNull();
    expect(warnings).toHaveLength(1);
    const noStore = await collectBrowserVisit(plan, { browser: fakeBrowser(), logger });
    expect(noStore.screenshot).toBeNull();
    const noBrowser = await collectBrowserVisit(plan, { logger });
    expect(noBrowser.error).toBe("no browser in this runtime");
  });
});
