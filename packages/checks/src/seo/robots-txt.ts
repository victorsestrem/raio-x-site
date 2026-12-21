import { isAllowedByRobots, parseRobots } from "@raio-x-site/collector";

import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { botBlockedNote, isBotBlockedStatus } from "../links/shared.js";

export const robotsTxtMissing: Rule = {
  id: "seo/robots-txt-missing",
  area: "seo",
  severity: "low",
  title: "Site sem robots.txt",
  passedTitle: "robots.txt encontrado",
  whyItMatters:
    "O robots.txt é o primeiro arquivo que o Google procura: diz o que pode ser lido e onde está o sitemap. Sem ele, o site perde a chance de guiar a leitura.",
  howToFix:
    "Crie um arquivo /robots.txt com pelo menos:\nUser-agent: *\nAllow: /\nSitemap: https://seusite.com.br/sitemap.xml",
};

export const robotsTxtBlocksAll: Rule = {
  id: "seo/robots-txt-blocks-all",
  area: "seo",
  severity: "high",
  title: "robots.txt bloqueia o Google no site inteiro",
  passedTitle: "robots.txt libera o Google",
  whyItMatters:
    "Com o site bloqueado (ou com o robots.txt dando erro de servidor, que o Google trata como bloqueio), as páginas param de ser lidas e somem aos poucos dos resultados.",
  howToFix:
    'Troque "Disallow: /" por "Allow: /" no grupo do Googlebot ou no grupo "*". Se o arquivo dá erro, corrija o servidor para devolvê-lo com status 200.',
};

export const robotsTxtCheck = snapshotCheck(
  { id: "seo/robots-txt", area: "seo", title: "robots.txt" },
  (snapshot) => {
    const robots = snapshot.robotsTxt;
    if (robots === null)
      return [notChecked(robotsTxtMissing, "Não foi possível baixar o robots.txt.")];
    // Before the 5xx rule: 999 is how some sites turn robots away, not a server error.
    if (isBotBlockedStatus(robots.status))
      return [notChecked(robotsTxtMissing, `${robots.url}: ${botBlockedNote(1)}.`)];
    if (robots.status >= 500) {
      return [
        passed(robotsTxtMissing, `${robots.url} existe, mas responde com erro.`),
        failed(robotsTxtBlocksAll, `${robots.url} respondeu ${String(robots.status)}`),
      ];
    }
    if (robots.status !== 200)
      return [failed(robotsTxtMissing, `${robots.url} respondeu ${String(robots.status)}`)];

    const googleAllowed = isAllowedByRobots(parseRobots(robots.body, "googlebot"), "/");
    return [
      passed(robotsTxtMissing, `${robots.url} (status 200)`),
      googleAllowed
        ? passed(robotsTxtBlocksAll, "O Googlebot pode ler a página inicial.")
        : failed(robotsTxtBlocksAll, "Regra que bloqueia / para o Googlebot."),
    ];
  },
);
