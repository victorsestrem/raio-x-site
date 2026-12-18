import {
  stripControlCharacters,
  type Area,
  type Finding,
  type Report,
  type Severity,
} from "@raio-x-site/core";

const AREA_LABEL: Readonly<Record<Area, string>> = {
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

const SEVERITY_LABEL: Readonly<Record<Severity, string>> = {
  critical: "CRÍTICO",
  high: "ALTO",
  medium: "MÉDIO",
  low: "BAIXO",
  info: "INFO",
};

/**
 * Defense in depth: anything that came from the website (URLs, evidence) is stripped of control
 * characters before it reaches the terminal, even though the checks already clean their evidence.
 */
const safe = stripControlCharacters;

/** For values that must stay on one line (URLs): a line break from the site cannot start a new one. */
const safeLine = (text: string): string => safe(text).replaceAll("\n", " ");

const plural = (n: number, one: string, many: string): string =>
  `${String(n)} ${n === 1 ? one : many}`;

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

const indent = (text: string, prefix: string): string =>
  text
    .split("\n")
    .map((line) => `${prefix}${line}`)
    .join("\n");

const problem = (finding: Finding): string => {
  const tag = `[${SEVERITY_LABEL[finding.severity]}]`.padEnd(10);
  return [
    `  ${tag}${finding.title}`,
    indent(safe(finding.evidence), " ".repeat(12)),
    indent(`Como corrigir: ${finding.howToFix}`, " ".repeat(12)),
  ].join("\n");
};

/** The human summary printed on the terminal, in Portuguese (the report language). */
export const formatSummary = (report: Report): string => {
  const failed = report.findings.filter((f) => f.status === "failed");
  const notChecked = report.findings.filter((f) => f.status === "not-checked");
  const scored = report.areas.filter((a) => a.score !== null);

  const lines = [
    `Raio-X do Site — ${safeLine(report.targetUrl)}`,
    `${plural(report.pagesAnalyzed.length, "página lida", "páginas lidas")} em ${seconds(report.durationMs)}`,
    "",
    `Nota geral: ${report.overallScore === null ? "sem nota" : `${String(report.overallScore)}/100`}`,
    ...scored.map(
      (a) =>
        `  ${AREA_LABEL[a.area].padEnd(14)}${`${String(a.score)}/100`.padStart(7)}   ${plural(a.failed, "problema", "problemas")} · ${String(a.passed)} ok`,
    ),
    "",
  ];

  if (failed.length === 0) {
    lines.push("Nenhum problema encontrado no que foi conferido.", "");
  } else {
    lines.push("Problemas, do mais grave ao mais leve:", ...failed.map(problem), "");
  }
  if (notChecked.length > 0) {
    lines.push(
      "Não conferido (não entra na nota):",
      ...notChecked.map((f) => `  - ${f.title}\n${indent(safe(f.evidence), "    ")}`),
      "",
    );
  }
  lines.push(
    "Páginas lidas:",
    ...report.pagesAnalyzed.map((url) => `  ${safeLine(url)}`),
    "",
    "Relatório completo: acrescente --json",
  );
  return `${lines.join("\n")}\n`;
};
