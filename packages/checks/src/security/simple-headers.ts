import type { Check } from "@raio-x-site/core";

import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { header, httpsStartPage } from "./shared.js";

export const contentTypeOptions: Rule = {
  id: "security/content-type-options",
  area: "security",
  severity: "low",
  title: "Falta X-Content-Type-Options: nosniff",
  passedTitle: "X-Content-Type-Options: nosniff",
  whyItMatters:
    "Sem ele, o navegador pode tentar adivinhar o tipo de um arquivo e acabar rodando como script algo que era para ser só texto ou imagem.",
  howToFix: "Envie X-Content-Type-Options: nosniff em todas as respostas.",
};

export const referrerPolicy: Rule = {
  id: "security/referrer-policy",
  area: "security",
  severity: "low",
  title: "Sem Referrer-Policy (ou uma que vaza o endereço completo)",
  passedTitle: "Referrer-Policy definida",
  whyItMatters:
    "Ao clicar num link para fora, o navegador conta ao outro site de que página a pessoa veio. Endereços com dados (busca, cadastro) podem vazar assim.",
  howToFix: "Envie Referrer-Policy: strict-origin-when-cross-origin.",
};

export const permissionsPolicy: Rule = {
  id: "security/permissions-policy",
  area: "security",
  severity: "low",
  title: "Sem Permissions-Policy",
  passedTitle: "Permissions-Policy definida",
  whyItMatters:
    "A Permissions-Policy diz quais recursos do aparelho (câmera, microfone, localização) o site e o que ele embute podem pedir. Sem ela, um script de terceiro pode pedir o que quiser.",
  howToFix:
    "Envie Permissions-Policy desligando o que o site não usa, por exemplo: camera=(), microphone=(), geolocation=().",
};

/** One header, one rule: present and acceptable, or not. */
const headerCheck = (
  rule: Rule,
  name: string,
  displayName: string,
  acceptable: (value: string) => boolean,
): Check =>
  snapshotCheck({ id: rule.id, area: rule.area, title: displayName }, (snapshot) => {
    const start = httpsStartPage(snapshot);
    if ("skip" in start) return [notChecked(rule, start.skip)];
    const value = header(start.page, name);
    if (value === null) return [failed(rule, `Sem ${displayName} na página inicial.`)];
    return [
      acceptable(value)
        ? passed(rule, `${displayName}: ${value}`)
        : failed(rule, `${displayName}: ${value}`),
    ];
  });

export const contentTypeOptionsCheck = headerCheck(
  contentTypeOptions,
  "x-content-type-options",
  "X-Content-Type-Options",
  (value) => value.toLowerCase() === "nosniff",
);

/** Policies that send the full address (path and query) to other sites. */
const LEAKY_REFERRER = new Set(["unsafe-url", "no-referrer-when-downgrade"]);

export const referrerPolicyCheck = headerCheck(
  referrerPolicy,
  "referrer-policy",
  "Referrer-Policy",
  // Several comma-separated values are allowed: the browser uses the last one it knows.
  (value) => !LEAKY_REFERRER.has((value.split(",").at(-1) ?? "").trim().toLowerCase()),
);

export const permissionsPolicyCheck = headerCheck(
  permissionsPolicy,
  "permissions-policy",
  "Permissions-Policy",
  () => true,
);
