import { err, type HttpClient, type HttpRequest, type SiteSnapshot } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { parseDocument } from "./html/parse-document.js";
import {
  checkLinksBatch,
  DEFAULT_LINK_LIMITS,
  finishLinkCheck,
  isLinkCheckDone,
  startLinkCheck,
  type LinkCheckOptions,
  type LinkCheckState,
} from "./links.js";
import { fakeSite, html, HTML, type SitePage } from "./test-helpers.js";

const pageOf = (url: string, body: string, status = 200) => ({
  requestedUrl: url,
  url,
  status,
  headers: HTML,
  html: body,
  bodyTruncated: false,
  redirects: [],
  elapsedMs: 0,
  document: parseDocument(body, url),
});

const HOME = html(
  [
    '<a href="/sobre">Sobre</a>',
    '<a href="/sobre#time">Sobre de novo</a>',
    '<a href="/quebrado">Quebrado</a>',
    '<a href="/antigo">Antigo</a>',
    '<a href="/privado/x">Privado</a>',
    '<a href="https://www.example.com/contato">Contato (www)</a>',
    '<a href="https://parceiro.com.br/?utm_source=site">Parceiro</a>',
    '<a href="https://sumiu.com.br/">Sumiu</a>',
    '<img src="/logo.png"><img src="/falta.png">',
    '<script src="https://cdn.example.net/app.js"></script>',
  ].join(""),
);

/** The snapshot the collector would hand over: two pages read and a robots.txt. */
const snapshotOf = (overrides: Partial<SiteSnapshot> = {}): SiteSnapshot => ({
  targetUrl: "https://example.com/",
  collectedAt: "2026-12-18T12:00:00.000Z",
  pages: [
    pageOf("https://example.com/", HOME),
    pageOf("https://example.com/sobre", html('<a href="/">Início</a><a href="/quebrado">x</a>')),
  ],
  robotsTxt: {
    url: "https://example.com/robots.txt",
    status: 200,
    contentType: "text/plain",
    body: "User-agent: *\nDisallow: /privado/\n",
  },
  sitemap: null,
  httpProbe: null,
  hostTwinProbe: null,
  dns: null,
  tls: null,
  rdap: null,
  links: null,
  browser: null,
  performance: null,
  disallowedByRobots: [],
  failures: [],
  ...overrides,
});

const SITE: Record<string, SitePage> = {
  "https://example.com/sobre": { status: 200 },
  "https://example.com/quebrado": { status: 404 },
  "https://example.com/antigo": { status: 301, headers: { location: "/sobre" } },
  "https://www.example.com/contato": { status: 200 },
  "https://parceiro.com.br/": { status: 405 },
  "https://example.com/logo.png": { status: 200 },
  "https://example.com/falta.png": { status: 404 },
  "https://cdn.example.net/app.js": { status: 200 },
};

const runAll = async (
  snapshot: SiteSnapshot,
  site: ReturnType<typeof fakeSite>,
  options: LinkCheckOptions = {},
) => {
  let state = startLinkCheck(snapshot, options);
  while (!isLinkCheckDone(state)) state = await checkLinksBatch(state, site);
  return finishLinkCheck(state);
};

describe("startLinkCheck — what will be checked", () => {
  it("lists links and resources of every page once, by kind, reusing pages already read", () => {
    const state = startLinkCheck(snapshotOf());
    expect(state.queue.map((t) => `${t.kind} ${t.url}`)).toEqual([
      "internal https://example.com/quebrado",
      "internal https://example.com/antigo",
      "internal https://www.example.com/contato",
      "external https://parceiro.com.br/",
      "external https://sumiu.com.br/",
      "resource https://example.com/logo.png",
      "resource https://example.com/falta.png",
      "resource https://cdn.example.net/app.js",
    ]);
    expect(state.results.map((r) => [r.url, r.status, r.method])).toEqual([
      ["https://example.com/sobre", 200, "GET"],
      ["https://example.com/", 200, "GET"],
    ]);
    expect(state.skippedByRobots).toEqual(["https://example.com/privado/x"]);
    expect(state.queue[0]?.foundOn).toBe("https://example.com/");
  });

  it("caps each kind and counts what was left out", () => {
    const state = startLinkCheck(snapshotOf(), { maxInternal: 1, maxExternal: 0, maxResources: 2 });
    expect(state.queue.map((t) => t.url)).toEqual([
      "https://example.com/quebrado",
      "https://example.com/logo.png",
      "https://example.com/falta.png",
    ]);
    expect(state.skippedOverLimit).toEqual({ internal: 2, external: 2, resource: 1 });
  });

  it("uses the default ceilings for nonsense and skips pages without a document", () => {
    const state = startLinkCheck(
      snapshotOf({
        pages: [{ ...pageOf("https://example.com/", HOME), document: null }],
      }),
      { maxInternal: -1, maxExternal: Number.NaN, timeoutMs: 0 },
    );
    expect(state.queue).toEqual([]);
    expect(state.timeoutMs).toBe(10_000);
    expect(DEFAULT_LINK_LIMITS).toEqual({ internal: 100, external: 50, resource: 50 });
  });

  it("requests no internal link at all when robots.txt could not be read", () => {
    for (const robotsTxt of [null, { ...snapshotOf().robotsTxt!, status: 503 }]) {
      const state = startLinkCheck(snapshotOf({ robotsTxt }));
      expect(state.queue.some((t) => t.kind === "internal")).toBe(false);
      expect(state.skippedByRobots).toContain("https://example.com/quebrado");
    }
  });

  it("treats a missing robots.txt (404) as allow-all", () => {
    const state = startLinkCheck(
      snapshotOf({ robotsTxt: { ...snapshotOf().robotsTxt!, status: 404 } }),
    );
    expect(state.queue.map((t) => t.url)).toContain("https://example.com/privado/x");
  });
});

