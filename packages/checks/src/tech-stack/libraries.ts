import { snapshotCheck, type Rule } from "../define.js";
import {
  detectAll,
  gatherEvidence,
  informationFinding,
  NO_PAGE_TO_READ,
  type Evidence,
  type Fingerprint,
} from "./detect.js";

export const libraries: Rule = {
  id: "tech-stack/libraries",
  area: "tech-stack",
  severity: "info",
  title: "Nenhuma biblioteca conhecida identificada",
  passedTitle: "Bibliotecas",
  whyItMatters:
    "Bibliotecas antigas (jQuery, Bootstrap…) são uma das portas de entrada mais comuns de falhas em sites. Saber quais e em que versão é o primeiro passo para mantê-las em dia.",
  howToFix:
    "Atualize cada biblioteca para a versão mais nova que o site aceitar e remova as que não usa. Em WordPress, atualizar o núcleo, o tema e os plugins costuma resolver.",
};

const VERSION = String.raw`(\d+\.\d+(?:\.\d+)?)`;

/**
 * The version the file itself carries, in its name (`jquery-3.6.0.min.js`) or its folder
 * (`/jquery/3.6.0/`, `/bootstrap@5.3.2/`). `null` when the address does not say: we never guess.
 */
export const versionInPath = (url: string, name: string): string | null => {
  const { pathname } = new URL(url);
  const file = pathname.split("/").at(-1) ?? "";
  const inFile = new RegExp(`${name}[.-]v?${VERSION}`, "i").exec(file)?.[1];
  const inFolder = new RegExp(`/${name}[@/]v?${VERSION}(?:/|$)`, "i").exec(pathname)?.[1];
  return inFile ?? inFolder ?? null;
};

/**
 * The version in the query string (`?ver=3.7.1`). A hint only: WordPress puts the version of the
 * theme, or a number that only busts the cache, in the same parameter.
 */
export const versionInQuery = (url: string): string | null => {
  const { searchParams } = new URL(url);
  const value = searchParams.get("ver") ?? searchParams.get("v") ?? "";
  return new RegExp(`^${VERSION}$`).exec(value)?.[1] ?? null;
};

/** A library recognised by the file name of a script or stylesheet. */
const library = (name: string, slug: string, file: RegExp): Fingerprint => ({
  name,
  detect: (evidence: Evidence) => {
    const files = evidence.urls.filter((u) =>
      file.test(new URL(u).pathname.split("/").at(-1) ?? ""),
    );
    const url = files.find((u) => versionInPath(u, slug) !== null) ?? files[0];
    if (url === undefined) return null;
    const inPath = versionInPath(url, slug);
    return {
      proof: `arquivo ${url}`,
      version: inPath ?? versionInQuery(url),
      ...(inPath === null ? { versionFromQuery: true } : {}),
    };
  },
});

export const LIBRARY_FINGERPRINTS: readonly Fingerprint[] = [
  library("jQuery", "jquery", /^jquery([.-]\d[\w.]*)?(\.slim)?(\.min)?\.js$/i),
  library("jQuery UI", "jquery-ui", /^jquery-ui([.-]\d[\w.]*)?(\.min)?\.(js|css)$/i),
  library("Bootstrap", "bootstrap", /^bootstrap([.-]\d[\w.]*)?(\.bundle)?(\.min)?\.(js|css)$/i),
  library("Font Awesome", "font-awesome", /^(font-?awesome|all)(\.min)?\.css$/i),
  library("Vue", "vue", /^vue(\.global|\.runtime)?(\.prod)?(\.min)?\.js$/i),
  library("React", "react", /^react(-dom)?\.production\.min\.js$/i),
  library("Lodash", "lodash", /^lodash(\.min)?\.js$/i),
  library("Moment.js", "moment", /^moment(-with-locales)?(\.min)?\.js$/i),
];

export const librariesCheck = snapshotCheck(
  { id: "tech-stack/libraries", area: "tech-stack", title: "Bibliotecas" },
  (snapshot) => {
    if (snapshot.pages.length === 0) return [NO_PAGE_TO_READ(libraries)];
    return [
      informationFinding(
        libraries,
        detectAll(LIBRARY_FINGERPRINTS, gatherEvidence(snapshot)),
        "Nenhum arquivo de biblioteca conhecida (jQuery, Bootstrap…) nas páginas lidas.",
      ),
    ];
  },
);
