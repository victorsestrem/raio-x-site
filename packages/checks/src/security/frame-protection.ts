import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { cspDirectives, header, httpsStartPage } from "./shared.js";

export const frameProtection: Rule = {
  id: "security/frame-protection",
  area: "security",
  severity: "medium",
  title: "O site pode ser aberto dentro de outro site (sem proteção contra iframe)",
  passedTitle: "Protegido contra ser aberto dentro de outro site",
  whyItMatters:
    "Sem essa proteção, outro site pode mostrar o seu dentro de um quadro invisível e induzir a pessoa a clicar em botões que ela não está vendo (clickjacking).",
  howToFix:
    "Envie Content-Security-Policy: frame-ancestors 'self' (ou X-Frame-Options: SAMEORIGIN, para navegadores antigos).",
};

const SAFE_XFO = new Set(["deny", "sameorigin"]);

export const frameProtectionCheck = snapshotCheck(
  { id: "security/frame-protection", area: "security", title: "Proteção contra iframe" },
  (snapshot) => {
    const start = httpsStartPage(snapshot);
    if ("skip" in start) return [notChecked(frameProtection, start.skip)];
    const ancestors = cspDirectives(header(start.page, "content-security-policy") ?? "").get(
      "frame-ancestors",
    );
    if (ancestors !== undefined && !ancestors.includes("*")) {
      return [passed(frameProtection, `frame-ancestors ${ancestors.join(" ")}`)];
    }
    const xfo = header(start.page, "x-frame-options");
    if (xfo !== null && SAFE_XFO.has(xfo.toLowerCase())) {
      return [passed(frameProtection, `X-Frame-Options: ${xfo}`)];
    }
    return [
      failed(
        frameProtection,
        xfo === null
          ? "Sem frame-ancestors na CSP e sem X-Frame-Options."
          : `X-Frame-Options: ${xfo} (valor que os navegadores não reconhecem)`,
      ),
    ];
  },
);
