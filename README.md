# Raio-X do Site

**English** · [Português](README.pt-BR.md)

[![CI](https://github.com/victorsestrem/raio-x-site/actions/workflows/ci.yml/badge.svg)](https://github.com/victorsestrem/raio-x-site/actions/workflows/ci.yml)
[![CodeQL](https://github.com/victorsestrem/raio-x-site/actions/workflows/codeql.yml/badge.svg)](https://github.com/victorsestrem/raio-x-site/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **Status: in development.** The engine runs from the command line with the SEO, visible security,
> broken links, sales and "built with" checks, and writes a Markdown or JSON report; with `--full` it also
> opens the pages in a real browser for screenshots in six sizes, mobile layout, front-end errors,
> accessibility and privacy, and with a free Google key of your own it grades speed through PageSpeed
> Insights. The web page lands in Phase 3. Nothing is published to npm yet.

A free, open source **website check-up**. Type an address and get a report on what can be improved —
speed, SEO, broken links, front-end errors, visible security, mobile layout, accessibility, sales
signals and privacy (LGPD) — each finding with evidence, why it matters and how to fix it, and a
0–100 score per area. Sales has a score of its own and does not count in the overall one: a missing
item there is an opportunity, not a defect.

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
- **Polite:** pages and links are read at no more than 1 request per second to the site, up to 15
  pages per analysis, honouring `robots.txt` beyond the first page. Every request identifies itself in
  the User-Agent with a link to this repository.
- **Links, slowly:** only the links and files the pages read actually show, `HEAD` first (`GET` only
  when `HEAD` is refused), at most 100 internal links, 50 external links and 50 files per analysis.
  An external link is checked itself only — nothing behind it is crawled. Links that look like
  actions (log out, unsubscribe, add to cart, delete) are never requested, the whole link phase
  stops after 120 seconds, and a site that turns robots away (401, 403, 429, 999) is reported as not
  checked, never as broken.
- **Speed, through Google:** with `PAGESPEED_API_KEY` set, the start page's address is sent to
  Google's PageSpeed Insights twice (phone, then computer), only after it passes the same
  public-address check as every other request; Google's servers then load the page. The key is read
  from the environment and never written to a report, an error or a log.
- **In a browser (`--full`), only looking:** the start page and at most two internal pages already
  read, in six screen sizes. The browser never clicks, types, scrolls to trigger anything, accepts a
  cookie banner or downloads a file; it waits a moment after the page loads, takes a screenshot and
  measures the layout. The browser has no network of its own: what the page asks for is fetched by
  the engine, each redirect included, through the same protection against internal addresses.
  WebSockets are never connected, and WebRTC and QUIC are turned off.
- **The browser loads a page like any visitor's does:** the 1 request per second limit is for reading
  pages and links, not for `--full`. There, the images, scripts and styles of a page load in parallel,
  as in any browser. That is up to 18 openings (3 pages × 6 sizes), one at a time, at least 1 second
  apart.
- **The site's own trackers really run:** with `--full` the page's scripts work as they do for any
  visitor, so its analytics and ad tools receive the visit. It may show up in the site's reports as up
  to 18 page views, and count in its measurement and ad accounts.
- **Cookies by name only:** the report shows the name and domain of a cookie, never its value.
- **No verdicts on the law:** the privacy part compares what the page does before any click with the
  guide of the Brazilian data protection authority (ANPD), quoting the page. It is not legal advice.
- **Accessibility is only partly automatic:** [axe-core](https://github.com/dequelabs/axe-core) finds
  about 57% of the problems, so a clean result does not mean the page is accessible.
- **Reports, never exploits:** every finding says what is wrong and how to fix it — never how to
  attack it.
- **Third parties:** the analyzed domain is looked up in the public DNS-over-HTTPS resolvers of
  Cloudflare (`cloudflare-dns.com`) and, as a fallback, Google (`dns.google`), and its registration
  data in RDAP through `rdap.org`, which forwards to the domain's registry. When a page loads a known
  library with the version in its file name or folder (`jquery-3.5.1.min.js`), that **name and version** — nothing about the site — are
  looked up in the public [OSV](https://osv.dev) vulnerability database (`api.osv.dev`), at most 5
  per analysis.

These rules live in the HTTP adapter (`packages/adapters`) and the collector, and are covered by tests:
a list of forbidden paths the engine never requests, private and cloud-metadata addresses refused on
every redirect, pacing checked with a fake clock, and robots.txt honoured for every page but the first.

## What the report checks today

Every finding has an id (`<area>/<slug>`), a severity, the evidence seen, why it matters and how to
fix it. What could not be checked is listed as such and never lowers a score.

| Area          | Checks                                                                                                                                                                                                                                                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Speed         | with a PageSpeed key: Google's lab score on a phone and a computer, LCP and CLS, page weight, images, fonts, unused JavaScript and CSS, how the HTML is delivered (compression, server, redirects), cache — and, apart, what real visitors saw in the last 28 days when Google has enough of them                                         |
| SEO           | title and description, headings, `lang`, canonical, `noindex`, robots.txt, sitemap, https and www, Open Graph and X cards, favicon, structured data, duplicate titles and descriptions                                                                                                                                                    |
| Security      | https and the http→https redirect, TLS certificate (expired, untrusted, expiring, old protocol), HSTS, CSP, frame protection, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, server version exposed, cookie flags (names only, never values), forms posting over http, mixed content, SPF, DMARC, domain expiry       |
| Links         | broken internal and external links, files that do not load, pages that answer an error, redirect chains                                                                                                                                                                                                                                   |
| Mobile        | `--full` only: page wider than the screen, pop-up covering more than half of the phone screen, no visible menu, buttons and links too small for a finger, text too small to read, main button only below the fold — measured in six sizes (phone and tablet, portrait and landscape, laptop, desktop), with the screenshots in the report |
| Front-end     | errors in the browser console (`--full`), the same `id` used twice, HTML comments left in the page (count only), secret keys exposed in the page or its scripts (shown masked), libraries with a public vulnerability in the version used (OSV)                                                                                           |
| Accessibility | `--full` only: axe-core with the WCAG 2.0, 2.1 and 2.2 rules (A and AA) on a phone and a computer — contrast, image descriptions, field, button and link names, language, page title, blocked zoom and others; what the tool is unsure about is listed for a person to check, without touching the score                                  |
| Privacy       | `--full`: ad and analytics trackers that act before consent (Google Ads, Google Analytics, Meta, TikTok, LinkedIn, Hotjar, Clarity), cookies stored on opening the page (names only), a cookie notice without "reject", with a less visible one or with boxes already ticked. Always: link to a privacy policy in Portuguese              |
| Sales         | WhatsApp, phone and e-mail links, phone written but not clickable, a call to action, contact form, address or map, opening hours, testimonials — only for sites that look like a business, never above medium                                                                                                                             |
| Built with    | CMS, server and CDN, libraries with the version their file address declares — information only, no score                                                                                                                                                                                                                                  |

The certificate is read over a TLS connection, which only the CLI can open; on the Worker it will be
reported as not checked. DKIM cannot be seen from outside (its selector is private), so it is shown
as information. See [ADR 0004](docs/adr/0004-optional-tls-port-batched-links-and-rdap.md).

Without `--full`, the checks that need a browser are listed as not checked ("run with `--full`"), never
as an error. The phone sizes open in WebKit — the engine of every browser on the iPhone — and the
others in Chromium; when WebKit is not installed, the phone sizes open in Chromium and the report says
so. See [ADR 0005](docs/adr/0005-optional-browser-port-and-playwright.md), and
[ADR 0006](docs/adr/0006-accessibility-privacy-and-sales-checks.md) for accessibility, privacy and sales.

Without a PageSpeed key, the speed area is listed as not checked, with one line on how to get a key,
and has no score, so the overall score does not change. See
[ADR 0007](docs/adr/0007-pagespeed-port-and-speed-area.md).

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

| Package / app        | Role                                                                                                        | Status     |
| -------------------- | ----------------------------------------------------------------------------------------------------------- | ---------- |
| `packages/core`      | Domain: `Check`, `Finding`, `Severity`, scoring, `Result`, ports. No I/O, no Node APIs                      | ✅ Phase 0 |
| `packages/collector` | Builds the snapshot in resumable batches: pages, robots.txt, sitemap, redirects, DNS, TLS, RDAP, links      | ✅ Phase 1 |
| `packages/checks`    | One folder per area; each check is a pure function over a snapshot                                          | Phase 1–2  |
| `packages/adapters`  | Polite HTTP with two-layer SSRF protection, DNS over HTTPS, TLS reader, optional browser, OSV, PageSpeed ✅ | Phase 1–2  |
| `packages/report`    | Markdown ✅ (JSON with schema lives in `core`); HTML later                                                  | Phase 1    |
| `apps/cli`           | `raio-x-site <url>` with a summary, `--md`, `--json`, `--out` and `--full` (screenshots) ✅                 | Phase 1–2  |
| `apps/worker`        | Cloudflare Worker running the engine in small batches                                                       | Phase 3    |
| `apps/web`           | Static page on GitHub Pages                                                                                 | Phase 3    |

Why these choices: [ADR 0001 — Ports & Adapters monorepo](docs/adr/0001-ports-and-adapters-monorepo.md),
[ADR 0002 — Free hosting on Cloudflare and GitHub Pages](docs/adr/0002-free-hosting-cloudflare-and-pages.md)
[ADR 0003 — Batched collection, HTML parser and SSRF in two layers](docs/adr/0003-batched-collection-parser-and-ssrf.md)
[ADR 0004 — Optional TLS port, links checked in batches, RDAP](docs/adr/0004-optional-tls-port-batched-links-and-rdap.md)
[ADR 0005 — Optional browser port on Playwright](docs/adr/0005-optional-browser-port-and-playwright.md)
and [ADR 0006 — Accessibility, privacy and sales checks](docs/adr/0006-accessibility-privacy-and-sales-checks.md).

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
node apps/cli/dist/bin.js example.com --md --out r.md  # full report in Markdown, saved to a file
node apps/cli/dist/bin.js example.com --json > r.json  # full report, see packages/core/report.schema.json
node apps/cli/dist/bin.js example.com --max-pages 5 --timeout 15
```

Exit codes: `0` no critical problem, `1` at least one critical problem (handy in CI), `2` error
(invalid address, site unreachable). Addresses that point inside a network (`localhost`, `10.0.0.1`,
`169.254.169.254`…) are refused before any request.

Real output, from the test suite running the CLI against local fixture sites served over HTTP
([`apps/cli/src/main.test.ts`](apps/cli/src/main.test.ts)). The summary, for a fairly well kept site
([snapshot](apps/cli/src/__snapshots__/summary-padaria.txt)):

```text
Raio-X do Site — https://padaria.test/
3 páginas lidas em 0,0 s

Nota geral: 73/100
  SEO            70/100   6 problemas · 17 ok
  Links         100/100   0 problemas · 5 ok
  Segurança      48/100   7 problemas · 16 ok
  Venda          72/100   4 problemas · 0 ok

De que é feito:
  Plataforma do site não identificada
  Servidor e CDN não identificados
  Nenhuma biblioteca conhecida identificada

Problemas, do mais grave ao mais leve:
  [MÉDIO]   Nenhum botão que chame para uma ação
            Não encontrado no HTML de 3 páginas.
            Como corrigir: Escolha a ação mais importante do site e faça dela um botão em destaque no começo da página, com um verbo no texto.
  [MÉDIO]   Nenhuma forma de contato à vista
            Sem WhatsApp, telefone, e-mail ou formulário no HTML de 3 páginas.
            Como corrigir: Ponha no topo e no rodapé de todas as páginas pelo menos um contato que funcione com um toque: WhatsApp, telefone ou e-mail.
  [MÉDIO]   Falta a política de segurança de conteúdo (CSP)
            Sem Content-Security-Policy na página inicial.
            Como corrigir: Comece com Content-Security-Policy-Report-Only para ver o que o site carrega, ajuste a lista e depois troque para Content-Security-Policy. Um começo comum: default-src 'self'; frame-ancestors 'self'.
  [MÉDIO]   Domínio sem DMARC
            Nenhum registro v=DMARC1 em _dmarc do domínio.
            Como corrigir: Crie um registro TXT em _dmarc.seudominio com v=DMARC1; p=none; rua=mailto:seu-email, acompanhe os relatórios e depois suba para p=quarantine ou p=reject.
  [MÉDIO]   O site pode ser aberto dentro de outro site (sem proteção contra iframe)
            Sem frame-ancestors na CSP e sem X-Frame-Options.
            Como corrigir: Envie Content-Security-Policy: frame-ancestors 'self' (ou X-Frame-Options: SAMEORIGIN, para navegadores antigos).
  [MÉDIO]   Falta o cabeçalho HSTS (Strict-Transport-Security)
            Sem Strict-Transport-Security na página inicial.
            Como corrigir: Envie o cabeçalho Strict-Transport-Security: max-age=31536000; includeSubDomains em todas as respostas https (na hospedagem, no servidor ou na CDN).
  [MÉDIO]   Páginas diferentes com o mesmo título
            “Padaria Pão Quente — pães artesanais em Curitiba” em /, /cardapio
            Como corrigir: Escreva um título diferente para cada página, dizendo o que só aquela página tem.
  [BAIXO]   Sem link para uma política de privacidade em português
            Nenhum link de política nas páginas lidas.
            Como corrigir: Escreva, em português simples, quais dados o site guarda, para quê, por quanto tempo e como pedir para apagar. Ponha o link no rodapé de todas as páginas.
  [BAIXO]   Sem endereço nem mapa
            Não encontrado no HTML de 3 páginas.
            Como corrigir: Escreva o endereço completo no rodapé, com link para o mapa. Se não atende no local, diga a região atendida.
  [BAIXO]   Sem depoimentos ou avaliações
            Não encontrado no HTML de 3 páginas.
            Como corrigir: Mostre de dois a cinco depoimentos reais, com o nome de quem deu e a autorização da pessoa.
  [BAIXO]   Falta X-Content-Type-Options: nosniff
            Sem X-Content-Type-Options na página inicial.
            Como corrigir: Envie X-Content-Type-Options: nosniff em todas as respostas.
  [BAIXO]   Sem Permissions-Policy
            Sem Permissions-Policy na página inicial.
            Como corrigir: Envie Permissions-Policy desligando o que o site não usa, por exemplo: camera=(), microphone=(), geolocation=().
  [BAIXO]   Sem Referrer-Policy (ou uma que vaza o endereço completo)
            Sem Referrer-Policy na página inicial.
            Como corrigir: Envie Referrer-Policy: strict-origin-when-cross-origin.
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

Bom saber:
  Privacidade (LGPD): Este relatório não é parecer jurídico. Ele mostra o que a página faz antes de qualquer clique e compara com o guia de cookies da ANPD (v1.0, out/2022). A decisão final é de quem cuida da parte jurídica.
  Venda: É oportunidade, não defeito, e não conta na nota geral.

Não conferido (não entra na nota):
  - 11 itens: Conferência automática de acessibilidade; A página mostra erros no console do navegador; O botão principal só aparece depois de rolar, no celular; A página é mais larga que a tela do celular ou do tablet; Uma janela tampa mais da metade da tela do celular ao abrir; Sem menu visível no celular; Botões e links pequenos demais para o dedo no celular; Letra pequena demais para ler no celular; Rastreador de anúncio liga antes do aceite de cookies; Medição de visitas liga antes do aceite de cookies; Aviso de cookies
    Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).

Páginas lidas:
  https://padaria.test/
  https://padaria.test/sobre
  https://padaria.test/cardapio

Relatório completo: acrescente --md (Markdown) ou --json
```

The start of the `--md` report for a badly kept site (the full file is
[`report-ruim.md`](apps/cli/src/__snapshots__/report-ruim.md)):

```text
# Raio-X do Site — https://ruim.test/

Análise de 18/12/2026 às 09:00 (horário de Brasília): 3 páginas lidas em 0,0 s. Só o que qualquer visitante vê. Alguns itens não puderam ser conferidos (lista no fim).

## Resumo

**Nota geral: 35/100** · 31 problemas (6 alto, 11 médio, 14 baixo) · 24 itens ok · 12 não conferidos

| Área | Nota | Problemas | Ok | Não conferido | Informações |
| --- | ---: | ---: | ---: | ---: | ---: |
| SEO | 46/100 | 8 | 12 | 0 | 0 |
| Links | 60/100 | 3 | 2 | 0 | 0 |
| Erros do site | — | 0 | 3 | 2 | 1 |
| Segurança | 0/100 | 15 | 7 | 0 | 1 |
| Celular | — | 0 | 0 | 6 | 0 |
| Acessibilidade | — | 0 | 0 | 1 | 0 |
| Venda | 72/100 | 4 | 0 | 0 | 0 |
| Privacidade (LGPD) | — | 1 | 0 | 3 | 0 |
| De que é feito | — | 0 | 0 | 0 | 3 |

A nota de cada área começa em 100 e perde pontos por problema: crítico −40, alto −20, médio −10, baixo −4. Área marcada com — não leva nota (só informação, ou o principal não pôde ser conferido).

## Problemas, do mais grave ao mais leve

### Alto (6)

#### Links quebrados dentro do próprio site

Links · `links/internal-broken`

- **O que vimos:** https://ruim.test/promocao-antiga (404) em /
- **Por que importa:** Quem clica e cai numa página de erro desiste, e o Google entende que o site está mal cuidado. Link interno quebrado também desperdiça a relevância que a página passaria adiante.
- **Como corrigir:** Corrija o endereço de cada link apontado ou, se a página saiu do ar de vez, crie um redirecionamento 301 do endereço antigo para a página que a substitui.

…
```

### With a browser: `--full`

The browser is optional, so a plain `pnpm install` does not download it. To turn it on, install the
browser engines once (about 900 MB on macOS, in Playwright's cache folder, outside the project):

```bash
npx playwright@1.66.1 install chromium webkit
node apps/cli/dist/bin.js example.com --full --md --out report/report.md
```

`--full` opens the start page and up to two internal pages in six sizes and saves the screenshots next
to the report (`report/prints/01-inicio-celular-em-pe-390x844.png`…); the Markdown shows them as
thumbnails with links to every size. Without `--out`, they go to `./raio-x-<host>/prints`. If
Playwright or the browser is missing, the analysis still runs and the browser checks say why they
were not checked. Real output from the end-to-end test
([`apps/cli/src/full.test.ts`](apps/cli/src/full.test.ts)), against a local shop page with a fake Meta
Pixel, a cookie notice without "reject" and an image without a description (excerpt):

```text
Nota geral: 61/100
  SEO                 22/100   11 problemas · 6 ok
  Links               90/100   1 problema · 4 ok
  Erros do site       90/100   1 problema · 4 ok
  Segurança           18/100   9 problemas · 6 ok
  Celular             82/100   3 problemas · 2 ok
  Acessibilidade      60/100   3 problemas · 6 ok
  Venda               64/100   6 problemas · 1 ok
  Privacidade (LGPD)  66/100   3 problemas · 2 ok
…
  [ALTO]    Imagens sem texto alternativo
            /: 1 elemento (img)
  [ALTO]    Rastreador de anúncio liga antes do aceite de cookies
            Meta Pixel: envio para www.facebook.com, cookie _fbp. Visto em 1 página, sem clicar em nada.
  [MÉDIO]   Texto com pouco contraste com o fundo
            /: 1 elemento (p:nth-child(3))
  [MÉDIO]   Aviso de cookies sem opção de rejeitar à vista
            / no Celular em pé (390 × 844): o aviso tem “Aceitar todos” e nenhuma opção de rejeitar na primeira tela.
  [MÉDIO]   Telefone escrito, mas sem link para tocar e ligar
            Sem link: (41) 3333-4444.
…
Bom saber:
…
  Privacidade (LGPD): Este relatório não é parecer jurídico. Ele mostra o que a página faz antes de qualquer clique e compara com o guia de cookies da ANPD (v1.0, out/2022). A decisão final é de quem cuida da parte jurídica.
…
  - Cookies gravados ao abrir a página, sem clicar em nada
    1: _fbp (loja.test).
  Venda: É oportunidade, não defeito, e não conta na nota geral.
…
6 prints salvos em raio-x-loja.test/prints
```

### Speed: a free PageSpeed Insights key

The speed area comes from Google's [PageSpeed Insights API](https://developers.google.com/speed/docs/insights/v5/get-started),
which needs an API key of your own:

1. Open the [get-started page](https://developers.google.com/speed/docs/insights/v5/get-started) and
   use **Get a Key**, or create one on the
   [Credentials page](https://console.cloud.google.com/apis/credentials) of the Google Cloud console.
   You need a Google account and a Cloud project.
2. Make sure the PageSpeed Insights API is enabled in that project. We suggest restricting the key to
   that API only.
3. **Check quota and billing on the console screen before you use it.** This project does not state
   limits or prices, because Google's PageSpeed documentation we read does not.
4. Pass the key in the environment, never in a file inside the repository. Typing it on the command
   line (even after `export`) leaves it in your shell history; `read -rs` asks for it without
   showing it or saving it there:

```bash
read -rs PAGESPEED_API_KEY && export PAGESPEED_API_KEY
node apps/cli/dist/bin.js example.com --md --out r.md
```

Or keep it in a file outside the repository, readable only by you, and load it in each terminal:

```bash
# ~/.config/raio-x/pagespeed.env (chmod 600) holds one line: export PAGESPEED_API_KEY=...
source ~/.config/raio-x/pagespeed.env
```

Each analysis makes two requests to the API, one after the other: phone first, then computer. If
Google refuses the key or the quota is spent, the second one is not sent. A malformed key is ignored
with one line on the terminal that does not repeat it. The report keeps Google's lab measure (one
simulated load, which varies a little between runs) apart from real visitors' data; Google says on
the same page that it plans to stop including real-world data in this API.

The JSON report carries `schemaVersion`, every finding with `id`, `severity`, `status`, `evidence`,
`whyItMatters` and `howToFix`, the score per area and, with `--full`, the `screenshots` (page, size,
engine and relative path). Its JSON Schema, generated from the zod schema,
is [`packages/core/report.schema.json`](packages/core/report.schema.json).

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md), including how to write a new
check. Please read the [Code of Conduct](CODE_OF_CONDUCT.md). Found a vulnerability? Follow
[SECURITY.md](SECURITY.md) and report it privately.

## License

[MIT](LICENSE) © SestremLabs

The accessibility checks use [axe-core](https://github.com/dequelabs/axe-core) by Deque Systems, under the
[MPL-2.0](https://www.mozilla.org/MPL/2.0/): an optional dependency, installed from npm and not modified.
