import { err, ok, type Ports, type SiteSnapshot, type TlsInspector } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import {
  collectBatch,
  collectSnapshot,
  finishCollection,
  isCollectionDone,
  MAX_RDAP_ATTEMPTS,
  startCollection,
  type CollectOptions,
  type CollectState,
} from "./collect.js";
import {
  fakeDns,
  fakeSite,
  fixedClock,
  html,
  HTML,
  JSON_HEADERS,
  rdapBody,
  target,
  type Hit,
  type SitePage,
} from "./test-helpers.js";

const XML = { "content-type": "application/xml" };

/** A small site: http→https redirect, robots.txt with a disallowed folder, a sitemap, 6 pages. */
const exampleSite = (): Record<string, SitePage> => ({
  "http://example.com/": { status: 301, headers: { location: "https://example.com/" } },
  "https://example.com/": {
    headers: HTML,
    body: html(
      [
        '<a href="/sobre">Sobre</a>',
        '<a href="/contato?utm_source=menu&utm_medium=x">Contato</a>',
        '<a href="/privado/segredo">Área</a>',
        '<a href="/.env">não</a>',
        '<a href="/catalogo.pdf">PDF</a>',
        '<a href="https://outro.com.br/">Fora</a>',
        '<a href="#topo">Topo</a>',
        '<a href="mailto:oi@example.com">E-mail</a>',
        '<a href="/sobre#equipe">Equipe</a>',
        '<a href="/">Início</a>',
      ].join(""),
      "<title>Início</title>",
    ),
  },
  "https://example.com/robots.txt": {
    headers: { "content-type": "text/plain" },
    body: "User-agent: *\nDisallow: /privado/\n\nSitemap: https://example.com/sitemap.xml\n",
  },
  "https://example.com/sitemap.xml": {
    headers: XML,
    body: `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://example.com/</loc></url>
      <url><loc>https://example.com/blog</loc></url>
      <url><loc>https://example.com/servicos</loc></url>
      <url><loc>https://example.com/sobre</loc></url>
    </urlset>`,
  },
  "https://www.example.com/": { status: 301, headers: { location: "https://example.com/" } },
  "https://example.com/sobre": {
    headers: HTML,
    body: html("<h1>Sobre</h1>", "<title>Sobre</title>"),
  },
  "https://example.com/contato": { headers: HTML, body: html("<h1>Contato</h1>") },
  "https://example.com/blog": { headers: HTML, body: html("<h1>Blog</h1>") },
  "https://example.com/servicos": { headers: HTML, body: html("<h1>Serviços</h1>") },
  "https://example.com/privado/segredo": { headers: HTML, body: html("never read") },
  "https://rdap.org/domain/example.com": {
    headers: JSON_HEADERS,
    body: rdapBody("2027-03-01T12:00:00Z"),
  },
});

const portsFor = (
  site: ReturnType<typeof fakeSite>,
  dns = fakeDns(),
  tls?: TlsInspector,
): Pick<Ports, "http" | "dns" | "clock" | "tls"> => ({
  http: site.http,
  dns,
  clock: fixedClock,
  ...(tls === undefined ? {} : { tls }),
});

/** Collection only (no link check) unless the options say otherwise. */
const collect = async (
  pages: Record<string, SitePage>,
  start = "http://example.com/",
  maxPages?: number,
  options: CollectOptions & { tls?: TlsInspector } = { links: false },
) => {
  const site = fakeSite(pages);
  const { tls, ...collectOptions } = options;
  const result = await collectSnapshot(target(start), portsFor(site, fakeDns(), tls), {
    ...collectOptions,
    ...(maxPages === undefined ? {} : { maxPages }),
  });
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return { snapshot: result.value, hits: site.hits };
};

const gapsPerHost = (hits: readonly Hit[]): number[] => {
  const last = new Map<string, number>();
  const gaps: number[] = [];
  for (const hit of hits) {
    const host = new URL(hit.url).host;
    const previous = last.get(host);
    if (previous !== undefined) gaps.push(hit.at - previous);
    last.set(host, hit.at);
  }
  return gaps;
};

