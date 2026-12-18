import {
  htmlPages,
  NO_HTML_PAGE,
  notChecked,
  pathOf,
  snapshotCheck,
  verdict,
  type Rule,
} from "../define.js";

export const singleH1: Rule = {
  id: "seo/h1",
  area: "seo",
  severity: "medium",
  title: "Página sem h1, ou com mais de um",
  passedTitle: "Cada página lida tem um único h1",
  whyItMatters:
    "O h1 é a manchete da página: diz ao Google e a quem usa leitor de tela qual é o assunto principal. Sem ele, ou com vários, o assunto fica confuso.",
  howToFix:
    "Deixe exatamente um <h1> por página, com o assunto principal. Os outros títulos viram <h2>, <h3>…",
};

export const headingOrder: Rule = {
  id: "seo/heading-order",
  area: "seo",
  severity: "low",
  title: "Títulos pulam níveis (ex.: de h1 direto para h3)",
  passedTitle: "Títulos em ordem",
  whyItMatters:
    "Os níveis de título formam o sumário da página. Pular níveis atrapalha quem navega por leitor de tela e deixa a estrutura menos clara para o Google.",
  howToFix:
    "Use os níveis em sequência: h1, depois h2, e h3 só dentro de um h2. Para mudar o tamanho da letra, use CSS, não outro nível.",
};

/** The first jump of more than one level, e.g. `h1 → h3`, or null. */
const firstSkip = (levels: readonly number[]): string | null => {
  let previous = 0;
  for (const level of levels) {
    if (level > previous + 1 && previous !== 0) return `h${String(previous)} → h${String(level)}`;
    previous = level;
  }
  return null;
};

export const headingsCheck = snapshotCheck(
  { id: "seo/headings", area: "seo", title: "Títulos (h1–h6)" },
  (snapshot) => {
    const pages = htmlPages(snapshot);
    if (pages.length === 0) return [notChecked(singleH1, NO_HTML_PAGE)];

    const wrongH1 = pages.flatMap(({ page, document }) => {
      const count = document.headings.filter((h) => h.level === 1).length;
      return count === 1 ? [] : [`${pathOf(page.url)} (${String(count)} h1)`];
    });
    const skips = pages.flatMap(({ page, document }) => {
      const skip = firstSkip(document.headings.map((h) => h.level));
      return skip === null ? [] : [`${pathOf(page.url)} (${skip})`];
    });

    return [
      verdict(singleH1, wrongH1, (list) => `Páginas: ${list}`, "Um h1 em cada página lida."),
      verdict(
        headingOrder,
        skips,
        (list) => `Saltos: ${list}`,
        "Nenhum salto de nível encontrado.",
      ),
    ];
  },
);
