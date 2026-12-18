import type { Finding } from "@raio-x-site/core";

import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { brDate, daysUntil } from "./shared.js";

/** Below this many days left, renewing is urgent. */
export const CERTIFICATE_WARNING_DAYS = 30;

export const certificateExpired: Rule = {
  id: "security/certificate-expired",
  area: "security",
  severity: "critical",
  title: "O certificado do site está vencido",
  passedTitle: "Certificado dentro da validade",
  whyItMatters:
    "Com o certificado vencido, o navegador mostra uma tela de alerta em vez do site. Quase todo mundo desiste ali.",
  howToFix:
    "Renove o certificado na hospedagem agora e ligue a renovação automática (Let's Encrypt renova sozinho a cada 60 a 90 dias).",
};

export const certificateUntrusted: Rule = {
  id: "security/certificate-untrusted",
  area: "security",
  severity: "critical",
  title: "O navegador não confia no certificado do site",
  passedTitle: "Certificado reconhecido pelos navegadores",
  whyItMatters:
    "Certificado feito em casa, emitido para outro endereço ou com a cadeia incompleta faz o navegador bloquear o site com um alerta.",
  howToFix:
    "Use um certificado de uma autoridade reconhecida (Let's Encrypt é grátis), emitido para este endereço, e instale também os certificados intermediários.",
};

export const certificateExpiring: Rule = {
  id: "security/certificate-expiring",
  area: "security",
  severity: "high",
  title: `O certificado vence em menos de ${String(CERTIFICATE_WARNING_DAYS)} dias`,
  passedTitle: `Certificado válido por mais de ${String(CERTIFICATE_WARNING_DAYS)} dias`,
  whyItMatters:
    "Quando vencer, o navegador passa a bloquear o site com um alerta. Renovar antes evita a correria.",
  howToFix: "Renove o certificado e confira se a renovação automática está ligada na hospedagem.",
};

export const tlsProtocol: Rule = {
  id: "security/tls-protocol",
  area: "security",
  severity: "medium",
  title: "O servidor usa uma versão antiga de TLS",
  passedTitle: "Versão de TLS atual",
  whyItMatters:
    "TLS 1.0 e 1.1 têm falhas conhecidas e foram aposentados pelos navegadores. Quem tem navegador atualizado pode nem conseguir abrir o site.",
  howToFix: "Desative TLS 1.0 e 1.1 no servidor ou na CDN e deixe TLS 1.2 e 1.3 ligados.",
};

const OLD_PROTOCOLS = new Set(["SSLv2", "SSLv3", "TLSv1", "TLSv1.1"]);
const NOT_READ = "O certificado não foi lido.";

export const certificateCheck = snapshotCheck(
  { id: "security/certificate", area: "security", title: "Certificado TLS" },
  (snapshot) => {
    const tls = snapshot.tls;
    if (tls === null)
      return [
        notChecked(
          certificateExpired,
          "O site não abre em https, então não há certificado para ler.",
        ),
      ];
    if (tls.kind === "unavailable") {
      return [
        notChecked(
          certificateExpired,
          "Este ambiente não lê certificados (a versão na web roda sem acesso a TLS). Rode a análise pela linha de comando para conferir.",
        ),
      ];
    }
    if (tls.kind === "failed") return [notChecked(certificateExpired, `${NOT_READ} ${tls.reason}`)];

    const cert = tls.certificate;
    const days = daysUntil(cert.validTo, snapshot.collectedAt);
    const validity = `Emitido por ${cert.issuer}, válido até ${brDate(cert.validTo)}`;
    if (days < 0)
      return [failed(certificateExpired, `${validity} (venceu há ${String(-days)} dias).`)];
    // The last day counts as expired: by the time anyone reads the report, browsers may block it.
    if (days === 0) {
      const gone = Date.parse(cert.validTo) <= Date.parse(snapshot.collectedAt);
      return [failed(certificateExpired, `${validity} (${gone ? "venceu" : "vence"} hoje).`)];
    }

    const findings: Finding[] = [passed(certificateExpired, `${validity}.`)];
    findings.push(
      cert.trusted
        ? passed(certificateUntrusted, `Cadeia reconhecida para ${cert.hostname}.`)
        : failed(
            certificateUntrusted,
            `${cert.hostname}: ${cert.trustError ?? "certificado não reconhecido"}`,
          ),
    );
    findings.push(
      days < CERTIFICATE_WARNING_DAYS
        ? failed(certificateExpiring, `${validity}: faltam ${String(days)} dias.`)
        : passed(certificateExpiring, `${validity}: faltam ${String(days)} dias.`),
    );
    if (cert.protocol !== null) {
      findings.push(
        OLD_PROTOCOLS.has(cert.protocol)
          ? failed(tlsProtocol, `Conexão feita com ${cert.protocol}.`)
          : passed(tlsProtocol, `Conexão feita com ${cert.protocol}.`),
      );
    }
    return findings;
  },
);
