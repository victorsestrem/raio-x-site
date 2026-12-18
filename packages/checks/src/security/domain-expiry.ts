import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { brDate, daysUntil } from "./shared.js";

export const DOMAIN_URGENT_DAYS = 30;
export const DOMAIN_WARNING_DAYS = 60;

export const domainExpiringSoon: Rule = {
  id: "security/domain-expiring-soon",
  area: "security",
  severity: "high",
  title: `O domínio vence em menos de ${String(DOMAIN_URGENT_DAYS)} dias`,
  passedTitle: `O domínio não vence nos próximos ${String(DOMAIN_URGENT_DAYS)} dias`,
  whyItMatters:
    "Domínio vencido tira do ar o site e os e-mails. Depois de um tempo ele volta à venda e qualquer um pode registrá-lo.",
  howToFix:
    "Renove o domínio no registrador (Registro.br, GoDaddy, Hostinger…) agora e ligue a renovação automática.",
};

export const domainExpiring: Rule = {
  id: "security/domain-expiring",
  area: "security",
  severity: "medium",
  title: `O domínio vence em menos de ${String(DOMAIN_WARNING_DAYS)} dias`,
  passedTitle: `O domínio não vence nos próximos ${String(DOMAIN_WARNING_DAYS)} dias`,
  whyItMatters:
    "Falta pouco para o vencimento. Renovar com folga evita o susto de ver o site e o e-mail fora do ar.",
  howToFix:
    "Renove o domínio no registrador e confira se a renovação automática e o cartão cadastrado estão em dia.",
};

export const domainExpiryCheck = snapshotCheck(
  { id: "security/domain-expiry", area: "security", title: "Vencimento do domínio" },
  (snapshot) => {
    const rdap = snapshot.rdap;
    if (rdap === null)
      return [notChecked(domainExpiringSoon, "O registro do domínio não foi consultado.")];
    if (rdap.error !== null) {
      return [
        notChecked(domainExpiringSoon, `Consulta RDAP de ${rdap.domain} falhou: ${rdap.error}`),
      ];
    }
    if (rdap.expiresAt === null) {
      return [
        notChecked(
          domainExpiringSoon,
          `O registro de ${rdap.domain} não publica a data de vencimento.`,
        ),
      ];
    }
    const days = daysUntil(rdap.expiresAt, snapshot.collectedAt);
    const evidence = `${rdap.domain} vence em ${brDate(rdap.expiresAt)} (${days < 0 ? `venceu há ${String(-days)} dias` : `faltam ${String(days)} dias`}).`;
    if (days < DOMAIN_URGENT_DAYS) return [failed(domainExpiringSoon, evidence)];
    return [
      passed(domainExpiringSoon, evidence),
      days < DOMAIN_WARNING_DAYS
        ? failed(domainExpiring, evidence)
        : passed(domainExpiring, evidence),
    ];
  },
);
