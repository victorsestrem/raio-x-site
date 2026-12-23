import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createPlaywrightBrowser } from "@raio-x-site/adapters/node";
import { err, ok, parseTargetUrl, type BrowserPage, type Ports } from "@raio-x-site/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { EXIT_OK, printsFolder, run, type CliDeps, type CliIo } from "./main.js";
import { createNodePorts } from "./node-ports.js";
import { startFixtureServer, type FixtureServer } from "./test-helpers.js";

const HTML = { "content-type": "text/html; charset=utf-8" };

const START_PAGE = `<!doctype html>
<html lang="pt-BR"><head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Floricultura Jardim — flores e cestas em Curitiba</title>
<meta name="description" content="Buquês, cestas e arranjos entregues no mesmo dia em Curitiba. Encomendas pelo site ou pelo WhatsApp.">
</head><body style="margin:0;font-size:18px">
<h1>Flores para hoje</h1>
<div id="oferta">Oferta</div><div id="oferta">Repetida</div>
<!-- versão 2 do tema -->
<div style="width:900px;height:20px">faixa larga demais</div>
<script>console.error("falha ao carregar o carrinho");</script>
</body></html>`;

/** What most sites with Google Fonts have, plus the other hints a page may give. */
const hinted = (script = "") => `<!doctype html>
<html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Padaria com fontes de fora</title>
<link rel="preconnect" href="https://fonts.googleapis.test">
<link rel="preconnect" href="https://fonts.gstatic.test" crossorigin>
<link rel="dns-prefetch" href="https://cdn.test">
<link rel="prefetch" href="/depois.js">
</head><body><h1>Pão</h1>${script}</body></html>`;

/**
 * A shop that measures ads before anyone accepts, with a notice that only lets one accept. The fixture
 * server answers for facebook.com: no test talks to the real one.
 */
const SHOP = `<!doctype html>
<html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Loja da Ana — roupas e entregas em Curitiba</title>
</head><body style="font-size:18px">
<h1>Loja da Ana</h1><img src="/vestido.png"><p style="color:#bbb;background:#fff">Só hoje</p>
<p>Ligue (41) 3333-4444</p>
<div id="cookie-banner" style="position:fixed;bottom:0;left:0;right:0;background:#eee;padding:16px">
Usamos cookies para melhorar a sua experiência. <button style="padding:12px">Aceitar todos</button></div>
<script>
document.cookie = "_fbp=valor-que-ninguem-pode-ver; path=/";
new Image().src = "https://www.facebook.com/tr?id=1&ev=PageView";
</script></body></html>`;

let server: FixtureServer;
let cwd: string;

beforeAll(async () => {
  server = await startFixtureServer({
    "https://jardim.test/": { headers: HTML, body: START_PAGE },
    "https://jardim.test/robots.txt": { headers: { "content-type": "text/plain" }, body: "" },
    "https://loja.test/": { headers: HTML, body: SHOP },
    "https://www.facebook.com/tr?id=1&ev=PageView": {
      headers: { "content-type": "image/gif" },
      body: "",
    },
    "https://fontes.test/": { headers: HTML, body: hinted() },
    "https://fontes.test/depois.js": { body: "" },
    "https://fontes-erro.test/": {
      headers: HTML,
      body: hinted("<script>funcaoQueNaoExiste()</script>"),
    },
    "https://fontes-erro.test/depois.js": { body: "" },
  });
  cwd = await mkdtemp(join(tmpdir(), "raio-x-full-"));
});

afterAll(async () => {
  await server.close();
  await rm(cwd, { recursive: true, force: true });
});

const fixturePorts = (io: CliIo): Ports =>
  createNodePorts({
    version: "test",
    stderr: io.stderr,
    fetch: server.fetch,
    dns: {
      resolveTxt: () => Promise.resolve(ok([])),
      resolveMx: () => Promise.resolve(ok([])),
      resolveAddresses: () => Promise.resolve(ok([])),
    },
    tls: {
      inspect: () => Promise.resolve(err({ kind: "unavailable", message: "sem TLS no teste" })),
    },
    clock: { now: () => new Date("2026-12-20T12:00:00.000Z") },
    minIntervalMs: 0,
    allowPrivateForTesting: true,
  });

