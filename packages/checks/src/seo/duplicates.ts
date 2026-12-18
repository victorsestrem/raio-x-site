import {
  htmlPages,
  listOf,
  pathOf,
  snapshotCheck,
  verdict,
  type HtmlPage,
  type Rule,
} from "../define.js";

export const duplicateTitles: Rule = {
  id: "seo/duplicate-titles",
  area: "seo",
  severity: "medium",
  title: "Páginas diferentes com o mesmo título",
  passedTitle: "Cada página lida tem um título próprio",
  whyItMatters:
    "Com títulos iguais, o Google não sabe qual página mostrar para cada busca, e quem vê os resultados não sabe em qual clicar.",
  howToFix: "Escreva um título diferente para cada página, dizendo o que só aquela página tem.",
};

export const duplicateDescriptions: Rule = {
  id: "seo/duplicate-descriptions",
  area: "seo",
  severity: "low",
  title: "Páginas diferentes com a mesma meta descrição",
  passedTitle: "Cada página lida tem uma descrição própria",
  whyItMatters:
    "Descrição repetida é sinal de modelo copiado; o Google tende a ignorá-la e escrever a dele.",
  howToFix:
    "Escreva uma descrição para cada página, ou deixe sem e o Google escolhe um trecho, em vez de repetir a mesma.",
};

/** Groups of 2+ pages sharing the same value, as "“value” em /a, /b". */
const duplicatesOf = (
  pages: readonly HtmlPage[],
  valueOf: (page: HtmlPage) => string | null,
): string[] => {
  const byValue = new Map<string, string[]>();
  for (const page of pages) {
    const value = valueOf(page);
    if (!value) continue;
    byValue.set(value, [...(byValue.get(value) ?? []), pathOf(page.page.url)]);
  }
  return [...byValue]
    .filter(([, urls]) => urls.length > 1)
    .map(([value, urls]) => `“${value}” em ${listOf(urls)}`);
};

/** Only meaningful with two or more pages; with one, the check reports nothing. */
export const duplicatesCheck = snapshotCheck(
  { id: "seo/duplicates", area: "seo", title: "Títulos e descrições repetidos" },
  (snapshot) => {
    // Two URLs that ended on the same page (redirects) are one page, not a duplicate.
    const unique = [...new Map(htmlPages(snapshot).map((p) => [p.page.url, p])).values()];
    if (unique.length < 2) return [];
    const count = `${String(unique.length)} páginas comparadas.`;
    return [
      verdict(
        duplicateTitles,
        duplicatesOf(unique, (p) => p.document.title),
        (list) => list,
        count,
      ),
      verdict(
        duplicateDescriptions,
        duplicatesOf(unique, (p) => p.document.metaDescription),
        (list) => list,
        count,
      ),
    ];
  },
);
