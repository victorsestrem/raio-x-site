import { setTimeout as sleep } from "node:timers/promises";

import {
  err,
  ok,
  type AddressGuard,
  type BrowserConsoleEntry,
  type BrowserEngine,
  type BrowserPage,
  type BrowserRequestRecord,
  type BrowserScript,
  type BrowserVisit,
  type BrowserVisitRequest,
  type DomainError,
  type Result,
} from "@raio-x-site/core";
import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  BrowserType,
  Page,
  Route,
  WebSocketRoute,
} from "playwright-core";

import {
  createBrowserRequestGate,
  type BrowserRequestGate,
} from "../../net/browser-request-gate.js";
import { measureLayoutScript, parseLayout } from "./measure-layout.js";

/** The Playwright release this adapter is written and tested against (`optionalDependencies`). */
export const PLAYWRIGHT_VERSION = "1.66.1";

/** What a person types to get the browsers this adapter drives. */
export const INSTALL_BROWSERS_COMMAND = `npx playwright@${PLAYWRIGHT_VERSION} install chromium webkit`;

export const DEFAULT_SETTLE_MS = 1500;
export const DEFAULT_MAX_SCREENSHOT_HEIGHT = 8000;
export const DEFAULT_VISIT_INTERVAL_MS = 1000;
export const MAX_CONSOLE_ENTRIES = 50;
export const MAX_CONSOLE_TEXT = 500;
export const MAX_REQUEST_RECORDS = 300;
export const MAX_SCRIPTS = 15;
export const MAX_SCRIPT_BYTES = 512 * 1024;

/** The parts of the `playwright-core` module this adapter uses. */
export interface PlaywrightModule {
  readonly chromium: BrowserType;
  readonly webkit: BrowserType;
  readonly devices: Readonly<Record<string, { readonly userAgent: string }>>;
}

const loadPlaywrightCore = async (): Promise<PlaywrightModule> => {
  // A variable specifier keeps bundlers and the TypeScript build from requiring the optional
  // dependency: without it, the CLI still works and the browser areas say "not checked".
  const specifier = "playwright-core";
  return (await import(specifier)) as PlaywrightModule;
};

export interface PlaywrightBrowserOptions {
  /** Second SSRF layer for every request the page makes. */
  readonly guard: AddressGuard;
  /** Appended to the browser's own User-Agent, e.g. `RaioXSite/0.1.0 (+https://…)`. */
  readonly userAgentSuffix: string;
  /** Wait after `load` for late scripts, console errors and pop-ups. Default 1.5 s. */
  readonly settleMs?: number;
  /** Prints are as tall as the page, up to this. Default 8000 px. */
  readonly maxScreenshotHeight?: number;
  /** Minimum gap between the start of two visits. Default 1 s. */
  readonly visitIntervalMs?: number;
  /** Test seam: loads Playwright. Defaults to a dynamic import of `playwright-core`. */
  readonly load?: () => Promise<PlaywrightModule>;
  /** Test-only, see `BrowserRequestGateOptions.allowOriginsForTesting`. */
  readonly allowOriginsForTesting?: readonly string[];
  /**
   * Test-only: answers every request that passed the SSRF gate through this `fetch` instead of the
   * network, so end-to-end tests can serve `https://site.test/` from a local fixture server.
   */
  readonly fetchForTesting?: typeof fetch;
}

type Launched =
  | { readonly ok: true; readonly browser: Browser }
  | { readonly ok: false; readonly reason: string };

const messageOf = (thrown: unknown): string =>
  thrown instanceof Error ? (thrown.message.split("\n")[0] ?? thrown.message) : String(thrown);

const cut = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** Turns Playwright's launch error into what a person should do about it. */
const launchFailure = (engine: BrowserEngine, thrown: unknown): string => {
  const message = messageOf(thrown);
  const name = engine === "webkit" ? "WebKit" : "Chromium";
  return /executable doesn't exist|browserType\.launch: .*install/i.test(message)
    ? `o navegador ${name} não está instalado: rode ${INSTALL_BROWSERS_COMMAND}`
    : `o navegador ${name} não abriu: ${cut(message, 200)}`;
};

class VisitTimeout extends Error {}

/** One answer fetched on the browser's behalf, before it is handed back to the page. */
interface FetchedAnswer {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly body: Buffer;
}

/** Deadline for one subresource fetched on the page's behalf. */
const ROUTE_FETCH_TIMEOUT_MS = 20_000;

const resolveRedirect = (location: string, base: string): string | null => {
  try {
    return new URL(location, base).href;
  } catch {
    return null;
  }
};

/**
 * APIs that open connections the request router never sees: WebRTC (UDP to any address, including
 * the local network) and WebTransport (HTTP/3 over QUIC). Removed before any script of the page
 * runs. A landing page that needs them is rare; an internal address reached through them is not
 * acceptable.
 */
