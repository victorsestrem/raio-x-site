import {
  failed,
  htmlPages,
  NO_HTML_PAGE,
  notChecked,
  passed,
  pathOf,
  snapshotCheck,
  type Rule,
} from "../define.js";

export const htmlComments: Rule = {
  id: "frontend-errors/html-comments",
  area: "frontend-errors",
  severity: "info",
  title: "Comentários no código da página",
  passedTitle: "Nenhum comentário no código da página",
  whyItMatters:
    "Comentário no HTML vai para o navegador de todo visitante: qualquer um lê com Ctrl+U. Às vezes alguém deixa ali um aviso interno, um endereço de teste ou um lembrete que não devia ser público.",
  howToFix:
    "Abra o código da página (Ctrl+U), procure por <!-- e apague o que for interno. Plugins de cache e otimização podem remover comentários automaticamente.",
};

/** Counts only: the report never copies what was written in a comment. */
export const htmlCommentsCheck = snapshotCheck(
  { id: "frontend-errors/html-comments", area: "frontend-errors", title: "Comentários no HTML" },
  (snapshot) => {
    const pages = htmlPages(snapshot);
    if (pages.length === 0) return [notChecked(htmlComments, NO_HTML_PAGE)];
    const withComments = pages.filter(({ document }) => document.commentCount > 0);
    const total = withComments.reduce((sum, { document }) => sum + document.commentCount, 0);
    if (total === 0)
      return [passed(htmlComments, `Nenhum comentário em ${String(pages.length)} página(s).`)];
    const where = withComments.map(
      ({ page, document }) => `${pathOf(page.url)} (${String(document.commentCount)})`,
    );
    return [
      failed(
        htmlComments,
        `${String(total)} comentário(s) em ${String(withComments.length)} página(s): ${where.join(", ")}. O conteúdo não é copiado aqui; confira se algum é interno.`,
      ),
    ];
  },
);
