/**
 * The source every privacy finding cites, with the pages read for this project (see the table of
 * facts in docs/PLANO-FASE-2.md). The tone is fixed: what the guide advises, never a verdict on the
 * law, which is for a lawyer to give.
 */
const GUIDE = "Guia Orientativo “Cookies e proteção de dados pessoais”, ANPD, v1.0, out/2022";

export const anpd = (pages: string): string => `Fonte: ${GUIDE}, ${pages}.`;

/** A cookie that needs consent stays off until the person accepts it. */
export const OFF_BY_DEFAULT = "p. 22, 31 e 36";
/** What a good notice looks like: a visible refusal, same prominence, nothing ticked beforehand. */
export const GOOD_NOTICE = "p. 19, 22, 30 e 33";
