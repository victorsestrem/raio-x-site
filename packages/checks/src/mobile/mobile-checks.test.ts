import type { Check, Finding, SiteSnapshot } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { RUN_WITH_FULL } from "../browser.js";
import { allSizes, collected, goodLayout, site, visit } from "../test-helpers.js";
import { ctaBelowFoldCheck } from "./cta-below-fold.js";
import { horizontalScrollCheck } from "./horizontal-scroll.js";
import { MOBILE_CHECKS } from "./index.js";
import { intrusivePopupCheck } from "./intrusive-popup.js";
import { mobileMenuCheck } from "./mobile-menu.js";
import { smallTextCheck } from "./small-text.js";
import { tapTargetsCheck } from "./tap-targets.js";

const run = async (check: Check, snapshot: SiteSnapshot): Promise<readonly Finding[]> => {
  const result = await check.run(snapshot, undefined as never);
  if (!result.ok) throw new Error("checks never return an error");
  return result.value;
};

const only = async (check: Check, snapshot: SiteSnapshot): Promise<Finding> => {
  const [finding, ...rest] = await run(check, snapshot);
  if (finding === undefined || rest.length > 0) throw new Error("expected exactly one finding");
  return finding;
};

const good = site({ browser: collected(allSizes()) });

/** A phone page with every problem: too wide, pop-up, no menu, tiny targets and text, CTA low. */
const badPhone = visit({
  viewport: "phone-portrait",
  layout: goodLayout({
    scrollWidth: 1200,
    smallTapTargetCount: 7,
    tapTargetCount: 9,
    smallTapTargets: [
      { label: 'a "Instagram"', width: 24, height: 24 },
      { label: 'button "×"', width: 20, height: 20 },
    ],
    smallTextCount: 4,
    smallText: [{ text: "Preços sujeitos a alteração", fontSizePx: 10.5 }],
    largestOverlay: { label: 'div "Assine nossa newsletter"', coverage: 0.82 },
    mobileMenu: { present: false, proof: null },
    primaryAction: { label: 'a "Orçamento"', top: 1900 },
  }),
});
const bad = site({ browser: collected([badPhone, visit({ viewport: "desktop" })]) });

describe("mobile checks on a good page", () => {
  it("pass", async () => {
    for (const check of MOBILE_CHECKS) {
      const finding = await only(check, good);
      expect(finding.status, check.id).toBe("passed");
    }
  });
});

describe("mobile checks on a bad page", () => {
  it("find the page wider than the phone, with the width", async () => {
    const finding = await only(horizontalScrollCheck, bad);
    expect(finding.status).toBe("failed");
    expect(finding.evidence).toBe("/ no Celular em pé (390 × 844): 1200 px de largura");
  });

  it("find the pop-up that covers the phone screen", async () => {
    const finding = await only(intrusivePopupCheck, bad);
    expect(finding.status).toBe("failed");
    expect(finding.evidence).toContain("cobre 82% da tela");
    expect(finding.evidence).toContain("sem clicar em nada");
  });

  it("find the missing menu", async () => {
    const finding = await only(mobileMenuCheck, bad);
    expect(finding).toMatchObject({ status: "failed", severity: "medium" });
  });

  it("count the small tap targets and name a few", async () => {
    const finding = await only(tapTargetsCheck, bad);
    expect(finding.status).toBe("failed");
    expect(finding.evidence).toContain("7 de 9 alvos menores que 48 px");
    expect(finding.evidence).toContain('a "Instagram" (24 × 24)');
  });

  it("quote the small text with its size", async () => {
    const finding = await only(smallTextCheck, bad);
    expect(finding.status).toBe("failed");
    expect(finding.evidence).toContain('"Preços sujeitos a alteração" (10,5 px)');
  });

  it("find the main button below the fold", async () => {
    const finding = await only(ctaBelowFoldCheck, bad);
    expect(finding.status).toBe("failed");
    expect(finding.evidence).toContain("1900 px do topo; a tela tem 844 px");
  });

  it("clean what the page wrote before quoting it", async () => {
    const hostile = site({
      browser: collected([
        visit({
          viewport: "phone-portrait",
          layout: goodLayout({
            smallTextCount: 1,
            smallText: [{ text: "oi\u001b[2Jtchau", fontSizePx: 9 }],
          }),
        }),
      ]),
    });
    const finding = await only(smallTextCheck, hostile);
    expect(finding.evidence).not.toContain("\u001b");
  });
});

describe("mobile checks without what they need", () => {
  it("say to run with --full when the browser was not asked for", async () => {
    for (const check of MOBILE_CHECKS) {
      const finding = await only(check, site());
      expect(finding).toMatchObject({
        status: "not-checked",
        severity: "info",
        evidence: RUN_WITH_FULL,
      });
    }
  });

  it("say why the browser could not be used", async () => {
    const unavailable = site({
      browser: { kind: "unavailable", reason: "o Playwright não está instalado" },
    });
    const finding = await only(horizontalScrollCheck, unavailable);
    expect(finding.status).toBe("not-checked");
    expect(finding.evidence).toContain("o Playwright não está instalado");
  });

  it("say why no page opened in that size", async () => {
    const failedVisit = visit({
      viewport: "phone-portrait",
      layout: null,
      error: "Timed out after 30000 ms",
    });
    const finding = await only(mobileMenuCheck, site({ browser: collected([failedVisit]) }));
    expect(finding.status).toBe("not-checked");
    expect(finding.evidence).toContain("Timed out after 30000 ms");
    const none = await only(
      mobileMenuCheck,
      site({ browser: collected([visit({ viewport: "desktop" })]) }),
    );
    expect(none.evidence).toBe("Nenhuma página foi aberta no navegador nesse tamanho.");
  });

  it("cannot judge the main button when none was found", async () => {
    const noAction = site({
      browser: collected([
        visit({ viewport: "phone-portrait", layout: goodLayout({ primaryAction: null }) }),
      ]),
    });
    expect((await only(ctaBelowFoldCheck, noAction)).status).toBe("not-checked");
  });
});
