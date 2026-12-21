import {
  err,
  maskKey,
  ok,
  type BrowserConsoleEntry,
  type Check,
  type Finding,
  type Ports,
  type PublicVulnerability,
  type SiteSnapshot,
  type VulnerabilityDb,
  type VulnerablePackage,
} from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { RUN_WITH_FULL } from "../browser.js";
import { allSizes, collected, page, site, visit } from "../test-helpers.js";
import { consoleErrorsCheck } from "./console-errors.js";
import { duplicateIdsCheck } from "./duplicate-ids.js";
import { exposedKeysCheck } from "./exposed-keys.js";
import { htmlCommentsCheck } from "./html-comments.js";
import { FRONT_CHECKS } from "./index.js";
import { MAX_LOOKUPS, vulnerableLibrariesCheck, worstSeverity } from "./vulnerable-libraries.js";

/**
 * Obviously fake keys, assembled at run time so no secret scanner mistakes this file for a leak:
 * the right shape for each format, made of filler characters.
 */
const FAKE = {
  google: ["AI", "za", "FAKE".repeat(8), "000"].join(""),
  stripe: ["sk", "_live_", "FAKEFAKE".repeat(3)].join(""),
  aws: ["AK", "IA", "FAKEFAKE0000FAKE"].join(""),
  github: ["gh", "p_", "x".repeat(36)].join(""),
  slack: ["xo", "xb-", "0000000000-FAKE"].join(""),
};

const run = async (
  check: Check,
  snapshot: SiteSnapshot,
  ports?: Partial<Ports>,
): Promise<readonly Finding[]> => {
  const result = await check.run(snapshot, (ports ?? {}) as Ports);
  if (!result.ok) throw new Error("checks never return an error");
  return result.value;
};

const byId = async (
  check: Check,
  snapshot: SiteSnapshot,
  id: string,
  ports?: Partial<Ports>,
): Promise<Finding> => {
  const finding = (await run(check, snapshot, ports)).find((f) => f.id === id);
  if (finding === undefined) throw new Error(`no finding ${id}`);
  return finding;
};

const CLEAN_HTML =
  '<!doctype html><html lang="pt-BR"><head><title>Ok</title></head><body><div id="a"></div><div id="b"></div></body></html>';
const clean = site({ pages: [page({ html: CLEAN_HTML })], browser: collected(allSizes()) });