describe("collectSnapshot — end to end against an in-memory site", () => {
  it("reads the start page, robots, sitemap, probes, DNS and the right internal pages", async () => {
    const { snapshot } = await collect(exampleSite());

    expect(snapshot.targetUrl).toBe("http://example.com/");
    expect(snapshot.collectedAt).toBe("2026-12-18T12:00:00.000Z");
    expect(snapshot.pages.map((p) => p.url)).toEqual([
      "https://example.com/",
      "https://example.com/sobre",
      "https://example.com/contato",
      "https://example.com/blog",
      "https://example.com/servicos",
    ]);
    const [home] = snapshot.pages;
    expect(home).toMatchObject({
      requestedUrl: "http://example.com/",
      status: 200,
      redirects: ["http://example.com/"],
    });
    expect(home?.document?.title).toBe("Início");
    expect(snapshot.robotsTxt?.status).toBe(200);
    expect(snapshot.sitemap).toMatchObject({ kind: "urlset", status: 200 });
    expect(snapshot.sitemap?.locations).toHaveLength(4);
    expect(snapshot.httpProbe).toMatchObject({
      finalUrl: "https://example.com/",
      status: 200,
      error: null,
    });
    expect(snapshot.hostTwinProbe).toMatchObject({
      requestedUrl: "https://www.example.com/",
      finalUrl: "https://example.com/",
    });
    expect(snapshot.dns).toEqual({
      hostname: "example.com",
      txt: ["v=spf1 -all"],
      mx: [{ exchange: "mail.example.com", priority: 10 }],
      dmarc: ["v=DMARC1; p=reject"],
    });
    expect(snapshot.rdap).toEqual({
      domain: "example.com",
      expiresAt: "2027-03-01T12:00:00.000Z",
      error: null,
    });
    expect(snapshot.tls).toEqual({
      kind: "unavailable",
      reason: "no TLS inspector in this runtime",
    });
    expect(snapshot.links).toBeNull();
  });

  it("never reads a page robots.txt disallows, and says so", async () => {
    const { snapshot, hits } = await collect(exampleSite());
    expect(snapshot.disallowedByRobots).toEqual(["https://example.com/privado/segredo"]);
    expect(hits.some((h) => h.url.includes("/privado/"))).toBe(false);
  });

  it("checks robots.txt again when an internal page redirects into a disallowed folder", async () => {
    const pages = exampleSite();
    pages["https://example.com/sobre"] = {
      status: 301,
      headers: { location: "/privado/area" },
    };
    pages["https://example.com/privado/area"] = { headers: HTML, body: html("never read") };
    const { snapshot, hits } = await collect(pages);
    expect(hits.some((h) => h.url.includes("/privado/"))).toBe(false);
    expect(snapshot.disallowedByRobots).toContain("https://example.com/privado/area");
    expect(snapshot.pages.map((p) => p.requestedUrl)).not.toContain("https://example.com/sobre");
    expect(snapshot.failures).not.toContainEqual(
      expect.objectContaining({ url: "https://example.com/sobre" }),
    );
  });

  it("follows an internal redirect that robots.txt allows, even to another host", async () => {
    const pages = exampleSite();
    pages["https://example.com/sobre"] = { status: 302, headers: { location: "/quem-somos" } };
    pages["https://example.com/quem-somos"] = { headers: HTML, body: html("<h1>Quem somos</h1>") };
    pages["https://example.com/blog"] = {
      status: 302,
      headers: { location: "https://blog.example.net/" },
    };
    pages["https://blog.example.net/"] = { headers: HTML, body: html("<h1>Blog</h1>") };
    const { snapshot } = await collect(pages);
    const urls = snapshot.pages.map((p) => p.url);
    expect(urls).toContain("https://example.com/quem-somos");
    expect(urls).toContain("https://blog.example.net/");
  });

  it("never requests a forbidden path even when the page links to it", async () => {
    const { snapshot, hits } = await collect(exampleSite());
    expect(hits.some((h) => h.url.includes(".env"))).toBe(false);
    expect(snapshot.failures).toEqual([
      { url: "https://example.com/.env", reason: "Blocked: /.env is a hidden file or folder" },
    ]);
  });

  it("drops tracking parameters, fragments, files, other hosts and duplicates", async () => {
    const { hits } = await collect(exampleSite());
    const urls = hits.map((h) => h.url);
    expect(urls).toContain("https://example.com/contato");
    expect(urls.filter((u) => u === "https://example.com/sobre")).toHaveLength(1);
    expect(urls.some((u) => u.includes("utm_") || u.includes("#") || u.endsWith(".pdf"))).toBe(
      false,
    );
    expect(urls.some((u) => u.includes("outro.com.br"))).toBe(false);
  });

  it("asks in a fixed order and never more than once per second per host", async () => {
    const { hits } = await collect(exampleSite());
    expect(hits.map((h) => `${h.method} ${h.url}`)).toEqual([
      "GET http://example.com/",
      "GET https://example.com/",
      "GET https://example.com/robots.txt",
      "GET https://example.com/sitemap.xml",
      "HEAD http://example.com/",
      "HEAD https://example.com/",
      "HEAD https://www.example.com/",
      "HEAD https://example.com/",
      "GET https://rdap.org/domain/example.com",
      "GET https://example.com/sobre",
      "GET https://example.com/contato",
      "GET https://example.com/blog",
      "GET https://example.com/servicos",
    ]);
    expect(Math.min(...gapsPerHost(hits))).toBeGreaterThanOrEqual(1000);
  });

  it("stops at maxPages, start page included", async () => {
    const { snapshot } = await collect(exampleSite(), "http://example.com/", 3);
    expect(snapshot.pages.map((p) => p.url)).toEqual([
      "https://example.com/",
      "https://example.com/sobre",
      "https://example.com/contato",
    ]);
  });

  it("reads only the start page with maxPages 1", async () => {
    const { snapshot } = await collect(exampleSite(), "http://example.com/", 1);
    expect(snapshot.pages).toHaveLength(1);
  });
});

