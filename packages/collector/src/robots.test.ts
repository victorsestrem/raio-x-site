import { describe, expect, it } from "vitest";

import { isAllowedByRobots, parseRobots } from "./robots.js";

const allowed = (robots: string, path: string) => isAllowedByRobots(parseRobots(robots), path);

describe("parseRobots / isAllowedByRobots", () => {
  it("allows everything with an empty file or an empty Disallow", () => {
    expect(allowed("", "/anything")).toBe(true);
    expect(allowed("User-agent: *\nDisallow:\n", "/anything")).toBe(true);
  });

  it("applies the * group", () => {
    const robots = "User-agent: *\nDisallow: /admin/\nDisallow: /tmp\n";
    expect(allowed(robots, "/admin/users")).toBe(false);
    expect(allowed(robots, "/tmp.html")).toBe(false);
    expect(allowed(robots, "/blog")).toBe(true);
  });

  it("prefers our own group over *", () => {
    const robots = "User-agent: *\nDisallow: /\n\nUser-agent: RaioXSite\nDisallow: /private\n";
    expect(allowed(robots, "/blog")).toBe(true);
    expect(allowed(robots, "/private/x")).toBe(false);
  });

  it("merges several user-agent lines into one group", () => {
    const robots = "User-agent: Googlebot\nUser-agent: raioxsite\nDisallow: /x\n";
    expect(allowed(robots, "/x")).toBe(false);
  });

  it("ignores groups for other bots", () => {
    expect(allowed("User-agent: Googlebot\nDisallow: /\n", "/page")).toBe(true);
  });

  it("lets the longest rule win, and Allow win a tie", () => {
    const robots =
      "User-agent: *\nDisallow: /shop\nAllow: /shop/public\nAllow: /tie\nDisallow: /tie\n";
    expect(allowed(robots, "/shop/cart")).toBe(false);
    expect(allowed(robots, "/shop/public/item")).toBe(true);
    expect(allowed(robots, "/tie")).toBe(true);
  });

  it("supports * wildcards and the $ anchor", () => {
    const robots = "User-agent: *\nDisallow: /*.php$\nDisallow: /*?sessionid=\n";
    expect(allowed(robots, "/index.php")).toBe(false);
    expect(allowed(robots, "/index.php?x=1")).toBe(true);
    expect(allowed(robots, "/cart?sessionid=1")).toBe(false);
  });

  it("ignores comments, blank lines, unknown keys and CRLF", () => {
    const robots =
      "# hello\r\nUser-agent: * # everyone\r\nCrawl-delay: 10\r\nnot a rule\r\nDisallow: /x # no\r\n";
    expect(allowed(robots, "/x")).toBe(false);
  });

  it("ignores rules before any user-agent line", () => {
    expect(allowed("Disallow: /\nUser-agent: *\nAllow: /\n", "/a")).toBe(true);
  });

  it("collects Sitemap lines", () => {
    const robots =
      "Sitemap: https://example.com/a.xml\nUser-agent: *\nSitemap: https://example.com/b.xml\nSitemap:\n";
    expect(parseRobots(robots).sitemaps).toEqual([
      "https://example.com/a.xml",
      "https://example.com/b.xml",
    ]);
  });
});
