import type {
  DomainError,
  PageSpeedClient,
  PageSpeedRun,
  PageSpeedStrategy,
  PerformanceSnapshot,
  SiteSnapshot,
} from "@raio-x-site/core";

/** Phone first: Google ranks by the phone version of a page. Two calls per report, no more. */
export const PAGESPEED_STRATEGIES: readonly PageSpeedStrategy[] = ["mobile", "desktop"];

/** Why there is no result, in the report's language. The adapter already removed the key. */
export const pageSpeedReason = (error: DomainError): string => {
  switch (error.kind) {
    case "timeout":
      return `o PageSpeed não respondeu em ${String(Math.round(error.afterMs / 1000))} s`;
    case "blocked":
    case "invalid-url":
      return error.reason;
    case "network":
    case "unavailable":
    case "check-failed":
      return error.message;
  }
};

/**
 * Asks PageSpeed about the start page, as the collector ended on it, on a phone and then on a
 * computer, one after the other. When Google refuses the first call (key refused, quota spent) the
 * second is not sent: the answer would be the same.
 */
export const collectPerformanceSnapshot = async (
  snapshot: SiteSnapshot,
  pagespeed: PageSpeedClient,
): Promise<PerformanceSnapshot> => {
  const url = snapshot.pages[0]?.url ?? snapshot.targetUrl;
  const runs: PageSpeedRun[] = [];
  let refused: string | null = null;
  for (const strategy of PAGESPEED_STRATEGIES) {
    if (refused !== null) {
      runs.push({ strategy, result: null, error: `não pedido, porque ${refused}` });
      continue;
    }
    const answer = await pagespeed.analyze(url, strategy);
    if (answer.ok) {
      runs.push({ strategy, result: answer.value, error: null });
      continue;
    }
    const reason = pageSpeedReason(answer.error);
    if (answer.error.kind === "blocked") refused = reason;
    runs.push({ strategy, result: null, error: reason });
  }
  return { url, runs };
};
