import type { Finding } from "@raio-x-site/core";

import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { firstPage, isHttps, NO_START_PAGE } from "./shared.js";

export const httpsMissing: Rule = {
  id: "security/https",
  area: "security",
  severity: "critical",
  title: "O site não usa https (sem cadeado)",
  passedTitle: "O site abre em https",
  whyItMatters:
    'Sem https, tudo o que a pessoa vê e digita (nome, telefone, senha) passa sem criptografia, e o navegador mostra "Não seguro" ao lado do endereço.',
  howToFix:
    "Ative um certificado TLS na hospedagem (Let's Encrypt é grátis e a maioria das hospedagens ativa com um clique) e faça o site abrir em https://.",
};

export const httpRedirect: Rule = {
  id: "security/http-redirect",
  area: "security",
  severity: "high",
  title: "Quem entra por http:// fica sem criptografia",
  passedTitle: "http:// leva para https://",
  whyItMatters:
    "Links antigos e quem digita só o endereço caem na versão http://. Se ela não redireciona, essa visita acontece sem criptografia.",
  howToFix:
    "Configure um redirecionamento permanente (301) de todo http:// para https:// no servidor, na hospedagem ou na CDN.",
};

export const httpsCheck = snapshotCheck(
  { id: "security/https", area: "security", title: "https" },
  (snapshot) => {
    const page = firstPage(snapshot);
    if (page === null) return [notChecked(httpsMissing, NO_START_PAGE)];
    const findings: Finding[] = [
      isHttps(page.url)
        ? passed(httpsMissing, `A página inicial abre em ${page.url}`)
        : failed(httpsMissing, `A página inicial abre em ${page.url}`),
    ];
    const probe = snapshot.httpProbe;
    if (probe === null || probe.finalUrl === null) {
      findings.push(notChecked(httpRedirect, probe?.error ?? "A versão http:// não foi testada."));
    } else {
      findings.push(
        isHttps(probe.finalUrl)
          ? passed(httpRedirect, `${probe.requestedUrl} → ${probe.finalUrl}`)
          : failed(httpRedirect, `${probe.requestedUrl} termina em ${probe.finalUrl}`),
      );
    }
    return findings;
  },
);
