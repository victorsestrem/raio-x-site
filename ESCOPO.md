---
nome: Raio-X do Site
categoria: produto-interno
cliente: SestremLabs (open source)
editores: [claude-code]
stack: TypeScript · Node 24 · monorepo pnpm · Next.js 16 (web) · pg-boss + Postgres (fila) · Playwright (prints)
runtimes: [node, navegador]
repo: a criar — victorsestrem/raio-x-site (PÚBLICO desde o início, decisão do Victor 18/12/2026 10:03)
status: plano aprovado (18/12/2026 10:03) — layouts e hospedagem em decisão
atualizado_em: 2026-12-18
---

# Escopo — Raio-X do Site

> **Plano aprovado pelo Victor em 18/12/2026 10:03** ("5 ok"). Antes da Fase 0: ele escolhe o
> layout (chip "Raio X Site | Layouts") e a hospedagem grátis (D2, reaberta).

## 1. O que é

Ferramenta grátis e de código aberto: a pessoa digita o endereço de um site e recebe um relatório
do que dá para melhorar — velocidade, SEO, links, erros, segurança visível, celular, acessibilidade,
venda e LGPD — com prints em 6 tamanhos de tela. No fim, dois cards: "a varredura não foi 100%"
e "a SLabs ajusta isso para você", com o contato.

Três jeitos de usar, o mesmo motor:

| Entrada | Para quem | Fase |
|---|---|---|
| Página web (`raio-x.sestremlabs.com.br`, nome a decidir) | dono de site, lead | v1 |
| Comando `npx raio-x-site https://exemplo.com.br` | dev, agência | v1 |
| GitHub Action (roda no CI e anexa o relatório ao PR) | dev | v1.1 |

Depois, a `/analise` do site da SLabs pode passar a usar o motor aberto (decisão do Victor, mais tarde).

## 2. Limite ético: só o que é público

Sem verificação de dono (recusada pelo Victor: "a pessoa n vai subir um txt no dominio"). Então a
ferramenta só olha o que **qualquer visitante vê navegando**:

- **Faz:** abre as páginas, lê HTML, cabeçalhos, cookies, certificado, DNS público, robots.txt,
  sitemap.xml e os links que a própria página mostra.
- **Não faz:** adivinhar arquivo ou pasta escondida (`/.env`, `/.git`, backup), tentar login,
  mandar texto malicioso em formulário, varrer portas, forçar qualquer coisa.
- **Educada:** na leitura das páginas e dos links, no máximo 1 pedido por segundo ao site, até 15
  páginas por análise. Com `--full`, o navegador carrega a página como a de um visitante comum
  (imagens e scripts em paralelo), até 3 páginas em 6 tamanhos (Victor, 21/12/2026 08:28). Respeita o
  `robots.txt` para as páginas além da inicial, se identifica no User-Agent com link para o projeto.
- **Relatório:** aponta a falha e como corrigir. Nunca passo a passo de exploração.

Isso vira a seção "Ethics / Uso responsável" do README e um teste automático (lista de caminhos
proibidos que o motor nunca pede).

## 3. O que o relatório confere

Cada item vira um **achado** com: área, gravidade (crítico · alto · médio · baixo · info),
evidência, por que importa (em linguagem de dono de site) e como corrigir. Cada área ganha nota 0–100.

| Área | O que confere | Como |
|---|---|---|
| Velocidade | nota celular e computador, dados reais de campo (CrUX), LCP/INP/CLS, peso, imagens, fontes, código não usado, compressão, cache | API do PageSpeed Insights **[D3]** |
| SEO | título e descrição, h1 e ordem dos títulos, canonical, robots, sitemap, dados estruturados, Open Graph (prévia no LinkedIn/WhatsApp), favicon, redirecionamentos, www/https, conteúdo duplicado entre as páginas lidas | HTML + HTTP |
| Links | quebrados (internos e externos), 404, recurso que não carrega, conteúdo misto http em https | HTTP (HEAD, devagar) |
| Erros do front | erros no console, id repetido, HTML inválido, biblioteca com falha pública conhecida pela versão (jQuery, Bootstrap, WordPress/plugins), chave de API exposta no JS público, comentário interno no HTML | Playwright + base pública de vulnerabilidades (OSV) |
| Segurança visível | certificado e validade, cabeçalhos (HSTS, CSP, X-Frame-Options…), cookies sem Secure/HttpOnly/SameSite, formulário sem https, versão do servidor exposta, SPF/DKIM/DMARC, domínio vencendo | TLS + HTTP + DNS + RDAP |
| Celular e UI | prints em 6 tamanhos (celular em pé e deitado, tablet em pé e deitado, notebook, desktop), rolagem lateral, botão menor que 48 px, letra pequena, popup que tampa, menu móvel, CTA abaixo da dobra | Playwright (Chromium + WebKit) |
| Acessibilidade | contraste, alt, rótulos, teclado, lang | axe-core dentro do Playwright |
| Venda | WhatsApp, `tel:` e `mailto:` clicáveis, endereço/mapa, horário, formulário visível, depoimentos, CTA | HTML + heurísticas |
| LGPD | aviso de cookies, política de privacidade, rastreador (GA, Meta Pixel…) que liga **antes** do aceite, terceiros carregados | Playwright sem clicar em nada |
| De que é feito | CMS, hospedagem, CDN, ferramentas | assinaturas públicas (cabeçalhos, HTML) |

