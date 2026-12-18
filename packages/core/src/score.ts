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
 * 5. An area with no `failed` or `passed` finding has no score (`null`): we do not grade what we
 *    could not see.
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

export interface AreaScore {
  readonly area: Area;
  /** 0–100, or `null` when nothing in the area could be verified. */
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

  for (const finding of findings) {
    if (finding.area !== area) continue;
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

  const score = failed + passed === 0 ? null : Math.max(0, 100 - penalty);
  return { area, score, failed, passed, notChecked };
};
