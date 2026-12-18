# Decisões

Decisões do Victor sobre o Raio-X do Site, com data, hora e as palavras dele. A fonte completa é a
seção 8 do [`ESCOPO.md`](../ESCOPO.md); decisões de arquitetura ficam em [`adr/`](adr/).

## 18/12/2026

- **10:03 — Plano e fases aprovados** ("5 ok").
- **10:03 — [D1] Idioma: inglês** ("1 ingles"). Código, commits e PRs em inglês; tela em português;
  README nos dois. Exceção à regra da casa (commit em português) só neste projeto.
- **10:03 — [D3] Velocidade: API do PageSpeed Insights** ("3 api"), chave no `.env`; Lighthouse local
  como opção da CLI.
- **10:03 — [D4] Repositório público desde o início** ("4 publico, é um projeto open source").
  Substitui o "privado até o lançamento" da passagem. Nasce com o primeiro commit da Fase 0.
- **Sem verificação de dono do domínio** ("a pessoa n vai subir um txt no dominio"; hora não
  registrada no ESCOPO). Por isso o limite ético: só o que é público (ESCOPO, seção 2).
- **10:56 — Layout A, família visual do Raio-X da Fatura** (apontando `docs/layouts/a-fatura/index.html`:
  "esse"). B e C ficam só como registro.
- **11:00 — [D2] Hospedagem: tudo grátis, sem cartão** ("quero tudo gratis"). GitHub Pages + Cloudflare
  Worker grátis + API do PageSpeed + navegador da Cloudflare enquanto houver cota + prints completos pela
  CLI. VPS e Cloud Run fora. Registrado em [ADR 0002](adr/0002-free-hosting-cloudflare-and-pages.md).
- **11:22 — Layout A aprovado e Fase 0 aberta** ("1 ok").

## Antes

- **26/11/2026 20:34 — Open source como exceção** ("o raio x vira open source"), estendida ao Raio-X do
  Site em 18/12/2026 09:59 ("seguir com os dois projetos… será um opensource").
