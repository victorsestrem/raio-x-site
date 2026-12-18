import type { Finding } from "@raio-x-site/core";

import { listOf, notChecked, snapshotCheck, verdict, type Rule } from "../define.js";
import { isHttps, NO_START_PAGE, parseSetCookies, type CookieFlags } from "./shared.js";

export const cookieSecure: Rule = {
  id: "security/cookie-secure",
  area: "security",
  severity: "medium",
  title: "Cookie sem a marca Secure",
  passedTitle: "Cookies com a marca Secure",
  whyItMatters:
    "Sem Secure, o navegador também manda o cookie em conexões sem criptografia, e um cookie de sessão pode ser copiado numa rede Wi-Fi pública.",
  howToFix:
    "Marque todo cookie com Secure (e use o site só em https). Em PHP: session.cookie_secure = 1; em frameworks, a opção secure do cookie.",
};

export const cookieFlags: Rule = {
  id: "security/cookie-flags",
  area: "security",
  severity: "low",
  title: "Cookie sem HttpOnly ou SameSite",
  passedTitle: "Cookies com HttpOnly e SameSite",
  whyItMatters:
    "HttpOnly impede que um script da página leia o cookie; SameSite impede que outro site o use para agir em nome da pessoa. Cookie de login sem os dois fica exposto.",
  howToFix:
    "Acrescente HttpOnly aos cookies que o JavaScript da página não precisa ler (sessão, login) e SameSite=Lax (ou Strict) a todos.",
};

const missing = (cookie: CookieFlags): string[] => [
  ...(cookie.httpOnly ? [] : ["sem HttpOnly"]),
  ...(cookie.sameSite === null ? ["sem SameSite"] : []),
];

/** Evidence names the cookie only. Its value is never read past `parseSetCookies`. */
export const cookiesCheck = snapshotCheck(
  { id: "security/cookies", area: "security", title: "Cookies" },
  (snapshot) => {
    if (snapshot.pages.length === 0) return [notChecked(cookieSecure, NO_START_PAGE)];
    const seen = new Map<string, { cookie: CookieFlags; https: boolean }>();
    for (const page of snapshot.pages) {
      for (const cookie of parseSetCookies(page.headers["set-cookie"])) {
        if (!seen.has(cookie.name)) seen.set(cookie.name, { cookie, https: isHttps(page.url) });
      }
    }
    if (seen.size === 0) {
      const none = "Nenhum cookie definido pelo servidor nas páginas lidas.";
      return [verdict(cookieSecure, [], () => "", none), verdict(cookieFlags, [], () => "", none)];
    }
    const cookies = [...seen.values()];
    const insecure = cookies.filter((c) => c.https && !c.cookie.secure).map((c) => c.cookie.name);
    const weak = cookies.flatMap(({ cookie }) => {
      const problems = missing(cookie);
      return problems.length > 0 ? [`${cookie.name} (${problems.join(", ")})`] : [];
    });
    const findings: Finding[] = [
      verdict(
        cookieSecure,
        insecure,
        (list) => `Sem Secure: ${list}`,
        `Todos com Secure: ${listOf(cookies.map((c) => c.cookie.name))}`,
      ),
      verdict(
        cookieFlags,
        weak,
        (list) => list,
        `Todos com HttpOnly e SameSite: ${listOf(cookies.map((c) => c.cookie.name))}`,
      ),
    ];
    return findings;
  },
);
