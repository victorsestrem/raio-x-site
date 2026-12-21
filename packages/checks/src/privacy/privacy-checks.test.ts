import type {
  BrowserRequestRecord,
  BrowserVisitSnapshot,
  CookieNotice,
  Finding,
  NoticeButton,
  SiteSnapshot,
} from "@raio-x-site/core";
import { scoreArea } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { RUN_WITH_FULL } from "../browser.js";
import { allSizes, collected, page, site, visit } from "../test-helpers.js";
import { lessProminent } from "./cookie-notice.js";
import { PRIVACY_CHECKS } from "./index.js";

const run = async (snapshot: SiteSnapshot): Promise<readonly Finding[]> => {
  const results = await Promise.all(
    PRIVACY_CHECKS.map((check) => check.run(snapshot, undefined as never)),
  );
  return results.flatMap((result) => {
    if (!result.ok) throw new Error("checks never return an error");
    return result.value;
  });
};

const opened = (overrides: Partial<BrowserVisitSnapshot>): SiteSnapshot =>
  site({
    pages: [page({ html: '<a href="/privacidade">Política de Privacidade</a>' })],
    browser: collected(allSizes(overrides)),
  });

const find = (findings: readonly Finding[], slug: string): Finding | undefined =>
  findings.find(({ id }) => id === `privacy/${slug}`);

const request = (
  url: string,
  overrides: Partial<BrowserRequestRecord> = {},
): BrowserRequestRecord => ({
  url,
  resourceType: "script",
  outcome: "allowed",
  reason: null,
  ...overrides,
});

const GTM = request("https://www.googletagmanager.com/gtm.js?id=GTM-ABC123");
const GTAG = request("https://www.googletagmanager.com/gtag/js?id=G-ABC123");
const GA_HIT = "https://www.google-analytics.com/g/collect?v=2&tid=G-ABC123";
const cookie = (name: string, domain = ".example.com") => ({ name, domain });

const AD = "ad-trackers-before-consent";
const ANALYTICS = "analytics-before-consent";

