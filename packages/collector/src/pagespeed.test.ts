import {
  err,
  ok,
  type PageSpeedClient,
  type PageSpeedResult,
  type PageSpeedStrategy,
  type Result,
  type SiteSnapshot,
} from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { collectPerformanceSnapshot, pageSpeedReason } from "./pagespeed.js";

const result = (strategy: PageSpeedStrategy): PageSpeedResult => ({
  strategy,
  finalUrl: "https://example.com/inicio",
  lighthouseVersion: "13.0.1",
  lab: { score: 80, lcpMs: 2000, cls: 0, totalBytes: 900_000 },
  audits: [],
  field: null,
});

const fake = (reply: (strategy: PageSpeedStrategy) => Result<PageSpeedResult>) => {
  const asked: [string, PageSpeedStrategy][] = [];
  const client: PageSpeedClient = {
    analyze: (url, strategy) => {
      asked.push([url, strategy]);
      return Promise.resolve(reply(strategy));
    },
  };
  return { client, asked };
};

const snapshot: SiteSnapshot = {
  targetUrl: "https://example.com/",
  collectedAt: "2026-12-21T12:00:00.000Z",
  pages: [
    {
      requestedUrl: "https://example.com/",
      url: "https://example.com/",
      status: 200,
      headers: {},
      html: "",
      bodyTruncated: false,
      redirects: [],
      elapsedMs: 0,
      document: null,
    },
  ],
  robotsTxt: null,
  sitemap: null,
  httpProbe: null,
  hostTwinProbe: null,
  dns: null,
  tls: null,
  rdap: null,
  links: null,
  browser: null,
  performance: null,
  disallowedByRobots: [],
  failures: [],
};

const site: SiteSnapshot = {
  ...snapshot,
  pages: snapshot.pages.map((p) => ({ ...p, url: "https://example.com/inicio" })),
};

describe("collectPerformanceSnapshot", () => {
  it("asks about the start page after redirects, phone first, then computer", async () => {
    const pagespeed = fake((strategy) => ok(result(strategy)));
    const collected = await collectPerformanceSnapshot(site, pagespeed.client);
    expect(pagespeed.asked).toEqual([
      ["https://example.com/inicio", "mobile"],
      ["https://example.com/inicio", "desktop"],
    ]);
    expect(collected).toEqual({
      url: "https://example.com/inicio",
      runs: [
        { strategy: "mobile", result: result("mobile"), error: null },
        { strategy: "desktop", result: result("desktop"), error: null },
      ],
    });
  });

  it("keeps the computer run when only the phone failed", async () => {
    const pagespeed = fake((strategy) =>
      strategy === "mobile" ? err({ kind: "timeout", afterMs: 60_000 }) : ok(result(strategy)),
    );
    const collected = await collectPerformanceSnapshot(site, pagespeed.client);
    expect(collected.runs.map((r) => r.error)).toEqual(["o PageSpeed não respondeu em 60 s", null]);
  });

  it("does not ask again after Google refused the key or the quota ran out", async () => {
    const pagespeed = fake(() =>
      err({ kind: "blocked", reason: "o limite de pedidos do PageSpeed acabou (429)" }),
    );
    const collected = await collectPerformanceSnapshot(snapshot, pagespeed.client);
    expect(pagespeed.asked).toHaveLength(1);
    expect(collected.runs[1]).toEqual({
      strategy: "desktop",
      result: null,
      error: "não pedido, porque o limite de pedidos do PageSpeed acabou (429)",
    });
  });

  it("falls back to the target when no page was read", async () => {
    const pagespeed = fake((strategy) => ok(result(strategy)));
    await collectPerformanceSnapshot({ ...snapshot, pages: [] }, pagespeed.client);
    expect(pagespeed.asked[0]?.[0]).toBe("https://example.com/");
  });

  it("words every kind of error", () => {
    expect(pageSpeedReason({ kind: "network", message: "a" })).toBe("a");
    expect(pageSpeedReason({ kind: "invalid-url", reason: "b" })).toBe("b");
    expect(pageSpeedReason({ kind: "check-failed", checkId: "x", message: "c" })).toBe("c");
  });
});
