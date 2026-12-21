import type { Finding } from "@raio-x-site/core";

import { ALL_SIZES, browserVisits, skipped } from "../browser.js";
import {
  failed,
  listOf,
  notChecked,
  pagesCount,
  passed,
  snapshotCheck,
  type Rule,
} from "../define.js";
import { anpd, OFF_BY_DEFAULT } from "./anpd.js";
import { trackingSeen, type TrackerKind, type TrackingSeen } from "./trackers.js";

export const adTrackers: Rule = {
  id: "privacy/ad-trackers-before-consent",
  area: "privacy",
  severity: "high",
  title: "Rastreador de anúncio liga antes do aceite de cookies",
  passedTitle: "Nenhum rastreador de anúncio conhecido antes do aceite",
  whyItMatters: `Contraria a orientação da ANPD: cookie que depende de consentimento fica desligado até a pessoa aceitar (${OFF_BY_DEFAULT}), e para publicidade o legítimo interesse dificilmente será a base certa (p. 25). ${anpd(`${OFF_BY_DEFAULT}, e p. 25`)}`,
  howToFix:
    "Faça a ferramenta esperar o aceite: no Google Tag Manager, ligue o disparo dela ao consentimento; no aviso de cookies, ponha-a na categoria de publicidade, desligada por padrão. No Google Ads, use o Consent Mode com ad_storage negado até o aceite.",
};

export const analyticsTrackers: Rule = {
  id: "privacy/analytics-before-consent",
  area: "privacy",
  severity: "medium",
  title: "Medição de visitas liga antes do aceite de cookies",
  passedTitle: "Nenhuma medição de visitas conhecida antes do aceite",
  whyItMatters: `A orientação da ANPD é que cookie que depende de consentimento fique desligado até o aceite (${OFF_BY_DEFAULT}). Medição agregada, sem montar perfil de ninguém, pode ter outra base (p. 24): vale confirmar com quem cuida da parte jurídica. ${anpd(`${OFF_BY_DEFAULT}, e p. 24`)}`,
  howToFix:
    "Ligue a medição só depois do aceite. No Google Analytics, use o Consent Mode com analytics_storage negado por padrão; no Hotjar e no Clarity, dispare o script pelo aviso de cookies.",
};

export const marketingTools: Rule = {
  id: "privacy/marketing-tools",
  area: "privacy",
  severity: "info",
  title: "Ferramentas de marketing na página",
  passedTitle: "Ferramentas de marketing que esperaram o aceite",
  whyItMatters:
    "Carregar a ferramenta não é o mesmo que rastrear: o Google Tag Manager, por exemplo, é só uma caixa onde se colocam outras.",
  howToFix: "Confira se cada ferramenta ainda é usada e se todas esperam o aceite para funcionar.",
};

export const storedCookies: Rule = {
  id: "privacy/cookies-before-consent",
  area: "privacy",
  severity: "info",
  title: "Cookies gravados ao abrir a página",
  passedTitle: "Cookies gravados ao abrir a página, sem clicar em nada",
  whyItMatters:
    "Cookie necessário para o site funcionar (sessão, carrinho, segurança) pode existir antes do aceite. A lista ajuda a conferir se cada um é mesmo necessário.",
  howToFix: "Confira para que serve cada cookie e descreva todos na política de cookies.",
};

const trackerFinding = (
  rule: Rule,
  kind: TrackerKind,
  seen: TrackingSeen,
  where: string,
): Finding => {
  const own = seen.trackers.filter((tracker) => tracker.kind === kind);
  const caught = own.filter(({ proofs }) => proofs.length > 0);
  if (caught.length > 0)
    return failed(
      rule,
      `${caught.map(({ name, proofs }) => `${name}: ${listOf(proofs)}`).join("; ")}. Visto em ${where}, sem clicar em nada.`,
    );
  const unsure = own.filter(({ inconclusive }) => inconclusive).map(({ name }) => name);
  if (unsure.length > 0)
    return notChecked(
      rule,
      `${listOf(unsure)}: o pedido não completou nesta rede, então não dá para dizer o que faria.`,
    );
  if (seen.incomplete)
    return notChecked(rule, "Não deu para ver todos os pedidos e cookies da página.");
  return passed(rule, `Nenhum dos conhecidos agiu em ${where}, sem clicar em nada.`);
};

const toolsFinding = (seen: TrackingSeen): Finding[] => {
  const quiet = seen.trackers.filter(({ proofs }) => proofs.length === 0);
  const tools = [
    ...(seen.tagManager ? ["Google Tag Manager (sozinho não rastreia)"] : []),
    ...quiet.flatMap(({ name, loaded, consentDenied }) => {
      if (consentDenied) return [`${name} (avisou que o aceite está negado, pelo Consent Mode)`];
      return loaded ? [`${name} (carregou e não enviou nada)`] : [];
    }),
  ];
  return tools.length === 0 ? [] : [passed(marketingTools, `${listOf(tools)}.`)];
};

/** What the page does to a visitor who has not accepted anything: trackers and stored cookies. */
export const beforeConsentCheck = snapshotCheck(
  {
    id: "privacy/ad-trackers-before-consent",
    area: "privacy",
    title: "Rastreadores antes do aceite de cookies",
  },
  (snapshot) => {
    const found = browserVisits(snapshot, ALL_SIZES);
    if ("skip" in found)
      return [...skipped(adTrackers, found.skip), ...skipped(analyticsTrackers, found.skip)];
    const { visits } = found;
    const seen = trackingSeen(visits);
    const where = pagesCount(new Set(visits.map(({ pageUrl }) => pageUrl)).size);
    const more = visits.some((visit) => visit.cookiesTruncated) ? "mais de " : "";
    const cookies = new Set(
      visits.flatMap((visit) => visit.cookies.map(({ name, domain }) => `${name} (${domain})`)),
    );
    return [
      trackerFinding(adTrackers, "ads", seen, where),
      trackerFinding(analyticsTrackers, "analytics", seen, where),
      ...toolsFinding(seen),
      ...(cookies.size === 0
        ? []
        : [passed(storedCookies, `${more}${String(cookies.size)}: ${listOf([...cookies])}.`)]),
    ];
  },
);