const DISABLE_UNROUTED_APIS = `for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebTransport"]) {
  try { Object.defineProperty(window, name, { value: undefined, configurable: false, writable: false }); } catch (e) {}
}`;

/**
 * Chromium, at the engine level (an init script does not reach Web Workers): WebRTC may only use a
 * proxy, never send UDP itself, and QUIC is off, so WebTransport (HTTP/3 only) cannot connect and
 * every page request uses TCP, which the router sees.
 */
const CHROMIUM_ARGS = [
  "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--disable-quic",
];

const withDeadline = async <T>(work: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new VisitTimeout());
    }, ms);
  });
  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Starts the optional browser. `unavailable` — never a throw — when Playwright is not installed or
 * Chromium cannot start, so the CLI can say "not checked" and go on.
 */
export const createPlaywrightBrowser = async (
  options: PlaywrightBrowserOptions,
): Promise<Result<BrowserPage>> => {
  let playwright: PlaywrightModule;
  try {
    playwright = await (options.load ?? loadPlaywrightCore)();
  } catch {
    return err({
      kind: "unavailable",
      message: `o Playwright não está instalado: rode npm install playwright-core@${PLAYWRIGHT_VERSION} e ${INSTALL_BROWSERS_COMMAND}`,
    });
  }
  const browser = new PlaywrightBrowser(playwright, options);
  const started = await browser.start();
  if (!started.ok) {
    await browser.close();
    return started;
  }
  return ok(browser);
};

/**
 * `BrowserPage` on Playwright, Node.js only (ADR 0005). Always headless. One browser process per
 * engine, one context per engine and device class (so the HTTP cache is shared between the visits
 * of the same size class), one fresh tab per visit, closed in `finally`.
 *
 * Every request of every page — and every WebSocket — passes the SSRF gate before it leaves the
 * machine; refused ones are aborted and recorded as `blocked`. Service workers are blocked (their
 * requests would bypass the gate), downloads are refused, pop-up windows are closed and dialogs
 * dismissed. The page is never clicked, scrolled or typed into.
 */
class PlaywrightBrowser implements BrowserPage {
  readonly #playwright: PlaywrightModule;
  readonly #options: PlaywrightBrowserOptions;
  readonly #gate: BrowserRequestGate;
  readonly #launched = new Map<BrowserEngine, Promise<Launched>>();
  readonly #contexts = new Map<string, Promise<BrowserContext>>();
  /** Why the gate refused a URL, so the page's `requestfailed` event can say why. */
  readonly #refused = new Map<string, string>();
  #closed = false;
  #lastVisitAt = 0;

