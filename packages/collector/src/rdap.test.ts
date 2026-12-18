import { describe, expect, it } from "vitest";

import { parentDomain, parseRdapExpiration, registrableGuess } from "./rdap.js";
import { rdapBody } from "./test-helpers.js";

describe("registrableGuess", () => {
  it.each([
    ["www.example.com", "example.com"],
    ["Loja.Example.com.br.", "loja.example.com.br"],
    ["example.com", "example.com"],
    ["93.184.215.14", null],
    ["[2606:2800::1]", null],
    ["intranet", null],
  ])("%s → %s", (host, expected) => {
    expect(registrableGuess(host)).toBe(expected);
  });
});

describe("parentDomain", () => {
  it("drops one label until two are left", () => {
    expect(parentDomain("loja.example.com.br")).toBe("example.com.br");
    expect(parentDomain("example.com")).toBeNull();
  });
});

describe("parseRdapExpiration", () => {
  it("reads the expiration event as ISO 8601", () => {
    expect(parseRdapExpiration(rdapBody("2027-03-01T12:00:00Z"))).toEqual({
      ok: true,
      value: "2027-03-01T12:00:00.000Z",
    });
  });

  it("returns null when the registry publishes no expiration", () => {
    expect(parseRdapExpiration(rdapBody(null))).toEqual({ ok: true, value: null });
    expect(parseRdapExpiration(JSON.stringify({ events: "nope" }))).toEqual({
      ok: true,
      value: null,
    });
    expect(parseRdapExpiration(JSON.stringify({ events: [null, 3] }))).toEqual({
      ok: true,
      value: null,
    });
  });

  it.each([
    ["not json", "not JSON"],
    ["[1,2]", "unexpected body"],
    ['{"events":[{"eventAction":"expiration","eventDate":"soon"}]}', "unreadable"],
    ['{"events":[{"eventAction":"expiration"}]}', "unreadable"],
  ])("refuses %s", (body, message) => {
    const result = parseRdapExpiration(body);
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).toContain(message);
  });
});
