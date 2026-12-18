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

export const TITLE_MIN = 30;
export const TITLE_MAX = 60;

export const titleMissing: Rule = {
  id: "seo/title-missing",
  area: "seo",
  severity: "high",
  title: "Página sem título",
  passedTitle: "Todas as páginas lidas têm título",
  whyItMatters:
    "O título é o texto azul que aparece no Google e o nome da aba do navegador. Sem ele, o Google inventa um, e quase sempre pior.",
  howToFix:
    "Coloque uma tag <title> única em cada página, dizendo o que a página oferece e o nome da empresa. Em WordPress, um plugin de SEO (Yoast, Rank Math) faz isso por página.",
};

export const titleLength: Rule = {
  id: "seo/title-length",
  area: "seo",
  severity: "low",
  title: `Título curto ou longo demais (ideal: ${String(TITLE_MIN)} a ${String(TITLE_MAX)} caracteres)`,
  passedTitle: "Títulos com bom tamanho",
  whyItMatters:
    "Título curto demais desperdiça espaço para convencer a pessoa a clicar; longo demais é cortado com reticências no resultado do Google.",
  howToFix: `Ajuste cada título para ficar entre ${String(TITLE_MIN)} e ${String(TITLE_MAX)} caracteres: o principal serviço ou produto primeiro, o nome da empresa no fim.`,
};

export const titleCheck = snapshotCheck(
  { id: "seo/title", area: "seo", title: "Título das páginas" },
  (snapshot) => {
    const pages = htmlPages(snapshot);
    if (pages.length === 0) return [notChecked(titleMissing, NO_HTML_PAGE)];

    const missing = pages.filter((p) => !p.document.title).map((p) => pathOf(p.page.url));
    const badLength = pages.flatMap(({ page, document }) => {
      const length = document.title?.length ?? 0;
      return document.title && (length < TITLE_MIN || length > TITLE_MAX)
        ? [`${pathOf(page.url)} (${String(length)})`]
        : [];
    });

    const findings = [
      verdict(
        titleMissing,
        missing,
        (list) => `Sem <title>: ${list}`,
        `Título em todas as páginas lidas (${pagesCount(pages.length)}).`,
      ),
    ];
    // Length is only judged when there is at least one title to measure.
    if (missing.length < pages.length) {
      findings.push(
        verdict(
          titleLength,
          badLength,
          (list) => `Fora do tamanho (caracteres): ${list}`,
          "Todos os títulos têm entre 30 e 60 caracteres.",
        ),
      );
    }
    return findings;
  },
);
