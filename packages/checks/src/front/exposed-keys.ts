import type { Finding, SiteSnapshot } from "@raio-x-site/core";

import {
  failed,
  htmlPages,
  NO_HTML_PAGE,
  notChecked,
  passed,
  pathOf,
  snapshotCheck,
  type Rule,
} from "../define.js";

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

interface KeyFormat {
  readonly label: string;
  readonly secret: boolean;
  /**
   * Linear patterns: a fixed prefix, one bounded character class, look-arounds of one character.
   * No nested quantifier, so a hostile 2 MB page cannot make them backtrack.
   */
  readonly pattern: RegExp;
}

export const KEY_FORMATS: readonly KeyFormat[] = [
  {
    label: "Stripe (chave secreta)",
    secret: true,
    pattern: /(?<![A-Za-z0-9_])[sr]k_live_[0-9A-Za-z]{20,99}(?![0-9A-Za-z])/g,
  },
  {
    label: "AWS (chave de acesso)",
    secret: true,
    pattern: /(?<![A-Z0-9])(?:AKIA|ASIA)[0-9A-Z]{16}(?![0-9A-Z])/g,
  },
  {
    label: "GitHub (token)",
    secret: true,
    pattern: /(?<![A-Za-z0-9_])gh[pousr]_[A-Za-z0-9]{36}(?![A-Za-z0-9])/g,
  },
  {
    label: "Slack (token)",
    secret: true,
    pattern: /(?<![A-Za-z0-9])xox[abprs]-[A-Za-z0-9-]{10,200}/g,
  },
  {
    label: "Google (chave de API)",
    secret: false,
    pattern: /(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9_-])/g,
  },
];

/** `AIza…3f`: enough to find it in the code, never enough to use it. */
export const maskKey = (key: string): string => `${key.slice(0, 4)}…${key.slice(-2)}`;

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
    where: pathOf(page.url),
    text: page.html,
  }));
  const browser = snapshot.browser;
  if (browser?.kind !== "collected") return { sources, scriptsRead: false };
  const seen = new Set<string>();
  for (const visit of browser.visits) {
    for (const script of visit.scripts) {
      if (seen.has(script.url)) continue;
      seen.add(script.url);
      sources.push({ where: script.url, text: script.body });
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
