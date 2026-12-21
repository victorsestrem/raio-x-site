import { AREAS } from "./area.js";
import type { Finding } from "./finding.js";
import { maskKeys } from "./keys.js";
import type { BrowserEngine } from "./ports.js";
import type { ViewportId } from "./snapshot.js";
import { scoreArea, type AreaScore } from "./score.js";
import { severityRank } from "./severity.js";

/**
 * Version of the JSON shape of `Report` (see `report.schema.json`). Bumped on any breaking change,
 * so consumers of `--json` can tell what they are reading.
 */
export const REPORT_SCHEMA_VERSION = 1;

/** A print saved next to the report. The report keeps the path, never the image. */
export interface ScreenshotRef {
  /** The page that was opened. */
  readonly pageUrl: string;
  readonly viewport: ViewportId;
  readonly width: number;
  readonly height: number;
  readonly engine: BrowserEngine;
  /** Why the preferred engine was not used (WebKit missing…), `null` when it was. */
  readonly engineNote: string | null;
  /** Relative to the report file, `/`-separated. */
  readonly path: string;
}

export interface Report {
  readonly schemaVersion: typeof REPORT_SCHEMA_VERSION;
  readonly targetUrl: string;
  /** Final URLs of the pages that were read, start page first. */
  readonly pagesAnalyzed: readonly string[];
  /** ISO 8601. */
  readonly startedAt: string;
  /** ISO 8601. */
  readonly finishedAt: string;
  readonly durationMs: number;
  /** Rounded mean of the areas that have a score; `null` when none has. */
  readonly overallScore: number | null;
  /** Every area, in the canonical order of `AREAS`. */
  readonly areas: readonly AreaScore[];
  /** Worst first: failed before passed before not-checked, then by severity, then by id. */
  readonly findings: readonly Finding[];
  /** True when at least one finding is `not-checked`: the scan was not 100%. */
  readonly partial: boolean;
  /** Prints in six sizes (CLI with `--full`); empty when no browser ran. */
  readonly screenshots: readonly ScreenshotRef[];
}

export interface BuildReportInput {
  readonly targetUrl: string;
  readonly pagesAnalyzed?: readonly string[];
  readonly startedAt: Date;
  readonly finishedAt: Date;
  readonly findings: readonly Finding[];
  readonly screenshots?: readonly ScreenshotRef[];
}

const STATUS_ORDER: Readonly<Record<Finding["status"], number>> = {
  failed: 0,
  passed: 1,
  "not-checked": 2,
};

const compareFindings = (a: Finding, b: Finding): number =>
  STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
  severityRank(a.severity) - severityRank(b.severity) ||
  a.id.localeCompare(b.id);

/**
 * The one place every output (JSON, Markdown, terminal) goes through, so known API keys in what the
 * site shows — a page address with `?key=`, an evidence — are masked here, not in each format.
 */
export const buildReport = (input: BuildReportInput): Report => {
  const areas = AREAS.map((area) => scoreArea(area, input.findings));
  const scored = areas.flatMap((a) => (a.score === null ? [] : [a.score]));
  const overallScore =
    scored.length === 0 ? null : Math.round(scored.reduce((sum, s) => sum + s, 0) / scored.length);

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    targetUrl: maskKeys(input.targetUrl),
    pagesAnalyzed: (input.pagesAnalyzed ?? []).map(maskKeys),
    startedAt: input.startedAt.toISOString(),
    finishedAt: input.finishedAt.toISOString(),
    durationMs: Math.max(0, input.finishedAt.getTime() - input.startedAt.getTime()),
    overallScore,
    areas,
    findings: input.findings
      .map((f) => ({ ...f, evidence: maskKeys(f.evidence) }))
      .sort(compareFindings),
    partial: input.findings.some((f) => f.status === "not-checked"),
    screenshots: (input.screenshots ?? []).map((s) => ({ ...s, pageUrl: maskKeys(s.pageUrl) })),
  };
};
