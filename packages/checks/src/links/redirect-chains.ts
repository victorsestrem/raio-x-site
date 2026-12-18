import { notChecked, pathOf, snapshotCheck, verdict, type Rule } from "../define.js";

/** More hops than this is a chain worth flattening. */
export const MAX_REDIRECT_HOPS = 2;

export const redirectChains: Rule = {
  id: "links/redirect-chains",
  area: "links",
  severity: "low",
  title: `Redirecionamentos em cadeia (mais de ${String(MAX_REDIRECT_HOPS)} saltos)`,
  passedTitle: "Sem redirecionamentos em cadeia",
  whyItMatters:
    "Cada salto de redirecionamento atrasa a abertura da página, principalmente no celular, e o Google pode desistir de seguir cadeias longas.",
  howToFix:
    "Aponte o link (e o redirecionamento antigo) direto para o endereço final, num salto só.",
};

export const redirectChainsCheck = snapshotCheck(
  { id: "links/redirect-chains", area: "links", title: "Redirecionamentos em cadeia" },
  (snapshot) => {
    if (snapshot.pages.length === 0)
      return [notChecked(redirectChains, "Nenhuma página foi lida.")];
    const chains = new Map<string, number>();
    for (const page of snapshot.pages) chains.set(page.requestedUrl, page.redirects.length);
    for (const result of snapshot.links?.results ?? []) {
      if (result.kind === "internal") chains.set(result.url, result.redirects);
    }
    const long = [...chains]
      .filter(([, hops]) => hops > MAX_REDIRECT_HOPS)
      .map(([url, hops]) => `${pathOf(url)} (${String(hops)} saltos)`);
    return [
      verdict(
        redirectChains,
        long,
        (list) => list,
        `Nenhum endereço do site com mais de ${String(MAX_REDIRECT_HOPS)} saltos.`,
      ),
    ];
  },
);
