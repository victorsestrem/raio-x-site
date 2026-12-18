# Raio-X do Site — https://padaria.test/

Análise de 18/12/2026 às 09:00 (horário de Brasília): 2 páginas lidas em 4,2 s. Só o que qualquer visitante vê. Alguns itens não puderam ser conferidos (lista no fim).

## Resumo

**Nota geral: 79/100** · 3 problemas (1 crítico, 1 alto, 1 baixo) · 1 item ok · 1 não conferido

| Área           |   Nota | Problemas |  Ok | Não conferido | Informações |
| -------------- | -----: | --------: | --: | ------------: | ----------: |
| SEO            | 96/100 |         1 |   1 |             0 |           0 |
| Links          | 80/100 |         1 |   0 |             0 |           0 |
| Segurança      | 60/100 |         1 |   0 |             1 |           0 |
| De que é feito |      — |         0 |   0 |             0 |           1 |

A nota de cada área começa em 100 e perde pontos por problema: crítico −40, alto −20, médio −10, baixo −4. Área marcada com — não leva nota (só informação, ou nada pôde ser conferido).

## Problemas, do mais grave ao mais leve

### Crítico (1)

#### O site não usa https (sem cadeado)

Segurança · `security/https`

- **O que vimos:** A página inicial abre em http://padaria.test/
- **Por que importa:** Sem https, tudo passa sem criptografia.
- **Como corrigir:** Ative um certificado TLS.

### Alto (1)

#### Links quebrados dentro do próprio site

Links · `links/internal-broken`

- **O que vimos:** https://padaria.test/sumiu (404) em /
- **Por que importa:** why
- **Como corrigir:** Corrija o link ou crie um redirecionamento 301.

### Baixo (1)

#### Título curto ou longo demais

SEO · `seo/title-length`

- **O que vimos:** Fora do tamanho: / (12)
- **Por que importa:** why
- **Como corrigir:** Use &lt;title&gt; com 30 a 60 caracteres.

## Informações (não entram na nota)

- **Plataforma: WordPress 6.4.2** — WordPress: &lt;meta name="generator" content="WordPress 6.4.2"&gt;

## Não conferido (não entra na nota)

- **Certificado dentro da validade** — Este ambiente não lê certificados.

<details>
<summary>O que está certo (1 item)</summary>

- Todas as páginas têm título

</details>

## Páginas lidas

- https://padaria.test/
- https://padaria.test/sobre

---

> **Esta varredura não é completa.** O Raio-X do Site olha só o que qualquer visitante vê, de forma automática e educada. Ele não testa login, não envia formulários e não procura arquivos escondidos — de propósito.
>
> Quer ir além (código, servidor, painel, permissões, o que só se vê por dentro)? A **SestremLabs** faz a auditoria completa. [Conheça o projeto](https://github.com/victorsestrem/raio-x-site).
