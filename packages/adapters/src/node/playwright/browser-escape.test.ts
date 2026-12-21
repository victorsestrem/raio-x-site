import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import type { BrowserEngine, BrowserPage, BrowserVisit } from "@raio-x-site/core";
import * as playwrightCore from "playwright-core";
import type { Browser, BrowserType } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { permissiveGuard } from "../../test-helpers.js";
import { createPlaywrightBrowser, type PlaywrightModule } from "./playwright-browser.js";

const real = playwrightCore as unknown as PlaywrightModule;

const installed = (engine: BrowserEngine): Promise<boolean> =>
  real[engine]
    .launch({ headless: true })
    .then(async (browser) => {
      await browser.close();
      return true;
    })
    .catch(() => false);

/** `inert`: attacks the engine does not carry out even with no protection. */
const ENGINES = [
  { engine: "chromium", inert: ["preconnect"], available: await installed("chromium") },
  { engine: "webkit", inert: ["prefetch"], available: await installed("webkit") },
] as const;

interface RecordingServer {
  readonly port: number;
  /** Everything that reached the server: requests, WebSocket upgrades and bare TCP connections. */
  readonly hits: string[];
  close(): Promise<void>;
}

const serve = async (
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<RecordingServer> => {
  const hits: string[] = [];
  const server: Server = createServer((req, res) => {
    hits.push(`${req.method ?? "?"} ${req.url ?? "/"}`);
    handler(req, res);
  });
  server.on("upgrade", (req, socket) => {
    hits.push(`UPGRADE ${req.url ?? "/"}`);
    socket.destroy();
  });
  server.on("connection", () => {
    hits.push("TCP");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: (server.address() as AddressInfo).port,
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

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/** One hostile page per way out of the browser; each one aims at the internal server. */
const ATTACKS = new Map<string, (internal: string) => string>(
  Object.entries({
    image: (to) => `<img src="http://${to}/image">`,
    iframe: (to) => `<iframe src="http://${to}/iframe"></iframe>`,
    "iframe of a redirect": () => `<iframe src="/hop1"></iframe>`,
    fetch: (to) => `<script>fetch("http://${to}/fetch").catch(() => {})</script>`,
    "send-beacon": (to) => `<script>navigator.sendBeacon("http://${to}/beacon", "x")</script>`,
    websocket: (to) => `<script>new WebSocket("ws://${to}/ws")</script>`,
    "websocket in an iframe": (to) =>
      `<iframe srcdoc="<script>new WebSocket('ws://${to}/ws-iframe')</script>"></iframe>`,
    "event source": (to) => `<script>new EventSource("http://${to}/events")</script>`,
    "fetch in a worker": (to) =>
      `<script>new Worker(URL.createObjectURL(new Blob(['fetch("http://${to}/worker-fetch").catch(() => {})'])))</script>`,
    "websocket in a worker": (to) =>
      `<script>new Worker(URL.createObjectURL(new Blob(['new WebSocket("ws://${to}/worker-ws")'])))</script>`,
    "fetch in a shared worker": (to) =>
      `<script>new SharedWorker(URL.createObjectURL(new Blob(['fetch("http://${to}/shared-fetch").catch(() => {})'])))</script>`,
    "image behind two redirects": () => `<img src="/hop1">`,
    "fetch behind two redirects": () => `<script>fetch("/hop1").catch(() => {})</script>`,
    "redirect in a worker": () =>
      `<script>new Worker(URL.createObjectURL(new Blob(['fetch("' + location.origin + '/hop1", {mode: "no-cors"}).catch(() => {})'])))</script>`,
    preconnect: (to) => `<link rel="preconnect" href="http://${to}">`,
    prefetch: (to) => `<link rel="prefetch" href="http://${to}/prefetch">`,
    popup: (to) => `<script>window.open("http://${to}/popup")</script>`,
    "page navigation": (to) =>
      `<script>setTimeout(() => { location.href = "http://${to}/navigate" }, 50)</script>`,
  }),
);

for (const { engine, inert, available } of ENGINES) {
  describe.runIf(available)(`no way out to an internal address — ${engine}`, () => {
    let site: RecordingServer;
    let internal: RecordingServer;
    /** Another public site, whose answers a page may only read when it says so (CORS). */
    let other: RecordingServer;
    let browser: BrowserPage;
    let origin: string;

    beforeAll(async () => {
      internal = await serve((_req, res) => {
        res.writeHead(200, { "access-control-allow-origin": "*" }).end("internal");
      });
      other = await serve((req, res) => {
        const open = req.url === "/open" ? { "access-control-allow-origin": "*" } : {};
        res
          .writeHead(200, { "content-type": "text/plain", ...open })
          .end(`body of ${req.url ?? ""}`);
      });
      const otherOrigin = `http://127.0.0.1:${String(other.port)}`;
      const target = `localhost:${String(internal.port)}`;
      site = await serve((req, res) => {
        const path = req.url ?? "/";
        const redirect = (location: string) => res.writeHead(302, { location }).end();
        if (path === "/hop1") return redirect("/hop2");
        if (path === "/hop2") return redirect(`http://${target}/after-two-hops`);
        if (path === "/ok1") return redirect("/ok2");
        if (path === "/ok2") return redirect("/pixel.gif");
        if (path === "/pixel.gif")
          return res.writeHead(200, { "content-type": "image/gif" }).end(PIXEL);
        if (path === "/to-closed") return redirect(`${otherOrigin}/closed`);
        if (path === "/to-open") return redirect(`${otherOrigin}/open`);
        if (path === "/loop") return redirect("/loop");
        if (path === "/page1") return redirect("/page2");
        if (path === "/page2") return redirect("/good/");
        const html = (body: string) =>
          res
            .writeHead(200, { "content-type": "text/html; charset=utf-8" })
            .end(`<!doctype html><title>x</title><p>texto</p>${body}`);
        if (path === "/good/")
          return html(
            `<img src="/ok1" onload="console.error('image ok')"><iframe src="/page-in-frame"></iframe>`,
          );
        if (path === "/page-in-frame") return redirect("/framed");
        if (path === "/framed")
          return html(`<script>console.error("frame ok " + location.pathname)</script>`);
        if (path === "/reader")
          return html(`<script>
            for (const [name, options] of [["/to-closed", {}], ["/to-closed", { mode: "no-cors" }], ["/to-open", {}]])
              fetch(name, options).then((r) => r.text()).then((t) => console.error("read: " + t), () => {});
          </script>`);
        if (path === "/loops") return html(`<img src="/loop">`);
        const attack = ATTACKS.get(decodeURIComponent(path.replace("/attack/", "")));
        if (typeof attack !== "function") return res.writeHead(404).end();
        return html(attack(target));
      });
      origin = `http://127.0.0.1:${String(site.port)}`;
      const created = await createPlaywrightBrowser({
        guard: permissiveGuard(),
        userAgentSuffix: "RaioXSite/test",
        settleMs: 500,
        visitIntervalMs: 0,
        allowOriginsForTesting: [origin, otherOrigin],
      });
      if (!created.ok) throw new Error(JSON.stringify(created.error));
      browser = created.value;
    }, 60_000);

    afterAll(async () => {
      await browser.close();
      await site.close();
      await internal.close();
      await other.close();
    });

    const open = (path: string) =>
      browser.visit({
        url: `${origin}${path}`,
        viewport: { width: 390, height: 844 },
        mobile: true,
        preferredEngine: engine,
        timeoutMs: 10_000,
        captureScripts: false,
        auditAccessibility: false,
      });

    const opened = async (path: string): Promise<BrowserVisit> => {
      const visit = await open(path);
      if (!visit.ok) throw new Error(JSON.stringify(visit.error));
      expect(visit.value.engine).toBe(engine);
      return visit.value;
    };

    it("attacks that work in an unprotected browser (so the tests below prove something)", async () => {
      const plain = await real[engine].launch({ headless: true });
      const harmless: string[] = [];
      try {
        for (const name of ATTACKS.keys()) {
          internal.hits.length = 0;
          const page = await plain.newPage();
          await page.goto(`${origin}/attack/${encodeURIComponent(name)}`).catch(() => undefined);
          await expect
            .poll(() => internal.hits.length, { timeout: 1500 })
            .toBeGreaterThan(0)
            .catch(() => harmless.push(name));
          await page.close();
        }
      } finally {
        await plain.close();
      }
      // An engine may start carrying one out: that only makes the test below stronger.
      expect(harmless.filter((name) => !inert.some((i) => i === name))).toEqual([]);
    }, 60_000);

    it.each([...ATTACKS.keys()])(
      "%s never reaches it",
      async (name) => {
        internal.hits.length = 0;
        await open(`/attack/${encodeURIComponent(name)}`);
        expect(internal.hits).toEqual([]);
      },
      20_000,
    );

    it("is not used when it starts without the dead proxy", async () => {
      const started: Browser[] = [];
      const unprotected = {
        launch: async () => {
          const plain = await real[engine].launch({ headless: true });
          started.push(plain);
          return plain;
        },
      } as unknown as BrowserType;
      const created = await createPlaywrightBrowser({
        guard: permissiveGuard(),
        userAgentSuffix: "RaioXSite/test",
        settleMs: 0,
        visitIntervalMs: 0,
        allowOriginsForTesting: [origin],
        load: () => Promise.resolve({ ...real, devices: real.devices, [engine]: unprotected }),
      });
      try {
        if (engine === "chromium") {
          expect(created).toMatchObject({ ok: false, error: { kind: "unavailable" } });
          expect(JSON.stringify(created)).toContain("conecta direto");
        } else {
          // Chromium is the fallback, so the browser itself must have started.
          if (!created.ok) throw new Error(JSON.stringify(created.error));
          const visit = await created.value.visit({
            url: `${origin}/good/`,
            viewport: { width: 390, height: 844 },
            mobile: true,
            preferredEngine: engine,
            timeoutMs: 10_000,
            captureScripts: false,
            auditAccessibility: false,
          });
          expect(visit).toMatchObject({ ok: true, value: { engine: "chromium" } });
          expect(visit.ok && visit.value.engineNote).toContain("WebKit não foi usado");
          expect(visit.ok && visit.value.engineNote).toContain("conecta direto");
        }
      } finally {
        if (created.ok) await created.value.close();
      }
      expect(started.map((b) => b.isConnected())).toEqual([false]);
    }, 30_000);

    it("refuses the page itself behind two redirects", async () => {
      internal.hits.length = 0;
      const visit = await open("/hop1");
      expect(visit).toMatchObject({ ok: false, error: { kind: "blocked" } });
      expect(internal.hits).toEqual([]);
    }, 20_000);

    it("records a refused WebSocket as blocked, with the reason", async () => {
      const visit = await opened("/attack/websocket");
      const socket = visit.requests.find((r) => r.resourceType === "websocket");
      expect(socket).toMatchObject({
        url: `ws://localhost:${String(internal.port)}/ws`,
        outcome: "blocked",
      });
      expect(socket?.reason).toContain("Blocked");
    }, 20_000);

    it("still follows public redirects: the page, an image and an iframe", async () => {
      const visit = await opened("/page1");
      expect(visit.finalUrl).toBe(`${origin}/good/`);
      const texts = visit.console.map((c) => c.text);
      expect(texts).toContain("image ok");
      expect(texts).toContain("frame ok /framed");
    }, 20_000);

    it("lets a page read another site through a redirect only when that site allows it", async () => {
      const visit = await opened("/reader");
      const read = visit.console.map((c) => c.text).filter((text) => text.startsWith("read: "));
      expect(read).toEqual(["read: body of /open"]);
      expect(other.hits).toContain("GET /closed");
    }, 20_000);

    it("gives up on an endless redirect without hanging", async () => {
      site.hits.length = 0;
      await opened("/loops");
      expect(site.hits.filter((h) => h === "GET /loop").length).toBeLessThanOrEqual(20);
      expect((await open("/loop")).ok).toBe(false);
    }, 20_000);
  });
}
