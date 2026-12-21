import type { Area } from "./area.js";
import type { Finding, FindingStatus } from "./finding.js";
import type { Logger, Ports } from "./ports.js";
import { err } from "./result.js";
import type { Severity } from "./severity.js";
import type { SiteSnapshot } from "./snapshot.js";

export const makeFinding = (
  overrides: Partial<Finding> & { area?: Area; severity?: Severity; status?: FindingStatus } = {},
): Finding => ({
  id: "seo/example",
  area: "seo",
  severity: "medium",
  status: "failed",
  title: "Example finding",
  evidence: "<title> is missing",
  whyItMatters: "Search engines show the title in results.",
  howToFix: "Add a <title> to every page.",
  ...overrides,
});

export const snapshot: SiteSnapshot = {
  targetUrl: "https://example.com/",
  collectedAt: "2026-12-18T12:00:00.000Z",
  pages: [
    {
      requestedUrl: "https://example.com/",
      url: "https://example.com/",
      status: 200,
      headers: {},
      html: "<html></html>",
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

export interface RecordingLogger extends Logger {
  readonly entries: { level: string; message: string }[];
}

export const makePorts = (): Ports & { logger: RecordingLogger } => {
  const entries: { level: string; message: string }[] = [];
  const log =
    (level: string) =>
    (message: string): void => {
      entries.push({ level, message });
    };
  const offline = { kind: "unavailable", message: "offline test double" } as const;
  return {
    http: { request: () => Promise.resolve(err(offline)) },
    dns: {
      resolveTxt: () => Promise.resolve(err(offline)),
      resolveMx: () => Promise.resolve(err(offline)),
      resolveAddresses: () => Promise.resolve(err(offline)),
    },
    clock: { now: () => new Date("2026-12-18T12:00:00.000Z") },
    logger: {
      entries,
      debug: log("debug"),
      info: log("info"),
      warn: log("warn"),
      error: log("error"),
    },
  };
};
