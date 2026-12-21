import { browserVisits, skipped, where } from "../browser.js";
import { failed, passed, snapshotCheck, type Rule } from "../define.js";

export const smallText: Rule = {
  id: "mobile-ui/small-text",
  area: "mobile-ui",
  severity: "low",
  title: "Letra pequena demais para ler no celular",
  passedTitle: "Letra de tamanho legível no celular",
  whyItMatters:
    "Texto abaixo de 12 px obriga quem visita a dar zoom para ler, principalmente quem tem mais de 40 anos. Texto que ninguém lê não vende.",
  howToFix:
    "Use pelo menos 16 px no texto corrido e nunca menos de 12 px em legendas e rodapés. Prefira unidades rem e não reduza a fonte nas regras de celular.",
};

const EXAMPLES = 3;

export const smallTextCheck = snapshotCheck(
  { id: "mobile-ui/small-text", area: "mobile-ui", title: "Tamanho da letra no celular" },
  (snapshot) => {
    const found = browserVisits(snapshot, ["phone-portrait"]);
    if ("skip" in found) return skipped(smallText, found.skip);
    const parts = found.visits.flatMap((visit) => {
      const layout = visit.layout;
      if (layout === null || layout.smallTextCount === 0) return [];
      const examples = layout.smallText
        .slice(0, EXAMPLES)
        .map((t) => `"${t.text}" (${String(t.fontSizePx).replace(".", ",")} px)`)
        .join(", ");
      return [`${where(visit)}: ${String(layout.smallTextCount)} trecho(s) — ${examples}`];
    });
    return parts.length === 0
      ? [passed(smallText, "Nenhum texto abaixo de 12 px no celular.")]
      : [failed(smallText, parts.join(" · "))];
  },
);
