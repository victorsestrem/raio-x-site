import type { Check, DnsSnapshot, Finding, SiteSnapshot, TlsSnapshot } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { page, probe, site } from "../test-helpers.js";
import { certificateCheck } from "./certificate.js";
import { cookiesCheck } from "./cookies.js";
import { cspCheck } from "./csp.js";
import { domainExpiryCheck } from "./domain-expiry.js";
import { emailAuthCheck } from "./email-auth.js";
import { formsCheck } from "./forms.js";
import { frameProtectionCheck } from "./frame-protection.js";
import { hstsCheck } from "./hsts.js";
import { httpsCheck } from "./https.js";
import { SECURITY_CHECKS } from "./index.js";
import { mixedContentCheck } from "./mixed-content.js";
import { serverVersionCheck } from "./server-version.js";
import { parseSetCookies } from "./shared.js";
import {
  contentTypeOptionsCheck,
  permissionsPolicyCheck,
  referrerPolicyCheck,
} from "./simple-headers.js";

const run = async (check: Check, snapshot: SiteSnapshot): Promise<readonly Finding[]> => {
  const result = await check.run(snapshot, undefined as never);
  if (!result.ok) throw new Error("checks never return an error");
  return result.value;
};

const statuses = async (check: Check, snapshot: SiteSnapshot): Promise<Record<string, string>> =>
  Object.fromEntries((await run(check, snapshot)).map((f) => [f.id, f.status]));

const evidence = async (check: Check, snapshot: SiteSnapshot, id: string): Promise<string> =>
  (await run(check, snapshot)).find((f) => f.id === id)?.evidence ?? "(missing)";

const runAll = async (snapshot: SiteSnapshot): Promise<Finding[]> =>
  (await Promise.all(SECURITY_CHECKS.map((check) => run(check, snapshot)))).flat();

const GOOD_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "strict-transport-security": "max-age=31536000; includeSubDomains; preload",
  "content-security-policy": "default-src 'self'; img-src 'self' https:; frame-ancestors 'self'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  server: "cloudflare",
  "set-cookie": "sessao=abc123SECRET; Path=/; Secure; HttpOnly; SameSite=Lax",
};

const BAD_HEADERS = {
  "content-type": "text/html",
  server: "Apache/2.4.29 (Ubuntu)",
  "x-powered-by": "PHP/7.2.1",
  "strict-transport-security": "max-age=300",
  "content-security-policy": "default-src * 'unsafe-inline'",
  "x-frame-options": "ALLOWALL",
  "x-content-type-options": "sniff",
  "referrer-policy": "unsafe-url",
  "set-cookie": "PHPSESSID=s3cr3tvalue; path=/\ntema=escuro; Secure; HttpOnly; SameSite=Strict",
};

const GOOD_HTML = `<html><body>
  <form action="/enviar" method="post"></form>
  <img src="https://example.com/logo.png"><script src="/app.js"></script>
</body></html>`;

const BAD_HTML = `<html><body>
  <form action="http://example.com/enviar" method="post"></form>
  <img src="http://example.com/logo.png"><script src="http://cdn.example.net/x.js"></script>
</body></html>`;

const tlsValidUntil = (
  validTo: string,
  extra: Partial<{ trusted: boolean; trustError: string | null; protocol: string | null }> = {},
): TlsSnapshot => ({
  kind: "inspected",
  certificate: {
    hostname: "example.com",
    issuer: "Let's Encrypt",
    validFrom: "2026-10-01T00:00:00.000Z",
    validTo,
    protocol: "TLSv1.3",
    trusted: true,
    trustError: null,
    ...extra,
  },
});

const dnsOf = (txt: readonly string[] | null, dmarc: readonly string[] | null): DnsSnapshot => ({
  hostname: "example.com",
  txt,
  mx: [],
  dmarc,
});

const good = site({
  pages: [page({ html: GOOD_HTML, headers: GOOD_HEADERS })],
  tls: tlsValidUntil("2027-06-01T00:00:00.000Z"),
  dns: dnsOf(
    ["v=spf1 include:_spf.google.com -all", "google-site-verification=x"],
    ["v=DMARC1; p=reject; rua=mailto:d@example.com"],
  ),
  rdap: { domain: "example.com", expiresAt: "2028-03-01T00:00:00.000Z", error: null },
});

const bad = site({
  pages: [page({ html: BAD_HTML, headers: BAD_HEADERS })],
  httpProbe: probe("http://example.com/", "http://example.com/"),
  tls: tlsValidUntil("2027-01-05T00:00:00.000Z", { protocol: "TLSv1.1" }),
  dns: dnsOf(["v=spf1 +all"], ["v=DMARC1; p=none"]),
  rdap: { domain: "example.com", expiresAt: "2027-01-05T00:00:00.000Z", error: null },
});

