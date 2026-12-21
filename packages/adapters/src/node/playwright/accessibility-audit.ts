import type { AccessibilityAudit, AccessibilityRuleResult } from "@raio-x-site/core";
import type { Page } from "playwright-core";
import { z } from "zod";

import { DeadlineExpired, withDeadline } from "./deadline.js";

/** The axe-core release this adapter is written and tested against (`optionalDependencies`). */
export const AXE_VERSION = "4.14.1";

/** WCAG 2.0, 2.1 and 2.2, levels A and AA (there is no `wcag22a` rule in axe-core). */
export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const;

const MAX_RULES = 60;
const MAX_TARGETS = 3;
const MAX_TARGET_LENGTH = 120;

/** The source of axe-core, as text: it runs in the page, never in this process. */
export const loadAxeSource = async (): Promise<string> => {
  // A variable specifier, like `playwright-core`: optional, and loaded only when used.
  const specifier = "axe-core";
  const { default: axe } = (await import(specifier)) as { default: { source: string } };
  return axe.source;
};

/**
 * Runs in the page and returns only counts and a few selectors, never the HTML axe-core quotes.
 *
 * - `iframes: false`: axe-core would message every frame of the page, and it is not in any of them.
 * - `preload: false`: axe-core would download the stylesheets of other sites again.
 */
const auditScript = (source: string): string => `(async () => {
  ${source}
  ;
  const results = await window.axe.run(document, {
    runOnly: { type: "tag", values: ${JSON.stringify(WCAG_TAGS)} },
    resultTypes: ["violations", "incomplete"],
    iframes: false,
    preload: false,
  });
  const brief = (rules) => rules.slice(0, ${String(MAX_RULES)}).map((rule) => ({
    ruleId: rule.id,
    impact: rule.impact || null,
    count: rule.nodes.length,
    targets: rule.nodes.slice(0, ${String(MAX_TARGETS)}).map((node) =>
      node.target.flat().join(" ").slice(0, ${String(MAX_TARGET_LENGTH + 1)})),
  }));
  return { violations: brief(results.violations), needsReview: brief(results.incomplete) };
})()`;

const target = z
  .string()
  .transform((text) =>
    text.length > MAX_TARGET_LENGTH ? `${text.slice(0, MAX_TARGET_LENGTH - 1)}…` : text,
  );

const rules = z
  .array(
    z.object({
      ruleId: z.string().regex(/^[a-z0-9-]{1,60}$/),
      impact: z.enum(["critical", "serious", "moderate", "minor"]).nullable(),
      count: z.number().int().min(1).max(1_000_000),
      targets: z.array(target).transform((list) => list.slice(0, MAX_TARGETS)),
    }),
  )
  .transform((list): AccessibilityRuleResult[] => list.slice(0, MAX_RULES));

/** The page could have replaced anything the script uses: nothing is trusted unchecked. */
const auditSchema = z.object({ violations: rules, needsReview: rules });

const failed = (reason: string): AccessibilityAudit => ({ kind: "failed", reason });

/**
 * Runs the WCAG rules of axe-core on an open page. The source is evaluated by Playwright, not added
 * as a `<script>`, so the site's Content-Security-Policy does not decide whether it runs. Never
 * throws: whatever goes wrong is a `failed` audit with the reason, in the language of the report.
 */
export const auditAccessibility = async (
  page: Page,
  loadSource: () => Promise<string>,
  timeoutMs: number,
): Promise<AccessibilityAudit> => {
  if (timeoutMs <= 0) return failed("a página demorou demais para abrir e não sobrou tempo");
  let source: string;
  try {
    source = await loadSource();
  } catch {
    return failed(`o axe-core não está instalado: rode npm install axe-core@${AXE_VERSION}`);
  }
  try {
    const raw = await withDeadline(page.evaluate<unknown>(auditScript(source)), timeoutMs);
    const parsed = auditSchema.safeParse(raw);
    return parsed.success
      ? { kind: "audited", engine: `axe-core ${AXE_VERSION}`, ...parsed.data }
      : failed("a página devolveu um resultado que não faz sentido");
  } catch (thrown: unknown) {
    return failed(
      thrown instanceof DeadlineExpired
        ? `as regras não terminaram em ${String(Math.round(timeoutMs / 1000))} s`
        : "as regras não rodaram nesta página",
    );
  }
};
