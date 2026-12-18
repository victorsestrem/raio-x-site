import { describe, expect, it } from "vitest";

import { buildReport } from "./report.js";
import { reportJsonSchema, reportSchema } from "./report-schema.js";
import { makeFinding } from "./test-helpers.js";

const report = buildReport({
  targetUrl: "https://example.com/",
  pagesAnalyzed: ["https://example.com/"],
  startedAt: new Date("2026-12-18T12:00:00.000Z"),
  finishedAt: new Date("2026-12-18T12:00:03.000Z"),
  findings: [makeFinding(), makeFinding({ id: "seo/other", status: "not-checked" })],
});

describe("reportSchema", () => {
  it("accepts what buildReport produces, after a JSON round trip", () => {
    expect(reportSchema.safeParse(JSON.parse(JSON.stringify(report))).success).toBe(true);
  });

  it("rejects a report from another schema version or with a bad finding id", () => {
    expect(reportSchema.safeParse({ ...report, schemaVersion: 2 }).success).toBe(false);
    const badId = { ...report, findings: [{ ...report.findings[0], id: "Not An Id" }] };
    expect(reportSchema.safeParse(badId).success).toBe(false);
  });

  it("matches the committed report.schema.json (regenerate with vitest -u)", async () => {
    await expect(`${JSON.stringify(reportJsonSchema(), null, 2)}\n`).toMatchFileSnapshot(
      "../report.schema.json",
    );
  });
});
