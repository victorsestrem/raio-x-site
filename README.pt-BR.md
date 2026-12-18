# Raio-X do Site

[English](README.md) · **Português**

[![CI](https://github.com/victorsestrem/raio-x-site/actions/workflows/ci.yml/badge.svg)](https://github.com/victorsestrem/raio-x-site/actions/workflows/ci.yml)
[![CodeQL](https://github.com/victorsestrem/raio-x-site/actions/workflows/codeql.yml/badge.svg)](https://github.com/victorsestrem/raio-x-site/actions/workflows/codeql.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)

> **Status: em desenvolvimento.** A base (monorepo, núcleo do domínio, CI) está pronta; a coleta, as
> conferências, o comando e a página chegam nas próximas fases. Nada foi publicado ainda.

Um **raio-x de site** grátis e de código aberto. Você digita o endereço e recebe um relatório do que dá
para melhorar — velocidade, SEO, links quebrados, erros do front, segurança visível, celular,
acessibilidade, sinais de venda e LGPD — cada achado com a evidência, por que importa e como corrigir,
e uma nota de 0 a 100 por área.

A tela é em português; o código, os commits e a documentação técnica são em inglês.

## Como vai funcionar

Um motor, três jeitos de usar:

| Entrada                                   | Para quem     | Fase |
| ----------------------------------------- | ------------- | ---- |
| Página web (estática, no GitHub Pages)    | dono de site  | v1   |
| `npx raio-x-site https://exemplo.com.br`  | dev e agência | v1   |
| GitHub Action que anexa o relatório ao PR | dev           | v1.1 |

## Uso responsável

O Raio-X só olha o que **qualquer visitante vê navegando**. Não há verificação de dono do domínio, então
o motor é limitado de propósito:

- **Faz:** abre as páginas, lê HTML, cabeçalhos, cookies, certificado, DNS público, `robots.txt`,
  `sitemap.xml` e os links que a própria página mostra.
- **Não faz:** adivinhar arquivo ou pasta escondida (`/.env`, `/.git`, backup), tentar login, mandar
  texto malicioso em formulário, varrer portas ou forçar qualquer coisa.
- **Educado:** no máximo 1 pedido por segundo ao site, até 15 páginas por análise, respeita o
  `robots.txt` além da página inicial e se identifica no User-Agent com link para este repositório.
- **Aponta, não explora:** cada achado diz o que está errado e como corrigir — nunca como atacar.

A partir da Fase 1, essas regras moram no adaptador HTTP e têm teste (inclusive uma lista de caminhos
proibidos que o motor nunca pede).

## Arquitetura

Monorepo TypeScript em **Ports & Adapters** (arquitetura hexagonal). O núcleo não sabe onde está
rodando; cada conferência é um plugin isolado, testável sem internet sobre um retrato salvo do site.

```mermaid
flowchart LR
  subgraph entrada[Entradas]
    CLI["apps/cli<br/>(Node.js)"]
    WEB["apps/web<br/>(GitHub Pages)"]
    WORKER["apps/worker<br/>(Cloudflare Worker)"]
  end

  subgraph motor[Motor]
    direction LR
    COLETAR[Coletar<br/>retrato] --> CONFERIR[Conferir<br/>funções puras] --> PONTUAR[Pontuar<br/>0–100 por área] --> RELATAR[Relatar<br/>JSON · Markdown · HTML]
  end

  subgraph pacotes[Pacotes]
    CORE["packages/core<br/>domínio + portas"]
    CHECKS["packages/checks"]
    ADAPTERS["packages/adapters<br/>HTTP · DNS · navegador"]
    REP["packages/report"]
  end

  WEB --> WORKER
  CLI --> motor
  WORKER --> motor
  COLETAR -. usa .-> ADAPTERS
  CONFERIR -. usa .-> CHECKS
  RELATAR -. usa .-> REP
  ADAPTERS -- implementam as portas do --> CORE
  CHECKS --> CORE
  REP --> CORE
```

| Pacote / app        | Papel                                                                                  | Situação  |
| ------------------- | -------------------------------------------------------------------------------------- | --------- |
| `packages/core`     | Domínio: `Check`, `Finding`, `Severity`, notas, `Result`, portas. Sem I/O, sem Node    | ✅ Fase 0 |
| `packages/checks`   | Uma pasta por área; cada check é uma função pura sobre o retrato                       | Fases 1–2 |
| `packages/adapters` | As portas de verdade: HTTP educado com proteção contra SSRF, DNS, navegador, PageSpeed | Fases 1–2 |
| `packages/report`   | Saída em JSON (com schema), Markdown e HTML                                            | Fase 1    |
| `apps/cli`          | `npx raio-x-site <url>`, com Playwright para os prints completos                       | Fase 1    |
| `apps/worker`       | Cloudflare Worker que roda o motor em lotes pequenos                                   | Fase 3    |
| `apps/web`          | Página estática no GitHub Pages                                                        | Fase 3    |

Por que assim: [ADR 0001 — monorepo em Ports & Adapters](docs/adr/0001-ports-and-adapters-monorepo.md)
e [ADR 0002 — hospedagem grátis em Cloudflare e GitHub Pages](docs/adr/0002-free-hosting-cloudflare-and-pages.md).

## Rodar no seu computador

Precisa de Node.js 24 e pnpm 10 (`corepack enable` escolhe a versão certa do pnpm).

```bash
git clone https://github.com/victorsestrem/raio-x-site.git
cd raio-x-site
pnpm install
pnpm test          # testes
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm build         # compila os pacotes
```

## Como contribuir

Contribuições são bem-vindas — veja o [CONTRIBUTING.md](CONTRIBUTING.md) (em inglês), que explica como
escrever um check novo. Leia o [Código de Conduta](CODE_OF_CONDUCT.md). Achou uma falha de segurança?
Siga o [SECURITY.md](SECURITY.md) e avise em particular.

## Licença

[MIT](LICENSE) © SestremLabs
