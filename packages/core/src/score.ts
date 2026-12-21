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
 * to a policy says nothing about what is stored before anyone accepts it.
 */
export const AREA_ANCHOR: Readonly<Partial<Record<Area, Finding["id"]>>> = {
  "frontend-errors": "frontend-errors/console-errors",
  accessibility: "accessibility/automated-audit",
  privacy: "privacy/ad-trackers-before-consent",
};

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
