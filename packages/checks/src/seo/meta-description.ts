import {
  htmlPages,
  NO_HTML_PAGE,
  pagesCount,
  notChecked,
  pathOf,
  snapshotCheck,
  verdict,
  type Rule,
} from "../define.js";

export const DESCRIPTION_MIN = 70;
export const DESCRIPTION_MAX = 160;

export const descriptionMissing: Rule = {
  id: "seo/meta-description-missing",
  area: "seo",
  severity: "medium",
  title: "Página sem meta descrição",
  passedTitle: "Todas as páginas lidas têm meta descrição",
  whyItMatters:
    "A meta descrição costuma ser o texto cinza embaixo do título no Google. Sem ela, o Google pega um pedaço qualquer da página, que raramente convence a clicar.",
  howToFix:
    'Adicione <meta name="description" content="..."> em cada página: uma ou duas frases sobre o que a pessoa encontra ali e por que escolher você.',
};

export const descriptionLength: Rule = {
  id: "seo/meta-description-length",
  area: "seo",
  severity: "low",
  title: `Meta descrição curta ou longa demais (ideal: ${String(DESCRIPTION_MIN)} a ${String(DESCRIPTION_MAX)} caracteres)`,
  passedTitle: "Meta descrições com bom tamanho",
  whyItMatters:
    "Descrição curta deixa espaço sem uso no resultado da busca; longa demais é cortada.",
  howToFix: `Reescreva cada descrição para ficar entre ${String(DESCRIPTION_MIN)} e ${String(DESCRIPTION_MAX)} caracteres.`,
};

export const metaDescriptionCheck = snapshotCheck(
  { id: "seo/meta-description", area: "seo", title: "Meta descrição" },
  (snapshot) => {
    const pages = htmlPages(snapshot);
    if (pages.length === 0) return [notChecked(descriptionMissing, NO_HTML_PAGE)];

    const missing = pages.filter((p) => !p.document.metaDescription).map((p) => pathOf(p.page.url));
    const badLength = pages.flatMap(({ page, document }) => {
      const length = document.metaDescription?.length ?? 0;
      return document.metaDescription && (length < DESCRIPTION_MIN || length > DESCRIPTION_MAX)
        ? [`${pathOf(page.url)} (${String(length)})`]
        : [];
    });

    const findings = [
      verdict(
        descriptionMissing,
        missing,
        (list) => `Sem meta descrição: ${list}`,
        `Meta descrição em todas as páginas lidas (${pagesCount(pages.length)}).`,
      ),
    ];
    if (missing.length < pages.length) {
      findings.push(
        verdict(
          descriptionLength,
          badLength,
          (list) => `Fora do tamanho (caracteres): ${list}`,
          "Todas as descrições têm entre 70 e 160 caracteres.",
        ),
      );
    }
    return findings;
  },
);