describe("trackers before consent", () => {
  it.each([
    ["Google Ads", "https://www.googleadservices.com/pagead/conversion/123/?label=x"],
    ["Google Ads", "https://googleads.g.doubleclick.net/pagead/viewthroughconversion/123/"],
    ["Google Ads", "https://www.google.com/ccm/collect?en=page_view"],
    ["Google Ads", "https://www.google.com.br/pagead/1p-user-list/123/?random=1"],
    ["Meta Pixel", "https://www.facebook.com/tr/?id=1&ev=PageView"],
    ["TikTok Pixel", "https://analytics.tiktok.com/api/v2/pixel"],
    ["LinkedIn Insight", "https://px.ads.linkedin.com/collect/?pid=1"],
  ])("calls %s high when it sends data: %s", async (name, url) => {
    const finding = find(await run(opened({ requests: [request(url)] })), AD);
    expect(finding).toMatchObject({ status: "failed", severity: "high" });
    expect(finding?.evidence).toContain(`${name}: envio para ${new URL(url).hostname}`);
    expect(finding?.whyItMatters).toContain("Contraria a orientação da ANPD");
  });

  it.each([
    ["Google Analytics", GA_HIT],
    ["Google Analytics", "https://region1.google-analytics.com/g/collect?tid=G-ABC123"],
    ["Google Analytics", "https://dados.example.com/x/g/collect?tid=G-ABC123"],
    ["Hotjar", "https://in.hotjar.com/api/v2/client/sites/1/visit-data"],
    ["Microsoft Clarity", "https://k.clarity.ms/collect"],
  ])("calls %s medium when it sends data: %s", async (name, url) => {
    const findings = await run(opened({ requests: [request(url)] }));
    expect(find(findings, ANALYTICS)).toMatchObject({ status: "failed", severity: "medium" });
    expect(find(findings, ANALYTICS)?.evidence).toContain(name);
    expect(find(findings, AD)?.status).toBe("passed");
  });

  it.each([
    ["_gcl_au", AD],
    ["_fbp", AD],
    ["_ttp", AD],
    ["li_fat_id", AD],
    ["_ga", ANALYTICS],
    ["_ga_ABC123", ANALYTICS],
    ["_hjSessionUser_1", ANALYTICS],
    ["_clck", ANALYTICS],
  ])("recognizes the cookie %s on its own", async (name, slug) => {
    const finding = find(await run(opened({ cookies: [cookie(name)] })), slug);
    expect(finding?.status).toBe("failed");
    expect(finding?.evidence).toContain(`cookie ${name}`);
  });

  it("does not take Google Tag Manager alone for a tracker", async () => {
    const findings = await run(opened({ requests: [GTM] }));
    expect(find(findings, AD)?.status).toBe("passed");
    expect(find(findings, ANALYTICS)?.status).toBe("passed");
    expect(find(findings, "marketing-tools")).toMatchObject({ status: "passed", severity: "info" });
    expect(find(findings, "marketing-tools")?.evidence).toContain("sozinho não rastreia");
  });

  it("does not take a library that sent nothing for a tracker", async () => {
    const findings = await run(
      opened({
        requests: [GTAG, request("https://connect.facebook.net/pt_BR/fbevents.js")],
      }),
    );
    expect(find(findings, AD)?.status).toBe("passed");
    expect(find(findings, ANALYTICS)?.status).toBe("passed");
    expect(find(findings, "marketing-tools")?.evidence).toContain(
      "Meta Pixel (carregou e não enviou nada)",
    );
  });

  it("respects Consent Mode: a denied ping without cookies is not analytics", async () => {
    const findings = await run(opened({ requests: [GTAG, request(`${GA_HIT}&gcs=G100`)] }));
    expect(find(findings, ANALYTICS)?.status).toBe("passed");
    expect(find(findings, "marketing-tools")?.evidence).toContain("Consent Mode");
  });

  it.each([
    ["ads allowed, analytics denied", "G110", "passed"],
    ["analytics allowed", "G101", "failed"],
    ["everything allowed", "G111", "failed"],
    ["not informed", "G1--", "failed"],
  ])("reads the analytics digit of Consent Mode: %s", async (_, gcs, status) => {
    const findings = await run(opened({ requests: [request(`${GA_HIT}&gcs=${gcs}`)] }));
    expect(find(findings, ANALYTICS)?.status).toBe(status);
  });

  it("reads the ads digit of Consent Mode for Google Ads", async () => {
    const ping = "https://www.google.com/ccm/collect?en=page_view";
    const denied = await run(opened({ requests: [request(`${ping}&gcs=G101`)] }));
    expect(find(denied, AD)?.status).toBe("passed");
    const granted = await run(opened({ requests: [request(`${ping}&gcs=G110`)] }));
    expect(find(granted, AD)?.status).toBe("failed");
  });

  it("does not let Consent Mode excuse a cookie that was written anyway", async () => {
    const findings = await run(
      opened({ requests: [request(`${GA_HIT}&gcs=G100`)], cookies: [cookie("_ga")] }),
    );
    expect(find(findings, ANALYTICS)?.status).toBe("failed");
  });

  it("lists a technical cookie without calling it a problem", async () => {
    const findings = await run(
      opened({ cookies: [cookie("PHPSESSID", "example.com"), cookie("csrftoken")] }),
    );
    expect(findings.every(({ status }) => status === "passed")).toBe(true);
    expect(find(findings, "cookies-before-consent")).toMatchObject({
      severity: "info",
      evidence: "2: PHPSESSID (example.com), csrftoken (.example.com).",
    });
  });

  it.each(["blocked", "failed"] as const)(
    "proves nothing with a request that was %s",
    async (outcome) => {
      const findings = await run(
        opened({
          requests: [
            request("https://www.facebook.com/tr/?id=1", { outcome, reason: "privado" }),
            request("https://static.hotjar.com/c/hotjar-1.js", { outcome, reason: "privado" }),
          ],
        }),
      );
      expect(find(findings, AD)).toMatchObject({ status: "not-checked", severity: "info" });
      expect(find(findings, AD)?.evidence).toContain("Meta Pixel");
      expect(find(findings, ANALYTICS)?.status).toBe("not-checked");
    },
  );

  it("clears nobody when the tag manager was refused or the list of requests was cut", async () => {
    const refused = await run(opened({ requests: [{ ...GTM, outcome: "failed", reason: "x" }] }));
    const cut = await run(opened({ requestsTruncated: true }));
    for (const findings of [refused, cut]) {
      expect(find(findings, AD)?.status).toBe("not-checked");
      expect(find(findings, ANALYTICS)?.status).toBe("not-checked");
    }
  });

  it("clears nobody when the list of cookies was cut, and says there are more", async () => {
    const findings = await run(opened({ cookies: [cookie("PHPSESSID")], cookiesTruncated: true }));
    expect(find(findings, AD)?.status).toBe("not-checked");
    expect(find(findings, ANALYTICS)?.status).toBe("not-checked");
    expect(find(findings, "cookies-before-consent")?.evidence).toMatch(/^mais de 1: /);
    const caught = await run(opened({ cookies: [cookie("_fbp")], cookiesTruncated: true }));
    expect(find(caught, AD)?.status).toBe("failed");
  });

  it("still reports a tracker it did see when the list was cut", async () => {
    const findings = await run(opened({ requestsTruncated: true, cookies: [cookie("_fbp")] }));
    expect(find(findings, AD)?.status).toBe("failed");
  });

  it.each([
    "https://www.google-analytics.com.evil.test/g/collect",
    "https://www.google.com.br.evil.test/pagead/1p-user-list/123/",
    "https://www.google.com.br/search?q=pagead",
    "https://notfacebook.com/tr",
    "https://www.facebook.com/tribuna",
    "https://googleads.g.doubleclick.net/pagead/id",
    "https://example.com/api/collect",
    "not a url",
  ])("is not fooled by a look-alike address: %s", async (url) => {
    const findings = await run(opened({ requests: [request(url)] }));
    expect(find(findings, AD)?.status).toBe("passed");
    expect(find(findings, ANALYTICS)?.status).toBe("passed");
  });
});

