import { ALL_CHECKS } from "@raio-x-site/checks";
import {
  collectBrowserSnapshot,
  collectPerformanceSnapshot,
  collectSnapshot,
  MAX_BROWSER_PAGES,
  type CollectOptions,
} from "@raio-x-site/collector";
import {
  buildReport,
  ok,
  runChecks,
  type BrowserSnapshot,
  type Check,
  type Ports,
  type Report,
  type Result,
  type ScreenshotRef,
  type SiteSnapshot,
  type TargetUrl,
} from "@raio-x-site/core";

export interface Analysis {
  readonly report: Report;
  readonly snapshot: SiteSnapshot;
}

/**
 * Whether the pages are also opened in a real browser (`--full`):
 * - `off`: not asked — the browser areas say "run with --full";
 * - `unavailable`: asked, but no browser could start — they say why;
 * - `on`: `ports.browser` opens the pages already read, in six sizes.
 */
export type BrowserMode =
  | { readonly kind: "off" }
  | { readonly kind: "unavailable"; readonly reason: string }
  | { readonly kind: "on"; readonly timeoutMs?: number };

export interface AnalyzeOptions extends CollectOptions {
  readonly browser?: BrowserMode;
}

const browserSnapshot = async (
  mode: BrowserMode,
  snapshot: SiteSnapshot,
  ports: Ports,
  maxPages: number,
): Promise<BrowserSnapshot | null> => {
  switch (mode.kind) {
    case "off":
      return null;
    case "unavailable":
      return { kind: "unavailable", reason: mode.reason };
    case "on":
      return collectBrowserSnapshot(snapshot, ports, {
        maxPages: Math.min(maxPages, MAX_BROWSER_PAGES),
        ...(mode.timeoutMs === undefined ? {} : { timeoutMs: mode.timeoutMs }),
      });
  }
};

/** The prints that were saved, in visit order, as the report references them. */
export const screenshotRefs = (browser: BrowserSnapshot | null): ScreenshotRef[] =>
  browser?.kind === "collected"
    ? browser.visits.flatMap((visit) =>
        visit.screenshot === null || visit.engine === null
          ? []
          : [
              {
                pageUrl: visit.pageUrl,
                viewport: visit.viewport,
                width: visit.width,
                height: visit.height,
                engine: visit.engine,
                engineNote: visit.engineNote,
                path: visit.screenshot,
              },
            ],
      )
    : [];

/** Collect → (PageSpeed) → (browser) → check → score: the whole engine in one call, for runtimes without call limits. */
export const analyze = async (
  target: TargetUrl,
  ports: Ports,
  options: AnalyzeOptions,
  checks: readonly Check[] = ALL_CHECKS,
): Promise<Result<Analysis>> => {
  const startedAt = ports.clock.now();
  const collected = await collectSnapshot(target, ports, options);
  if (!collected.ok) return collected;
  // Google's own servers load the page here: two requests to the API, phone then computer.
  const performance = ports.pagespeed
    ? await collectPerformanceSnapshot(collected.value, ports.pagespeed)
    : null;
  const browser = await browserSnapshot(
    options.browser ?? { kind: "off" },
    collected.value,
    ports,
    options.maxPages ?? MAX_BROWSER_PAGES,
  );
  const snapshot: SiteSnapshot = { ...collected.value, performance, browser };
  const findings = await runChecks(checks, snapshot, ports);
  const report = buildReport({
    targetUrl: target.href,
    pagesAnalyzed: snapshot.pages.map((p) => p.url),
    startedAt,
    finishedAt: ports.clock.now(),
    findings,
    screenshots: screenshotRefs(browser),
  });
  return ok({ report, snapshot });
};
