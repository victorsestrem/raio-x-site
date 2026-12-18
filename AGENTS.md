# Raio-X do Site — AGENTS.md

```
Herdar SLabs Kit: sim (produto interno da SestremLabs)
Tipo de projeto: Sistema/App
Motor de melhorias: ligado (régua = SLabs Kit)
Resumo de subida: obrigatório — todo push/PR, merge na main e deploy termina com o resumo da skill
`resumo-de-subida` (o que subiu, aprovações, o que falta, esperando você, risco/volta atrás e previsão).
Push: só por ordem do Victor, um a um — ele diz "push", a coordenadora roda `liberar-push.sh`,
empurra e grava a linha em `docs/SUBIDAS.md`; sessão de atividade nunca empurra.
Open source: sim — exceção declarada pelo Victor em 26/11/2026; repositório público desde o início
por decisão de 18/12/2026 10:03 ("4 publico, é um projeto open source").
Idioma: código, commits e PRs em inglês (exceção à regra da casa, 18/12/2026 10:03, "1 ingles");
tela em português; README em inglês (principal) e português.
```

## O que é

Ferramenta grátis e de código aberto: a pessoa digita o endereço de um site e recebe um relatório
(velocidade, SEO, links, erros do front, segurança visível, celular, acessibilidade, venda, LGPD), com
nota 0–100 por área. Três entradas, o mesmo motor: página web, `npx raio-x-site` e, depois, GitHub
Action. Fonte da verdade: [`ESCOPO.md`](ESCOPO.md).

## Stack

- TypeScript 5.9 `strict` (+ `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), Node 24,
  monorepo pnpm 10 (sem Turborepo). Versões fixas, sem `^`.
- Vitest 5 (cobertura v8, mínimo 90%), ESLint 10 + typescript-eslint (strict + type-checked),
  Prettier, simple-git-hooks + lint-staged, Changesets.
- Hospedagem grátis (ADR 0002): tela no GitHub Pages, motor num Cloudflare Worker (plano Free),
  velocidade pela API do PageSpeed, prints completos pela CLI.
- Comandos (pela raiz, sempre pelo porteiro `slabs-pesado` no Mac do Victor):
  - instalar: `slabs-pesado pnpm install`
  - conferir: `slabs-pesado pnpm lint && slabs-pesado pnpm typecheck && slabs-pesado pnpm test`
  - cobertura: `slabs-pesado pnpm test:coverage` · build: `slabs-pesado pnpm build`

## Regras do projeto

1. **Só o que é público.** O motor olha só o que qualquer visitante vê navegando (ESCOPO, seção 2):
   nada de adivinhar caminho escondido (`/.env`, `/.git`), tentar login, mandar texto malicioso, varrer
   porta. Máximo 1 pedido/s, até 15 páginas, respeita `robots.txt` além da inicial, User-Agent com link
   do projeto. O relatório aponta e ensina a corrigir; nunca passo a passo de exploração.
2. **Núcleo sem Node.** `packages/core` não importa `node:*` nem usa `process`, `Buffer` ou `fetch`
   (ESLint barra; `"types": []` no tsconfig). Precisa de I/O? Porta em `ports.ts`, implementação num
   adaptador. Tem que rodar igual no Cloudflare Worker e no Node.
3. **Inglês no código** — nomes, comentários, commits (Conventional Commits) e PRs. Tela em português.
4. **Erro tipado.** `Result`/`DomainError` em vez de exceção para falha esperada; check que falha vira
   achado `not-checked` e nunca derruba o relatório. Nada de `any` nem `catch` vazio.
5. **SSRF desde o primeiro adaptador HTTP**: resolver DNS, recusar IP privado/loopback/link-local/
   metadados de nuvem, conferir de novo a cada redirecionamento. Com teste.
6. **Nenhum segredo no git.** Chave do PageSpeed e afins só em `.env`/`.dev.vars` (ignorados) ou
   segredo do Worker. `ACESSOS.md` (só nomes) fica ignorado.
7. **Prints dos layouts fora do git** (`docs/layouts/prints/`, ~18 MB).
8. **Nada público sem o "sim" do Victor** — repositório, Pages, Worker, post.

## Mapa de pastas

```
packages/core/     # domínio puro: Check, Finding, Severity, Area, notas, Result, portas (Fase 0)
packages/checks/   # um check por arquivo, uma pasta por área (Fases 1–2)
packages/adapters/ # HTTP educado + SSRF, DNS, navegador, PageSpeed (Fases 1–2)
packages/report/   # JSON, Markdown, HTML (Fase 1)
apps/cli/          # npx raio-x-site (Fase 1)
apps/worker/       # Cloudflare Worker (Fase 3)
apps/web/          # página no GitHub Pages (Fase 3)
docs/adr/          # decisões de arquitetura (MADR curto)
docs/layouts/      # maquetes aprovadas (layout A); prints/ fora do git
docs/              # decisoes.md, aprendizados.md, melhorias/caixa.md
.claude/rules/     # regras com escopo por pasta
```

## Onde fica cada coisa

- Decisões do Victor com data e hora: [`docs/decisoes.md`](docs/decisoes.md).
- Decisões de arquitetura: [`docs/adr/`](docs/adr/).
- Propostas de melhoria: [`docs/melhorias/caixa.md`](docs/melhorias/caixa.md).
- O que aprendemos errando: [`docs/aprendizados.md`](docs/aprendizados.md).
