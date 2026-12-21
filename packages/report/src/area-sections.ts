import type { Area, Finding, Report, ScreenshotRef, ViewportId } from "@raio-x-site/core";

import { AREA_LABEL, AREA_NOTE, VIEWPORT_LABEL } from "./labels.js";
import { escapeMarkdown as md } from "./markdown-escape.js";

/**
 * A print path is ours (built from fixed words and the host name), but it still goes into HTML
 * attributes and link targets: anything outside a plain relative path is not rendered.
 */
const SAFE_PATH = /^(?!.*\.\.)[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*\.png$/;

const statusWord = (finding: Finding): string => {
  if (finding.status === "not-checked") return "Não conferido";
  if (finding.status === "passed") return "Ok";
  return finding.severity === "info" ? "Atenção" : "Problema";
};

/**
 * Without `--full` every browser check says the same thing: one line says it, instead of one per
 * check (the "Não conferido" section still lists each one).
 */
const statusList = (findings: readonly Finding[]): string[] => {
  const reasons = new Set(findings.map((f) => f.evidence));
  const [reason] = reasons;
  if (
    findings.length > 1 &&
    reasons.size === 1 &&
    reason !== undefined &&
    findings.every((f) => f.status === "not-checked")
  ) {
    return [`- **Não conferido** — ${md(reason)}`];
  }
  return findings.map((f) =>
    f.status === "passed"
      ? `- **${statusWord(f)}** — ${md(f.title)}`
      : `- **${statusWord(f)}** — ${md(f.title)}: ${md(f.evidence)}`,
  );
};

const ofArea = (report: Report, area: Area): readonly Finding[] =>
  report.findings.filter((f) => f.area === area);

const size = (shot: ScreenshotRef): string =>
  `${VIEWPORT_LABEL[shot.viewport]} (${String(shot.width)} × ${String(shot.height)}, ${shot.engine === "webkit" ? "WebKit" : "Chromium"})`;

const image = (shot: ScreenshotRef | undefined, width: number): string =>
  shot === undefined
    ? "—"
    : `<img src="${shot.path}" width="${String(width)}" alt="${VIEWPORT_LABEL[shot.viewport]}">`;

const THUMBNAILS: readonly { viewport: ViewportId; width: number }[] = [
  { viewport: "phone-portrait", width: 200 },
  { viewport: "tablet-portrait", width: 260 },
  { viewport: "laptop", width: 380 },
];

const prints = (report: Report): string[] => {
  const shots = report.screenshots.filter((s) => SAFE_PATH.test(s.path));
  if (shots.length === 0) return [];
  const pages = [...new Set(shots.map((s) => s.pageUrl))];
  const notes = [...new Set(shots.flatMap((s) => (s.engineNote === null ? [] : [s.engineNote])))];
  return [
    "### Prints",
    "",
    "Como cada página abre em seis tamanhos de tela, sem clicar em nada. WebKit é o motor do iPhone; Chromium, o do Chrome e do Android.",
    ...notes.map((note) => `\n> ${md(note)}`),
    "",
    ...pages.flatMap((pageUrl) => {
      const ofPage = shots.filter((s) => s.pageUrl === pageUrl);
      const find = (viewport: ViewportId): ScreenshotRef | undefined =>
        ofPage.find((s) => s.viewport === viewport);
      return [
        `#### ${md(pageUrl)}`,
        "",
        `| ${THUMBNAILS.map((t) => VIEWPORT_LABEL[t.viewport]).join(" | ")} |`,
        `| ${THUMBNAILS.map(() => "---").join(" | ")} |`,
        `| ${THUMBNAILS.map((t) => image(find(t.viewport), t.width)).join(" | ")} |`,
        "",
        `Todos os tamanhos: ${ofPage.map((s) => `[${size(s)}](${s.path})`).join(" · ")}`,
        "",
      ];
    }),
  ];
};

/** "Celular": the mobile findings at a glance and the prints, referenced by relative path. */
export const mobileSection = (report: Report): string[] => {
  const findings = ofArea(report, "mobile-ui");
  if (findings.length === 0 && report.screenshots.length === 0) return [];
  return ["## Celular", "", ...statusList(findings), "", ...prints(report)];
};

/** "Erros do front": the front-end findings at a glance. */
export const frontSection = (report: Report): string[] => {
  const findings = ofArea(report, "frontend-errors");
  if (findings.length === 0) return [];
  return ["## Erros do front", "", ...statusList(findings), ""];
};

/**
 * An area at a glance, under the note that says how far its checks go. The `info` findings are left
 * for the "Informações" section, which shows what was seen and not only a title.
 */
const areaSection = (report: Report, area: Area): string[] => {
  const findings = ofArea(report, area).filter(
    (f) => f.severity !== "info" || f.status === "not-checked",
  );
  if (findings.length === 0) return [];
  // The note says how far to trust a score: an area without one has nothing to qualify.
  const graded = report.areas.some((a) => a.area === area && a.score !== null);
  const note = graded ? AREA_NOTE[area] : undefined;
  return [
    `## ${AREA_LABEL[area]}`,
    "",
    ...(note === undefined ? [] : [note, ""]),
    ...statusList(findings),
    "",
  ];
};

export const performanceSection = (report: Report): string[] => areaSection(report, "performance");
export const accessibilitySection = (report: Report): string[] =>
  areaSection(report, "accessibility");
export const privacySection = (report: Report): string[] => areaSection(report, "privacy");
export const salesSection = (report: Report): string[] => areaSection(report, "sales");
