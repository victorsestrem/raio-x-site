import { describe, expect, it } from "vitest";

import { parseTargetUrl } from "./target-url.js";

describe("parseTargetUrl — accepted and normalized", () => {
  it.each([
    ["https://example.com", "https://example.com/"],
    ["http://example.com/", "http://example.com/"],
    ["  https://example.com.br/contato  ", "https://example.com.br/contato"],
    ["example.com", "https://example.com/"],
    ["www.exemplo.com.br/servicos?x=1", "https://www.exemplo.com.br/servicos?x=1"],
    ["HTTPS://EXAMPLE.COM/Path", "https://example.com/Path"],
    ["https://example.com:443/", "https://example.com/"],
    ["http://example.com:80/", "http://example.com/"],
    ["http://example.com:443/", "http://example.com:443/"],
    ["https://example.com/#section", "https://example.com/"],
    ["https://café.com.br/", "https://xn--caf-dma.com.br/"],
  ])("%j → %s", (input, href) => {
    const result = parseTargetUrl(input);
    expect(result).toMatchObject({ ok: true, value: { href } });
  });

  it("exposes origin and hostname", () => {
    expect(parseTargetUrl("https://Sub.Example.com/a")).toEqual({
      ok: true,
      value: {
        href: "https://sub.example.com/a",
        origin: "https://sub.example.com",
        hostname: "sub.example.com",
      },
    });
  });
});

describe("parseTargetUrl — rejected", () => {
  it.each([
    ["", "Type the address"],
    ["   ", "Type the address"],
    ["ftp://example.com/", "Only http and https"],
    ["javascript:alert(1)", "Only http and https"],
    ["file:///etc/passwd", "Only http and https"],
    ["data:text/html,hi", "Only http and https"],
    ["https://user:secret@example.com/", "user name and password"],
    ["https://user@example.com/", "user name and password"],
    ["https://example.com:8080/", "standard web ports"],
    ["example.com:22", "standard web ports"],
    ["https://exa mple.com/", "does not look like a web address"],
    ["http://", "does not look like a web address"],
    [`https://example.com/${"a".repeat(2048)}`, "longer than 2048"],
  ])("%j", (input, reason) => {
    const result = parseTargetUrl(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid-url");
      expect(result.error.kind === "invalid-url" && result.error.reason).toContain(reason);
    }
  });

  it.each([undefined, null, 42, {}])("non-string input %j", (input) => {
    expect(parseTargetUrl(input).ok).toBe(false);
  });
});
