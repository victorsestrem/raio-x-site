# Raio-X do Site — https://ruim.test/

Análise de 18/12/2026 às 09:00 (horário de Brasília): 3 páginas lidas em 0,0 s. Só o que qualquer visitante vê. Alguns itens não puderam ser conferidos (lista no fim).

## Resumo

**Nota geral: 35/100** · 31 problemas (6 alto, 11 médio, 14 baixo) · 24 itens ok · 22 não conferidos

| Área | Nota | Problemas | Ok | Não conferido | Informações |
| --- | ---: | ---: | ---: | ---: | ---: |
| Velocidade | — | 0 | 0 | 10 | 0 |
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

#### O certificado vence em menos de 30 dias

Segurança · `security/certificate-expiring`

- **O que vimos:** Emitido por Let's Encrypt, válido até 10/01/2027: faltam 23 dias.
- **Por que importa:** Quando vencer, o navegador passa a bloquear o site com um alerta. Renovar antes evita a correria.
- **Como corrigir:** Renove o certificado e confira se a renovação automática está ligada na hospedagem.

#### O domínio vence em menos de 30 dias

Segurança · `security/domain-expiring-soon`

- **O que vimos:** ruim.test vence em 05/01/2027 (faltam 18 dias).
- **Por que importa:** Domínio vencido tira do ar o site e os e-mails. Depois de um tempo ele volta à venda e qualquer um pode registrá-lo.
- **Como corrigir:** Renove o domínio no registrador (Registro.br, GoDaddy, Hostinger…) agora e ligue a renovação automática.

#### Formulário envia os dados sem criptografia (http://)

Segurança · `security/form-http`

- **O que vimos:** Envio sem https: / → http://ruim.test/enviar
- **Por que importa:** O que a pessoa digita no formulário (nome, e-mail, telefone, às vezes senha) viaja sem criptografia e pode ser lido no caminho. O navegador também avisa que o envio não é seguro.
- **Como corrigir:** Troque o endereço do action do formulário para https:// (ou deixe só o caminho, como /enviar), e faça o site inteiro abrir em https.

#### Quem entra por http:// fica sem criptografia

Segurança · `security/http-redirect`

- **O que vimos:** http://ruim.test/ termina em http://ruim.test/
- **Por que importa:** Links antigos e quem digita só o endereço caem na versão http://. Se ela não redireciona, essa visita acontece sem criptografia.
- **Como corrigir:** Configure um redirecionamento permanente (301) de todo http:// para https:// no servidor, na hospedagem ou na CDN.

#### A versão http:// não leva para https://

SEO · `seo/https-redirect`

- **O que vimos:** http://ruim.test/ termina em http://ruim.test/
- **Por que importa:** Quem digita o endereço sem https, ou clica num link antigo, fica na versão sem cadeado: o navegador marca como "Não seguro" e o Google prefere páginas em https.
- **Como corrigir:** Configure no servidor ou na hospedagem um redirecionamento permanente (301) de todo http:// para https://.

### Médio (11)

#### Links para outros sites que não abrem mais

Links · `links/external-broken`

- **O que vimos:** https://parceiro-fechou.test/ (404) em /
- **Por que importa:** Link para parceiro, rede social ou documento que sumiu passa a impressão de site abandonado e frustra quem clicou.
- **Como corrigir:** Atualize cada link apontado para o endereço novo do outro site ou remova o link. Confira de tempos em tempos: sites de fora mudam sem avisar.

#### Imagens, scripts ou estilos que não carregam

Links · `links/resources-broken`

- **O que vimos:** http://ruim.test/logo.png (404) em /
- **Por que importa:** Imagem que não carrega vira um quadro vazio; script ou estilo que falta pode quebrar o menu, o formulário ou o visual da página inteira.
- **Como corrigir:** Suba de novo o arquivo que falta ou corrija o endereço dele no HTML. Se veio de um serviço externo que saiu do ar, troque por outro ou hospede o arquivo no próprio site.

#### Nenhum botão que chame para uma ação

Venda · `sales/call-to-action`

- **O que vimos:** Não encontrado no HTML de 2 páginas.
- **Por que importa:** Um botão com um verbo claro (“Peça um orçamento”, “Agende uma visita”) diz à pessoa qual é o próximo passo. Sem ele, ela lê e vai embora.
- **Como corrigir:** Escolha a ação mais importante do site e faça dela um botão em destaque no começo da página, com um verbo no texto.

