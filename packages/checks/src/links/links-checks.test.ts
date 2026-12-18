import type { Check, Finding, LinkResult, SiteSnapshot } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { page, site, sitemap } from "../test-helpers.js";
import { externalBrokenCheck } from "./external-broken.js";
import { LINKS_CHECKS } from "./index.js";
import { internalBrokenCheck } from "./internal-broken.js";
import { pagesNotFoundCheck } from "./pages-not-found.js";
import { redirectChainsCheck } from "./redirect-chains.js";
import { resourcesBrokenCheck } from "./resources-broken.js";

const run = async (check: Check, snapshot: SiteSnapshot): Promise<readonly Finding[]> => {
  const result = await check.run(snapshot, undefined as never);
  if (!result.ok) throw new Error("checks never return an error");
  return result.value;
};

const statuses = async (check: Check, snapshot: SiteSnapshot): Promise<Record<string, string>> =>
  Object.fromEntries((await run(check, snapshot)).map((f) => [f.id, f.status]));

const evidence = async (check: Check, snapshot: SiteSnapshot): Promise<string> =>
  (await run(check, snapshot))[0]?.evidence ?? "(missing)";

const link = (
  url: string,
  kind: LinkResult["kind"],
  status: number | null,
  extra: Partial<LinkResult> = {},
): LinkResult => ({
  url,
  kind,
  foundOn: "https://example.com/",
  method: "HEAD",
  status,
  finalUrl: status === null ? null : url,
  redirects: 0,
  errorKind: null,
  error: null,
  ...extra,
});

const withLinks = (results: LinkResult[], overrides: Partial<SiteSnapshot> = {}): SiteSnapshot =>
  site({
    links: {
      results,
      skippedOverLimit: { internal: 0, external: 0, resource: 0 },
      skippedByRobots: [],
    },
    ...overrides,
  });

const healthy = withLinks([
  link("https://example.com/sobre", "internal", 200),
  link("https://example.com/antigo", "internal", 200, { redirects: 1 }),
  link("https://parceiro.com.br/", "external", 405, { method: "GET", status: 200 }),
  link("https://example.com/logo.png", "resource", 200),
]);

const broken = withLinks([
  link("https://example.com/sumiu", "internal", 404),
  link("https://example.com/caiu", "internal", 500, { foundOn: "https://example.com/contato?x=1" }),
  link("https://example.com/longe", "internal", 200, { redirects: 3 }),
  link("https://example.com/lento", "internal", null, {
    errorKind: "timeout",
    error: "Timed out after 10000 ms",
  }),
  link("https://parceiro-antigo.com.br/", "external", null, {
    errorKind: "network",
    error: "getaddrinfo ENOTFOUND",
  }),
  link("https://example.com/falta.png", "resource", 404),
]);

describe("links — a healthy site", () => {
  it("passes every check", async () => {
    const findings = (await Promise.all(LINKS_CHECKS.map((c) => run(c, healthy)))).flat();
    expect(findings.map((f) => [f.id, f.status])).toEqual([
      ["links/internal-broken", "passed"],
      ["links/pages-not-found", "passed"],
      ["links/resources-broken", "passed"],
      ["links/external-broken", "passed"],
      ["links/redirect-chains", "passed"],
    ]);
    expect(findings[0]?.evidence).toBe("2 links internos conferidos, nenhum quebrado.");
  });
});

describe("links — a site with broken links", () => {
  it("names each broken link, its status and the page that shows it", async () => {
    expect(await evidence(internalBrokenCheck, broken)).toBe(
      "https://example.com/sumiu (404) em /, https://example.com/caiu (500) em /contato?x=1. Fora da conta: 1 sem resposta a tempo ou não pedidos.",
    );
    expect(await evidence(externalBrokenCheck, broken)).toBe(
      "https://parceiro-antigo.com.br/ (não responde) em /",
    );
    expect(await evidence(resourcesBrokenCheck, broken)).toBe(
      "https://example.com/falta.png (404) em /",
    );
    expect(await evidence(redirectChainsCheck, broken)).toBe("/longe (3 saltos)");
  });

  it("never calls a timeout broken, and says what was left out", async () => {
    const snapshot = withLinks(
      [link("https://example.com/lento", "internal", null, { errorKind: "timeout" })],
      {
        links: {
          results: [link("https://example.com/lento", "internal", null, { errorKind: "blocked" })],
          skippedOverLimit: { internal: 7, external: 0, resource: 0 },
          skippedByRobots: [],
        },
      },
    );
    expect(await statuses(internalBrokenCheck, snapshot)).toEqual({
      "links/internal-broken": "passed",
    });
    expect(await evidence(internalBrokenCheck, snapshot)).toBe(
      "0 links internos conferidos, nenhum quebrado; 1 sem resposta a tempo ou não pedidos; 7 além do limite desta análise.",
    );
  });

  it("is not-checked when links were not checked in this run", async () => {
    for (const check of [internalBrokenCheck, externalBrokenCheck, resourcesBrokenCheck]) {
      expect(Object.values(await statuses(check, site({ links: null })))).toEqual(["not-checked"]);
    }
  });
});

