import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { header, httpsStartPage } from "./shared.js";

/** Six months: below this the browser forgets the rule too soon (the preload list asks for one year). */
export const HSTS_MIN_MAX_AGE = 15_552_000;

export const hstsMissing: Rule = {
  id: "security/hsts-missing",
  area: "security",
  severity: "medium",
  title: "Falta o cabeçalho HSTS (Strict-Transport-Security)",
  passedTitle: "HSTS ligado",
  whyItMatters:
    "O HSTS faz o navegador lembrar que o site só abre em https. Sem ele, a primeira visita por http:// pode ser interceptada numa rede Wi-Fi pública.",
  howToFix:
    "Envie o cabeçalho Strict-Transport-Security: max-age=31536000; includeSubDomains em todas as respostas https (na hospedagem, no servidor ou na CDN).",
};

export const hstsWeak: Rule = {
  id: "security/hsts-weak",
  area: "security",
  severity: "low",
  title: "HSTS curto demais ou sem os subdomínios",
  passedTitle: "HSTS com prazo longo e subdomínios",
  whyItMatters:
    "Com prazo curto o navegador esquece logo a regra, e sem includeSubDomains os subdomínios (www, loja…) ficam de fora.",
  howToFix:
    "Use max-age de pelo menos 6 meses (15552000; o ideal é 31536000, um ano) e acrescente includeSubDomains depois de confirmar que todos os subdomínios têm https.",
};

export const hstsCheck = snapshotCheck(
  { id: "security/hsts", area: "security", title: "HSTS" },
  (snapshot) => {
    const start = httpsStartPage(snapshot);
    if ("skip" in start) return [notChecked(hstsMissing, start.skip)];
    const value = header(start.page, "strict-transport-security");
    if (value === null)
      return [failed(hstsMissing, "Sem Strict-Transport-Security na página inicial.")];

    const directives = value
      .toLowerCase()
      .split(";")
      .map((d) => d.trim());
    const maxAge = Number(
      /^max-age="?(\d+)"?$/.exec(directives.find((d) => d.startsWith("max-age")) ?? "")?.[1] ?? 0,
    );
    const problems = [
      ...(maxAge < HSTS_MIN_MAX_AGE ? [`max-age=${String(maxAge)} (menos de 6 meses)`] : []),
      ...(directives.includes("includesubdomains") ? [] : ["sem includeSubDomains"]),
    ];
    return [
      passed(hstsMissing, value),
      problems.length > 0
        ? failed(hstsWeak, `${value} → ${problems.join(", ")}`)
        : passed(hstsWeak, value),
    ];
  },
);
