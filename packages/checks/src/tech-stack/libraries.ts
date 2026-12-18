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
 * The version an asset URL declares, in the three usual places: the file name
 * (`jquery-3.6.0.min.js`), a folder (`/jquery/3.6.0/`, `/bootstrap@5.3.2/`) or a query string
 * (`?ver=3.7.1`, WordPress). `null` when the URL does not say: we never guess.
 */
export const versionInUrl = (url: string, name: string): string | null => {
  const parsed = new URL(url);
  const file = parsed.pathname.split("/").at(-1) ?? "";
  const inFile = new RegExp(`${name}[.-]v?${VERSION}`, "i").exec(file)?.[1];
  const inFolder = new RegExp(`/${name}[@/]v?${VERSION}(?:/|$)`, "i").exec(parsed.pathname)?.[1];
  const inQuery = new RegExp(`^${VERSION}$`).exec(
    parsed.searchParams.get("ver") ?? parsed.searchParams.get("v") ?? "",
  )?.[1];
  return inFile ?? inFolder ?? inQuery ?? null;
};

/** A library recognised by the file name of a script or stylesheet. */
const library = (name: string, slug: string, file: RegExp): Fingerprint => ({
  name,
  detect: (evidence: Evidence) => {
    const url = evidence.urls.find((u) => file.test(new URL(u).pathname.split("/").at(-1) ?? ""));
    return url === undefined ? null : { proof: `arquivo ${url}`, version: versionInUrl(url, slug) };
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
