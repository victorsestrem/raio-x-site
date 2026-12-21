import type { Finding, PageSpeedResult, PageSpeedStrategy, SiteSnapshot } from "@raio-x-site/core";

import { notChecked, type Rule } from "../define.js";

/** What the report says, in one line, when there is no key: how to get one. */
export const NEEDS_KEY =
  "Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED_API_KEY=<sua chave> (passo a passo no README).";

export const STRATEGY_LABEL: Readonly<Record<PageSpeedStrategy, string>> = {
  mobile: "Celular",
  desktop: "Computador",
};

export interface PageSpeedRuns {
  /** Runs with a result, phone first. */
  readonly results: readonly PageSpeedResult[];
  /** `Computador: não conferido (…)` for each run without one. */
  readonly missing: readonly string[];
}

/** The runs that answered, or why there are none (the evidence of every `not-checked`). */
export const pageSpeedRuns = (
  snapshot: SiteSnapshot,
): PageSpeedRuns | { readonly skip: string } => {
  const performance = snapshot.performance;
  if (performance === null) return { skip: NEEDS_KEY };
  const results = performance.runs.flatMap(({ result }) => (result === null ? [] : [result]));
  const missing = performance.runs.flatMap(({ strategy, error }) =>
    error === null ? [] : [`${STRATEGY_LABEL[strategy]}: não conferido (${error})`],
  );
  if (results.length === 0) {
    return { skip: `O PageSpeed não deu resposta. ${missing.join("; ")}.` };
  }
  return { results, missing };
};

/** "No celular" or "No computador": the run a single-strategy check reads, phone first. */
export const inRun = (result: PageSpeedResult): string =>
  result.strategy === "mobile" ? "No celular" : "No computador";

const decimal = (n: number, digits: number): string => n.toFixed(digits).replace(".", ",");

export const duration = (ms: number): string =>
  ms >= 1000 ? `${decimal(ms / 1000, 1)} s` : `${String(Math.round(ms))} ms`;

export const megabytes = (bytes: number): string => `${decimal(bytes / 1_000_000, 1)} MB`;

/**
 * "Not checked" under the neutral name of the check: the problem title ("Visitantes reais acham o
 * site lento") would state what nobody measured.
 */
export const unmeasured = (rule: Rule, checkTitle: string, reason: string): Finding => ({
  ...notChecked(rule, reason),
  title: checkTitle,
});