const cli = async (argv: string[], deps: CliDeps = {}) => {
  let stdout = "";
  let stderr = "";
  const io: CliIo = {
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
  };
  const code = await run(argv, io, { createPorts: fixturePorts, cwd, env: {}, ...deps });
  return { code, stdout, stderr };
};

/** The real Playwright browser, answering from the fixture server instead of the network. */
const fixtureBrowser = () =>
  createPlaywrightBrowser({
    guard: { assertPublic: () => Promise.resolve(ok(undefined)) },
    userAgentSuffix: "RaioXSite/test",
    settleMs: 200,
    visitIntervalMs: 0,
    fetchForTesting: server.fetch,
  });

/** Runs the end-to-end browser test only where Chromium is installed. */
const chromiumInstalled = await (async () => {
  const probe = await createPlaywrightBrowser({
    guard: { assertPublic: () => Promise.resolve(ok(undefined)) },
    userAgentSuffix: "RaioXSite/test",
  });
  if (!probe.ok) return false;
  await probe.value.close();
  return true;
})();

describe("raio-x-site --full — without a browser", () => {
  it("leaves the browser areas as not checked, telling to run with --full, without --full", async () => {
    let asked = false;
    const { code, stdout } = await cli(["jardim.test", "--max-pages", "1"], {
      createBrowser: () => {
        asked = true;
        return Promise.resolve(err({ kind: "unavailable", message: "nunca" }));
      },
    });
    expect(code).toBe(EXIT_OK);
    expect(asked).toBe(false);
    expect(stdout).toMatch(
      /- \d+ itens: .*Precisa de um navegador de verdade: rode o Raio-X com --full/s,
    );
    expect(stdout).not.toContain("prints salvos");
  });

  it("says why when the browser was asked for but could not start, and is not an error", async () => {
    const { code, stdout } = await cli(["jardim.test", "--max-pages", "1", "--json", "--full"], {
      createBrowser: () =>
        Promise.resolve(err({ kind: "unavailable", message: "o Playwright não está instalado" })),
    });
    expect(code).toBe(EXIT_OK);
    const report = JSON.parse(stdout) as {
      findings: { area: string; status: string; evidence: string }[];
      screenshots: unknown[];
    };
    const mobile = report.findings.filter((f) => f.area === "mobile-ui");
    expect(mobile.length).toBeGreaterThan(0);
    for (const f of mobile) {
      expect(f.status).toBe("not-checked");
      expect(f.evidence).toContain("o Playwright não está instalado");
    }
    expect(report.screenshots).toEqual([]);
  });

  it("closes the browser even when the analysis fails", async () => {
    let closed = 0;
    const browser: BrowserPage = {
      visit: () => Promise.resolve(err({ kind: "unavailable", message: "x" })),
      close: () => {
        closed += 1;
        return Promise.resolve();
      },
    };
    const { code } = await cli(["fora-do-ar.test", "--full"], {
      createPorts: (io) =>
        createNodePorts({
          version: "test",
          stderr: io.stderr,
          fetch: () => Promise.reject(new TypeError("fetch failed")),
          allowPrivateForTesting: true,
        }),
      createBrowser: () => Promise.resolve(ok(browser)),
    });
    expect(code).toBe(2);
    expect(closed).toBe(1);
  });
});

describe("printsFolder", () => {
  const parsed = parseTargetUrl("https://Loja.Exemplo.test/");
  if (!parsed.ok) throw new Error("fixture address must parse");
  const target = parsed.value;

  it("puts prints next to the report file, referenced from its folder", () => {
    expect(printsFolder(target, "saida/relatorio.md", "/base")).toEqual({
      directory: "/base/saida/prints",
      referenceBase: "/base/saida",
    });
  });

  it("puts prints in a folder named after the site when the report goes to the terminal", () => {
    expect(printsFolder(target, null, "/base")).toEqual({
      directory: "/base/raio-x-loja.exemplo.test/prints",
      referenceBase: "/base",
    });
  });
});

