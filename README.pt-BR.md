# Raio-X do Site

[English](README.md) · **Português**

[![CI](https://github.com/victorsestrem/raio-x-site/actions/workflows/ci.yml/badge.svg)](https://github.com/victorsestrem/raio-x-site/actions/workflows/ci.yml)
[![CodeQL](https://github.com/victorsestrem/raio-x-site/actions/workflows/codeql.yml/badge.svg)](https://github.com/victorsestrem/raio-x-site/actions/workflows/codeql.yml)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)

> **Status: em desenvolvimento.** O motor já roda pelo terminal com as conferências de SEO, segurança
> visível, links quebrados, venda e "de que é feito", e escreve o relatório em Markdown ou JSON; com
> `--full`, abre também as páginas num navegador de verdade para prints em seis tamanhos, celular, erros
> do front, acessibilidade e LGPD, e com uma chave grátis do Google dá nota de velocidade pelo PageSpeed
> Insights. A página chega na Fase 3. Nada foi publicado no npm ainda.

Um **raio-x de site** grátis e de código aberto. Você digita o endereço e recebe um relatório do que dá
para melhorar — velocidade, SEO, links quebrados, erros do front, segurança visível, celular,
acessibilidade, sinais de venda e LGPD — cada achado com a evidência, por que importa e como corrigir,
e uma nota de 0 a 100 por área. A venda tem nota própria e não conta na nota geral: o que falta ali é
oportunidade, não defeito.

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
- **Educado:** páginas e links são lidos a no máximo 1 pedido por segundo ao site, até 15 páginas por
  análise, respeitando o `robots.txt` além da página inicial. Todo pedido se identifica no User-Agent
  com link para este repositório.
- **Links, com calma:** só os links e arquivos que as páginas lidas mostram, `HEAD` primeiro (`GET` só
  quando o `HEAD` é recusado), no máximo 100 links internos, 50 externos e 50 arquivos por análise.
  Link para outro site é conferido só ele — nada atrás dele é rastreado. Link com cara de ação
  (sair, descadastrar, pôr no carrinho, apagar) nunca é pedido, a fase de links para depois de 120
  segundos, e site que recusa robôs (401, 403, 429, 999) aparece como não conferido, nunca como
  quebrado.
- **Velocidade, pelo Google:** com a `PAGESPEED_API_KEY`, o endereço da página inicial vai duas vezes
  para o PageSpeed Insights do Google (celular, depois computador), só depois de passar na mesma
  conferência de endereço público de todo pedido; aí os servidores do Google abrem a página. A chave
  é lida do ambiente e nunca aparece em relatório, erro ou registro.
- **No navegador (`--full`), só olhando:** a página inicial e no máximo duas internas já lidas, em seis
  tamanhos de tela. O navegador nunca clica, digita, rola para disparar coisa, aceita aviso de cookie
  nem baixa arquivo; espera um pouco depois de a página carregar, tira o print e mede o layout. O
  navegador não tem rede própria: o que a página pede é buscado pelo motor, cada redirecionamento
  incluído, pela mesma proteção contra endereço interno. WebSocket nunca é conectado, e WebRTC e QUIC
  ficam desligados.
- **O navegador carrega a página como a de um visitante comum:** o limite de 1 pedido por segundo vale
  para a leitura das páginas e dos links, não para o `--full`. Nele, imagens, scripts e estilos da
  página carregam em paralelo, como em qualquer navegador. São até 18 aberturas (3 páginas × 6
  tamanhos), uma de cada vez, com pelo menos 1 segundo entre elas.
- **Os rastreadores do site disparam de verdade:** com `--full`, os scripts da página funcionam como
  para qualquer visitante, então as ferramentas de medição e de anúncio dela recebem a visita. Ela pode
  aparecer nos relatórios do site como até 18 aberturas de página e contar nas contas de medição e
  anúncio dele.
- **Cookie só pelo nome:** o relatório mostra o nome e o domínio do cookie, nunca o valor.
- **Sem sentença sobre a lei:** a parte de privacidade compara o que a página faz antes de qualquer
  clique com o guia da ANPD, citando a página dele. Não é parecer jurídico.
- **Acessibilidade só em parte é automática:** o [axe-core](https://github.com/dequelabs/axe-core) acha
  cerca de 57% dos problemas; resultado limpo não quer dizer que a página é acessível.
- **Aponta, não explora:** cada achado diz o que está errado e como corrigir — nunca como atacar.
- **Terceiros:** o domínio analisado é consultado no DNS por HTTPS público da Cloudflare
  (`cloudflare-dns.com`) e, como reserva, do Google (`dns.google`), e o registro dele no RDAP pelo
  `rdap.org`, que repassa ao registro do domínio. Quando a página carrega uma biblioteca conhecida com
  a versão no nome do arquivo ou da pasta (`jquery-3.5.1.min.js`), esse **nome e versão** — nada sobre o site — são consultados na
  base pública de falhas [OSV](https://osv.dev) (`api.osv.dev`), no máximo 5 por análise.

Essas regras moram no adaptador HTTP (`packages/adapters`) e na coleta, e têm teste: lista de caminhos
proibidos que o motor nunca pede, endereço interno e de metadados de nuvem recusado a cada
redirecionamento, ritmo conferido com relógio falso e robots.txt respeitado em toda página além da
primeira.

## O que o relatório confere hoje

Cada achado tem um id (`<área>/<nome>`), uma gravidade, a evidência vista, por que importa e como
corrigir. O que não deu para conferir aparece como tal e nunca baixa a nota.

| Área           | Conferências                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Velocidade     | com chave do PageSpeed: nota de laboratório do Google no celular e no computador, LCP e CLS, peso da página, imagens, fontes, JavaScript e CSS não usados, entrega do HTML (compressão, servidor, redirecionamento), cache — e, à parte, o que visitantes reais viram nos últimos 28 dias, quando o Google tem visitas suficientes                                                       |
| SEO            | título e descrição, títulos h1–h6, `lang`, canônico, `noindex`, robots.txt, sitemap, https e www, Open Graph e cartão do X, favicon, dados estruturados, títulos e descrições repetidos                                                                                                                                                                                                  |
| Segurança      | https e o redirecionamento de http para https, certificado TLS (vencido, não reconhecido, vencendo, protocolo antigo), HSTS, CSP, proteção contra iframe, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, versão do servidor à mostra, marcas dos cookies (só o nome, nunca o valor), formulário enviando por http, conteúdo misto, SPF, DMARC, vencimento do domínio |
| Links          | links internos e externos quebrados, arquivos que não carregam, páginas que respondem erro, redirecionamentos em cadeia                                                                                                                                                                                                                                                                  |
| Celular        | só com `--full`: página mais larga que a tela, janela que tampa mais da metade da tela do celular, sem menu visível, botões e links pequenos demais para o dedo, letra pequena demais, botão principal só depois de rolar — medido em seis tamanhos (celular e tablet, em pé e deitados, notebook e computador), com os prints no relatório                                              |
| Erros do front | erros no console do navegador (`--full`), o mesmo `id` usado duas vezes, comentários deixados no HTML (só a contagem), chave secreta à mostra na página ou nos scripts (mostrada mascarada), biblioteca com falha de segurança pública na versão usada (OSV)                                                                                                                             |
| Acessibilidade | só com `--full`: axe-core com as regras WCAG 2.0, 2.1 e 2.2 (A e AA) no celular e no computador — contraste, texto das imagens, nome de campos, botões e links, idioma, título da página, zoom bloqueado e outras; o que a ferramenta deixa em dúvida é listado para uma pessoa conferir, sem mexer na nota                                                                              |
| Privacidade    | com `--full`: rastreador de anúncio e de medição que age antes do aceite (Google Ads, Google Analytics, Meta, TikTok, LinkedIn, Hotjar, Clarity), cookies gravados ao abrir a página (só o nome), aviso de cookies sem "rejeitar", com ele menos visível ou com caixa já marcada. Sempre: link para a política de privacidade em português                                               |
| Venda          | link de WhatsApp, telefone e e-mail, telefone escrito mas não clicável, botão que chama para uma ação, formulário de contato, endereço ou mapa, horário, depoimentos — só em site que parece de um negócio, no máximo com gravidade média                                                                                                                                                |
| De que é feito | plataforma (CMS), servidor e CDN, bibliotecas com a versão que o endereço do arquivo declara — só informação, sem nota                                                                                                                                                                                                                                                                   |

O certificado é lido por uma conexão TLS, que só o terminal consegue abrir; no Worker ele vai aparecer
como não conferido. O DKIM não dá para ver de fora (o seletor é privado), então sai como informação.
Veja o [ADR 0004](docs/adr/0004-optional-tls-port-batched-links-and-rdap.md).

Sem `--full`, as conferências que precisam de navegador aparecem como não conferidas ("rode com
`--full`"), nunca como erro. Os tamanhos de celular abrem no WebKit — o motor de todo navegador do
iPhone — e os outros no Chromium; sem o WebKit instalado, o celular abre no Chromium e o relatório
avisa. Veja o [ADR 0005](docs/adr/0005-optional-browser-port-and-playwright.md) e, sobre acessibilidade,
privacidade e venda, o [ADR 0006](docs/adr/0006-accessibility-privacy-and-sales-checks.md).

Sem chave do PageSpeed, a área de velocidade aparece como não conferida, com uma linha dizendo como
criar a chave, e fica sem nota: a nota geral não muda. Veja o
[ADR 0007](docs/adr/0007-pagespeed-port-and-speed-area.md).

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

| Pacote / app         | Papel                                                                                                                      | Situação  |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------- |
| `packages/core`      | Domínio: `Check`, `Finding`, `Severity`, notas, `Result`, portas. Sem I/O, sem Node                                        | ✅ Fase 0 |
| `packages/collector` | Monta o retrato em lotes retomáveis: páginas, robots.txt, sitemap, redirecionamentos, DNS, TLS, RDAP, links                | ✅ Fase 1 |
| `packages/checks`    | Uma pasta por área; cada check é uma função pura sobre o retrato                                                           | Fases 1–2 |
| `packages/adapters`  | HTTP educado com proteção contra SSRF em duas camadas, DNS por HTTPS, leitor de TLS, navegador opcional, OSV, PageSpeed ✅ | Fases 1–2 |
| `packages/report`    | Markdown ✅ (o JSON com schema fica no `core`); HTML depois                                                                | Fase 1    |
| `apps/cli`           | `raio-x-site <url>` com resumo, `--md`, `--json`, `--out` e `--full` (prints) ✅                                           | Fases 1–2 |
| `apps/worker`        | Cloudflare Worker que roda o motor em lotes pequenos                                                                       | Fase 3    |
| `apps/web`           | Página estática no GitHub Pages                                                                                            | Fase 3    |

Por que assim: [ADR 0001 — monorepo em Ports & Adapters](docs/adr/0001-ports-and-adapters-monorepo.md),
[ADR 0002 — hospedagem grátis em Cloudflare e GitHub Pages](docs/adr/0002-free-hosting-cloudflare-and-pages.md)
[ADR 0003 — coleta em lotes, leitor de HTML e SSRF em duas camadas](docs/adr/0003-batched-collection-parser-and-ssrf.md)
[ADR 0004 — porta de TLS opcional, links em lotes e RDAP](docs/adr/0004-optional-tls-port-batched-links-and-rdap.md)
[ADR 0005 — porta de navegador opcional, no Playwright](docs/adr/0005-optional-browser-port-and-playwright.md)
e [ADR 0006 — acessibilidade, privacidade e venda](docs/adr/0006-accessibility-privacy-and-sales-checks.md).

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

## Usar pelo terminal

Ainda não está no npm: compile a partir do repositório e aponte para qualquer site público.

```bash
pnpm install && pnpm build
node apps/cli/dist/bin.js exemplo.com.br                  # resumo no terminal
node apps/cli/dist/bin.js exemplo.com.br --md --out r.md  # relatório completo em Markdown, salvo num arquivo
node apps/cli/dist/bin.js exemplo.com.br --json > r.json  # relatório completo (packages/core/report.schema.json)
node apps/cli/dist/bin.js exemplo.com.br --max-pages 5 --timeout 15
```

Saída: `0` sem problema crítico, `1` achou problema crítico (útil no CI), `2` erro (endereço inválido,
site fora do ar). Endereço que aponta para dentro de uma rede (`localhost`, `10.0.0.1`,
`169.254.169.254`…) é recusado antes de qualquer pedido. Exemplos reais de saída, gerados pelos testes
contra sites de mentira servidos localmente: o [resumo](apps/cli/src/__snapshots__/summary-padaria.txt)
e o [relatório `--md`](apps/cli/src/__snapshots__/report-ruim.md) (também no
[README em inglês](README.md#use-the-cli)).

### Com navegador: `--full`

O navegador é opcional, então o `pnpm install` não o baixa. Para ligar, instale os motores uma vez
(cerca de 900 MB no macOS, na pasta de cache do Playwright, fora do projeto):

```bash
npx playwright@1.66.1 install chromium webkit
node apps/cli/dist/bin.js exemplo.com.br --full --md --out relatorio/relatorio.md
```

O `--full` abre a página inicial e até duas internas em seis tamanhos e salva os prints ao lado do
relatório (`relatorio/prints/01-inicio-celular-em-pe-390x844.png`…); o Markdown mostra miniaturas
com link para todos os tamanhos. Sem `--out`, eles vão para `./raio-x-<site>/prints`. Sem o
Playwright ou sem o navegador, a análise roda igual e as conferências de navegador dizem por que não
foram feitas. Saída real do teste de ponta a ponta
([`apps/cli/src/full.test.ts`](apps/cli/src/full.test.ts)) no [README em inglês](README.md#with-a-browser---full).

### Velocidade: chave grátis do PageSpeed Insights

A área de velocidade vem da [API do PageSpeed Insights](https://developers.google.com/speed/docs/insights/v5/get-started),
do Google, que precisa de uma chave sua:

1. Abra a [página de início](https://developers.google.com/speed/docs/insights/v5/get-started) e use
   **Get a Key**, ou crie a chave na [página de credenciais](https://console.cloud.google.com/apis/credentials)
   do Google Cloud. Precisa de uma conta Google e de um projeto no Cloud.
2. Confira se a API do PageSpeed Insights está ativada nesse projeto. Sugerimos limitar a chave só a
   essa API.
3. **Confira cota e cobrança na tela do console antes de usar.** Este projeto não afirma limite nem
   preço, porque a documentação do PageSpeed que lemos não diz.
4. Passe a chave pelo ambiente, nunca num arquivo dentro do repositório. Digitar a chave na linha de
   comando (mesmo depois de `export`) deixa ela no histórico do shell; o `read -rs` pede a chave sem
   mostrar e sem gravar lá:

```bash
read -rs PAGESPEED_API_KEY && export PAGESPEED_API_KEY
node apps/cli/dist/bin.js exemplo.com.br --md --out r.md
```

Ou guarde a chave num arquivo fora do repositório, que só você lê, e carregue em cada terminal:

```bash
# ~/.config/raio-x/pagespeed.env (chmod 600) tem uma linha: export PAGESPEED_API_KEY=...
source ~/.config/raio-x/pagespeed.env
```

Cada análise faz dois pedidos à API, um depois do outro: celular, depois computador. Se o Google
recusar a chave ou a cota acabar, o segundo não é enviado. Chave fora do formato é ignorada com uma
linha no terminal que não a repete. O relatório separa a medição de laboratório do Google (um
carregamento simulado, que muda um pouco a cada rodada) dos dados de visitantes reais; o Google avisa,
na mesma página, que pretende parar de mandar esses dados reais nesta API.

## Como contribuir

Contribuições são bem-vindas — veja o [CONTRIBUTING.md](CONTRIBUTING.md) (em inglês), que explica como
escrever um check novo. Leia o [Código de Conduta](CODE_OF_CONDUCT.md). Achou uma falha de segurança?
Siga o [SECURITY.md](SECURITY.md) e avise em particular.

## Licença

[MIT](LICENSE) © SestremLabs

As conferências de acessibilidade usam o [axe-core](https://github.com/dequelabs/axe-core), da Deque
Systems, sob a [MPL-2.0](https://www.mozilla.org/MPL/2.0/): dependência opcional, instalada do npm e
sem modificação.
