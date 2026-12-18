import {
  SEVERITIES,
  stripControlCharacters,
  type Finding,
  type Report,
  type Severity,
} from "@raio-x-site/core";

import { areaCounts } from "./counts.js";
import { AREA_LABEL, PROJECT_URL, SEVERITY_LABEL } from "./labels.js";

/** No single value from the site may take over the page. */
export const MAX_FIELD_LENGTH = 1000;

/** Characters that start Markdown syntax inline: links, images, emphasis, code, tables. */
const MARKDOWN_PUNCTUATION = /[\\`*_[\]{}|~!#]/g;

/**
 * Makes untrusted text inert in Markdown and in the HTML GitHub renders from it: control and bidi
 * characters replaced, line breaks folded, HTML escaped, Markdown punctuation escaped, length capped.
 * A hostile page can neither inject a link, an image (a tracking pixel), an HTML tag nor a fake line
 * of the report. Applied to every field, including our own texts, so nothing is forgotten.
 */
export const escapeMarkdown = (text: string): string => {
  // Cut before folding, so the whitespace regex never sees more than MAX_FIELD_LENGTH characters.
  const clean = stripControlCharacters(text);
  const cut = clean.length > MAX_FIELD_LENGTH ? `${clean.slice(0, MAX_FIELD_LENGTH - 1)}…` : clean;
  return cut
    .replace(/\s*\n\s*/g, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(MARKDOWN_PUNCTUATION, (char) => `\\${char}`);
};

const md = escapeMarkdown;

const plural = (n: number, one: string, many: string): string =>
  `${String(n)} ${n === 1 ? one : many}`;

const seconds = (ms: number): string => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

/** "18/12/2026 às 09:00 (horário de Brasília)". Brazil has had no daylight saving time since 2019. */
export const brasiliaDateTime = (iso: string): string => {
  const date = new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${String(date.getUTCFullYear())} às ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} (horário de Brasília)`;
};

const problem = (finding: Finding): string =>
  [
    `#### ${md(finding.title)}`,
    "",
    `${AREA_LABEL[finding.area]} · \`${finding.id}\``,
    "",
    `- **O que vimos:** ${md(finding.evidence)}`,
    `- **Por que importa:** ${md(finding.whyItMatters)}`,
    `- **Como corrigir:** ${md(finding.howToFix)}`,
    "",
  ].join("\n");

const summary = (report: Report, failed: readonly Finding[]): string[] => {
  const bySeverity = SEVERITIES.flatMap((severity) => {
    const count = failed.filter((f) => f.severity === severity).length;
    return count === 0 || severity === "info"
      ? []
      : [`${String(count)} ${SEVERITY_LABEL[severity].toLowerCase()}`];
  });
  const passed = report.findings.filter(
    (f) => f.status === "passed" && f.severity !== "info",
  ).length;
  const notChecked = report.findings.filter((f) => f.status === "not-checked").length;
  const overall = report.overallScore === null ? "sem nota" : `${String(report.overallScore)}/100`;
  const graded = failed.filter((f) => f.severity !== "info").length;
  const areas = areaCounts(report);

  return [
    "## Resumo",
    "",
    `**Nota geral: ${overall}** · ${plural(graded, "problema", "problemas")}${bySeverity.length > 0 ? ` (${bySeverity.join(", ")})` : ""} · ${plural(passed, "item ok", "itens ok")} · ${plural(notChecked, "não conferido", "não conferidos")}`,
    "",
    "| Área | Nota | Problemas | Ok | Não conferido | Informações |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...areas.map(
      (a) =>
        `| ${AREA_LABEL[a.area]} | ${a.score === null ? "—" : `${String(a.score)}/100`} | ${String(a.failed)} | ${String(a.passed)} | ${String(a.notChecked)} | ${String(a.info)} |`,
    ),
    "",
    "A nota de cada área começa em 100 e perde pontos por problema: crítico −40, alto −20, médio −10, baixo −4. Área marcada com — não leva nota (só informação, ou nada pôde ser conferido).",
    "",
  ];
};

const problems = (failed: readonly Finding[]): string[] => {
  const graded = failed.filter((f) => f.severity !== "info");
  if (graded.length === 0)
    return ["## Problemas", "", "Nenhum problema encontrado no que foi conferido.", ""];
  const sections = SEVERITIES.flatMap((severity: Severity) => {
    const group = graded.filter((f) => f.severity === severity);
    return group.length === 0
      ? []
      : [`### ${SEVERITY_LABEL[severity]} (${String(group.length)})`, "", ...group.map(problem)];
  });
  return ["## Problemas, do mais grave ao mais leve", "", ...sections];
};

const information = (report: Report): string[] => {
  const info = report.findings.filter((f) => f.severity === "info" && f.status !== "not-checked");
  if (info.length === 0) return [];
  return [
    "## Informações (não entram na nota)",
    "",
    ...info.map((f) => `- **${md(f.title)}** — ${md(f.evidence)}`),
    "",
  ];
};

const notCheckedSection = (report: Report): string[] => {
  const skipped = report.findings.filter((f) => f.status === "not-checked");
  if (skipped.length === 0) return [];
  return [
    "## Não conferido (não entra na nota)",
    "",
    ...skipped.map((f) => `- **${md(f.title)}** — ${md(f.evidence)}`),
    "",
  ];
};

const passedSection = (report: Report): string[] => {
  const ok = report.findings.filter((f) => f.status === "passed" && f.severity !== "info");
  if (ok.length === 0) return [];
  return [
    "<details>",
    `<summary>O que está certo (${plural(ok.length, "item", "itens")})</summary>`,
    "",
    ...ok.map((f) => `- ${md(f.title)}`),
    "",
    "</details>",
    "",
  ];
};

/** The closing card: honest about the limits, with a generic pointer to the project. No personal data. */
export const closingCard = (projectUrl: string = PROJECT_URL): string[] => [
  "---",
  "",
  "> **Esta varredura não é completa.** O Raio-X do Site olha só o que qualquer visitante vê, de forma automática e educada. Ele não testa login, não envia formulários e não procura arquivos escondidos — de propósito.",
  ">",
  `> Quer ir além (código, servidor, painel, permissões, o que só se vê por dentro)? A **SestremLabs** faz a auditoria completa. [Conheça o projeto](${projectUrl}).`,
  "",
];

export interface MarkdownOptions {
  /** Where the closing card points. Defaults to the project page. */
  readonly projectUrl?: string;
}

/** The report as Markdown for people: GitHub, a README, an e-mail, a chat. Everything from the site is escaped. */
export const renderMarkdown = (report: Report, options: MarkdownOptions = {}): string => {
  const failed = report.findings.filter((f) => f.status === "failed");
  const lines = [
    `# Raio-X do Site — ${md(report.targetUrl)}`,
    "",
    `Análise de ${brasiliaDateTime(report.startedAt)}: ${plural(report.pagesAnalyzed.length, "página lida", "páginas lidas")} em ${seconds(report.durationMs)}. Só o que qualquer visitante vê.${report.partial ? " Alguns itens não puderam ser conferidos (lista no fim)." : ""}`,
    "",
    ...summary(report, failed),
    ...problems(failed),
    ...information(report),
    ...notCheckedSection(report),
    ...passedSection(report),
    "## Páginas lidas",
    "",
    ...report.pagesAnalyzed.map((url) => `- ${md(url)}`),
    "",
    ...closingCard(options.projectUrl),
  ];
  return `${lines.join("\n").trimEnd()}\n`;
};
