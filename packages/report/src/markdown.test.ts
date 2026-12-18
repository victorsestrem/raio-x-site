import { buildReport, type Finding } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import {
  brasiliaDateTime,
  closingCard,
  escapeMarkdown,
  MAX_FIELD_LENGTH,
  renderMarkdown,
} from "./markdown.js";

const finding = (overrides: Partial<Finding>): Finding => ({
  id: "seo/example",
  area: "seo",
  severity: "medium",
  status: "failed",
  title: "Example",
  evidence: "evidence",
  whyItMatters: "why",
  howToFix: "fix",
  ...overrides,
});

const FINDINGS: Finding[] = [
  finding({
    id: "security/https",
    area: "security",
    severity: "critical",
    title: "O site não usa https (sem cadeado)",
    evidence: "A página inicial abre em http://padaria.test/",
    whyItMatters: "Sem https, tudo passa sem criptografia.",
    howToFix: "Ative um certificado TLS.",
  }),
  finding({
    id: "links/internal-broken",
    area: "links",
    severity: "high",
    title: "Links quebrados dentro do próprio site",
    evidence: "https://padaria.test/sumiu (404) em /",
    howToFix: "Corrija o link ou crie um redirecionamento 301.",
  }),
  finding({
    id: "seo/title-length",
    severity: "low",
    title: "Título curto ou longo demais",
    evidence: "Fora do tamanho: / (12)",
    howToFix: "Use <title> com 30 a 60 caracteres.",
  }),
  finding({ id: "seo/title-missing", status: "passed", title: "Todas as páginas têm título" }),
  finding({
    id: "tech-stack/cms",
    area: "tech-stack",
    severity: "info",
    status: "passed",
    title: "Plataforma: WordPress 6.4.2",
    evidence: 'WordPress: <meta name="generator" content="WordPress 6.4.2">',
  }),
  finding({
    id: "security/certificate-expired",
    area: "security",
    severity: "info",
    status: "not-checked",
    title: "Certificado dentro da validade",
    evidence: "Este ambiente não lê certificados.",
  }),
];

const report = buildReport({
  targetUrl: "https://padaria.test/",
  pagesAnalyzed: ["https://padaria.test/", "https://padaria.test/sobre"],
  startedAt: new Date("2026-12-18T12:00:00.000Z"),
  finishedAt: new Date("2026-12-18T12:00:04.200Z"),
  findings: FINDINGS,
});

describe("renderMarkdown", () => {
  it("renders summary, scores, problems by severity, information, not-checked and the closing card", async () => {
    const markdown = renderMarkdown(report);
    await expect(markdown).toMatchFileSnapshot("__snapshots__/report-padaria.md");
    expect(markdown).toContain("**Nota geral: 79/100** · 3 problemas (1 crítico, 1 alto, 1 baixo)");
    expect(markdown).toContain("| De que é feito | — | 0 | 0 | 0 | 1 |");
    expect(markdown.indexOf("### Crítico")).toBeLessThan(markdown.indexOf("### Alto"));
    expect(markdown).toContain("Esta varredura não é completa");
    expect(markdown.endsWith("\n")).toBe(true);
  });

  it("says when nothing was found and leaves out empty sections", () => {
    const clean = renderMarkdown(
      buildReport({
        targetUrl: "https://ok.test/",
        startedAt: new Date(0),
        finishedAt: new Date(0),
        findings: [finding({ status: "passed" })],
      }),
    );
    expect(clean).toContain("Nenhum problema encontrado no que foi conferido.");
    expect(clean).not.toContain("## Não conferido");
    expect(clean).not.toContain("## Informações");
    expect(clean).toContain("0 problemas · 1 item ok · 0 não conferidos");
    expect(clean).toContain("0 páginas lidas");
  });

  it("has no score and no 'O que está certo' when nothing was graded", () => {
    const empty = renderMarkdown(
      buildReport({
        targetUrl: "https://x.test/",
        startedAt: new Date(0),
        finishedAt: new Date(0),
        findings: [],
      }),
    );
    expect(empty).toContain("**Nota geral: sem nota**");
    expect(empty).not.toContain("<details>");
  });

  it("points the closing card where asked", () => {
    expect(renderMarkdown(report, { projectUrl: "https://example.org/x" })).toContain(
      "(https://example.org/x)",
    );
    expect(closingCard().join("\n")).toContain("(https://github.com/victorsestrem/raio-x-site)");
  });
});

describe("escapeMarkdown — text from the site stays inert", () => {
  it("escapes links, images, HTML and emphasis", () => {
    expect(escapeMarkdown("![x](https://evil.test/pixel.gif)")).toBe(
      "\\!\\[x\\](https://evil.test/pixel.gif)",
    );
    expect(escapeMarkdown('<img src=x onerror="alert(1)">')).toBe(
      '&lt;img src=x onerror="alert(1)"&gt;',
    );
    expect(escapeMarkdown("**negrito** _x_ `code` | ~ # {a}")).toBe(
      "\\*\\*negrito\\*\\* \\_x\\_ \\`code\\` \\| \\~ \\# \\{a\\}",
    );
    expect(escapeMarkdown("a & b \\ c")).toBe("a &amp; b \\\\ c");
  });

  it("folds line breaks and strips control and bidi characters, so no line of the report can be forged", () => {
    const forged = escapeMarkdown("ok\n\n## Nenhum problema\n- [x] tudo certo\u001b[2J‮");
    expect(forged).not.toContain("\n");
    expect(forged).toBe("ok \\#\\# Nenhum problema - \\[x\\] tudo certo�\\[2J�");
  });

  it("caps very long values", () => {
    const long = escapeMarkdown("a".repeat(MAX_FIELD_LENGTH * 2));
    expect(long).toHaveLength(MAX_FIELD_LENGTH);
    expect(long.endsWith("…")).toBe(true);
  });

  it("escapes hostile text in every place it can appear in the document", () => {
    const hostile = "<script>x</script>![p](https://evil.test/p.gif)\n# Falso";
    const markdown = renderMarkdown(
      buildReport({
        targetUrl: `https://x.test/${hostile}`,
        pagesAnalyzed: [`https://x.test/${hostile}`],
        startedAt: new Date(0),
        finishedAt: new Date(0),
        findings: [
          finding({ title: hostile, evidence: hostile }),
          finding({
            id: "seo/b",
            status: "not-checked",
            severity: "info",
            title: hostile,
            evidence: hostile,
          }),
          finding({
            id: "tech-stack/cms",
            area: "tech-stack",
            severity: "info",
            status: "passed",
            title: hostile,
            evidence: hostile,
          }),
          finding({ id: "seo/c", status: "passed", title: hostile }),
        ],
      }),
    );
    expect(markdown).not.toContain("<script>");
    expect(markdown).not.toContain("![p]");
    expect(markdown.split("\n").some((line) => line.startsWith("# Falso"))).toBe(false);
  });
});

describe("brasiliaDateTime", () => {
  it("shows the time in Brasília (UTC−3), also across midnight", () => {
    expect(brasiliaDateTime("2026-12-18T12:00:00.000Z")).toBe(
      "18/12/2026 às 09:00 (horário de Brasília)",
    );
    expect(brasiliaDateTime("2027-01-01T02:30:00.000Z")).toBe(
      "31/12/2026 às 23:30 (horário de Brasília)",
    );
  });
});
