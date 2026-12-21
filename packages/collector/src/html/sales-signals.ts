import type { SalesSignals } from "@raio-x-site/core";

import { collapseWhitespace } from "./text.js";

/** What the parser gathers from the page for this module, in page order and already capped. */
export interface SalesSource {
  /** The text a visitor reads: no scripts, styles, `<title>` or SVG. */
  readonly text: string;
  /** `<title>`, description and headings: where a business says what it does. */
  readonly headlines: readonly (string | null)[];
  readonly links: readonly { readonly href: string; readonly text: string }[];
  /** Text of the `<button>`s and submit inputs. */
  readonly buttons: readonly string[];
  readonly iframes: readonly string[];
  /** WhatsApp addresses found outside links, in a button's `onclick` for example. */
  readonly widgetLinks: readonly string[];
  /** A known floating widget, which builds its address in JavaScript. */
  readonly whatsappWidget: boolean;
  readonly testimonialBlock: boolean;
  readonly contactForm: boolean;
  readonly jsonLd: readonly string[];
}

const MAX_FOUND = 20;
const MAX_LABEL = 80;

/**
 * Every pattern below has bounded repetitions and no nested ones: the text comes from a website that
 * may be hostile, and a pattern that backtracks would hang the analysis.
 */

/**
 * A Brazilian phone as people write it: area code in parentheses, or a mobile or landline with a
 * separator, or 0800. Strict on purpose, so that CPF, CNPJ, CEP and years are not taken for one.
 */
const PHONES =
  /(?<![\d./-])(?:\(0?[1-9]\d\)\s{0,2}(?:9[\s.-]?)?\d{4}[\s.-]?\d{4}|[1-9][1-9][\s.-](?:9[\s.-]?\d{4}|[2-5]\d{3})[\s.-]\d{4}|0800[\s.-]?\d{3}[\s.-]?\d{4})(?![\d/])/g;

const STREET =
  /(?<!\p{L})(?:rua|avenida|av\.|alameda|rodovia|travessa|praça|estrada)\s[^,<>|]{2,60},\s{0,2}(?:n[º°o.]{1,2}\s{0,2})?\d{1,5}(?!\d)/iu;
const POSTAL_CODE = /(?<![\d.-])\d{5}-\d{3}(?![\d-])/;

const HOURS =
  /(?<!\d)\d{1,2}(?:h\d{0,2}|:\d{2}h?)\s{0,2}(?:às|as|até|a|-|–)\s{0,2}(?:as\s|às\s)?\d{1,2}(?:h|:\d{2})|horário de (?:atendimento|funcionamento)|aberto 24 horas/iu;

const TESTIMONIALS =
  /depoimento|avaliações de|(?:quem|clientes?|alunos?|pacientes?) (?:já )?(?:comprou|recomendam?|aprovam?|dizem|falam|contam)|o que (?:dizem|falam)/iu;

/** A label that asks the visitor to do something, by the verb it starts with. */
const ACTION =
  /^(?:eu )?(?:quero|compr[ae]|peça|pedir|encomend[ae]|agend(?:e|ar)|marcar|marque|reserv[ae]|solicit[ae]|(?:faça|fazer) (?!(?:o |seu )?login)|fal[ae]r?\s|entre em contato|cham[ae]|ligue|garant[ae]|assin[ae]|contrat[ae]|orçamento|orce|matricul|inscrev|cadastr|começ|experiment|test[ae]r?\s|adicionar ao carrinho|ver planos|ver preços)/iu;

/** Words of a business, each one weak by itself: two different ones are needed. */
const BUSINESS_WORDS: readonly (readonly [name: string, pattern: RegExp])[] = [
  ["orçamento", /orçamento/iu],
  ["encomenda", /encomend/iu],
  ["comprar", /(?<!\p{L})compr(?:ar|e|as)(?!\p{L})/iu],
  ["loja", /(?<!\p{L})lojas?(?!\p{L})/iu],
  ["produtos", /(?<!\p{L})produtos(?!\p{L})/iu],
  ["serviços", /(?<!\p{L})serviços(?!\p{L})/iu],
  ["conserto", /(?<!\p{L})consertos?(?!\p{L})/iu],
  ["cardápio", /cardápio/iu],
  ["agendamento", /(?<!\p{L})agend(?:e|ar|amento)(?!\p{L})/iu],
  ["reserva", /(?<!\p{L})reserv(?:as?|e|ar)(?!\p{L})/iu],
  ["promoção", /promoç(?:ão|ões)/iu],
  ["clientes", /(?<!\p{L})clientes(?!\p{L})/iu],
  ["entrega", /delivery|(?<!\p{L})entregas?(?!\p{L})/iu],
  ["matrícula", /matrículas?/iu],
  ["WhatsApp", /whatsapp/iu],
];
const PRICE = /R\$\s{0,2}\d/;

const MAP_HOSTS = /^(?:maps\.app\.goo\.gl|(?:www\.|ul\.)?waze\.com|(?:www\.)?openstreetmap\.org)$/;
const GOOGLE_HOST = /^(?:www\.|maps\.)?google\.(?:com|com\.br)$/;

