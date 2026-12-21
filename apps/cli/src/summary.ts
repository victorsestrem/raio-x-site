import {
  stripControlCharacters,
  type Finding,
  type Report,
  type Severity,
} from "@raio-x-site/core";
import { AREA_LABEL, AREA_NOTE, areaCounts } from "@raio-x-site/report";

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

/**
 * Not-checked findings with the same reason (all the browser checks without `--full`) are folded
 * into one item, so the reason is read once instead of eleven times.
 */
const notCheckedLines = (findings: readonly Finding[]): string[] => {
  const byReason = new Map<string, string[]>();
  for (const f of findings)
    byReason.set(f.evidence, [...(byReason.get(f.evidence) ?? []), f.title]);
  return [...byReason].map(([evidence, titles]) =>
    titles.length >= FOLD_FROM
      ? `  - ${plural(titles.length, "item", "itens")}: ${titles.join("; ")}\n${indent(safe(evidence), "    ")}`
      : titles.map((title) => `  - ${title}\n${indent(safe(evidence), "    ")}`).join("\n"),
  );
};

const FOLD_FROM = 3;

/**
 * What to know before trusting these areas, and the facts they found that weigh nothing: a list of
 * cookies or of doubts is worth reading even when no score changes.
 */
const goodToKnow = (report: Report): string[] =>
  (["performance", "accessibility", "privacy", "sales"] as const).flatMap((area) => {
    const seen = report.findings.filter((f) => f.area === area && f.status !== "not-checked");
    const note = AREA_NOTE[area];
    return [
      ...(seen.length > 0 && note !== undefined ? [`  ${AREA_LABEL[area]}: ${note}`] : []),
      ...seen
        .filter((f) => f.severity === "info")
        .map((f) => `  - ${safeLine(f.title)}\n${indent(safe(f.evidence), "    ")}`),
    ];
  });

/** The human summary printed on the terminal, in Portuguese (the report language). */
export const formatSummary = (report: Report): string => {
  const failed = report.findings.filter((f) => f.status === "failed" && f.severity !== "info");
  const builtWith = report.findings.filter((f) => f.area === "tech-stack" && f.status === "passed");
  const notChecked = report.findings.filter((f) => f.status === "not-checked");
  const scored = areaCounts(report).filter((a) => a.score !== null);

  const labelWidth = Math.max(14, ...scored.map((a) => AREA_LABEL[a.area].length + 1));
  const known = goodToKnow(report);

  const lines = [
    `Raio-X do Site — ${safeLine(report.targetUrl)}`,
    `${plural(report.pagesAnalyzed.length, "página lida", "páginas lidas")} em ${seconds(report.durationMs)}`,
    "",
    `Nota geral: ${report.overallScore === null ? "sem nota" : `${String(report.overallScore)}/100`}`,
    ...scored.map(
      (a) =>
        `  ${AREA_LABEL[a.area].padEnd(labelWidth)}${`${String(a.score)}/100`.padStart(7)}   ${plural(a.failed, "problema", "problemas")} · ${String(a.passed)} ok`,
    ),
    "",
  ];

  if (builtWith.length > 0) {
    lines.push("De que é feito:", ...builtWith.map((f) => `  ${safeLine(f.title)}`), "");
  }
  if (failed.length === 0) {
    lines.push("Nenhum problema encontrado no que foi conferido.", "");
  } else {
    lines.push("Problemas, do mais grave ao mais leve:", ...failed.map(problem), "");
  }
  if (known.length > 0) lines.push("Bom saber:", ...known, "");
  if (notChecked.length > 0) {
    lines.push("Não conferido (não entra na nota):", ...notCheckedLines(notChecked), "");
  }
  lines.push(
    "Páginas lidas:",
    ...report.pagesAnalyzed.map((url) => `  ${safeLine(url)}`),
    "",
    "Relatório completo: acrescente --md (Markdown) ou --json",
  );
  return `${lines.join("\n")}\n`;
};
