import {
  overallScoreOf,
  runChecks,
  scoreArea,
  type Finding,
  type PageSpeedResult,
  type PageSpeedRun,
  type PageSpeedStrategy,
  type Ports,
  type SiteSnapshot,
} from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { site } from "../test-helpers.js";
import { PERFORMANCE_CHECKS } from "./index.js";
import { NEEDS_KEY } from "./shared.js";

const result = (
  strategy: PageSpeedStrategy,
  overrides: Partial<PageSpeedResult> = {},
): PageSpeedResult => ({
  strategy,
  finalUrl: "https://example.com/",
  lighthouseVersion: "13.0.1",
  lab: { score: 96, lcpMs: 1200, cls: 0.01, totalBytes: 700_000 },
  audits: [
    { topic: "page-weight", auditId: "total-byte-weight", score: 1, displayValue: null },
    { topic: "images", auditId: "image-delivery-insight", score: 1, displayValue: null },
    { topic: "fonts", auditId: "font-display-insight", score: 1, displayValue: null },
    { topic: "unused-javascript", auditId: "unused-javascript", score: 1, displayValue: null },
    { topic: "unused-css", auditId: "unused-css-rules", score: 1, displayValue: null },
    { topic: "compression", auditId: "document-latency-insight", score: 1, displayValue: null },
    { topic: "cache", auditId: "use-cache-insight", score: 1, displayValue: null },
  ],
  field: {
    scope: "page",
    overall: "fast",
    lcp: { percentileMs: 1800, category: "fast" },
    inp: { percentileMs: 120, category: "fast" },
    cls: { percentileMs: null, category: "fast" },
  },
  ...overrides,
});

const SLOW: Partial<PageSpeedResult> = {
  lab: { score: 31, lcpMs: 6400, cls: 0.31, totalBytes: 5_200_000 },
  audits: [
    { topic: "page-weight", auditId: "total-byte-weight", score: 0.2, displayValue: "5.078 KiB" },
    {
      topic: "images",
      auditId: "image-delivery-insight",
      score: 0,
      displayValue: "Economia estimada de 2.100 KiB",
    },
    { topic: "fonts", auditId: "font-display-insight", score: 0, displayValue: null },
    { topic: "unused-javascript", auditId: "unused-javascript", score: 0.5, displayValue: null },
    { topic: "compression", auditId: "document-latency-insight", score: 0, displayValue: null },
    { topic: "cache", auditId: "use-cache-insight", score: 0.5, displayValue: null },
  ],
  field: {
    scope: "origin",
    overall: "slow",
    lcp: { percentileMs: 4900, category: "slow" },
    inp: { percentileMs: 380, category: "average" },
    cls: { percentileMs: null, category: "slow" },
  },
};

const run = (strategy: PageSpeedStrategy, r: PageSpeedResult | null, error: string | null = null) =>
  ({ strategy, result: r, error }) satisfies PageSpeedRun;

const withRuns = (...runs: PageSpeedRun[]): SiteSnapshot =>
  site({ performance: { url: "https://example.com/", runs } });

const quiet = (): void => undefined;
const offline = (): never => {
  throw new Error("offline");
};
/** The speed checks read the snapshot only: these ports must never be used. */
const PORTS: Ports = {
  http: { request: offline },
  dns: { resolveTxt: offline, resolveMx: offline, resolveAddresses: offline },
  clock: { now: () => new Date("2026-12-21T12:00:00.000Z") },
  logger: { debug: quiet, info: quiet, warn: quiet, error: quiet },
};

const findingsOf = (snapshot: SiteSnapshot): Promise<readonly Finding[]> =>
  runChecks(PERFORMANCE_CHECKS, snapshot, PORTS);

const byId = (findings: readonly Finding[], id: string): Finding => {
  const found = findings.find((f) => f.id === `performance/${id}`);
  if (found === undefined) throw new Error(`no finding ${id}`);
  return found;
};

