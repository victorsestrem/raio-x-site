import { notChecked, pathOf, snapshotCheck, verdict, type Rule } from "../define.js";
import { isBroken } from "./shared.js";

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
 * link is left out, so the same 404 does not count twice.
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
    const offenders = snapshot.pages
      .filter((page) => page.status >= 400 && !brokenLinks.has(page.requestedUrl))
      .map(
        (page) =>
          `${pathOf(page.requestedUrl)} (${String(page.status)}${inSitemap.has(page.requestedUrl) ? ", está no sitemap" : ""})`,
      );
    return [
      verdict(
        pagesNotFound,
        offenders,
        (list) => list,
        `${String(snapshot.pages.length)} página(s) lida(s), todas abrem.`,
      ),
    ];
  },
);
