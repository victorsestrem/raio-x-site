# Plano da Fase 2 — celular, erros do front, acessibilidade, LGPD, venda e velocidade

> Escrito pela Control em 20/12/2026, depois da Fase 1 no `main` (PRs #3 e #4). Pedido do Victor:
> "pode seguir com o plano da Fase 2" (20/12/2026 13:11). **Decisões aprovadas pelo Victor em 20/12/2026 13:19** ("1 opcional, 2 proposta, 3 push, 4 depois").

## O que muda para quem usa

Hoje o Raio-X lê o HTML e os cabeçalhos. Na Fase 2 ele **abre a página num navegador de verdade**
(sem clicar em nada) e passa a dizer: como o site fica no celular, se ele dá erro, se é acessível, se
liga rastreador antes do aceite de cookies, se ajuda a vender e quão rápido ele é.

## Fatos conferidos antes do plano (20/12/2026)

| Assunto        | Fato                                                                                                                                                                    | Fonte                                                             |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Cookies (ANPD) | cookie que depende de consentimento fica **desligado por padrão** (guia, p. 22, 31, 36)                                                                                 | Guia "Cookies e proteção de dados pessoais", ANPD, v1.0, out/2022 |
| Cookies (ANPD) | publicidade (Meta Pixel, anúncios): legítimo interesse "dificilmente será" a base certa (p. 25); analytics agregado, sem perfil, pode ser (p. 24)                       | idem                                                              |
| Cookies (ANPD) | banner **não é obrigatório**; é boa prática. Botão "rejeitar" visível e com o mesmo destaque, sem caixa pré-marcada, "continuar navegando" não vale (p. 19, 22, 30, 33) | idem                                                              |
| LGPD           | consentimento "livre, informado e inequívoco" (art. 5º XII); informação "clara, adequada e ostensiva" (art. 9º)                                                         | Lei 13.709/2018, planalto.gov.br                                  |
| PageSpeed      | `strategy` MOBILE/DESKTOP, até 4 `category` numa chamada; devolve `final-screenshot` (celular 412×823) e dados de campo (CrUX), que o Google avisa que vai tirar da API | developers.google.com/speed/docs/insights                         |
| PageSpeed      | **cota com chave e se pede cartão: não achei em página oficial**; print da página inteira pela API: não confirmado                                                      | idem                                                              |
| OSV            | `POST api.osv.dev/v1/query` com `ecosystem: "npm"` consulta jQuery e Bootstrap por versão; sem chave, sem limite declarado                                              | google.github.io/osv.dev                                          |
| axe-core       | MPL-2.0, cobre WCAG 2.0/2.1/2.2 A e AA; acha ~57% dos problemas sozinho, o resto volta como "revisar à mão"                                                             | github.com/dequelabs/axe-core                                     |
| Cloudflare     | navegador grátis: 10 min/dia, 3 ao mesmo tempo, REST 1 pedido a cada 10 s                                                                                               | developers.cloudflare.com/browser-rendering                       |

## Desenho

- **Porta nova `BrowserPage`** no `core` (abrir página num tamanho de tela, tirar print, ler console,
  rede, medidas do layout, rodar axe). Implementação **Playwright** no `adapters/node`, só na CLI.
  No Worker (Fase 3) a mesma porta ganha a implementação Cloudflare; sem navegador, as áreas viram
  "não conferido" com o motivo — nunca erro.
- **Porta nova `SpeedTester`** (PageSpeed) e **`VulnerabilityDb`** (OSV), ambas pelo `PoliteHttpClient`
  (mesma proteção SSRF e prazo). Chave do PageSpeed só por variável de ambiente
  (`RAIOX_PAGESPEED_KEY`) ou `--pagespeed-key`; **nunca no repositório**, e nunca impressa no relatório.
- **Coleta continua separada da conferência**: o navegador grava um `BrowserSnapshot` (prints em
  arquivo, console, pedidos de rede antes de qualquer clique, medidas); os checks continuam funções
  puras, testadas com snapshot salvo, sem rede e sem navegador.
- **Ética igual à da Fase 1**: o navegador não clica, não preenche, não aceita cookie, só abre a página
  inicial (e no máximo 2 internas) nos 6 tamanhos.

## Chips (3, um depois do outro)

### 2a · Navegador, celular e erros do front

- Porta `BrowserPage` + adaptador Playwright (Chromium; WebKit no print de iPhone), sempre invisível
  (`headless`) e fechado no fim.
- Prints em 6 tamanhos: celular em pé (390×844) e deitado (844×390), tablet em pé (820×1180) e deitado
  (1180×820), notebook (1366×768), desktop (1920×1080). Saem em arquivo ao lado do relatório.
- Checks `mobile/`: rolagem lateral, botão ou link menor que 48 px, letra menor que 12 px, popup que
  tampa mais da metade da tela, menu móvel presente, botão principal abaixo da dobra.
- Checks `front/`: erros no console, id repetido, comentário interno no HTML (só aponta a existência,
  sem copiar), **chave de API exposta** no JS público (formatos conhecidos; a evidência sai mascarada,
  ex.: `AIza…3f`), biblioteca com falha pública por versão (jQuery, Bootstrap) via OSV.
- Tamanho: ~30–45 arquivos, ~2.500–3.500 linhas com testes.

### 2b · Acessibilidade, LGPD e venda

- Acessibilidade: axe-core pelo Playwright, regras WCAG 2.2 A/AA; o relatório diz que o automático
  pega cerca de 57% e lista o que precisa de revisão humana.
- LGPD (página aberta **sem clicar em nada**): rastreadores conhecidos (Google Analytics/Ads, GTM,
  Meta Pixel, TikTok, LinkedIn, Hotjar, Clarity) que disparam antes do aceite; cookies gravados antes
  do aceite; aviso de cookies presente; botão "rejeitar" presente e com destaque parecido; caixa
  pré-marcada; link para política de privacidade/cookies em português. Cada achado cita o guia da ANPD
  e a página (gravidades na decisão 2).
- Venda (só HTML, não precisa de navegador): WhatsApp, `tel:` e `mailto:` clicáveis, endereço/mapa,
  horário, formulário visível, depoimentos, botão de ação.
- Tamanho: ~30–40 arquivos, ~2.500–3.500 linhas com testes.

### 2c · Velocidade

- Adaptador PageSpeed: celular e computador (2 chamadas, 4 categorias cada); nota, LCP/INP/CLS, peso,
  imagens, fontes, código não usado, compressão, cache; dados de campo quando houver, com o aviso de
  que o Google vai tirá-los da API; print de capa vindo do PageSpeed.
- Sem chave: a área inteira sai "não conferido — precisa de chave grátis do PageSpeed", com o link do
  passo a passo no README.
- ADR 0007 (chave por ambiente e o que fica "não conferido" sem ela; os ADRs 0005 e 0006 já são da 2a e da 2b).
- Sobras da auditoria da 2b (21/12/2026, `ff6432b`), no aviso de cookies:
  - "Rejeitar" escrito na tela num elemento sem sinal de clique (só `addEventListener`) ainda sai como
    "sem rejeitar": deve virar "não conferido".
  - Aviso feito só de `span`/`div` clicáveis, sem ferramenta conhecida, sai como "nada parecido com um
    aviso apareceu": deve virar "não conferido".
- Tamanho: ~15–25 arquivos, ~1.200–2.000 linhas com testes.

Cada chip: auditor antes do PR, conferência local completa, CI e CodeQL do GitHub, merge com o seu "ok".

## Fora da Fase 2

- Página web, Worker, Cloudflare Browser Rendering, fila e relatório guardado: Fase 3.
- Google Safe Browsing (pede outra chave e termos próprios): Fase 3, se couber.
- Validador de HTML completo (o do W3C é serviço externo): fica só id repetido e erros do console.
- DNS rebinding (undici): pré-requisito da Fase 3.
- Os 3 checks de SEO que tratam bloqueio de robô (403) como ausência (`https-and-www`, `robots-txt`,
  `sitemap`): entram no chip 2a como correção pequena.

## Decisões do Victor (aprovadas em 20/12/2026 13:19)

1. **Navegador opcional na CLI** — o Playwright baixa ~150–300 MB de navegador. Recomendo: a CLI
   básica continua leve; com `--full` (ou o navegador já instalado) roda celular, erros, acessibilidade
   e LGPD; sem ele, essas áreas saem "não conferido — rode com --full".
2. **Tom dos achados de LGPD** — o ESCOPO prometeu "nunca dizer ilegal". Recomendo: rastreador de
   anúncio antes do aceite = **alto**, com o texto "contraria a orientação da ANPD"; analytics antes do
   aceite = **médio**; falta de botão rejeitar, destaque desigual ou caixa marcada = **médio**, "boa
   prática da ANPD"; sem política em português = **baixo**. Nunca "ilegal", sempre com a fonte.
3. **Chave do PageSpeed** — gesto seu no Google Cloud (cota e cartão não estão escritos em página
   oficial; você confere na tela antes de criar). Só o chip 2c precisa dela; 2a e 2b começam sem.
