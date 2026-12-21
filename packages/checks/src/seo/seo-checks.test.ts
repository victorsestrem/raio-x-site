import type { Check, Finding, SiteSnapshot } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import {
  BAD_HOME,
  GOOD_ABOUT,
  GOOD_HOME,
  page,
  probe,
  robots,
  site,
  sitemap,
} from "../test-helpers.js";
import { canonicalCheck } from "./canonical.js";
import { duplicatesCheck } from "./duplicates.js";
import { faviconCheck } from "./favicon.js";
import { headingsCheck } from "./headings.js";
import { htmlLangCheck } from "./html-lang.js";
import { httpsAndWwwCheck } from "./https-and-www.js";
import { SEO_CHECKS } from "./index.js";
import { metaDescriptionCheck } from "./meta-description.js";
import { noindexCheck } from "./noindex.js";
import { robotsTxtCheck } from "./robots-txt.js";
import { sitemapCheck } from "./sitemap.js";
import { socialPreviewCheck } from "./social-preview.js";
import { structuredDataCheck } from "./structured-data.js";
import { titleCheck } from "./title.js";

const run = async (check: Check, snapshot: SiteSnapshot): Promise<readonly Finding[]> => {
  const result = await check.run(snapshot, undefined as never);
  if (!result.ok) throw new Error("checks never return an error");
  return result.value;
};

/** `{ "seo/title-missing": "passed", … }` — the shape most tests assert on. */
const statuses = async (check: Check, snapshot: SiteSnapshot): Promise<Record<string, string>> =>
  Object.fromEntries((await run(check, snapshot)).map((f) => [f.id, f.status]));

const evidence = async (
  check: Check,
  snapshot: SiteSnapshot,
  id: string,
): Promise<string | undefined> => (await run(check, snapshot)).find((f) => f.id === id)?.evidence;

const good = site({
  pages: [page({ html: GOOD_HOME }), page({ url: "https://example.com/sobre", html: GOOD_ABOUT })],
});
const bad = site({ pages: [page({ html: BAD_HOME })] });
const notHtml = site({ pages: [page({ notHtml: true })] });
const withHtml = (html: string) => site({ pages: [page({ html })] });

describe("seo/title", () => {
  it("passes on good pages", async () => {
    expect(await statuses(titleCheck, good)).toEqual({
      "seo/title-missing": "passed",
      "seo/title-length": "passed",
    });
  });

  it("fails when a page has no title, and does not judge length without any title", async () => {
    expect(await statuses(titleCheck, bad)).toEqual({ "seo/title-missing": "failed" });
    expect(await evidence(titleCheck, bad, "seo/title-missing")).toBe("Sem <title>: /");
  });

  it.each([
    ["short", "Oi", "(2)"],
    ["long", "x".repeat(61), "(61)"],
  ])("fails a %s title and shows its length", async (_label, title, shown) => {
    const snapshot = withHtml(`<title>${title}</title>`);
    expect(await statuses(titleCheck, snapshot)).toEqual({
      "seo/title-missing": "passed",
      "seo/title-length": "failed",
    });
    expect(await evidence(titleCheck, snapshot, "seo/title-length")).toContain(shown);
  });

  it("cannot judge when no page is HTML", async () => {
    expect(await statuses(titleCheck, notHtml)).toEqual({ "seo/title-missing": "not-checked" });
  });

  it("ignores pages that did not answer 2xx", async () => {
    const snapshot = site({
      pages: [page({ html: GOOD_HOME }), page({ url: "https://example.com/x", status: 404 })],
    });
    expect(await statuses(titleCheck, snapshot)).toMatchObject({ "seo/title-missing": "passed" });
  });
});

describe("seo/meta-description", () => {
  it("passes on good pages", async () => {
    expect(await statuses(metaDescriptionCheck, good)).toEqual({
      "seo/meta-description-missing": "passed",
      "seo/meta-description-length": "passed",
    });
  });

  it("fails a short description", async () => {
    expect(await statuses(metaDescriptionCheck, bad)).toEqual({
      "seo/meta-description-missing": "passed",
      "seo/meta-description-length": "failed",
    });
  });

  it("fails a missing description and a long one", async () => {
    expect(await statuses(metaDescriptionCheck, withHtml("<title>x</title>"))).toEqual({
      "seo/meta-description-missing": "failed",
    });
    const long = withHtml(`<meta name="description" content="${"a".repeat(161)}">`);
    expect(await evidence(metaDescriptionCheck, long, "seo/meta-description-length")).toContain(
      "(161)",
    );
  });

  it("cannot judge without HTML", async () => {
    expect(await statuses(metaDescriptionCheck, notHtml)).toEqual({
      "seo/meta-description-missing": "not-checked",
    });
  });
});

