import { browserVisits, skipped, where } from "../browser.js";
import { failed, passed, snapshotCheck, type Rule } from "../define.js";

export const mobileMenu: Rule = {
  id: "mobile-ui/mobile-menu",
  area: "mobile-ui",
  severity: "medium",
  title: "Sem menu visível no celular",
  passedTitle: "Menu visível no celular",
  whyItMatters:
    "Sem menu (o botão ☰ ou uma navegação que caiba na tela), quem chega pelo celular não acha as outras páginas: serviços, preços, contato.",
  howToFix:
    'Mostre um botão de menu no celular, com texto ou aria-label "Menu", que abre a lista de páginas; ou uma navegação curta que caiba na largura da tela.',
};

export const mobileMenuCheck = snapshotCheck(
  { id: "mobile-ui/mobile-menu", area: "mobile-ui", title: "Menu no celular" },
  (snapshot) => {
    const found = browserVisits(snapshot, ["phone-portrait"]);
    if ("skip" in found) return skipped(mobileMenu, found.skip);
    const missing = found.visits.filter((v) => v.layout?.mobileMenu.present !== true);
    if (missing.length > 0) {
      return [
        failed(
          mobileMenu,
          `Nenhum botão de menu nem navegação visível: ${missing.map(where).join(", ")}.`,
        ),
      ];
    }
    const first = found.visits[0];
    const proof = first?.layout?.mobileMenu.proof ?? "menu encontrado";
    return [
      passed(mobileMenu, `${proof} (${String(found.visits.length)} página(s) conferida(s)).`),
    ];
  },
);
