import { buildReport, type Finding } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { areaCounts } from "./counts.js";

const finding = (overrides: Partial<Finding>): Finding => ({
  id: "security/example",
  area: "security",
  severity: "medium",
  status: "failed",
  title: "Example",
  evidence: "evidence",
  whyItMatters: "why",
  howToFix: "fix",
  ...overrides,
});

const counts = (findings: Finding[]) =>
  areaCounts(
    buildReport({
      targetUrl: "https://x.test/",
      startedAt: new Date(0),
      finishedAt: new Date(0),
      findings,
    }),
  );

describe("areaCounts", () => {
  it("puts info findings in their own column, never in problems or ok", () => {
    const [security] = counts([
      finding({}),
      finding({ status: "passed", severity: "high" }),
      finding({ status: "passed", severity: "info" }),
      finding({ status: "failed", severity: "info" }),
      finding({ status: "not-checked", severity: "info" }),
    ]);
    expect(security).toMatchObject({
      area: "security",
      failed: 1,
      passed: 1,
      notChecked: 1,
      info: 2,
    });
  });

  it("leaves out areas with no findings and keeps an info-only area without a score", () => {
    const result = counts([finding({ area: "tech-stack", status: "passed", severity: "info" })]);
    expect(result).toEqual([
      { area: "tech-stack", score: null, failed: 0, passed: 0, notChecked: 0, info: 1 },
    ]);
  });
});
