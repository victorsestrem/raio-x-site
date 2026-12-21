import type { Finding } from "@raio-x-site/core";

import { failed, passed, snapshotCheck, type Rule } from "../define.js";
import { pageSpeedRuns, STRATEGY_LABEL, unmeasured } from "./shared.js";

const TITLE = "Nota de velocidade (PageSpeed)";

const base = {
  id: "performance/lab-score",
  area: "performance",
  passedTitle: "Nota boa de velocidade no teste do Google",
  whyItMatters:
    "Página lenta perde gente antes de mostrar qualquer coisa, principalmente no celular e no 4G. A velocidade também é um dos sinais que o Google usa para ordenar os resultados.",
  howToFix:
    "Comece pelo que o PageSpeed aponta como maior economia: imagens no tamanho certo e em formato moderno (WebP ou AVIF), menos JavaScript carregado no início e cache nos arquivos que não mudam.",
} as const;

/** Lighthouse colors 0–49 as poor and 50–89 as needs improvement (performance-scoring docs). */
export const slowScore: Rule = {
  ...base,
  severity: "high",
  title: "Página lenta no teste de velocidade do Google",
};
export const mediumScore: Rule = {
  ...base,
  severity: "medium",
  title: "Velocidade a melhorar no teste do Google",
};

/** The anchor of the area: without it, Velocidade has no score. */
export const labScoreCheck = snapshotCheck(
  { id: base.id, area: base.area, title: TITLE },
  (snapshot): Finding[] => {
    const runs = pageSpeedRuns(snapshot);
    if ("skip" in runs) return [unmeasured(slowScore, TITLE, runs.skip)];
    const scores = runs.results.flatMap(({ strategy, lab }) =>
      lab.score === null ? [] : [{ strategy, score: lab.score }],
    );
    if (scores.length === 0) {
      return [unmeasured(slowScore, TITLE, "O PageSpeed respondeu sem a nota de velocidade.")];
    }
    const worst = Math.min(...scores.map(({ score }) => score));
    const version = runs.results.flatMap((r) => r.lighthouseVersion ?? [])[0];
    const evidence = [
      [
        ...scores.map(({ strategy, score }) => `${STRATEGY_LABEL[strategy]}: ${String(score)}/100`),
        ...runs.missing,
      ].join(" · "),
      `Medição de laboratório do Google${version === undefined ? "" : ` (Lighthouse ${version})`}: um carregamento simulado, que muda um pouco a cada rodada, e não a experiência de visitantes reais.`,
    ].join(". ");
    if (worst < 50) return [failed(slowScore, evidence)];
    if (worst < 90) return [failed(mediumScore, evidence)];
    return [passed(slowScore, evidence)];
  },
);