describe("security — a well-configured site", () => {
  it("passes every check (DKIM is information only)", async () => {
    const findings = await runAll(good);
    expect(findings.filter((f) => f.status !== "passed")).toEqual([]);
    expect(findings.find((f) => f.id === "security/dkim")).toMatchObject({ severity: "info" });
    expect(findings.length).toBeGreaterThanOrEqual(20);
  });
});

describe("security — a badly configured site", () => {
  it("fails what it should, and the findings read well", async () => {
    const findings = await runAll(bad);
    const failedIds = findings.filter((f) => f.status === "failed").map((f) => f.id);
    expect(failedIds.sort()).toEqual(
      [
        "security/certificate-expiring",
        "security/content-type-options",
        "security/cookie-flags",
        "security/cookie-secure",
        "security/csp-unsafe",
        "security/dmarc-none",
        "security/domain-expiring-soon",
        "security/form-http",
        "security/frame-protection",
        "security/hsts-weak",
        "security/http-redirect",
        "security/mixed-content",
        "security/permissions-policy",
        "security/referrer-policy",
        "security/server-version",
        "security/spf-permissive",
        "security/tls-protocol",
      ].sort(),
    );
    expect(findings.filter((f) => f.status === "failed")).toMatchSnapshot();
  });

  it("never quotes a cookie value, only its name", async () => {
    const all = JSON.stringify([...(await runAll(bad)), ...(await runAll(good))]);
    expect(all).not.toContain("s3cr3tvalue");
    expect(all).not.toContain("abc123SECRET");
    expect(await evidence(cookiesCheck, bad, "security/cookie-secure")).toBe(
      "Sem Secure: PHPSESSID",
    );
    expect(await evidence(cookiesCheck, bad, "security/cookie-flags")).toBe(
      "PHPSESSID (sem HttpOnly, sem SameSite)",
    );
  });
});

describe("security/https", () => {
  it("fails a start page on http and cannot judge without a page or a probe", async () => {
    const plain = site({ pages: [page({ url: "http://example.com/" })], httpProbe: null });
    expect(await statuses(httpsCheck, plain)).toEqual({
      "security/https": "failed",
      "security/http-redirect": "not-checked",
    });
    expect(await statuses(httpsCheck, site({ pages: [] }))).toEqual({
      "security/https": "not-checked",
    });
  });
});

describe("security/certificate", () => {
  it.each([
    [
      "expired",
      tlsValidUntil("2026-12-01T00:00:00.000Z"),
      { "security/certificate-expired": "failed" },
      "venceu há 17 dias",
    ],
    [
      "ending later today",
      tlsValidUntil("2026-12-18T20:00:00.000Z"),
      { "security/certificate-expired": "failed" },
      "(vence hoje)",
    ],
    [
      "ended earlier today",
      tlsValidUntil("2026-12-18T06:00:00.000Z"),
      { "security/certificate-expired": "failed" },
      "(venceu hoje)",
    ],
    [
      "untrusted",
      tlsValidUntil("2027-06-01T00:00:00.000Z", {
        trusted: false,
        trustError: "SELF_SIGNED_CERT_IN_CHAIN",
      }),
      {
        "security/certificate-expired": "passed",
        "security/certificate-untrusted": "failed",
        "security/certificate-expiring": "passed",
        "security/tls-protocol": "passed",
      },
      "SELF_SIGNED_CERT_IN_CHAIN",
    ],
    [
      "untrusted without a reason, no protocol",
      tlsValidUntil("2027-06-01T00:00:00.000Z", {
        trusted: false,
        trustError: null,
        protocol: null,
      }),
      {
        "security/certificate-expired": "passed",
        "security/certificate-untrusted": "failed",
        "security/certificate-expiring": "passed",
      },
      "certificado não reconhecido",
    ],
  ] as const)("%s", async (_label, tls, expected, shown) => {
    const snapshot = site({ tls });
    expect(await statuses(certificateCheck, snapshot)).toEqual(expected);
    expect(JSON.stringify(await run(certificateCheck, snapshot))).toContain(shown);
  });

  it("is not-checked without https, without the TLS port and when reading failed", async () => {
    for (const tls of [
      null,
      { kind: "unavailable", reason: "x" },
      { kind: "failed", reason: "ECONNRESET" },
    ] as const) {
      expect(await statuses(certificateCheck, site({ tls }))).toEqual({
        "security/certificate-expired": "not-checked",
      });
    }
    expect(
      await evidence(
        certificateCheck,
        site({ tls: { kind: "unavailable", reason: "x" } }),
        "security/certificate-expired",
      ),
    ).toContain("linha de comando");
  });
});

