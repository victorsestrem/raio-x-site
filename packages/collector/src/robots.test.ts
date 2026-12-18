import { describe, expect, it } from "vitest";

import {
  isAllowedByRobots,
  normalizeRobotsPath,
  parseRobots,
  robotsPatternMatches,
} from "./robots.js";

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

  it("matches the product token exactly, never as a substring", () => {
    const robots =
      "User-agent: *\nDisallow: /private\n\nUser-agent: x\nAllow: /\n\nUser-agent:\nAllow: /\n";
    expect(allowed(robots, "/private")).toBe(false);
  });

  it("matches encoded and raw non-ASCII paths alike", () => {
    expect(allowed("User-agent: *\nDisallow: /café\n", "/caf%C3%A9/menu")).toBe(false);
    expect(allowed("User-agent: *\nDisallow: /caf%c3%a9\n", "/caf%C3%A9")).toBe(false);
    expect(allowed("User-agent: *\nDisallow: /%41dmin\n", "/Admin")).toBe(false);
    expect(normalizeRobotsPath("/a%2fb%7e")).toBe("/a%2Fb~");
  });

  it("stays fast on hostile patterns and ignores oversized ones", () => {
    const evil = `User-agent: *\nDisallow: /${"*a".repeat(200)}$\nDisallow: /${"x".repeat(600)}\n`;
    const started = performance.now();
    expect(allowed(evil, `/${"a".repeat(5000)}b`)).toBe(true);
    expect(performance.now() - started).toBeLessThan(200);
    expect(parseRobots(evil).rules).toHaveLength(1);
  });

  it("caps the number of rules", () => {
    const many = `User-agent: *\n${"Disallow: /x\n".repeat(1500)}`;
    expect(parseRobots(many).rules).toHaveLength(1000);
  });

  it.each([
    ["/a*c", "/abc", true],
    ["/a*c", "/ab", false],
    ["/a*c$", "/abcc", true],
    ["/a*c$", "/abcd", false],
    ["/*", "/", true],
    ["/x$", "/x", true],
    ["/x$", "/xy", false],
    ["/a*b*c", "/aXbYc", true],
    ["/a*b*c", "/aXcYb", false],
    ["/ab*b$", "/ab", false],
  ])("pattern %s on %s → %s", (pattern, path, expected) => {
    expect(robotsPatternMatches(pattern, path)).toBe(expected);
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

describe("parseRobots — hostile input stays fast", () => {
  it.each([
    ["50 000 spaces and tabs before garbage", `${" \t".repeat(25_000)}lixo\u2028sem dois-pontos`],
    ["50 000 # before a line separator", `${"#".repeat(50_000)}\u2028x`],
    ["50 000 # after a rule", `Disallow: /a${"#".repeat(50_000)}\u2028`],
    ["a 1 MB line of colons", `User-agent: *\nDisallow: ${":".repeat(1_000_000)}`],
  ])("parses %s in well under a second", (_label, line) => {
    const started = performance.now();
    const robots = parseRobots(`User-agent: *\n${line}\nDisallow: /privado/\n`);
    expect(performance.now() - started).toBeLessThan(250);
    expect(isAllowedByRobots(robots, "/privado/x")).toBe(false);
  });

  it("still strips comments", () => {
    const robots = parseRobots("User-agent: * # todos\nDisallow: /a # comentário\n#Disallow: /b");
    expect(isAllowedByRobots(robots, "/a")).toBe(false);
    expect(isAllowedByRobots(robots, "/b")).toBe(true);
  });
});
