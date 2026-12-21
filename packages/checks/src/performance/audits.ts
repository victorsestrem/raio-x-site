import type { Check, Finding, PageSpeedTopic, Severity } from "@raio-x-site/core";

import { failed, passed, snapshotCheck, type Rule } from "../define.js";
import { inRun, megabytes, pageSpeedRuns, unmeasured } from "./shared.js";

interface TopicText {
  readonly severity: Severity;
  readonly title: string;
  readonly passedTitle: string;
  readonly checkTitle: string;
  readonly whyItMatters: string;
  readonly howToFix: string;
}

/** One rule per topic Lighthouse rates. The texts are ours; the rating is Lighthouse's. */
const TOPICS: Readonly<Record<PageSpeedTopic, TopicText>> = {
  "page-weight": {
    severity: "low",
    checkTitle: "Peso da página",
    title: "Página pesada para baixar",
    passedTitle: "Página com peso razoável",
    whyItMatters:
      "Cada megabyte custa tempo e dados de quem abre no celular. Página pesada demora mais em conexão fraca.",
    howToFix:
      "Veja o que mais pesa (normalmente imagens, vídeos e bibliotecas de JavaScript) e tire ou diminua o que não precisa estar na primeira tela.",
  },
  images: {
    severity: "medium",
    checkTitle: "Imagens",
    title: "Imagens maiores ou mais pesadas do que precisam",
    passedTitle: "Imagens no tamanho e formato certos",
    whyItMatters:
      "Imagem é quase sempre o que mais pesa num site. Foto do tamanho da câmera, mostrada pequena na tela, faz a pessoa baixar à toa.",
    howToFix:
      "Exporte as imagens no tamanho em que aparecem, em WebP ou AVIF, e use srcset para o celular receber uma versão menor.",
  },
  fonts: {
    severity: "low",
    checkTitle: "Fontes",
    title: "Texto fica invisível enquanto a fonte carrega",
    passedTitle: "Texto aparece enquanto a fonte carrega",
    whyItMatters: "Sem a fonte pronta, o navegador pode esconder o texto por alguns segundos.",
    howToFix:
      "Use font-display: swap (ou optional) nas fontes, e carregue antes só as que aparecem na primeira tela.",
  },
  "unused-javascript": {
    severity: "low",
    checkTitle: "JavaScript não usado",
    title: "JavaScript carregado sem ser usado na página",
    passedTitle: "Pouco JavaScript sobrando",
    whyItMatters:
      "Código que a página baixa e não usa ocupa a conexão e o processador do celular antes de a pessoa conseguir tocar em algo.",
    howToFix:
      "Tire plugins e bibliotecas que a página não usa, e carregue o resto só nas páginas que precisam (ou com defer).",
  },
  "unused-css": {
    severity: "low",
    checkTitle: "CSS não usado",
    title: "CSS carregado sem ser usado na página",
    passedTitle: "Pouco CSS sobrando",
    whyItMatters: "Estilo que a página não usa atrasa o primeiro desenho da tela.",
    howToFix: "Tire o CSS de temas e plugins que a página não usa, ou divida por página.",
  },
  compression: {
    severity: "medium",
    checkTitle: "Entrega do HTML",
    title: "O HTML principal chega devagar ou sem compressão",
    passedTitle: "HTML principal chega rápido e comprimido",
    whyItMatters:
      "Nada aparece antes de o HTML chegar. Servidor lento, redirecionamento a mais ou falta de compressão atrasam todo o resto.",
    howToFix:
      "Ligue a compressão (Brotli ou gzip) na hospedagem, evite redirecionar a página inicial e use cache de página ou CDN se o servidor demora a responder.",
  },
  cache: {
    severity: "low",
    checkTitle: "Cache",
    title: "Arquivos sem cache: quem volta baixa tudo de novo",
    passedTitle: "Arquivos com cache para quem volta",
    whyItMatters:
      "Sem cache, cada visita baixa de novo as mesmas imagens, fontes e scripts, e quem volta ao site espera como se fosse a primeira vez.",
    howToFix:
      "Configure o cabeçalho Cache-Control com prazo longo (por exemplo, um ano) para imagens, fontes, CSS e JavaScript que têm versão no nome.",
  },
};

/** Lighthouse gives no pass mark for one audit; we use its "good" band, 90 and up. */
const PASS = 0.9;

const topicCheck = (topic: PageSpeedTopic, text: TopicText): Check => {
  const rule: Rule = { id: `performance/${topic}`, area: "performance", ...text };
  return snapshotCheck({ id: rule.id, area: rule.area, title: text.checkTitle }, (snapshot) => {
    const runs = pageSpeedRuns(snapshot);
    if ("skip" in runs) return [unmeasured(rule, text.checkTitle, runs.skip)];
    const found = runs.results.flatMap((result) =>
      result.audits.filter((a) => a.topic === topic).map((audit) => ({ result, audit })),
    );
    const [first] = found;
    if (first === undefined) {
      return [unmeasured(rule, text.checkTitle, "O PageSpeed não avaliou isto nesta rodada.")];
    }
    const { result, audit } = first;
    const weight =
      topic === "page-weight" && result.lab.totalBytes !== null
        ? `${megabytes(result.lab.totalBytes)} no total`
        : null;
    const detail = weight ?? audit.displayValue;
    const evidence = `${inRun(result)}: ${detail ?? (audit.score >= PASS ? "nada a melhorar" : "o Google aponta economia aqui")} (auditoria ${audit.auditId} do Lighthouse).`;
    const finding: Finding = audit.score >= PASS ? passed(rule, evidence) : failed(rule, evidence);
    return [finding];
  });
};

export const AUDIT_CHECKS: readonly Check[] = (Object.keys(TOPICS) as PageSpeedTopic[]).map(
  (topic) => topicCheck(topic, TOPICS[topic]),
);
