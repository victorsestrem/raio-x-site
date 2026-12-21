import type { Check, Finding, SiteSnapshot } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { page, site } from "../test-helpers.js";
import { cmsCheck } from "./cms.js";
import { hostingCheck } from "./hosting.js";
import { TECH_STACK_CHECKS } from "./index.js";
import { librariesCheck, versionInPath, versionInQuery } from "./libraries.js";

const run = async (check: Check, snapshot: SiteSnapshot): Promise<Finding> => {
  const result = await check.run(snapshot, undefined as never);
  if (!result.ok || result.value.length !== 1) throw new Error("one finding expected");
  return result.value[0]!;
};

const withPage = (html: string, headers: Record<string, string> = {}): SiteSnapshot =>
  site({ pages: [page({ html, headers: { "content-type": "text/html", ...headers } })] });

describe("tech-stack — every finding is information, never a score", () => {
  it("is passed + info, with evidence, and not-checked without pages", async () => {
    const snapshot = withPage('<meta name="generator" content="WordPress 6.4.2">', {
      server: "nginx/1.24.0",
    });
    for (const check of TECH_STACK_CHECKS) {
      const finding = await run(check, snapshot);
      expect(finding).toMatchObject({ status: "passed", severity: "info", area: "tech-stack" });
      expect(finding.evidence).not.toBe("");
      expect((await run(check, site({ pages: [] }))).status).toBe("not-checked");
    }
  });
});

describe("tech-stack/cms", () => {
  it.each([
    [
      "WordPress by generator",
      '<meta name="generator" content="WordPress 6.4.2">',
      {},
      "Plataforma: WordPress 6.4.2",
      'WordPress: <meta name="generator" content="WordPress 6.4.2">',
    ],
    [
      "WordPress by wp-content",
      '<link rel="stylesheet" href="/wp-content/themes/x/style.css">',
      {},
      "Plataforma: WordPress",
      "WordPress: arquivo https://example.com/wp-content/themes/x/style.css",
    ],
    [
      "Wix",
      "<p>x</p>",
      { "x-wix-request-id": "1" },
      "Plataforma: Wix",
      "Wix: cabeçalho x-wix-request-id",
    ],
    [
      "Wix by generator",
      '<meta name="generator" content="Wix.com Website Builder">',
      {},
      "Plataforma: Wix",
      'Wix: <meta name="generator" content="Wix.com Website Builder">',
    ],
    [
      "Shopify",
      '<script src="https://cdn.shopify.com/s/files/x.js"></script>',
      {},
      "Plataforma: Shopify",
      "Shopify: arquivo https://cdn.shopify.com/s/files/x.js",
    ],
    [
      "Squarespace",
      "<p>x</p>",
      { server: "Squarespace" },
      "Plataforma: Squarespace",
      "Squarespace: server: Squarespace",
    ],
    [
      "Webflow",
      '<html data-wf-site="abc"><p>x</p>',
      {},
      "Plataforma: Webflow",
      "Webflow: atributo data-wf-site no HTML",
    ],
    [
      "Drupal",
      "<p>x</p>",
      { "x-generator": "Drupal 10 (https://www.drupal.org)" },
      "Plataforma: Drupal 10",
      "Drupal: x-generator: Drupal 10 (https://www.drupal.org)",
    ],
    [
      "Joomla",
      '<meta name="generator" content="Joomla! - Open Source Content Management">',
      {},
      "Plataforma: Joomla",
      'Joomla: <meta name="generator" content="Joomla! - Open Source Content Management">',
    ],
    [
      "Ghost",
      '<meta name="generator" content="Ghost 5.75">',
      {},
      "Plataforma: Ghost 5.75",
      'Ghost: <meta name="generator" content="Ghost 5.75">',
    ],
    [
      "Next.js",
      '<script src="/_next/static/chunks/main.js"></script>',
      { "x-powered-by": "Next.js" },
      "Plataforma: Next.js",
      "Next.js: arquivo https://example.com/_next/static/chunks/main.js",
    ],
  ] as const)("detects %s, with proof", async (_label, html, headers, title, proof) => {
    const finding = await run(cmsCheck, withPage(html, headers));
    expect(finding.title).toBe(title);
    expect(finding.evidence).toBe(proof);
  });

  it("detects nothing without a signature", async () => {
    const finding = await run(cmsCheck, withPage('<p>Olá</p><a href="/wordpress-dicas">blog</a>'));
    expect(finding.title).toBe("Plataforma do site não identificada");
    expect(finding.evidence).toContain("Nenhuma assinatura");
  });

  it("does not take a name that only contains a platform's domain for that platform", async () => {
    for (const generator of ["NotWix.company", "Builder for Wix.com.br clones"]) {
      const finding = await run(
        cmsCheck,
        withPage(`<meta name="generator" content="${generator}">`),
      );
      expect(finding.title).toBe("Plataforma do site não identificada");
    }
    const impostor = await run(
      hostingCheck,
      withPage("<p>x</p>", { server: "GitHub.com.example.net" }),
    );
    expect(impostor.title).toBe("Servidor e CDN não identificados");
  });

  it("cleans a hostile generator before it reaches the title", async () => {
    const finding = await run(
      cmsCheck,
      withPage('<meta name="generator" content="WordPress 6.4\u001b[2J">'),
    );
    // eslint-disable-next-line no-control-regex -- asserting control characters are gone
    expect(finding.title + finding.evidence).not.toMatch(/\u001b/);
  });
});

