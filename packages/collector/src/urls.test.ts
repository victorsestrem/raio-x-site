import { describe, expect, it } from "vitest";

import { hostTwin, isHtmlContentType, isInternalPage, normalizePageUrl } from "./urls.js";

describe("normalizePageUrl", () => {
  it.each([
    ["https://example.com/a#x", "https://example.com/a"],
    ["https://example.com/a?utm_source=x&utm_campaign=y", "https://example.com/a"],
    ["https://example.com/a?page=2&gclid=abc&fbclid=1", "https://example.com/a?page=2"],
    ["https://example.com/a?q=1", "https://example.com/a?q=1"],
  ])("%s → %s", (input, expected) => {
    expect(normalizePageUrl(input)).toBe(expected);
  });

  it.each(["mailto:a@b.com", "ftp://example.com/", "not a url"])("rejects %s", (input) => {
    expect(normalizePageUrl(input)).toBeNull();
  });
});

describe("isInternalPage", () => {
  it("keeps same-host pages and drops files and other hosts", () => {
    expect(isInternalPage("https://example.com/sobre", "example.com")).toBe(true);
    expect(isInternalPage("https://example.com/foto.JPG", "example.com")).toBe(false);
    expect(isInternalPage("https://www.example.com/", "example.com")).toBe(false);
  });
});

describe("hostTwin", () => {
  it("switches between www and the bare domain", () => {
    expect(hostTwin("example.com")).toBe("www.example.com");
    expect(hostTwin("www.example.com")).toBe("example.com");
  });
});

describe("isHtmlContentType", () => {
  it("recognizes HTML by Content-Type, or by content when the header is missing", () => {
    expect(isHtmlContentType("text/html; charset=utf-8", "")).toBe(true);
    expect(isHtmlContentType("application/xhtml+xml", "")).toBe(true);
    expect(isHtmlContentType("application/json", "<x>")).toBe(false);
    expect(isHtmlContentType(undefined, "  <!doctype html>")).toBe(true);
    expect(isHtmlContentType(undefined, "{}")).toBe(false);
  });
});
