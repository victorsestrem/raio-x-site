import type { Area } from "./area.js";
import type { Finding } from "./finding.js";
import type { Ports } from "./ports.js";
import type { DomainError, Result } from "./result.js";
import type { SiteSnapshot } from "./snapshot.js";

/** One verification. Each check is an isolated plugin, testable without the network. */
export interface Check {
  /** Stable id, `<area>/<slug>`. */
  readonly id: string;
  readonly area: Area;
  /** Short human title, used when the check cannot run. */
  readonly title: string;
  run(snapshot: SiteSnapshot, ports: Ports): Promise<Result<readonly Finding[]>>;
}

export const describeError = (error: DomainError): string => {
  switch (error.kind) {
    case "invalid-url":
      return `Invalid URL: ${error.reason}`;
    case "check-failed":
      return error.message;
    case "network":
      return `Network error: ${error.message}`;
    case "timeout":
      return `Timed out after ${String(error.afterMs)} ms`;
    case "unavailable":
      return `Unavailable: ${error.message}`;
    case "blocked":
      return `Blocked: ${error.reason}`;
  }
};

/** The finding recorded when a check could not run. It never lowers a score. */
export const notCheckedFinding = (check: Check, reason: string): Finding => ({
  id: check.id,
  area: check.area,
  severity: "info",
  status: "not-checked",
  title: check.title,
  evidence: reason,
  whyItMatters: "This item could not be verified in this run, so it is not part of the score.",
  howToFix: "Run the analysis again later, or use the CLI for a full local run.",
});

/**
 * Runs a check and guarantees it never brings the report down: an error result or an unexpected
 * exception becomes a single `not-checked` finding.
 */
export const runCheck = async (
  check: Check,
  snapshot: SiteSnapshot,
  ports: Ports,
): Promise<readonly Finding[]> => {
  try {
    const result = await check.run(snapshot, ports);
    if (result.ok) {
      return result.value;
    }
    ports.logger.warn("check returned an error", { checkId: check.id, error: result.error });
    return [notCheckedFinding(check, describeError(result.error))];
  } catch (thrown: unknown) {
    const message = thrown instanceof Error ? thrown.message : String(thrown);
    ports.logger.error("check threw", { checkId: check.id, message });
    return [notCheckedFinding(check, `Unexpected error: ${message}`)];
  }
};

/** Runs every check sequentially (politeness first) and flattens the findings. */
export const runChecks = async (
  checks: readonly Check[],
  snapshot: SiteSnapshot,
  ports: Ports,
): Promise<readonly Finding[]> => {
  const findings: Finding[] = [];
  for (const check of checks) {
    findings.push(...(await runCheck(check, snapshot, ports)));
  }
  return findings;
};