describe("frontend-errors/console-errors", () => {
  it("passes when no page wrote an error", async () => {
    expect((await run(consoleErrorsCheck, clean))[0]?.status).toBe("passed");
  });

  it("counts different errors, says where, quotes a few, cleaned and cut", async () => {
    const noisy = site({
      browser: collected([
        visit({
          viewport: "phone-portrait",
          console: [
            { kind: "error", text: "Uncaught TypeError: $ is not a function" },
            { kind: "uncaught", text: `carrinho quebrou \u001b[31m${"x".repeat(400)}` },
            { kind: "warning", text: "deprecated API" },
            { kind: "error", text: "Failed to load resource: net::ERR_BLOCKED_BY_CLIENT" },
            { kind: "error", text: "Failed to load resource: net::ERR_PROXY_CONNECTION_FAILED" },
            { kind: "uncaught", text: "RTCPeerConnection is not a constructor" },
          ],
        }),
        visit({
          viewport: "desktop",
          pageUrl: "https://example.com/sobre",
          console: [{ kind: "error", text: "Uncaught TypeError: $ is not a function" }],
        }),
      ]),
    });
    const [finding] = await run(consoleErrorsCheck, noisy);
    expect(finding?.status).toBe("failed");
    expect(finding?.evidence).toContain("2 erro(s) diferente(s)");
    expect(finding?.evidence).toContain('"Uncaught TypeError: $ is not a function" (em /, /sobre)');
    expect(finding?.evidence).not.toContain("\u001b");
    expect(finding?.evidence).not.toContain("deprecated");
    expect(finding?.evidence).not.toContain("BLOCKED_BY_CLIENT");
    expect(finding?.evidence.length).toBeLessThanOrEqual(500);
  });

  it.each([
    ["funcao is not defined", "Can't find variable: funcao"],
    [
      "$.slick is not a function",
      "$.slick is not a function. (In '$.slick({})', '$.slick' is undefined)",
    ],
  ])("counts once the error Chromium writes as %j and WebKit as %j", async (chromium, webkit) => {
    const both = site({
      browser: collected([
        visit({ viewport: "phone-portrait", console: [{ kind: "uncaught", text: webkit }] }),
        visit({ viewport: "desktop", console: [{ kind: "uncaught", text: chromium }] }),
      ]),
    });
    const [finding] = await run(consoleErrorsCheck, both);
    expect(finding?.evidence).toBe(`1 erro(s) diferente(s): "${chromium}" (em /).`);
  });

  describe("a connection opened ahead of time, which the dead proxy refuses", () => {
    const consoleOf = (...console: BrowserConsoleEntry[]) =>
      site({ browser: collected([visit({ viewport: "phone-portrait", console })]) });
    const REFUSED =
      "Failed to preconnect to https://fonts.googleapis.com/. Error: The operation couldn’t be completed. (kCFErrorDomainCFNetwork error 310.)";

    it.each([
      ["as WebKit writes it on macOS", REFUSED],
      [
        "in another system or language",
        "Failed to preconnect to https://a.example/. Error: Falhou",
      ],
      ["cut in the middle of the address", `Failed to preconnect to https://${"a".repeat(470)}…`],
    ])("is not an error of the site: %s", async (_case, text) => {
      const [finding] = await run(consoleErrorsCheck, consoleOf({ kind: "error", text }));
      expect(finding?.status).toBe("passed");
    });

    it.each([
      ["a script that failed, next to it", "Uncaught TypeError: $ is not a function"],
      ["a file that did not load", "Failed to load resource: the server responded with 404"],
      ["a site message that only quotes it", `[app] ${REFUSED}`],
      ["a site message that starts alike", "Failed to preconnect to https://a.example/ giving up"],
    ])("still counts %s", async (_case, text) => {
      const mixed = consoleOf({ kind: "error", text: REFUSED }, { kind: "error", text });
      const [finding] = await run(consoleErrorsCheck, mixed);
      expect(finding?.status).toBe("failed");
      expect(finding?.evidence).toContain("1 erro(s) diferente(s)");
    });

    it("still counts one thrown by a script", async () => {
      const [finding] = await run(
        consoleErrorsCheck,
        consoleOf({ kind: "uncaught", text: REFUSED }),
      );
      expect(finding?.status).toBe("failed");
    });
  });

  it("masks every known key a script prints to the console, even inside an encoded URL", async () => {
    for (const key of Object.values(FAKE)) {
      const leaky = site({
        browser: collected([
          visit({
            viewport: "laptop",
            console: [
              { kind: "error", text: `Invalid API Key provided: ${key}` },
              { kind: "error", text: `GET https://maps.example.com/js?q=%22${key}%22 403` },
            ],
          }),
        ]),
      });
      const [finding] = await run(consoleErrorsCheck, leaky);
      expect(finding?.status).toBe("failed");
      expect(JSON.stringify(finding)).not.toContain(key);
      expect(finding?.evidence).toContain(`Invalid API Key provided: ${maskKey(key)}`);
    }
  });

  it("says to run with --full without a browser", async () => {
    expect((await run(consoleErrorsCheck, site()))[0]).toMatchObject({
      status: "not-checked",
      evidence: RUN_WITH_FULL,
    });
  });
});

