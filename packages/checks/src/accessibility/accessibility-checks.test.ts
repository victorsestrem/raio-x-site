import {
  scoreArea,
  type AccessibilityAudit,
  type AccessibilityRuleResult,
  type BrowserVisitSnapshot,
  type Finding,
  type SiteSnapshot,
} from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { RUN_WITH_FULL } from "../browser.js";
import { collected, site, visit } from "../test-helpers.js";
import { accessibilityCheck } from "./audit.js";

const run = async (snapshot: SiteSnapshot): Promise<readonly Finding[]> => {
  const result = await accessibilityCheck.run(snapshot, undefined as never);
  if (!result.ok) throw new Error("checks never return an error");
  return result.value;
};

const violation = (
  ruleId: string,
  impact: AccessibilityRuleResult["impact"],
  count = 1,
  targets = [`.${ruleId}`],
): AccessibilityRuleResult => ({ ruleId, impact, count, targets });

const audit = (
  violations: AccessibilityRuleResult[] = [],
  needsReview: AccessibilityRuleResult[] = [],
): AccessibilityAudit => ({
  kind: "audited",
  engine: "axe-core 4.14.1",
  violations,
  needsReview,
});

const audited = (
  phone: AccessibilityAudit,
  laptop: AccessibilityAudit = phone,
  more: BrowserVisitSnapshot[] = [],
): SiteSnapshot =>
  site({
    browser: collected([
      visit({ viewport: "phone-portrait", accessibility: phone }),
      visit({ viewport: "tablet-portrait" }),
      visit({ viewport: "laptop", accessibility: laptop }),
      ...more,
    ]),
  });

const byId = (findings: readonly Finding[], id: string): Finding | undefined =>
  findings.find((finding) => finding.id === `accessibility/${id}`);

const FAILED: AccessibilityAudit = { kind: "failed", reason: "as regras não terminaram em 10 s" };

describe("accessibility", () => {
  it("grades a page without problems 100, and says how far an automatic check goes", async () => {
    const findings = await run(audited(audit()));
    expect(findings.every((finding) => finding.status === "passed")).toBe(true);
    expect(scoreArea("accessibility", findings).score).toBe(100);
    const summary = byId(findings, "automated-audit");
    expect(summary?.title).toContain("cerca de 57%");
    expect(summary?.evidence).toContain("axe-core 4.14.1 conferiu 1 página,");
    expect(JSON.stringify(findings)).not.toMatch(/site acessível|é acessível/i);
  });

  it("turns the impact of each rule into a severity, and counts an element once per page", async () => {
    const findings = await run(
      audited(
        audit([violation("image-alt", "critical", 4), violation("color-contrast", "serious", 2)]),
        audit([
          violation("image-alt", "critical", 5, ["#a", "#b"]),
          violation("meta-viewport", "moderate"),
        ]),
        [
          visit({
            viewport: "laptop",
            pageUrl: "https://example.com/sobre",
            accessibility: audit([violation("input-image-alt", "critical")]),
          }),
        ],
      ),
    );
    expect(byId(findings, "image-alt")).toMatchObject({
      status: "failed",
      severity: "high",
      evidence: "/: 5 elementos (#a · #b); /sobre: 1 elemento (.input-image-alt)",
    });
    expect(byId(findings, "contrast")).toMatchObject({ status: "failed", severity: "medium" });
    expect(byId(findings, "zoom-blocked")).toMatchObject({ status: "failed", severity: "low" });
    expect(byId(findings, "link-name")?.status).toBe("passed");
    expect(scoreArea("accessibility", findings).score).toBe(100 - 20 - 10 - 4);
  });

  it("puts the rules without a text of ours in one finding, as bad as the worst of them", async () => {
    const findings = await run(
      audited(
        audit([
          violation("list", "serious", 2),
          violation("aria-roles", "critical"),
          violation("th-has-data-cells", null),
        ]),
      ),
    );
    expect(byId(findings, "other-rules")).toMatchObject({
      status: "failed",
      severity: "high",
      evidence: "Regras: list (2), aria-roles (1), th-has-data-cells (1).",
    });
    expect(findings.filter((finding) => finding.status === "failed")).toHaveLength(1);
  });

  it("lists what a person has to look at, without taking points", async () => {
    const findings = await run(
      audited(
        audit([], [violation("color-contrast", "serious", 3), violation("bypass", "serious")]),
      ),
    );
    expect(byId(findings, "needs-human-review")).toMatchObject({
      status: "failed",
      severity: "info",
      evidence: "Em dúvida: Texto com pouco contraste com o fundo (3), bypass (1).",
    });
    expect(byId(findings, "contrast")).toMatchObject({
      status: "passed",
      evidence: "Nada certo de estar errado, mas há pontos em dúvida para uma pessoa conferir.",
    });
    expect(scoreArea("accessibility", findings).score).toBe(100);
  });

  it("uses the audit that ran and says where the other did not", async () => {
    const findings = await run(audited(FAILED, audit([violation("label", "critical")])));
    expect(byId(findings, "field-label")?.status).toBe("failed");
    expect(byId(findings, "automated-audit")?.evidence).toContain(
      "Não rodou em /: as regras não terminaram em 10 s.",
    );
  });

  it.each([
    ["the browser was not asked for", site(), RUN_WITH_FULL],
    ["no audit finished", audited(FAILED), "Não rodou em /: as regras não terminaram em 10 s."],
    [
      "no visit was audited",
      site({ browser: collected([visit({ viewport: "laptop" })]) }),
      "Nenhuma página foi conferida.",
    ],
  ])("is not checked, once and without a score, when %s", async (_case, snapshot, evidence) => {
    const findings = await run(snapshot);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      id: "accessibility/automated-audit",
      status: "not-checked",
      evidence,
    });
    expect(scoreArea("accessibility", findings).score).toBeNull();
  });
});
