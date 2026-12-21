import {
  err,
  ok,
  type PageSpeedClient,
  type PageSpeedResult,
  type PageSpeedStrategy,
  type Ports,
  type Result,
  type TlsInspector,
} from "@raio-x-site/core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { startFixtureServer, type FixtureRoute, type FixtureServer } from "./test-helpers.js";
import {
  EXIT_CRITICAL,
  EXIT_ERROR,
  EXIT_OK,
  readVersion,
  run,
  terminalSafeJson,
  type CliDeps,
  type CliIo,
} from "./main.js";
import { createNodePageSpeed, createNodePorts } from "./node-ports.js";

const HTML = { "content-type": "text/html; charset=utf-8" };

const page = (
  title: string,
  description: string,
  body: string,
  extraHead = "",
): string => `<!doctype html>
<html lang="pt-BR"><head>
<title>${title}</title>
<meta name="description" content="${description}">
${extraHead}
</head><body>${body}</body></html>`;

/** Two fake sites: a good bakery and a page that tells Google to stay away. */
const ROUTES: Record<string, FixtureRoute> = {
  "http://padaria.test/": { status: 301, headers: { location: "https://padaria.test/" } },
  "https://www.padaria.test/": { status: 301, headers: { location: "https://padaria.test/" } },
  "https://padaria.test/": {
    headers: HTML,
    body: page(
      "Padaria Pão Quente — pães artesanais em Curitiba",
      "Pães de fermentação natural, bolos e cafés feitos todo dia no Batel, em Curitiba. Encomendas pelo WhatsApp.",
      '<h1>Pães artesanais</h1><a href="/sobre">Sobre</a><a href="/cardapio?utm_source=insta">Cardápio</a><a href="/admin/">Admin</a>',
      '<link rel="canonical" href="https://padaria.test/"><link rel="icon" href="/favicon.png">' +
        '<meta property="og:title" content="Padaria Pão Quente"><meta property="og:description" content="Pães artesanais">' +
        '<meta property="og:image" content="https://padaria.test/og.jpg">',
    ),
  },
  "https://padaria.test/robots.txt": {
    headers: { "content-type": "text/plain" },
    body: "User-agent: *\nDisallow: /admin/\nSitemap: https://padaria.test/sitemap.xml\n",
  },
  "https://padaria.test/sitemap.xml": {
    headers: { "content-type": "application/xml" },
    body: '<?xml version="1.0"?><urlset><url><loc>https://padaria.test/</loc></url><url><loc>https://padaria.test/sobre</loc></url></urlset>',
  },
  "https://padaria.test/sobre": {
    headers: HTML,
    body: page(
      "Sobre a Padaria Pão Quente — desde 1998 no Batel",
      "Conheça a família, os fornos a lenha e a farinha orgânica que usamos todos os dias.",
      "<h1>Nossa história</h1><h3>Pulou o h2</h3>",
    ),
  },
  "https://padaria.test/cardapio": {
    headers: HTML,
    body: page("Padaria Pão Quente — pães artesanais em Curitiba", "Cardápio", "<h1>Cardápio</h1>"),
  },
  "https://padaria.test/admin/": { headers: HTML, body: "must never be read" },
  "https://rdap.org/domain/padaria.test": {
    headers: { "content-type": "application/rdap+json" },
    body: JSON.stringify({
      events: [{ eventAction: "expiration", eventDate: "2028-05-01T00:00:00Z" }],
    }),
  },
  ...ruimRoutes(),
  "https://bloqueado.test/": {
    headers: HTML,
    body: page("Em construção", "x", "<h1>Em breve</h1>", '<meta name="robots" content="noindex">'),
  },
};

/**
 * A badly kept site: no security headers, the server version exposed, a session cookie without
 * flags, a form posting over http, an http image on an https page, broken links and an old jQuery.
 */
