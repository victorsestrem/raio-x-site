import { readFileSync } from "node:fs";

import type { AccessibilityAudit, BrowserPage, BrowserVisit } from "@raio-x-site/core";
import type { Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { auditAccessibility, AXE_VERSION, loadAxeSource } from "./accessibility-audit.js";
import { browserOn, installedEngines, openOn } from "./test-helpers.js";

const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`;

const GOOD = `<!doctype html><html lang="pt-BR"><head>${head}<title>Padaria</title></head>
<body><main><h1>Pães</h1><img src="data:," alt="Pão quente"><p style="padding:24px"><a href="/sobre">Sobre a padaria</a></p>
<form><label>Nome <input name="nome"></label><button>Enviar</button></form></main></body></html>`;

const BAD = `<!doctype html><html><head><meta name="viewport" content="width=device-width, user-scalable=no"></head>
<body><main><h1>Pães</h1><p style="color:#bbb;background:#fff">Texto fraco demais</p>
<img src="data:,"><img src="data:,"><img src="data:,"><img src="data:,"><img src="data:,">
<a href="/vazio"></a><input name="nome"><button></button></main></body></html>`;

/** Nothing may run or load, not even inline: only what the browser driver evaluates. */
const STRICT_CSP = {
  "content-security-policy": "default-src 'none'; require-trusted-types-for 'script'",
};

const SITE = {
  "https://boa.test/": { body: GOOD },
  "https://ruim.test/": { body: BAD },
  "https://fechada.test/": { body: BAD, headers: STRICT_CSP },
};

const engines = await installedEngines();

const audited = (audit: AccessibilityAudit | null) => {
  if (audit?.kind !== "audited") throw new Error(JSON.stringify(audit));
  return audit;
};

describe.each(engines)("the accessibility audit in a real browser — %s", (engine) => {
  let browser: BrowserPage;

  const open = (url: string, auditAccessibility = true, on = browser) =>
    openOn(on, engine, url, { auditAccessibility });

  beforeAll(async () => {
    browser = await browserOn(SITE);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
  });

  it("finds nothing wrong on a well made page", async () => {
    const audit = audited((await open("https://boa.test/")).accessibility);
    expect(audit.engine).toBe(`axe-core ${AXE_VERSION}`);
    expect(audit.violations).toEqual([]);
  }, 30_000);

  it.each(["https://ruim.test/", "https://fechada.test/"])(
    "finds the problems of a badly made page, whatever its CSP says: %s",
    async (url) => {
      const audit = audited((await open(url)).accessibility);
      const found = new Map(audit.violations.map((rule) => [rule.ruleId, rule]));
      expect([...found.keys()]).toEqual(
        expect.arrayContaining([
          "image-alt",
          "label",
          "button-name",
          "link-name",
          "html-has-lang",
          "document-title",
          "meta-viewport",
        ]),
      );
      expect(found.get("image-alt")).toMatchObject({ impact: "critical", count: 5 });
      expect(found.get("image-alt")?.targets).toHaveLength(3);
    },
    30_000,
  );

  it("measures the contrast, which needs a real layout", async () => {
    const audit = audited((await open("https://ruim.test/")).accessibility);
    expect(audit.violations.find((rule) => rule.ruleId === "color-contrast")?.targets).toEqual([
      "p",
    ]);
  }, 30_000);

  it("changes nothing else the visit reports", async () => {
    const seen = ({ layout, console, requests, finalUrl }: BrowserVisit) => ({
      layout,
      console,
      requests,
      finalUrl,
    });
    const plain = await open("https://fechada.test/", false);
    expect(plain.accessibility).toBeNull();
    expect(seen(await open("https://fechada.test/"))).toEqual(seen(plain));
  }, 30_000);

  it("keeps the visit when axe-core is missing or breaks", async () => {
    const without = await browserOn(SITE, {
      loadAxe: () => Promise.reject(new Error("Cannot find package 'axe-core'")),
    });
    const broken = await browserOn(SITE, {
      loadAxe: () => Promise.resolve("throw new Error('axe quebrou')"),
    });
    try {
      const missing = await open("https://boa.test/", true, without);
      expect(missing.layout.viewportWidth).toBe(390);
      expect(missing.accessibility).toEqual({
        kind: "failed",
        reason: `o axe-core não está instalado: rode npm install axe-core@${AXE_VERSION}`,
      });
      expect((await open("https://boa.test/", true, broken)).accessibility).toEqual({
        kind: "failed",
        reason: "as regras não rodaram nesta página",
      });
    } finally {
      await without.close();
      await broken.close();
    }
  }, 60_000);
});

describe("auditAccessibility against a page that does not cooperate", () => {
  const audit = (evaluate: () => Promise<unknown>, timeoutMs = 1000) =>
    auditAccessibility({ evaluate } as unknown as Page, () => Promise.resolve(""), timeoutMs);
  const rule = { ruleId: "image-alt", impact: "critical", count: 1, targets: ["img"] };

  it("gives up after the deadline, or without starting when there is no time left", async () => {
    const never = () => new Promise<never>(() => undefined);
    expect(await audit(never, 20)).toMatchObject({
      reason: expect.stringContaining("não terminaram") as string,
    });
    expect(await audit(never, 0)).toMatchObject({
      reason: expect.stringContaining("não sobrou tempo") as string,
    });
  });

  it.each([
    ["nothing", undefined],
    ["a rule id with markup", { violations: [{ ...rule, ruleId: "<b>" }], needsReview: [] }],
    ["an impossible count", { violations: [{ ...rule, count: -1 }], needsReview: [] }],
  ])("refuses %s", async (_case, raw) => {
    expect(await audit(() => Promise.resolve(raw))).toEqual({
      kind: "failed",
      reason: "a página devolveu um resultado que não faz sentido",
    });
  });

  it("cuts what is too long", async () => {
    const long = { ...rule, targets: Array.from({ length: 9 }, () => "a".repeat(500)) };
    const result = audited(
      await audit(() =>
        Promise.resolve({ violations: Array.from({ length: 99 }, () => long), needsReview: [] }),
      ),
    );
    expect(result.violations).toHaveLength(60);
    expect(result.violations[0]?.targets.map((text) => text.length)).toEqual([120, 120, 120]);
  });
});

describe("axe-core", () => {
  it("is the version of package.json", async () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
    ) as { optionalDependencies: Record<string, string> };
    expect(manifest.optionalDependencies["axe-core"]).toBe(AXE_VERSION);
    expect(await loadAxeSource()).toContain(`axe.version = '${AXE_VERSION}'`);
  });
});