**LGPD — a conferir antes de escrever a regra.** O que a lei e o guia de cookies da ANPD exigem de
fato (consentimento para cookie não essencial ≠ obrigação de banner) será lido na Fase 2, com fonte
citada no código. Até lá, nenhum achado de LGPD diz "ilegal": diz "ponto de atenção".

## 4. Arquitetura

Monorepo TypeScript em **Ports & Adapters** (arquitetura hexagonal): o motor não sabe se está num
servidor, num terminal ou no CI. Cada conferência é um plugin isolado e testável sem internet.

```
raio-x-site/
├── packages/
│   ├── core/        # domínio puro: Check, Finding, Severity, Report, notas. Sem I/O.
│   │                # Portas (interfaces): HttpClient, BrowserPage, DnsResolver, Clock, Logger
│   ├── checks/      # uma pasta por área (seo/, security/, links/, a11y/, lgpd/…);
│   │                # cada check = função pura sobre um "Snapshot" do site + metadados
│   ├── adapters/    # implementações das portas: HTTP educado (fila, 1 req/s, prazo, robots,
│   │                # bloqueio de IP interno), Playwright, DNS, PageSpeed, OSV
│   └── report/      # relatório em JSON (com schema), Markdown e HTML
├── apps/
│   ├── cli/         # npx raio-x-site <url> [--json|--md|--html] [--only seo,security]
│   ├── web/         # Next.js 16 (App Router): formulário, fila, página do relatório, cards
│   └── worker/      # consome a fila (pg-boss), roda o motor com Playwright, grava o resultado
├── docs/adr/        # decisões de arquitetura (ADR), uma por arquivo
└── fixtures/        # sites de mentira servidos localmente para os testes de ponta a ponta
```

Fluxo da análise: **coletar** (snapshot: páginas, cabeçalhos, DNS, prints, console) → **conferir**
(checks puros sobre o snapshot) → **pontuar** → **relatar**. Separar coleta de conferência é o que
deixa cada check testável com um snapshot salvo, sem rede.

Pontos que recrutador olha e que entram desde o primeiro commit:

- **Proteção contra SSRF** — o servidor abre URL que estranho digita. O adaptador HTTP resolve o DNS,
  recusa IP privado, loopback, link-local e metadados de nuvem (169.254.169.254), e confere de novo a
  cada redirecionamento (contra DNS rebinding). Com testes.
- **Validação nas bordas** com zod (entrada da web, da CLI e da fila); `env` lido só em `lib/env.ts`.
- **Erros tipados** (Result/erro de domínio), nada de `catch` vazio; um check que falha vira achado
  "não conferido", não derruba a análise.
- **Abuso e custo:** Cloudflare Turnstile no formulário, limite por IP (ex.: 3 análises/hora), fila
  com 1–2 análises ao mesmo tempo, prazo de 90 s por análise, relatório guardado 30 dias com link
  impossível de adivinhar e cache de 24 h por domínio.
- Segue as 7 regras do `context/ARQUITETURA.md` do SLabs Kit (tela não fala com banco, gateways com
  prazo, `server-only`, etc.).

### 4.1 Onde roda — tudo grátis (D2, 18/12/2026 11:00)

Limites conferidos em página oficial em 18/12/2026 (fontes no relatório da pesquisa):