describe("collectBatch — resumable batches", () => {
  it("gives the same snapshot when run one step at a time through JSON", async () => {
    const whole = await collect(exampleSite());

    const site = fakeSite(exampleSite());
    const ports = portsFor(site);
    let state: CollectState = startCollection(target("http://example.com/"), ports, {
      links: false,
    });
    let calls = 0;
    while (!isCollectionDone(state)) {
      const restored = JSON.parse(JSON.stringify(state)) as CollectState;
      state = await collectBatch(restored, ports, 1);
      calls += 1;
    }
    const resumed = finishCollection(state, ports);

    expect(resumed).toEqual({ ok: true, value: whole.snapshot });
    expect(calls).toBeGreaterThan(5);
    expect(site.hits.map((h) => h.url)).toEqual(whole.hits.map((h) => h.url));
  });

  it("does at most the requested number of steps per batch", async () => {
    const ports = portsFor(fakeSite(exampleSite()));
    const first = await collectBatch(
      startCollection(target("http://example.com/"), ports),
      ports,
      2,
    );
    expect(first.startPage).not.toBeNull();
    expect(first.robotsTxt).not.toBeNull();
    expect(first.sitemap).toBeNull();
    expect(first.queue[0]).toEqual({ kind: "sitemap", url: "https://example.com/sitemap.xml" });
  });

  it("is a no-op on a finished state", async () => {
    const ports = portsFor(fakeSite({}));
    const state = { ...startCollection(target("https://example.com/"), ports), queue: [] };
    expect(await collectBatch(state, ports)).toBe(state);
  });
});