describe("seo/headings", () => {
  it("passes with one h1 and levels in order", async () => {
    expect(await statuses(headingsCheck, good)).toEqual({
      "seo/h1": "passed",
      "seo/heading-order": "passed",
    });
  });

  it("fails without h1 and with a skipped level", async () => {
    expect(await statuses(headingsCheck, bad)).toEqual({
      "seo/h1": "failed",
      "seo/heading-order": "failed",
    });
    expect(await evidence(headingsCheck, bad, "seo/h1")).toBe("Páginas: / (0 h1)");
    expect(await evidence(headingsCheck, bad, "seo/heading-order")).toBe("Saltos: / (h2 → h4)");
  });

  it("fails with two h1", async () => {
    expect(await evidence(headingsCheck, withHtml("<h1>a</h1><h1>b</h1>"), "seo/h1")).toBe(
      "Páginas: / (2 h1)",
    );
  });

  it("allows going back up any number of levels", async () => {
    const snapshot = withHtml("<h1>a</h1><h2>b</h2><h3>c</h3><h2>d</h2><h1>e</h1>");
    expect(await statuses(headingsCheck, snapshot)).toMatchObject({
      "seo/heading-order": "passed",
    });
  });

  it("cannot judge without HTML", async () => {
    expect(await statuses(headingsCheck, notHtml)).toEqual({ "seo/h1": "not-checked" });
  });
});

describe("seo/html-lang", () => {
  it("passes and shows the language", async () => {
    expect(await evidence(htmlLangCheck, good, "seo/html-lang")).toBe('lang="pt-BR"');
  });

  it("fails without lang", async () => {
    expect(await statuses(htmlLangCheck, bad)).toEqual({ "seo/html-lang": "failed" });
  });

  it("cannot judge without HTML", async () => {
    expect(await statuses(htmlLangCheck, notHtml)).toEqual({ "seo/html-lang": "not-checked" });
  });
});

describe("seo/canonical", () => {
  it("passes with absolute same-host canonicals", async () => {
    expect(await statuses(canonicalCheck, good)).toEqual({
      "seo/canonical-missing": "passed",
      "seo/canonical-invalid": "passed",
    });
  });

  it("fails a relative canonical", async () => {
    expect(await statuses(canonicalCheck, bad)).toMatchObject({
      "seo/canonical-invalid": "failed",
    });
    expect(await evidence(canonicalCheck, bad, "seo/canonical-invalid")).toBe(
      "/ (relativo: /inicio)",
    );
  });

  it("fails a canonical on another domain or malformed", async () => {
    const other = withHtml('<link rel="canonical" href="https://template-site.com/">');
    expect(await evidence(canonicalCheck, other, "seo/canonical-invalid")).toContain(
      "aponta para template-site.com",
    );
    const broken = withHtml('<link rel="canonical" href="https://[nope">');
    expect(await evidence(canonicalCheck, broken, "seo/canonical-invalid")).toContain("inválido");
  });

  it("fails a missing canonical", async () => {
    expect(await statuses(canonicalCheck, withHtml("<p>x</p>"))).toEqual({
      "seo/canonical-missing": "failed",
      "seo/canonical-invalid": "passed",
    });
  });

  it("cannot judge without HTML", async () => {
    expect(await statuses(canonicalCheck, notHtml)).toEqual({
      "seo/canonical-missing": "not-checked",
    });
  });
});

describe("seo/noindex", () => {
  it("passes without robots meta, or with index", async () => {
    expect(await statuses(noindexCheck, good)).toEqual({ "seo/noindex": "passed" });
    expect(await evidence(noindexCheck, good, "seo/noindex")).toContain("padrão");
    const indexed = withHtml('<meta name="robots" content="index, follow">');
    expect(await statuses(noindexCheck, indexed)).toEqual({ "seo/noindex": "passed" });
  });

  it("fails a noindex meta, a 'none' meta and a noindex header", async () => {
    expect(await statuses(noindexCheck, bad)).toEqual({ "seo/noindex": "failed" });
    expect(await statuses(noindexCheck, withHtml('<meta name="robots" content="none">'))).toEqual({
      "seo/noindex": "failed",
    });
    const header = site({
      pages: [page({ html: GOOD_HOME, headers: { "x-robots-tag": "noindex" } })],
    });
    expect(await evidence(noindexCheck, header, "seo/noindex")).toBe("X-Robots-Tag: noindex");
  });

  it("cannot judge when the start page is not HTML", async () => {
    expect(await statuses(noindexCheck, notHtml)).toEqual({ "seo/noindex": "not-checked" });
    expect(await statuses(noindexCheck, site({ pages: [] }))).toEqual({
      "seo/noindex": "not-checked",
    });
  });
});