| Peça | Onde | Limite grátis que importa |
|---|---|---|
| Tela | GitHub Pages | página estática |
| Motor (HTTP, SEO, segurança, links, DNS) | Cloudflare Worker (plano Free) | 100 mil pedidos/dia · **10 ms de CPU e 50 sub-pedidos por chamada** · 128 MB |
| Velocidade | API do PageSpeed Insights | sem chave a cota compartilhada já estoura (teste real às 11:02 deu 429) → **precisa de chave própria** |
| Prints extras | Cloudflare Browser Rendering | **10 min de navegador por dia**, 3 ao mesmo tempo |
| Relatório por 30 dias | Cloudflare D1 | 100 mil escritas/dia, 5 GB |
| 6 prints completos | CLI (`npx`) no computador de quem roda | sem limite |

Consequências no desenho:
- **O motor trabalha em lotes.** Uma análise vira ~10 chamadas pequenas ao Worker (uma por lote de
  páginas), por causa dos 50 sub-pedidos e dos 10 ms de CPU por chamada. Cabe folgado: 500 análises/dia
  ≈ 5 mil chamadas.
- **Os prints são o gargalo.** 10 min/dia dão ~15–30 análises com prints. Na página, print é "quando
  houver cota"; esgotou, o relatório sai sem eles e oferece o `npx` (degradação elegante, nunca erro).
- **Prints vindos do PageSpeed: não confirmado.** O teste real não rodou (cota sem chave). Confirmar
  com a chave antes de contar com eles.
- O núcleo (`packages/core` e `packages/checks`) continua igual: muda só o adaptador (Worker em vez de
  Node com Playwright). A CLI segue com Playwright local.

## 5. Qualidade e vitrine

| Item | Como |
|---|---|
| Tipagem | TypeScript `strict` + `noUncheckedIndexedAccess`; sem `any` |
| Estilo | ESLint (typescript-eslint) + Prettier; `lint-staged` no commit |
| Testes | Vitest (unidade, com snapshots salvos) · Playwright contra `fixtures/` (ponta a ponta) · cobertura no CI |
| CI | GitHub Actions: lint · typecheck · test · build, em todo PR; CodeQL; Dependabot; actions fixadas por SHA |
| Higiene | robô `slabs-higiene` do kit (título de PR, arquivo grande, `.env`) |
| Versões | Changesets → CHANGELOG e publicação da CLI no npm |
| Commits | Conventional Commits (`feat(checks): …`), um assunto por commit, PR pequeno **[D1]** |
| Docs | README de primeira (PT e EN): gif da análise, badges, como rodar, arquitetura com diagrama, ética, como escrever um check novo · CONTRIBUTING · SECURITY · CODE_OF_CONDUCT · LICENSE MIT · ADRs |
| Rodar local | `docker compose up` (web + worker + Postgres), porta fixa; endereço `raio-x-site.slabs.localhost:8899` |

## 6. Fases

Tamanho em sessões de trabalho (chip), não em datas: o ritmo depende das suas aprovações.

