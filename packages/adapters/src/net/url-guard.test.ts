import { describe, expect, it } from "vitest";

import { checkUrlIsPublic } from "./url-guard.js";

describe("checkUrlIsPublic", () => {
  it.each([
    "https://example.com/",
    "http://www.example.com.br/contato",
    "https://8.8.8.8/",
    "https://[2606:4700:4700::1111]/",
    "https://example.com:443/",
  ])("accepts %s", (url) => {
    expect(checkUrlIsPublic(url).ok).toBe(true);
  });

  it.each([
    ["http://127.0.0.1/", "private or reserved"],
    ["http://2130706433/", "private or reserved"], // 127.0.0.1 as an integer
    ["http://0x7f.0.0.1/", "private or reserved"],
    ["http://0177.0.0.1/", "private or reserved"],
    ["http://169.254.169.254/latest/meta-data/", "private or reserved"],
    ["http://10.0.0.5/", "private or reserved"],
    ["http://192.168.0.1/", "private or reserved"],
    ["http://[::1]/", "private or reserved"],
    ["http://[::ffff:10.0.0.1]/", "private or reserved"],
    ["http://[fd00::1]/", "private or reserved"],
    ["http://localhost/", "internal host name"],
    ["http://LOCALHOST./", "internal host name"],
    ["http://app.localhost/", "internal host name"],
    ["http://printer.local/", "internal host name"],
    ["http://metadata.google.internal/", "internal host name"],
    ["http://router.home.arpa/", "internal host name"],
    ["http://intranet/", "not a public domain"],
    ["ftp://example.com/", "Only http and https"],
    ["file:///etc/passwd", "Only http and https"],
    ["https://user:pw@example.com/", "credentials"],
    ["https://example.com:8080/", "standard web ports"],
    ["https://example.com:22/", "standard web ports"],
  ])("refuses %s", (url, reason) => {
    const result = checkUrlIsPublic(url);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("blocked");
      expect(JSON.stringify(result.error)).toContain(reason);
    }
  });

  it("reports a malformed URL as invalid", () => {
    expect(checkUrlIsPublic("not a url")).toMatchObject({
      ok: false,
      error: { kind: "invalid-url" },
    });
  });
});
