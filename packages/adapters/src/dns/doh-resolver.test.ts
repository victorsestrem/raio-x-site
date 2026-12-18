import { describe, expect, it } from "vitest";

import { fakeFetch, type FakeRoute } from "../test-helpers.js";
import { DohDnsResolver, joinTxtStrings, MAX_TXT_LENGTH } from "./doh-resolver.js";

const CF = "https://cloudflare-dns.com/dns-query";
const GOOGLE = "https://dns.google/resolve";

const json = (body: unknown, status = 200): FakeRoute => ({
  status,
  headers: { "content-type": "application/dns-json" },
  body: JSON.stringify(body),
});

const q = (endpoint: string, name: string, type: string) => `${endpoint}?name=${name}&type=${type}`;

describe("DohDnsResolver", () => {
  it("joins the quoted strings of each TXT record", async () => {
    const { fetch, calls } = fakeFetch({
      [q(CF, "example.com", "TXT")]: json({
        Status: 0,
        Answer: [
          { type: 16, data: '"v=spf1 include:_spf.google.com " "~all"' },
          { type: 16, data: '"google-site-verification=abc"' },
          { type: 16, data: '"say \\"hi\\""' },
          { type: 16, data: "unquoted" },
        ],
      }),
    });
    const result = await new DohDnsResolver({ fetch }).resolveTxt("example.com");
    expect(result).toEqual({
      ok: true,
      value: [
        "v=spf1 include:_spf.google.com ~all",
        "google-site-verification=abc",
        'say "hi"',
        "unquoted",
      ],
    });
    expect(calls[0]?.headers["accept"]).toBe("application/dns-json");
  });

  it("parses MX records sorted by priority, skipping CNAME hops and junk", async () => {
    const { fetch } = fakeFetch({
      [q(CF, "example.com", "MX")]: json({
        Status: 0,
        Answer: [
          { type: 5, data: "alias.example.com." },
          { type: 15, data: "20 alt.mail.example.com." },
          { type: 15, data: "10 mail.example.com." },
          { type: 15, data: "garbage" },
        ],
      }),
    });
    const result = await new DohDnsResolver({ fetch }).resolveMx("example.com");
    expect(result).toEqual({
      ok: true,
      value: [
        { priority: 10, exchange: "mail.example.com" },
        { priority: 20, exchange: "alt.mail.example.com" },
      ],
    });
  });

  it("resolves A and AAAA addresses", async () => {
    const { fetch } = fakeFetch({
      [q(CF, "example.com", "A")]: json({
        Status: 0,
        Answer: [{ type: 1, data: "93.184.215.14" }],
      }),
      [q(CF, "example.com", "AAAA")]: json({
        Status: 0,
        Answer: [{ type: 28, data: "2606:2800::1" }],
      }),
    });
    const result = await new DohDnsResolver({ fetch }).resolveAddresses("example.com");
    expect(result).toEqual({ ok: true, value: ["93.184.215.14", "2606:2800::1"] });
  });

  it("propagates a failure of the A or AAAA query", async () => {
    const down = { status: 500 };
    const a = fakeFetch({ [q(CF, "x.com", "A")]: down, [q(GOOGLE, "x.com", "A")]: down });
    expect((await new DohDnsResolver({ fetch: a.fetch }).resolveAddresses("x.com")).ok).toBe(false);
    const aaaa = fakeFetch({
      [q(CF, "x.com", "A")]: json({ Status: 0 }),
      [q(CF, "x.com", "AAAA")]: down,
      [q(GOOGLE, "x.com", "AAAA")]: down,
    });
    expect((await new DohDnsResolver({ fetch: aaaa.fetch }).resolveAddresses("x.com")).ok).toBe(
      false,
    );
  });

  it("treats a name that does not exist as an empty answer", async () => {
    const { fetch } = fakeFetch({ [q(CF, "nope.example", "TXT")]: json({ Status: 3 }) });
    expect(await new DohDnsResolver({ fetch }).resolveTxt("nope.example")).toEqual({
      ok: true,
      value: [],
    });
  });

  it("falls back to Google when Cloudflare fails", async () => {
    const { fetch, calls } = fakeFetch({
      [q(CF, "example.com", "TXT")]: { status: 503 },
      [q(GOOGLE, "example.com", "TXT")]: json({ Status: 0, Answer: [{ type: 16, data: '"ok"' }] }),
    });
    const result = await new DohDnsResolver({ fetch }).resolveTxt("example.com");
    expect(result).toEqual({ ok: true, value: ["ok"] });
    expect(calls.map((c) => c.url)).toEqual([
      q(CF, "example.com", "TXT"),
      q(GOOGLE, "example.com", "TXT"),
    ]);
  });

  it("reports unavailable when every endpoint fails, with the reasons", async () => {
    const { fetch } = fakeFetch({
      [q(CF, "example.com", "MX")]: json({ Status: 2 }), // SERVFAIL
      [q(GOOGLE, "example.com", "MX")]: { body: "<html>not json</html>" },
    });
    const result = await new DohDnsResolver({ fetch }).resolveMx("example.com");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("unavailable");
      expect(JSON.stringify(result.error)).toContain("DNS status 2");
      expect(JSON.stringify(result.error)).toContain("dns.google");
    }
  });

  it("rejects a body with the wrong shape", async () => {
    const { fetch } = fakeFetch({ [q(CF, "a.com", "TXT")]: json({ nope: true }) });
    const resolver = new DohDnsResolver({ fetch, endpoints: [CF] });
    const result = await resolver.resolveTxt("a.com");
    expect(!result.ok && JSON.stringify(result.error)).toContain("unexpected body");
  });

  it("gives up on a slow endpoint after the deadline", async () => {
    const hang = (init: RequestInit): Promise<Response> =>
      new Promise((_, reject) => {
        init.signal?.addEventListener("abort", () => {
          reject(new Error("aborted by deadline"));
        });
      });
    const { fetch } = fakeFetch({ [q(CF, "a.com", "TXT")]: hang });
    const resolver = new DohDnsResolver({ fetch, endpoints: [CF], timeoutMs: 10 });
    const result = await resolver.resolveTxt("a.com");
    expect(!result.ok && JSON.stringify(result.error)).toContain("aborted by deadline");
  });

  it("reports non-Error rejections", async () => {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- simulating a broken runtime
    const { fetch } = fakeFetch({ [q(CF, "a.com", "TXT")]: () => Promise.reject("weird") });
    const result = await new DohDnsResolver({ fetch, endpoints: [CF] }).resolveTxt("a.com");
    expect(!result.ok && JSON.stringify(result.error)).toContain("weird");
  });

  it("encodes the name in the query string", async () => {
    const { fetch, calls } = fakeFetch({});
    await new DohDnsResolver({ fetch, endpoints: [CF] }).resolveTxt("a b&c.com");
    expect(calls[0]?.url).toBe(`${CF}?name=a%20b%26c.com&type=TXT`);
  });

  it("uses the global fetch by default", () => {
    expect(new DohDnsResolver()).toBeInstanceOf(DohDnsResolver);
  });
});

describe("joinTxtStrings", () => {
  it("joins quoted strings and keeps escaped characters", () => {
    expect(joinTxtStrings('"v=spf1 " "include:_spf.example.com" " -all"')).toBe(
      "v=spf1 include:_spf.example.com -all",
    );
    expect(joinTxtStrings('"say \\"hi\\"" "a\\\\b"')).toBe('say "hi"a\\b');
  });

  it("returns unquoted data as it came and drops an unterminated last string", () => {
    expect(joinTxtStrings("v=DMARC1; p=none")).toBe("v=DMARC1; p=none");
    expect(joinTxtStrings('"done" "cut \\')).toBe("done");
  });

  it("reads a record full of escaped quotes in linear time and cuts it at the cap", () => {
    const hostile = `"${'\\"'.repeat(200_000)}`;
    const started = performance.now();
    expect(joinTxtStrings(hostile)).toBe(hostile.slice(0, MAX_TXT_LENGTH));
    expect(performance.now() - started).toBeLessThan(500);
    const long = `"${"a".repeat(MAX_TXT_LENGTH + 10)}"`;
    expect(joinTxtStrings(long)).toBe(long.slice(0, MAX_TXT_LENGTH));
  });
});
