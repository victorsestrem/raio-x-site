import type { Finding, SiteSnapshot } from "@raio-x-site/core";

import {
  failed,
  htmlPages,
  NO_HTML_PAGE,
  notChecked,
  passed,
  snapshotCheck,
  type Rule,
} from "../define.js";
import { KEY_FORMATS, maskKey, type KeyFormat } from "../keys.js";

export const exposedSecretKey: Rule = {
  id: "frontend-errors/exposed-secret-key",
  area: "frontend-errors",
  severity: "critical",
  title: "Chave secreta de serviço exposta no código público do site",
  passedTitle: "Nenhuma chave secreta conhecida no código público",
  whyItMatters:
    "Essas chaves dão acesso de dono à conta do serviço (pagamentos, nuvem, código, mensagens). Qualquer visitante consegue copiá-las do código da página e usar em nome da empresa, gerando cobrança ou vazamento.",
  howToFix:
    "Revogue a chave agora no painel do serviço e gere outra. A nova fica só no servidor (variável de ambiente), nunca no HTML ou no JavaScript que vai para o navegador.",
};

export const exposedGoogleKey: Rule = {
  id: "frontend-errors/google-api-key",
  area: "frontend-errors",
  severity: "low",
  title: "Chave de API do Google no código público, confira se está restrita",
  passedTitle: "Nenhuma chave de API do Google no código público",
  whyItMatters:
    "Chave do Google Maps e afins costuma ficar no site mesmo. Sem restrição de domínio, outra pessoa pode usá-la no próprio site e a conta paga a conta.",
  howToFix:
    "No Google Cloud Console, em Credenciais, restrinja a chave aos domínios do site (referenciadores HTTP) e às APIs que ele usa.",
};

/** A script or page address without its query string, which may itself carry a key. */
const withoutQuery = (url: string): string => {
  const { origin, pathname } = new URL(url);
  return `${origin}${pathname}`;
};

interface Source {
  readonly where: string;
  readonly text: string;
}

interface Hit {
  readonly format: KeyFormat;
  readonly masked: string;
  readonly where: string;
}

const sourcesOf = (snapshot: SiteSnapshot): { sources: Source[]; scriptsRead: boolean } => {
  const sources: Source[] = htmlPages(snapshot).map(({ page }) => ({
    where: new URL(page.url).pathname,
    text: page.html,
  }));
  const browser = snapshot.browser;
  if (browser?.kind !== "collected") return { sources, scriptsRead: false };
  const seen = new Set<string>();
  for (const visit of browser.visits) {
    for (const script of visit.scripts) {
      if (seen.has(script.url)) continue;
      seen.add(script.url);
      sources.push({ where: withoutQuery(script.url), text: script.body });
    }
  }
  return { sources, scriptsRead: true };
};

const scan = (sources: readonly Source[]): Hit[] => {
  const hits = new Map<string, Hit>();
  for (const source of sources) {
    for (const format of KEY_FORMATS) {
      for (const match of source.text.matchAll(format.pattern)) {
        const key = match[0];
        if (!hits.has(key)) hits.set(key, { format, masked: maskKey(key), where: source.where });
      }
    }
  }
  return [...hits.values()];
};

const SHOWN = 5;

const describe = (hits: readonly Hit[]): string => {
  const shown = hits.slice(0, SHOWN).map((h) => `${h.format.label} ${h.masked} em ${h.where}`);
  const rest = hits.length > SHOWN ? ` e mais ${String(hits.length - SHOWN)}` : "";
  return `${shown.join(" · ")}${rest}`;
};

export const exposedKeysCheck = snapshotCheck(
  { id: "frontend-errors/exposed-keys", area: "frontend-errors", title: "Chaves de API expostas" },
  (snapshot): Finding[] => {
    const { sources, scriptsRead } = sourcesOf(snapshot);
    if (sources.length === 0) {
      return [
        notChecked(exposedSecretKey, NO_HTML_PAGE),
        notChecked(exposedGoogleKey, NO_HTML_PAGE),
      ];
    }
    const scope = scriptsRead
      ? `HTML das páginas e ${String(sources.length - htmlPages(snapshot).length)} arquivo(s) JavaScript`
      : "só o HTML das páginas (rode com --full para ler também os arquivos JavaScript)";
    const hits = scan(sources);
    const secrets = hits.filter((h) => h.format.secret);
    const google = hits.filter((h) => !h.format.secret);
    return [
      secrets.length > 0
        ? failed(exposedSecretKey, `${describe(secrets)}. Conferido: ${scope}.`)
        : passed(
            exposedSecretKey,
            `Nenhuma chave Stripe, AWS, GitHub ou Slack. Conferido: ${scope}.`,
          ),
      google.length > 0
        ? failed(exposedGoogleKey, `${describe(google)}.`)
        : passed(exposedGoogleKey, `Nenhuma chave do Google. Conferido: ${scope}.`),
    ];
  },
);
