import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { cspDirectives, header, httpsStartPage } from "./shared.js";

export const cspMissing: Rule = {
  id: "security/csp-missing",
  area: "security",
  severity: "medium",
  title: "Falta a política de segurança de conteúdo (CSP)",
  passedTitle: "Política de segurança de conteúdo (CSP) definida",
  whyItMatters:
    "A CSP diz ao navegador de onde o site pode carregar scripts. Sem ela, se alguém conseguir injetar um script na página, nada impede que ele rode.",
  howToFix:
    "Comece com Content-Security-Policy-Report-Only para ver o que o site carrega, ajuste a lista e depois troque para Content-Security-Policy. Um começo comum: default-src 'self'; frame-ancestors 'self'.",
};

export const cspUnsafe: Rule = {
  id: "security/csp-unsafe",
  area: "security",
  severity: "medium",
  title: "A CSP libera scripts de qualquer lugar ou scripts embutidos",
  passedTitle: "CSP sem liberações perigosas para scripts",
  whyItMatters:
    "'unsafe-inline' ou * em script-src (ou default-src) deixa rodar justamente o tipo de script que a CSP deveria barrar.",
  howToFix:
    "Troque 'unsafe-inline' por nonce ou hash nos scripts embutidos e troque * pela lista dos domínios que o site usa de verdade.",
};

/** Directives that govern scripts, in the order a browser falls back through them. */
const SCRIPT_DIRECTIVES = ["script-src", "script-src-elem", "default-src"];

export const cspCheck = snapshotCheck(
  { id: "security/csp", area: "security", title: "CSP" },
  (snapshot) => {
    const start = httpsStartPage(snapshot);
    if ("skip" in start) return [notChecked(cspMissing, start.skip)];
    const policy = header(start.page, "content-security-policy");
    if (policy === null) {
      return [failed(cspMissing, "Sem Content-Security-Policy na página inicial.")];
    }
    const directives = cspDirectives(policy);
    const unsafe = SCRIPT_DIRECTIVES.flatMap((name) => {
      const sources = directives.get(name) ?? [];
      return sources
        .filter((s) => s.toLowerCase() === "'unsafe-inline'" || s === "*")
        .map((s) => `${name} ${s}`);
    });
    return [
      passed(cspMissing, policy),
      unsafe.length > 0
        ? failed(cspUnsafe, `Liberado: ${unsafe.join(", ")}`)
        : passed(cspUnsafe, "Nenhum 'unsafe-inline' ou * nas regras de script."),
    ];
  },
);
