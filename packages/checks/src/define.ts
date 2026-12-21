import {
  maskKeys,
  ok,
  stripControlCharacters,
  type Area,
  type Check,
  type Finding,
  type PageDocument,
  type PageSnapshot,
  type Severity,
  type SiteSnapshot,
} from "@raio-x-site/core";

/**
 * One thing a check verifies, with a stable id. The texts are for a site owner, in Portuguese (the
 * report is in Portuguese; the code is in English).
 */
export interface Rule {
  /** Stable id, `<area>/<slug>`. Never changes once released. */
  readonly id: string;
  readonly area: Area;
  readonly severity: Severity;
  /** Title when the problem is present. */
  readonly title: string;
  /** Title when the site is fine. */
  readonly passedTitle: string;
  readonly whyItMatters: string;
  readonly howToFix: string;
}

export const MAX_EVIDENCE_LENGTH = 500;

/**
 * Evidence quotes the website (titles, header values, URLs): untrusted text that ends up on a
 * terminal and, later, on a web page. Control characters (terminal escape sequences included) are
 * replaced and the text is capped, so a hostile page cannot rewrite the reader's screen. Known API
 * keys are masked before the cut: a report is shared, and a key quoted in it would leak again.
 */
export const cleanEvidence = (text: string): string => {
  const clean = maskKeys(stripControlCharacters(text));
  return clean.length > MAX_EVIDENCE_LENGTH ? `${clean.slice(0, MAX_EVIDENCE_LENGTH - 1)}…` : clean;
};

const finding = (rule: Rule, status: Finding["status"], evidence: string): Finding => ({
  id: rule.id,
  area: rule.area,
  severity: rule.severity,
  status,
  title: status === "passed" ? rule.passedTitle : rule.title,
  evidence: cleanEvidence(evidence),
  whyItMatters: rule.whyItMatters,
  howToFix: rule.howToFix,
});

export const failed = (rule: Rule, evidence: string): Finding => finding(rule, "failed", evidence);
export const passed = (rule: Rule, evidence: string): Finding => finding(rule, "passed", evidence);
export const notChecked = (rule: Rule, evidence: string): Finding => ({
  ...finding(rule, "not-checked", evidence),
  severity: "info",
});

/** `failed` when there are offenders, otherwise `passed`. */
export const verdict = (
  rule: Rule,
  offenders: readonly string[],
  failedEvidence: (list: string) => string,
  passedEvidence: string,
): Finding =>
  offenders.length > 0
    ? failed(rule, failedEvidence(listOf(offenders)))
    : passed(rule, passedEvidence);

/**
 * A check written as a pure, synchronous function of the snapshot. It is wrapped into the core's
 * `Check` (async, `Result`) so `runChecks` can still turn an unexpected throw into `not-checked`.
 */
export const snapshotCheck = (
  meta: Pick<Check, "id" | "area" | "title">,
  evaluate: (snapshot: SiteSnapshot) => readonly Finding[],
): Check => ({
  ...meta,
  run: (snapshot) => Promise.resolve(ok(evaluate(snapshot))),
});

export interface HtmlPage {
  readonly page: PageSnapshot;
  readonly document: PageDocument;
}

/** Pages that answered 2xx with HTML: the ones content checks look at. */
export const htmlPages = (snapshot: SiteSnapshot): HtmlPage[] =>
  snapshot.pages.flatMap((page) =>
    page.document !== null && page.status >= 200 && page.status < 300
      ? [{ page, document: page.document }]
      : [],
  );

/**
 * A page whose HTML is only a place for JavaScript to build the content in: no link, no form, just
 * scripts. What is missing from it may well be on the screen, so its absence proves nothing.
 */
export const isScriptShell = (document: PageDocument): boolean =>
  document.links.length === 0 &&
  document.forms.length === 0 &&
  document.resources.some(({ kind }) => kind === "script");

export const BUILT_BY_SCRIPT =
  "O conteúdo é montado por JavaScript: o HTML que chega não tem links nem textos para conferir.";

/** The start page, when it is a readable HTML page. */
export const startPage = (snapshot: SiteSnapshot): HtmlPage | null => {
  const first = snapshot.pages[0];
  return first ? (htmlPages({ ...snapshot, pages: [first] })[0] ?? null) : null;
};

/** `/sobre` instead of `https://example.com/sobre`: short evidence that still points somewhere. */
export const pathOf = (url: string): string => {
  const parsed = new URL(url);
  return `${parsed.pathname}${parsed.search}`;
};

const MAX_LISTED = 5;

/** "/a, /b e mais 3": short lists for evidence. */
export const listOf = (items: readonly string[]): string => {
  const shown = items.slice(0, MAX_LISTED).join(", ");
  const rest = items.length - MAX_LISTED;
  return rest > 0 ? `${shown} e mais ${String(rest)}` : shown;
};

export const pagesCount = (n: number): string => (n === 1 ? "1 página" : `${String(n)} páginas`);

export const NO_HTML_PAGE = "Nenhuma página HTML pôde ser lida.";
