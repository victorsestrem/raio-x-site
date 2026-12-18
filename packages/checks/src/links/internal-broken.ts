import { notChecked, snapshotCheck, verdict, type Rule } from "../define.js";
import {
  brokenEvidence,
  coverage,
  describeBroken,
  isBroken,
  LINKS_NOT_CHECKED,
  resultsOf,
} from "./shared.js";

export const internalBroken: Rule = {
  id: "links/internal-broken",
  area: "links",
  severity: "high",
  title: "Links quebrados dentro do próprio site",
  passedTitle: "Nenhum link interno quebrado",
  whyItMatters:
    "Quem clica e cai numa página de erro desiste, e o Google entende que o site está mal cuidado. Link interno quebrado também desperdiça a relevância que a página passaria adiante.",
  howToFix:
    "Corrija o endereço de cada link apontado ou, se a página saiu do ar de vez, crie um redirecionamento 301 do endereço antigo para a página que a substitui.",
};

export const internalBrokenCheck = snapshotCheck(
  { id: "links/internal-broken", area: "links", title: "Links internos" },
  (snapshot) => {
    if (snapshot.links === null) return [notChecked(internalBroken, LINKS_NOT_CHECKED)];
    const broken = resultsOf(snapshot, "internal").filter(isBroken).map(describeBroken);
    return [
      verdict(
        internalBroken,
        broken,
        brokenEvidence(snapshot, "internal"),
        coverage(snapshot, "internal", "links internos"),
      ),
    ];
  },
);
