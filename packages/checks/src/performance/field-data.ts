import type { FieldCategory, FieldData, FieldMetric, Finding } from "@raio-x-site/core";

import { failed, passed, snapshotCheck, type Rule } from "../define.js";
import { duration, pageSpeedRuns, unmeasured } from "./shared.js";

const TITLE = "Velocidade para visitantes reais";

const base = {
  id: "performance/field-data",
  area: "performance",
  passedTitle: "Visitantes reais acham o site rápido",
  whyItMatters:
    "Este é o site como as pessoas de verdade viram, no celular e na internet delas, nos últimos 28 dias, segundo o Chrome. É o dado que o Google usa para avaliar a experiência da página.",
  howToFix:
    "Corrija primeiro o que o teste de laboratório aponta nesta área. Os dados reais mudam devagar: espere algumas semanas depois da correção para ver a diferença.",
} as const;

export const slowField: Rule = {
  ...base,
  severity: "medium",
  title: "Visitantes reais acham o site lento",
};
export const averageField: Rule = {
  ...base,
  severity: "low",
  title: "Visitantes reais acham o site mediano",
};

const CATEGORY_WORD: Readonly<Record<FieldCategory, string>> = {
  fast: "bom",
  average: "precisa melhorar",
  slow: "ruim",
};

const RANK: Readonly<Record<FieldCategory, number>> = { fast: 0, average: 1, slow: 2 };

const metric = (name: string, value: FieldMetric | null): string[] => {
  if (value === null || value.category === null) return [];
  const number = value.percentileMs === null ? "" : ` ${duration(value.percentileMs)}`;
  return [`${name}${number} (${CATEGORY_WORD[value.category]})`];
};

/** The overall rating Google gives, or the worst of the three metrics when it gives none. */
const overallOf = (field: FieldData): FieldCategory | null => {
  if (field.overall !== null) return field.overall;
  const categories = [field.lcp, field.inp, field.cls].flatMap((m) =>
    m?.category ? [m.category] : [],
  );
  return categories.reduce<FieldCategory | null>(
    (worst, c) => (worst === null || RANK[c] > RANK[worst] ? c : worst),
    null,
  );
};

/**
 * Real visitors, from the Chrome User Experience Report, kept apart from the lab measure. A site
 * with too few visitors has no such data: that says nothing about it, so it is not graded.
 */
export const fieldDataCheck = snapshotCheck(
  { id: base.id, area: base.area, title: TITLE },
  (snapshot): Finding[] => {
    const runs = pageSpeedRuns(snapshot);
    if ("skip" in runs) return [unmeasured(slowField, TITLE, runs.skip)];
    const withField = runs.results.find((r) => r.field !== null && overallOf(r.field) !== null);
    if (withField?.field === null || withField === undefined) {
      return [
        unmeasured(
          slowField,
          TITLE,
          "O Google não tem visitas suficientes deste site no Chrome para mostrar dados reais. É comum em site com pouco movimento e não conta na nota.",
        ),
      ];
    }
    const field = withField.field;
    const overall = overallOf(field) ?? "fast";
    const where = withField.strategy === "mobile" ? "no celular" : "no computador";
    const scope =
      field.scope === "origin" ? " (do site inteiro: esta página sozinha tem poucas visitas)" : "";
    const evidence = `Dados reais de visitantes ${where}, últimos 28 dias${scope}: ${[
      ...metric("LCP", field.lcp),
      ...metric("INP", field.inp),
      ...metric("CLS", field.cls),
    ].join(" · ")}. Geral: ${CATEGORY_WORD[overall]}.`;
    if (overall === "slow") return [failed(slowField, evidence)];
    if (overall === "average") return [failed(averageField, evidence)];
    return [passed(slowField, evidence)];
  },
);