const parseUrl = (href: string): URL | null => {
  try {
    // The base only gives protocol-relative addresses (`//wa.me/…`) a protocol.
    return new URL(href, "https://page.invalid/");
  } catch {
    // Not an address: it leads nowhere, for a browser as well.
    return null;
  }
};

const digitsOf = (text: string): string => text.replace(/\D/g, "");

/**
 * The number a WhatsApp link talks to, `""` when it hides it (`wa.me/message/…`, `wa.link/…`), or
 * `null` when it is not a contact link: `wa.me/?text=…` shares the page with the visitor's friends.
 */
const whatsappNumber = (url: URL): string | null => {
  const host = url.hostname.replace(/^www\./, "");
  if (host === "wa.link") return "";
  if (host === "wa.me") {
    const [, first = ""] = url.pathname.split("/");
    if (first === "message") return "";
    return digitsOf(first) === "" ? null : digitsOf(first);
  }
  if (["api.whatsapp.com", "web.whatsapp.com"].includes(host) || url.protocol === "whatsapp:") {
    const phone = digitsOf(url.searchParams.get("phone") ?? "");
    if (phone !== "") return phone;
    return url.pathname.startsWith("/message/") ? "" : null;
  }
  return null;
};

const isMap = (url: URL): boolean =>
  MAP_HOSTS.test(url.hostname) ||
  (url.hostname === "goo.gl" && url.pathname.startsWith("/maps")) ||
  (GOOGLE_HOST.test(url.hostname) &&
    (url.hostname.startsWith("maps.") || url.pathname.startsWith("/maps")));

interface StructuredData {
  readonly business: boolean;
  readonly address: boolean;
  readonly hours: boolean;
  readonly reviews: boolean;
}

const MAX_JSON_NODES = 2000;

/**
 * The properties of every object in the JSON-LD blocks. Walked with a queue and a limit: the nesting
 * is the site's choice. A broken block is skipped here, the SEO area is the one that reports it.
 */
const structuredProperties = (blocks: readonly string[]): ReadonlySet<string> => {
  const properties = new Set<string>();
  const queue: unknown[] = blocks.flatMap((raw): unknown[] => {
    try {
      return [JSON.parse(raw)];
    } catch {
      return [];
    }
  });
  for (let i = 0; i < queue.length && i < MAX_JSON_NODES; i += 1) {
    const node = queue[i];
    if (typeof node !== "object" || node === null) continue;
    for (const [name, value] of Object.entries(node)) {
      if (!Array.isArray(node) && value !== "" && value !== null) properties.add(name);
      if (queue.length < MAX_JSON_NODES) queue.push(value);
    }
  }
  return properties;
};

/** By what the data says, not by its type: schema.org has over a hundred kinds of local business. */
const readStructuredData = (blocks: readonly string[]): StructuredData => {
  const properties = structuredProperties(blocks);
  const hours = properties.has("openingHours") || properties.has("openingHoursSpecification");
  return {
    business: hours || properties.has("priceRange") || properties.has("offers"),
    address: properties.has("streetAddress") || properties.has("address"),
    hours,
    reviews: properties.has("review") || properties.has("aggregateRating"),
  };
};

const unique = (items: readonly string[]): string[] => [...new Set(items)].slice(0, MAX_FOUND);

/** What in the page helps a visitor to buy: how to get in touch, where it is, why to trust it. */
export const extractSalesSignals = (source: SalesSource): SalesSignals => {
  const text = collapseWhitespace(source.text);
  const data = readStructuredData(source.jsonLd);
  const links = source.links.flatMap(({ href }) => parseUrl(href) ?? []);
  const widgets = source.widgetLinks.flatMap((address) => parseUrl(address) ?? []);
  const whatsapp = [...links, ...widgets].flatMap((url) => whatsappNumber(url) ?? []);
  const labels = [...source.links.map((link) => link.text), ...source.buttons].map((label) =>
    collapseWhitespace(label).slice(0, MAX_LABEL),
  );
  const said = [...source.headlines.filter((line) => line !== null), ...labels].join("\n");
  const embedded = source.iframes.flatMap((src) => parseUrl(src) ?? []);
  return {
    whatsapp: whatsapp.length > 0 || source.whatsappWidget,
    clickablePhones: unique(
      [
        ...whatsapp,
        ...links.filter(({ protocol }) => protocol === "tel:").map((url) => digitsOf(url.pathname)),
      ].filter((digits) => digits !== ""),
    ),
    phoneLink: links.some(({ protocol }) => protocol === "tel:"),
    writtenPhones: unique([...text.matchAll(PHONES)].map(([phone]) => phone)),
    emailLink: links.some((url) => url.protocol === "mailto:" && url.pathname.includes("@")),
    contactForm: source.contactForm,
    callToAction: labels.find((label) => ACTION.test(label)) ?? null,
    address: data.address || STREET.test(text) || POSTAL_CODE.test(text),
    map: [...links, ...embedded].some(isMap),
    openingHours: data.hours || HOURS.test(text),
    testimonials: data.reviews || source.testimonialBlock || TESTIMONIALS.test(text),
    businessData: data.business,
    businessWords: [
      ...BUSINESS_WORDS.filter(([, pattern]) => pattern.test(said)).map(([name]) => name),
      ...(PRICE.test(text) ? ["preço"] : []),
    ],
  };
};
