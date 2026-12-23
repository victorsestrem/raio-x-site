import { buildReport, type Finding, type ScreenshotRef } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import {
  accessibilitySection,
  frontSection,
  mobileSection,
  privacySection,
  salesSection,
} from "./area-sections.js";
import { renderMarkdown } from "./markdown.js";

const finding = (overrides: Partial<Finding>): Finding => ({
  id: "mobile-ui/horizontal-scroll",
  area: "mobile-ui",
  severity: "medium",
  status: "failed",
  title: "A página escorrega para o lado no celular",
  evidence: "390 × 844: a página tem 512 px de largura",
  whyItMatters: "why",
  howToFix: "fix",
  ...overrides,
});

const shot = (overrides: Partial<ScreenshotRef>): ScreenshotRef => ({
  pageUrl: "https://padaria.test/",
  viewport: "phone-portrait",
  width: 390,
  height: 844,
  engine: "webkit",
  engineNote: null,
  path: "prints/01-inicio-celular-em-pe-390x844.png",
  ...overrides,
});

const report = (findings: Finding[], screenshots: ScreenshotRef[] = []) =>
  buildReport({
    targetUrl: "https://padaria.test/",
    pagesAnalyzed: ["https://padaria.test/"],
    startedAt: new Date("2026-12-18T12:00:00.000Z"),
    finishedAt: new Date("2026-12-18T12:00:04.200Z"),
    findings,
    screenshots,
  });

describe("mobileSection", () => {
  it("is left out when there are no mobile findings and no prints", () => {
    expect(mobileSection(report([]))).toEqual([]);
  });

  it("lists each mobile finding with its status", () => {
    const text = mobileSection(
      report([
        finding({}),
        finding({ id: "mobile-ui/mobile-menu", status: "passed", title: "Menu de celular" }),
        finding({
          id: "mobile-ui/small-text",
          status: "not-checked",
          title: "Texto pequeno",
          evidence: "Não conferido — rode com --full.",
        }),
      ]),
    ).join("\n");
    expect(text).toContain("## Celular");
    expect(text).toContain("- **Problema** — A página escorrega para o lado no celular: 390 × 844");
    expect(text).toContain("- **Ok** — Menu de celular");
    expect(text).toContain("- **Não conferido** — Texto pequeno: Não conferido — rode com --full.");
  });

  it("says the reason once when every mobile check was skipped for the same reason", () => {
    const reason = "Precisa de um navegador de verdade: rode o Raio-X com --full.";
    const lines = mobileSection(
      report([
        finding({ status: "not-checked", evidence: reason }),
        finding({ id: "mobile-ui/small-text", status: "not-checked", evidence: reason }),
      ]),
    );
    expect(lines.filter((line) => line.startsWith("- "))).toEqual([
      "- **Não conferido** — Precisa de um navegador de verdade: rode o Raio-X com --full.",
    ]);
  });

  it("shows thumbnails of three sizes and links to all of them, with the engine notes", () => {
    const text = mobileSection(
      report(
        [],
        [
          shot({}),
          shot({
            viewport: "tablet-portrait",
            width: 820,
            height: 1180,
            engine: "chromium",
            path: "prints/01-inicio-tablet-em-pe-820x1180.png",
          }),
          shot({
            viewport: "desktop",
            width: 1920,
            height: 1080,
            engine: "chromium",
            engineNote: "WebKit não está instalado: o celular foi aberto no Chromium.",
            path: "prints/01-inicio-computador-1920x1080.png",
          }),
        ],
      ),
    ).join("\n");
    expect(text).toContain("### Prints");
    expect(text).toContain(
      '<img src="prints/01-inicio-celular-em-pe-390x844.png" width="200" alt="Celular em pé">',
    );
    expect(text).toContain(
      '<img src="prints/01-inicio-tablet-em-pe-820x1180.png" width="260" alt="Tablet em pé">',
    );
    expect(text).toContain("| Celular em pé | Tablet em pé | Notebook |");
    expect(text).toContain("| — |");
    expect(text).toContain(
      "[Computador (1920 × 1080, Chromium)](prints/01-inicio-computador-1920x1080.png)",
    );
    expect(text).toContain("[Celular em pé (390 × 844, WebKit)]");
    expect(text).toContain("> WebKit não está instalado: o celular foi aberto no Chromium.");
  });

  it("never renders a print path that could leave the folder or carry markup", () => {
    const hostile = [
      shot({ path: "../segredo.png" }),
      shot({ path: "/etc/passwd.png" }),
      shot({ path: 'prints/a" onerror="x.png' }),
      shot({ path: "https://evil.test/a.png" }),
      shot({ path: "prints/a.svg" }),
    ];
    const text = mobileSection(report([], hostile)).join("\n");
    expect(text).toContain("## Celular");
    expect(text).not.toContain("### Prints");
    expect(text).not.toContain("<img");
  });

  it("escapes the page address and engine note", () => {
    const text = mobileSection(
      report(
        [],
        [shot({ pageUrl: "https://padaria.test/[x](https://evil.test)", engineNote: "<b>oi</b>" })],
      ),
    ).join("\n");
    expect(text).toContain("#### https://padaria.test/\\[x\\](https://evil.test)");
    expect(text).toContain("> &lt;b&gt;oi&lt;/b&gt;");
  });
});

