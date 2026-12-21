import type {
  BrowserEngine,
  BrowserPage,
  BrowserVisit,
  BrowserVisitRequest,
} from "@raio-x-site/core";
import * as playwrightCore from "playwright-core";

import { fakeFetch, permissiveGuard, type FakeRoute } from "../../test-helpers.js";
import {
  createPlaywrightBrowser,
  type PlaywrightBrowserOptions,
  type PlaywrightModule,
} from "./playwright-browser.js";

const real = playwrightCore as unknown as PlaywrightModule;

/** The engines installed here (`npx playwright install`): the real-browser tests run on these. */
export const installedEngines = async (): Promise<BrowserEngine[]> => {
  const installed: BrowserEngine[] = [];
  for (const engine of ["chromium", "webkit"] as const) {
    try {
      const browser = await real[engine].launch({ headless: true });
      await browser.close();
      installed.push(engine);
    } catch {
      // Not installed: its tests are skipped.
    }
  }
  return installed;
};

const HTML = { "content-type": "text/html; charset=utf-8" };

/** The real browser on fake sites answered from memory: no host is ever contacted. */
export const browserOn = async (
  routes: Record<string, FakeRoute>,
  options: Partial<PlaywrightBrowserOptions> = {},
): Promise<BrowserPage> => {
  const pages = Object.fromEntries(
    Object.entries(routes).map(([url, route]) => [
      url,
      { ...route, headers: { ...HTML, ...route.headers } },
    ]),
  );
  const created = await createPlaywrightBrowser({
    guard: permissiveGuard(),
    fetchForTesting: fakeFetch(pages).fetch,
    userAgentSuffix: "RaioXSite/test",
    settleMs: 100,
    visitIntervalMs: 0,
    ...options,
  });
  if (!created.ok) throw new Error(JSON.stringify(created.error));
  return created.value;
};

/** Opens a page on a phone in the given engine; a failed visit fails the test. */
export const openOn = async (
  browser: BrowserPage,
  engine: BrowserEngine,
  url: string,
  overrides: Partial<BrowserVisitRequest> = {},
): Promise<BrowserVisit> => {
  const visit = await browser.visit({
    url,
    viewport: { width: 390, height: 844 },
    mobile: true,
    preferredEngine: engine,
    timeoutMs: 15_000,
    captureScripts: false,
    auditAccessibility: false,
    ...overrides,
  });
  if (!visit.ok) throw new Error(JSON.stringify(visit.error));
  if (visit.value.engine !== engine) throw new Error(`opened in ${visit.value.engine}`);
  return visit.value;
};