describe("security headers — edge cases", () => {
  const withHeaders = (headers: Record<string, string>, url = "https://example.com/") =>
    site({ pages: [page({ url, headers: { "content-type": "text/html", ...headers } })] });
  const none = withHeaders({});

  it("reports every missing header", async () => {
    expect(await statuses(hstsCheck, none)).toEqual({ "security/hsts-missing": "failed" });
    expect(await statuses(cspCheck, none)).toEqual({ "security/csp-missing": "failed" });
    expect(await statuses(frameProtectionCheck, none)).toEqual({
      "security/frame-protection": "failed",
    });
    expect(await evidence(frameProtectionCheck, none, "security/frame-protection")).toBe(
      "Sem frame-ancestors na CSP e sem X-Frame-Options.",
    );
    expect(await statuses(contentTypeOptionsCheck, none)).toEqual({
      "security/content-type-options": "failed",
    });
    expect(await statuses(referrerPolicyCheck, none)).toEqual({
      "security/referrer-policy": "failed",
    });
    expect(await statuses(permissionsPolicyCheck, none)).toEqual({
      "security/permissions-policy": "failed",
    });
    expect(await statuses(serverVersionCheck, none)).toEqual({
      "security/server-version": "passed",
    });
  });

  it("skips header checks on a site without https or without a start page", async () => {
    const plain = withHeaders({}, "http://example.com/");
    for (const check of [
      hstsCheck,
      cspCheck,
      frameProtectionCheck,
      contentTypeOptionsCheck,
      referrerPolicyCheck,
      permissionsPolicyCheck,
    ]) {
      expect(Object.values(await statuses(check, plain))).toEqual(["not-checked"]);
      expect(Object.values(await statuses(check, site({ pages: [] })))).toEqual(["not-checked"]);
    }
    expect(await statuses(serverVersionCheck, site({ pages: [] }))).toEqual({
      "security/server-version": "not-checked",
    });
  });

  it("reads HSTS max-age with quotes and flags a missing includeSubDomains", async () => {
    const snapshot = withHeaders({ "strict-transport-security": 'max-age="31536000"' });
    expect(await statuses(hstsCheck, snapshot)).toEqual({
      "security/hsts-missing": "passed",
      "security/hsts-weak": "failed",
    });
    expect(await evidence(hstsCheck, snapshot, "security/hsts-weak")).toContain(
      "sem includeSubDomains",
    );
    expect(
      await evidence(
        hstsCheck,
        withHeaders({ "strict-transport-security": "includeSubDomains" }),
        "security/hsts-weak",
      ),
    ).toContain("max-age=0");
  });

  it("accepts X-Frame-Options when the CSP has no frame-ancestors, and refuses frame-ancestors *", async () => {
    expect(
      await statuses(frameProtectionCheck, withHeaders({ "x-frame-options": "DENY" })),
    ).toEqual({ "security/frame-protection": "passed" });
    expect(
      await statuses(
        frameProtectionCheck,
        withHeaders({ "content-security-policy": "frame-ancestors *" }),
      ),
    ).toEqual({ "security/frame-protection": "failed" });
  });

  it("reads CSP directives case-insensitively, keeping the first of a repeated one", async () => {
    const policy = "SCRIPT-SRC 'self'; ; script-src *; style-src 'unsafe-inline'";
    expect(await statuses(cspCheck, withHeaders({ "content-security-policy": policy }))).toEqual({
      "security/csp-missing": "passed",
      "security/csp-unsafe": "passed",
    });
  });

  it("judges the last Referrer-Policy value", async () => {
    expect(
      await statuses(
        referrerPolicyCheck,
        withHeaders({ "referrer-policy": "unsafe-url, no-referrer" }),
      ),
    ).toEqual({ "security/referrer-policy": "passed" });
    expect(
      await statuses(
        referrerPolicyCheck,
        withHeaders({ "referrer-policy": "no-referrer-when-downgrade" }),
      ),
    ).toEqual({ "security/referrer-policy": "failed" });
  });
});

describe("security/cookies", () => {
  it("passes when no cookie is set and is not-checked without pages", async () => {
    expect(await statuses(cookiesCheck, site())).toEqual({
      "security/cookie-secure": "passed",
      "security/cookie-flags": "passed",
    });
    expect(await statuses(cookiesCheck, site({ pages: [] }))).toEqual({
      "security/cookie-secure": "not-checked",
    });
  });

  it("reports a cookie once across pages, and does not ask Secure of a cookie set over http", async () => {
    const cookie = { "set-cookie": "lang=pt; HttpOnly; SameSite=Lax" };
    const snapshot = site({
      pages: [
        page({ url: "http://example.com/", headers: cookie }),
        page({ url: "https://example.com/sobre", headers: cookie }),
      ],
    });
    expect(await statuses(cookiesCheck, snapshot)).toEqual({
      "security/cookie-secure": "passed",
      "security/cookie-flags": "passed",
    });
  });

  it("parses odd Set-Cookie lines without keeping any value", () => {
    expect(parseSetCookies("=v; Secure\nsemvalor; SameSite=\n\n  ")).toEqual([
      { name: "(sem nome)", secure: true, httpOnly: false, sameSite: null },
      { name: "semvalor", secure: false, httpOnly: false, sameSite: null },
    ]);
    expect(parseSetCookies(`${"n".repeat(80)}=x`)[0]?.name).toHaveLength(60);
  });
});

