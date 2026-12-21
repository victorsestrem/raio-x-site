import type { LinkText } from "@raio-x-site/core";

import {
  BUILT_BY_SCRIPT,
  failed,
  htmlPages,
  isScriptShell,
  listOf,
  NO_HTML_PAGE,
  notChecked,
  passed,
  pathOf,
  snapshotCheck,
  type Rule,
} from "../define.js";

export const policyLink: Rule = {
  id: "privacy/policy-link",
  area: "privacy",
  severity: "low",
  title: "Sem link para uma política de privacidade em português",
  passedTitle: "Link para a política de privacidade ou de cookies em português",
  whyItMatters:
    "A pessoa tem direito a informação “clara, adequada e ostensiva” sobre o que é feito com os dados dela (Lei 13.709/2018, art. 9º). A política é o lugar comum para isso, e quem visita o site daqui precisa entender o que está escrito.",
  howToFix:
    "Escreva, em português simples, quais dados o site guarda, para quê, por quanto tempo e como pedir para apagar. Ponha o link no rodapé de todas as páginas.",
};

const PORTUGUESE_TEXT =
  /privacidade|pol[ií]tica de cookies|aviso de cookies|prote[cç][aã]o de dados|dados pessoais|lgpd/i;
const PORTUGUESE_PATH = /privacidade|politica-de-cookies|aviso-de-cookies|protecao-de-dados|lgpd/i;

/** The address only decides when the text says nothing: `/privacidade` may lead to English. */
const inPortuguese = ({ url, text }: LinkText): boolean =>
  text === "" ? PORTUGUESE_PATH.test(new URL(url).pathname) : PORTUGUESE_TEXT.test(text);

const quote = ({ url, text }: LinkText): string => `“${text || "sem texto"}” (${pathOf(url)})`;

/** From the HTML alone: it runs with or without the browser. */
export const policyLinkCheck = snapshotCheck(
  { id: "privacy/policy-link", area: "privacy", title: "Política de privacidade" },
  (snapshot) => {
    const documents = htmlPages(snapshot).map(({ document }) => document);
    if (documents.length === 0) return [notChecked(policyLink, NO_HTML_PAGE)];
    const links = documents.flatMap(({ privacyLinks }) => privacyLinks);
    const good = links.find(inPortuguese);
    if (good !== undefined) return [passed(policyLink, quote(good))];
    if (documents.every(isScriptShell)) return [notChecked(policyLink, BUILT_BY_SCRIPT)];
    return [
      failed(
        policyLink,
        links.length === 0
          ? "Nenhum link de política nas páginas lidas."
          : `Só achei em outro idioma ou sem dizer do que trata: ${listOf([...new Set(links.map(quote))])}.`,
      ),
    ];
  },
);