describe("seo/robots-txt", () => {
  it("passes when robots.txt exists and allows Google", async () => {
    expect(await statuses(robotsTxtCheck, good)).toEqual({
      "seo/robots-txt-missing": "passed",
      "seo/robots-txt-blocks-all": "passed",
    });
  });

  it("fails a missing robots.txt", async () => {
    expect(await statuses(robotsTxtCheck, site({ robotsTxt: robots("", 404) }))).toEqual({
      "seo/robots-txt-missing": "failed",
    });
  });

  it("fails a robots.txt that blocks everything, or one that errors", async () => {
    const all = site({ robotsTxt: robots("User-agent: *\nDisallow: /\n") });
    expect(await statuses(robotsTxtCheck, all)).toMatchObject({
      "seo/robots-txt-blocks-all": "failed",
    });
    const google = site({ robotsTxt: robots("User-agent: Googlebot\nDisallow: /\n") });
    expect(await statuses(robotsTxtCheck, google)).toMatchObject({
      "seo/robots-txt-blocks-all": "failed",
    });
    const error = site({ robotsTxt: robots("", 503) });
    expect(await statuses(robotsTxtCheck, error)).toEqual({
      "seo/robots-txt-missing": "passed",
      "seo/robots-txt-blocks-all": "failed",
    });
  });

  it.each([401, 403, 429, 999])(
    "cannot judge a robots.txt that turns robots away (%i), instead of calling it missing or broken",
    async (status) => {
      const shielded = site({ robotsTxt: robots("Forbidden", status) });
      expect(await statuses(robotsTxtCheck, shielded)).toEqual({
        "seo/robots-txt-missing": "not-checked",
      });
      expect(await evidence(robotsTxtCheck, shielded, "seo/robots-txt-missing")).toContain(
        "recusou a conferência automática",
      );
    },
  );

  it("cannot judge when robots.txt could not be fetched", async () => {
    expect(await statuses(robotsTxtCheck, site({ robotsTxt: null }))).toEqual({
      "seo/robots-txt-missing": "not-checked",
    });
  });
});

describe("seo/sitemap", () => {
  it("passes a valid urlset and a sitemap index", async () => {
    expect(await statuses(sitemapCheck, good)).toEqual({
      "seo/sitemap-missing": "passed",
      "seo/sitemap-invalid": "passed",
    });
    const index = site({
      sitemap: sitemap({ kind: "sitemapindex", locations: ["https://example.com/a.xml"] }),
    });
    expect(await evidence(sitemapCheck, index, "seo/sitemap-invalid")).toBe(
      "1 sitemap(s) listado(s).",
    );
  });

  it("fails a missing sitemap", async () => {
    expect(
      await statuses(
        sitemapCheck,
        site({ sitemap: sitemap({ status: 404, kind: "invalid", locations: [] }) }),
      ),
    ).toEqual({
      "seo/sitemap-missing": "failed",
    });
  });

  it("fails a sitemap that is not XML, or is empty", async () => {
    const html = site({ sitemap: sitemap({ kind: "invalid", locations: [] }) });
    expect(await statuses(sitemapCheck, html)).toMatchObject({ "seo/sitemap-invalid": "failed" });
    const empty = site({ sitemap: sitemap({ locations: [] }) });
    expect(await evidence(sitemapCheck, empty, "seo/sitemap-invalid")).toContain("nenhum <loc>");
  });

  it("cannot judge a sitemap behind a bot shield (403), instead of calling it missing", async () => {
    const shielded = site({ sitemap: sitemap({ status: 403, kind: "invalid", locations: [] }) });
    expect(await statuses(sitemapCheck, shielded)).toEqual({
      "seo/sitemap-missing": "not-checked",
    });
    expect(await evidence(sitemapCheck, shielded, "seo/sitemap-missing")).toContain("403");
  });

  it("cannot judge when the sitemap could not be fetched", async () => {
    expect(await statuses(sitemapCheck, site({ sitemap: null }))).toEqual({
      "seo/sitemap-missing": "not-checked",
    });
  });
});

