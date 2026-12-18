import {
  htmlPages,
  NO_HTML_PAGE,
  notChecked,
  pathOf,
  snapshotCheck,
  verdict,
  type Rule,
} from "../define.js";

export const htmlLang: Rule = {
  id: "seo/html-lang",
  area: "seo",
  severity: "medium",
  title: "Página não diz em que idioma está",
  passedTitle: "Idioma declarado em todas as páginas",
  whyItMatters:
    "O atributo lang diz ao Google para quem mostrar a página e ao leitor de tela com que sotaque ler. Sem ele, um texto em português pode ser lido com pronúncia de inglês.",
  howToFix: 'Na primeira tag da página, escreva <html lang="pt-BR">.',
};

export const htmlLangCheck = snapshotCheck(
  { id: "seo/html-lang", area: "seo", title: "Idioma da página" },
  (snapshot) => {
    const pages = htmlPages(snapshot);
    if (pages.length === 0) return [notChecked(htmlLang, NO_HTML_PAGE)];
    const missing = pages.filter((p) => p.document.lang === null).map((p) => pathOf(p.page.url));
    const declared = [
      ...new Set(pages.flatMap((p) => (p.document.lang === null ? [] : [p.document.lang]))),
    ];
    return [
      verdict(htmlLang, missing, (list) => `Sem lang: ${list}`, `lang="${declared.join('", "')}"`),
    ];
  },
);