const button = (label: string, overrides: Partial<NoticeButton> = {}): NoticeButton => ({
  label,
  width: 120,
  height: 44,
  fontSizePx: 16,
  looksLikeButton: true,
  ...overrides,
});

const notice = (
  overrides: Partial<Extract<CookieNotice, { kind: "seen" }>> = {},
): CookieNotice => ({
  kind: "seen",
  tool: null,
  accept: button("Aceitar"),
  reject: button("Rejeitar"),
  close: false,
  others: [],
  preTicked: [],
  necessaryOnly: false,
  unmarkedReject: null,
  ...overrides,
});

const NOTICE_RULES = ["notice-reject", "notice-prominence", "notice-pre-ticked"];

describe("cookie notice", () => {
  it("finds nothing wrong in a site without trackers and without a notice", async () => {
    const findings = await run(opened({}));
    expect(findings.every(({ status }) => status === "passed")).toBe(true);
    expect(scoreArea("privacy", findings).score).toBe(100);
    expect(find(findings, "cookie-notice")?.title).toContain("não é obrigatório");
  });

  it("approves a notice where refusing is as easy as accepting", async () => {
    const findings = await run(opened({ cookieNotice: notice({ tool: "Cookiebot" }) }));
    expect(find(findings, "cookie-notice")?.evidence).toBe("Ferramenta: Cookiebot.");
    for (const slug of NOTICE_RULES) expect(find(findings, slug)?.status).toBe("passed");
  });

  it("reports a missing refusal as good practice, with the source", async () => {
    const findings = await run(opened({ cookieNotice: notice({ reject: null }) }));
    const finding = find(findings, "notice-reject");
    expect(finding).toMatchObject({ status: "failed", severity: "medium" });
    expect(finding?.evidence).toContain("Aceitar");
    expect(finding?.whyItMatters).toMatch(/boa prática da ANPD.*v1\.0, out\/2022, p\. 19/);
    expect(find(findings, "notice-prominence")).toBeUndefined();
  });

  it("reports a notice without any visible button, unless it says there is nothing to refuse", async () => {
    const mute = notice({ accept: null, reject: null });
    expect(find(await run(opened({ cookieNotice: mute })), "notice-reject")?.status).toBe("failed");
    const only = notice({ reject: null, necessaryOnly: true });
    expect(find(await run(opened({ cookieNotice: only })), "notice-reject")?.status).toBe("passed");
  });

  it.each([
    ["a known tool with buttons we do not know", { tool: "OneTrust", others: ["Avançar"] }],
    ["a known tool whose buttons were not seen", { tool: "OneTrust" }],
    ["an unknown notice with buttons we do not know", { others: ["Avançar", "Dispensar"] }],
  ])("never accuses %s of having no refusal", async (_, seen) => {
    const cookieNotice = notice({ accept: null, reject: null, ...seen });
    const finding = find(await run(opened({ cookieNotice })), "notice-reject");
    expect(finding?.status).toBe("not-checked");
    expect(finding?.evidence).toContain("há um aviso, mas não reconhecemos os botões");
    if ("others" in seen) expect(finding?.evidence).toContain("“Avançar”");
  });

  it("does not say a refusal is missing while another button may be it", async () => {
    const cookieNotice = notice({ reject: null, others: ["Dispensar"] });
    const findings = await run(opened({ cookieNotice }));
    expect(find(findings, "notice-reject")).toMatchObject({ status: "not-checked" });
    expect(find(findings, "notice-reject")?.evidence).toContain(
      "tem “Aceitar” e botões que não reconhecemos: “Dispensar”",
    );
  });

  it("does not say a refusal is missing while “Rejeitar” is written there without a click sign", async () => {
    const cookieNotice = notice({ reject: null, unmarkedReject: "Rejeitar" });
    const finding = find(await run(opened({ cookieNotice })), "notice-reject");
    expect(finding).toMatchObject({ status: "not-checked" });
    expect(finding?.evidence).toContain("“Rejeitar” está escrito no aviso, mas sem sinal");
  });

  it("does not say nothing showed up when a box on the screen speaks of cookies", async () => {
    const findings = await run(
      opened({ cookieNotice: { kind: "unreadable", where: "no-buttons" } }),
    );
    const finding = find(findings, "cookie-notice");
    expect(finding).toMatchObject({ status: "not-checked" });
    expect(finding?.evidence).toBe(
      "Algo fixo na tela fala de cookies, mas sem botão que dê para reconhecer: não deu para ler o aviso.",
    );
  });

  it("reports accept and close without a refusal, as a fact", async () => {
    const cookieNotice = notice({ reject: null, close: true });
    const finding = find(await run(opened({ cookieNotice })), "notice-reject");
    expect(finding).toMatchObject({ status: "failed", severity: "medium" });
    expect(finding?.evidence).toContain(
      "o aviso oferece aceitar e fechar, mas nenhuma opção de rejeitar",
    );
  });

  it.each([
    ["only a way to close", { accept: null, reject: null, close: true }],
    ["a way to close and an unknown button", { reject: null, close: true, others: ["Dispensar"] }],
  ])("does not judge a notice with %s", async (_, seen) => {
    const findings = await run(opened({ cookieNotice: notice(seen) }));
    expect(find(findings, "notice-reject")?.status).toBe("not-checked");
  });

  it("reports options that come ticked, by name", async () => {
    const findings = await run(
      opened({ cookieNotice: notice({ preTicked: ["Marketing", "Estatística"] }) }),
    );
    expect(find(findings, "notice-pre-ticked")).toMatchObject({
      status: "failed",
      severity: "medium",
    });
    expect(find(findings, "notice-pre-ticked")?.evidence).toContain("Marketing, Estatística");
  });

  it("compares prominence by what anyone can see: shape, height and letters", () => {
    const accept = button("Aceitar");
    expect(lessProminent(accept, button("Rejeitar"))).toBeNull();
    expect(lessProminent(accept, button("Rejeitar", { height: 36, fontSizePx: 14 }))).toBeNull();
    expect(lessProminent(accept, button("Rejeitar", { looksLikeButton: false }))).toContain(
      "sem fundo nem borda",
    );
    expect(lessProminent(accept, button("Rejeitar", { height: 24 }))).toContain("24 px");
    expect(lessProminent(accept, button("Rejeitar", { fontSizePx: 11 }))).toContain("11 px");
    expect(lessProminent(button("OK", { height: 30 }), button("Rejeitar"))).toBeNull();
  });

  it("reports the size where the refusal stands out less", async () => {
    const snapshot = site({
      browser: collected([
        visit({ viewport: "laptop", cookieNotice: notice() }),
        visit({
          viewport: "phone-portrait",
          cookieNotice: notice({ reject: button("Rejeitar", { looksLikeButton: false }) }),
        }),
      ]),
    });
    const finding = find(await run(snapshot), "notice-prominence");
    expect(finding).toMatchObject({ status: "failed", severity: "medium" });
    expect(finding?.evidence).toContain("Celular em pé");
  });

  it.each(["iframe", "closed-shadow-root"] as const)(
    "never says a notice in a %s is missing something",
    async (where) => {
      const findings = await run(opened({ cookieNotice: { kind: "unreadable", where } }));
      expect(find(findings, "cookie-notice")?.status).toBe("not-checked");
      for (const slug of NOTICE_RULES) expect(find(findings, slug)).toBeUndefined();
    },
  );

  it("does not say there is no notice when a consent tool loaded or the answer made no sense", async () => {
    const tool = await run(
      opened({ requests: [request("https://tag.goadopt.io/injector.js?website_code=1")] }),
    );
    expect(find(tool, "cookie-notice")?.status).toBe("not-checked");
    const senseless = await run(opened({ cookieNotice: null }));
    expect(find(senseless, "cookie-notice")?.status).toBe("not-checked");
    expect(find(senseless, "cookie-notice")?.evidence).not.toContain("ferramenta");
  });
});