function ruimRoutes(): Record<string, FixtureRoute> {
  const headers = {
    ...HTML,
    server: "Apache/2.4.29 (Ubuntu)",
    "x-powered-by": "PHP/7.4.3",
    "set-cookie": "PHPSESSID=valor-secreto-123; path=/",
  };
  return {
    "https://ruim.test/": {
      headers,
      body: page(
        "Oficina Ruim — consertos de bicicleta no centro",
        "Consertos e revisões de bicicleta no centro da cidade, com orçamento na hora e retirada no mesmo dia.",
        [
          "<h1>Oficina</h1>",
          '<a href="/contato">Contato</a>',
          '<a href="/promocao-antiga">Promoção</a>',
          '<a href="https://parceiro-fechou.test/">Parceiro</a>',
          '<img src="http://ruim.test/logo.png" alt="logo">',
          '<script src="/wp-includes/js/jquery/jquery.min.js?ver=3.5.1"></script>',
          '<form action="http://ruim.test/enviar" method="post"><input name="email"></form>',
        ].join(""),
        '<meta name="generator" content="WordPress 5.8.1"><link rel="canonical" href="https://ruim.test/">',
      ),
    },
    "http://ruim.test/": { headers: HTML, body: page("Oficina", "x", "<h1>Sem redirecionar</h1>") },
    "https://ruim.test/contato": {
      headers,
      body: page(
        "Contato da Oficina Ruim — orçamento de conserto",
        "Fale com a oficina pelo telefone ou pelo formulário e receba o orçamento do conserto em minutos.",
        '<h1>Contato</h1><a href="/promocao-antiga">Promoção</a>',
        '<link rel="canonical" href="https://ruim.test/contato">',
      ),
    },
    "https://ruim.test/wp-includes/js/jquery/jquery.min.js?ver=3.5.1": {
      headers: { "content-type": "text/javascript" },
      body: "/* jQuery */",
    },
    "https://rdap.org/domain/ruim.test": {
      headers: { "content-type": "application/rdap+json" },
      body: JSON.stringify({
        events: [{ eventAction: "expiration", eventDate: "2027-01-05T00:00:00Z" }],
      }),
    },
  };
}

let server: FixtureServer;

beforeAll(async () => {
  server = await startFixtureServer(ROUTES);
});

afterAll(async () => {
  await server.close();
});

const fakeDns = {
  resolveTxt: () => Promise.resolve(ok(["v=spf1 -all"])),
  resolveMx: () => Promise.resolve(ok([])),
  resolveAddresses: () => Promise.resolve(ok([])),
};

/** A certificate reader that never opens a socket: valid until mid-2027, except for ruim.test. */
const fakeTls: TlsInspector = {
  inspect: (hostname) =>
    Promise.resolve(
      ok({
        issuer: "Let's Encrypt",
        validFrom: new Date("2026-10-01T00:00:00Z"),
        validTo: new Date(
          hostname === "ruim.test" ? "2027-01-10T00:00:00Z" : "2027-06-01T00:00:00Z",
        ),
        protocol: "TLSv1.3",
        trusted: true,
        trustError: null,
      }),
    ),
};

/** Real adapters against the fixture server; the only test-only switches are these options. */
const fixturePorts = (io: CliIo): Ports =>
  createNodePorts({
    version: "test",
    stderr: io.stderr,
    fetch: server.fetch,
    dns: fakeDns,
    tls: fakeTls,
    clock: { now: () => new Date("2026-12-18T12:00:00.000Z") },
    minIntervalMs: 0,
    allowPrivateForTesting: true,
  });

const cli = async (
  argv: string[],
  createPorts: (io: CliIo) => Ports = fixturePorts,
  deps: Omit<CliDeps, "createPorts"> = {},
) => {
  let stdout = "";
  let stderr = "";
  const io: CliIo = {
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
  };
  const code = await run(argv, io, { createPorts, env: {}, ...deps });
  return { code, stdout, stderr };
};

