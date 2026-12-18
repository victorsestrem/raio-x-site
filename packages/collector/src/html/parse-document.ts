import type { HeadingSnapshot, PageDocument } from "@raio-x-site/core";
import { Parser } from "htmlparser2";

import { collapseWhitespace } from "./text.js";

const MAX_LINKS = 1000;
const HEADING = /^h([1-6])$/;

type Attributes = Readonly<Record<string, string>>;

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
  const rawLinks: string[] = [];
  const icons: string[] = [];
  const openGraph: Record<string, string> = {};
  const twitter: Record<string, string> = {};
  const jsonLd: string[] = [];

  let svgDepth = 0;
  let titleText: string | null = null;
  let heading: { level: HeadingSnapshot["level"]; text: string } | null = null;
  let script: string | null = null;

  const onMeta = (attributes: Attributes): void => {
    const name = (attributes["name"] ?? attributes["property"] ?? "").toLowerCase();
    const content = attributes["content"];
    if (content === undefined || name === "") return;
    if (name === "description") metaDescription ??= collapseWhitespace(content);
    else if (name === "robots") metaRobots ??= content.toLowerCase().trim();
    else if (name.startsWith("og:")) openGraph[name] ??= content.trim();
    else if (name.startsWith("twitter:")) twitter[name] ??= content.trim();
  };

  const parser = new Parser(
    {
      onopentag(name, attributes) {
        if (name === "svg") svgDepth += 1;
        if (svgDepth > 0) return;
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
            break;
          }
          case "a": {
            const href = attributes["href"];
            if (href !== undefined && rawLinks.length < MAX_LINKS) rawLinks.push(href.trim());
            break;
          }
          case "script":
            if ((attributes["type"] ?? "").toLowerCase().trim() === "application/ld+json")
              script = "";
            break;
        }
      },
      ontext(text) {
        if (titleText !== null) titleText += text;
        if (heading !== null) heading.text += text;
        if (script !== null) script += text;
      },
      onclosetag(name) {
        if (name === "svg" && svgDepth > 0) {
          svgDepth -= 1;
          return;
        }
        if (svgDepth > 0) return;
        if (name === "title" && titleText !== null) {
          title = collapseWhitespace(titleText);
          titleText = null;
        } else if (heading !== null && name === `h${String(heading.level)}`) {
          headings.push({ level: heading.level, text: collapseWhitespace(heading.text) });
          heading = null;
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

  return {
    lang,
    title,
    titleCount,
    metaDescription,
    metaRobots,
    canonical,
    headings,
    links: resolveLinks(rawLinks, baseHref, pageUrl),
    icons,
    openGraph,
    twitter,
    jsonLd,
  };
};

const resolveLinks = (
  raw: readonly string[],
  baseHref: string | null,
  pageUrl: string,
): string[] => {
  let base = pageUrl;
  if (baseHref !== null) {
    try {
      base = new URL(baseHref, pageUrl).href;
    } catch {
      // An invalid <base> is ignored by browsers too.
    }
  }
  const seen = new Set<string>();
  for (const href of raw) {
    try {
      const url = new URL(href, base);
      if (url.protocol !== "http:" && url.protocol !== "https:") continue;
      url.hash = "";
      seen.add(url.href);
    } catch {
      // Not a URL (e.g. "http://[bad"): browsers ignore it as well.
    }
  }
  return [...seen];
};
