import type { Rule } from "../define.js";

/** A finding of ours, and the axe-core rules that speak about it. */
export interface RuleGroup {
  readonly rule: Rule;
  readonly axeRules: readonly string[];
}

const area = "accessibility";

/**
 * The problems a site owner meets most, in plain words. The severity here is the one of a passed
 * finding; a failed one takes it from the impact axe-core gives (`SEVERITY_OF_IMPACT`).
 */
export const GROUPS: readonly RuleGroup[] = [
  {
    axeRules: ["color-contrast"],
    rule: {
      id: "accessibility/contrast",
      area,
      severity: "medium",
      title: "Texto com pouco contraste com o fundo",
      passedTitle: "Nenhum texto com pouco contraste encontrado",
      whyItMatters:
        "Letra cinza-claro em fundo branco some para quem enxerga pouco, para quem tem mais idade e para qualquer pessoa no celular debaixo do sol.",
      howToFix:
        "Escureça a letra ou clareie o fundo até a diferença chegar a 4,5 para 1 (3 para 1 em letra grande). Sites como o WebAIM Contrast Checker fazem a conta a partir das duas cores.",
    },
  },
  {
    axeRules: ["image-alt", "input-image-alt", "role-img-alt", "svg-img-alt", "area-alt"],
    rule: {
      id: "accessibility/image-alt",
      area,
      severity: "high",
      title: "Imagens sem texto alternativo",
      passedTitle: "Nenhuma imagem sem texto alternativo encontrada",
      whyItMatters:
        "Quem não enxerga usa um leitor de tela, que lê o texto alternativo (alt) no lugar da imagem. Sem ele, a pessoa não sabe o que a foto, o botão ou o banner diz.",
      howToFix:
        'Escreva em cada imagem um alt curto que diga o que ela mostra. Se for só enfeite, deixe o alt vazio (alt=""), para o leitor de tela pular.',
    },
  },
  {
    axeRules: ["label", "select-name", "aria-input-field-name"],
    rule: {
      id: "accessibility/field-label",
      area,
      severity: "high",
      title: "Campos de formulário sem nome",
      passedTitle: "Nenhum campo de formulário sem nome encontrado",
      whyItMatters:
        "Sem um rótulo ligado ao campo, quem usa leitor de tela ouve só “caixa de texto” e não sabe se é para pôr o nome, o e-mail ou o telefone.",
      howToFix:
        'Ligue um <label> a cada campo (<label for="email">E-mail</label> e id="email" no campo). O texto cinza dentro do campo (placeholder) não substitui o rótulo.',
    },
  },
  {
    axeRules: ["button-name", "input-button-name", "aria-command-name"],
    rule: {
      id: "accessibility/button-name",
      area,
      severity: "high",
      title: "Botões sem nome",
      passedTitle: "Nenhum botão sem nome encontrado",
      whyItMatters:
        "Um botão só com ícone (menu, fechar, buscar) é lido apenas como “botão”. Quem não enxerga não tem como saber o que ele faz.",
      howToFix:
        'Escreva o que o botão faz: um texto visível ou, no botão só com ícone, aria-label="Abrir o menu".',
    },
  },
  {
    axeRules: ["link-name"],
    rule: {
      id: "accessibility/link-name",
      area,
      severity: "medium",
      title: "Links sem texto",
      passedTitle: "Nenhum link sem texto encontrado",
      whyItMatters:
        "Link feito só de ícone ou imagem sem descrição é lido como “link” e nada mais. É o caso comum dos ícones de rede social no rodapé.",
      howToFix:
        'Ponha um texto no link, um alt na imagem dentro dele ou um aria-label que diga para onde vai (aria-label="Instagram da loja").',
    },
  },
  {
    axeRules: ["html-has-lang", "html-lang-valid", "html-xml-lang-mismatch", "valid-lang"],
    rule: {
      id: "accessibility/page-language",
      area,
      severity: "medium",
      title: "Idioma da página ausente ou errado",
      passedTitle: "Idioma da página informado",
      whyItMatters:
        "O leitor de tela escolhe a voz pelo idioma que a página declara. Sem ele, um texto em português pode ser lido com pronúncia de inglês.",
      howToFix: 'Declare o idioma no começo do HTML: <html lang="pt-BR">.',
    },
  },
  {
    axeRules: ["document-title"],
    rule: {
      id: "accessibility/page-title",
      area,
      severity: "medium",
      title: "Página sem título",
      passedTitle: "Página com título",
      whyItMatters:
        "O título é a primeira coisa que o leitor de tela fala, e é por ele que a pessoa sabe em que aba está.",
      howToFix: "Dê a cada página um <title> que diga do que ela trata.",
    },
  },
  {
    axeRules: ["meta-viewport"],
    rule: {
      id: "accessibility/zoom-blocked",
      area,
      severity: "low",
      title: "A página impede de aumentar o zoom",
      passedTitle: "Nenhum bloqueio de zoom encontrado",
      whyItMatters:
        "Muita gente aumenta a tela com os dedos para conseguir ler. Quando o site bloqueia o zoom, essa pessoa fica sem saída.",
      howToFix:
        'Na tag <meta name="viewport">, tire user-scalable=no e maximum-scale. O começo recomendado é width=device-width, initial-scale=1.',
    },
  },
];

/** Every other WCAG rule, in one finding: they are many, and each one is rare. */
export const OTHER_RULES: Rule = {
  id: "accessibility/other-rules",
  area,
  severity: "medium",
  title: "Outras regras de acessibilidade não atendidas",
  passedTitle: "Nenhum outro problema achado pela conferência automática",
  whyItMatters:
    "São problemas menos comuns, mas que também atrapalham quem usa leitor de tela, teclado ou outra ajuda para navegar.",
  howToFix:
    "Passe o nome de cada regra para quem cuida do site: a explicação e o exemplo de correção estão em dequeuniversity.com/rules/axe. A extensão gratuita axe DevTools mostra cada elemento na tela.",
};

/** What the automatic rules cannot decide. Information: it never costs points. */
export const NEEDS_REVIEW: Rule = {
  id: "accessibility/needs-human-review",
  area,
  severity: "info",
  title: "Pontos que uma pessoa precisa conferir",
  passedTitle: "Nenhum ponto ficou em dúvida na conferência automática",
  whyItMatters:
    "A regra automática ficou em dúvida nesses pontos (por exemplo, letra em cima de foto). Só uma pessoa olhando consegue dizer se está bom.",
  howToFix:
    "Abra a página e olhe cada ponto. Aproveite para navegar só com a tecla Tab e com o leitor de tela do celular (VoiceOver ou TalkBack).",
};

/** Says that the audit ran, and how far it goes. The area has no score without it (`AREA_ANCHOR`). */
export const AUTOMATED_AUDIT: Rule = {
  id: "accessibility/automated-audit",
  area,
  severity: "info",
  title: "Conferência automática de acessibilidade",
  passedTitle: "Conferência automática de acessibilidade feita (pega cerca de 57% dos problemas)",
  whyItMatters:
    "Um programa acha cerca de 57% dos problemas de acessibilidade. Nota alta aqui não quer dizer que qualquer pessoa consegue usar o site.",
  howToFix:
    "Junte à conferência automática um teste com pessoas: navegar só pelo teclado e usar um leitor de tela.",
};