describe("raio-x-site — against a local HTTP fixture", () => {
  it("prints a readable summary and exits 0 when nothing is critical", async () => {
    const { code, stdout, stderr } = await cli(["padaria.test"]);
    expect(stderr).toBe("");
    expect(code).toBe(EXIT_OK);
    expect(stdout).toContain("Raio-X do Site — https://padaria.test/");
    expect(stdout).toContain("3 páginas lidas");
    await expect(stdout).toMatchFileSnapshot("__snapshots__/summary-padaria.txt");
  });

  it("never reads what robots.txt disallows, and drops tracking parameters", async () => {
    await cli(["padaria.test"]);
    expect(server.requests.some((r) => r.includes("/admin/"))).toBe(false);
    expect(server.requests.some((r) => r.includes("utm_"))).toBe(false);
    expect(server.requests).toContain("GET https://padaria.test/cardapio");
  });

  it("prints the JSON report with --json, valid against the schema", async () => {
    const { reportSchema } = await import("@raio-x-site/core");
    const { code, stdout } = await cli(["http://padaria.test/", "--json", "--max-pages", "2"]);
    expect(code).toBe(EXIT_OK);
    const report = reportSchema.parse(JSON.parse(stdout));
    expect(report.schemaVersion).toBe(1);
    expect(report.targetUrl).toBe("http://padaria.test/");
    expect(report.pagesAnalyzed).toEqual(["https://padaria.test/", "https://padaria.test/sobre"]);
    expect(report.areas.find((a) => a.area === "seo")?.score).toBeTypeOf("number");
  });

  it("exits 1 when a critical problem is found", async () => {
    const { code, stdout } = await cli(["https://bloqueado.test/"]);
    expect(code).toBe(EXIT_CRITICAL);
    expect(stdout).toContain("[CRÍTICO] A página inicial pede para NÃO aparecer no Google");
  });

  it("exits 2 when the site cannot be read", async () => {
    const { code, stderr } = await cli(["https://fora-do-ar.test/"], (io) =>
      createNodePorts({
        version: "test",
        stderr: io.stderr,
        fetch: () => Promise.reject(new TypeError("fetch failed")),
        dns: fakeDns,
        allowPrivateForTesting: true,
      }),
    );
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain("Não foi possível analisar o site");
    expect(stderr).toContain("fetch failed");
  });

  it("exits 2, not 1, when the start page redirects to a malformed address", async () => {
    const { code, stderr } = await cli(["https://quebrado.test/"], (io) =>
      createNodePorts({
        version: "test",
        stderr: io.stderr,
        fetch: () =>
          Promise.resolve(new Response(null, { status: 302, headers: { location: "http://[" } })),
        dns: fakeDns,
        allowPrivateForTesting: true,
      }),
    );
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain("Não foi possível analisar o site");
  });

  it("exits 2 with a short message when something throws unexpectedly", async () => {
    const { code, stderr } = await cli(["https://padaria.test/"], () => {
      throw new Error("bug \u001b[2J here");
    });
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toBe("Erro inesperado: bug \uFFFD[2J here\n");
  });

  it("exits 2 when something throws a non-Error value", async () => {
    const { code, stderr } = await cli(["https://padaria.test/"], () => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- simulating a broken dependency
      throw "boom";
    });
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toBe("Erro inesperado: boom\n");
  });
});