describe("seo/https-and-www", () => {
  it("passes when http goes to https and www converges", async () => {
    expect(await statuses(httpsAndWwwCheck, good)).toEqual({
      "seo/https-redirect": "passed",
      "seo/www-unreachable": "passed",
      "seo/www-duplicate": "passed",
    });
  });

  it("fails when http stays on http", async () => {
    const snapshot = site({ httpProbe: probe("http://example.com/", "http://example.com/") });
    expect(await statuses(httpsAndWwwCheck, snapshot)).toMatchObject({
      "seo/https-redirect": "failed",
    });
  });

  it("fails when www and the bare domain are two sites", async () => {
    const snapshot = site({
      hostTwinProbe: probe("https://www.example.com/", "https://www.example.com/"),
    });
    expect(await statuses(httpsAndWwwCheck, snapshot)).toMatchObject({
      "seo/www-duplicate": "failed",
    });
  });

  it("fails when the twin host does not open or errors", async () => {
    const down = site({
      hostTwinProbe: probe("https://www.example.com/", null, null, "Network error: ENOTFOUND"),
    });
    expect(await statuses(httpsAndWwwCheck, down)).toMatchObject({
      "seo/www-unreachable": "failed",
    });
    expect(await evidence(httpsAndWwwCheck, down, "seo/www-unreachable")).toContain("ENOTFOUND");
    const error = site({
      hostTwinProbe: probe("https://www.example.com/", "https://www.example.com/", 502),
    });
    expect(await evidence(httpsAndWwwCheck, error, "seo/www-unreachable")).toContain("status 502");
  });

  it("cannot judge a twin host that turns robots away (403), instead of calling it down", async () => {
    const shielded = site({
      hostTwinProbe: probe("https://www.example.com/", "https://www.example.com/", 403),
    });
    expect(await statuses(httpsAndWwwCheck, shielded)).toEqual({
      "seo/https-redirect": "passed",
      "seo/www-unreachable": "not-checked",
    });
    expect(await evidence(httpsAndWwwCheck, shielded, "seo/www-unreachable")).toContain(
      "abra à mão",
    );
  });

  it("cannot judge what was not probed or failed to connect", async () => {
    const snapshot = site({ httpProbe: null, hostTwinProbe: null });
    expect(await statuses(httpsAndWwwCheck, snapshot)).toEqual({
      "seo/https-redirect": "not-checked",
      "seo/www-unreachable": "not-checked",
    });
    const refused = site({
      httpProbe: probe("http://example.com/", null, null, "Network error: refused"),
    });
    expect(await evidence(httpsAndWwwCheck, refused, "seo/https-redirect")).toBe(
      "Network error: refused",
    );
  });

  it("falls back to the target URL when there is no page", async () => {
    const snapshot = site({ pages: [] });
    expect(await statuses(httpsAndWwwCheck, snapshot)).toMatchObject({
      "seo/www-duplicate": "passed",
    });
  });
});

describe("seo/social-preview", () => {
  it("passes with complete Open Graph and a Twitter card", async () => {
    expect(await statuses(socialPreviewCheck, good)).toEqual({
      "seo/open-graph": "passed",
      "seo/twitter-card": "passed",
    });
  });

  it("lists what is missing and flags a relative image", async () => {
    expect(await statuses(socialPreviewCheck, bad)).toEqual({
      "seo/open-graph": "failed",
      "seo/twitter-card": "failed",
    });
    expect(await evidence(socialPreviewCheck, bad, "seo/open-graph")).toBe(
      "falta og:title; falta og:description; og:image não é um endereço completo (/og.jpg)",
    );
  });

  it("cannot judge without HTML", async () => {
    expect(await statuses(socialPreviewCheck, notHtml)).toEqual({
      "seo/open-graph": "not-checked",
    });
  });
});

describe("seo/favicon", () => {
  it("passes with an icon link and fails without", async () => {
    expect(await statuses(faviconCheck, good)).toEqual({ "seo/favicon": "passed" });
    expect(await statuses(faviconCheck, bad)).toEqual({ "seo/favicon": "failed" });
    expect(await statuses(faviconCheck, notHtml)).toEqual({ "seo/favicon": "not-checked" });
  });
});

