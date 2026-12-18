import {
  htmlPages,
  NO_HTML_PAGE,
  notChecked,
  pathOf,
  snapshotCheck,
  verdict,
  type Rule,
} from "../define.js";

export const canonicalMissing: Rule = {
  id: "seo/canonical-missing",
  area: "seo",
  severity: "low",
  title: "Página sem endereço canônico",
  passedTitle: "Endereço canônico declarado em todas as páginas",
  whyItMatters:
    "A mesma página costuma abrir por vários endereços (com ?utm=, com e sem barra no fim). O canônico diz ao Google qual é o oficial, para não dividir a relevância entre cópias.",
  howToFix:
    'Adicione <link rel="canonical" href="https://seusite.com.br/pagina"> em cada página, com o endereço completo dela.',
};

export const canonicalInvalid: Rule = {
  id: "seo/canonical-invalid",
  area: "seo",
  severity: "medium",
  title: "Endereço canônico relativo ou de outro domínio",
  passedTitle: "Endereços canônicos completos e no próprio site",
  whyItMatters:
    "Um canônico relativo pode ser mal interpretado, e um que aponta para outro domínio manda o Google mostrar a outra página no lugar da sua.",
  howToFix:
    "Use o endereço completo (com https://) e do próprio site. Confira se um modelo copiado de outro site não ficou com o domínio antigo.",
};

const problemOf = (canonical: string, pageUrl: string): string | null => {
  if (!/^https?:\/\//i.test(canonical)) return "relativo";
  let host: string;
  try {
    host = new URL(canonical).hostname;
  } catch {
    return "inválido";
  }
  return host === new URL(pageUrl).hostname ? null : `aponta para ${host}`;
};

export const canonicalCheck = snapshotCheck(
  { id: "seo/canonical", area: "seo", title: "Endereço canônico" },
  (snapshot) => {
    const pages = htmlPages(snapshot);
    if (pages.length === 0) return [notChecked(canonicalMissing, NO_HTML_PAGE)];

    const missing = pages
      .filter((p) => p.document.canonical === null)
      .map((p) => pathOf(p.page.url));
    const invalid = pages.flatMap(({ page, document }) => {
      if (document.canonical === null) return [];
      const problem = problemOf(document.canonical, page.url);
      return problem === null ? [] : [`${pathOf(page.url)} (${problem}: ${document.canonical})`];
    });

    return [
      verdict(
        canonicalMissing,
        missing,
        (list) => `Sem canônico: ${list}`,
        "Todas as páginas lidas declaram o canônico.",
      ),
      verdict(
        canonicalInvalid,
        invalid,
        (list) => list,
        "Canônicos completos, no próprio domínio.",
      ),
    ];
  },
);
