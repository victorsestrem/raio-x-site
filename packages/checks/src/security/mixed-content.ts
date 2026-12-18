import { htmlPages, notChecked, pathOf, snapshotCheck, verdict, type Rule } from "../define.js";
import { isHttps } from "./shared.js";

export const mixedContent: Rule = {
  id: "security/mixed-content",
  area: "security",
  severity: "medium",
  title: "Página https carrega arquivos por http:// (conteúdo misto)",
  passedTitle: "Sem conteúdo misto",
  whyItMatters:
    "Numa página com cadeado, o navegador bloqueia scripts e estilos vindos de http:// (a página quebra) e marca a página como não totalmente segura por imagens em http://.",
  howToFix:
    "Troque http:// por https:// nos endereços de imagens, scripts, estilos e iframes (ou use caminhos relativos). Em WordPress, um plugin de busca e troca no banco resolve de uma vez.",
};

const KIND_LABEL = { image: "imagem", script: "script", stylesheet: "estilo", iframe: "iframe" };

export const mixedContentCheck = snapshotCheck(
  { id: "security/mixed-content", area: "security", title: "Conteúdo misto" },
  (snapshot) => {
    const pages = htmlPages(snapshot).filter(({ page }) => isHttps(page.url));
    if (pages.length === 0) {
      return [notChecked(mixedContent, "Nenhuma página em https foi lida.")];
    }
    const offenders = pages.flatMap(({ page, document }) =>
      document.resources
        .filter((resource) => resource.url.startsWith("http://"))
        .map((resource) => `${KIND_LABEL[resource.kind]} ${resource.url} em ${pathOf(page.url)}`),
    );
    return [
      verdict(
        mixedContent,
        offenders,
        (list) => `Por http://: ${list}`,
        "Todos os arquivos das páginas lidas vêm por https.",
      ),
    ];
  },
);