describe("collectSnapshot — failures and edge cases", () => {
  it("fails when the start page cannot be read", async () => {
    const site = fakeSite({});
    const result = await collectSnapshot(target("https://example.com/"), portsFor(site));
    expect(result).toMatchObject({ ok: false, error: { kind: "unavailable" } });
    expect(!result.ok && JSON.stringify(result.error)).toContain(
      "Could not read https://example.com/",
    );
    expect(site.hits).toHaveLength(1);
  });

  it("cannot finish a collection that has not run", () => {
    const state = startCollection(target("https://example.com/"), { clock: fixedClock });
    expect(finishCollection(state, { clock: fixedClock })).toMatchObject({ ok: false });
  });

  it("clamps maxPages to 1–15 and falls back to 15 for nonsense", () => {
    const at = (maxPages: number) =>
      startCollection(target("https://a.com/"), { clock: fixedClock }, { maxPages }).maxPages;
    expect(at(40)).toBe(15);
    expect(at(0)).toBe(15);
    expect(at(-3)).toBe(15);
    expect(at(Number.NaN)).toBe(15);
    expect(at(Number.POSITIVE_INFINITY)).toBe(15);
    expect(at(0.5)).toBe(1);
    expect(at(2.7)).toBe(2);
    const timeout = (timeoutMs: number) =>
      startCollection(target("https://a.com/"), { clock: fixedClock }, { timeoutMs }).timeoutMs;
    expect(timeout(Number.NaN)).toBe(10_000);
    expect(timeout(-1)).toBe(10_000);
    expect(timeout(3000)).toBe(3000);
  });

  it("crawls freely and falls back to /sitemap.xml when robots.txt is missing", async () => {
    const pages = exampleSite();
    pages["https://example.com/robots.txt"] = { status: 404 };
    const { snapshot } = await collect(pages);
    expect(snapshot.robotsTxt?.status).toBe(404);
    expect(snapshot.sitemap?.url).toBe("https://example.com/sitemap.xml");
    expect(snapshot.pages.map((p) => p.url)).toContain("https://example.com/privado/segredo");
  });

  it.each([
    ["a server error", { status: 503 }],
    ["no answer", undefined],
  ])("reads no internal page when robots.txt gives %s", async (_label, robots) => {
    const pages = exampleSite();
    if (robots) pages["https://example.com/robots.txt"] = robots;
    else delete pages["https://example.com/robots.txt"];
    const { snapshot } = await collect(pages);
    expect(snapshot.pages).toHaveLength(1);
    expect(snapshot.sitemap?.kind).toBe("urlset");
  });

  it("records a robots.txt network failure", async () => {
    const pages = exampleSite();
    delete pages["https://example.com/robots.txt"];
    const { snapshot } = await collect(pages);
    expect(snapshot.robotsTxt).toBeNull();
    expect(snapshot.failures[0]?.url).toBe("https://example.com/robots.txt");
  });

  it("follows a group written for RaioXSite instead of the * group", async () => {
    const pages = exampleSite();
    pages["https://example.com/robots.txt"] = {
      body: "User-agent: *\nDisallow: /\n\nUser-agent: RaioXSite\nDisallow: /blog\n",
    };
    const { snapshot } = await collect(pages);
    expect(snapshot.pages.map((p) => p.url)).not.toContain("https://example.com/blog");
    expect(snapshot.pages.length).toBeGreaterThan(1);
  });

  it("ignores a sitemap declared on another host", async () => {
    const pages = exampleSite();
    pages["https://example.com/robots.txt"] = {
      body: "Sitemap: https://cdn.other.com/sitemap.xml\n",
    };
    const { snapshot } = await collect(pages);
    expect(snapshot.sitemap?.url).toBe("https://example.com/sitemap.xml");
  });

  it("marks a sitemap index, a missing sitemap and an unreachable one", async () => {
    const index = exampleSite();
    index["https://example.com/sitemap.xml"] = {
      body: "<sitemapindex><sitemap><loc>https://example.com/post-sitemap.xml</loc></sitemap></sitemapindex>",
    };
    const a = await collect(index);
    expect(a.snapshot.sitemap).toMatchObject({
      kind: "sitemapindex",
      locations: ["https://example.com/post-sitemap.xml"],
    });
    expect(a.snapshot.pages.map((p) => p.url)).not.toContain(
      "https://example.com/post-sitemap.xml",
    );

    const missing = exampleSite();
    missing["https://example.com/sitemap.xml"] = { status: 404, body: "<urlset></urlset>" };
    expect((await collect(missing)).snapshot.sitemap).toMatchObject({
      status: 404,
      kind: "invalid",
    });

    const gone = exampleSite();
    delete gone["https://example.com/sitemap.xml"];
    const c = await collect(gone);
    expect(c.snapshot.sitemap).toBeNull();
    expect(c.snapshot.failures.map((f) => f.url)).toContain("https://example.com/sitemap.xml");
  });

  it("keeps non-HTML responses without a document", async () => {
    const pages = exampleSite();
    pages["https://example.com/blog"] = {
      headers: { "content-type": "application/json" },
      body: "{}",
    };
    const { snapshot } = await collect(pages);
    const blog = snapshot.pages.find((p) => p.url === "https://example.com/blog");
    expect(blog).toMatchObject({ html: "", document: null });
  });

  it("records probes that fail and DNS lookups that fail", async () => {
    const pages = exampleSite();
    delete pages["https://www.example.com/"];
    const site = fakeSite(pages);
    const down = err({ kind: "unavailable", message: "DNS down" } as const);
    const result = await collectSnapshot(target("https://example.com/"), {
      ...portsFor(site),
      dns: {
        resolveTxt: () => Promise.resolve(down),
        resolveMx: () => Promise.resolve(down),
        resolveAddresses: () => Promise.resolve(down),
      },
    });
    const snapshot = (result as { value: SiteSnapshot }).value;
    expect(snapshot.hostTwinProbe).toMatchObject({ finalUrl: null, status: null });
    expect(snapshot.hostTwinProbe?.error).toContain("not on the fake site");
    expect(snapshot.dns).toEqual({ hostname: "example.com", txt: null, mx: null, dmarc: null });
  });

  it("probes the bare domain when the site lives on www", async () => {
    const pages: Record<string, SitePage> = {
      "https://www.example.com/": { headers: HTML, body: html("<h1>Oi</h1>") },
      "https://www.example.com/robots.txt": { status: 404 },
      "https://www.example.com/sitemap.xml": { status: 404 },
      "http://www.example.com/": { status: 301, headers: { location: "https://www.example.com/" } },
      "https://example.com/": { status: 301, headers: { location: "https://www.example.com/" } },
    };
    const { snapshot } = await collect(pages, "https://www.example.com/");
    expect(snapshot.hostTwinProbe).toMatchObject({
      requestedUrl: "https://example.com/",
      finalUrl: "https://www.example.com/",
    });
    expect(snapshot.dns?.hostname).toBe("example.com");
  });

  it("records an internal page that fails", async () => {
    const pages = exampleSite();
    delete pages["https://example.com/servicos"];
    const { snapshot } = await collect(pages);
    expect(snapshot.failures.map((f) => f.url)).toContain("https://example.com/servicos");
  });
});

