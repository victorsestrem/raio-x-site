import { snapshotCheck, type Rule } from "../define.js";
import {
  anyOf,
  detectAll,
  gatherEvidence,
  headerMatching,
  headerPresent,
  informationFinding,
  NO_PAGE_TO_READ,
  type Fingerprint,
} from "./detect.js";

export const hosting: Rule = {
  id: "tech-stack/hosting",
  area: "tech-stack",
  severity: "info",
  title: "Servidor e CDN não identificados",
  passedTitle: "Servidor e CDN",
  whyItMatters:
    "O servidor e a CDN (rede que entrega o site de perto de quem visita) dizem muito sobre velocidade e proteção contra ataques.",
  howToFix:
    "Nada a corrigir: é informação. Se o site não usa CDN, considerar uma (a Cloudflare tem plano grátis) costuma deixá-lo mais rápido e protegido.",
};

export const HOSTING_FINGERPRINTS: readonly Fingerprint[] = [
  {
    name: "Cloudflare",
    detect: anyOf(headerMatching("server", /^cloudflare/i), headerPresent("cf-ray")),
  },
  {
    name: "Vercel",
    detect: anyOf(headerMatching("server", /^Vercel/i), headerPresent("x-vercel-id")),
  },
  {
    name: "Netlify",
    detect: anyOf(headerMatching("server", /^Netlify/i), headerPresent("x-nf-request-id")),
  },
  {
    name: "Amazon CloudFront",
    detect: anyOf(headerPresent("x-amz-cf-id"), headerMatching("via", /CloudFront/i)),
  },
  { name: "Fastly", detect: headerPresent("x-fastly-request-id") },
  { name: "GitHub Pages", detect: headerMatching("server", /^GitHub\.com$/i) },
  { name: "nginx", detect: headerMatching("server", /^nginx(?:\/([\d.]+))?/i) },
  { name: "Apache", detect: headerMatching("server", /^Apache(?:\/([\d.]+))?/i) },
  { name: "LiteSpeed", detect: headerMatching("server", /LiteSpeed/i) },
  { name: "Microsoft IIS", detect: headerMatching("server", /^Microsoft-IIS(?:\/([\d.]+))?/i) },
];

export const hostingCheck = snapshotCheck(
  { id: "tech-stack/hosting", area: "tech-stack", title: "Servidor e CDN" },
  (snapshot) => {
    if (snapshot.pages.length === 0) return [NO_PAGE_TO_READ(hosting)];
    return [
      informationFinding(
        hosting,
        detectAll(HOSTING_FINGERPRINTS, gatherEvidence(snapshot)),
        "Os cabeçalhos não dizem qual servidor ou CDN entrega o site.",
      ),
    ];
  },
);
