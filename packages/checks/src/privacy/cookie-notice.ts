import type { BrowserVisitSnapshot, CookieNotice, Finding, NoticeButton } from "@raio-x-site/core";

import { ALL_SIZES, browserVisits, skipped, where } from "../browser.js";
import { failed, listOf, notChecked, passed, snapshotCheck, type Rule } from "../define.js";
import { anpd, GOOD_NOTICE } from "./anpd.js";

export const cookieNotice: Rule = {
  id: "privacy/cookie-notice",
  area: "privacy",
  severity: "info",
  title: "Aviso de cookies",
  passedTitle: "Aviso de cookies presente",
  whyItMatters: `O aviso não é obrigatório: é uma boa prática para quem usa cookie que depende de aceite. ${anpd(GOOD_NOTICE)}`,
  howToFix:
    "Use um aviso quando o site tiver cookie de anúncio ou de medição. Sem esse tipo de cookie, ele é dispensável.",
};

/** Nothing wrong with having none: the notice is not mandatory. */
const noNotice: Rule = {
  ...cookieNotice,
  passedTitle: "Nenhum aviso de cookies visto (ele não é obrigatório)",
};

export const noticeReject: Rule = {
  id: "privacy/notice-reject",
  area: "privacy",
  severity: "medium",
  title: "Aviso de cookies sem opção de rejeitar à vista",
  passedTitle: "Aviso de cookies com opção de rejeitar",
  whyItMatters: `É boa prática da ANPD que a pessoa consiga recusar com a mesma facilidade com que aceita, já na primeira tela do aviso. “Continuar navegando” não vale como aceite. ${anpd(GOOD_NOTICE)}`,
  howToFix:
    "Ponha um botão “Rejeitar” ao lado do “Aceitar”, na primeira tela do aviso, sem obrigar a abrir as preferências.",
};

export const noticeProminence: Rule = {
  id: "privacy/notice-prominence",
  area: "privacy",
  severity: "medium",
  title: "Rejeitar cookies chama menos atenção que aceitar",
  passedTitle: "Aceitar e rejeitar com destaque parecido",
  whyItMatters: `É boa prática da ANPD que os botões de aceitar e rejeitar tenham o mesmo destaque, para a escolha ser livre. ${anpd(GOOD_NOTICE)}`,
  howToFix: "Use para “Rejeitar” um botão do mesmo tipo, tamanho e letra do “Aceitar”.",
};

export const noticePreTicked: Rule = {
  id: "privacy/notice-pre-ticked",
  area: "privacy",
  severity: "medium",
  title: "Aviso de cookies com opção já marcada",
  passedTitle: "Nenhuma opção já marcada à vista no aviso de cookies",
  whyItMatters: `É boa prática da ANPD que a pessoa marque o que aceita. Caixa que já vem marcada não mostra uma escolha dela. ${anpd(GOOD_NOTICE)}`,
  howToFix: "Deixe desmarcadas todas as categorias que não são necessárias para o site funcionar.",
};

/**
 * Hosts of the consent tools common in Brazil. Their script loaded and no notice was seen: it may
 * only show in some places, or in a way we do not recognize, so "no notice" would be a guess.
 */
const CONSENT_HOSTS = [
  "cookielaw.org",
  "cookiebot.com",
  "goadopt.io",
  "privacytools.com.br",
  "cookieyes.com",
  "iubenda.com",
  "didomi.io",
  "usercentrics.eu",
  "osano.com",
];

const loadsConsentTool = ({ requests }: BrowserVisitSnapshot): boolean =>
  requests.some(({ url, resourceType }) => {
    if (resourceType !== "script" || !URL.canParse(url)) return false;
    const { hostname } = new URL(url);
    return CONSENT_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
  });

type SeenNotice = Extract<CookieNotice, { kind: "seen" }>;

interface NoticeIn {
  readonly visit: BrowserVisitSnapshot;
  readonly notice: SeenNotice;
}

/** A refusal this much shorter, or with letters this much smaller, does not stand out alike. */
const MIN_HEIGHT_RATIO = 0.75;
const MIN_FONT_RATIO = 0.85;

/** Why the refusal stands out less, in words anyone can check on the screen; `null` when alike. */
export const lessProminent = (accept: NoticeButton, reject: NoticeButton): string | null => {
  const pair = (a: string, r: string) => `“${accept.label}” ${a} e “${reject.label}” ${r}`;
  const px = (n: number) => `${String(n)} px`;
  if (accept.looksLikeButton && !reject.looksLikeButton)
    return pair("é um botão", "é só um texto, sem fundo nem borda");
  if (reject.height < accept.height * MIN_HEIGHT_RATIO)
    return pair(`tem ${px(accept.height)} de altura`, `tem ${px(reject.height)}`);
  if (reject.fontSizePx < accept.fontSizePx * MIN_FONT_RATIO)
    return pair(`tem letra de ${px(accept.fontSizePx)}`, `tem letra de ${px(reject.fontSizePx)}`);
  return null;
};

/** The first notice with the problem is the evidence: the same notice repeats in every size. */
const firstProblem = (
  notices: readonly NoticeIn[],
  problemOf: (notice: SeenNotice) => string | null,
): string | null => {
  for (const { visit, notice } of notices) {
    const problem = problemOf(notice);
    if (problem !== null) return `${where(visit)}: ${problem}.`;
  }
  return null;
};

