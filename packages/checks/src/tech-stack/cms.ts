import { snapshotCheck, type Rule } from "../define.js";
import {
  anyOf,
  detectAll,
  gatherEvidence,
  generatorMatching,
  headerMatching,
  headerPresent,
  htmlContaining,
  informationFinding,
  NO_PAGE_TO_READ,
  urlContaining,
  type Fingerprint,
} from "./detect.js";

export const cms: Rule = {
  id: "tech-stack/cms",
  area: "tech-stack",
  severity: "info",
  title: "Plataforma do site não identificada",
  passedTitle: "Plataforma",
  whyItMatters:
    "Saber em que o site foi feito ajuda a planejar manutenção, atualizações e custos. Plataformas populares também são as mais visadas: mantê-las atualizadas importa.",
  howToFix:
    "Mantenha a plataforma, o tema e os plugins sempre na versão mais nova e apague o que não usa. Se o gerador mostra a versão, esconder essa informação também ajuda.",
};

/** Public signatures only: what any visitor's browser receives. */
export const CMS_FINGERPRINTS: readonly Fingerprint[] = [
  {
    name: "WordPress",
    detect: anyOf(
      generatorMatching(/^WordPress\s*([\d.]+)?/i),
      urlContaining("/wp-content/"),
      urlContaining("/wp-includes/"),
    ),
  },
  {
    name: "Wix",
    detect: anyOf(
      generatorMatching(/^Wix\.com(?:\s|$)/i),
      headerPresent("x-wix-request-id"),
      urlContaining("static.wixstatic.com"),
    ),
  },
  {
    name: "Shopify",
    detect: anyOf(
      headerPresent("x-shopid"),
      headerPresent("x-shopify-stage"),
      urlContaining("cdn.shopify.com"),
    ),
  },
  {
    name: "Squarespace",
    detect: anyOf(
      headerMatching("server", /^Squarespace/i),
      urlContaining("static1.squarespace.com"),
    ),
  },
  {
    name: "Webflow",
    detect: anyOf(
      generatorMatching(/^Webflow/i),
      htmlContaining("data-wf-site=", "atributo data-wf-site no HTML"),
    ),
  },
  {
    name: "Drupal",
    detect: anyOf(
      generatorMatching(/^Drupal\s*(\d+)?/i),
      headerMatching("x-generator", /^Drupal\s*(\d+)?/i),
    ),
  },
  { name: "Joomla", detect: generatorMatching(/^Joomla!?\s*([\d.]+)?/i) },
  { name: "Ghost", detect: generatorMatching(/^Ghost\s*([\d.]+)?/i) },
  {
    name: "Next.js",
    detect: anyOf(
      urlContaining("/_next/static/"),
      headerMatching("x-powered-by", /^Next\.js\s*([\d.]+)?/i),
    ),
  },
];

export const cmsCheck = snapshotCheck(
  { id: "tech-stack/cms", area: "tech-stack", title: "Plataforma" },
  (snapshot) => {
    if (snapshot.pages.length === 0) return [NO_PAGE_TO_READ(cms)];
    return [
      informationFinding(
        cms,
        detectAll(CMS_FINGERPRINTS, gatherEvidence(snapshot)),
        "Nenhuma assinatura de plataforma conhecida (WordPress, Wix, Shopify…) nas páginas lidas.",
      ),
    ];
  },
);
