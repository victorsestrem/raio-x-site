import type {
  BrowserSnapshot,
  BrowserVisitSnapshot,
  LayoutMeasures,
  PageSnapshot,
  RedirectProbe,
  SiteSnapshot,
  SitemapSnapshot,
  TextResource,
} from "@raio-x-site/core";
import { parseDocument, viewportSpec } from "@raio-x-site/collector";

export interface PageInput {
  readonly url?: string;
  readonly html?: string;
  readonly status?: number;
  readonly headers?: Record<string, string>;
  readonly notHtml?: boolean;
}

export const page = (input: PageInput = {}): PageSnapshot => {
  const url = input.url ?? "https://example.com/";
  const html = input.html ?? "";
  return {
    requestedUrl: url,
    url,
    status: input.status ?? 200,
    headers: input.headers ?? { "content-type": "text/html" },
    html: input.notHtml ? "" : html,
    bodyTruncated: false,
    redirects: [],
    elapsedMs: 0,
    document: input.notHtml ? null : parseDocument(html, url),
  };
};

export const probe = (
  requestedUrl: string,
  finalUrl: string | null,
  status: number | null = 200,
  error: string | null = null,
): RedirectProbe => ({
  requestedUrl,
  finalUrl,
  status,
  redirects: finalUrl !== null && finalUrl !== requestedUrl ? [requestedUrl] : [],
  error,
});

export const robots = (body: string, status = 200): TextResource => ({
  url: "https://example.com/robots.txt",
  status,
  contentType: "text/plain",
  body,
});

export const sitemap = (overrides: Partial<SitemapSnapshot> = {}): SitemapSnapshot => ({
  url: "https://example.com/sitemap.xml",
  status: 200,
  contentType: "application/xml",
  body: "<urlset>…</urlset>",
  kind: "urlset",
  locations: ["https://example.com/", "https://example.com/sobre"],
  ...overrides,
});

export const site = (overrides: Partial<SiteSnapshot> = {}): SiteSnapshot => ({
  targetUrl: "https://example.com/",
  collectedAt: "2026-12-18T12:00:00.000Z",
  pages: [page()],
  robotsTxt: robots("User-agent: *\nAllow: /\nSitemap: https://example.com/sitemap.xml\n"),
  sitemap: sitemap(),
  httpProbe: probe("http://example.com/", "https://example.com/"),
  hostTwinProbe: probe("https://www.example.com/", "https://example.com/"),
  dns: null,
  tls: null,
  rdap: null,
  links: null,
  browser: null,
  performance: null,
  disallowedByRobots: [],
  failures: [],
  ...overrides,
});

/** A page that passes every SEO check. */
export const GOOD_HOME = `<!doctype html>
<html lang="pt-BR">
<head>
  <title>Padaria Pão Quente — pães artesanais em Curitiba</title>
  <meta name="description" content="Pães de fermentação natural, bolos e cafés feitos todo dia no Batel, em Curitiba. Encomendas pelo WhatsApp.">
  <link rel="canonical" href="https://example.com/">
  <link rel="icon" href="/favicon.png">
  <meta property="og:title" content="Padaria Pão Quente">
  <meta property="og:description" content="Pães artesanais em Curitiba">
  <meta property="og:image" content="https://example.com/og.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Bakery","name":"Pão Quente"}</script>
</head>
<body><h1>Pães artesanais</h1><h2>Encomendas</h2><h3>Pelo WhatsApp</h3></body>
</html>`;

export const GOOD_ABOUT = `<!doctype html>
<html lang="pt-BR">
<head>
  <title>Sobre a Padaria Pão Quente — nossa história no Batel</title>
  <meta name="description" content="Desde 1998 assando pão no Batel: conheça a família, os fornos a lenha e a farinha orgânica que usamos.">
  <link rel="canonical" href="https://example.com/sobre">
</head>
<body><h1>Nossa história</h1></body>
</html>`;

/** A page that fails every SEO check it can. */
export const BAD_HOME = `<html><head>
  <meta name="description" content="Bem-vindo">
  <meta name="robots" content="noindex">
  <link rel="canonical" href="/inicio">
  <meta property="og:image" content="/og.jpg">
  <script type="application/ld+json">{"name": "sem tipo",}</script>
</head><body><h2>Sem h1</h2><h4>Pulou</h4></body></html>`;

/** Layout of a page that does everything right on a phone. */
export const goodLayout = (overrides: Partial<LayoutMeasures> = {}): LayoutMeasures => ({
  viewportWidth: 390,
  viewportHeight: 844,
  scrollWidth: 390,
  scrollHeight: 2400,
  tapTargetCount: 12,
  smallTapTargetCount: 0,
  smallTapTargets: [],
  smallTextCount: 0,
  smallText: [],
  largestOverlay: { label: "header", coverage: 0.08 },
  mobileMenu: { present: true, proof: 'botão button "Menu"' },
  primaryAction: { label: 'a "Peça pelo WhatsApp"', top: 420 },
  ...overrides,
});

/** One successful browser visit, as `collectBrowserVisit` records it. */
export const visit = (
  overrides: Partial<BrowserVisitSnapshot> & Pick<BrowserVisitSnapshot, "viewport">,
): BrowserVisitSnapshot => {
  const spec = viewportSpec(overrides.viewport);
  return {
    pageUrl: "https://example.com/",
    finalUrl: "https://example.com/",
    width: spec.width,
    height: spec.height,
    engine: spec.preferredEngine,
    engineNote: null,
    screenshot: `prints/01-inicio-${spec.slug}.png`,
    layout: goodLayout({
      viewportWidth: spec.width,
      viewportHeight: spec.height,
      scrollWidth: spec.width,
    }),
    console: [],
    requests: [],
    requestsTruncated: false,
    cookies: [],
    cookiesTruncated: false,
    cookieNotice: { kind: "none" },
    scripts: [],
    accessibility: null,
    error: null,
    ...overrides,
  };
};

/** The six sizes of one page, each with the same overrides. */
export const allSizes = (overrides: Partial<BrowserVisitSnapshot> = {}): BrowserVisitSnapshot[] =>
  (
    [
      "phone-portrait",
      "phone-landscape",
      "tablet-portrait",
      "tablet-landscape",
      "laptop",
      "desktop",
    ] as const
  ).map((viewport) => visit({ viewport, ...overrides }));

export const collected = (visits: BrowserVisitSnapshot[]): BrowserSnapshot => ({
  kind: "collected",
  visits,
});
