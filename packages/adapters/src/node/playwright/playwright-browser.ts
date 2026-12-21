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
  Request,
  Route,
  WebSocketRoute,
} from "playwright-core";

import {
  createBrowserRequestGate,
  type BrowserRequestGate,
} from "../../net/browser-request-gate.js";
import { auditAccessibility, loadAxeSource } from "./accessibility-audit.js";
import { readCookieNotice } from "./cookie-notice.js";
import { DeadlineExpired, withDeadline } from "./deadline.js";
import { measureLayoutScript, parseLayout } from "./measure-layout.js";
import { testIsolation, type SelfTestResult } from "./self-test.js";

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
export const MAX_COOKIES = 100;
export const MAX_SCRIPTS = 15;
export const MAX_SCRIPT_BYTES = 512 * 1024;
/** The most the accessibility rules may take, and what they always leave for ending the visit. */
const MAX_AUDIT_MS = 10_000;
const AUDIT_MARGIN_MS = 1000;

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
  /** Test seam: reads the source of axe-core. Defaults to a dynamic import of `axe-core`. */
  readonly loadAxe?: () => Promise<string>;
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

/** The page redirected to an address the gate refuses. */
class VisitRefused extends Error {}

/** One answer fetched on the browser's behalf, before it is handed back to the page. */
interface FetchedAnswer {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly body: Buffer;
}

/** A redirect's target, as it is asked for. */
interface Hop {
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body: Buffer | null;
}

/** Deadline for one subresource fetched on the page's behalf. */
const ROUTE_FETCH_TIMEOUT_MS = 20_000;

/** Where a 3xx answer points to, or `null` when the answer is final. */
const redirectOf = (answer: FetchedAnswer, base: string): string | null => {
  const location = answer.headers["location"];
  if (![301, 302, 303, 307, 308].includes(answer.status) || location === undefined) return null;
  try {
    return new URL(location, base).href;
  } catch {
    // Not an address: the gate refuses it with that reason.
    return location;
  }
};

/** Requests never carry the `#fragment`, so the address they are matched by has none either. */
const withoutHash = (url: string): string => {
  const parsed = new URL(url);
  parsed.hash = "";
  return parsed.href;
};

/** Requests whose answer the page's code can read (or, for fonts, that always need permission). */
const READABLE = new Set(["fetch", "xhr", "eventsource", "font"]);

/**
 * Whether an answer that came from another site through a redirect may be given to the page. The
 * browser sees it under the address first asked for, so it would not apply the same-origin rule
 * itself: the page could read any site this machine reaches.
 */
const mayRead = (request: Request, finalUrl: string, answer: FetchedAnswer): boolean => {
  const { origin } = new URL(request.url());
  if (new URL(finalUrl).origin === origin || !READABLE.has(request.resourceType())) return true;
  const allowed = answer.headers["access-control-allow-origin"];
  return allowed === "*" || allowed === (request.headers()["origin"] ?? origin);
};

const isMainNavigation = (request: Request): boolean =>
  request.isNavigationRequest() && request.frame().parentFrame() === null;

/** Redirects followed for one request before giving up. */
const MAX_REDIRECTS = 10;

/** Headers that belong to one host or one body: never carried over to a redirect's target. */
const PER_HOP_HEADERS = /^(?::.*|cookie|authorization|host|content-length|connection)$/i;
const BODY_HEADERS = /^content-/i;

/**
 * Nothing listens here (the discard port). The browser itself is given no network at all: every
 * answer it gets was fetched by `#route`, in this process, after the SSRF gate. Whatever the router
 * does not see — a WebSocket inside a worker, a shared worker, `preconnect`, a redirect the engine
 * follows by itself — goes to this proxy and dies.
 */
const DEAD_PROXY = "http://127.0.0.1:9";

/**
 * Chromium: `<-loopback>` removes its built-in exception that sends localhost and link-local
 * addresses around the proxy. WebRTC and WebTransport speak UDP, which a proxy setting alone does
 * not cover: WebRTC may only use a proxy, and QUIC is off.
 */
const CHROMIUM_ARGS = [
  `--proxy-server=${DEAD_PROXY}`,
  "--proxy-bypass-list=<-loopback>",
  "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
  "--disable-quic",
];