  constructor(playwright: PlaywrightModule, options: PlaywrightBrowserOptions) {
    this.#playwright = playwright;
    this.#options = options;
    this.#gate = createBrowserRequestGate({
      guard: options.guard,
      ...(options.allowOriginsForTesting
        ? { allowOriginsForTesting: options.allowOriginsForTesting }
        : {}),
    });
  }

  /** Chromium must start: it is the fallback for every size. */
  async start(): Promise<Result<void>> {
    const chromium = await this.#launch("chromium");
    return chromium.ok ? ok(undefined) : err({ kind: "unavailable", message: chromium.reason });
  }

  async visit(request: BrowserVisitRequest): Promise<Result<BrowserVisit>> {
    if (this.#closed) return err({ kind: "unavailable", message: "o navegador já foi fechado" });
    const refused = await this.#gate(request.url);
    if (refused !== null) return err({ kind: "blocked", reason: refused });
    await this.#pace();

    let engine = request.preferredEngine;
    let engineNote: string | null = null;
    let launched = await this.#launch(engine);
    if (!launched.ok && engine !== "chromium") {
      engineNote = `${launched.reason}; usado o Chromium no mesmo tamanho`;
      engine = "chromium";
      launched = await this.#launch(engine);
    }
    if (!launched.ok) return err({ kind: "unavailable", message: launched.reason });

    let page: Page | null = null;
    try {
      const context = await this.#context(engine, launched.browser, request.mobile);
      page = await context.newPage();
      const visit = this.#run(page, request, engine, engineNote);
      return ok(await withDeadline(visit, request.timeoutMs));
    } catch (thrown: unknown) {
      return err(this.#visitError(thrown, request.timeoutMs));
    } finally {
      await page?.close().catch(() => undefined);
    }
  }

  async close(): Promise<void> {
    this.#closed = true;
    const contexts = [...this.#contexts.values()];
    const launched = [...this.#launched.values()];
    this.#contexts.clear();
    this.#launched.clear();
    await Promise.all(
      contexts.map(async (context) =>
        (await context.catch(() => null))?.close().catch(() => undefined),
      ),
    );
    await Promise.all(
      launched.map(async (result) => {
        const done = await result;
        if (done.ok) await done.browser.close().catch(() => undefined);
      }),
    );
  }

  #visitError(thrown: unknown, timeoutMs: number): DomainError {
    if (thrown instanceof VisitTimeout) return { kind: "timeout", afterMs: timeoutMs };
    const message = messageOf(thrown);
    if (/timeout .*exceeded/i.test(message)) return { kind: "timeout", afterMs: timeoutMs };
    return { kind: "network", message: cut(message, 300) };
  }

  async #pace(): Promise<void> {
    const interval = this.#options.visitIntervalMs ?? DEFAULT_VISIT_INTERVAL_MS;
    const wait = this.#lastVisitAt + interval - Date.now();
    if (wait > 0) await sleep(wait);
    this.#lastVisitAt = Date.now();
  }

  #launch(engine: BrowserEngine): Promise<Launched> {
    let launched = this.#launched.get(engine);
    if (launched === undefined) {
      launched = this.#playwright[engine]
        .launch({ headless: true, ...(engine === "chromium" ? { args: CHROMIUM_ARGS } : {}) })
        .then((browser): Launched => ({ ok: true, browser }))
        .catch((thrown: unknown): Launched => ({
          ok: false,
          reason: launchFailure(engine, thrown),
        }));
      this.#launched.set(engine, launched);
    }
    return launched;
  }

  #context(engine: BrowserEngine, browser: Browser, mobile: boolean): Promise<BrowserContext> {
    const key = `${engine}:${mobile ? "mobile" : "desktop"}`;
    let context = this.#contexts.get(key);
    if (context === undefined) {
      context = this.#newContext(engine, browser, mobile);
      this.#contexts.set(key, context);
    }
    return context;
  }

  async #newContext(
    engine: BrowserEngine,
    browser: Browser,
    mobile: boolean,
  ): Promise<BrowserContext> {
    const device = this.#playwright.devices[engine === "webkit" ? "iPhone 15" : "Pixel 7"];
    const baseAgent =
      mobile && device !== undefined ? device.userAgent : await this.#defaultUserAgent(browser);
    const options: BrowserContextOptions = {
      userAgent: `${baseAgent} ${this.#options.userAgentSuffix}`,
      locale: "pt-BR",
      deviceScaleFactor: 1,
      hasTouch: mobile,
      serviceWorkers: "block",
      acceptDownloads: false,
      permissions: [],
      // `isMobile` is a Chromium/WebKit option that makes the page honour the viewport meta tag.
      ...(mobile ? { isMobile: true } : {}),
    };
    const context = await browser.newContext(options);
    await context.addInitScript(DISABLE_UNROUTED_APIS);
    await context.route("**/*", (route) => this.#route(route));
    await context.routeWebSocket(/.*/, (ws) => this.#routeWebSocket(ws));
    return context;
  }

  async #defaultUserAgent(browser: Browser): Promise<string> {
    const probe = await browser.newPage();
    try {
      return await probe.evaluate<string>("navigator.userAgent");
    } finally {
      await probe.close().catch(() => undefined);
    }
  }

  /**
   * Every request is fetched here, never with `route.continue()`: the browser follows redirects on
   * its own, without asking the route again, so a public page that answers "302 → 169.254.169.254"
   * would slip past the gate. The request is sent without following redirects; a redirect's target
   * is checked before the 3xx is handed to the browser, which then asks for the target — and that
   * request comes back through this same gate.
   */
  async #route(route: Route): Promise<void> {
    const request = route.request();
    const url = request.url();
    const refused = await this.#gate(url);
    if (refused !== null) {
      this.#refused.set(url, refused);
      await route.abort("blockedbyclient").catch(() => undefined);
      return;
    }
    let answer: FetchedAnswer;
    try {
      answer = await this.#fetch(route);
    } catch {
      await route.abort("failed").catch(() => undefined);
      return;
    }
    const location = answer.headers["location"];
    if (answer.status >= 300 && answer.status < 400 && location !== undefined) {
      const next = resolveRedirect(location, url);
      const nextRefused = next === null ? "redirect to an invalid address" : await this.#gate(next);
      if (nextRefused !== null) {
        this.#refused.set(url, `redirects to ${next ?? "an invalid address"}: ${nextRefused}`);
        await route.abort("blockedbyclient").catch(() => undefined);
        return;
      }
    }
    await route
      .fulfill({ status: answer.status, headers: answer.headers, body: answer.body })
      .catch(() => undefined);
  }

  async #fetch(route: Route): Promise<FetchedAnswer> {
    const request = route.request();
    const testFetch = this.#options.fetchForTesting;
    if (testFetch === undefined) {
      const response = await route.fetch({ maxRedirects: 0, timeout: ROUTE_FETCH_TIMEOUT_MS });
      return {
        status: response.status(),
        headers: response.headers(),
        body: await response.body(),
      };
    }
    const postData = request.postDataBuffer();
    const response = await testFetch(request.url(), {
      method: request.method(),
      headers: await request.allHeaders(),
      redirect: "manual",
      ...(postData === null ? {} : { body: new Uint8Array(postData) }),
    });
    const headers: Record<string, string> = {};
    response.headers.forEach((value, name) => {
      headers[name] = value;
    });
    return { status: response.status, headers, body: Buffer.from(await response.arrayBuffer()) };
  }

  async #routeWebSocket(ws: WebSocketRoute): Promise<void> {
    const refused = await this.#gate(ws.url());
    if (refused === null) {
      ws.connectToServer();
      return;
    }
    this.#refused.set(ws.url(), refused);
    await ws.close({ code: 1008, reason: "blocked" });
  }

  async #run(
    page: Page,
    request: BrowserVisitRequest,
    engine: BrowserEngine,
    engineNote: string | null,
  ): Promise<BrowserVisit> {
    const consoleEntries: BrowserConsoleEntry[] = [];
    const requests: BrowserRequestRecord[] = [];
    const scripts: BrowserScript[] = [];
    const pendingBodies: Promise<void>[] = [];

    const pushConsole = (entry: BrowserConsoleEntry): void => {
      if (consoleEntries.length < MAX_CONSOLE_ENTRIES)
        consoleEntries.push({ ...entry, text: cut(entry.text, MAX_CONSOLE_TEXT) });
    };
    const record = (entry: BrowserRequestRecord): void => {
      if (requests.length < MAX_REQUEST_RECORDS) requests.push(entry);
    };

    page.on("console", (message) => {
      const type = message.type();
      if (type === "error" || type === "warning") pushConsole({ kind: type, text: message.text() });
    });
    page.on("pageerror", (error) => {
      pushConsole({ kind: "uncaught", text: error.message });
    });
    page.on("dialog", (dialog) => {
      void dialog.dismiss().catch(() => undefined);
    });
    page.on("popup", (popup) => {
      void popup.close().catch(() => undefined);
    });
    page.on("requestfinished", (finished) => {
      record({
        url: finished.url(),
        resourceType: finished.resourceType(),
        outcome: "allowed",
        reason: null,
      });
    });
    page.on("requestfailed", (failed) => {
      const why = this.#refused.get(failed.url());
      record({
        url: failed.url(),
        resourceType: failed.resourceType(),
        outcome: why === undefined ? "failed" : "blocked",
        reason: why ?? failed.failure()?.errorText ?? null,
      });
    });
    page.on("websocket", (socket) => {
      const why = this.#refused.get(socket.url());
      record({
        url: socket.url(),
        resourceType: "websocket",
        outcome: why === undefined ? "allowed" : "blocked",
        reason: why ?? null,
      });
    });
    if (request.captureScripts) {
      page.on("response", (response) => {
        if (
          response.request().resourceType() !== "script" ||
          scripts.length + pendingBodies.length >= MAX_SCRIPTS
        )
          return;
        pendingBodies.push(
          response
            .body()
            .then((body) => {
              const truncated = body.byteLength > MAX_SCRIPT_BYTES;
              scripts.push({
                url: response.url(),
                body: body.subarray(0, MAX_SCRIPT_BYTES).toString("utf8"),
                truncated,
              });
            })
            .catch(() => undefined),
        );
      });
    }

    await page.setViewportSize({ width: request.viewport.width, height: request.viewport.height });
    await page.goto(request.url, { waitUntil: "load", timeout: request.timeoutMs });
    await page.waitForTimeout(this.#options.settleMs ?? DEFAULT_SETTLE_MS);
    const layout = parseLayout(await page.evaluate(measureLayoutScript(request.viewport)));
    if (layout === null) throw new Error("the page returned measures that make no sense");
    const height = Math.max(
      1,
      Math.min(
        Math.ceil(layout.scrollHeight) || request.viewport.height,
        this.#options.maxScreenshotHeight ?? DEFAULT_MAX_SCREENSHOT_HEIGHT,
      ),
    );
    const screenshot = await page.screenshot({
      type: "png",
      fullPage: true,
      animations: "disabled",
      clip: { x: 0, y: 0, width: request.viewport.width, height },
      timeout: request.timeoutMs,
    });
    await Promise.all(pendingBodies);

    return {
      finalUrl: page.url(),
      engine,
      engineNote,
      screenshot: new Uint8Array(screenshot),
      layout,
      console: consoleEntries,
      requests,
      scripts,
    };
  }
}