describe("checkLinksBatch — checking", () => {
  it("asks HEAD first, GET only when HEAD is refused, and requests nothing outside the list", async () => {
    const site = fakeSite(SITE);
    const links = await runAll(snapshotOf(), site);
    const byUrl = Object.fromEntries(links.results.map((r) => [r.url, r]));

    expect(byUrl["https://example.com/quebrado"]).toMatchObject({ status: 404, method: "HEAD" });
    expect(byUrl["https://example.com/antigo"]).toMatchObject({
      status: 200,
      redirects: 1,
      finalUrl: "https://example.com/sobre",
    });
    expect(byUrl["https://parceiro.com.br/"]).toMatchObject({ status: 405, method: "GET" });
    expect(byUrl["https://sumiu.com.br/"]).toMatchObject({
      status: null,
      method: "GET",
      errorKind: "network",
    });
    expect(byUrl["https://example.com/falta.png"]).toMatchObject({ kind: "resource", status: 404 });

    const listed = new Set([
      ...startLinkCheck(snapshotOf()).queue.map((t) => t.url),
      "https://example.com/sobre", // the redirect target of /antigo
    ]);
    expect(site.hits.every((h) => listed.has(h.url))).toBe(true);
    expect(site.hits.filter((h) => h.method === "GET").map((h) => h.url)).toEqual([
      "https://parceiro.com.br/",
      "https://sumiu.com.br/",
    ]);
  });

  it("never follows an internal redirect into a folder robots.txt disallows", async () => {
    const snapshot = snapshotOf({
      pages: [pageOf("https://example.com/", html('<a href="/entrar">Entrar</a>'))],
    });
    const site = fakeSite({
      "https://example.com/entrar": { status: 302, headers: { location: "/privado/login" } },
    });
    const links = await runAll(snapshot, site);
    expect(links.results[0]).toMatchObject({ errorKind: "blocked", status: null });
    expect(site.hits.some((h) => h.url.includes("/privado/"))).toBe(false);
  });

  it("lets an external link redirect anywhere public, and refuses forbidden paths without a request", async () => {
    const snapshot = snapshotOf({
      pages: [
        pageOf(
          "https://example.com/",
          html('<a href="https://fora.com/a">a</a><a href="/.git/config">git</a>'),
        ),
      ],
    });
    const site = fakeSite({
      "https://fora.com/a": { status: 301, headers: { location: "https://fora.com/privado/b" } },
      "https://fora.com/privado/b": { status: 200 },
    });
    const links = await runAll(snapshot, site);
    expect(links.results.map((r) => [r.url, r.status, r.errorKind])).toEqual([
      ["https://fora.com/a", 200, null],
      ["https://example.com/.git/config", null, "blocked"],
    ]);
    expect(site.hits.some((h) => h.url.includes(".git"))).toBe(false);
  });

  it("stops asking when the time for the link phase is over and counts the rest as beyond the limit", async () => {
    const snapshot = snapshotOf({
      pages: [
        pageOf(
          "https://example.com/",
          html('<a href="/a">a</a><a href="/b">b</a><a href="https://fora.com/">fora</a>'),
        ),
      ],
    });
    const site = fakeSite({ "https://example.com/a": { status: 200 } });
    let reading = 0;
    // Every reading of the clock is 100 s later: the deadline (120 s) passes after one link.
    const clock = { now: () => new Date(Date.UTC(2026, 11, 18) + 100_000 * reading++) };
    const state = await checkLinksBatch(startLinkCheck(snapshot), { ...site, clock });
    expect(isLinkCheckDone(state)).toBe(true);
    expect(state.deadline).toBe("2026-12-18T00:02:00.000Z");
    const links = finishLinkCheck(state);
    expect(links.results.map((r) => r.url)).toEqual(["https://example.com/a"]);
    expect(links.skippedOverLimit).toEqual({ internal: 1, external: 1, resource: 0 });
    expect(site.hits.map((h) => h.url)).toEqual(["https://example.com/a"]);
  });

  it("never asks for links that look like actions, and lists them as not requested", async () => {
    const snapshot = snapshotOf({
      pages: [
        pageOf(
          "https://example.com/",
          html(
            [
              '<a href="/conta/logout">Sair</a>',
              '<a href="/loja/?add-to-cart=42">Comprar</a>',
              '<a href="https://news.fora.com/unsubscribe?id=9">Descadastrar</a>',
              '<a href="/posts/7/delete">Apagar</a>',
              '<a href="/deleted-scenes">Cenas</a>',
            ].join(""),
          ),
        ),
      ],
    });
    const site = fakeSite({ "https://example.com/deleted-scenes": { status: 200 } });
    const links = await runAll(snapshot, site);
    expect(links.results.map((r) => [r.url, r.status, r.errorKind])).toEqual([
      ["https://example.com/conta/logout", null, "blocked"],
      ["https://example.com/loja/?add-to-cart=42", null, "blocked"],
      ["https://news.fora.com/unsubscribe?id=9", null, "blocked"],
      ["https://example.com/posts/7/delete", null, "blocked"],
      ["https://example.com/deleted-scenes", 200, null],
    ]);
    expect(site.hits.map((h) => h.url)).toEqual(["https://example.com/deleted-scenes"]);
  });

  it("refuses links to internal and cloud-metadata addresses without a single request", async () => {
    const snapshot = snapshotOf({
      pages: [
        pageOf(
          "https://example.com/",
          html(
            [
              '<a href="http://169.254.169.254/latest/meta-data/">metadados</a>',
              '<a href="http://localhost/">local</a>',
              '<a href="http://127.0.0.1:8080/">loopback</a>',
              '<img src="http://10.0.0.1/x.png">',
            ].join(""),
          ),
        ),
      ],
    });
    const site = fakeSite({});
    const links = await runAll(snapshot, site);
    expect(links.results.map((r) => [r.url, r.status, r.errorKind])).toEqual([
      ["http://169.254.169.254/latest/meta-data/", null, "blocked"],
      ["http://localhost/", null, "blocked"],
      ["http://127.0.0.1:8080/", null, "blocked"],
      ["http://10.0.0.1/x.png", null, "blocked"],
    ]);
    expect(site.hits).toEqual([]);
  });

  it("does not retry a timeout with GET", async () => {
    const asked: HttpRequest[] = [];
    const slow: HttpClient = {
      request: (request) => {
        asked.push(request);
        return Promise.resolve(err({ kind: "timeout", afterMs: request.timeoutMs }));
      },
    };
    const snapshot = snapshotOf({
      pages: [pageOf("https://example.com/", html('<a href="https://lento.com/">x</a>'))],
    });
    const state = await checkLinksBatch(startLinkCheck(snapshot, { timeoutMs: 3000 }), {
      http: slow,
    });
    expect(asked.map((r) => [r.method, r.timeoutMs])).toEqual([["HEAD", 3000]]);
    expect(state.results.at(-1)).toMatchObject({
      errorKind: "timeout",
      error: "Timed out after 3000 ms",
    });
  });

  it("maps a check-failed error to unavailable", async () => {
    const failing: HttpClient = {
      request: () => Promise.resolve(err({ kind: "check-failed", checkId: "x", message: "quota" })),
    };
    const snapshot = snapshotOf({
      pages: [pageOf("https://example.com/", html('<a href="https://a.com/">x</a>'))],
    });
    const state = await checkLinksBatch(startLinkCheck(snapshot), { http: failing });
    expect(state.results.at(-1)).toMatchObject({ errorKind: "unavailable", error: "quota" });
  });
});

describe("checkLinksBatch — resumable batches", () => {
  it("gives the same result when run one link at a time through JSON", async () => {
    const whole = await runAll(snapshotOf(), fakeSite(SITE));

    const site = fakeSite(SITE);
    let state: LinkCheckState = startLinkCheck(snapshotOf());
    let calls = 0;
    while (!isLinkCheckDone(state)) {
      const restored = JSON.parse(JSON.stringify(state)) as LinkCheckState;
      state = await checkLinksBatch(restored, site, 1);
      calls += 1;
    }
    expect(finishLinkCheck(state)).toEqual(whole);
    expect(calls).toBe(8);
  });

  it("does at most the requested number of links per batch, and nothing when done", async () => {
    const site = fakeSite(SITE);
    const first = await checkLinksBatch(startLinkCheck(snapshotOf()), site, 3);
    expect(first.results).toHaveLength(2 + 3);
    expect(first.queue).toHaveLength(5);
    const done = { ...first, queue: [] };
    expect(await checkLinksBatch(done, site)).toBe(done);
  });
});
