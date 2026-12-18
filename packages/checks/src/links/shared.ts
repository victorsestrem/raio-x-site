import type { LinkKind, LinkResult, SiteSnapshot } from "@raio-x-site/core";

import { pathOf } from "../define.js";

export const LINKS_NOT_CHECKED = "Os links não foram conferidos nesta análise.";

/**
 * Answers that mean "no robots here", not "gone": login walls (401), bot shields such as
 * Cloudflare's (403), rate limits (429) and LinkedIn's private 999. A person may open the page fine.
 */
export const BOT_BLOCK_STATUSES: ReadonlySet<number> = new Set([401, 403, 429, 999]);

export const isBotBlockedStatus = (status: number | null): boolean =>
  status !== null && BOT_BLOCK_STATUSES.has(status);

export const isBotBlocked = (result: LinkResult): boolean => isBotBlockedStatus(result.status);

/** "2 recusaram a conferência automática (…)": shared wording for links and pages. */
export const botBlockedNote = (count: number): string =>
  `${String(count)} ${count === 1 ? "recusou" : "recusaram"} a conferência automática (401, 403, 429 ou 999): abra à mão para ter certeza`;

/** A link is broken when the server answers an error, or when the address does not answer at all. */
export const isBroken = (result: LinkResult): boolean =>
  (result.status !== null && result.status >= 400 && !isBotBlocked(result)) ||
  result.errorKind === "network";

/**
 * No verdict: timed out, refused on purpose (robots.txt, hidden path, internal address), the
 * runtime could not ask, or the site turned the robot away.
 */
export const isUnverified = (result: LinkResult): boolean =>
  (result.status === null && result.errorKind !== "network") || isBotBlocked(result);

export const resultsOf = (snapshot: SiteSnapshot, kind: LinkKind): readonly LinkResult[] =>
  snapshot.links?.results.filter((r) => r.kind === kind) ?? [];

/** "https://x.com/a (404) em /contato": what broke, how, and where it is shown. */
export const describeBroken = (result: LinkResult): string => {
  const why = result.status === null ? "não responde" : String(result.status);
  return `${result.url} (${why}) em ${pathOf(result.foundOn)}`;
};

/** What was not looked at, so neither "ok" nor a problem list overstates the coverage. */
const notCoveredParts = (snapshot: SiteSnapshot, kind: LinkKind): string[] => {
  const results = resultsOf(snapshot, kind);
  const botBlocked = results.filter(isBotBlocked).length;
  const unverified = results.filter(isUnverified).length - botBlocked;
  const skipped = snapshot.links?.skippedOverLimit[kind] ?? 0;
  const parts: string[] = [];
  if (botBlocked > 0) parts.push(botBlockedNote(botBlocked));
  if (unverified > 0) parts.push(`${String(unverified)} sem resposta a tempo ou não pedidos`);
  if (skipped > 0) parts.push(`${String(skipped)} além do limite desta análise`);
  return parts;
};

/** The passed evidence also says what was not looked at, so "ok" is never overstated. */
export const coverage = (snapshot: SiteSnapshot, kind: LinkKind, noun: string): string => {
  const results = resultsOf(snapshot, kind);
  const checked = results.length - results.filter(isUnverified).length;
  const parts = [`${String(checked)} ${noun} conferidos, nenhum quebrado`];
  return `${[...parts, ...notCoveredParts(snapshot, kind)].join("; ")}.`;
};

/** The failed evidence: the broken list, then what could not be checked. */
export const brokenEvidence =
  (snapshot: SiteSnapshot, kind: LinkKind) =>
  (list: string): string => {
    const rest = notCoveredParts(snapshot, kind);
    return rest.length === 0 ? list : `${list}. Fora da conta: ${rest.join("; ")}.`;
  };