describe("a notice that could not be looked for", () => {
  it("is never reported as no notice, even when another size saw none", async () => {
    const snapshot = site({
      browser: collected([
        visit({ viewport: "laptop" }),
        visit({ viewport: "phone-portrait", cookieNotice: null }),
      ]),
    });
    expect(find(await run(snapshot), "cookie-notice")?.status).toBe("not-checked");
  });
});

describe("privacy policy", () => {
  const withHtml = async (...html: string[]) =>
    find(await run(site({ pages: html.map((h) => page({ html: h })) })), "policy-link");

  it.each([
    '<a href="/p">Política de Privacidade</a>',
    '<a href="/p">Aviso de cookies</a>',
    '<a href="/p">LGPD</a>',
    '<a href="/politica-de-privacidade"><img src="/i.png"></a>',
  ])("accepts %s, without a browser", async (html) => {
    expect((await withHtml("<a href='/'>Início</a>", html))?.status).toBe("passed");
  });

  it("says when there is none, as low", async () => {
    expect(await withHtml('<a href="/sobre">Sobre</a>')).toMatchObject({
      status: "failed",
      severity: "low",
    });
  });

  it("says when the only one is in another language", async () => {
    const finding = await withHtml('<a href="/privacy">Privacy Policy</a>');
    expect(finding?.status).toBe("failed");
    expect(finding?.evidence).toContain("Privacy Policy");
  });

  it("does not judge a page built by JavaScript, or one that is not HTML", async () => {
    const shell = await withHtml('<div id="root"></div><script src="/app.js"></script>');
    expect(shell?.status).toBe("not-checked");
    const none = await run(site({ pages: [page({ notHtml: true })] }));
    expect(find(none, "policy-link")?.status).toBe("not-checked");
  });
});

