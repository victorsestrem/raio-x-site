import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { botBlockedNote, isBotBlockedStatus } from "../links/shared.js";

export const sitemapMissing: Rule = {
  id: "seo/sitemap-missing",
  area: "seo",
  severity: "low",
  title: "Site sem sitemap.xml",
  passedTitle: "sitemap.xml encontrado",
  whyItMatters:
    "O sitemap é a lista de páginas que você quer no Google. Ajuda páginas novas ou pouco linkadas a serem encontradas mais rápido.",
  howToFix:
    "Gere um /sitemap.xml (o WordPress e os plugins de SEO geram sozinhos), cite-o no robots.txt com a linha Sitemap: e envie no Google Search Console.",
};

export const sitemapInvalid: Rule = {
  id: "seo/sitemap-invalid",
  area: "seo",
  severity: "medium",
  title: "sitemap.xml existe, mas não é um sitemap válido",
  passedTitle: "sitemap.xml válido",
  whyItMatters: "Um sitemap quebrado ou vazio é ignorado pelo Google: é como não ter sitemap.",
  howToFix:
    "O arquivo deve começar com <urlset> (ou <sitemapindex>) e ter um <loc> com o endereço completo de cada página.",
};

export const sitemapCheck = snapshotCheck(
  { id: "seo/sitemap", area: "seo", title: "sitemap.xml" },
  (snapshot) => {
    const sitemap = snapshot.sitemap;
    if (sitemap === null) return [notChecked(sitemapMissing, "Não foi possível baixar o sitemap.")];
    if (isBotBlockedStatus(sitemap.status))
      return [notChecked(sitemapMissing, `${sitemap.url}: ${botBlockedNote(1)}.`)];
    if (sitemap.status !== 200)
      return [failed(sitemapMissing, `${sitemap.url} respondeu ${String(sitemap.status)}`)];

    const found = passed(sitemapMissing, sitemap.url);
    if (sitemap.kind === "invalid")
      return [
        found,
        failed(sitemapInvalid, `${sitemap.url} não começa com <urlset> nem <sitemapindex>.`),
      ];
    if (sitemap.locations.length === 0)
      return [found, failed(sitemapInvalid, `${sitemap.url} não tem nenhum <loc>.`)];
    const what = sitemap.kind === "urlset" ? "página(s) listada(s)" : "sitemap(s) listado(s)";
    return [found, passed(sitemapInvalid, `${String(sitemap.locations.length)} ${what}.`)];
  },
);