describe("security/forms and mixed content", () => {
  it("passes without forms, and is not-checked without HTML or without https pages", async () => {
    expect(await evidence(formsCheck, site(), "security/form-http")).toBe(
      "Nenhum formulário nas páginas lidas.",
    );
    expect(await statuses(formsCheck, site({ pages: [page({ notHtml: true })] }))).toEqual({
      "security/form-http": "not-checked",
    });
    expect(
      await statuses(mixedContentCheck, site({ pages: [page({ url: "http://example.com/" })] })),
    ).toEqual({
      "security/mixed-content": "not-checked",
    });
  });

  it("names the page and the kind of each http resource", async () => {
    expect(await evidence(mixedContentCheck, bad, "security/mixed-content")).toBe(
      "Por http://: imagem http://example.com/logo.png em /, script http://cdn.example.net/x.js em /",
    );
  });
});

describe("security/email-auth", () => {
  it("fails without SPF or DMARC, and with two SPF records", async () => {
    expect(await statuses(emailAuthCheck, site({ dns: dnsOf(["outra-coisa"], []) }))).toEqual({
      "security/spf-missing": "failed",
      "security/dmarc-missing": "failed",
      "security/dkim": "passed",
    });
    const two = site({ dns: dnsOf(["v=spf1 -all", "V=SPF1 ~all"], ["v=DMARC1; p=quarantine"]) });
    expect(await statuses(emailAuthCheck, two)).toMatchObject({
      "security/spf-missing": "failed",
      "security/spf-permissive": "passed",
      "security/dmarc-none": "passed",
    });
  });

  it("calls a neutral ?all a low problem, apart from the permissive +all", async () => {
    const neutral = site({
      dns: dnsOf(["v=spf1 include:_spf.google.com ?all"], ["v=DMARC1; p=reject"]),
    });
    expect(await statuses(emailAuthCheck, neutral)).toMatchObject({
      "security/spf-permissive": "passed",
      "security/spf-neutral": "failed",
    });
    const strict = site({
      dns: dnsOf(["v=spf1 include:_spf.google.com -all"], ["v=DMARC1; p=reject"]),
    });
    expect(await statuses(emailAuthCheck, strict)).toMatchObject({
      "security/spf-neutral": "passed",
    });
  });

  it("treats a bare 'all' as permissive and a DMARC without p= as none", async () => {
    const snapshot = site({
      dns: dnsOf(["v=spf1 a mx all"], ["v=DMARC1; rua=mailto:x@example.com"]),
    });
    expect(await statuses(emailAuthCheck, snapshot)).toMatchObject({
      "security/spf-permissive": "failed",
      "security/dmarc-none": "failed",
    });
  });

  it("is not-checked when DNS failed", async () => {
    expect(await statuses(emailAuthCheck, site({ dns: null }))).toEqual({
      "security/spf-missing": "not-checked",
      "security/dmarc-missing": "not-checked",
      "security/dkim": "passed",
    });
    expect(await statuses(emailAuthCheck, site({ dns: dnsOf(null, null) }))).toMatchObject({
      "security/spf-missing": "not-checked",
    });
  });
});

describe("security/domain-expiry", () => {
  const expiring = (expiresAt: string | null, error: string | null = null) =>
    site({ rdap: { domain: "example.com", expiresAt, error } });

  it.each([
    [
      "2026-12-01T00:00:00.000Z",
      { "security/domain-expiring-soon": "failed" },
      "venceu há 17 dias",
    ],
    [
      "2027-02-01T00:00:00.000Z",
      { "security/domain-expiring-soon": "passed", "security/domain-expiring": "failed" },
      "faltam 45 dias",
    ],
  ] as const)("expires %s", async (date, expected, shown) => {
    expect(await statuses(domainExpiryCheck, expiring(date))).toEqual(expected);
    expect(
      await evidence(domainExpiryCheck, expiring(date), "security/domain-expiring-soon"),
    ).toContain(shown);
  });

  it("is not-checked without RDAP, after a failed lookup or without a published date", async () => {
    for (const snapshot of [
      site({ rdap: null }),
      expiring(null, "RDAP answered HTTP 503"),
      expiring(null),
    ]) {
      expect(await statuses(domainExpiryCheck, snapshot)).toEqual({
        "security/domain-expiring-soon": "not-checked",
      });
    }
  });
});
