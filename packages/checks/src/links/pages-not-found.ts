import { notChecked, pathOf, snapshotCheck, verdict, type Rule } from "../define.js";
import { botBlockedNote, isBotBlockedStatus, isBroken } from "./shared.js";

export const pagesNotFound: Rule = {
  id: "links/pages-not-found",
  area: "links",
  severity: "medium",
  title: "Páginas do site que dão erro (404 e afins)",
  passedTitle: "As páginas lidas abrem sem erro",
  whyItMatters:
    "Página listada no sitemap que não existe mais faz o Google perder tempo e mostra ao visitante uma página de erro.",
  howToFix:
    "Tire do sitemap as páginas que saíram do ar ou redirecione (301) cada uma para a página que a substitui.",
};

/**
 * Pages the collector read that answered an error. A page already reported as a broken internal
 * link is left out, so the same 404 does not count twice. A page that turned the robot away (401,
 * 403, 429, 999) is not an error: it is reported as not checked.
 */
export const pagesNotFoundCheck = snapshotCheck(
  { id: "links/pages-not-found", area: "links", title: "Páginas com erro" },
  (snapshot) => {
    if (snapshot.pages.length === 0) return [notChecked(pagesNotFound, "Nenhuma página foi lida.")];
    const brokenLinks = new Set(
      (snapshot.links?.results ?? [])
        .filter((r) => r.kind === "internal" && isBroken(r))
        .map((r) => r.url),
    );
    const inSitemap = new Set(snapshot.sitemap?.locations ?? []);
    const blocked = snapshot.pages.filter((page) => isBotBlockedStatus(page.status)).length;
    const note = blocked > 0 ? ` Fora da conta: ${botBlockedNote(blocked)}.` : "";
    const offenders = snapshot.pages
      .filter(
        (page) =>
          page.status >= 400 &&
          !isBotBlockedStatus(page.status) &&
          !brokenLinks.has(page.requestedUrl),
      )
      .map(
        (page) =>
          `${pathOf(page.requestedUrl)} (${String(page.status)}${inSitemap.has(page.requestedUrl) ? ", está no sitemap" : ""})`,
      );
    return [
      verdict(
        pagesNotFound,
        offenders,
        (list) => (note === "" ? list : `${list}.${note}`),
        `${String(snapshot.pages.length - blocked)} página(s) lida(s), todas abrem.${note}`,
      ),
    ];
  },
);
