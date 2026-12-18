import {
  failed,
  htmlPages,
  listOf,
  NO_HTML_PAGE,
  notChecked,
  passed,
  pathOf,
  snapshotCheck,
  type Rule,
} from "../define.js";

export const structuredDataMissing: Rule = {
  id: "seo/structured-data-missing",
  area: "seo",
  severity: "low",
  title: "Sem dados estruturados (schema.org)",
  passedTitle: "Dados estruturados presentes",
  whyItMatters:
    "Dados estruturados contam ao Google, num formato que ele entende de cara, quem é a empresa, endereço, horário, avaliações e produtos. Isso habilita resultados mais ricos, com estrelas, preço e mapa.",
  howToFix:
    'Adicione um bloco <script type="application/ld+json"> com o tipo do seu negócio (LocalBusiness, Organization, Product…). Teste no "Teste de pesquisa aprimorada" do Google.',
};

export const structuredDataInvalid: Rule = {
  id: "seo/structured-data-invalid",
  area: "seo",
  severity: "medium",
  title: "Dados estruturados com erro",
  passedTitle: "Dados estruturados bem formados",
  whyItMatters:
    "Um bloco JSON-LD com erro de escrita é descartado inteiro pelo Google: o trabalho de marcar a página se perde.",
  howToFix:
    'Corrija o JSON (vírgulas, aspas, chaves) e inclua "@context": "https://schema.org" e "@type". O validador do schema.org aponta a linha do erro.',
};

const problemOf = (raw: string): string | null => {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return "JSON inválido";
  }
  const items: unknown[] = Array.isArray(value) ? value : [value];
  const typed = items.every(
    (item) => typeof item === "object" && item !== null && ("@type" in item || "@graph" in item),
  );
  return typed ? null : "sem @type";
};

export const structuredDataCheck = snapshotCheck(
  { id: "seo/structured-data", area: "seo", title: "Dados estruturados" },
  (snapshot) => {
    const pages = htmlPages(snapshot);
    if (pages.length === 0) return [notChecked(structuredDataMissing, NO_HTML_PAGE)];

    const blocks = pages.flatMap(({ page, document }) =>
      document.jsonLd.map((raw) => ({ url: page.url, raw })),
    );
    if (blocks.length === 0) {
      return [failed(structuredDataMissing, "Nenhum bloco JSON-LD nas páginas lidas.")];
    }
    const broken = blocks.flatMap(({ url, raw }) => {
      const problem = problemOf(raw);
      return problem === null ? [] : [`${pathOf(url)} (${problem})`];
    });
    const withData = new Set(blocks.map((b) => pathOf(b.url)));
    return [
      passed(structuredDataMissing, `JSON-LD em: ${listOf([...withData])}`),
      broken.length > 0
        ? failed(structuredDataInvalid, listOf(broken))
        : passed(structuredDataInvalid, `${String(blocks.length)} bloco(s) JSON-LD bem formados.`),
    ];
  },
);
