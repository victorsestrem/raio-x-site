import type { SitemapSnapshot } from "@raio-x-site/core";
import { Parser } from "htmlparser2";

import { collapseWhitespace } from "./text.js";

const MAX_LOCATIONS = 5000;

/** Reads the root element and every `<loc>` of a sitemap (urlset or sitemapindex). */
export const parseSitemap = (xml: string): Pick<SitemapSnapshot, "kind" | "locations"> => {
  // Object fields, not `let`s: TypeScript does not see assignments made inside the callbacks.
  const seen: { root: string | null } = { root: null };
  let inLoc = false;
  let current = "";
  const locations: string[] = [];

  const parser = new Parser(
    {
      onopentag(name) {
        const local = name.replace(/^.*:/, "");
        seen.root ??= local;
        if (local === "loc") {
          inLoc = true;
          current = "";
        }
      },
      ontext(text) {
        if (inLoc) current += text;
      },
      onclosetag(name) {
        if (name.replace(/^.*:/, "") === "loc" && inLoc) {
          inLoc = false;
          const loc = collapseWhitespace(current);
          if (loc !== "" && locations.length < MAX_LOCATIONS) locations.push(loc);
        }
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  parser.write(xml);
  parser.end();

  const { root } = seen;
  const kind = root === "urlset" || root === "sitemapindex" ? root : "invalid";
  return { kind, locations: kind === "invalid" ? [] : locations };
};
