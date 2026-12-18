import { failed, notChecked, passed, snapshotCheck, startPage, type Rule } from "../define.js";

export const favicon: Rule = {
  id: "seo/favicon",
  area: "seo",
  severity: "low",
  title: "Ícone do site (favicon) não declarado",
  passedTitle: "Ícone do site declarado",
  whyItMatters:
    "O favicon aparece na aba do navegador, nos favoritos e ao lado do seu site no resultado do Google no celular. Sem ele, o site parece inacabado.",
  howToFix:
    'Adicione <link rel="icon" href="/favicon.png"> (32×32 px ou maior) e <link rel="apple-touch-icon" href="/apple-touch-icon.png"> (180×180 px).',
};

export const faviconCheck = snapshotCheck(
  { id: "seo/favicon", area: "seo", title: "Ícone do site" },
  (snapshot) => {
    const start = startPage(snapshot);
    if (start === null)
      return [notChecked(favicon, "A página inicial não pôde ser lida como HTML.")];
    const icons = start.document.icons;
    return [
      icons.length > 0
        ? passed(favicon, icons.join(", "))
        : failed(favicon, 'Nenhum <link rel="icon"> na página inicial.'),
    ];
  },
);
