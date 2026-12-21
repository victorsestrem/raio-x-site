import { describe, expect, it } from "vitest";

import { AREAS } from "./area.js";
import { buildReport } from "./report.js";
import { makeFinding } from "./test-helpers.js";

const startedAt = new Date("2026-12-18T12:00:00.000Z");
const finishedAt = new Date("2026-12-18T12:00:42.500Z");
const base = { targetUrl: "https://example.com/", startedAt, finishedAt };

describe("buildReport", () => {
  it("lists every area in canonical order", () => {
    const report = buildReport({ ...base, findings: [] });
    expect(report.areas.map((a) => a.area)).toEqual([...AREAS]);
  });

  it("carries the schema version and the pages that were read", () => {
    expect(buildReport({ ...base, findings: [] })).toMatchObject({
      schemaVersion: 1,
      pagesAnalyzed: [],
    });
    const pages = ["https://example.com/", "https://example.com/sobre"];
    expect(buildReport({ ...base, pagesAnalyzed: pages, findings: [] }).pagesAnalyzed).toEqual(
      pages,
    );
  });

  it("masks known API keys in every address and evidence it carries", () => {
    // Obviously fake, assembled at run time so no secret scanner mistakes it for a leak.
    const key = ["AI", "za", "FAKE".repeat(8), "000"].join("");
    const url = `https://example.com/mapa?key=${key}`;
    const report = buildReport({
      ...base,
      targetUrl: url,
      pagesAnalyzed: [url],
      findings: [makeFinding({ evidence: `em ${url}` })],
      screenshots: [
        {
          pageUrl: url,
          viewport: "laptop",
          width: 1366,
          height: 768,
          engine: "chromium",
          engineNote: null,
          path: "prints/01-inicio-notebook-1366x768.png",
        },
      ],
    });
    expect(JSON.stringify(report)).not.toContain(key);
    expect(report.pagesAnalyzed).toEqual(["https://example.com/mapa?key=AIza…00"]);
    expect(report.targetUrl).toBe("https://example.com/mapa?key=AIza…00");
    expect(report.screenshots[0]?.pageUrl).toBe("https://example.com/mapa?key=AIza…00");
  });

  it("records timing as ISO strings and duration in ms", () => {
    const report = buildReport({ ...base, findings: [] });
    expect(report.startedAt).toBe("2026-12-18T12:00:00.000Z");
    expect(report.finishedAt).toBe("2026-12-18T12:00:42.500Z");
    expect(report.durationMs).toBe(42_500);
  });

  it("averages only the areas that have a score", () => {
    const report = buildReport({
      ...base,
      findings: [
        makeFinding({ area: "seo", severity: "critical" }), // seo: 60
        makeFinding({ area: "security", status: "passed" }), // security: 100
        makeFinding({ area: "links", status: "not-checked" }), // links: null
      ],
    });
    expect(report.overallScore).toBe(80);
  });

  it("leaves an area whose anchor was not checked out of the average", () => {
    const area = "frontend-errors";
    const findings = [
      makeFinding({ area: "seo", severity: "critical" }), // 60
      makeFinding({ area, id: "frontend-errors/duplicate-ids", status: "passed" }),
    ];
    const anchor = makeFinding({ area, id: "frontend-errors/console-errors", status: "passed" });
    expect(buildReport({ ...base, findings }).overallScore).toBe(60);
    expect(buildReport({ ...base, findings: [...findings, anchor] }).overallScore).toBe(80);
  });

  it("grades sales on its own, out of the average", () => {
    const sales = makeFinding({ area: "sales", id: "sales/address", severity: "low" }); // 96
    const seo = makeFinding({ area: "seo", severity: "critical" }); // 60
    const both = buildReport({ ...base, findings: [seo, sales] });
    expect(both.overallScore).toBe(60);
    expect(both.areas.find(({ area }) => area === "sales")?.score).toBe(96);
    expect(buildReport({ ...base, findings: [sales] }).overallScore).toBeNull();
  });

  it("rounds the overall score", () => {
    const report = buildReport({
      ...base,
      findings: [
        makeFinding({ area: "seo", severity: "low" }), // 96
        makeFinding({ area: "security", severity: "low" }), // 96
        makeFinding({ area: "links", severity: "high" }), // 80
      ],
    });
    expect(report.overallScore).toBe(91); // 90.67
  });

  it("has no overall score when no area could be verified", () => {
    const report = buildReport({ ...base, findings: [makeFinding({ status: "not-checked" })] });
    expect(report.overallScore).toBeNull();
  });

  it("sorts findings: failed first, then by severity, then by id", () => {
    const report = buildReport({
      ...base,
      findings: [
        makeFinding({ id: "seo/b", status: "passed", severity: "critical" }),
        makeFinding({ id: "seo/z", severity: "low" }),
        makeFinding({ id: "seo/skip", status: "not-checked", severity: "info" }),
        makeFinding({ id: "seo/a", severity: "low" }),
        makeFinding({ id: "seo/c", severity: "high" }),
      ],
    });
    expect(report.findings.map((f) => f.id)).toEqual([
      "seo/c",
      "seo/a",
      "seo/z",
      "seo/b",
      "seo/skip",
    ]);
  });

  it("flags the report as partial when something was not checked", () => {
    expect(buildReport({ ...base, findings: [makeFinding()] }).partial).toBe(false);
    expect(
      buildReport({ ...base, findings: [makeFinding({ status: "not-checked" })] }).partial,
    ).toBe(true);
  });

  it("does not mutate the input findings", () => {
    const findings = [makeFinding({ id: "seo/b" }), makeFinding({ id: "seo/a" })];
    buildReport({ ...base, findings });
    expect(findings.map((f) => f.id)).toEqual(["seo/b", "seo/a"]);
  });
});
