import type { BrowserVisitSnapshot, Finding, SiteSnapshot, ViewportId } from "@raio-x-site/core";
import { viewportSpec, VIEWPORTS } from "@raio-x-site/collector";

import { notChecked, pathOf, type Rule } from "./define.js";

/** What the CLI tells a person to do when the browser areas were not run. */
export const RUN_WITH_FULL =
  "Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).";

export const ALL_SIZES: readonly ViewportId[] = VIEWPORTS.map(({ id }) => id);

/**
 * The successful visits in the given sizes, or why there are none — the evidence of the
 * `not-checked` finding every browser check returns in that case.
 */
export const browserVisits = (
  snapshot: SiteSnapshot,
  sizes: readonly ViewportId[],
): { readonly visits: readonly BrowserVisitSnapshot[] } | { readonly skip: string } => {
  const browser = snapshot.browser;
  if (browser === null) return { skip: RUN_WITH_FULL };
  if (browser.kind === "unavailable")
    return { skip: `O navegador não pôde ser usado: ${browser.reason}.` };
  const inSizes = browser.visits.filter((v) => sizes.includes(v.viewport));
  const visits = inSizes.filter((v) => v.error === null && v.layout !== null);
  if (visits.length > 0) return { visits };
  const [why] = inSizes.flatMap((v) => (v.error === null ? [] : [v.error]));
  return {
    skip:
      why === undefined
        ? "Nenhuma página foi aberta no navegador nesse tamanho."
        : `Nenhuma página abriu no navegador nesse tamanho (${why}).`,
  };
};

/** `/sobre no Celular em pé (390 × 844)`. */
export const where = (visit: BrowserVisitSnapshot): string =>
  `${pathOf(visit.pageUrl)} no ${viewportSpec(visit.viewport).label} (${String(visit.width)} × ${String(visit.height)})`;

/** The `not-checked` finding for a browser check that has nothing to look at. */
export const skipped = (rule: Rule, reason: string): Finding[] => [notChecked(rule, reason)];
