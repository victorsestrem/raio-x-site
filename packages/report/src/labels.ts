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