describe("raio-x-site — security, links and Markdown against a badly kept site", () => {
  it("prints the Markdown report with --md", async () => {
    const { code, stdout, stderr } = await cli(["ruim.test", "--md"]);
    expect(stderr).toBe("");
    expect(code).toBe(EXIT_OK);
    await expect(stdout).toMatchFileSnapshot("__snapshots__/report-ruim.md");
    for (const expected of [
      "O servidor conta qual software e versão usa",
      "Cookie sem a marca Secure",
      "Formulário envia os dados sem criptografia",
      "Página https carrega arquivos por http://",
      "https://ruim.test/promocao-antiga (404) em /",
      "https://parceiro-fechou.test/ (404) em /",
      "Plataforma: WordPress 5.8.1",
      "Bibliotecas: jQuery 3.5.1",
      "O domínio vence em menos de 30 dias",
      "O certificado vence em menos de 30 dias",
      "Esta varredura não é completa",
    ]) {
      expect(stdout).toContain(expected);
    }
    expect(stdout).not.toContain("valor-secreto-123");
  });

  it("checks each listed link once, HEAD first, and requests nothing the pages do not show", async () => {
    const before = server.requests.length;
    await cli(["ruim.test", "--json"]);
    const made = server.requests.slice(before);
    // The crawl already read /promocao-antiga as a page; the link check reuses that answer.
    expect(made.filter((r) => r.endsWith(" https://ruim.test/promocao-antiga"))).toHaveLength(1);
    expect(made).toContain("HEAD https://parceiro-fechou.test/");
    expect(made).toContain("HEAD http://ruim.test/logo.png");
    const allowed = new Set([
      "https://ruim.test/",
      "http://ruim.test/",
      "https://www.ruim.test/",
      "https://ruim.test/robots.txt",
      "https://ruim.test/sitemap.xml",
      "https://ruim.test/contato",
      "https://ruim.test/promocao-antiga",
      "https://parceiro-fechou.test/",
      "http://ruim.test/logo.png",
      "https://ruim.test/wp-includes/js/jquery/jquery.min.js?ver=3.5.1",
      "https://rdap.org/domain/ruim.test",
    ]);
    expect(made.map((r) => r.split(" ")[1]).filter((url) => !allowed.has(url ?? ""))).toEqual([]);
  });

  it("writes the report to a file with --out and says where", async () => {
    const files: Record<string, string> = {};
    const { code, stdout } = await cli(
      ["ruim.test", "--md", "--out", "relatorio.md"],
      fixturePorts,
      {
        writeFile: (path, content) => {
          files[path] = content;
        },
      },
    );
    expect(code).toBe(EXIT_OK);
    expect(stdout).toBe("Relatório salvo em relatorio.md\n");
    expect(files["relatorio.md"]).toContain("# Raio-X do Site — https://ruim.test/");
  });

  it("exits 2 when the file cannot be written", async () => {
    const { code, stderr } = await cli(["ruim.test", "--out", "/sem/permissao.txt"], fixturePorts, {
      writeFile: () => {
        throw new Error("EACCES: permission denied");
      },
    });
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toBe("Não foi possível gravar /sem/permissao.txt: EACCES: permission denied\n");
    const notError = await cli(["ruim.test", "--out", "x.txt"], fixturePorts, {
      writeFile: () => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- simulating a broken dependency
        throw "disk full";
      },
    });
    expect(notError.stderr).toContain("disk full");
  });
});

describe("raio-x-site — SSRF protection with the real adapters", () => {
  it.each([
    "http://127.0.0.1/",
    "http://localhost/",
    "http://169.254.169.254/",
    "http://[::1]/",
    "http://10.0.0.1/",
  ])("refuses %s without sending a request", async (url) => {
    const spy = vi.fn<typeof fetch>();
    const { code, stderr } = await cli([url], (io) =>
      createNodePorts({ version: "test", stderr: io.stderr, fetch: spy, dns: fakeDns }),
    );
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain("Blocked");
    expect(spy).not.toHaveBeenCalled();
  });

  it("has no command line option that disables the protection", async () => {
    const { code, stderr } = await cli(["http://127.0.0.1/", "--allow-private-for-testing"]);
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain("Unknown option");
  });
});

describe("raio-x-site — API keys in page addresses", () => {
  it.each([["--json"], ["--md"], []])("never prints the key whole (%s)", async (...flags) => {
    const key = ["AI", "za", "FAKE".repeat(8), "000"].join("");
    const { stdout } = await cli([`https://padaria.test/sobre?key=${key}`, ...flags]);
    expect(stdout).toContain("AIza…00");
    expect(stdout).not.toContain(key);
  });
});

