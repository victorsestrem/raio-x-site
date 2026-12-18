# Raio-X do Site

**English** · [Português](README.pt-BR.md)

[![CI](https://github.com/victorsestrem/raio-x-site/actions/workflows/ci.yml/badge.svg)](https://github.com/victorsestrem/raio-x-site/actions/workflows/ci.yml)
[![CodeQL](https://github.com/victorsestrem/raio-x-site/actions/workflows/codeql.yml/badge.svg)](https://github.com/victorsestrem/raio-x-site/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **Status: in development.** The engine runs from the command line with the SEO checks; security,
> links, mobile, accessibility, privacy and the web page land in the next phases. Nothing is published
> to npm yet.

A free, open source **website check-up**. Type an address and get a report on what can be improved —
speed, SEO, broken links, front-end errors, visible security, mobile layout, accessibility, sales
signals and privacy (LGPD) — each finding with evidence, why it matters and how to fix it, and a
0–100 score per area.

The interface is in Brazilian Portuguese; the code, commits and docs are in English.

## How it will work

One engine, three ways to use it:

| Entry point                                      | For                     | Phase |
| ------------------------------------------------ | ----------------------- | ----- |
| Web page (static, on GitHub Pages)               | site owners             | v1    |
| `npx raio-x-site https://example.com`            | developers and agencies | v1    |
| GitHub Action that attaches the report to the PR | developers              | v1.1  |

## Responsible use

Raio-X only looks at what **any visitor can see while browsing**. There is no domain ownership
verification, so the engine is deliberately limited:

- **Does:** open pages, read HTML, headers, cookies, the TLS certificate, public DNS, `robots.txt`,
  `sitemap.xml` and the links the pages themselves show.
- **Does not:** guess hidden files or folders (`/.env`, `/.git`, backups), try to log in, submit
  malicious input to forms, scan ports or force anything.
- **Polite:** at most 1 request per second to the site, up to 15 pages per analysis, honours
  `robots.txt` beyond the first page, and identifies itself in the User-Agent with a link to this
  repository.
- **Reports, never exploits:** every finding says what is wrong and how to fix it — never how to
  attack it.
- **Third parties:** the analyzed domain is looked up in the public DNS-over-HTTPS resolvers of
  Cloudflare (`cloudflare-dns.com`) and, as a fallback, Google (`dns.google`).

These rules live in the HTTP adapter (`packages/adapters`) and the collector, and are covered by tests:
a list of forbidden paths the engine never requests, private and cloud-metadata addresses refused on
every redirect, pacing checked with a fake clock, and robots.txt honoured for every page but the first.

## Architecture

A TypeScript monorepo in **Ports & Adapters** (hexagonal architecture). The core knows nothing about
where it runs; each check is an isolated plugin, testable offline against a saved snapshot.

```mermaid
flowchart LR
  subgraph entry[Entry points]
    CLI["apps/cli<br/>(Node.js)"]
    WEB["apps/web<br/>(GitHub Pages)"]
    WORKER["apps/worker<br/>(Cloudflare Worker)"]
  end

  subgraph engine[Engine]
    direction LR
    COLLECT[Collect<br/>snapshot] --> CHECK[Check<br/>pure functions] --> SCORE[Score<br/>0–100 per area] --> REPORT[Report<br/>JSON · Markdown · HTML]
  end

  subgraph pkgs[Packages]
    CORE["packages/core<br/>domain + ports"]
    CHECKS["packages/checks"]
    ADAPTERS["packages/adapters<br/>HTTP · DNS · browser"]
    REP["packages/report"]
  end

  WEB --> WORKER
  CLI --> engine
  WORKER --> engine
  COLLECT -. uses .-> ADAPTERS
  CHECK -. uses .-> CHECKS
  REPORT -. uses .-> REP
  ADAPTERS -- implement ports of --> CORE
  CHECKS --> CORE
  REP --> CORE
```

| Package / app        | Role                                                                                       | Status     |
| -------------------- | ------------------------------------------------------------------------------------------ | ---------- |
| `packages/core`      | Domain: `Check`, `Finding`, `Severity`, scoring, `Result`, ports. No I/O, no Node APIs     | ✅ Phase 0 |
| `packages/collector` | Builds the snapshot in resumable batches: pages, robots.txt, sitemap, redirects, DNS       | ✅ Phase 1 |
| `packages/checks`    | One folder per area; each check is a pure function over a snapshot (SEO ✅)                | Phase 1–2  |
| `packages/adapters`  | Polite HTTP with two-layer SSRF protection, DNS over HTTPS ✅; browser and PageSpeed later | Phase 1–2  |
| `packages/report`    | JSON (with schema), Markdown and HTML output                                               | Phase 1    |
| `apps/cli`           | `raio-x-site <url>` with a summary or `--json` ✅; screenshots later                       | Phase 1–2  |
| `apps/worker`        | Cloudflare Worker running the engine in small batches                                      | Phase 3    |
| `apps/web`           | Static page on GitHub Pages                                                                | Phase 3    |

Why these choices: [ADR 0001 — Ports & Adapters monorepo](docs/adr/0001-ports-and-adapters-monorepo.md),
[ADR 0002 — Free hosting on Cloudflare and GitHub Pages](docs/adr/0002-free-hosting-cloudflare-and-pages.md)
and [ADR 0003 — Batched collection, HTML parser and SSRF in two layers](docs/adr/0003-batched-collection-parser-and-ssrf.md).

Engineering practices: TypeScript `strict` with `noUncheckedIndexedAccess` and
`exactOptionalPropertyTypes`, typed errors (`Result`) instead of exceptions, ESLint
(`typescript-eslint` strict + type-checked), Vitest with coverage thresholds, CodeQL, Dependabot,
actions pinned by SHA and Conventional Commits.

## Run locally

Requirements: Node.js 24 and pnpm 10 (`corepack enable` picks the right pnpm version).

```bash
git clone https://github.com/victorsestrem/raio-x-site.git
cd raio-x-site
pnpm install
pnpm test          # unit tests
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm build         # compile packages
```

## Use the CLI

Not on npm yet: build it from the repository, then point it at any public website.

```bash
pnpm install && pnpm build
node apps/cli/dist/bin.js example.com                  # summary in the terminal (Portuguese)
node apps/cli/dist/bin.js example.com --json > r.json  # full report, see packages/core/report.schema.json
node apps/cli/dist/bin.js example.com --max-pages 5 --timeout 15
```

Exit codes: `0` no critical problem, `1` at least one critical problem (handy in CI), `2` error
(invalid address, site unreachable). Addresses that point inside a network (`localhost`, `10.0.0.1`,
`169.254.169.254`…) are refused before any request.

Real output, from the test suite running the CLI against a local fixture site served over HTTP
([`apps/cli/src/main.test.ts`](apps/cli/src/main.test.ts)):

```text
Raio-X do Site — https://padaria.test/
3 páginas lidas em 0,0 s

Nota geral: 70/100
  SEO            70/100   6 problemas · 17 ok

Problemas, do mais grave ao mais leve:
  [MÉDIO]   Páginas diferentes com o mesmo título
            “Padaria Pão Quente — pães artesanais em Curitiba” em /, /cardapio
            Como corrigir: Escreva um título diferente para cada página, dizendo o que só aquela página tem.
  [BAIXO]   Página sem endereço canônico
            Sem canônico: /sobre, /cardapio
            Como corrigir: Adicione <link rel="canonical" href="https://seusite.com.br/pagina"> em cada página, com o endereço completo dela.
  [BAIXO]   Títulos pulam níveis (ex.: de h1 direto para h3)
            Saltos: /sobre (h1 → h3)
            Como corrigir: Use os níveis em sequência: h1, depois h2, e h3 só dentro de um h2. Para mudar o tamanho da letra, use CSS, não outro nível.
  [BAIXO]   Meta descrição curta ou longa demais (ideal: 70 a 160 caracteres)
            Fora do tamanho (caracteres): /cardapio (8)
            Como corrigir: Reescreva cada descrição para ficar entre 70 e 160 caracteres.
  [BAIXO]   Sem dados estruturados (schema.org)
            Nenhum bloco JSON-LD nas páginas lidas.
            Como corrigir: Adicione um bloco <script type="application/ld+json"> com o tipo do seu negócio (LocalBusiness, Organization, Product…). Teste no "Teste de pesquisa aprimorada" do Google.
  [BAIXO]   Sem cartão para o X (Twitter)
            Sem <meta name="twitter:card">.
            Como corrigir: Adicione <meta name="twitter:card" content="summary_large_image">. O X aproveita o og:title, og:description e og:image.

Páginas lidas:
  https://padaria.test/
  https://padaria.test/sobre
  https://padaria.test/cardapio

Relatório completo: acrescente --json
```

The JSON report carries `schemaVersion`, every finding with `id`, `severity`, `status`, `evidence`,
`whyItMatters` and `howToFix`, and the score per area. Its JSON Schema, generated from the zod schema,
is [`packages/core/report.schema.json`](packages/core/report.schema.json).

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md), including how to write a new
check. Please read the [Code of Conduct](CODE_OF_CONDUCT.md). Found a vulnerability? Follow
[SECURITY.md](SECURITY.md) and report it privately.

## License

[MIT](LICENSE) © SestremLabs
