import type { Area } from "./area.js";
import type { Finding } from "./finding.js";
import type { Severity } from "./severity.js";

/**
 * Scoring rule (deliberately simple, so a site owner can follow it):
 *
 * 1. Each area starts at 100.
 * 2. Every `failed` finding subtracts the penalty of its severity (table below).
 * 3. `passed` findings subtract nothing; `not-checked` findings are ignored entirely.
 * 4. The score never goes below 0.
 * 5. An area with no `failed` or `passed` finding of severity above `info` has no score (`null`):
 *    we do not grade what we could not see, and `info` findings (what the site is built with, DKIM
 *    that cannot be seen from outside) are facts, not grades.
 * 6. An area with an anchor check (`AREA_ANCHOR`) has no score until that check was verified: the
 *    side checks alone would grade the area without having looked at what it is about. Its findings
 *    are still counted and listed.
 * 7. The overall score is the mean of the areas that have a score, except the ones in
 *    `OUT_OF_OVERALL`. When no other area has a score, there is no overall score either.
 *
 * Penalties are tuned so that one critical issue alone drops an area to 60 and two make it fail.
 */
export const SEVERITY_PENALTY: Readonly<Record<Severity, number>> = {
  critical: 40,
  high: 20,
  medium: 10,
  low: 4,
  info: 0,
};

/**
 * The finding an area cannot be graded without. "Front-end errors" is about what breaks in the
 * browser: repeated ids and exposed keys, readable from the HTML, do not make up for not looking.
 * Accessibility needs its audit to have run, and privacy needs the page to have been opened: a link
 * to a policy says nothing about what is stored before anyone accepts it. Speed needs PageSpeed's
 * own score: without a key, nothing else in the area was measured.
 */
export const AREA_ANCHOR: Readonly<Partial<Record<Area, Finding["id"]>>> = {
  performance: "performance/lab-score",
  "frontend-errors": "frontend-errors/console-errors",
  accessibility: "accessibility/automated-audit",
  privacy: "privacy/ad-trackers-before-consent",
};

/**
 * Areas graded on their own, outside the overall score. A missing sales item is an opportunity, not a
 * defect, and never weighs more than medium: in the mean, it would raise the score of a bad site.
 */
export const OUT_OF_OVERALL: ReadonlySet<Area> = new Set<Area>(["sales"]);

export interface AreaScore {
  readonly area: Area;
  /** 0–100, or `null` when nothing in the area, or not its anchor check, could be verified. */
  readonly score: number | null;
  readonly failed: number;
  readonly passed: number;
  readonly notChecked: number;
}

export const scoreArea = (area: Area, findings: readonly Finding[]): AreaScore => {
  let failed = 0;
  let passed = 0;
  let notChecked = 0;
  let penalty = 0;
  let graded = false;
  const anchor = AREA_ANCHOR[area];
  let anchored = anchor === undefined;

  for (const finding of findings) {
    if (finding.area !== area) continue;
    if (finding.status !== "not-checked" && finding.severity !== "info") graded = true;
    if (finding.status !== "not-checked" && finding.id === anchor) anchored = true;
    switch (finding.status) {
      case "failed":
        failed += 1;
        penalty += SEVERITY_PENALTY[finding.severity];
        break;
      case "passed":
        passed += 1;
        break;
      case "not-checked":
        notChecked += 1;
        break;
    }
  }

  const score = graded && anchored ? Math.max(0, 100 - penalty) : null;
  return { area, score, failed, passed, notChecked };
};

/** Rule 7: the mean of the areas that count, rounded, or `null` when none of them has a score. */
export const overallScoreOf = (areas: readonly AreaScore[]): number | null => {
  const counted = areas.flatMap(({ area, score }) =>
    score === null || OUT_OF_OVERALL.has(area) ? [] : [score],
  );
  return counted.length === 0
    ? null
    : Math.round(counted.reduce((sum, score) => sum + score, 0) / counted.length);
};
