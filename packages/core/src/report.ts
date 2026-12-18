import { AREAS } from "./area.js";
import type { Finding } from "./finding.js";
import { scoreArea, type AreaScore } from "./score.js";
import { severityRank } from "./severity.js";

export interface Report {
  readonly targetUrl: string;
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
}

export interface BuildReportInput {
  readonly targetUrl: string;
  readonly startedAt: Date;
  readonly finishedAt: Date;
  readonly findings: readonly Finding[];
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

export const buildReport = (input: BuildReportInput): Report => {
  const areas = AREAS.map((area) => scoreArea(area, input.findings));
  const scored = areas.flatMap((a) => (a.score === null ? [] : [a.score]));
  const overallScore =
    scored.length === 0 ? null : Math.round(scored.reduce((sum, s) => sum + s, 0) / scored.length);

  return {
    targetUrl: input.targetUrl,
    startedAt: input.startedAt.toISOString(),
    finishedAt: input.finishedAt.toISOString(),
    durationMs: Math.max(0, input.finishedAt.getTime() - input.startedAt.getTime()),
    overallScore,
    areas,
    findings: [...input.findings].sort(compareFindings),
    partial: input.findings.some((f) => f.status === "not-checked"),
  };
};
