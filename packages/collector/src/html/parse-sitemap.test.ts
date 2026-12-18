import { describe, expect, it } from "vitest";

import { parseSitemap } from "./parse-sitemap.js";

describe("parseSitemap", () => {
  it("reads a urlset", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
        <url><loc> https://example.com/ </loc><lastmod>2026-12-01</lastmod></url>
        <url><loc>https://example.com/a?x=1&amp;y=2</loc></url>
        <url><loc></loc></url>
      </urlset>`;
    expect(parseSitemap(xml)).toEqual({
      kind: "urlset",
      locations: ["https://example.com/", "https://example.com/a?x=1&y=2"],
    });
  });

  it("reads a sitemap index, with a namespace prefix", () => {
    const xml = `<sm:sitemapindex xmlns:sm="http://www.sitemaps.org/schemas/sitemap/0.9">
      <sm:sitemap><sm:loc>https://example.com/posts.xml</sm:loc></sm:sitemap></sm:sitemapindex>`;
    expect(parseSitemap(xml)).toEqual({
      kind: "sitemapindex",
      locations: ["https://example.com/posts.xml"],
    });
  });

  it.each(["<html><body>Not found</body></html>", "", "just text"])(
    "marks %j as invalid",
    (body) => {
      expect(parseSitemap(body)).toEqual({ kind: "invalid", locations: [] });
    },
  );
});
