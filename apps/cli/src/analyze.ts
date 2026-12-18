import { ALL_CHECKS } from "@raio-x-site/checks";
import { collectSnapshot, type CollectOptions } from "@raio-x-site/collector";
import {
  buildReport,
  ok,
  runChecks,
  type Check,
  type Ports,
  type Report,
  type Result,
  type SiteSnapshot,
  type TargetUrl,
} from "@raio-x-site/core";

export interface Analysis {
  readonly report: Report;
  readonly snapshot: SiteSnapshot;
}

/** Collect → check → score: the whole engine in one call, for runtimes without call limits. */
export const analyze = async (
  target: TargetUrl,
  ports: Ports,
  options: CollectOptions,
  checks: readonly Check[] = ALL_CHECKS,
): Promise<Result<Analysis>> => {
  const startedAt = ports.clock.now();
  const snapshot = await collectSnapshot(target, ports, options);
  if (!snapshot.ok) return snapshot;
  const findings = await runChecks(checks, snapshot.value, ports);
  const report = buildReport({
    targetUrl: target.href,
    pagesAnalyzed: snapshot.value.pages.map((p) => p.url),
    startedAt,
    finishedAt: ports.clock.now(),
    findings,
  });
  return ok({ report, snapshot: snapshot.value });
};