/**
 * Passed as an engine argument, not as Playwright's `proxy` option: that option would also apply to
 * the requests Playwright makes for `#route`, the only ones that must work.
 */
const WEBKIT_ARGS = [`${process.platform === "win32" ? "--curl-proxy" : "--proxy"}=${DEAD_PROXY}`];

/** The same UDP channels, removed from the page in both engines (WebKit has no flag for them). */
const DISABLE_UNROUTED_APIS = `for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebTransport"]) {
  try { Object.defineProperty(window, name, { value: undefined, configurable: false, writable: false }); } catch (e) {}
}`;

/** A document that only moves on to `url`, so the frame ends up with the right address. */
const moveOnTo = (url: string): string =>
  `<!doctype html><script>location.replace(${JSON.stringify(url).replaceAll("<", "\\u003c")})</script>`;

type Followed =
  | { readonly kind: "answer"; readonly url: string; readonly answer: FetchedAnswer }
  | { readonly kind: "refused"; readonly reason: string };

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
 * The browser has no network of its own (`DEAD_PROXY`): every request it can make is either fetched by
 * this class, after the SSRF gate and hop by hop, or goes nowhere. Refused ones are aborted and
 * recorded as `blocked`. WebSockets are never connected, service workers are blocked, downloads are
 * refused, pop-up windows are closed and dialogs dismissed. The page is never clicked, scrolled or typed into.
 */