#### Nenhuma forma de contato à vista

Venda · `sales/contact-channel`

- **O que vimos:** Sem WhatsApp, telefone, e-mail ou formulário no HTML de 2 páginas.
- **Por que importa:** Quem se interessou precisa achar em segundos como falar com você. Sem um caminho claro, a pessoa procura outro.
- **Como corrigir:** Ponha no topo e no rodapé de todas as páginas pelo menos um contato que funcione com um toque: WhatsApp, telefone ou e-mail.

#### Cookie sem a marca Secure

Segurança · `security/cookie-secure`

- **O que vimos:** Sem Secure: PHPSESSID
- **Por que importa:** Sem Secure, o navegador também manda o cookie em conexões sem criptografia, e um cookie de sessão pode ser copiado numa rede Wi-Fi pública.
- **Como corrigir:** Marque todo cookie com Secure (e use o site só em https). Em PHP: session.cookie\_secure = 1; em frameworks, a opção secure do cookie.

#### Falta a política de segurança de conteúdo (CSP)

Segurança · `security/csp-missing`

- **O que vimos:** Sem Content-Security-Policy na página inicial.
- **Por que importa:** A CSP diz ao navegador de onde o site pode carregar scripts. Sem ela, se alguém conseguir injetar um script na página, nada impede que ele rode.
- **Como corrigir:** Comece com Content-Security-Policy-Report-Only para ver o que o site carrega, ajuste a lista e depois troque para Content-Security-Policy. Um começo comum: default-src 'self'; frame-ancestors 'self'.

#### Domínio sem DMARC

Segurança · `security/dmarc-missing`

- **O que vimos:** Nenhum registro v=DMARC1 em \_dmarc do domínio.
- **Por que importa:** O DMARC diz aos provedores (Gmail, Outlook) o que fazer com e-mail falso que usa o seu domínio, e manda relatórios para você. Desde 2024 o Gmail e o Yahoo exigem DMARC de quem envia muito.
- **Como corrigir:** Crie um registro TXT em \_dmarc.seudominio com v=DMARC1; p=none; rua=mailto:seu-email, acompanhe os relatórios e depois suba para p=quarantine ou p=reject.

#### O site pode ser aberto dentro de outro site (sem proteção contra iframe)

Segurança · `security/frame-protection`

- **O que vimos:** Sem frame-ancestors na CSP e sem X-Frame-Options.
- **Por que importa:** Sem essa proteção, outro site pode mostrar o seu dentro de um quadro invisível e induzir a pessoa a clicar em botões que ela não está vendo (clickjacking).
- **Como corrigir:** Envie Content-Security-Policy: frame-ancestors 'self' (ou X-Frame-Options: SAMEORIGIN, para navegadores antigos).

#### Falta o cabeçalho HSTS (Strict-Transport-Security)

Segurança · `security/hsts-missing`

- **O que vimos:** Sem Strict-Transport-Security na página inicial.
- **Por que importa:** O HSTS faz o navegador lembrar que o site só abre em https. Sem ele, a primeira visita por http:// pode ser interceptada numa rede Wi-Fi pública.
- **Como corrigir:** Envie o cabeçalho Strict-Transport-Security: max-age=31536000; includeSubDomains em todas as respostas https (na hospedagem, no servidor ou na CDN).

#### Página https carrega arquivos por http:// (conteúdo misto)

Segurança · `security/mixed-content`

- **O que vimos:** Por http://: imagem http://ruim.test/logo.png em /
- **Por que importa:** Numa página com cadeado, o navegador bloqueia scripts e estilos vindos de http:// (a página quebra) e marca a página como não totalmente segura por imagens em http://.
- **Como corrigir:** Troque http:// por https:// nos endereços de imagens, scripts, estilos e iframes (ou use caminhos relativos). Em WordPress, um plugin de busca e troca no banco resolve de uma vez.

#### Prévia incompleta ao compartilhar no WhatsApp, LinkedIn e Facebook

SEO · `seo/open-graph`

