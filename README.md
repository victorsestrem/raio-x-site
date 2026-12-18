# Raio-X do Site

**English** · [Português](README.pt-BR.md)

[![CI](https://github.com/victorsestrem/raio-x-site/actions/workflows/ci.yml/badge.svg)](https://github.com/victorsestrem/raio-x-site/actions/workflows/ci.yml)
[![CodeQL](https://github.com/victorsestrem/raio-x-site/actions/workflows/codeql.yml/badge.svg)](https://github.com/victorsestrem/raio-x-site/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **Status: in development.** The foundation (monorepo, domain core, CI) is in place; the collectors,
> checks, CLI and web page land in the next phases. Nothing is published yet.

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

From Phase 1 on, these rules live in the HTTP adapter and are covered by tests (including a list of
forbidden paths the engine must never request).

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

| Package / app       | Role                                                                                   | Status     |
| ------------------- | -------------------------------------------------------------------------------------- | ---------- |
| `packages/core`     | Domain: `Check`, `Finding`, `Severity`, scoring, `Result`, ports. No I/O, no Node APIs | ✅ Phase 0 |
| `packages/checks`   | One folder per area; each check is a pure function over a snapshot                     | Phase 1–2  |
| `packages/adapters` | Port implementations: polite HTTP with SSRF protection, DNS, browser, PageSpeed        | Phase 1–2  |
| `packages/report`   | JSON (with schema), Markdown and HTML output                                           | Phase 1    |
| `apps/cli`          | `npx raio-x-site <url>` with Playwright for full screenshots                           | Phase 1    |
| `apps/worker`       | Cloudflare Worker running the engine in small batches                                  | Phase 3    |
| `apps/web`          | Static page on GitHub Pages                                                            | Phase 3    |

Why these choices: [ADR 0001 — Ports & Adapters monorepo](docs/adr/0001-ports-and-adapters-monorepo.md)
and [ADR 0002 — Free hosting on Cloudflare and GitHub Pages](docs/adr/0002-free-hosting-cloudflare-and-pages.md).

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

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md), including how to write a new
check. Please read the [Code of Conduct](CODE_OF_CONDUCT.md). Found a vulnerability? Follow
[SECURITY.md](SECURITY.md) and report it privately.

## License

[MIT](LICENSE) © SestremLabs
