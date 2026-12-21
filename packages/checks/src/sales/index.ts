import type { Check, Finding, PageDocument, SalesSignals } from "@raio-x-site/core";

import {
  BUILT_BY_SCRIPT,
  failed,
  htmlPages,
  isScriptShell,
  listOf,
  NO_HTML_PAGE,
  notChecked,
  pagesCount,
  passed,
  snapshotCheck,
  verdict,
  type Rule,
} from "../define.js";
import {
  address,
  callToAction,
  contactChannel,
  contactForm,
  notABusiness,
  openingHours,
  phoneNotClickable,
  testimonials,
  whatsappLink,
} from "./rules.js";

/** Forms that live on another site, inside an iframe. */
const FORM_HOSTS = /^(?:docs\.google\.com|forms\.gle|(?:[\w-]+\.)?(?:typeform|jotform)\.com)$/;

const hasContactForm = ({ sales, resources }: PageDocument): boolean =>
  sales.contactForm ||
  resources.some(({ kind, url }) => kind === "iframe" && FORM_HOSTS.test(new URL(url).hostname));

/**
 * One strong sign, or two weak ones: "clientes" alone is in many a blog. The bar is high on
 * purpose, since a personal site graded for not having opening hours would be simply wrong.
 */
const isBusiness = (signals: readonly SalesSignals[]): boolean => {
  if (signals.some((s) => s.businessData || s.whatsapp || s.phoneLink || s.map)) return true;
  const weak = new Set(signals.flatMap((s) => s.businessWords));
  if (signals.some((s) => s.writtenPhones.length > 0)) weak.add("telefone");
  return weak.size >= 2;
};

/** The same number is written with or without the country and area codes: the end identifies it. */
const lineOf = (phone: string): string => phone.replace(/\D/g, "").slice(-8);

const evaluate = (documents: readonly PageDocument[]): Finding[] => {
  const signals = documents.map(({ sales }) => sales);
  const looked = `no HTML de ${pagesCount(documents.length)}`;
  const present = (rule: Rule, found: boolean): Finding =>
    found ? passed(rule, `Encontrado ${looked}.`) : failed(rule, `Não encontrado ${looked}.`);

  const written = [...new Set(signals.flatMap((s) => s.writtenPhones))];
  const clickable = new Set(signals.flatMap((s) => s.clickablePhones.map(lineOf)));
  const whatsapp = signals.some((s) => s.whatsapp);
  const form = documents.some(hasContactForm);
  const channels = [
    ...(whatsapp ? ["WhatsApp"] : []),
    ...(written.length > 0 || signals.some((s) => s.phoneLink) ? ["telefone"] : []),
    ...(signals.some((s) => s.emailLink) ? ["e-mail"] : []),
    ...(form ? ["formulário"] : []),
  ];
  const action = signals.find((s) => s.callToAction !== null)?.callToAction;
  const located = signals.some((s) => s.address || s.map);

  return [
    // Without any channel, "no WhatsApp" and "no form" would charge twice for the same absence.
    ...(channels.length === 0
      ? [failed(contactChannel, `Sem WhatsApp, telefone, e-mail ou formulário ${looked}.`)]
      : [
          passed(contactChannel, `${listOf(channels)}.`),
          present(whatsappLink, whatsapp),
          present(contactForm, form),
        ]),
    ...(channels.includes("telefone")
      ? [
          verdict(
            phoneNotClickable,
            written.filter((phone) => !clickable.has(lineOf(phone))),
            (list) => `Sem link: ${list}.`,
            "Todo telefone escrito tem link.",
          ),
        ]
      : []),
    // A link that opens WhatsApp asks for an action, whatever its text says.
    action !== undefined && action !== null
      ? passed(callToAction, `“${action}”.`)
      : present(callToAction, whatsapp),
    present(address, located),
    // Hours only matter for a place someone can go to.
    ...(located
      ? [
          present(
            openingHours,
            signals.some((s) => s.openingHours),
          ),
        ]
      : []),
    present(
      testimonials,
      signals.some((s) => s.testimonials),
    ),
  ];
};

/** What helps a visitor to become a customer, from the HTML alone. */
export const salesCheck = snapshotCheck(
  { id: "sales/contact-channel", area: "sales", title: "O que ajuda a vender" },
  (snapshot) => {
    const documents = htmlPages(snapshot).map(({ document }) => document);
    if (documents.length === 0) return [notChecked(contactChannel, NO_HTML_PAGE)];
    if (documents.every(isScriptShell)) return [notChecked(contactChannel, BUILT_BY_SCRIPT)];
    if (!isBusiness(documents.map(({ sales }) => sales)))
      return [
        passed(
          notABusiness,
          "Sem telefone, WhatsApp, mapa, preço ou palavras de venda nas páginas lidas.",
        ),
      ];
    return evaluate(documents);
  },
);

export const SALES_CHECKS: readonly Check[] = [salesCheck];
