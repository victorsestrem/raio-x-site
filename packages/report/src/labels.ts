import type { Area, Severity, ViewportId } from "@raio-x-site/core";

/** Area names as a site owner reads them (the report is in Portuguese). */
export const AREA_LABEL: Readonly<Record<Area, string>> = {
  performance: "Velocidade",
  seo: "SEO",
  links: "Links",
  "frontend-errors": "Erros do site",
  security: "Segurança",
  "mobile-ui": "Celular",
  accessibility: "Acessibilidade",
  sales: "Venda",
  privacy: "Privacidade (LGPD)",
  "tech-stack": "De que é feito",
};

/**
 * What a reader must know about an area. Some notes qualify its score and are shown only when the
 * area has one (`NOTE_ABOUT_SCORE`); the others qualify its findings and are shown with them.
 */
export const AREA_NOTE: Readonly<Partial<Record<Area, string>>> = {
  performance:
    "A nota vem do PageSpeed Insights, do Google: é uma medição de laboratório, um carregamento simulado que muda um pouco a cada rodada. Os dados de visitantes reais (Chrome, últimos 28 dias) aparecem à parte, quando o Google tem; ele avisa que pretende parar de mandá-los nesta API.",
  accessibility:
    "A conferência automática (axe-core, regras WCAG 2.2 A e AA) acha perto de 57% dos problemas de acessibilidade, segundo a Deque, que a mantém. O resto só aparece testando com pessoas, teclado e leitor de tela.",
  sales: "É oportunidade, não defeito, e não conta na nota geral.",
  privacy:
    "Este relatório não é parecer jurídico. Ele mostra o que a página faz antes de qualquer clique e compara com o guia de cookies da ANPD (v1.0, out/2022). A decisão final é de quem cuida da parte jurídica.",
};

/**
 * The areas whose note is about the score (how far it goes, whether it counts): without a score there
 * is nothing to qualify. The privacy note is not one of them: it says the findings are not legal
 * advice, which holds whenever they are shown.
 */
export const NOTE_ABOUT_SCORE: ReadonlySet<Area> = new Set<Area>([
  "performance",
  "accessibility",
  "sales",
]);

export const SEVERITY_LABEL: Readonly<Record<Severity, string>> = {
  critical: "Crítico",
  high: "Alto",
  medium: "Médio",
  low: "Baixo",
  info: "Informação",
};

/** Where the "complete audit" card points: the project page, never a person or a form. */
export const PROJECT_URL = "https://github.com/victorsestrem/raio-x-site";

/** The six screen sizes, as the report names them. */
export const VIEWPORT_LABEL: Readonly<Record<ViewportId, string>> = {
  "phone-portrait": "Celular em pé",
  "phone-landscape": "Celular deitado",
  "tablet-portrait": "Tablet em pé",
  "tablet-landscape": "Tablet deitado",
  laptop: "Notebook",
  desktop: "Computador",
};
