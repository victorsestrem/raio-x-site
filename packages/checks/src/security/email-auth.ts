import type { Finding } from "@raio-x-site/core";

import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";

export const spfMissing: Rule = {
  id: "security/spf-missing",
  area: "security",
  severity: "medium",
  title: "Domínio sem SPF (qualquer um pode mandar e-mail em seu nome)",
  passedTitle: "Domínio com SPF",
  whyItMatters:
    "O SPF diz quais servidores podem mandar e-mail com o seu domínio. Sem ele, fica fácil mandar e-mail falso como se fosse da sua empresa, e os seus e-mails de verdade caem mais no spam.",
  howToFix:
    "Crie no DNS um registro TXT no domínio com o SPF que o seu provedor de e-mail indica (ex.: v=spf1 include:_spf.google.com ~all). Se o domínio não envia e-mail: v=spf1 -all.",
};

export const spfPermissive: Rule = {
  id: "security/spf-permissive",
  area: "security",
  severity: "high",
  title: "O SPF libera qualquer servidor (+all)",
  passedTitle: "SPF sem liberação geral",
  whyItMatters:
    "Com +all, o SPF diz que qualquer servidor do mundo pode mandar e-mail em seu nome: é o mesmo que não ter SPF.",
  howToFix: "Troque o +all do fim do registro SPF por ~all ou, melhor, -all.",
};

export const spfNeutral: Rule = {
  id: "security/spf-neutral",
  area: "security",
  severity: "low",
  title: "O SPF termina em ?all (neutro)",
  passedTitle: "SPF sem final neutro",
  whyItMatters:
    "Com ?all, o SPF não diz nada sobre servidores fora da lista: o provedor trata e-mail falso em seu nome como se não houvesse SPF.",
  howToFix: "Troque o ?all do fim do registro SPF por ~all ou, melhor, -all.",
};

export const dmarcMissing: Rule = {
  id: "security/dmarc-missing",
  area: "security",
  severity: "medium",
  title: "Domínio sem DMARC",
  passedTitle: "Domínio com DMARC",
  whyItMatters:
    "O DMARC diz aos provedores (Gmail, Outlook) o que fazer com e-mail falso que usa o seu domínio, e manda relatórios para você. Desde 2024 o Gmail e o Yahoo exigem DMARC de quem envia muito.",
  howToFix:
    "Crie um registro TXT em _dmarc.seudominio com v=DMARC1; p=none; rua=mailto:seu-email, acompanhe os relatórios e depois suba para p=quarantine ou p=reject.",
};

export const dmarcNone: Rule = {
  id: "security/dmarc-none",
  area: "security",
  severity: "low",
  title: "DMARC só observa (p=none)",
  passedTitle: "DMARC bloqueia ou isola e-mail falso",
  whyItMatters: "Com p=none, o e-mail falso ainda é entregue; o DMARC só manda relatórios.",
  howToFix:
    "Depois de conferir nos relatórios que os seus e-mails legítimos passam, mude para p=quarantine e então p=reject.",
};

export const dkim: Rule = {
  id: "security/dkim",
  area: "security",
  severity: "info",
  title: "DKIM: confira com o seu provedor de e-mail",
  passedTitle: "DKIM: confira com o seu provedor de e-mail",
  whyItMatters:
    "O DKIM assina cada e-mail enviado. Ele fica num endereço do DNS cujo nome (o seletor) só o provedor sabe, então não dá para conferir de fora sem adivinhar.",
  howToFix:
    "No painel do seu provedor de e-mail (Google Workspace, Microsoft 365, Zoho…), ative a assinatura DKIM e publique o registro que ele indicar.",
};

const NO_DNS = "A consulta de DNS do domínio não foi feita ou falhou.";

const spfFindings = (txt: readonly string[]): Finding[] => {
  const records = txt.filter((r) => r.trim().toLowerCase().startsWith("v=spf1"));
  const [record] = records;
  if (record === undefined)
    return [failed(spfMissing, "Nenhum registro TXT começando com v=spf1.")];
  const findings: Finding[] = [
    records.length > 1
      ? failed(
          spfMissing,
          `${String(records.length)} registros SPF (só pode haver um, senão nenhum vale): ${records.join(" | ")}`,
        )
      : passed(spfMissing, record),
  ];
  findings.push(
    /(^|\s)\+?all(\s|$)/i.test(record)
      ? failed(spfPermissive, record)
      : passed(spfPermissive, record),
    /(^|\s)\?all(\s|$)/i.test(record) ? failed(spfNeutral, record) : passed(spfNeutral, record),
  );
  return findings;
};

const dmarcFindings = (records: readonly string[]): Finding[] => {
  const record = records.find((r) => r.trim().toLowerCase().startsWith("v=dmarc1"));
  if (record === undefined)
    return [failed(dmarcMissing, "Nenhum registro v=DMARC1 em _dmarc do domínio.")];
  const policy = /(?:^|;)\s*p\s*=\s*([a-z]+)/i.exec(record)?.[1]?.toLowerCase() ?? "none";
  return [
    passed(dmarcMissing, record),
    policy === "none" ? failed(dmarcNone, record) : passed(dmarcNone, record),
  ];
};

export const emailAuthCheck = snapshotCheck(
  { id: "security/email-auth", area: "security", title: "SPF, DKIM e DMARC" },
  (snapshot) => {
    const dns = snapshot.dns;
    const findings: Finding[] = [];
    const txt = dns?.txt ?? null;
    const dmarc = dns?.dmarc ?? null;
    findings.push(...(txt === null ? [notChecked(spfMissing, NO_DNS)] : spfFindings(txt)));
    findings.push(...(dmarc === null ? [notChecked(dmarcMissing, NO_DNS)] : dmarcFindings(dmarc)));
    findings.push(
      passed(
        dkim,
        `O seletor DKIM de ${dns?.hostname ?? "seu domínio"} não é público; não dá para conferir de fora.`,
      ),
    );
    return findings;
  },
);
