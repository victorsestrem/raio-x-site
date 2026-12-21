import { browserVisits, skipped, where } from "../browser.js";
import { snapshotCheck, verdict, type Rule } from "../define.js";

export const horizontalScroll: Rule = {
  id: "mobile-ui/horizontal-scroll",
  area: "mobile-ui",
  severity: "medium",
  title: "A página é mais larga que a tela do celular ou do tablet",
  passedTitle: "A página cabe na largura do celular e do tablet",
  whyItMatters:
    "Quando a página passa da largura da tela, quem visita precisa arrastar para o lado ou dar zoom para ler. No celular isso parece site quebrado, e o Google avalia a versão de celular.",
  howToFix:
    'Confira se a página tem <meta name="viewport" content="width=device-width, initial-scale=1"> e procure o elemento largo demais (imagem, tabela ou bloco com largura fixa em px): use max-width: 100% e larguras em %.',
};

/** A pixel of slack: rounding in the layout engine is not a problem anyone sees. */
const SLACK_PX = 1;

export const horizontalScrollCheck = snapshotCheck(
  { id: "mobile-ui/horizontal-scroll", area: "mobile-ui", title: "Rolagem lateral" },
  (snapshot) => {
    const found = browserVisits(snapshot, [
      "phone-portrait",
      "phone-landscape",
      "tablet-portrait",
      "tablet-landscape",
    ]);
    if ("skip" in found) return skipped(horizontalScroll, found.skip);
    const offenders = found.visits.flatMap((visit) =>
      visit.layout !== null && visit.layout.scrollWidth > visit.width + SLACK_PX
        ? [`${where(visit)}: ${String(Math.round(visit.layout.scrollWidth))} px de largura`]
        : [],
    );
    return [
      verdict(
        horizontalScroll,
        offenders,
        (list) => list,
        `${String(found.visits.length)} tela(s) de celular e tablet conferidas, nenhuma rola para o lado.`,
      ),
    ];
  },
);
