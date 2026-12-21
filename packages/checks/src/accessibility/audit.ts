import type {
  AccessibilityAudit,
  AccessibilityImpact,
  AccessibilityRuleResult,
  Finding,
  Severity,
} from "@raio-x-site/core";
import { severityRank } from "@raio-x-site/core";

import { browserVisits, skipped } from "../browser.js";
import { failed, listOf, pagesCount, passed, pathOf, snapshotCheck, type Rule } from "../define.js";
import { AUTOMATED_AUDIT, GROUPS, NEEDS_REVIEW, OTHER_RULES } from "./groups.js";

/**
 * From the impact axe-core gives to our severity. One step lower than the names suggest: `critical`
 * there means "someone cannot use this element", while our `critical` is kept for a site that is
 * down, unsafe or out of Google.
 */
export const SEVERITY_OF_IMPACT: Readonly<Record<AccessibilityImpact, Severity>> = {
  critical: "high",
  serious: "medium",
  moderate: "low",
  minor: "low",
};

type Audited = Extract<AccessibilityAudit, { kind: "audited" }>;

interface AuditedPage {
  readonly pageUrl: string;
  readonly audit: Audited;
}

interface PageProblem {
  readonly count: number;
  readonly targets: readonly string[];
}

const totalOf = (results: readonly AccessibilityRuleResult[]): number =>
  results.reduce((sum, result) => sum + result.count, 0);

/**
 * The problem in each page. A page is audited on a phone and on a computer and most problems show
 * in both, so the larger count is the page's: adding them would count each element twice.
 */
const byPage = (
  pages: readonly AuditedPage[],
  pick: (audit: Audited) => readonly AccessibilityRuleResult[],
): Map<string, PageProblem> => {
  const found = new Map<string, PageProblem>();
  for (const { pageUrl, audit } of pages) {
    const results = pick(audit);
    const count = totalOf(results);
    if (count > (found.get(pageUrl)?.count ?? 0))
      found.set(pageUrl, { count, targets: results.flatMap((result) => result.targets) });
  }
  return found;
};

const elements = (n: number): string => (n === 1 ? "1 elemento" : `${String(n)} elementos`);

const evidenceOf = (problems: ReadonlyMap<string, PageProblem>): string =>
  [...problems]
    .map(
      ([pageUrl, { count, targets }]) =>
        `${pathOf(pageUrl)}: ${elements(count)} (${targets.slice(0, 3).join(" · ")})`,
    )
    .join("; ");

const worstSeverity = (results: readonly AccessibilityRuleResult[]): Severity =>
  results
    .map(({ impact }) => (impact === null ? "low" : SEVERITY_OF_IMPACT[impact]))
    .reduce((worst, next) => (severityRank(next) < severityRank(worst) ? next : worst), "low");

const problemFinding = (
  rule: Rule,
  pages: readonly AuditedPage[],
  belongs: (ruleId: string) => boolean,
  evidence: (problems: ReadonlyMap<string, PageProblem>) => string = evidenceOf,
): Finding => {
  const pick = (audit: Audited) => audit.violations.filter(({ ruleId }) => belongs(ruleId));
  const problems = byPage(pages, pick);
  if (problems.size === 0) {
    const inDoubt = pages.some(({ audit }) =>
      audit.needsReview.some(({ ruleId }) => belongs(ruleId)),
    );
    return passed(
      rule,
      inDoubt
        ? "Nada certo de estar errado, mas há pontos em dúvida para uma pessoa conferir."
        : "Nada encontrado pela conferência automática.",
    );
  }
  const severity = worstSeverity(pages.flatMap(({ audit }) => pick(audit)));
  return failed({ ...rule, severity }, evidence(problems));
};

const KNOWN = new Map(
  GROUPS.flatMap(({ rule, axeRules }) => axeRules.map((ruleId) => [ruleId, rule.title] as const)),
);

/** `Texto com pouco contraste com o fundo (3)`, or the rule's own name when we have no text. */
const namedCounts = (
  pages: readonly AuditedPage[],
  pick: (audit: Audited) => readonly AccessibilityRuleResult[],
): string[] => {
  const ruleIds = new Set(pages.flatMap(({ audit }) => pick(audit).map(({ ruleId }) => ruleId)));
  return [...ruleIds].map((ruleId) => {
    const ofRule = byPage(pages, (audit) => pick(audit).filter((r) => r.ruleId === ruleId));
    const count = [...ofRule.values()].reduce((sum, problem) => sum + problem.count, 0);
    return `${KNOWN.get(ruleId) ?? ruleId} (${String(count)})`;
  });
};

const reviewFinding = (pages: readonly AuditedPage[]): Finding => {
  const doubts = namedCounts(pages, (audit) => audit.needsReview);
  return doubts.length === 0
    ? passed(NEEDS_REVIEW, "A conferência automática não ficou em dúvida em nenhum ponto.")
    : failed(NEEDS_REVIEW, `Em dúvida: ${listOf(doubts)}.`);
};

/**
 * Everything the report says about accessibility comes from one audit, so it is one check: when the
 * audit did not run there is one "not checked", not one per rule.
 */
export const accessibilityCheck = snapshotCheck(
  {
    id: "accessibility/automated-audit",
    area: "accessibility",
    title: "Conferência automática de acessibilidade",
  },
  (snapshot) => {
    const found = browserVisits(snapshot, ["phone-portrait", "laptop"]);
    if ("skip" in found) return skipped(AUTOMATED_AUDIT, found.skip);
    const pages: AuditedPage[] = [];
    const failures = new Set<string>();
    for (const { pageUrl, accessibility } of found.visits) {
      if (accessibility?.kind === "audited") pages.push({ pageUrl, audit: accessibility });
      if (accessibility?.kind === "failed")
        failures.add(`${pathOf(pageUrl)}: ${accessibility.reason}`);
    }
    const incomplete = failures.size === 0 ? "" : ` Não rodou em ${listOf([...failures])}.`;
    const [first] = pages;
    if (first === undefined)
      return skipped(AUTOMATED_AUDIT, incomplete.trim() || "Nenhuma página foi conferida.");

    const audited = pagesCount(new Set(pages.map(({ pageUrl }) => pageUrl)).size);
    return [
      passed(
        AUTOMATED_AUDIT,
        `${first.audit.engine} conferiu ${audited}, no celular e no computador, pelas regras WCAG 2.0, 2.1 e 2.2 (níveis A e AA).${incomplete}`,
      ),
      ...GROUPS.map(({ rule, axeRules }) =>
        problemFinding(rule, pages, (ruleId) => axeRules.includes(ruleId)),
      ),
      problemFinding(
        OTHER_RULES,
        pages,
        (ruleId) => !KNOWN.has(ruleId),
        () =>
          `Regras: ${listOf(namedCounts(pages, (audit) => audit.violations.filter((r) => !KNOWN.has(r.ruleId))))}.`,
      ),
      reviewFinding(pages),
    ];
  },
);
