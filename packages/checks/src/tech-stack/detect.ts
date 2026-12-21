import type { Finding, PageSnapshot, SiteSnapshot } from "@raio-x-site/core";

import { cleanEvidence, htmlPages, notChecked, passed, type Rule } from "../define.js";

/** What a fingerprint can look at, gathered once from every page read. */
export interface Evidence {
  /** `<meta name="generator">` of each HTML page. */
  readonly generators: readonly string[];
  /** Header name → every distinct value seen, from all pages. */
  readonly headers: ReadonlyMap<string, readonly string[]>;
  /** URLs of resources and links of the HTML pages. */
  readonly urls: readonly string[];
  /** Raw HTML of the pages (capped by the collector at 2 MB each). */
  readonly html: readonly string[];
}

export const gatherEvidence = (snapshot: SiteSnapshot): Evidence => {
  const headers = new Map<string, string[]>();
  const add = (page: PageSnapshot): void => {
    for (const [name, value] of Object.entries(page.headers)) {
      const values = headers.get(name) ?? [];
      if (!values.includes(value)) values.push(value);
      headers.set(name, values);
    }
  };
  snapshot.pages.forEach(add);
  const pages = htmlPages(snapshot);
  return {
    generators: pages.flatMap(({ document }) =>
      document.generator === null ? [] : [document.generator],
    ),
    headers,
    urls: pages.flatMap(({ document }) => [
      ...document.resources.map((r) => r.url),
      ...document.links,
    ]),
    html: pages.map(({ page }) => page.html),
  };
};

/** One technology found, with the proof. Nothing is ever reported without `proof`. */
export interface Detection {
  readonly name: string;
  readonly version: string | null;
  /** The version came from a query parameter, which may describe something else. */
  readonly versionFromQuery: boolean;
  readonly proof: string;
}

/** A fingerprint returns its proof (what was seen) or `null`. */
export interface Fingerprint {
  readonly name: string;
  readonly detect: (evidence: Evidence) => {
    readonly proof: string;
    readonly version?: string | null;
    readonly versionFromQuery?: boolean;
  } | null;
}

/** Proof from a header whose value matches. */
export const headerMatching =
  (name: string, pattern: RegExp) =>
  (evidence: Evidence): { proof: string; version: string | null } | null => {
    for (const value of evidence.headers.get(name) ?? []) {
      const match = pattern.exec(value);
      if (match) return { proof: `${name}: ${value}`, version: match[1] ?? null };
    }
    return null;
  };

/** Proof from a header that is present at all. */
export const headerPresent =
  (name: string) =>
  (evidence: Evidence): { proof: string } | null =>
    evidence.headers.has(name) ? { proof: `cabeçalho ${name}` } : null;

export const generatorMatching =
  (pattern: RegExp) =>
  (evidence: Evidence): { proof: string; version: string | null } | null => {
    for (const generator of evidence.generators) {
      const match = pattern.exec(generator);
      if (match)
        return {
          proof: `<meta name="generator" content="${generator}">`,
          version: match[1] ?? null,
        };
    }
    return null;
  };

export const urlContaining =
  (fragment: string) =>
  (evidence: Evidence): { proof: string } | null => {
    const url = evidence.urls.find((u) => u.toLowerCase().includes(fragment));
    return url === undefined ? null : { proof: `arquivo ${url}` };
  };

export const htmlContaining =
  (fragment: string, label: string) =>
  (evidence: Evidence): { proof: string } | null =>
    evidence.html.some((h) => h.includes(fragment)) ? { proof: label } : null;

/** The first signal that matches wins; a later one may still supply the version. */
export const anyOf =
  (...signals: Fingerprint["detect"][]): Fingerprint["detect"] =>
  (evidence) => {
    const hits = signals.flatMap((signal) => {
      const hit = signal(evidence);
      return hit === null ? [] : [hit];
    });
    const [first] = hits;
    if (first === undefined) return null;
    return { proof: first.proof, version: hits.find((h) => h.version)?.version ?? null };
  };

export const detectAll = (fingerprints: readonly Fingerprint[], evidence: Evidence): Detection[] =>
  fingerprints.flatMap((fingerprint) => {
    const hit = fingerprint.detect(evidence);
    return hit === null
      ? []
      : [
          {
            name: fingerprint.name,
            version: hit.version ?? null,
            versionFromQuery: (hit.version ?? null) !== null && hit.versionFromQuery === true,
            proof: hit.proof,
          },
        ];
  });

const MAX_TITLE = 120;

/**
 * An information finding: it never changes a score (`info` severity). The title names what was
 * found — partly site text (a version from a generator tag), so it is cleaned like evidence.
 */
export const informationFinding = (
  rule: Rule,
  detections: readonly Detection[],
  none: string,
): Finding => {
  if (detections.length === 0) return { ...passed(rule, none), title: rule.title };
  const names = detections.map((d) => (d.version === null ? d.name : `${d.name} ${d.version}`));
  return {
    ...passed(rule, detections.map((d) => `${d.name}: ${d.proof}`).join(" · ")),
    title: cleanEvidence(`${rule.passedTitle}: ${names.join(", ")}`).slice(0, MAX_TITLE),
  };
};

export const NO_PAGE_TO_READ = (rule: Rule): Finding =>
  notChecked(rule, "Nenhuma página foi lida.");
