import type { AreaScore, Finding, Report } from "@raio-x-site/core";

/** What a reader counts in one area: problems and passes leave out the `info` findings. */
export interface AreaCounts {
  readonly area: AreaScore["area"];
  readonly score: number | null;
  readonly failed: number;
  readonly passed: number;
  readonly notChecked: number;
  readonly info: number;
}

const isInfo = (f: Finding): boolean => f.severity === "info" && f.status !== "not-checked";

/**
 * Counts per area for the report and the terminal summary. The core counts an `info` finding as
 * passed or failed; a reader sees it as information, so it gets its own column.
 */
export const areaCounts = (report: Report): AreaCounts[] =>
  report.areas
    .map((a) => {
      const own = report.findings.filter((f) => f.area === a.area);
      return {
        area: a.area,
        score: a.score,
        failed: own.filter((f) => f.status === "failed" && !isInfo(f)).length,
        passed: own.filter((f) => f.status === "passed" && !isInfo(f)).length,
        notChecked: own.filter((f) => f.status === "not-checked").length,
        info: own.filter(isInfo).length,
      };
    })
    .filter((a) => a.failed + a.passed + a.notChecked + a.info > 0);