describe("the privacy area", () => {
  it("has no score without the browser, even with a policy", async () => {
    const findings = await run(
      site({ pages: [page({ html: '<a href="/privacidade">Privacidade</a>' })] }),
    );
    expect(find(findings, AD)?.evidence).toBe(RUN_WITH_FULL);
    expect(scoreArea("privacy", findings).score).toBeNull();
  });

  it("never gives a verdict on the law", async () => {
    const worst = await run(
      site({
        pages: [page({ html: "<p>oi</p>" })],
        browser: collected(
          allSizes({
            requests: [GTM, request(GA_HIT), request("https://www.facebook.com/tr?id=1")],
            cookies: [cookie("_ga"), cookie("_fbp")],
            cookieNotice: notice({
              reject: button("Rejeitar", { looksLikeButton: false }),
              preTicked: ["Marketing"],
            }),
          }),
        ),
      }),
    );
    const best = await run(opened({ cookieNotice: notice() }));
    expect(worst.filter(({ status }) => status === "failed")).toHaveLength(5);
    for (const { title, evidence, whyItMatters, howToFix } of [...worst, ...best])
      expect(`${title} ${evidence} ${whyItMatters} ${howToFix}`).not.toMatch(
        /ilega|multa|infra[cç]|crime|conforme (?:com )?a LGPD|em conformidade/i,
      );
  });
});
