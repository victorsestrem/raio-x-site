import type { LayoutMeasures, Viewport } from "@raio-x-site/core";
import { z } from "zod";

/** How many examples of each kind the page script returns. */
export const MAX_LISTED_MEASURES = 20;

/**
 * The script that runs inside the page, right after load, and only reads: sizes, computed styles, positions. It
 * never clicks, scrolls, types or changes the DOM. Written as plain JavaScript in a string (not a
 * TypeScript function) so no transpiler helper can leak into it, and so it is obviously the same
 * code in tests and in production.
 *
 * - Tap targets: visible links, buttons and fields, except links inside running text (a link in a
 *   sentence is not a button). Small means less than 48 px wide or tall (Google and Android
 *   guidance).
 * - Small text: visible elements whose own text is set below 12 px.
 * - Overlay: the `position: fixed` element covering the largest share of the screen.
 * - Mobile menu: a visible menu button (by label, class, id or `aria-expanded`/`aria-controls`),
 *   or a visible `<nav>` with links that fits the screen.
 * - Main action: the first visible button or link whose text reads like a call to action, or else
 *   the first one styled as a button (`btn`, `button`, `cta` in its class).
 */
export const measureLayoutScript = (viewport: Viewport): string => String.raw`(() => {
  const MAX = ${String(MAX_LISTED_MEASURES)};
  // The requested screen, not window.innerWidth: mobile Chromium widens its layout viewport to fit
  // content that overflows, which would hide the very problem we measure.
  const vw = ${String(Math.trunc(viewport.width))};
  const vh = ${String(Math.trunc(viewport.height))};
  const root = document.documentElement;
  const body = document.body;
  const cut = (text, n) => {
    const flat = String(text || "").replace(/\s+/g, " ").trim();
    return flat.length > n ? flat.slice(0, n - 1) + "…" : flat;
  };
  const visible = (el) => {
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const labelOf = (el) => {
    const tag = el.tagName.toLowerCase();
    const text = cut(
      el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") ||
        el.getAttribute("alt") || el.getAttribute("placeholder") || el.getAttribute("name") || "",
      60,
    );
    return text ? tag + ' "' + text + '"' : tag;
  };
  const classOf = (el) => (typeof el.className === "string" ? el.className : "") + " " + (el.id || "");

  const inlineInText = (el) => {
    if (el.tagName !== "A" || getComputedStyle(el).display !== "inline") return false;
    const parent = el.parentElement;
    if (!parent) return false;
    return (parent.innerText || "").trim().length > (el.innerText || "").trim().length + 20;
  };

  const targets = Array.from(document.querySelectorAll(
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [onclick]'
  )).slice(0, 3000);
  let tapTargetCount = 0;
  let smallTapTargetCount = 0;
  const smallTapTargets = [];
  for (const el of targets) {
    if (!visible(el) || inlineInText(el)) continue;
    const r = el.getBoundingClientRect();
    // A "skip to content" link kept at 1×1 for screen readers is not something a finger aims at.
    if (r.width <= 1 || r.height <= 1) continue;
    tapTargetCount++;
    if (r.width < 48 || r.height < 48) {
      smallTapTargetCount++;
      if (smallTapTargets.length < MAX) {
        smallTapTargets.push({ label: labelOf(el), width: Math.round(r.width), height: Math.round(r.height) });
      }
    }
  }

  let smallTextCount = 0;
  const smallText = [];
  const all = body ? Array.from(body.querySelectorAll("*")).slice(0, 8000) : [];
  for (const el of all) {
    if (el.tagName === "SCRIPT" || el.tagName === "STYLE" || el.tagName === "NOSCRIPT") continue;
    let own = "";
    for (const node of el.childNodes) if (node.nodeType === 3) own += node.textContent;
    own = cut(own, 80);
    if (own.length < 2 || !visible(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size > 0 && size < 12) {
      smallTextCount++;
      if (smallText.length < MAX) smallText.push({ text: own, fontSizePx: Math.round(size * 10) / 10 });
    }
  }

  let largestOverlay = null;
  for (const el of all) {
    const style = getComputedStyle(el);
    // A layer that lets touches through (confetti, a cursor effect) does not cover the page.
    if (style.position !== "fixed" || style.pointerEvents === "none" || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    const w = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    const coverage = vw > 0 && vh > 0 ? (w * h) / (vw * vh) : 0;
    if (!largestOverlay || coverage > largestOverlay.coverage) {
      largestOverlay = { label: labelOf(el), coverage: Math.round(coverage * 1000) / 1000 };
    }
  }

  let mobileMenu = { present: false, proof: null };
  const MENU = /menu|hamb|burger|navbar-toggler|nav-toggle|toggle-nav|offcanvas/i;
  for (const el of document.querySelectorAll('button, [role="button"], a, summary, label')) {
    if (!visible(el)) continue;
    const hint = (el.getAttribute("aria-label") || "") + " " + (el.innerText || "") + " " + classOf(el);
    if (MENU.test(hint) || el.hasAttribute("aria-expanded") || el.hasAttribute("aria-controls")) {
      mobileMenu = { present: true, proof: "botão " + labelOf(el) };
      break;
    }
  }
  if (!mobileMenu.present) {
    for (const nav of document.querySelectorAll('nav, [role="navigation"]')) {
      if (!visible(nav)) continue;
      const r = nav.getBoundingClientRect();
      const links = Array.from(nav.querySelectorAll("a[href]")).filter(visible).length;
      if (links > 0 && r.right <= vw + 1) {
        mobileMenu = { present: true, proof: "navegação visível com " + links + " link(s)" };
        break;
      }
    }
  }

  const CTA = /compr|contat|fale|or(ç|c)amento|agend|reserv|whats|assin|cadastr|inscrev|come(ç|c)|pe(ç|c)a|ligue|solicit|quero|saiba mais|buy|contact|book|sign up|get started|subscribe/i;
  let primaryAction = null;
  let styled = null;
  for (const el of document.querySelectorAll('a[href], button, input[type="submit"], [role="button"]')) {
    if (!visible(el)) continue;
    const text = el.innerText || el.getAttribute("value") || el.getAttribute("aria-label") || "";
    const top = Math.round(el.getBoundingClientRect().top + window.scrollY);
    if (CTA.test(text)) { primaryAction = { label: labelOf(el), top }; break; }
    if (!styled && /(^|[\s_-])(btn|button|cta)([\s_-]|$)/i.test(classOf(el))) styled = { label: labelOf(el), top };
  }

  return {
    viewportWidth: vw,
    viewportHeight: vh,
    scrollWidth: Math.max(root.scrollWidth, body ? body.scrollWidth : 0),
    scrollHeight: Math.max(root.scrollHeight, body ? body.scrollHeight : 0),
    tapTargetCount,
    smallTapTargetCount,
    smallTapTargets,
    smallTextCount,
    smallText,
    largestOverlay,
    mobileMenu,
    primaryAction: primaryAction || styled,
  };
})()`;

const MAX_LABEL = 120;
const size = z.number().min(0).max(1_000_000);
const label = z
  .string()
  .transform((text) => (text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL - 1)}…` : text));

/** The page could have replaced `getComputedStyle` or `Array.from`: nothing is trusted unchecked. */
const layoutSchema = z.object({
  viewportWidth: size,
  viewportHeight: size,
  scrollWidth: size,
  scrollHeight: size,
  tapTargetCount: size,
  smallTapTargetCount: size,
  smallTapTargets: z
    .array(z.object({ label, width: size, height: size }))
    .transform((list) => list.slice(0, MAX_LISTED_MEASURES)),
  smallTextCount: size,
  smallText: z
    .array(z.object({ text: label, fontSizePx: size }))
    .transform((list) => list.slice(0, MAX_LISTED_MEASURES)),
  largestOverlay: z.object({ label, coverage: z.number().min(0).max(1) }).nullable(),
  mobileMenu: z.object({ present: z.boolean(), proof: label.nullable() }),
  primaryAction: z.object({ label, top: z.number() }).nullable(),
});

/** Validates what the page script returned; `null` when it is not what the script produces. */
export const parseLayout = (raw: unknown): LayoutMeasures | null => {
  const parsed = layoutSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};