describe.runIf(chromiumInstalled)("raio-x-site --full — with a real browser", () => {
  it("opens the start page in six sizes, saves the prints and reports mobile and front-end findings", async () => {
    const { code, stdout, stderr } = await cli(
      ["jardim.test", "--max-pages", "1", "--full", "--md", "--out", "relatorio/relatorio.md"],
      { createBrowser: fixtureBrowser, writeFile: () => undefined },
    );
    expect(stderr).toBe("");
    expect(code).toBe(EXIT_OK);
    expect(stdout).toContain("Relatório salvo em relatorio/relatorio.md");
    expect(stdout).toContain("6 prints salvos em relatorio/prints");

    const files = (await readdir(join(cwd, "relatorio", "prints"))).sort();
    expect(files).toHaveLength(6);
    expect(files).toContain("01-inicio-celular-em-pe-390x844.png");
    const png = await readFile(join(cwd, "relatorio", "prints", files[0] ?? ""));
    expect([...png.subarray(1, 4)].map((b) => String.fromCharCode(b)).join("")).toBe("PNG");
  }, 120_000);

  it("finds the horizontal scroll, the console error and the duplicate id in the Markdown", async () => {
    let markdown = "";
    const { code } = await cli(
      ["jardim.test", "--max-pages", "1", "--full", "--md", "--out", "md/relatorio.md"],
      {
        createBrowser: fixtureBrowser,
        writeFile: (_path, content) => {
          markdown = content;
        },
      },
    );
    expect(code).toBe(EXIT_OK);
    expect(markdown).toContain("## Celular");
    expect(markdown).toContain("## Erros do front");
    expect(markdown).toContain('<img src="prints/01-inicio-celular-em-pe-390x844.png"');
    expect(markdown).toContain("falha ao carregar o carrinho");
    expect(markdown).toContain("oferta");
    expect(markdown).toContain("A página é mais larga que a tela do celular ou do tablet");
    expect(markdown).toContain("O mesmo id aparece mais de uma vez na página");
  }, 120_000);

  it("audits accessibility, privacy and sales, and never shows the value of a cookie", async () => {
    const { code, stdout } = await cli(["loja.test", "--max-pages", "1", "--full", "--json"], {
      createBrowser: fixtureBrowser,
    });
    expect(code).toBe(EXIT_OK);
    const report = JSON.parse(stdout) as {
      findings: { id: string; status: string; severity: string; evidence: string }[];
      areas: { area: string; score: number | null }[];
    };
    const failed = new Map(
      report.findings.filter((f) => f.status === "failed").map((f) => [f.id, f]),
    );
    for (const id of [
      "accessibility/image-alt",
      "accessibility/contrast",
      "accessibility/page-language",
      "privacy/notice-reject",
      "privacy/policy-link",
      "sales/phone-not-clickable",
    ])
      expect([...failed.keys()]).toContain(id);
    const trackers = failed.get("privacy/ad-trackers-before-consent");
    expect(trackers?.severity).toBe("high");
    expect(trackers?.evidence).toContain("Meta Pixel: envio para www.facebook.com, cookie _fbp");
    expect(stdout).toContain("_fbp (loja.test)");
    expect(stdout).not.toContain("valor-que-ninguem-pode-ver");
    for (const area of ["accessibility", "privacy", "sales"])
      expect(report.areas.find((a) => a.area === area)?.score).toEqual(expect.any(Number));
  }, 120_000);

  it.each([
    ["fontes.test", "passed"],
    ["fontes-erro.test", "failed"],
  ])(
    "does not blame the site for the connections we refuse, in both engines: %s",
    async (host, status) => {
      const { code, stdout } = await cli([host, "--max-pages", "1", "--full", "--json"], {
        createBrowser: fixtureBrowser,
      });
      expect(code).toBe(EXIT_OK);
      const report = JSON.parse(stdout) as {
        findings: { id: string; status: string; evidence: string }[];
        screenshots: { engine: string; engineNote: string | null }[];
      };
      const finding = report.findings.find((f) => f.id === "frontend-errors/console-errors");
      expect(finding?.status).toBe(status);
      expect(finding?.evidence.includes("funcaoQueNaoExiste")).toBe(status === "failed");
      expect(finding?.evidence).not.toContain("preconnect");
      expect(report.screenshots).toHaveLength(6);
      // Without WebKit (CI), every size is printed by Chromium and says so.
      const phones = report.screenshots.filter((s) => s.engine === "webkit" || s.engineNote);
      expect(phones).toHaveLength(2);
    },
    60_000,
  );
});