describe("tech-stack/hosting", () => {
  it.each([
    [{ server: "cloudflare", "cf-ray": "1" }, "Servidor e CDN: Cloudflare"],
    [{ "x-vercel-id": "gru1::abc" }, "Servidor e CDN: Vercel"],
    [{ server: "Netlify" }, "Servidor e CDN: Netlify"],
    [{ via: "1.1 abc.cloudfront.net (CloudFront)" }, "Servidor e CDN: Amazon CloudFront"],
    [{ "x-fastly-request-id": "1" }, "Servidor e CDN: Fastly"],
    [{ server: "GitHub.com" }, "Servidor e CDN: GitHub Pages"],
    [{ server: "nginx/1.24.0" }, "Servidor e CDN: nginx 1.24.0"],
    [{ server: "Apache" }, "Servidor e CDN: Apache"],
    [{ server: "LiteSpeed" }, "Servidor e CDN: LiteSpeed"],
    [{ server: "Microsoft-IIS/10.0" }, "Servidor e CDN: Microsoft IIS 10.0"],
  ])("reads %j", async (headers, title) => {
    expect((await run(hostingCheck, withPage("<p>x</p>", headers))).title).toBe(title);
  });

  it("lists several at once and says when the headers tell nothing", async () => {
    const both = await run(
      hostingCheck,
      withPage("<p>x</p>", { server: "nginx", "x-amz-cf-id": "1" }),
    );
    expect(both.title).toBe("Servidor e CDN: Amazon CloudFront, nginx");
    expect((await run(hostingCheck, withPage("<p>x</p>"))).title).toBe(
      "Servidor e CDN não identificados",
    );
  });
});

describe("tech-stack/libraries", () => {
  it("reads versions only from what the file address says", async () => {
    const html = [
      '<script src="/wp-includes/js/jquery/jquery.min.js?ver=3.7.1"></script>',
      '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.2/dist/css/bootstrap.min.css">',
      '<script src="https://unpkg.com/vue.global.prod.js"></script>',
    ].join("");
    const finding = await run(librariesCheck, withPage(html));
    expect(finding.title).toBe("Bibliotecas: jQuery 3.7.1, Bootstrap 5.3.2, Vue");
    expect(finding.evidence).toContain("Vue: arquivo https://unpkg.com/vue.global.prod.js");
  });

  it.each([
    ["https://code.jquery.com/jquery-3.6.0.min.js", "jquery", "3.6.0"],
    ["https://cdnjs.cloudflare.com/ajax/libs/jquery/3.5.1/jquery.min.js", "jquery", "3.5.1"],
    ["https://example.com/js/jquery.min.js?v=1.12.4", "jquery", null],
    ["https://example.com/js/jquery.min.js", "jquery", null],
  ])("versionInPath(%s)", (url, name, version) => {
    expect(versionInPath(url, name)).toBe(version);
  });

  it("reads a version in the query string only when it looks like one", () => {
    expect(versionInQuery("https://example.com/js/jquery.min.js?v=1.12.4")).toBe("1.12.4");
    expect(versionInQuery("https://example.com/js/jquery.min.js?ver=abc")).toBeNull();
    expect(versionInQuery("https://example.com/js/jquery.min.js")).toBeNull();
  });

  it("finds nothing in a page without known libraries", async () => {
    expect((await run(librariesCheck, withPage('<script src="/app.js"></script>'))).title).toBe(
      "Nenhuma biblioteca conhecida identificada",
    );
  });
});
