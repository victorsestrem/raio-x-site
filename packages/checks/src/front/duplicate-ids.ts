import {
  htmlPages,
  NO_HTML_PAGE,
  notChecked,
  pathOf,
  snapshotCheck,
  verdict,
  type Rule,
} from "../define.js";

export const duplicateIds: Rule = {
  id: "frontend-errors/duplicate-ids",
  area: "frontend-errors",
  severity: "low",
  title: "O mesmo id aparece mais de uma vez na página",
  passedTitle: "Nenhum id repetido",
  whyItMatters:
    "O id deveria ser único. Repetido, o JavaScript pega o elemento errado (o menu abre o outro), o link para uma parte da página pula para o lugar errado e o leitor de tela se confunde.",
  howToFix:
    "Dê um id diferente para cada elemento, ou troque por class quando a ideia é marcar vários iguais. Em construtores de página, isso costuma vir de um bloco duplicado.",
};

const SHOWN = 5;

export const duplicateIdsCheck = snapshotCheck(
  { id: "frontend-errors/duplicate-ids", area: "frontend-errors", title: "Id repetido" },
  (snapshot) => {
    const pages = htmlPages(snapshot);
    if (pages.length === 0) return [notChecked(duplicateIds, NO_HTML_PAGE)];
    const offenders = pages.flatMap(({ page, document }) =>
      document.duplicateIds.length === 0
        ? []
        : [
            `${pathOf(page.url)}: ${document.duplicateIds
              .slice(0, SHOWN)
              .map((id) => `#${id}`)
              .join(", ")}`,
          ],
    );
    return [
      verdict(
        duplicateIds,
        offenders,
        (list) => list,
        `Nenhum id repetido em ${String(pages.length)} página(s).`,
      ),
    ];
  },
);
