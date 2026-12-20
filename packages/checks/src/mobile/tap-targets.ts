import { browserVisits, skipped, where } from "../browser.js";
import { failed, passed, snapshotCheck, type Rule } from "../define.js";

export const smallTapTargets: Rule = {
  id: "mobile-ui/small-tap-targets",
  area: "mobile-ui",
  severity: "low",
  title: "Botões e links pequenos demais para o dedo no celular",
  passedTitle: "Botões e links do tamanho do dedo no celular",
  whyItMatters:
    "Alvos menores que 48 × 48 px fazem a pessoa errar o toque e abrir a coisa errada, ou desistir. Google e Android recomendam pelo menos 48 px.",
  howToFix:
    "Aumente a área de toque dos botões, ícones e links de menu para pelo menos 48 × 48 px (padding ajuda sem mudar o desenho) e deixe espaço entre eles.",
};

const EXAMPLES = 5;

export const tapTargetsCheck = snapshotCheck(
  { id: "mobile-ui/small-tap-targets", area: "mobile-ui", title: "Tamanho dos alvos de toque" },
  (snapshot) => {
    const found = browserVisits(snapshot, ["phone-portrait"]);
    if ("skip" in found) return skipped(smallTapTargets, found.skip);
    let total = 0;
    let small = 0;
    const parts: string[] = [];
    for (const visit of found.visits) {
      const layout = visit.layout;
      if (layout === null) continue;
      total += layout.tapTargetCount;
      small += layout.smallTapTargetCount;
      if (layout.smallTapTargetCount === 0) continue;
      const examples = layout.smallTapTargets
        .slice(0, EXAMPLES)
        .map((t) => `${t.label} (${String(t.width)} × ${String(t.height)})`)
        .join(", ");
      parts.push(
        `${where(visit)}: ${String(layout.smallTapTargetCount)} de ${String(layout.tapTargetCount)} — ${examples}`,
      );
    }
    return small === 0
      ? [
          passed(
            smallTapTargets,
            `${String(total)} alvo(s) de toque conferidos, todos com 48 px ou mais.`,
          ),
        ]
      : [
          failed(
            smallTapTargets,
            `${String(small)} de ${String(total)} alvos menores que 48 px. ${parts.join(" · ")}`,
          ),
        ];
  },
);