describe("seo/structured-data", () => {
  it("passes valid JSON-LD", async () => {
    expect(await statuses(structuredDataCheck, good)).toEqual({
      "seo/structured-data-missing": "passed",
      "seo/structured-data-invalid": "passed",
    });
  });

  it("fails broken JSON", async () => {
    expect(await statuses(structuredDataCheck, bad)).toMatchObject({
      "seo/structured-data-invalid": "failed",
    });
    expect(await evidence(structuredDataCheck, bad, "seo/structured-data-invalid")).toBe(
      "/ (JSON inválido)",
    );
  });

  it("fails JSON without @type, and accepts arrays and @graph", async () => {
    const untyped = withHtml('<script type="application/ld+json">{"name":"x"}</script>');
    expect(await evidence(structuredDataCheck, untyped, "seo/structured-data-invalid")).toBe(
      "/ (sem @type)",
    );
    const graph = withHtml(
      '<script type="application/ld+json">[{"@type":"Organization"},{"@graph":[]}]</script>',
    );
    expect(await statuses(structuredDataCheck, graph)).toMatchObject({
      "seo/structured-data-invalid": "passed",
    });
    const scalar = withHtml('<script type="application/ld+json">42</script>');
    expect(await statuses(structuredDataCheck, scalar)).toMatchObject({
      "seo/structured-data-invalid": "failed",
    });
  });

  it("fails without JSON-LD and cannot judge without HTML", async () => {
    expect(await statuses(structuredDataCheck, withHtml("<p>x</p>"))).toEqual({
      "seo/structured-data-missing": "failed",
    });
    expect(await statuses(structuredDataCheck, notHtml)).toEqual({
      "seo/structured-data-missing": "not-checked",
    });
  });
});

describe("seo/duplicates", () => {
  it("passes when every page has its own title and description", async () => {
    expect(await statuses(duplicatesCheck, good)).toEqual({
      "seo/duplicate-titles": "passed",
      "seo/duplicate-descriptions": "passed",
    });
  });

  it("fails repeated titles and descriptions", async () => {
    const snapshot = site({
      pages: [
        page({ html: GOOD_HOME }),
        page({ url: "https://example.com/a", html: GOOD_HOME }),
        page({ url: "https://example.com/b", html: GOOD_HOME }),
      ],
    });
    expect(await statuses(duplicatesCheck, snapshot)).toEqual({
      "seo/duplicate-titles": "failed",
      "seo/duplicate-descriptions": "failed",
    });
    expect(await evidence(duplicatesCheck, snapshot, "seo/duplicate-titles")).toBe(
      "“Padaria Pão Quente — pães artesanais em Curitiba” em /, /a, /b",
    );
  });

  it("reports nothing with a single page, or two URLs of the same page", async () => {
    expect(await run(duplicatesCheck, withHtml(GOOD_HOME))).toEqual([]);
    const sameTwice = site({ pages: [page({ html: GOOD_HOME }), page({ html: GOOD_HOME })] });
    expect(await run(duplicatesCheck, sameTwice)).toEqual([]);
  });

  it("ignores pages without title", async () => {
    const snapshot = site({
      pages: [page({ html: "<p>a</p>" }), page({ url: "https://example.com/b", html: "<p>b</p>" })],
    });
    expect(await statuses(duplicatesCheck, snapshot)).toMatchObject({
      "seo/duplicate-titles": "passed",
    });
  });
});

describe("SEO_CHECKS", () => {
  it("has unique check ids and unique finding ids, all in the seo area", async () => {
    const ids = SEO_CHECKS.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const findings = (await Promise.all(SEO_CHECKS.map((c) => run(c, bad)))).flat();
    expect(findings.every((f) => f.area === "seo" && /^seo\/[a-z0-9-]+$/.test(f.id))).toBe(true);
    expect(findings.every((f) => f.whyItMatters.length > 20 && f.howToFix.length > 20)).toBe(true);
  });

  it("keeps the findings of a good and a bad site stable", async () => {
    const all = async (snapshot: SiteSnapshot) =>
      (await Promise.all(SEO_CHECKS.map((c) => run(c, snapshot)))).flat().map((f) => ({
        id: f.id,
        severity: f.severity,
        status: f.status,
        title: f.title,
        evidence: f.evidence,
      }));
    expect(await all(good)).toMatchSnapshot("good site");
    expect(await all(bad)).toMatchSnapshot("bad site");
  });
});