describe("frontSection", () => {
  it("is left out without front-end findings", () => {
    expect(frontSection(report([finding({})]))).toEqual([]);
  });

  it("lists the front-end findings, marking info ones as attention", () => {
    const text = frontSection(
      report([
        finding({
          id: "frontend-errors/console-errors",
          area: "frontend-errors",
          severity: "medium",
          title: "Erros no console",
          evidence: "2 erros",
        }),
        finding({
          id: "frontend-errors/html-comments",
          area: "frontend-errors",
          severity: "info",
          title: "Comentários no HTML",
          evidence: "4 comentários",
        }),
      ]),
    ).join("\n");
    expect(text).toContain("## Erros do front");
    expect(text).toContain("- **Problema** — Erros no console: 2 erros");
    expect(text).toContain("- **Atenção** — Comentários no HTML: 4 comentários");
  });
});

describe("the accessibility, privacy and sales sections", () => {
  const contrast = finding({
    id: "accessibility/contrast",
    area: "accessibility",
    title: "Texto com pouco contraste",
    evidence: "/: 3 elementos (<b>.preço</b>)",
  });
  const trackers = finding({
    id: "privacy/ad-trackers-before-consent",
    area: "privacy",
    severity: "high",
    title: "Rastreador de anúncio liga antes do aceite",
    evidence: "Meta Pixel: cookie _fbp",
  });

  it("are left out when there is nothing to grade in them", () => {
    const facts = report([
      finding({ id: "sales/not-a-business", area: "sales", severity: "info", status: "passed" }),
    ]);
    expect(accessibilitySection(facts)).toEqual([]);
    expect(privacySection(facts)).toEqual([]);
    expect(salesSection(facts)).toEqual([]);
  });

  it("say how far an automatic check goes, and escape what came from the site", () => {
    const audit = finding({
      id: "accessibility/automated-audit",
      area: "accessibility",
      status: "passed",
      title: "Conferência automática feita",
    });
    const text = accessibilitySection(report([contrast, audit])).join("\n");
    expect(text).toContain("## Acessibilidade");
    expect(text).toContain("perto de 57%");
    expect(text).toContain("&lt;b&gt;.preço&lt;/b&gt;");
  });

  it("leave out the note of an area that has no score: there is nothing to qualify", () => {
    const text = accessibilitySection(report([contrast])).join("\n");
    expect(text).toContain("## Acessibilidade");
    expect(text).not.toContain("perto de 57%");
  });

  it("keep the legal note of privacy even when the area has no score", () => {
    const policy = finding({
      id: "privacy/policy-link",
      area: "privacy",
      severity: "low",
      title: "Sem link para uma política de privacidade em português",
    });
    const rep = report([policy]);
    expect(rep.areas.find((a) => a.area === "privacy")?.score).toBeNull();
    expect(privacySection(rep).join("\n")).toContain("não é parecer jurídico");
  });

  it("say the privacy part is not legal advice, and leave the facts to their own section", () => {
    const cookies = finding({
      id: "privacy/cookies-before-consent",
      area: "privacy",
      severity: "info",
      status: "passed",
      title: "Cookies gravados",
    });
    const text = privacySection(report([trackers, cookies])).join("\n");
    expect(text).toContain("## Privacidade (LGPD)");
    expect(text).toContain("não é parecer jurídico");
    expect(text).toContain("- **Problema** — Rastreador de anúncio liga antes do aceite");
    expect(text).not.toContain("Cookies gravados");
  });

  it("lists sales opportunities, and appears in the full report in order", () => {
    const address = finding({ id: "sales/address", area: "sales", title: "Sem endereço" });
    const markdown = renderMarkdown(report([address, trackers, contrast]));
    const at = ["## Acessibilidade", "## Privacidade (LGPD)", "## Venda", "## Páginas lidas"].map(
      (heading) => markdown.indexOf(heading),
    );
    expect(at.every((index) => index > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    const text = salesSection(report([address])).join("\n");
    expect(text).toContain("Sem endereço");
    expect(text).toContain("não conta na nota geral");
  });
});

describe("renderMarkdown with the browser sections", () => {
  it("places Celular and Erros do front before the information section", () => {
    const markdown = renderMarkdown(
      report(
        [
          finding({}),
          finding({
            id: "frontend-errors/duplicate-ids",
            area: "frontend-errors",
            title: "IDs repetidos",
          }),
          finding({
            id: "tech-stack/cms",
            area: "tech-stack",
            severity: "info",
            status: "passed",
            title: "Plataforma: WordPress",
          }),
        ],
        [shot({})],
      ),
    );
    const mobile = markdown.indexOf("## Celular");
    const front = markdown.indexOf("## Erros do front");
    expect(mobile).toBeGreaterThan(0);
    expect(front).toBeGreaterThan(mobile);
    expect(markdown).toContain("prints/01-inicio-celular-em-pe-390x844.png");
  });
});
