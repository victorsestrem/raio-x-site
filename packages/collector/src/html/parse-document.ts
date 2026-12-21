import type {
  FormSnapshot,
  HeadingSnapshot,
  LinkText,
  PageDocument,
  ResourceKind,
  ResourceRef,
} from "@raio-x-site/core";
import { Parser } from "htmlparser2";

import { extractSalesSignals } from "./sales-signals.js";
import { collapseWhitespace } from "./text.js";

const MAX_LINKS = 1000;
const MAX_RESOURCES = 500;
const MAX_FORMS = 50;
const MAX_DUPLICATE_IDS = 50;
/** `<!--[if IE]>` and `<![endif]-->`: old Internet Explorer switches, not notes left by someone. */
const CONDITIONAL_COMMENT = /^\s*(\[if\b|<!\[endif\]|\[endif\])/i;
const MAX_PRIVACY_LINKS = 10;
const MAX_LINK_TEXT = 100;
const PRIVACY = /privaci|privacy|cookie|lgpd|dados pessoais|prote[cç][aã]o de dados/i;
const HEADING = /^h([1-6])$/;
const MAX_TEXT = 200_000;
const MAX_BUTTONS = 200;
/** Elements whose content nobody reads on the page. */
const UNREAD = new Set(["script", "style", "noscript", "template", "title", "textarea", "select"]);
/** A WhatsApp address inside an attribute, such as `onclick="window.open('https://wa.me/55…')"`. */
const WHATSAPP_ADDRESS =
  /(?<![\w.-])(?:(?:wa\.me|wa\.link|(?:api|web)\.whatsapp\.com)\/|whatsapp:\/\/)[^\s"'`<>()\\]{1,300}/i;
const MAX_WIDGET_LINKS = 20;
/** Join.chat, the most common WhatsApp button for WordPress, builds its link in JavaScript. */
const WHATSAPP_WIDGET = /(?:^|\s)joinchat/i;
const TESTIMONIAL_CLASS = /testimonial|depoimento/i;
/** `<input>` types a person writes a message with. */
const WRITTEN_INPUT = new Set(["", "text", "email", "tel", "number"]);

type Attributes = Readonly<Record<string, string>>;

interface RawForm {
  readonly action: string;
  readonly method: string;
  readonly search: boolean;
  fields: number;
  message: boolean;
  password: boolean;
}

/** One field is a newsletter or a search box; a password is a sign-in. */
const isContactForm = ({ search, password, message, fields }: RawForm): boolean =>
  !search && !password && (message || fields >= 2);

const relTokens = (attributes: Attributes): string[] =>
  (attributes["rel"] ?? "").toLowerCase().split(/\s+/).filter(Boolean);

/**
 * Extracts what the checks need from an HTML page in one streaming pass (htmlparser2: no DOM tree,
 * low CPU, runs on Workers and Node.js). `pageUrl` is the final URL, used to resolve links; a
 * `<base href>` overrides it, as in a browser.
 */
export const parseDocument = (html: string, pageUrl: string): PageDocument => {
  let lang: string | null = null;
  let title: string | null = null;
  let titleCount = 0;
  let metaDescription: string | null = null;
  let metaRobots: string | null = null;
  let canonical: string | null = null;
  let baseHref: string | null = null;
  const headings: HeadingSnapshot[] = [];
  const rawLinks: { href: string; text: string }[] = [];
  const icons: string[] = [];
  const openGraph: Record<string, string> = {};
  const twitter: Record<string, string> = {};
  const jsonLd: string[] = [];
  let generator: string | null = null;
  const rawForms: RawForm[] = [];
  const rawResources: { kind: ResourceKind; href: string }[] = [];
  const addResource = (kind: ResourceKind, href: string | undefined): void => {
    if (href !== undefined && rawResources.length < MAX_RESOURCES) {
      rawResources.push({ kind, href: href.trim() });
    }
  };

  const buttons: { text: string }[] = [];
  let visibleText = "";
  let unread = 0;
  let form: RawForm | null = null;
  let button: { text: string } | null = null;
  let whatsappWidget = false;
  const widgetLinks: string[] = [];
  let testimonialBlock = false;

  const idCounts = new Map<string, number>();
  let commentCount = 0;

  let svgDepth = 0;
  let titleText: string | null = null;
  let heading: { level: HeadingSnapshot["level"]; text: string } | null = null;
  let script: string | null = null;
  let link: { href: string; text: string } | null = null;

  const onMeta = (attributes: Attributes): void => {
    const name = (attributes["name"] ?? attributes["property"] ?? "").toLowerCase();
    const content = attributes["content"];
    if (content === undefined || name === "") return;
    if (name === "description") metaDescription ??= collapseWhitespace(content);
    else if (name === "robots") metaRobots ??= content.toLowerCase().trim();
    else if (name.startsWith("og:")) openGraph[name] ??= content.trim();
    else if (name.startsWith("twitter:")) twitter[name] ??= content.trim();
    else if (name === "generator") generator ??= collapseWhitespace(content);
  };

  const addButton = (text: string): { text: string } | null => {
    if (buttons.length >= MAX_BUTTONS) return null;
    const added = { text };
    buttons.push(added);
    return added;
  };

  const onInput = (attributes: Attributes): void => {
    const type = (attributes["type"] ?? "").toLowerCase().trim();
    if (type === "submit" || type === "button") addButton(attributes["value"] ?? "");
    if (form === null) return;
    if (type === "password") form.password = true;
    if (WRITTEN_INPUT.has(type)) form.fields += 1;
  };

  /** Buttons that are not links: an `onclick`, or a widget that a script turns into a button. */
  const onWidget = (name: string, attributes: Attributes): void => {
    const classes = attributes["class"] ?? "";
    testimonialBlock ||= TESTIMONIAL_CLASS.test(classes);
    whatsappWidget ||= WHATSAPP_WIDGET.test(classes);
    if (name === "a" || widgetLinks.length >= MAX_WIDGET_LINKS) return;
    for (const value of Object.values(attributes)) {
      const address = WHATSAPP_ADDRESS.exec(value)?.[0];
      if (address !== undefined)
        widgetLinks.push(/^whatsapp:/i.test(address) ? address : `https://${address}`);
    }
  };

  const parser = new Parser(
    {
      onopentag(name, attributes) {
        const id = attributes["id"]?.trim() ?? "";
        if (id !== "") idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
        if (name === "svg") svgDepth += 1;
        if (svgDepth > 0) return;
        if (UNREAD.has(name)) unread += 1;
        visibleText += " ";
        if (unread === 0) onWidget(name, attributes);
        const level = HEADING.exec(name)?.[1];
        if (level !== undefined) {
          heading ??= { level: Number(level) as HeadingSnapshot["level"], text: "" };
          return;
        }
        switch (name) {
          case "html":
            if (lang === null) {
              const value = attributes["lang"]?.trim() ?? "";
              lang = value === "" ? null : value;
            }
            break;
          case "title":
            titleCount += 1;
            if (titleCount === 1) titleText = "";
            break;
          case "meta":
            onMeta(attributes);
            break;
          case "base":
            baseHref ??= attributes["href"] ?? null;
            break;
          case "link": {
            const rel = relTokens(attributes);
            const href = attributes["href"];
            if (href === undefined) break;
            if (rel.includes("canonical")) canonical ??= href.trim();
            if (rel.some((token) => token.includes("icon"))) icons.push(href.trim());
            if (rel.includes("stylesheet")) addResource("stylesheet", href);
            break;
          }
          case "img":
            addResource("image", attributes["src"]);
            break;
          case "iframe":
            addResource("iframe", attributes["src"]);
            break;
          case "form":
            if (rawForms.length < MAX_FORMS) {
              form = {
                action: (attributes["action"] ?? "").trim(),
                method: (attributes["method"] ?? "get").trim().toLowerCase() || "get",
                search: attributes["role"] === "search",
                fields: 0,
                message: false,
                password: false,
              };
              rawForms.push(form);
            }
            break;
          case "input":
            onInput(attributes);
            break;
          case "textarea":
            if (form !== null) form.message = true;
            break;
          case "button":
            button = addButton(`${attributes["aria-label"] ?? ""} `);
            break;
          case "a": {
            const href = attributes["href"];
            if (href === undefined || rawLinks.length >= MAX_LINKS) break;
            link = { href: href.trim(), text: `${attributes["aria-label"] ?? ""} ` };
            rawLinks.push(link);
            break;
          }
          case "script":
            addResource("script", attributes["src"]);
            if ((attributes["type"] ?? "").toLowerCase().trim() === "application/ld+json")
              script = "";
            break;
        }
      },
      oncomment(data) {
        if (data.trim() !== "" && !CONDITIONAL_COMMENT.test(data)) commentCount += 1;
      },
      ontext(text) {
        if (unread === 0 && svgDepth === 0 && visibleText.length < MAX_TEXT) visibleText += text;
        if (button !== null && button.text.length < MAX_LINK_TEXT) button.text += text;
        if (titleText !== null) titleText += text;
        if (heading !== null) heading.text += text;
        if (script !== null) script += text;
        if (link !== null && link.text.length < MAX_LINK_TEXT) link.text += text;
      },
      onclosetag(name) {
        if (name === "svg" && svgDepth > 0) {
          svgDepth -= 1;
          return;
        }
        if (svgDepth > 0) return;
        if (UNREAD.has(name)) unread -= 1;
        visibleText += " ";
        if (name === "form") form = null;
        if (name === "button") button = null;
        if (name === "title" && titleText !== null) {
          title = collapseWhitespace(titleText);
          titleText = null;
        } else if (heading !== null && name === `h${String(heading.level)}`) {
          headings.push({ level: heading.level, text: collapseWhitespace(heading.text) });
          heading = null;
        } else if (name === "a") {
          link = null;
        } else if (name === "script" && script !== null) {
          jsonLd.push(script.trim());
          script = null;
        }
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.write(html);
  parser.end();

  const base = baseUrl(baseHref, pageUrl);
  return {
    lang,
    title,
    titleCount,
    metaDescription,
    metaRobots,
    canonical,
    headings,
    links: resolveLinks(
      rawLinks.map(({ href }) => href),
      base,
    ),
    icons,
    openGraph,
    twitter,
    jsonLd,
    generator,
    forms: rawForms.map(({ action, method }): FormSnapshot => ({
      action: action === "" ? pageUrl : (resolveHttp(action, base) ?? action),
      method,
    })),
    resources: resolveResources(rawResources, base),
    duplicateIds: [...idCounts]
      .filter(([, count]) => count > 1)
      .map(([id]) => id)
      .slice(0, MAX_DUPLICATE_IDS),
    commentCount,
    privacyLinks: rawLinks
      .flatMap(({ href, text }): LinkText[] => {
        const url = resolveHttp(href, base);
        const said = collapseWhitespace(text).slice(0, MAX_LINK_TEXT);
        return url !== null && PRIVACY.test(`${said} ${new URL(url).pathname}`)
          ? [{ url, text: said }]
          : [];
      })
      .slice(0, MAX_PRIVACY_LINKS),
    sales: extractSalesSignals({
      text: visibleText,
      headlines: [title, metaDescription, ...headings.map(({ text }) => text)],
      links: rawLinks,
      buttons: buttons.map(({ text }) => text),
      iframes: rawResources.filter(({ kind }) => kind === "iframe").map(({ href }) => href),
      whatsappWidget,
      widgetLinks,
      testimonialBlock,
      contactForm: rawForms.some(isContactForm),
      jsonLd,
    }),
  };
};

/** The page URL, or the `<base href>` resolved against it. An invalid `<base>` is ignored, as browsers do. */
const baseUrl = (baseHref: string | null, pageUrl: string): string => {
  if (baseHref === null) return pageUrl;
  try {
    return new URL(baseHref, pageUrl).href;
  } catch {
    return pageUrl;
  }
};

/** Absolute http(s) URL without fragment, or `null` (not a URL, `javascript:`, `data:`…). */
const resolveHttp = (href: string, base: string): string | null => {
  try {
    const url = new URL(href, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.href;
  } catch {
    // Not a URL (e.g. "http://[bad"): browsers ignore it as well.
    return null;
  }
};

const resolveLinks = (raw: readonly string[], base: string): string[] => {
  const seen = new Set<string>();
  for (const href of raw) {
    const url = resolveHttp(href, base);
    if (url !== null) seen.add(url);
  }
  return [...seen];
};

const resolveResources = (
  raw: readonly { kind: ResourceKind; href: string }[],
  base: string,
): ResourceRef[] => {
  const seen = new Set<string>();
  const resources: ResourceRef[] = [];
  for (const { kind, href } of raw) {
    const url = resolveHttp(href, base);
    if (url === null || seen.has(url)) continue;
    seen.add(url);
    resources.push({ kind, url });
  }
  return resources;
};
