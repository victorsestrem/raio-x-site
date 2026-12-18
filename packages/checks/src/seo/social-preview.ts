import { failed, notChecked, passed, snapshotCheck, startPage, type Rule } from "../define.js";

export const openGraph: Rule = {
  id: "seo/open-graph",
  area: "seo",
  severity: "medium",
  title: "Prévia incompleta ao compartilhar no WhatsApp, LinkedIn e Facebook",
  passedTitle: "Prévia de compartilhamento completa (Open Graph)",
  whyItMatters:
    "Quando alguém manda o link do site, o WhatsApp e as redes montam um cartão com título, texto e imagem a partir das tags Open Graph. Sem elas, o link chega pelado e recebe menos cliques.",
  howToFix:
    'Na página inicial, adicione <meta property="og:title">, <meta property="og:description"> e <meta property="og:image"> com o endereço completo (https://…) de uma imagem de 1200×630 px.',
};

export const twitterCard: Rule = {
  id: "seo/twitter-card",
  area: "seo",
  severity: "low",
  title: "Sem cartão para o X (Twitter)",
  passedTitle: "Cartão do X (Twitter) declarado",
  whyItMatters:
    "O X usa a tag twitter:card para decidir o formato da prévia; sem ela, o link aparece só como texto.",
  howToFix:
    'Adicione <meta name="twitter:card" content="summary_large_image">. O X aproveita o og:title, og:description e og:image.',
};

const isAbsoluteHttp = (value: string): boolean => /^https?:\/\/[^/]/i.test(value);

export const socialPreviewCheck = snapshotCheck(
  { id: "seo/social-preview", area: "seo", title: "Prévia ao compartilhar" },
  (snapshot) => {
    const start = startPage(snapshot);
    if (start === null)
      return [notChecked(openGraph, "A página inicial não pôde ser lida como HTML.")];
    const og = start.document.openGraph;

    const problems: string[] = [];
    for (const key of ["og:title", "og:description", "og:image"]) {
      if (!og[key]) problems.push(`falta ${key}`);
    }
    const image = og["og:image"];
    if (image && !isAbsoluteHttp(image))
      problems.push(`og:image não é um endereço completo (${image})`);

    const card = start.document.twitter["twitter:card"];
    return [
      problems.length > 0
        ? failed(openGraph, problems.join("; "))
        : passed(openGraph, `og:title "${og["og:title"] ?? ""}", imagem ${image ?? ""}`),
      card
        ? passed(twitterCard, `twitter:card = ${card}`)
        : failed(twitterCard, 'Sem <meta name="twitter:card">.'),
    ];
  },
);
