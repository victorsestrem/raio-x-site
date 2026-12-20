import { browserVisits, skipped, where } from "../browser.js";
import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";

export const ctaBelowFold: Rule = {
  id: "mobile-ui/cta-below-fold",
  area: "mobile-ui",
  severity: "low",
  title: "O botão principal só aparece depois de rolar, no celular",
  passedTitle: "O botão principal aparece sem rolar, no celular",
  whyItMatters:
    "Muita gente decide nos primeiros segundos, sem rolar. Se o botão de contato, orçamento ou compra só aparece mais abaixo, parte das pessoas nem chega a vê-lo.",
  howToFix:
    "Traga o botão principal (WhatsApp, orçamento, comprar, agendar) para a primeira tela do celular: logo abaixo do título, com texto claro e destaque de cor.",
};

export const ctaBelowFoldCheck = snapshotCheck(
  { id: "mobile-ui/cta-below-fold", area: "mobile-ui", title: "Botão principal no celular" },
  (snapshot) => {
    const found = browserVisits(snapshot, ["phone-portrait"]);
    if ("skip" in found) return skipped(ctaBelowFold, found.skip);
    const start = found.visits[0];
    const action = start?.layout?.primaryAction ?? null;
    if (start === undefined || action === null) {
      return [
        notChecked(
          ctaBelowFold,
          "Nenhum botão com cara de ação principal (contato, orçamento, comprar…) foi identificado na página inicial.",
        ),
      ];
    }
    const at = `${action.label} a ${String(Math.round(action.top))} px do topo; a tela tem ${String(start.height)} px`;
    return action.top >= start.height
      ? [failed(ctaBelowFold, `${where(start)}: ${at}.`)]
      : [passed(ctaBelowFold, `${where(start)}: ${at}.`)];
  },
);
