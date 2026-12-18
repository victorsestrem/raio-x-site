import { failed, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { firstPage, header, NO_START_PAGE } from "./shared.js";

export const serverVersion: Rule = {
  id: "security/server-version",
  area: "security",
  severity: "low",
  title: "O servidor conta qual software e versão usa",
  passedTitle: "O servidor não expõe a versão do software",
  whyItMatters:
    "Dizer a versão exata (ex.: Apache/2.4.29, PHP/7.2) facilita a vida de quem procura sites com falhas conhecidas daquela versão.",
  howToFix:
    "Esconda a versão: no Apache, ServerTokens Prod; no nginx, server_tokens off; no PHP, expose_php = Off. E mantenha o software atualizado.",
};

/** Headers that commonly carry a product name and version. */
const VERSION_HEADERS = ["server", "x-powered-by", "x-aspnet-version", "x-aspnetmvc-version"];
const HAS_VERSION = /\d+\.\d+/;

export const serverVersionCheck = snapshotCheck(
  { id: "security/server-version", area: "security", title: "Versão do servidor" },
  (snapshot) => {
    const page = firstPage(snapshot);
    if (page === null) return [notChecked(serverVersion, NO_START_PAGE)];
    const exposed = VERSION_HEADERS.flatMap((name) => {
      const value = header(page, name);
      return value !== null && HAS_VERSION.test(value) ? [`${name}: ${value}`] : [];
    });
    return [
      exposed.length > 0
        ? failed(serverVersion, exposed.join(" · "))
        : passed(serverVersion, "Nenhum cabeçalho com número de versão."),
    ];
  },
);
