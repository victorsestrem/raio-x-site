import {
  htmlPages,
  NO_HTML_PAGE,
  notChecked,
  pathOf,
  snapshotCheck,
  verdict,
  type Rule,
} from "../define.js";

export const formHttp: Rule = {
  id: "security/form-http",
  area: "security",
  severity: "high",
  title: "Formulário envia os dados sem criptografia (http://)",
  passedTitle: "Formulários enviam por https",
  whyItMatters:
    "O que a pessoa digita no formulário (nome, e-mail, telefone, às vezes senha) viaja sem criptografia e pode ser lido no caminho. O navegador também avisa que o envio não é seguro.",
  howToFix:
    "Troque o endereço do action do formulário para https:// (ou deixe só o caminho, como /enviar), e faça o site inteiro abrir em https.",
};

export const formsCheck = snapshotCheck(
  { id: "security/forms", area: "security", title: "Formulários" },
  (snapshot) => {
    const pages = htmlPages(snapshot);
    if (pages.length === 0) return [notChecked(formHttp, NO_HTML_PAGE)];
    const forms = pages.flatMap(({ page, document }) =>
      document.forms.map((form) => ({ page: page.url, action: form.action })),
    );
    const insecure = forms
      .filter((form) => form.action.startsWith("http://"))
      .map((form) => `${pathOf(form.page)} → ${form.action}`);
    return [
      verdict(
        formHttp,
        insecure,
        (list) => `Envio sem https: ${list}`,
        forms.length === 0
          ? "Nenhum formulário nas páginas lidas."
          : `${String(forms.length)} formulário(s), todos por https.`,
      ),
    ];
  },
);