- **O que vimos:** falta og:title; falta og:description; falta og:image
- **Por que importa:** Quando alguém manda o link do site, o WhatsApp e as redes montam um cartão com título, texto e imagem a partir das tags Open Graph. Sem elas, o link chega pelado e recebe menos cliques.
- **Como corrigir:** Na página inicial, adicione &lt;meta property="og:title"&gt;, &lt;meta property="og:description"&gt; e &lt;meta property="og:image"&gt; com o endereço completo (https://…) de uma imagem de 1200×630 px.

### Baixo (14)

#### Sem link para uma política de privacidade em português

Privacidade (LGPD) · `privacy/policy-link`

- **O que vimos:** Nenhum link de política nas páginas lidas.
- **Por que importa:** A pessoa tem direito a informação “clara, adequada e ostensiva” sobre o que é feito com os dados dela (Lei 13.709/2018, art. 9º). A política é o lugar comum para isso, e quem visita o site daqui precisa entender o que está escrito.
- **Como corrigir:** Escreva, em português simples, quais dados o site guarda, para quê, por quanto tempo e como pedir para apagar. Ponha o link no rodapé de todas as páginas.

#### Sem endereço nem mapa

Venda · `sales/address`

- **O que vimos:** Não encontrado no HTML de 2 páginas.
- **Por que importa:** O endereço mostra que o negócio existe de verdade e ajuda quem procura algo perto. Quem atende só pela internet pode dizer isso.
- **Como corrigir:** Escreva o endereço completo no rodapé, com link para o mapa. Se não atende no local, diga a região atendida.

#### Sem depoimentos ou avaliações

Venda · `sales/testimonials`

- **O que vimos:** Não encontrado no HTML de 2 páginas.
- **Por que importa:** A opinião de outros clientes ajuda quem ainda não conhece o negócio a confiar nele.
- **Como corrigir:** Mostre de dois a cinco depoimentos reais, com o nome de quem deu e a autorização da pessoa.

#### Falta X-Content-Type-Options: nosniff

Segurança · `security/content-type-options`

- **O que vimos:** Sem X-Content-Type-Options na página inicial.
- **Por que importa:** Sem ele, o navegador pode tentar adivinhar o tipo de um arquivo e acabar rodando como script algo que era para ser só texto ou imagem.
- **Como corrigir:** Envie X-Content-Type-Options: nosniff em todas as respostas.

#### Cookie sem HttpOnly ou SameSite

Segurança · `security/cookie-flags`

- **O que vimos:** PHPSESSID (sem HttpOnly, sem SameSite)
- **Por que importa:** HttpOnly impede que um script da página leia o cookie; SameSite impede que outro site o use para agir em nome da pessoa. Cookie de login sem os dois fica exposto.
- **Como corrigir:** Acrescente HttpOnly aos cookies que o JavaScript da página não precisa ler (sessão, login) e SameSite=Lax (ou Strict) a todos.

#### Sem Permissions-Policy

Segurança · `security/permissions-policy`

- **O que vimos:** Sem Permissions-Policy na página inicial.
- **Por que importa:** A Permissions-Policy diz quais recursos do aparelho (câmera, microfone, localização) o site e o que ele embute podem pedir. Sem ela, um script de terceiro pode pedir o que quiser.
- **Como corrigir:** Envie Permissions-Policy desligando o que o site não usa, por exemplo: camera=(), microphone=(), geolocation=().

#### Sem Referrer-Policy (ou uma que vaza o endereço completo)

Segurança · `security/referrer-policy`

- **O que vimos:** Sem Referrer-Policy na página inicial.
- **Por que importa:** Ao clicar num link para fora, o navegador conta ao outro site de que página a pessoa veio. Endereços com dados (busca, cadastro) podem vazar assim.
- **Como corrigir:** Envie Referrer-Policy: strict-origin-when-cross-origin.

#### O servidor conta qual software e versão usa

Segurança · `security/server-version`

- **O que vimos:** server: Apache/2.4.29 (Ubuntu) · x-powered-by: PHP/7.4.3
- **Por que importa:** Dizer a versão exata (ex.: Apache/2.4.29, PHP/7.2) facilita a vida de quem procura sites com falhas conhecidas daquela versão.
- **Como corrigir:** Esconda a versão: no Apache, ServerTokens Prod; no nginx, server\_tokens off; no PHP, expose\_php = Off. E mantenha o software atualizado.

#### Ícone do site (favicon) não declarado

SEO · `seo/favicon`

- **O que vimos:** Nenhum &lt;link rel="icon"&gt; na página inicial.
- **Por que importa:** O favicon aparece na aba do navegador, nos favoritos e ao lado do seu site no resultado do Google no celular. Sem ele, o site parece inacabado.
- **Como corrigir:** Adicione &lt;link rel="icon" href="/favicon.png"&gt; (32×32 px ou maior) e &lt;link rel="apple-touch-icon" href="/apple-touch-icon.png"&gt; (180×180 px).

#### Site sem robots.txt

SEO · `seo/robots-txt-missing`

- **O que vimos:** https://ruim.test/robots.txt respondeu 404
- **Por que importa:** O robots.txt é o primeiro arquivo que o Google procura: diz o que pode ser lido e onde está o sitemap. Sem ele, o site perde a chance de guiar a leitura.
- **Como corrigir:** Crie um arquivo /robots.txt com pelo menos: User-agent: \* Allow: / Sitemap: https://seusite.com.br/sitemap.xml

#### Site sem sitemap.xml

SEO · `seo/sitemap-missing`

- **O que vimos:** https://ruim.test/sitemap.xml respondeu 404
- **Por que importa:** O sitemap é a lista de páginas que você quer no Google. Ajuda páginas novas ou pouco linkadas a serem encontradas mais rápido.
- **Como corrigir:** Gere um /sitemap.xml (o WordPress e os plugins de SEO geram sozinhos), cite-o no robots.txt com a linha Sitemap: e envie no Google Search Console.

#### Sem dados estruturados (schema.org)

SEO · `seo/structured-data-missing`

- **O que vimos:** Nenhum bloco JSON-LD nas páginas lidas.
- **Por que importa:** Dados estruturados contam ao Google, num formato que ele entende de cara, quem é a empresa, endereço, horário, avaliações e produtos. Isso habilita resultados mais ricos, com estrelas, preço e mapa.
- **Como corrigir:** Adicione um bloco &lt;script type="application/ld+json"&gt; com o tipo do seu negócio (LocalBusiness, Organization, Product…). Teste no "Teste de pesquisa aprimorada" do Google.

#### Sem cartão para o X (Twitter)

SEO · `seo/twitter-card`

- **O que vimos:** Sem &lt;meta name="twitter:card"&gt;.
- **Por que importa:** O X usa a tag twitter:card para decidir o formato da prévia; sem ela, o link aparece só como texto.
- **Como corrigir:** Adicione &lt;meta name="twitter:card" content="summary\_large\_image"&gt;. O X aproveita o og:title, og:description e og:image.

#### O endereço com (ou sem) www não abre

SEO · `seo/www-unreachable`

- **O que vimos:** https://www.ruim.test/: status 404
- **Por que importa:** Muita gente digita o www por hábito (ou esquece dele). Se essa versão não abre, a visita se perde.
- **Como corrigir:** Crie no DNS o registro da outra versão (www ou sem www) e redirecione-a (301) para o endereço principal.

## Velocidade

A nota vem do PageSpeed Insights, do Google: é uma medição de laboratório, um carregamento simulado que muda um pouco a cada rodada. Os dados de visitantes reais (Chrome, últimos 28 dias) aparecem à parte, quando o Google tem; ele avisa que pretende parar de mandá-los nesta API.

- **Não conferido** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).