const missingReject = ({ accept, reject, close, necessaryOnly }: SeenNotice): string | null => {
  if (reject !== null || necessaryOnly) return null;
  if (accept === null) return "o aviso não tem botão de aceitar nem de rejeitar";
  return close
    ? "o aviso oferece aceitar e fechar, mas nenhuma opção de rejeitar"
    : `o aviso tem “${accept.label}” e nenhuma opção de rejeitar na primeira tela`;
};

const quoted = (labels: readonly string[]): string => listOf(labels.map((l) => `“${l}”`));

/** Why nobody can say that a refusal is missing: a button we do not understand may be one. */
const unsureOfReject = ({
  tool,
  accept,
  reject,
  close,
  others,
  necessaryOnly,
  unmarkedReject,
}: SeenNotice) => {
  if (reject !== null || necessaryOnly) return null;
  if (unmarkedReject !== null)
    return `“${unmarkedReject}” está escrito no aviso, mas sem sinal de que dá para clicar: não deu para saber se é a opção de rejeitar`;
  if (accept !== null)
    return others.length === 0
      ? null
      : `o aviso tem “${accept.label}” e botões que não reconhecemos: ${quoted(others)}`;
  if (others.length > 0)
    return `há um aviso, mas não reconhecemos os botões dele: ${quoted(others)}`;
  if (close) return "há um aviso que só mostra como fechar, sem dizer o que isso escolhe";
  return tool === null ? null : "há um aviso, mas não reconhecemos os botões dele";
};

const rejectFinding = (notices: readonly NoticeIn[]): Finding => {
  const missing = firstProblem(notices, (notice) =>
    unsureOfReject(notice) === null ? missingReject(notice) : null,
  );
  if (missing !== null) return failed(noticeReject, missing);
  const unsure = firstProblem(notices, unsureOfReject);
  if (unsure !== null) return notChecked(noticeReject, unsure);
  return passed(
    noticeReject,
    notices.some(({ notice }) => notice.reject !== null)
      ? "O aviso mostra a opção de rejeitar na primeira tela."
      : "O aviso diz que só usa cookies necessários: não há o que rejeitar.",
  );
};

const judge = (notices: readonly NoticeIn[]): Finding[] => {
  const finding = (rule: Rule, problem: string | null, fine: string): Finding =>
    problem === null ? passed(rule, fine) : failed(rule, problem);
  const withBoth = notices.some(({ notice }) => notice.accept !== null && notice.reject !== null);
  return [
    rejectFinding(notices),
    ...(withBoth
      ? [
          finding(
            noticeProminence,
            firstProblem(notices, ({ accept, reject }) =>
              accept !== null && reject !== null ? lessProminent(accept, reject) : null,
            ),
            "Mesmo tipo de botão, com altura e letra parecidas. As cores não são julgadas.",
          ),
        ]
      : []),
    finding(
      noticePreTicked,
      firstProblem(notices, ({ preTicked }) =>
        preTicked.length > 0 ? `já vem marcado: ${listOf(preTicked)}` : null,
      ),
      "Conferido na primeira tela do aviso, sem abrir as preferências.",
    ),
  ];
};

/**
 * The cookie notice as it shows on the first screen. Its absence is never a problem, and a notice we
 * cannot read is "not checked", never "missing".
 */
export const cookieNoticeCheck = snapshotCheck(
  { id: "privacy/cookie-notice", area: "privacy", title: "Aviso de cookies" },
  (snapshot) => {
    const found = browserVisits(snapshot, ALL_SIZES);
    if ("skip" in found) return skipped(cookieNotice, found.skip);
    const { visits } = found;
    const notices = visits.flatMap((visit): NoticeIn[] =>
      visit.cookieNotice?.kind === "seen" ? [{ visit, notice: visit.cookieNotice }] : [],
    );
    const [first] = notices;
    if (first !== undefined) {
      const { tool } = first.notice;
      return [
        passed(cookieNotice, tool === null ? "Reconhecido pelo texto." : `Ferramenta: ${tool}.`),
        ...judge(notices),
      ];
    }
    if (
      visits.some(
        ({ cookieNotice }) =>
          cookieNotice?.kind === "unreadable" && cookieNotice.where === "no-buttons",
      )
    )
      return [
        notChecked(
          cookieNotice,
          "Algo fixo na tela fala de cookies, mas sem botão que dê para reconhecer: não deu para ler o aviso.",
        ),
      ];
    if (visits.some((visit) => visit.cookieNotice?.kind === "unreadable"))
      return [
        notChecked(
          cookieNotice,
          "Parece haver um aviso de cookies numa área da página que não dá para ler de fora.",
        ),
      ];
    if (visits.some(loadsConsentTool))
      return [
        notChecked(
          cookieNotice,
          "A página carrega uma ferramenta de aviso de cookies, mas o aviso não foi reconhecido.",
        ),
      ];
    if (visits.some((visit) => visit.cookieNotice === null))
      return [
        notChecked(cookieNotice, "Não foi possível procurar o aviso de cookies nesta página."),
      ];
    return [passed(noNotice, "Nada parecido com um aviso apareceu ao abrir a página.")];
  },
);