describe("frontend-errors/duplicate-ids", () => {
  it("passes unique ids and lists repeated ones per page", async () => {
    expect((await run(duplicateIdsCheck, clean))[0]?.status).toBe("passed");
    const repeated = site({
      pages: [
        page({ html: '<div id="menu"></div><nav id="menu"></nav><p id="x"></p><p id="x"></p>' }),
      ],
    });
    expect((await run(duplicateIdsCheck, repeated))[0]).toMatchObject({
      status: "failed",
      evidence: "/: #menu, #x",
    });
  });

  it("cannot judge without an HTML page", async () => {
    expect(
      (await run(duplicateIdsCheck, site({ pages: [page({ notHtml: true })] })))[0]?.status,
    ).toBe("not-checked");
  });
});

describe("frontend-errors/html-comments", () => {
  it("counts comments per page and never copies what they say", async () => {
    const commented = site({
      pages: [
        page({
          html: "<p>a</p><!-- senha do painel: hunter2 --><!-- TODO tirar antes de publicar -->",
        }),
        page({ url: "https://example.com/sobre", html: "<p>b</p>" }),
      ],
    });
    const [finding] = await run(htmlCommentsCheck, commented);
    expect(finding).toMatchObject({ status: "failed", severity: "info" });
    expect(finding?.evidence).toContain("2 comentário(s) em 1 página(s): / (2)");
    expect(JSON.stringify(finding)).not.toContain("hunter2");
    expect(JSON.stringify(finding)).not.toContain("TODO");
  });

  it("passes a page without comments and cannot judge without HTML", async () => {
    expect((await run(htmlCommentsCheck, clean))[0]?.status).toBe("passed");
    expect((await run(htmlCommentsCheck, site({ pages: [] })))[0]?.status).toBe("not-checked");
  });
});