describe("links — sites that turn robots away", () => {
  const shielded = withLinks([
    link("https://www.linkedin.com/company/padaria", "external", 999),
    link("https://www.instagram.com/padaria", "external", 429),
    link("https://protegido.com.br/", "external", 403),
    link("https://sumiu.com.br/", "external", 404),
    link("https://cdn.terceiro.net/app.js", "resource", 403),
    link("https://example.com/area-do-cliente", "internal", 401),
  ]);

  it("never calls 401, 403, 429 or 999 broken, and says they were not checked", async () => {
    const external = await run(externalBrokenCheck, shielded);
    expect(external[0]).toMatchObject({ status: "failed" });
    expect(external[0]?.evidence).toBe(
      "https://sumiu.com.br/ (404) em /. Fora da conta: 3 recusaram a conferência automática (401, 403, 429 ou 999): abra à mão para ter certeza.",
    );
    expect(await statuses(resourcesBrokenCheck, shielded)).toEqual({
      "links/resources-broken": "passed",
    });
    expect(await evidence(resourcesBrokenCheck, shielded)).toBe(
      "0 arquivos conferidos, nenhum quebrado; 1 recusou a conferência automática (401, 403, 429 ou 999): abra à mão para ter certeza.",
    );
    expect(await statuses(internalBrokenCheck, shielded)).toEqual({
      "links/internal-broken": "passed",
    });
  });
});

describe("links/pages-not-found", () => {
  it("reports pages that answered an error, says when they are in the sitemap, and does not count a broken link twice", async () => {
    const snapshot = withLinks([link("https://example.com/sumiu", "internal", 404)], {
      pages: [
        page(),
        page({ url: "https://example.com/sumiu", status: 404 }),
        page({ url: "https://example.com/velha", status: 410 }),
        page({ url: "https://example.com/erro", status: 500 }),
      ],
      sitemap: sitemap({ locations: ["https://example.com/velha"] }),
    });
    expect(await evidence(pagesNotFoundCheck, snapshot)).toBe(
      "/velha (410, está no sitemap), /erro (500)",
    );
  });

  it("never calls a page that turned the robot away an error, and says it was not checked", async () => {
    const shielded = site({
      pages: [
        page(),
        page({ url: "https://example.com/painel", status: 403 }),
        page({ url: "https://example.com/busca", status: 429 }),
        page({ url: "https://example.com/sumiu", status: 404 }),
      ],
      links: null,
    });
    expect(await evidence(pagesNotFoundCheck, shielded)).toBe(
      "/sumiu (404). Fora da conta: 2 recusaram a conferência automática (401, 403, 429 ou 999): abra à mão para ter certeza.",
    );
    const onlyShielded = site({
      pages: [page(), page({ url: "https://example.com/painel", status: 403 })],
      links: null,
    });
    expect(await statuses(pagesNotFoundCheck, onlyShielded)).toEqual({
      "links/pages-not-found": "passed",
    });
    expect(await evidence(pagesNotFoundCheck, onlyShielded)).toBe(
      "1 página(s) lida(s), todas abrem. Fora da conta: 1 recusou a conferência automática (401, 403, 429 ou 999): abra à mão para ter certeza.",
    );
  });

  it("works without the link check and without a sitemap, and needs at least one page", async () => {
    const snapshot = site({
      pages: [page(), page({ url: "https://example.com/x", status: 404 })],
      sitemap: null,
      links: null,
    });
    expect(await evidence(pagesNotFoundCheck, snapshot)).toBe("/x (404)");
    expect(await statuses(pagesNotFoundCheck, site({ pages: [] }))).toEqual({
      "links/pages-not-found": "not-checked",
    });
  });
});

describe("links/redirect-chains", () => {
  it("looks at the pages read too, and needs at least one page", async () => {
    const chained = {
      ...page({ url: "https://example.com/" }),
      requestedUrl: "http://example.com/a",
      redirects: ["1", "2", "3"],
    };
    expect(await evidence(redirectChainsCheck, site({ pages: [chained], links: null }))).toBe(
      "/a (3 saltos)",
    );
    expect(await statuses(redirectChainsCheck, site({ pages: [] }))).toEqual({
      "links/redirect-chains": "not-checked",
    });
  });
});
