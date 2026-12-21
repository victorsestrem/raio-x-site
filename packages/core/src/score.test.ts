import { describe, expect, it } from "vitest";

import { scoreArea, SEVERITY_PENALTY } from "./score.js";
import { makeFinding } from "./test-helpers.js";

describe("scoreArea", () => {
  it("gives 100 when every finding in the area passed", () => {
    const result = scoreArea("seo", [
      makeFinding({ status: "passed" }),
      makeFinding({ id: "seo/other", status: "passed" }),
    ]);
    expect(result).toEqual({ area: "seo", score: 100, failed: 0, passed: 2, notChecked: 0 });
  });

  it.each([
    ["critical", 60],
    ["high", 80],
    ["medium", 90],
    ["low", 96],
  ] as const)("subtracts the %s penalty from 100", (severity, expected) => {
    expect(scoreArea("seo", [makeFinding({ severity })]).score).toBe(expected);
  });

  it("does not grade an area that only has info findings, but counts them", () => {
    const info = [
      makeFinding({ area: "tech-stack", severity: "info", status: "passed" }),
      makeFinding({ area: "tech-stack", severity: "info", status: "failed" }),
    ];
    expect(scoreArea("tech-stack", info)).toEqual({
      area: "tech-stack",
      score: null,
      failed: 1,
      passed: 1,
      notChecked: 0,
    });
    const mixed = [...info, makeFinding({ area: "tech-stack", severity: "low", status: "passed" })];
    expect(scoreArea("tech-stack", mixed).score).toBe(100);
  });

  it("adds penalties of several failed findings", () => {
    const result = scoreArea("security", [
      makeFinding({ area: "security", severity: "high" }),
      makeFinding({ area: "security", severity: "medium" }),
      makeFinding({ area: "security", severity: "low", status: "passed" }),
    ]);
    expect(result.score).toBe(100 - SEVERITY_PENALTY.high - SEVERITY_PENALTY.medium);
    expect(result.failed).toBe(2);
    expect(result.passed).toBe(1);
  });

  it("never goes below 0", () => {
    const findings = Array.from({ length: 5 }, (_, i) =>
      makeFinding({ id: `seo/c${String(i)}`, severity: "critical" }),
    );
    expect(scoreArea("seo", findings).score).toBe(0);
  });

  it("ignores not-checked findings in the score but counts them", () => {
    const result = scoreArea("seo", [
      makeFinding({ status: "passed" }),
      makeFinding({ status: "not-checked", severity: "critical" }),
    ]);
    expect(result.score).toBe(100);
    expect(result.notChecked).toBe(1);
  });

  it("has no score when nothing in the area could be verified", () => {
    expect(scoreArea("seo", [makeFinding({ status: "not-checked" })]).score).toBeNull();
    expect(scoreArea("seo", []).score).toBeNull();
  });

  describe("an area with an anchor check", () => {
    const area = "frontend-errors";
    const side = [
      makeFinding({ area, id: "frontend-errors/duplicate-ids", status: "passed" }),
      makeFinding({ area, id: "frontend-errors/exposed-secret-key", severity: "critical" }),
    ];
    const anchor = (status: "failed" | "passed" | "not-checked") =>
      makeFinding({ area, id: "frontend-errors/console-errors", severity: "medium", status });

    it("has no score while the anchor was not checked, but counts the other findings", () => {
      expect(scoreArea(area, [...side, anchor("not-checked")])).toEqual({
        area,
        score: null,
        failed: 1,
        passed: 1,
        notChecked: 1,
      });
      expect(scoreArea(area, side).score).toBeNull();
    });

    it("is graded as usual once the anchor was checked", () => {
      expect(scoreArea(area, [...side, anchor("passed")]).score).toBe(60);
      expect(scoreArea(area, [...side, anchor("failed")]).score).toBe(50);
    });
  });

  it("only looks at findings of its own area", () => {
    const result = scoreArea("links", [makeFinding({ area: "seo", severity: "critical" })]);
    expect(result).toEqual({ area: "links", score: null, failed: 0, passed: 0, notChecked: 0 });
  });
});
