import type { LinkKind, LinkResult, SiteSnapshot } from "@raio-x-site/core";

import { pathOf } from "../define.js";

export const LINKS_NOT_CHECKED = "Os links não foram conferidos nesta análise.";

/** A link is broken when the server answers an error, or when the address does not answer at all. */
export const isBroken = (result: LinkResult): boolean =>
  (result.status !== null && result.status >= 400) || result.errorKind === "network";

/** No verdict: timed out, refused on purpose (robots.txt, hidden path) or the runtime could not ask. */
export const isUnverified = (result: LinkResult): boolean =>
  result.status === null && result.errorKind !== "network";

export const resultsOf = (snapshot: SiteSnapshot, kind: LinkKind): readonly LinkResult[] =>
  snapshot.links?.results.filter((r) => r.kind === kind) ?? [];

/** "https://x.com/a (404) em /contato": what broke, how, and where it is shown. */
export const describeBroken = (result: LinkResult): string => {
  const why = result.status === null ? "não responde" : String(result.status);
  return `${result.url} (${why}) em ${pathOf(result.foundOn)}`;
};

/** The passed evidence also says what was not looked at, so "ok" is never overstated. */
export const coverage = (snapshot: SiteSnapshot, kind: LinkKind, noun: string): string => {
  const results = resultsOf(snapshot, kind);
  const unverified = results.filter(isUnverified).length;
  const skipped = snapshot.links?.skippedOverLimit[kind] ?? 0;
  const parts = [`${String(results.length - unverified)} ${noun} conferidos, nenhum quebrado`];
  if (unverified > 0) parts.push(`${String(unverified)} sem resposta a tempo ou não pedidos`);
  if (skipped > 0) parts.push(`${String(skipped)} além do limite desta análise`);
  return `${parts.join("; ")}.`;
};
