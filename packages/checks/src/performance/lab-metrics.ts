import type { Finding } from "@raio-x-site/core";

import { failed, passed, snapshotCheck, type Rule } from "../define.js";
import { duration, inRun, pageSpeedRuns, unmeasured } from "./shared.js";

const TITLE = "LCP e CLS no teste de laboratório";

const base = {
  id: "performance/lab-core-web-vitals",
  area: "performance",
  passedTitle: "Conteúdo principal aparece rápido e a tela não pula",
  whyItMatters:
    "O LCP mede quanto demora para o maior pedaço da tela (a foto ou o título principal) aparecer; o CLS mede quanto a tela pula enquanto carrega e faz a pessoa tocar no lugar errado.",
  howToFix:
    "Para o LCP: imagem principal leve, carregada logo no início e sem esperar JavaScript. Para o CLS: largura e altura em toda imagem, vídeo e anúncio, e espaço reservado para o que entra depois.",
} as const;

export const poorVitals: Rule = {
  ...base,
  severity: "medium",
  title: "Conteúdo principal demora ou a tela pula ao carregar",
};
export const fairVitals: Rule = {
  ...base,
  severity: "low",
  title: "Conteúdo principal ou estabilidade da tela a melhorar",
};

type Rating = "good" | "fair" | "poor";
const RATING_WORD: Readonly<Record<Rating, string>> = {
  good: "bom",
  fair: "precisa melhorar",
  poor: "ruim",
};

/**
 * Google's ranges for LCP and CLS (PageSpeed Insights "About", table of experience quality). They are
 * written for field data, real visitors; here they are only a reference for one lab load, which
 * Google does not rate with its own ranges.
 */
const rate = (value: number, good: number, poor: number): Rating =>
  value <= good ? "good" : value <= poor ? "fair" : "poor";

/** LCP and CLS of one lab run, phone first, rated with Google's ranges. */
export const labVitalsCheck = snapshotCheck(
  { id: base.id, area: base.area, title: TITLE },
  (snapshot): Finding[] => {
    const runs = pageSpeedRuns(snapshot);
    if ("skip" in runs) return [unmeasured(poorVitals, TITLE, runs.skip)];
    const run = runs.results.find(({ lab }) => lab.lcpMs !== null || lab.cls !== null);
    if (run === undefined) {
      return [
        unmeasured(poorVitals, TITLE, "O PageSpeed não mandou o LCP nem o CLS nesta rodada."),
      ];
    }
    const { lcpMs, cls } = run.lab;
    const rated = [
      ...(lcpMs === null
        ? []
        : [{ text: `LCP ${duration(lcpMs)}`, rating: rate(lcpMs, 2500, 4000) }]),
      ...(cls === null
        ? []
        : [{ text: `CLS ${cls.toFixed(2).replace(".", ",")}`, rating: rate(cls, 0.1, 0.25) }]),
    ];
    const absent =
      lcpMs === null
        ? " O LCP não veio nesta rodada."
        : cls === null
          ? " O CLS não veio nesta rodada."
          : "";
    const evidence = `${inRun(run)}, em laboratório: ${rated.map(({ text, rating }) => `${text} (${RATING_WORD[rating]})`).join(" · ")}.${absent}`;
    if (rated.some(({ rating }) => rating === "poor")) return [failed(poorVitals, evidence)];
    if (rated.some(({ rating }) => rating === "fair")) return [failed(fairVitals, evidence)];
    // The title of a pass says only what was measured.
    const passedTitle =
      lcpMs === null
        ? "A tela não pula ao carregar (o LCP não veio)"
        : cls === null
          ? "Conteúdo principal aparece rápido (o CLS não veio)"
          : base.passedTitle;
    return [passed({ ...poorVitals, passedTitle }, evidence)];
  },
);