## Celular

- **Não conferido** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).

## Acessibilidade

A conferência automática (axe-core, regras WCAG 2.2 A e AA) acha perto de 57% dos problemas de acessibilidade, segundo a Deque, que a mantém. O resto só aparece testando com pessoas, teclado e leitor de tela.

- **Não conferido** — Conferência automática de acessibilidade: Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).

## Erros do front

- **Ok** — Nenhuma chave secreta conhecida no código público
- **Ok** — Nenhum id repetido
- **Ok** — Nenhuma chave de API do Google no código público
- **Ok** — Nenhum comentário no código da página
- **Não conferido** — A página mostra erros no console do navegador: Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Não conferido** — Biblioteca com falha de segurança pública na versão usada: Sem versão no nome do arquivo ou da pasta, não dá para consultar sem adivinhar: jQuery (não conferido: versão por parâmetro).

## Privacidade (LGPD)

Este relatório não é parecer jurídico. Ele mostra o que a página faz antes de qualquer clique e compara com o guia de cookies da ANPD (v1.0, out/2022). A decisão final é de quem cuida da parte jurídica.

- **Problema** — Sem link para uma política de privacidade em português: Nenhum link de política nas páginas lidas.
- **Não conferido** — Rastreador de anúncio liga antes do aceite de cookies: Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Não conferido** — Medição de visitas liga antes do aceite de cookies: Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Não conferido** — Aviso de cookies: Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).