describe("Velocidade", () => {
  it("without a key, the whole area is not checked, with one line on how to get one", async () => {
    const findings = await findingsOf(site());
    expect(findings).toHaveLength(10);
    expect(findings.every((f) => f.status === "not-checked" && f.evidence === NEEDS_KEY)).toBe(
      true,
    );
    expect(NEEDS_KEY).not.toContain("\n");
    expect(scoreArea("performance", findings).score).toBeNull();
  });

  it("does not change the overall score when it has no score", async () => {
    const seo = { area: "seo" as const, score: 70, failed: 1, passed: 3, notChecked: 0 };
    const speed = scoreArea("performance", await findingsOf(site()));
    expect(overallScoreOf([seo, speed])).toBe(70);
  });

  it("a fast site passes everything and scores 100", async () => {
    const findings = await findingsOf(
      withRuns(run("mobile", result("mobile")), run("desktop", result("desktop"))),
    );
    expect(findings.every((f) => f.status === "passed")).toBe(true);
    expect(scoreArea("performance", findings).score).toBe(100);
    expect(byId(findings, "lab-score").evidence).toContain("Celular: 96/100 · Computador: 96/100");
    expect(byId(findings, "field-data").evidence).toBe(
      "Dados reais de visitantes no celular, últimos 28 dias: LCP 1,8 s (bom) · INP 120 ms (bom) · CLS (bom). Geral: bom.",
    );
  });

  it("a slow site fails in the lab and with real visitors, and nothing is critical", async () => {
    const findings = await findingsOf(
      withRuns(run("mobile", result("mobile", SLOW)), run("desktop", result("desktop"))),
    );
    expect(byId(findings, "lab-score")).toMatchObject({ status: "failed", severity: "high" });
    expect(byId(findings, "lab-score").evidence).toMatch(
      /^Celular: 31\/100 · Computador: 96\/100\. Medição de laboratório/,
    );
    expect(byId(findings, "lab-core-web-vitals")).toMatchObject({
      status: "failed",
      severity: "medium",
      evidence: "No celular, em laboratório: LCP 6,4 s (ruim) · CLS 0,31 (ruim).",
    });
    expect(byId(findings, "images")).toMatchObject({
      status: "failed",
      severity: "medium",
      evidence:
        "No celular: Economia estimada de 2.100 KiB (auditoria image-delivery-insight do Lighthouse).",
    });
    expect(byId(findings, "page-weight").evidence).toContain("5,2 MB no total");
    expect(byId(findings, "fonts").evidence).toContain("o Google aponta economia aqui");
    expect(byId(findings, "field-data")).toMatchObject({ status: "failed", severity: "medium" });
    expect(byId(findings, "field-data").evidence).toContain(
      "(do site inteiro: esta página sozinha tem poucas visitas)",
    );
    expect(findings.some((f) => f.severity === "critical")).toBe(false);
    expect(scoreArea("performance", findings).score).toBe(
      100 - 20 - 10 - 4 - 10 - 4 - 4 - 10 - 4 - 10,
    );
  });

  it("rates a score between 50 and 89, and fair vitals, one step lower", async () => {
    const fair = result("mobile", {
      lab: { score: 72, lcpMs: 3100, cls: 0.05, totalBytes: null },
      field: {
        scope: "page",
        overall: "average",
        lcp: { percentileMs: 3000, category: "average" },
        inp: null,
        cls: null,
      },
    });
    const findings = await findingsOf(
      withRuns(run("mobile", fair), run("desktop", result("desktop"))),
    );
    expect(byId(findings, "lab-score").severity).toBe("medium");
    expect(byId(findings, "lab-core-web-vitals")).toMatchObject({
      severity: "low",
      status: "failed",
    });
    expect(byId(findings, "field-data")).toMatchObject({ severity: "low", status: "failed" });
    expect(byId(findings, "page-weight").evidence).toContain("(auditoria total-byte-weight");
  });

  it("without real visitors' data, says why and does not grade it", async () => {
    const findings = await findingsOf(
      withRuns(
        run("mobile", result("mobile", { field: null })),
        run("desktop", result("desktop", { field: null })),
      ),
    );
    const field = byId(findings, "field-data");
    expect(field.status).toBe("not-checked");
    expect(field.evidence).toContain("não conta na nota");
    expect(scoreArea("performance", findings).score).toBe(100);
  });

  it("works out an overall rating from the metrics when Google gives none", async () => {
    const r = result("mobile", {
      field: {
        scope: "page",
        overall: null,
        lcp: { percentileMs: 2000, category: "fast" },
        inp: { percentileMs: 600, category: "slow" },
        cls: null,
      },
    });
    const findings = await findingsOf(withRuns(run("mobile", r)));
    expect(byId(findings, "field-data").severity).toBe("medium");
  });

  it("when only the phone answered, grades it and says the computer was not checked", async () => {
    const findings = await findingsOf(
      withRuns(
        run("mobile", result("mobile")),
        run("desktop", null, "o PageSpeed não respondeu em 60 s"),
      ),
    );
    expect(byId(findings, "lab-score")).toMatchObject({ status: "passed" });
    expect(byId(findings, "lab-score").evidence).toContain(
      "Celular: 96/100 · Computador: não conferido (o PageSpeed não respondeu em 60 s)",
    );
    expect(scoreArea("performance", findings).score).toBe(100);
  });

  it("when only the computer answered, reads the computer run", async () => {
    const findings = await findingsOf(
      withRuns(
        run("mobile", null, "o Google não conseguiu medir a página (NO_FCP)"),
        run("desktop", result("desktop", SLOW)),
      ),
    );
    expect(byId(findings, "lab-core-web-vitals").evidence).toMatch(
      /^No computador, em laboratório/,
    );
    expect(byId(findings, "field-data").evidence).toContain("no computador");
    expect(byId(findings, "lab-score").evidence).toContain("Celular: não conferido");
  });

  it("with no answer at all (quota), the whole area is not checked, with the reason", async () => {
    const findings = await findingsOf(
      withRuns(
        run("mobile", null, "o limite de pedidos do PageSpeed acabou (429)"),
        run("desktop", null, "não pedido, porque o limite de pedidos do PageSpeed acabou (429)"),
      ),
    );
    expect(findings.every((f) => f.status === "not-checked")).toBe(true);
    expect(byId(findings, "lab-score").evidence).toContain("(429)");
    expect(scoreArea("performance", findings).score).toBeNull();
  });

  it("leaves out what the answer did not carry", async () => {
    const bare = result("mobile", {
      lab: { score: 95, lcpMs: null, cls: null, totalBytes: null },
      audits: [],
    });
    const findings = await findingsOf(withRuns(run("mobile", bare)));
    expect(byId(findings, "lab-core-web-vitals").status).toBe("not-checked");
    expect(byId(findings, "cache").evidence).toBe("O PageSpeed não avaliou isto nesta rodada.");
    expect(byId(findings, "lab-score").evidence).toContain("Celular: 95/100");
  });

  it("never passes the anchor when no run carried a score", async () => {
    const noScore = result("mobile", {
      lab: { score: null, lcpMs: 1000, cls: 0, totalBytes: null },
    });
    const findings = await findingsOf(withRuns(run("mobile", noScore)));
    expect(byId(findings, "lab-score")).toMatchObject({
      status: "not-checked",
      evidence: "O PageSpeed respondeu sem a nota de velocidade.",
    });
    expect(scoreArea("performance", findings).score).toBeNull();
  });

  it.each([
    [
      { lcpMs: 1200, cls: null },
      "Conteúdo principal aparece rápido (o CLS não veio)",
      "O CLS não veio",
    ],
    [{ lcpMs: null, cls: 0.02 }, "A tela não pula ao carregar (o LCP não veio)", "O LCP não veio"],
  ])("never claims a metric that did not come: %j", async (lab, title, evidence) => {
    const partial = result("mobile", { lab: { score: 95, totalBytes: null, ...lab } });
    const finding = byId(await findingsOf(withRuns(run("mobile", partial))), "lab-core-web-vitals");
    expect(finding).toMatchObject({ status: "passed", title });
    expect(finding.evidence).toContain(evidence);
  });
});
