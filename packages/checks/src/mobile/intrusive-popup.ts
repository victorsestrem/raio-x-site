import { browserVisits, skipped, where } from "../browser.js";
import { snapshotCheck, verdict, type Rule } from "../define.js";

export const intrusivePopup: Rule = {
  id: "mobile-ui/intrusive-popup",
  area: "mobile-ui",
  severity: "medium",
  title: "Uma janela tampa mais da metade da tela do celular ao abrir",
  passedTitle: "Nenhuma janela tampa a tela do celular ao abrir",
  whyItMatters:
    "Pop-up que cobre o conteúdo logo na chegada faz muita gente fechar o site, e o Google rebaixa páginas de celular com anúncios ou janelas intrusivas.",
  howToFix:
    "Troque a janela por uma faixa pequena (no topo ou no rodapé), mostre-a depois de a pessoa rolar ou ler um pouco, e deixe o botão de fechar grande e visível. Aviso de cookies também pode ser uma faixa.",
};

/** More than half of the screen (ESCOPO, section 3). */
export const POPUP_COVERAGE_LIMIT = 0.5;

export const intrusivePopupCheck = snapshotCheck(
  { id: "mobile-ui/intrusive-popup", area: "mobile-ui", title: "Janela que tampa a tela" },
  (snapshot) => {
    const found = browserVisits(snapshot, ["phone-portrait"]);
    if ("skip" in found) return skipped(intrusivePopup, found.skip);
    const offenders = found.visits.flatMap((visit) => {
      const overlay = visit.layout?.largestOverlay ?? null;
      return overlay !== null && overlay.coverage > POPUP_COVERAGE_LIMIT
        ? [
            `${where(visit)}: ${overlay.label} cobre ${String(Math.round(overlay.coverage * 100))}% da tela`,
          ]
        : [];
    });
    return [
      verdict(
        intrusivePopup,
        offenders,
        (list) => `${list}. Conferido no carregamento, sem clicar em nada.`,
        "Nenhum elemento fixo cobre mais da metade da tela do celular ao abrir.",
      ),
    ];
  },
);
