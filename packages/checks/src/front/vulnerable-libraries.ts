import {
  ok,
  type Check,
  type Finding,
  type PublicVulnerability,
  type Severity,
} from "@raio-x-site/core";

import { cleanEvidence, failed, notChecked, passed, type Rule } from "../define.js";
import { detectAll, gatherEvidence, type Detection } from "../tech-stack/detect.js";
import { LIBRARY_FINGERPRINTS } from "../tech-stack/libraries.js";

export const vulnerableLibraries: Rule = {
  id: "frontend-errors/vulnerable-libraries",
  area: "frontend-errors",
  severity: "medium",
  title: "Biblioteca com falha de segurança pública na versão usada",
  passedTitle: "Nenhuma falha pública conhecida nas versões das bibliotecas",
  whyItMatters:
    "Quando uma falha de uma biblioteca vira pública, robôs passam a procurar sites com aquela versão. Versão antiga de jQuery ou Bootstrap é uma das portas de entrada mais comuns.",
  howToFix:
    "Atualize a biblioteca para a versão mais nova da mesma linha (ou a mais nova que o site aceitar) e teste as páginas. Em WordPress, atualizar tema e plugins costuma trazer a versão nova.",
};

/** The npm package of each library we can recognise with a version. */
export const NPM_PACKAGE: Readonly<Record<string, string>> = {
  jQuery: "jquery",
  "jQuery UI": "jquery-ui",
  Bootstrap: "bootstrap",
  Vue: "vue",
  React: "react",
  Lodash: "lodash",
  "Moment.js": "moment",
};

/** Same ceiling as the OSV adapter: at most five lookups per analysis. */
export const MAX_LOOKUPS = 5;

const SEVERITY_OF: Readonly<Record<string, Severity>> = {
  CRITICAL: "critical",
  HIGH: "high",
  MODERATE: "medium",
  MEDIUM: "medium",
  LOW: "low",
};

const RANK: Readonly<Record<Severity, number>> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

/** The worst label the advisories give; medium when none says. */
export const worstSeverity = (vulnerabilities: readonly PublicVulnerability[]): Severity =>
  vulnerabilities
    .map((v) => SEVERITY_OF[(v.severity ?? "").toUpperCase()] ?? "medium")
    .reduce<Severity>((worst, s) => (RANK[s] < RANK[worst] ? s : worst), "low");

const BY_PARAMETER = "não conferido: versão por parâmetro";

const nameOf = (v: PublicVulnerability): string =>
  v.aliases.find((a) => a.startsWith("CVE-")) ?? v.id;

/**
 * Asks the vulnerability database about each library whose file name or folder declares a version
 * (`tech-stack/libraries` detects them). The version is never guessed: a library without one, or
 * with one only in a query parameter (`?ver=`, which in WordPress may be the theme's version), is
 * listed as not checked and never sent.
 */
export const vulnerableLibrariesCheck: Check = {
  id: "frontend-errors/vulnerable-libraries",
  area: "frontend-errors",
  title: "Bibliotecas com falha pública",
  run: async (snapshot, ports) => {
    const detections = detectAll(LIBRARY_FINGERPRINTS, gatherEvidence(snapshot)).filter(
      (d) => NPM_PACKAGE[d.name] !== undefined,
    );
    const versioned = detections.filter(
      (d): d is Detection & { version: string } => d.version !== null && !d.versionFromQuery,
    );
    const unversioned = [
      ...detections.filter((d) => d.version === null).map((d) => `${d.name} (sem versão)`),
      ...detections.filter((d) => d.versionFromQuery).map((d) => `${d.name} (${BY_PARAMETER})`),
    ];
    if (versioned.length === 0) {
      return ok([
        unversioned.length === 0
          ? passed(
              vulnerableLibraries,
              "Nenhuma biblioteca conhecida (jQuery, Bootstrap…) nas páginas lidas: nada a consultar.",
            )
          : notChecked(
              vulnerableLibraries,
              `Sem versão no nome do arquivo ou da pasta, não dá para consultar sem adivinhar: ${unversioned.join(", ")}.`,
            ),
      ]);
    }
    const db = ports.vulnerabilities;
    if (db === undefined) {
      return ok([
        notChecked(
          vulnerableLibraries,
          "A base pública de falhas (OSV) não está disponível neste ambiente.",
        ),
      ]);
    }

    const affected: { detection: Detection; vulnerabilities: readonly PublicVulnerability[] }[] =
      [];
    const clean: string[] = [];
    const unknown: string[] = [];
    for (const detection of versioned.slice(0, MAX_LOOKUPS)) {
      const label = `${detection.name} ${detection.version}`;
      const result = await db.lookup({
        ecosystem: "npm",
        name: NPM_PACKAGE[detection.name] ?? "",
        version: detection.version,
      });
      if (!result.ok) unknown.push(label);
      else if (result.value.length === 0) clean.push(label);
      else affected.push({ detection, vulnerabilities: result.value });
    }
    const skipped = [
      ...versioned.slice(MAX_LOOKUPS).map((d) => `${d.name} ${d.version}`),
      ...unversioned,
    ];
    const notes = [
      ...(clean.length > 0 ? [`sem falha conhecida: ${clean.join(", ")}`] : []),
      ...(unknown.length > 0 ? [`não consultado (OSV não respondeu): ${unknown.join(", ")}`] : []),
      ...(skipped.length > 0 ? [`fora desta análise: ${skipped.join(", ")}`] : []),
    ];
    const tail = notes.length > 0 ? ` (${notes.join("; ")})` : "";

    if (affected.length === 0) {
      const finding: Finding =
        clean.length === 0
          ? notChecked(
              vulnerableLibraries,
              `A base pública de falhas (OSV) não respondeu sobre ${unknown.join(", ")}${
                skipped.length > 0 ? ` (fora desta análise: ${skipped.join(", ")})` : ""
              }.`,
            )
          : passed(vulnerableLibraries, `Consultado na base pública OSV${tail}.`);
      return ok([finding]);
    }
    const parts = affected.map(({ detection, vulnerabilities }) => {
      const names = vulnerabilities.slice(0, 3).map(nameOf).join(", ");
      const more = vulnerabilities.length > 3 ? ", …" : "";
      return `${detection.name} ${String(detection.version)}: ${String(vulnerabilities.length)} falha(s) pública(s) (${names}${more})`;
    });
    const severity = worstSeverity(affected.flatMap((a) => a.vulnerabilities));
    return ok([
      {
        ...failed(
          vulnerableLibraries,
          cleanEvidence(`${parts.join(" · ")}. Fonte: base pública OSV${tail}.`),
        ),
        severity,
      },
    ]);
  },
};
