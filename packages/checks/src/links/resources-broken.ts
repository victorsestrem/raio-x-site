import { notChecked, snapshotCheck, verdict, type Rule } from "../define.js";
import {
  brokenEvidence,
  coverage,
  describeBroken,
  isBroken,
  LINKS_NOT_CHECKED,
  resultsOf,
} from "./shared.js";

export const resourcesBroken: Rule = {
  id: "links/resources-broken",
  area: "links",
  severity: "medium",
  title: "Imagens, scripts ou estilos que não carregam",
  passedTitle: "Imagens, scripts e estilos carregam",
  whyItMatters:
    "Imagem que não carrega vira um quadro vazio; script ou estilo que falta pode quebrar o menu, o formulário ou o visual da página inteira.",
  howToFix:
    "Suba de novo o arquivo que falta ou corrija o endereço dele no HTML. Se veio de um serviço externo que saiu do ar, troque por outro ou hospede o arquivo no próprio site.",
};

export const resourcesBrokenCheck = snapshotCheck(
  { id: "links/resources-broken", area: "links", title: "Recursos das páginas" },
  (snapshot) => {
    if (snapshot.links === null) return [notChecked(resourcesBroken, LINKS_NOT_CHECKED)];
    const broken = resultsOf(snapshot, "resource").filter(isBroken).map(describeBroken);
    return [
      verdict(
        resourcesBroken,
        broken,
        brokenEvidence(snapshot, "resource"),
        coverage(snapshot, "resource", "arquivos"),
      ),
    ];
  },
);
