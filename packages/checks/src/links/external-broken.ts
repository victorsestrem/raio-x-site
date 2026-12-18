import { notChecked, snapshotCheck, verdict, type Rule } from "../define.js";
import {
  brokenEvidence,
  coverage,
  describeBroken,
  isBroken,
  LINKS_NOT_CHECKED,
  resultsOf,
} from "./shared.js";

export const externalBroken: Rule = {
  id: "links/external-broken",
  area: "links",
  severity: "medium",
  title: "Links para outros sites que não abrem mais",
  passedTitle: "Nenhum link externo quebrado",
  whyItMatters:
    "Link para parceiro, rede social ou documento que sumiu passa a impressão de site abandonado e frustra quem clicou.",
  howToFix:
    "Atualize cada link apontado para o endereço novo do outro site ou remova o link. Confira de tempos em tempos: sites de fora mudam sem avisar.",
};

export const externalBrokenCheck = snapshotCheck(
  { id: "links/external-broken", area: "links", title: "Links externos" },
  (snapshot) => {
    if (snapshot.links === null) return [notChecked(externalBroken, LINKS_NOT_CHECKED)];
    const broken = resultsOf(snapshot, "external").filter(isBroken).map(describeBroken);
    return [
      verdict(
        externalBroken,
        broken,
        brokenEvidence(snapshot, "external"),
        coverage(snapshot, "external", "links externos"),
      ),
    ];
  },
);