const certificate = {
  issuer: "Let's Encrypt",
  validFrom: new Date("2026-10-01T00:00:00Z"),
  validTo: new Date("2026-12-30T00:00:00Z"),
  protocol: "TLSv1.3",
  trusted: true,
  trustError: null,
};

describe("collectSnapshot — TLS certificate through the optional port", () => {
  it("records the certificate of the site's host", async () => {
    const asked: string[] = [];
    const tls: TlsInspector = {
      inspect: (hostname) => {
        asked.push(hostname);
        return Promise.resolve(ok(certificate));
      },
    };
    const { snapshot } = await collect(exampleSite(), undefined, undefined, { links: false, tls });
    expect(asked).toEqual(["example.com"]);
    expect(snapshot.tls).toEqual({
      kind: "inspected",
      certificate: {
        hostname: "example.com",
        issuer: "Let's Encrypt",
        validFrom: "2026-10-01T00:00:00.000Z",
        validTo: "2026-12-30T00:00:00.000Z",
        protocol: "TLSv1.3",
        trusted: true,
        trustError: null,
      },
    });
  });

  it("records why the certificate could not be read", async () => {
    const failing: TlsInspector = {
      inspect: () => Promise.resolve(err({ kind: "network", message: "ECONNRESET" })),
    };
    const broken: TlsInspector = {
      inspect: () => Promise.resolve(ok({ ...certificate, validTo: new Date("nonsense") })),
    };
    const failed = await collect(exampleSite(), undefined, undefined, {
      links: false,
      tls: failing,
    });
    expect(failed.snapshot.tls).toEqual({ kind: "failed", reason: "Network error: ECONNRESET" });
    const unreadable = await collect(exampleSite(), undefined, undefined, {
      links: false,
      tls: broken,
    });
    expect(unreadable.snapshot.tls).toEqual({
      kind: "failed",
      reason: "the certificate has unreadable dates",
    });
  });

  it("does not look for a certificate when the site does not end on https", async () => {
    const pages: Record<string, SitePage> = {
      "http://example.com/": { headers: HTML, body: html("<h1>Sem cadeado</h1>") },
    };
    const { snapshot } = await collect(pages);
    expect(snapshot.tls).toBeNull();
  });
});

