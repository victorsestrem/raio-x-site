import { failed, notChecked, passed, snapshotCheck, startPage, type Rule } from "../define.js";

export const noindexHome: Rule = {
  id: "seo/noindex",
  area: "seo",
  severity: "critical",
  title: "A página inicial pede para NÃO aparecer no Google",
  passedTitle: "A página inicial pode aparecer no Google",
  whyItMatters:
    "Com noindex, o Google tira a página dos resultados. É comum ficar ligado por engano depois que o site sai do ambiente de testes.",
  howToFix:
    'Remova "noindex" da tag <meta name="robots"> e do cabeçalho X-Robots-Tag. No WordPress, desmarque "Evitar que mecanismos de busca indexem este site" em Configurações → Leitura.',
};

const blocks = (directives: string): boolean => /\b(noindex|none)\b/i.test(directives);

export const noindexCheck = snapshotCheck(
  { id: "seo/noindex", area: "seo", title: "Página inicial liberada para o Google" },
  (snapshot) => {
    const start = startPage(snapshot);
    if (start === null)
      return [notChecked(noindexHome, "A página inicial não pôde ser lida como HTML.")];
    const meta = start.document.metaRobots;
    const header = start.page.headers["x-robots-tag"];
    if (meta !== null && blocks(meta))
      return [failed(noindexHome, `<meta name="robots" content="${meta}">`)];
    if (header !== undefined && blocks(header))
      return [failed(noindexHome, `X-Robots-Tag: ${header}`)];
    return [
      passed(
        noindexHome,
        meta === null
          ? "Sem meta robots (o padrão é indexar)."
          : `<meta name="robots" content="${meta}">`,
      ),
    ];
  },
);
