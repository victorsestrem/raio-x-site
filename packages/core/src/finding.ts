import type { Area } from "./area.js";
import type { Severity } from "./severity.js";

/**
 * - `failed`: the check ran and found a problem.
 * - `passed`: the check ran and the site is fine.
 * - `not-checked`: the check could not run (timeout, missing data, quota). Never counts against the site.
 */
export type FindingStatus = "failed" | "passed" | "not-checked";

/** One line of the report, written for a site owner, not for an attacker. */
export interface Finding {
  /** Stable id, `<area>/<slug>`, e.g. `security/missing-hsts`. */
  readonly id: string;
  readonly area: Area;
  readonly severity: Severity;
  readonly status: FindingStatus;
  readonly title: string;
  /** What was observed: header value, URL, element. Public data only. */
  readonly evidence: string;
  /** Why it matters, in plain language. */
  readonly whyItMatters: string;
  /** How to fix it. Never exploitation steps. */
  readonly howToFix: string;
}
