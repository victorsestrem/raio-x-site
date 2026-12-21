import type { BrowserConsoleEntry } from "@raio-x-site/core";

import { browserVisits, skipped } from "../browser.js";
import {
  cleanEvidence,
  failed,
  pagesCount,
  passed,
  pathOf,
  snapshotCheck,
  type Rule,
} from "../define.js";

export const consoleErrors: Rule = {
  id: "frontend-errors/console-errors",
  area: "frontend-errors",
  severity: "medium",
  title: "A página mostra erros no console do navegador",
  passedTitle: "Nenhum erro no console do navegador",
  whyItMatters:
    "Erro de JavaScript costuma quebrar algo que a pessoa vê: um botão que não responde, um formulário que não envia, um carrinho que não abre. E quase sempre passa despercebido por quem cuida do site.",
  howToFix:
    "Abra o site no Chrome, aperte F12 e veja a aba Console: cada linha vermelha diz o arquivo e a linha do erro. Corrija ou remova o script com problema (plugin desatualizado é o caso mais comum).",
};

const SHOWN = 5;
const MAX_QUOTE = 200;
/**
 * Errors we cause ourselves, not the site: requests the SSRF gate refused, connections the browser
 * tried on its own, and the APIs the browser adapter removes or blocks.
 */
const OURS =
  /ERR_BLOCKED_BY_CLIENT|ERR_PROXY_CONNECTION_FAILED|RTCPeerConnection|RTCDataChannel|WebTransport|Service Worker registration blocked/;
/**
 * WebKit's complaint when the dead proxy refuses a `<link rel="preconnect">` (every site with Google
 * Fonts has one). Only its fixed beginning is matched: what follows "Error:" changes with the system
 * and its language, and a long address may be cut (`…`). Chromium says nothing, and neither engine
 * complains about `dns-prefetch` or `prefetch`. An exception thrown by a script never counts as this.
 * The console does not say who wrote a line, so a site that logs these exact words with
 * `console.error` is hidden too: accepted, because the alternative is blaming every site for ours.
 */
const REFUSED_PRECONNECT = /^Failed to preconnect to https?:\/\/\S+(?:\. Error: |…$)/;

const causedByUs = ({ kind, text }: BrowserConsoleEntry): boolean =>
  OURS.test(text) || (kind === "error" && REFUSED_PRECONNECT.test(text));

/**
 * The same mistake in the words of Chromium, so one error seen in both engines counts once. Only the
 * two most common messages that differ: any other pair is listed twice, which is harmless.
 */
const inOneWording = (text: string): string =>
  text
    .replace(/^Can't find variable: (\S+)$/, "$1 is not defined")
    .replace(/ is not a function\. \(In '.*$/, " is not a function");

export const consoleErrorsCheck = snapshotCheck(
  { id: "frontend-errors/console-errors", area: "frontend-errors", title: "Erros no console" },
  (snapshot) => {
    const found = browserVisits(snapshot, [
      "phone-portrait",
      "phone-landscape",
      "tablet-portrait",
      "tablet-landscape",
      "laptop",
      "desktop",
    ]);
    if ("skip" in found) return skipped(consoleErrors, found.skip);
    const errors = new Map<string, Set<string>>();
    for (const visit of found.visits) {
      for (const entry of visit.console) {
        if (entry.kind === "warning" || causedByUs(entry)) continue;
        const text = inOneWording(cleanEvidence(entry.text).replace(/\s+/g, " ")).slice(
          0,
          MAX_QUOTE,
        );
        const pages = errors.get(text) ?? new Set<string>();
        pages.add(pathOf(visit.pageUrl));
        errors.set(text, pages);
      }
    }
    const pages = new Set(found.visits.map((v) => v.pageUrl)).size;
    if (errors.size === 0) {
      return [
        passed(
          consoleErrors,
          `Nenhum erro no console em ${pagesCount(pages)}, nos tamanhos abertos.`,
        ),
      ];
    }
    const quoted = [...errors]
      .slice(0, SHOWN)
      .map(([text, where]) => `"${text}" (em ${[...where].join(", ")})`)
      .join(" · ");
    const rest = errors.size > SHOWN ? ` e mais ${String(errors.size - SHOWN)}` : "";
    return [
      failed(consoleErrors, `${String(errors.size)} erro(s) diferente(s): ${quoted}${rest}.`),
    ];
  },
);