| Fase | Entrega | Tamanho |
|---|---|---|
| 0 · Base | repositório privado, monorepo, lint/test/CI, README esqueleto, ADR-001 (arquitetura), `core` com tipos | 1 chip |
| 1 · Motor | coleta (HTTP educado + SSRF) e os checks de SEO, links, segurança visível e "de que é feito"; CLI com saída JSON/Markdown — **no main (PRs #3 e #4, 18/12/2026)** | 2 chips |
| 2 · Celular, erros, a11y, LGPD, venda | navegador (Playwright, só na CLI), prints em 6 tamanhos, console, axe, rastreador antes do aceite (regra conferida no guia da ANPD em 20/12/2026), venda, velocidade — plano em `docs/PLANO-FASE-2.md` | 3 chips |
| 3 · Web | tela no GitHub Pages + motor no Cloudflare Worker em lotes, prints pelo Cloudflare Browser Rendering quando houver cota, relatório 30 dias no D1, os dois cards, Turnstile e limites (seção 4.1), pacote essencial da seção 8.1; antes, o fix de DNS rebinding | 2–3 chips |
| 4 · Auditoria completa e lançamento | auditoria inteira (abaixo) → correções → **retest** até fechar; README final com gif; deploy grátis (Pages + Cloudflare); post no LinkedIn — **cada gesto público com o seu "sim"** | 2–3 chips |
| 1.1 | GitHub Action e `/analise` da SLabs usando o motor | depois |

### Auditoria completa antes do lançamento (pedido do Victor, 18/12/2026 11:46)

"não esquece da auditoria completa depois de finalizado". Nada é lançado sem passar por todos:

| Eixo | Como |
|---|---|
| QA funcional e laudo com IDs | `/slabs-qa` → `docs/qa/LAUDO-<data>.md` |
| Pentest (do próprio Raio-X: SSRF, abuso, injeção no relatório, cabeçalhos) | `/slabs-qa` eixo segurança + `/varredura-seguranca` (claude-security) |
| Vulnerabilidades e dependências | `pnpm audit`, `/deps-audit`, CodeQL, Dependabot |
| Responsividade | `varrer.mjs` da `/ui-ux`: 24 tamanhos, iPhone/iPad no WebKit, laudo |
| Acessibilidade, performance e SEO da página | portões da `/ui-ux` (WCAG 2.2 AA, Lighthouse celular) |
| Arquitetura e código limpo | auditor em contexto fresco (`slabs-auditor`) contra as 7 regras e a seção 4 |
| Otimização de código | `/simplify`, `/remove-dead-code`, tamanho do bundle do Worker |
| Inglês do GitHub (README, commits, PRs, issues, comentários) | revisão de inglês americano nativo, termo a termo |
| **Retest** | relê o laudo e marca cada ID fechado/aberto/piorou com prova; só lança com zero crítico/alto aberto |

## 7. Fora do escopo (v1)

Login e conta de usuário · varredura ativa (portas, caminhos escondidos, injeção) · verificação de
dono do domínio · monitoramento contínuo · IA escrevendo o relatório · comparar com concorrente.

## 8. Decisões

Respostas do Victor em 18/12/2026 10:03 ("1 ingles, 2 nao, 3 api, 4 publico, 5 ok"):

- **[D1] Idioma — decidido: inglês.** Código, commits e PRs em inglês; tela em português; README nos
  dois. Exceção declarada à regra da casa (commit em português) só neste projeto.
- **[D2] Hospedagem — decidido: tudo grátis, sem cartão** (Victor, 18/12/2026 11:00, "quero tudo
  gratis"). VPS e Cloud Run (pede cartão) fora. Caminho: tela no GitHub Pages, motor num Cloudflare
  Worker grátis, velocidade e prints do celular/computador pela API do PageSpeed, prints extras pelo
  navegador da Cloudflare enquanto a cota do dia durar, e os 6 prints completos pela CLI (`npx`).
  Limites do plano grátis em conferência antes de fechar a arquitetura (seção 4 será ajustada).
- **[D3] Velocidade — decidido: API do PageSpeed Insights** (chave no `.env`), Lighthouse local
  como opção da CLI.
- **[D4] Repositório — decidido: público desde o início** ("publico, é um projeto open source").
  Substitui o "privado até o lançamento" da passagem. Nasce com o primeiro commit da Fase 0.
- **Plano e fases — aprovados** ("5 ok").
- **Layout — decidido: A, família visual do Raio-X da Fatura** (Victor, 18/12/2026 10:56, apontando
  `docs/layouts/a-fatura/index.html`: "esse"). Maquetes em `docs/layouts/`; B e C ficam só como registro.

### 8.1 Página da Fase 3 (Victor, 21/12/2026)

- **Resumo por IA: sim.** Cloudflare Workers AI, grátis e sem cartão (10.000 neurons por dia; estourou,
  dá erro, não cobra). A nota continua sendo conta exata, a IA só explica. Ela recebe a lista de achados,
  nunca o texto do site, e a página avisa que o resumo é de IA. Sem cota, entra o texto fixo. Modelo
  candidato: Gemma 4 26B; testar o português antes de adotar.
- **Pacote essencial no lançamento:** card de contato com foto do Victor, WhatsApp com mensagem pronta
  (site, nota e 3 piores problemas), LinkedIn e GitHub; "corrija primeiro estes 3", com a nota estimada
  depois; link do relatório com imagem da nota.
- **Segurança antes de rodar o navegador num servidor:** rever o limite do ADR 0005 em que uma imagem ou
  um estilo redirecionado para outro site fica legível pela página (aviso médio da revisão automática de
  21/12/2026, aceito na CLI porque o navegador não tem login de ninguém).
- **Depois do lançamento:** selo para colar no site, comparação com concorrente, "antes e depois", envio
  por e-mail.
- **Fora:** Google Safe Browsing (os termos só permitem uso não comercial, e o card é comercial).
  Candidatos no lugar: DNS com filtro da Cloudflare e CrUX, depois de conferir os termos.

## Endereço local

`raio-x-site.slabs.localhost:8899` — porta definida na Fase 0 (no `docker-compose.yml`). Depois do
primeiro `up`, rodar Projetos → Atualizar endereços na Dashboard.