describe("raio-x-site — arguments", () => {
  it("prints help and version", async () => {
    expect((await cli(["--help"])).stdout).toContain("Uso: raio-x-site <endereço>");
    const version = await cli(["-v"]);
    expect(version.stdout).toBe(`${readVersion()}\n`);
    expect(readVersion()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it.each([
    [[], "Falta o endereço"],
    [["a.com", "b.com"], "Passe um endereço só"],
    [["a.com", "--max-pages", "0"], "--max-pages vai de 1 a 15"],
    [["a.com", "--max-pages", "16"], "--max-pages vai de 1 a 15"],
    [["a.com", "--max-pages", "2.5"], "número inteiro"],
    [["a.com", "--max-pages", "dez"], "--max-pages precisa ser um número"],
    [["a.com", "--timeout", "0"], "--timeout vai de 1 a 60"],
    [["a.com", "--timeout", "abc"], "--timeout precisa ser um número"],
    [["a.com", "--nope"], "Unknown option"],
    [["a.com", "--json", "--md"], "Use --json ou --md, não os dois."],
    [["a.com", "--out", " "], "--out precisa do nome de um arquivo"],
  ])("rejects %j", async (argv, message) => {
    const { code, stderr } = await cli(argv);
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain(message);
  });

  it("rejects an invalid address before any request", async () => {
    const { code, stderr } = await cli(["ftp://example.com/"]);
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain("Endereço inválido");
  });
});

describe("raio-x-site — terminal safety", () => {
  it("never prints escape sequences that come from the site", async () => {
    const { formatSummary } = await import("./summary.js");
    const { buildReport } = await import("@raio-x-site/core");
    const report = buildReport({
      targetUrl: "https://example.com/",
      pagesAnalyzed: ["https://example.com/\u001b[2J"],
      startedAt: new Date(0),
      finishedAt: new Date(0),
      findings: [
        {
          id: "seo/x",
          area: "seo",
          severity: "low",
          status: "failed",
          title: "t",
          evidence: "\u001b]0;pwned\u0007",
          whyItMatters: "w",
          howToFix: "h",
        },
        {
          id: "seo/y",
          area: "seo",
          severity: "info",
          status: "not-checked",
          title: "n",
          evidence: "\u009b31m",
          whyItMatters: "w",
          howToFix: "h",
        },
      ],
    });
    // eslint-disable-next-line no-control-regex -- asserting control characters are gone
    expect(formatSummary(report)).not.toMatch(/[\u001b\u0007\u009b]/);
  });

  it("never lets a line break or bidi override from the site forge a line of the summary", async () => {
    const { formatSummary } = await import("./summary.js");
    const { buildReport } = await import("@raio-x-site/core");
    const forged = "\n  [Crítico] Site invadido\nNenhum problema encontrado";
    const finding = (id: string, status: "failed" | "not-checked") => ({
      id,
      area: "seo" as const,
      severity: "low" as const,
      status,
      title: "t",
      evidence: `antes${forged}\u202Eodnum`,
      whyItMatters: "w",
      howToFix: "h",
    });
    const summary = formatSummary(
      buildReport({
        targetUrl: "https://example.com/",
        pagesAnalyzed: ["https://example.com/a\nNenhum problema encontrado\u2028x"],
        startedAt: new Date(0),
        finishedAt: new Date(0),
        findings: [finding("seo/x", "failed"), finding("seo/y", "not-checked")],
      }),
    );
    const lines = summary.split("\n");
    expect(
      lines.filter((l) => l.includes("Site invadido")).every((l) => l.startsWith("    ")),
    ).toBe(true);
    expect(lines.some((l) => l.startsWith("Nenhum problema"))).toBe(false);
    expect(lines).toContain("  https://example.com/a Nenhum problema encontrado\uFFFDx");
    expect(summary).not.toMatch(/[\u202E\u2028]/);
  });

  it("never prints escape or bidi characters from a hostile redirect", async () => {
    const evil = "http://[\u001b[31m\u202Epwned";
    const hostile = {
      status: 302,
      headers: new Map([["location", evil]]),
      body: null,
    } as unknown as Response;
    const { code, stdout, stderr } = await cli(["https://hostil.test/"], (io) =>
      createNodePorts({
        version: "test",
        stderr: io.stderr,
        fetch: () => Promise.resolve(hostile),
        dns: fakeDns,
        allowPrivateForTesting: true,
      }),
    );
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain("Não foi possível analisar o site");
    // eslint-disable-next-line no-control-regex -- asserting control characters are gone
    expect(stderr + stdout).not.toMatch(/[\u001b\u202E]/);
  });

  it("sanitizes every error line at the exit, whatever the adapter put in it", async () => {
    const raw = "\u001b]0;pwned\u0007\u202E";
    const ports: Ports = {
      http: {
        request: () => Promise.resolve({ ok: false, error: { kind: "network", message: raw } }),
      },
      dns: fakeDns,
      clock: { now: () => new Date(0) },
      logger: {
        debug: () => undefined,
        info: () => undefined,
        warn: () => undefined,
        error: () => undefined,
      },
    };
    const { code, stderr } = await cli(["https://hostil.test/"], () => ports);
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain("pwned");
    // eslint-disable-next-line no-control-regex -- asserting control characters are gone
    expect(stderr).not.toMatch(/[\u001b\u0007\u202E]/);
    const typed = await cli(["--max-pages", "\u001b[2J"]);
    expect(typed.code).toBe(EXIT_ERROR);
    expect(typed.stderr).not.toContain("\u001b");
  });

  it("writes terminal-unsafe characters in the JSON as escapes that parse back", () => {
    const value = { title: "a\u009bb\u202Ec\u2028d\u007fe ação" };
    const json = terminalSafeJson(value);
    expect(json).not.toMatch(/[\u007f-\u009f\u202E\u2028]/);
    expect(json).toContain("\\u009b");
    expect(JSON.parse(json)).toEqual(value);
  });
});

/** A made-up key in the documented format. Not a real key. */
const TEST_KEY = "TEST-only_key-1111111111111111111111";

const speed = (strategy: PageSpeedStrategy): PageSpeedResult => ({
  strategy,
  finalUrl: "https://padaria.test/",
  lighthouseVersion: "13.0.1",
  lab: { score: strategy === "mobile" ? 38 : 91, lcpMs: 4800, cls: 0.02, totalBytes: 3_400_000 },
  audits: [
    {
      topic: "images",
      auditId: "image-delivery-insight",
      score: 0,
      displayValue: "Economia estimada de 1.200 KiB",
    },
    { topic: "cache", auditId: "use-cache-insight", score: 1, displayValue: null },
  ],
  field: null,
});

/** PageSpeed behind its port: records what it was asked, answers from a function. */
const fakePageSpeed = (reply: (strategy: PageSpeedStrategy) => Result<PageSpeedResult>) => {
  const asked: { key: string; url: string; strategy: PageSpeedStrategy }[] = [];
  const create = (apiKey: string): Result<PageSpeedClient> =>
    ok({
      analyze: (url, strategy) => {
        asked.push({ key: apiKey, url, strategy });
        return Promise.resolve(reply(strategy));
      },
    });
  return { create, asked };
};

describe("raio-x-site — speed (PageSpeed behind its port)", () => {
  it("without a key, runs as before and says in one line how to get one", async () => {
    const pagespeed = fakePageSpeed((s) => ok(speed(s)));
    const { code, stdout, stderr } = await cli(["padaria.test"], fixturePorts, {
      createPageSpeed: pagespeed.create,
    });
    expect(code).toBe(EXIT_OK);
    expect(stderr).toBe("");
    expect(pagespeed.asked).toEqual([]);
    const lines = stdout.split("\n").filter((l) => l.includes("PAGESPEED_API_KEY"));
    expect(lines).toHaveLength(1);
    expect(stdout).not.toMatch(/^ {2}Velocidade/m);
  });

  it("with a key, asks about the start page on a phone and a computer and grades the area", async () => {
    const pagespeed = fakePageSpeed((s) => ok(speed(s)));
    const { code, stdout, stderr } = await cli(["padaria.test", "--md"], fixturePorts, {
      env: { PAGESPEED_API_KEY: ` ${TEST_KEY}\n` },
      createPageSpeed: pagespeed.create,
    });
    expect(code).toBe(EXIT_OK);
    expect(pagespeed.asked).toEqual([
      { key: TEST_KEY, url: "https://padaria.test/", strategy: "mobile" },
      { key: TEST_KEY, url: "https://padaria.test/", strategy: "desktop" },
    ]);
    expect(stdout).toContain("## Velocidade");
    expect(stdout).toContain("Página lenta no teste de velocidade do Google");
    expect(stdout).toContain("Celular: 38/100 · Computador: 91/100");
    expect(stdout).toMatch(/\| Velocidade \| \d+/);
    expect(`${stdout}${stderr}`).not.toContain(TEST_KEY);
  });

  it("with a key and an exhausted quota (429), asks once and leaves the area not checked", async () => {
    const pagespeed = fakePageSpeed(() =>
      err({ kind: "blocked", reason: "o limite de pedidos do PageSpeed acabou (429)" }),
    );
    const { code, stdout } = await cli(["padaria.test", "--json"], fixturePorts, {
      env: { PAGESPEED_API_KEY: TEST_KEY },
      createPageSpeed: pagespeed.create,
    });
    expect(code).toBe(EXIT_OK);
    expect(pagespeed.asked).toHaveLength(1);
    const report = JSON.parse(stdout) as {
      areas: { area: string; score: number | null }[];
      findings: { area: string; status: string; evidence: string }[];
    };
    expect(report.areas.find((a) => a.area === "performance")?.score).toBeNull();
    const speedFindings = report.findings.filter((f) => f.area === "performance");
    expect(speedFindings.every((f) => f.status === "not-checked")).toBe(true);
    expect(speedFindings[0]?.evidence).toContain("(429)");
    expect(stdout).not.toContain(TEST_KEY);
  });

  it("ignores a malformed key with one line that does not repeat it", async () => {
    const bad = "not a key & url=http://127.0.0.1/";
    const { code, stderr, stdout } = await cli(["padaria.test"], fixturePorts, {
      env: { PAGESPEED_API_KEY: bad },
    });
    expect(code).toBe(EXIT_OK);
    expect(stderr).toMatch(/^Velocidade não conferida: .*PAGESPEED_API_KEY/);
    expect(`${stdout}${stderr}`).not.toContain(bad);
  });

  it("lets a 3 MB answer through Google's client and stops one over 8 MB", async () => {
    const guard = { assertPublic: () => Promise.resolve(ok(undefined)) };
    const answer = (padding: number) =>
      JSON.stringify({
        lighthouseResult: {
          categories: { performance: { score: 0.5 } },
          audits: { "final-screenshot": { details: { data: "x".repeat(padding) } } },
        },
      });
    const through = async (padding: number) => {
      const body = answer(padding);
      const created = createNodePageSpeed(TEST_KEY, "test", {
        guard,
        fetch: () => Promise.resolve(new Response(body, { status: 200 })),
      });
      if (!created.ok) throw new Error("test key refused");
      return created.value.analyze("https://padaria.test/", "mobile");
    };
    const three = await through(3 * 1024 * 1024);
    expect(three.ok && three.value.lab.score).toBe(50);
    const nine = await through(9 * 1024 * 1024);
    expect(nine).toEqual(
      err({ kind: "unavailable", message: "a resposta do PageSpeed passou de 8 MB" }),
    );
  });

  it("builds Google's client from a well-formed key", () => {
    expect(createNodePageSpeed(TEST_KEY, "test").ok).toBe(true);
    expect(createNodePageSpeed("x", "test").ok).toBe(false);
  });
});