class PlaywrightBrowser implements BrowserPage {
  readonly #playwright: PlaywrightModule;
  readonly #options: PlaywrightBrowserOptions;
  readonly #gate: BrowserRequestGate;
  readonly #launched = new Map<BrowserEngine, Promise<Launched>>();
  readonly #contexts = new Map<string, Promise<BrowserContext>>();
  /** Why the gate refused a URL, so the page's `requestfailed` event can say why. */
  readonly #refused = new Map<string, string>();
  /** Addresses being opened as the page itself, and where each one redirected to. */
  readonly #opening = new Map<string, string | null>();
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
    if (thrown instanceof DeadlineExpired) return { kind: "timeout", afterMs: timeoutMs };
    const message = messageOf(thrown);
    if (thrown instanceof VisitRefused) return { kind: "blocked", reason: message };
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
        .launch({ headless: true, args: engine === "chromium" ? CHROMIUM_ARGS : WEBKIT_ARGS })
        .then((browser) => this.#proven(engine, browser))
        .catch((thrown: unknown): Launched => ({
          ok: false,
          reason: launchFailure(engine, thrown),
        }));
      this.#launched.set(engine, launched);
    }
    return launched;
  }

  /** Only an engine that proved it cannot go around the dead proxy is used; any other is closed. */
  async #proven(engine: BrowserEngine, browser: Browser): Promise<Launched> {
    let result: SelfTestResult;
    try {
      result = await testIsolation(browser);
    } catch (thrown: unknown) {
      await browser.close().catch(() => undefined);
      throw thrown;
    }
    if (result === "isolated") return { ok: true, browser };
    await browser.close().catch(() => undefined);
    const name = engine === "webkit" ? "WebKit" : "Chromium";
    const why =
      result === "connects"
        ? "ele conecta direto à rede, sem passar pela proteção"
        : "o teste da proteção não terminou a tempo";
    return { ok: false, reason: `o navegador ${name} não foi usado: ${why}` };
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
    await context.route("**/*", (route) => this.#route(route, context));
    await context.routeWebSocket(/.*/, (ws) => this.#routeWebSocket(ws, null));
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
   * Every request is fetched here, never with `route.continue()`, and a redirect is never handed to
   * the browser: engines follow redirects without asking the route again, so the second hop of
   * "302 → public → 169.254.169.254" would slip past the gate. Each hop is checked and fetched here
   * instead. Files get the final answer; a document must also end up with the final address, so the
   * page itself is reopened there (`#goto`) and a frame is moved on to it.
   */
  async #route(route: Route, context: BrowserContext): Promise<void> {
    const request = route.request();
    const url = request.url();
    const isPage = this.#opening.has(url) && isMainNavigation(request);
    let followed: Followed;
    try {
      followed = await this.#follow(route, context, isPage ? 0 : MAX_REDIRECTS);
    } catch {
      await route.abort("failed").catch(() => undefined);
      return;
    }
    if (followed.kind === "refused") {
      this.#refused.set(url, followed.reason);
      await route.abort("blockedbyclient").catch(() => undefined);
      return;
    }
    const { answer } = followed;
    const next = redirectOf(answer, followed.url);
    if (isPage && next !== null) {
      this.#opening.set(url, next);
      await route.abort("aborted").catch(() => undefined);
      return;
    }
    if (next !== null || !mayRead(request, followed.url, answer)) {
      // Still redirecting after MAX_REDIRECTS, or what a CORS error is in a browser.
      await route.abort("failed").catch(() => undefined);
      return;
    }
    await route
      .fulfill(
        request.isNavigationRequest() && followed.url !== url
          ? { status: 200, contentType: "text/html; charset=utf-8", body: moveOnTo(followed.url) }
          : { status: answer.status, headers: answer.headers, body: answer.body },
      )
      .catch(() => undefined);
  }

  /** Fetches a request and up to `maxRedirects` redirects, asking the gate before every hop. */
  async #follow(route: Route, context: BrowserContext, maxRedirects: number): Promise<Followed> {
    const request = route.request();
    let url = request.url();
    let refused = await this.#gate(url);
    if (refused !== null) return { kind: "refused", reason: refused };
    let method = request.method();
    let headers = await request.allHeaders();
    let body = request.postDataBuffer();
    let answer = await this.#fetch(route, context, null);
    for (let hop = 0; ; hop++) {
      const next = redirectOf(answer, url);
      if (next === null) return { kind: "answer", url, answer };
      refused = await this.#gate(next);
      if (refused !== null) return { kind: "refused", reason: `redirects to ${next}: ${refused}` };
      if (hop >= maxRedirects) return { kind: "answer", url, answer };
      const dropBody =
        answer.status === 303 || (method === "POST" && [301, 302].includes(answer.status));
      if (dropBody) {
        if (method !== "HEAD") method = "GET";
        body = null;
      }
      headers = Object.fromEntries(
        Object.entries(headers).filter(
          ([name]) => !PER_HOP_HEADERS.test(name) && !(dropBody && BODY_HEADERS.test(name)),
        ),
      );
      url = next;
      answer = await this.#fetch(route, context, { url, method, headers, body });
    }
  }

  /** One request, redirects not followed: the browser's own (`hop` null) or a redirect's target. */
  async #fetch(route: Route, context: BrowserContext, hop: Hop | null): Promise<FetchedAnswer> {
    const testFetch = this.#options.fetchForTesting;
    if (testFetch === undefined) {
      const limits = { maxRedirects: 0, timeout: ROUTE_FETCH_TIMEOUT_MS };
      const response =
        hop === null
          ? await route.fetch(limits)
          : await context.request.fetch(hop.url, {
              ...limits,
              method: hop.method,
              headers: hop.headers,
              ...(hop.body === null ? {} : { data: hop.body }),
            });
      try {
        return {
          status: response.status(),
          headers: response.headers(),
          body: await response.body(),
        };
      } finally {
        await response.dispose().catch(() => undefined);
      }
    }
    const request = route.request();
    const sent: Hop = hop ?? {
      url: request.url(),
      method: request.method(),
      headers: await request.allHeaders(),
      body: request.postDataBuffer(),
    };
    const response = await testFetch(sent.url, {
      method: sent.method,
      headers: sent.headers,
      redirect: "manual",
      ...(sent.body === null ? {} : { body: new Uint8Array(sent.body) }),
    });
    const headers: Record<string, string> = {};
    response.headers.forEach((value, name) => {
      headers[name] = value;
    });
    return { status: response.status, headers, body: Buffer.from(await response.arrayBuffer()) };
  }

  /**
   * No WebSocket is ever connected. One aimed at an internal address is closed; a public one looks
   * open to the page and stays silent, so a chat widget does not fill the console with errors that
   * we caused. Sockets opened inside a worker are not routed: they die at the dead proxy.
   */
  async #routeWebSocket(
    ws: WebSocketRoute,
    record: ((entry: BrowserRequestRecord) => void) | null,
  ): Promise<void> {
    const url = ws.url();
    const refused = await this.#gate(url);
    record?.({
      url,
      resourceType: "websocket",
      outcome: "blocked",
      reason: refused ?? "WebSockets are never connected during an analysis",
    });
    if (refused !== null) await ws.close({ code: 1008, reason: "blocked" });
  }

  /** Opens the page, reopening it at each address it redirects to (see `#route`). */
  async #goto(page: Page, start: string, timeoutMs: number): Promise<void> {
    let url = withoutHash(start);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      this.#opening.set(url, null);
      this.#refused.delete(url);
      try {
        await page.goto(url, { waitUntil: "load", timeout: timeoutMs });
        return;
      } catch (thrown: unknown) {
        const next = this.#opening.get(url) ?? null;
        const refused = this.#refused.get(url);
        if (refused !== undefined) throw new VisitRefused(refused);
        if (next === null) throw thrown;
        url = withoutHash(next);
      } finally {
        this.#opening.clear();
      }
    }
    throw new Error("too many redirects");
  }

  async #run(
    page: Page,
    request: BrowserVisitRequest,
    engine: BrowserEngine,
    engineNote: string | null,
  ): Promise<BrowserVisit> {
    const consoleEntries: BrowserConsoleEntry[] = [];
    const requests: BrowserRequestRecord[] = [];
    let requestsTruncated = false;
    const scripts: BrowserScript[] = [];
    const pendingBodies: Promise<void>[] = [];

    const pushConsole = (entry: BrowserConsoleEntry): void => {
      if (consoleEntries.length < MAX_CONSOLE_ENTRIES)
        consoleEntries.push({ ...entry, text: cut(entry.text, MAX_CONSOLE_TEXT) });
    };
    const record = (entry: BrowserRequestRecord): void => {
      if (requests.length < MAX_REQUEST_RECORDS) requests.push(entry);
      else requestsTruncated = true;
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
      // The page's own redirect, aborted by us to be reopened at its target: not a failure.
      if (typeof this.#opening.get(failed.url()) === "string") return;
      const why = this.#refused.get(failed.url());
      record({
        url: failed.url(),
        resourceType: failed.resourceType(),
        outcome: why === undefined ? "failed" : "blocked",
        reason: why ?? failed.failure()?.errorText ?? null,
      });
    });
    await page.routeWebSocket(/.*/, (ws) => this.#routeWebSocket(ws, record));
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

    const deadline = Date.now() + request.timeoutMs;
    await page.setViewportSize({ width: request.viewport.width, height: request.viewport.height });
    await this.#goto(page, request.url, request.timeoutMs);
    await page.waitForTimeout(this.#options.settleMs ?? DEFAULT_SETTLE_MS);
    const layout = parseLayout(await page.evaluate(measureLayoutScript(request.viewport)));
    if (layout === null) throw new Error("the page returned measures that make no sense");
    const cookieNotice = await readCookieNotice(page);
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
    const cookies = await page.context().cookies();
    // Everything about the page is read before the audit: what its rules do is not the site's.
    const visit = {
      finalUrl: page.url(),
      engine,
      engineNote,
      screenshot: new Uint8Array(screenshot),
      layout,
      console: [...consoleEntries],
      requests: [...requests],
      requestsTruncated,
      // The value may identify a person or open a session: only the name and the domain leave here.
      cookies: cookies
        .slice(0, MAX_COOKIES)
        .map(({ name, domain }) => ({ name: cut(name, 100), domain: cut(domain, 100) })),
      cookiesTruncated: cookies.length > MAX_COOKIES,
      cookieNotice,
      scripts,
    };
    if (!request.auditAccessibility) return { ...visit, accessibility: null };
    const left = Math.min(MAX_AUDIT_MS, deadline - Date.now() - AUDIT_MARGIN_MS);
    const loadAxe = this.#options.loadAxe ?? loadAxeSource;
    return { ...visit, accessibility: await auditAccessibility(page, loadAxe, left) };
  }
}