## Venda

É oportunidade, não defeito, e não conta na nota geral.

- **Problema** — Nenhum botão que chame para uma ação: Não encontrado no HTML de 2 páginas.
- **Problema** — Nenhuma forma de contato à vista: Sem WhatsApp, telefone, e-mail ou formulário no HTML de 2 páginas.
- **Problema** — Sem endereço nem mapa: Não encontrado no HTML de 2 páginas.
- **Problema** — Sem depoimentos ou avaliações: Não encontrado no HTML de 2 páginas.

## Informações (não entram na nota)

- **Nenhum comentário no código da página** — Nenhum comentário em 2 página(s).
- **DKIM: confira com o seu provedor de e-mail** — O seletor DKIM de ruim.test não é público; não dá para conferir de fora.
- **Plataforma: WordPress 5.8.1** — WordPress: &lt;meta name="generator" content="WordPress 5.8.1"&gt;
- **Servidor e CDN: Apache 2.4.29** — Apache: server: Apache/2.4.29 (Ubuntu)
- **Bibliotecas: jQuery 3.5.1** — jQuery: arquivo https://ruim.test/wp-includes/js/jquery/jquery.min.js?ver=3.5.1

## Não conferido (não entra na nota)

- **Conferência automática de acessibilidade** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **A página mostra erros no console do navegador** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Biblioteca com falha de segurança pública na versão usada** — Sem versão no nome do arquivo ou da pasta, não dá para consultar sem adivinhar: jQuery (não conferido: versão por parâmetro).
- **O botão principal só aparece depois de rolar, no celular** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **A página é mais larga que a tela do celular ou do tablet** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Uma janela tampa mais da metade da tela do celular ao abrir** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Sem menu visível no celular** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Botões e links pequenos demais para o dedo no celular** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Letra pequena demais para ler no celular** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Cache** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).
- **Entrega do HTML** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).
- **Velocidade para visitantes reais** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).
- **Fontes** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).
- **Imagens** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).
- **LCP e CLS no teste de laboratório** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).
- **Nota de velocidade (PageSpeed)** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).
- **Peso da página** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).
- **CSS não usado** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).
- **JavaScript não usado** — Precisa de chave grátis do PageSpeed: crie em https://developers.google.com/speed/docs/insights/v5/get-started e rode com PAGESPEED\_API\_KEY=&lt;sua chave&gt; (passo a passo no README).
- **Rastreador de anúncio liga antes do aceite de cookies** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Medição de visitas liga antes do aceite de cookies** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).
- **Aviso de cookies** — Precisa de um navegador de verdade: rode o Raio-X com --full (veja o README para instalar o navegador).

<details>
<summary>O que está certo (24 itens)</summary>

- Nenhuma chave secreta conhecida no código público
- Certificado dentro da validade
- Certificado reconhecido pelos navegadores
- O site abre em https
- A página inicial pode aparecer no Google
- SPF sem liberação geral
- Todas as páginas lidas têm título
- As páginas lidas abrem sem erro
- Domínio com SPF
- Versão de TLS atual
- Endereços canônicos completos e no próprio site
- Cada página lida tem um título próprio
- Cada página lida tem um único h1
- Idioma declarado em todas as páginas
- Todas as páginas lidas têm meta descrição
- Nenhum id repetido
- Nenhuma chave de API do Google no código público
- Sem redirecionamentos em cadeia
- SPF sem final neutro
- Endereço canônico declarado em todas as páginas
- Cada página lida tem uma descrição própria
- Títulos em ordem
- Meta descrições com bom tamanho
- Títulos com bom tamanho

</details>

## Páginas lidas

- https://ruim.test/
- https://ruim.test/contato
- https://ruim.test/promocao-antiga

---

> **Esta varredura não é completa.** O Raio-X do Site olha só o que qualquer visitante vê, de forma automática e educada. Ele não testa login, não envia formulários e não procura arquivos escondidos — de propósito.
>
> Quer ir além (código, servidor, painel, permissões, o que só se vê por dentro)? A **SestremLabs** faz a auditoria completa. [Conheça o projeto](https://github.com/victorsestrem/raio-x-site).