describe("collectSnapshot — RDAP", () => {
  const shop = (): Record<string, SitePage> => ({
    "https://loja.example.com.br/": { headers: HTML, body: html("<h1>Loja</h1>") },
  });

  it("walks up from a subdomain to the registered domain", async () => {
    const pages = {
      ...shop(),
      "https://rdap.org/domain/loja.example.com.br": { status: 404 },
      "https://rdap.org/domain/example.com.br": {
        headers: JSON_HEADERS,
        body: rdapBody("2027-01-10T00:00:00Z"),
      },
    };
    const { snapshot, hits } = await collect(pages, "https://loja.example.com.br/");
    expect(snapshot.rdap).toEqual({
      domain: "example.com.br",
      expiresAt: "2027-01-10T00:00:00.000Z",
      error: null,
    });
    expect(hits.filter((h) => h.url.startsWith("https://rdap.org/"))).toHaveLength(2);
  });

  it(`gives up after ${String(MAX_RDAP_ATTEMPTS)} lookups or at two labels`, async () => {
    const deep: Record<string, SitePage> = {
      "https://a.b.c.example.com/": { headers: HTML, body: html("<h1>x</h1>") },
      "https://rdap.org/domain/a.b.c.example.com": { status: 404 },
      "https://rdap.org/domain/b.c.example.com": { status: 404 },
      "https://rdap.org/domain/c.example.com": { status: 404 },
    };
    const { snapshot, hits } = await collect(deep, "https://a.b.c.example.com/");
    expect(snapshot.rdap).toEqual({
      domain: "c.example.com",
      expiresAt: null,
      error: "RDAP has no record of c.example.com",
    });
    expect(hits.filter((h) => h.url.startsWith("https://rdap.org/"))).toHaveLength(3);

    const two: Record<string, SitePage> = {
      "https://example.com/": { headers: HTML, body: html("<h1>x</h1>") },
      "https://rdap.org/domain/example.com": { status: 404 },
    };
    expect((await collect(two, "https://example.com/")).snapshot.rdap?.error).toBe(
      "RDAP has no record of example.com",
    );
  });

  it.each([
    [{ status: 503 }, "RDAP answered HTTP 503"],
    [{ headers: JSON_HEADERS, body: "<html>" }, "RDAP answered something that is not JSON"],
  ])("records an RDAP answer it cannot use", async (route: SitePage, error) => {
    const pages = { ...shop(), "https://rdap.org/domain/loja.example.com.br": route };
    const { snapshot } = await collect(pages, "https://loja.example.com.br/");
    expect(snapshot.rdap?.expiresAt).toBeNull();
    expect(snapshot.rdap?.error).toContain(error);
  });

  it("records an RDAP server that cannot be reached, and skips RDAP for IP addresses", async () => {
    const { snapshot } = await collect(shop(), "https://loja.example.com.br/");
    expect(snapshot.rdap?.error).toContain("not on the fake site");
    const ip = { "https://93.184.215.14/": { headers: HTML, body: html("<h1>x</h1>") } };
    const { hits, snapshot: byIp } = await collect(ip, "https://93.184.215.14/");
    expect(byIp.rdap).toBeNull();
    expect(hits.some((h) => h.url.includes("rdap"))).toBe(false);
  });
});

describe("collectSnapshot — with the link check", () => {
  it("checks the links of the pages read after the collection", async () => {
    const pages: Record<string, SitePage> = {
      ...exampleSite(),
      "https://outro.com.br/": { status: 200 },
    };
    const { snapshot, hits } = await collect(pages, undefined, undefined, {});
    expect(snapshot.links?.results.find((r) => r.url === "https://outro.com.br/")).toMatchObject({
      kind: "external",
      method: "HEAD",
      status: 200,
    });
    expect(snapshot.links?.skippedByRobots).toEqual(["https://example.com/privado/segredo"]);
    expect(hits.some((h) => h.url.includes("/privado/"))).toBe(false);
  });

  it("accepts link ceilings", async () => {
    const { snapshot } = await collect(exampleSite(), undefined, undefined, {
      links: { maxExternal: 0 },
    });
    expect(snapshot.links?.skippedOverLimit.external).toBe(1);
  });
});
