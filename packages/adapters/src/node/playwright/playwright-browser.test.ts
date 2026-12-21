import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import type { BrowserPage, BrowserVisitRequest } from "@raio-x-site/core";
import * as playwrightCore from "playwright-core";
import type { Browser, BrowserType } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { permissiveGuard } from "../../test-helpers.js";
import {
  createPlaywrightBrowser,
  INSTALL_BROWSERS_COMMAND,
  PLAYWRIGHT_VERSION,
  type PlaywrightModule,
} from "./playwright-browser.js";

const real = playwrightCore as unknown as PlaywrightModule;

/** Runs the real-browser tests only where Chromium is installed (`npx playwright install`). */
const chromiumInstalled = await real.chromium
  .launch({ headless: true })
  .then(async (browser) => {
    await browser.close();
    return true;
  })
  .catch(() => false);

interface LocalServer {
  readonly origin: string;
  readonly hits: string[];
  close(): Promise<void>;
}

const serve = async (
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<LocalServer> => {
  const hits: string[] = [];
  const server: Server = createServer((req, res) => {
    hits.push(req.url ?? "/");
    handler(req, res);
  });
  server.on("upgrade", (req, socket) => {
    hits.push(`UPGRADE ${req.url ?? "/"}`);
    socket.destroy();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${String(port)}`,
    hits,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
};

/** Records every Browser the adapter launches, to prove they are all closed in the end. */
const recordingModule = (
  launched: Browser[],
  overrides: Partial<PlaywrightModule> = {},
): PlaywrightModule => {
  const wrap = (type: BrowserType): BrowserType =>
    ({
      launch: async (options?: Parameters<BrowserType["launch"]>[0]) => {
        const browser = await type.launch(options);
        launched.push(browser);
        return browser;
      },
    }) as BrowserType;
  return {
    chromium: wrap(overrides.chromium ?? real.chromium),
    webkit: wrap(overrides.webkit ?? real.webkit),
    devices: real.devices,
  };
};

const failingType = (message: string): BrowserType =>
  ({ launch: () => Promise.reject(new Error(message)) }) as unknown as BrowserType;

const request = (
  url: string,
  overrides: Partial<BrowserVisitRequest> = {},
): BrowserVisitRequest => ({
  url,
  viewport: { width: 390, height: 844 },
  mobile: true,
  preferredEngine: "chromium",
  timeoutMs: 15_000,
  captureScripts: true,
  auditAccessibility: false,
  ...overrides,
});

describe("createPlaywrightBrowser without a browser", () => {
  it("is unavailable, with the install command, when Playwright is not installed", async () => {
    const browser = await createPlaywrightBrowser({
      guard: permissiveGuard(),
      userAgentSuffix: "RaioXSite/test",
      load: () => Promise.reject(new Error("Cannot find package 'playwright-core'")),
    });
    expect(browser.ok).toBe(false);
    if (!browser.ok) {
      expect(browser.error.kind).toBe("unavailable");
      expect(JSON.stringify(browser.error)).toContain(`playwright-core@${PLAYWRIGHT_VERSION}`);
    }
  });

  it("is unavailable, with the install command, when Chromium is missing", async () => {
    const browser = await createPlaywrightBrowser({
      guard: permissiveGuard(),
      userAgentSuffix: "RaioXSite/test",
      load: () =>
        Promise.resolve({
          chromium: failingType("browserType.launch: Executable doesn't exist at /nowhere/chrome"),
          webkit: failingType("unused"),
          devices: {},
        }),
    });
    expect(browser.ok).toBe(false);
    if (!browser.ok) expect(JSON.stringify(browser.error)).toContain(INSTALL_BROWSERS_COMMAND);
  });

  it("says why Chromium did not start when it is something else", async () => {
    const browser = await createPlaywrightBrowser({
      guard: permissiveGuard(),
      userAgentSuffix: "RaioXSite/test",
      load: () =>
        Promise.resolve({
          chromium: failingType("spawn EACCES"),
          webkit: failingType("unused"),
          devices: {},
        }),
    });
    expect(!browser.ok && JSON.stringify(browser.error)).toContain("não abriu: spawn EACCES");
  });

  it("pins the same Playwright version as package.json", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
    ) as { optionalDependencies: Record<string, string> };
    expect(manifest.optionalDependencies["playwright-core"]).toBe(PLAYWRIGHT_VERSION);
  });
});

describe.runIf(chromiumInstalled)("createPlaywrightBrowser with Chromium", () => {
  let site: LocalServer;
  let internal: LocalServer;
  let browser: BrowserPage;
  const launched: Browser[] = [];

  beforeAll(async () => {
    // A second server on loopback stands for "something inside the network": it must never be hit.
    internal = await serve((_req, res) => {
      res.writeHead(200, { "content-type": "text/plain" }).end("internal");
    });
    const internalPort = new URL(internal.origin).port;
    site = await serve((req, res) => {
      switch (req.url ?? "/") {
        case "/":
          res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html>
<html lang="pt-BR"><head><meta name="viewport" content="width=device-width, initial-scale=1">
<script src="/app.js"></script></head>
<body style="margin:0">
  <a href="/sobre" style="display:inline-block;font-size:10px">menu</a>
  <img src="http://169.254.169.254/latest/meta-data/iam.png">
  <img src="/to-internal">
  <script src="http://localhost:${internalPort}/steal.js"></script>
  <script>
    console.error("falha ao carregar o carrinho");
    console.warn("rtc:" + typeof window.RTCPeerConnection + ",wt:" + typeof window.WebTransport);
    fetch("http://10.0.0.1/admin").catch(() => {});
    try { new WebSocket("ws://127.0.0.1:${internalPort}/"); } catch (e) {}
    setTimeout(() => { throw new Error("erro sem tratamento"); }, 10);
  </script>
  <div style="width:1200px;height:20px">largo demais</div>
</body></html>`);
          return;
        case "/app.js":
          res
            .writeHead(200, { "content-type": "text/javascript" })
            .end("window.appKey = 'public';");
          return;
        case "/to-internal":
          res.writeHead(302, { location: `http://localhost:${internalPort}/via-redirect` }).end();
          return;
        case "/to-metadata":
          res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" }).end();
          return;
        case "/untouched":
          res.writeHead(200, { "content-type": "text/html" }).end(`<!doctype html>
<title>x</title><meta name="viewport" content="width=device-width, initial-scale=1">
<script>
  for (const type of ["click", "pointerdown", "mousedown", "touchstart", "keydown", "input", "change", "submit", "focusin", "scroll"])
    addEventListener(type, () => console.error("interaction: " + type), true);
</script>
<a href="#main" style="position:absolute;width:1px;height:1px;overflow:hidden">Pular para o conteúdo</a>
<div style="position:fixed;inset:0;pointer-events:none">confete</div>
<div role="dialog" style="position:fixed;bottom:0;left:0;width:100%;height:20%">
  Usamos cookies <button style="width:100px;height:60px">Aceitar</button></div>
<form action="/sent"><input name="email" style="height:60px;width:200px"><button style="width:100px;height:60px">Enviar</button></form>
<div style="height:4000px"></div>`);
          return;
        case "/slow":
          // Never answers: the visit deadline must end it.
          return;
        default:
          res.writeHead(404).end();
      }
    });
    const created = await createPlaywrightBrowser({
      guard: permissiveGuard(),
      userAgentSuffix: "RaioXSite/test (+https://example.com)",
      settleMs: 300,
      visitIntervalMs: 0,
      allowOriginsForTesting: [site.origin],
      load: () => Promise.resolve(recordingModule(launched)),
    });
    if (!created.ok) throw new Error(JSON.stringify(created.error));
    browser = created.value;
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    await site.close();
    await internal.close();
  });

  it("opens the page, measures it, prints it and refuses every internal address", async () => {
    const visit = await browser.visit(request(`${site.origin}/`));
    if (!visit.ok) throw new Error(JSON.stringify(visit.error));
    const { value } = visit;

    expect(value.engine).toBe("chromium");
    expect(value.finalUrl).toBe(`${site.origin}/`);
    expect([...value.screenshot.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(value.layout.viewportWidth).toBe(390);
    expect(value.layout.scrollWidth).toBeGreaterThan(390);
    expect(value.layout.smallTapTargetCount).toBeGreaterThanOrEqual(1);
    expect(value.layout.smallTextCount).toBeGreaterThanOrEqual(1);

    const blocked = value.requests.filter((r) => r.outcome === "blocked").map((r) => r.url);
    expect(blocked).toEqual(
      expect.arrayContaining([
        "http://169.254.169.254/latest/meta-data/iam.png",
        expect.stringContaining("localhost"),
        "http://10.0.0.1/admin",
      ]),
    );
    expect(value.requests.find((r) => r.url.includes("169.254"))?.reason).toContain("reserved");
    const redirected = value.requests.find((r) => r.url.endsWith("/to-internal"));
    expect(redirected?.outcome).toBe("blocked");
    expect(redirected?.reason).toContain("redirects to http://localhost");
    expect(value.requests.find((r) => r.resourceType === "websocket")).toMatchObject({
      url: expect.stringMatching(/^ws:\/\/127\.0\.0\.1:/) as string,
      outcome: "blocked",
    });
    expect(internal.hits).toEqual([]);
    expect(value.console.some((c) => c.text === "rtc:undefined,wt:undefined")).toBe(true);

    expect(value.console.map((c) => c.kind)).toEqual(expect.arrayContaining(["error", "uncaught"]));
    expect(value.console.some((c) => c.text.includes("falha ao carregar o carrinho"))).toBe(true);
    expect(value.scripts.find((s) => s.url.endsWith("/app.js"))?.body).toContain("appKey");
  }, 30_000);

  it("never clicks, types, scrolls or accepts a cookie banner", async () => {
    site.hits.length = 0;
    const visit = await browser.visit(request(`${site.origin}/untouched`));
    if (!visit.ok) throw new Error(JSON.stringify(visit.error));
    expect(visit.value.console).toEqual([]);
    expect(site.hits.filter((hit) => hit !== "/favicon.ico")).toEqual(["/untouched"]);
    // The 1×1 skip link and the click-through layer are not problems of the page.
    expect(visit.value.layout.tapTargetCount).toBe(3);
    expect(visit.value.layout.smallTapTargetCount).toBe(0);
    expect(visit.value.layout.largestOverlay?.coverage).toBeCloseTo(0.2, 1);
  }, 30_000);

  it("refuses a redirect to an internal address, for the page itself too", async () => {
    const visit = await browser.visit(request(`${site.origin}/to-metadata`));
    expect(visit.ok).toBe(false);
    expect(internal.hits).toEqual([]);
  }, 30_000);

  it("refuses to open an internal address at all", async () => {
    const visit = await browser.visit(request("http://169.254.169.254/"));
    expect(visit.ok).toBe(false);
    if (!visit.ok) expect(visit.error.kind).toBe("blocked");
  });

  it("gives up on a page that never answers, and the next visit still works", async () => {
    const started = Date.now();
    const slow = await browser.visit(request(`${site.origin}/slow`, { timeoutMs: 1500 }));
    expect(slow).toEqual({ ok: false, error: { kind: "timeout", afterMs: 1500 } });
    expect(Date.now() - started).toBeLessThan(10_000);

    const again = await browser.visit(
      request(`${site.origin}/`, { mobile: false, captureScripts: false }),
    );
    expect(again.ok).toBe(true);
    if (again.ok) expect(again.value.scripts).toEqual([]);
  }, 30_000);

  it("falls back to Chromium, and says so, when WebKit cannot start", async () => {
    const extra: Browser[] = [];
    const created = await createPlaywrightBrowser({
      guard: permissiveGuard(),
      userAgentSuffix: "RaioXSite/test",
      settleMs: 0,
      visitIntervalMs: 0,
      allowOriginsForTesting: [site.origin],
      load: () =>
        Promise.resolve(
          recordingModule(extra, {
            webkit: failingType("browserType.launch: Executable doesn't exist at /nowhere/webkit"),
          }),
        ),
    });
    if (!created.ok) throw new Error(JSON.stringify(created.error));
    try {
      const visit = await created.value.visit(
        request(`${site.origin}/`, { preferredEngine: "webkit" }),
      );
      if (!visit.ok) throw new Error(JSON.stringify(visit.error));
      expect(visit.value.engine).toBe("chromium");
      expect(visit.value.engineNote).toContain("WebKit não está instalado");
      expect(visit.value.engineNote).toContain("usado o Chromium");
    } finally {
      await created.value.close();
    }
    expect(extra.every((b) => !b.isConnected())).toBe(true);
  }, 30_000);

  it("closes every browser process, even after a failed visit, and refuses visits afterwards", async () => {
    await browser.visit(request(`${site.origin}/slow`, { timeoutMs: 500 }));
    await browser.close();
    await browser.close();
    expect(launched.length).toBeGreaterThan(0);
    expect(launched.every((b) => !b.isConnected())).toBe(true);
    const after = await browser.visit(request(`${site.origin}/`));
    expect(after.ok).toBe(false);
    if (!after.ok) expect(after.error.kind).toBe("unavailable");
  }, 30_000);
});