describe("frontend-errors/exposed-keys", () => {
  it("masks keys to the first four and last two characters", () => {
    expect(maskKey(FAKE.google)).toBe("AIza…00");
  });

  it("finds each known secret format in the HTML, masked, never whole", async () => {
    const leaky = site({
      pages: [
        page({
          html: `<script>
            const stripe = "${FAKE.stripe}";
            const aws = '${FAKE.aws}';
            window.gh = "${FAKE.github}"; var slack = "${FAKE.slack}";
          </script>`,
        }),
      ],
    });
    const finding = await byId(exposedKeysCheck, leaky, "frontend-errors/exposed-secret-key");
    expect(finding).toMatchObject({ status: "failed", severity: "critical" });
    for (const label of ["Stripe", "AWS", "GitHub", "Slack"])
      expect(finding.evidence).toContain(label);
    for (const key of Object.values(FAKE)) expect(JSON.stringify(finding)).not.toContain(key);
    expect(finding.evidence).toContain("só o HTML das páginas (rode com --full");
  });

  it("finds a Google key in a JavaScript file the browser loaded, as a low-severity note", async () => {
    const withScript = site({
      pages: [page({ html: CLEAN_HTML })],
      browser: collected([
        visit({
          viewport: "laptop",
          scripts: [
            {
              url: "https://example.com/maps.js",
              body: `init({key:"${FAKE.google}"})`,
              truncated: false,
            },
          ],
        }),
        visit({
          viewport: "desktop",
          scripts: [
            {
              url: "https://example.com/maps.js",
              body: `init({key:"${FAKE.google}"})`,
              truncated: false,
            },
          ],
        }),
      ]),
    });
    const google = await byId(exposedKeysCheck, withScript, "frontend-errors/google-api-key");
    expect(google).toMatchObject({ status: "failed", severity: "low" });
    expect(google.evidence).toBe("Google (chave de API) AIza…00 em https://example.com/maps.js.");
    const secret = await byId(exposedKeysCheck, withScript, "frontend-errors/exposed-secret-key");
    expect(secret.status).toBe("passed");
    expect(secret.evidence).toContain("1 arquivo(s) JavaScript");
  });

  it("never quotes the query string of the script, where another key may be", async () => {
    const other = ["AI", "za", "OTHR".repeat(8), "111"].join("");
    const withScript = site({
      browser: collected([
        visit({
          viewport: "laptop",
          scripts: [
            {
              url: `https://maps.example.com/js?key=${other}&senha=hunter2`,
              body: `k="${FAKE.google}"`,
              truncated: false,
            },
          ],
        }),
      ]),
    });
    const google = await byId(exposedKeysCheck, withScript, "frontend-errors/google-api-key");
    expect(google.evidence).toBe("Google (chave de API) AIza…00 em https://maps.example.com/js.");
  });

  it("does not take a longer token or a test key for a live key", async () => {
    const lookalikes = site({
      pages: [
        page({
          html: `<p>${["sk", "_test_", "FAKEFAKE".repeat(3)].join("")} x${FAKE.aws}0 ${FAKE.google}_more</p>`,
        }),
      ],
    });
    const findings = await run(exposedKeysCheck, lookalikes);
    expect(findings.map((f) => f.status)).toEqual(["passed", "passed"]);
  });

  it("stays fast on a huge hostile page", async () => {
    const hostile = site({
      pages: [page({ html: `${"AIza".repeat(200_000)}${"sk_live_".repeat(100_000)}` })],
    });
    const started = performance.now();
    await run(exposedKeysCheck, hostile);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("cannot judge without a page", async () => {
    const findings = await run(exposedKeysCheck, site({ pages: [] }));
    expect(findings.map((f) => f.status)).toEqual(["not-checked", "not-checked"]);
  });
});

/** A vulnerability database that answers from a table and records each lookup. */
const fakeDb = (
  table: Record<string, readonly PublicVulnerability[] | "down">,
): VulnerabilityDb & { asked: VulnerablePackage[] } => {
  const asked: VulnerablePackage[] = [];
  return {
    asked,
    lookup: (pkg) => {
      asked.push(pkg);
      const answer = table[`${pkg.name}@${pkg.version}`] ?? [];
      return Promise.resolve(
        answer === "down" ? err({ kind: "timeout", afterMs: 10_000 }) : ok(answer),
      );
    },
  };
};

const withScripts = (...files: string[]) =>
  site({ pages: [page({ html: files.map((f) => `<script src="${f}"></script>`).join("") })] });

const JQUERY_ADVISORIES: readonly PublicVulnerability[] = [
  { id: "GHSA-gxr4-xjj5-5px2", aliases: ["CVE-2020-11022"], summary: "XSS", severity: "MODERATE" },
  { id: "GHSA-jpcq-cgw6-v4j6", aliases: ["CVE-2020-11023"], summary: "XSS", severity: "MODERATE" },
  { id: "GHSA-6c3j-c64m-qhgq", aliases: [], summary: "Prototype pollution", severity: "HIGH" },
  { id: "GHSA-rmxg-73gg-4p98", aliases: ["CVE-2015-9251"], summary: "XSS", severity: null },
];

describe("frontend-errors/vulnerable-libraries", () => {
  const ID = "frontend-errors/vulnerable-libraries";

  it("reports public vulnerabilities of the declared version, at the worst severity", async () => {
    const db = fakeDb({ "jquery@1.12.4": JQUERY_ADVISORIES });
    const finding = await byId(
      vulnerableLibrariesCheck,
      withScripts("/js/jquery-1.12.4.min.js"),
      ID,
      { vulnerabilities: db },
    );
    expect(finding).toMatchObject({ status: "failed", severity: "high" });
    expect(finding.evidence).toContain(
      "jQuery 1.12.4: 4 falha(s) pública(s) (CVE-2020-11022, CVE-2020-11023, GHSA-6c3j-c64m-qhgq, …)",
    );
    expect(finding.evidence).toContain("base pública OSV");
    expect(db.asked).toEqual([{ ecosystem: "npm", name: "jquery", version: "1.12.4" }]);
  });

  it("passes versions with no known vulnerability and notes what OSV could not answer", async () => {
    const db = fakeDb({ "bootstrap@5.3.2": "down" });
    const finding = await byId(
      vulnerableLibrariesCheck,
      withScripts(
        "/jquery-3.7.1.min.js",
        "https://cdn.example.com/bootstrap@5.3.2/dist/js/bootstrap.min.js",
      ),
      ID,
      { vulnerabilities: db },
    );
    expect(finding.status).toBe("passed");
    expect(finding.evidence).toContain("sem falha conhecida: jQuery 3.7.1");
    expect(finding.evidence).toContain("não consultado (OSV não respondeu): Bootstrap 5.3.2");
  });

  it("is not checked when OSV answered nothing at all", async () => {
    const finding = await byId(vulnerableLibrariesCheck, withScripts("/jquery-1.0.0.js"), ID, {
      vulnerabilities: fakeDb({ "jquery@1.0.0": "down" }),
    });
    expect(finding.status).toBe("not-checked");
  });

  it("never guesses a version, and passes when there is no library at all", async () => {
    const db = fakeDb({});
    const noVersion = await byId(vulnerableLibrariesCheck, withScripts("/jquery.min.js"), ID, {
      vulnerabilities: db,
    });
    expect(noVersion).toMatchObject({ status: "not-checked" });
    expect(noVersion.evidence).toContain("jQuery (sem versão)");
    const none = await byId(
      vulnerableLibrariesCheck,
      site({ pages: [page({ html: CLEAN_HTML })] }),
      ID,
      { vulnerabilities: db },
    );
    expect(none.status).toBe("passed");
    expect(db.asked).toEqual([]);
  });

  it("never sends a version that only a query parameter declares", async () => {
    const db = fakeDb({ "jquery@1.4.2": JQUERY_ADVISORIES });
    const theme = "/wp-content/themes/loja/js/jquery.min.js?ver=1.4.2";
    const only = await byId(vulnerableLibrariesCheck, withScripts(theme), ID, {
      vulnerabilities: db,
    });
    expect(only.status).toBe("not-checked");
    expect(only.evidence).toContain("jQuery (não conferido: versão por parâmetro)");
    expect(db.asked).toEqual([]);

    const mixed = await byId(
      vulnerableLibrariesCheck,
      withScripts(theme, "/lodash/4.17.21/lodash.min.js"),
      ID,
      { vulnerabilities: db },
    );
    expect(db.asked).toEqual([{ ecosystem: "npm", name: "lodash", version: "4.17.21" }]);
    expect(mixed.evidence).toContain("jQuery (não conferido: versão por parâmetro)");
  });

  it("is not checked where no vulnerability database is wired", async () => {
    const finding = await byId(vulnerableLibrariesCheck, withScripts("/jquery-1.12.4.min.js"), ID);
    expect(finding.status).toBe("not-checked");
    expect(finding.evidence).toContain("OSV");
  });

  it("asks at most five times and lists the rest as outside this analysis", async () => {
    const files = [
      "/jquery-1.12.4.js",
      "/jquery-ui-1.12.1.js",
      "/bootstrap-3.3.7.js",
      "/lodash/4.17.20/lodash.js",
      "/moment/2.29.1/moment.js",
      "/vue@3.2.0/dist/vue.global.js",
    ];
    const db = fakeDb({});
    const finding = await byId(vulnerableLibrariesCheck, withScripts(...files), ID, {
      vulnerabilities: db,
    });
    expect(db.asked).toHaveLength(MAX_LOOKUPS);
    expect(finding.evidence).toContain("fora desta análise: Moment.js 2.29.1");
  });

  it("ranks advisory labels", () => {
    expect(worstSeverity([{ id: "a", aliases: [], summary: null, severity: "LOW" }])).toBe("low");
    expect(worstSeverity([{ id: "a", aliases: [], summary: null, severity: "CRITICAL" }])).toBe(
      "critical",
    );
    expect(worstSeverity([{ id: "a", aliases: [], summary: null, severity: "whatever" }])).toBe(
      "medium",
    );
  });
});

describe("FRONT_CHECKS", () => {
  it("never throw on an empty snapshot", async () => {
    for (const check of FRONT_CHECKS) {
      const findings = await run(check, site({ pages: [] }));
      expect(findings.length, check.id).toBeGreaterThan(0);
    }
  });
});
