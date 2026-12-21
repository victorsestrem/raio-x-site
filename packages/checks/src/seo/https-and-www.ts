import type { Finding } from "@raio-x-site/core";

import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { botBlockedNote, isBotBlockedStatus } from "../links/shared.js";

export const httpsRedirect: Rule = {
  id: "seo/https-redirect",
  area: "seo",
  severity: "high",
  title: "A versão http:// não leva para https://",
  passedTitle: "http:// redireciona para https://",
  whyItMatters:
    'Quem digita o endereço sem https, ou clica num link antigo, fica na versão sem cadeado: o navegador marca como "Não seguro" e o Google prefere páginas em https.',
  howToFix:
    "Configure no servidor ou na hospedagem um redirecionamento permanente (301) de todo http:// para https://.",
};

export const wwwUnreachable: Rule = {
  id: "seo/www-unreachable",
  area: "seo",
  severity: "low",
  title: "O endereço com (ou sem) www não abre",
  passedTitle: "Com e sem www, o endereço abre",
  whyItMatters:
    "Muita gente digita o www por hábito (ou esquece dele). Se essa versão não abre, a visita se perde.",
  howToFix:
    "Crie no DNS o registro da outra versão (www ou sem www) e redirecione-a (301) para o endereço principal.",
};

export const wwwDuplicate: Rule = {
  id: "seo/www-duplicate",
  area: "seo",
  severity: "medium",
  title: "Com www e sem www são dois sites diferentes",
  passedTitle: "Com e sem www levam ao mesmo endereço",
  whyItMatters:
    "Se as duas versões abrem sem redirecionar, o Google vê duas cópias do site e divide a relevância entre elas.",
  howToFix: "Escolha uma versão principal e redirecione a outra para ela com 301.",
};

const hostOf = (url: string): string => new URL(url).hostname;

export const httpsAndWwwCheck = snapshotCheck(
  { id: "seo/https-and-www", area: "seo", title: "https e www" },
  (snapshot) => {
    const findings: Finding[] = [];
    const siteHost = hostOf(snapshot.pages[0]?.url ?? snapshot.targetUrl);

    const http = snapshot.httpProbe;
    if (!http || http.finalUrl === null) {
      findings.push(notChecked(httpsRedirect, http?.error ?? "A versão http:// não foi testada."));
    } else if (http.finalUrl.startsWith("https://")) {
      findings.push(passed(httpsRedirect, `${http.requestedUrl} → ${http.finalUrl}`));
    } else {
      findings.push(failed(httpsRedirect, `${http.requestedUrl} termina em ${http.finalUrl}`));
    }

    const twin = snapshot.hostTwinProbe;
    if (twin === null) {
      findings.push(notChecked(wwwUnreachable, "A versão com/sem www não foi testada."));
    } else if (isBotBlockedStatus(twin.status)) {
      findings.push(notChecked(wwwUnreachable, `${twin.requestedUrl}: ${botBlockedNote(1)}.`));
    } else if (twin.finalUrl === null || (twin.status !== null && twin.status >= 400)) {
      findings.push(
        failed(
          wwwUnreachable,
          `${twin.requestedUrl}: ${twin.error ?? `status ${String(twin.status)}`}`,
        ),
      );
    } else {
      findings.push(passed(wwwUnreachable, `${twin.requestedUrl} abre.`));
      findings.push(
        hostOf(twin.finalUrl) === siteHost
          ? passed(wwwDuplicate, `${twin.requestedUrl} → ${twin.finalUrl}`)
          : failed(
              wwwDuplicate,
              `${twin.requestedUrl} fica em ${twin.finalUrl}, e o site em ${siteHost}`,
            ),
      );
    }
    return findings;
  },
);
