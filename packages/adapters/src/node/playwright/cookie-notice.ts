import type { CookieNotice } from "@raio-x-site/core";
import type { Page } from "playwright-core";
import { z } from "zod";

/**
 * Notices recognized by their markup: the consent tools and WordPress plugins common in Brazil.
 * Any other is found by its text. The selectors were not confirmed in the tools' documentation (see
 * ADR 0006); a wrong one only costs the name, because the text still finds the notice.
 */
const TOOLS: readonly (readonly [name: string, selector: string])[] = [
  ["OneTrust", "#onetrust-banner-sdk"],
  ["Cookiebot", "#CybotCookiebotDialog"],
  ["CookieYes", ".cky-consent-container"],
  ["Complianz", ".cmplz-cookiebanner"],
  ["Cookie Notice", "#cookie-notice"],
  ["GDPR Cookie Consent", "#cookie-law-info-bar"],
  ["Privacy Tools", "#privacytools-banner-consent"],
  ["iubenda", "#iubenda-cs-banner"],
  ["Didomi", "#didomi-notice"],
  ["Osano", ".osano-cm-window, .cc-window"],
  ["HubSpot", "#hs-eu-cookie-confirmation"],
];

/**
 * Runs in the page and only reads, like `measureLayoutScript`: it never clicks, so what is behind
 * "Preferences" is not seen.
 *
 * A notice is a known tool's box, or the box around an "accept" button that speaks of cookies or
 * privacy and is fixed on the screen, a dialog, or named after cookies or consent. Open shadow roots
 * are searched too. A button is measured by size, letter size and whether it has a background or a
 * border different from what is behind it: colors are not judged.
 */
const cookieNoticeScript = String.raw`(() => {
  const TOOLS = ${JSON.stringify(TOOLS)};
  const MAX_ELEMENTS = 20000;
  const MAX_TEXT = 3000;
  const MAX_CANDIDATES = 50;
  const HINT = /cookie|consent|lgpd|gdpr/i;
  const SUBJECT = /cookie|privacidade|privacy|lgpd/i;
  const MAX_LABEL = 60;
  const REJECT = /rejeit|recus|negar|n[ãa]o\s+(?:aceit|concord|permit)|n[ãa]o,?\s+obrigad|sem\s+aceitar|(?:apenas|somente|s[óo])\s+(?:os\s+)?(?:cookies\s+)?(?:estritamente\s+)?(?:necess|essenc|obrigat)|reject|decline|deny|refuse|only\s+(?:necessary|essential)|(?:necessary|essential)\s+only/i;
  const ACCEPT = /^(?:sim|ok|okay|entendi|ciente|estou\s+ciente|(?:estou\s+)?de\s+acordo|aceit|concord|permit|prosseguir|continuar|accept|allow|agree|i\s+agree|got\s+it)/i;
  const NECESSARY = /necess|essenc|essential|obrigat|t[ée]cnic|strictly|required/i;
  const NECESSARY_ONLY = /(?:apenas|somente|s[óo]|only)\s+(?:(?:usa|utiliza)\S*\s+|use\s+)?(?:os\s+)?(?:cookies\s+)?(?:estritamente\s+|strictly\s+)?(?:necess|essenc|essential|t[ée]cnic)/i;

  const all = [];
  const roots = [document];
  for (let i = 0; i < roots.length && all.length < MAX_ELEMENTS; i++) {
    for (const el of roots[i].querySelectorAll("*")) {
      if (all.length >= MAX_ELEMENTS) break;
      all.push(el);
      if (el.shadowRoot) roots.push(el.shadowRoot);
    }
  }
  const cut = (text, n) => String(text || "").replace(/\s+/g, " ").trim().slice(0, n);
  const visible = (el) => {
    const style = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) > 0 && r.width > 0 && r.height > 0;
  };
  const above = (el) => el.parentElement || (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
  const isPage = (el) => el === document.body || el === document.documentElement;
  const textOf = (el) => el.shadowRoot
    ? Array.from(el.shadowRoot.children).map((child) => child.innerText || "").join(" ")
    : el.innerText || "";
  const nameOf = (el) => [el.tagName, el.id, el.getAttribute("class"), el.getAttribute("title"), el.getAttribute("name"), el.getAttribute("src")].join(" ");
  const inside = (el, box) => {
    for (let at = el; at; at = above(at)) if (at === box) return true;
    return false;
  };
  const labelOf = (el) => cut(el.innerText || el.getAttribute("value") || el.getAttribute("aria-label") || el.getAttribute("title"), MAX_LABEL + 1);
  const BUTTON = 'button, a, [role="button"], input[type="button"], input[type="submit"]';
  const hasLabel = (el) => labelOf(el) !== "" && labelOf(el).length <= MAX_LABEL;
  const clickable = all.filter((el) => el.matches(BUTTON) && visible(el));
  const buttons = clickable.filter(hasLabel);
  const isReject = (el) => REJECT.test(labelOf(el));
  const isAccept = (el) => !isReject(el) && ACCEPT.test(labelOf(el));

  const standsApart = (el) =>
    ["fixed", "sticky"].includes(getComputedStyle(el).position) || el.matches('dialog, [role="dialog"], [role="alertdialog"]') || HINT.test(nameOf(el));
  const boxAround = (button) => {
    let box = null;
    for (let at = above(button); at && !isPage(at); at = above(at)) {
      const text = textOf(at);
      if (text.length > MAX_TEXT) break;
      if (SUBJECT.test(text) && standsApart(at)) box = at;
    }
    return box;
  };

  // Reading the text around a button costs a layout pass per ancestor: a page may have thousands.
  const candidates = buttons.filter(isAccept);
  const find = () => {
    for (const [tool, selector] of TOOLS) {
      const box = all.find((el) => el.matches(selector) && visible(el));
      if (box) return { tool, box };
    }
    for (const button of candidates.slice(0, MAX_CANDIDATES)) {
      const box = boxAround(button);
      if (box) return { tool: null, box };
    }
    return null;
  };

  const found = find();
  if (!found) {
    const hidden = all.filter((el) => !isPage(el) && HINT.test(nameOf(el)));
    if (hidden.some((el) => el.tagName === "IFRAME" && visible(el) && el.getBoundingClientRect().height >= 40)) {
      return { kind: "unreadable", where: "iframe" };
    }
    // A closed shadow root cannot be told from outside: a box named after consent, with nothing in
    // it that we can read, on the screen or made by the site as its own element.
    if (hidden.some((el) => !el.shadowRoot && el.childElementCount === 0 && cut(el.textContent, 1) === "" &&
        (el.tagName.includes("-") || (el.tagName === "DIV" && visible(el))))) {
      return { kind: "unreadable", where: "closed-shadow-root" };
    }
    // A box on the screen that speaks of cookies, whose buttons we could not recognize (spans with a
    // handler added by a script): "none" would deny what is in front of the visitor.
    const apart = [];
    for (const el of all) {
      if (apart.length > MAX_CANDIDATES) return null;
      if (!isPage(el) && (["fixed", "sticky"].includes(getComputedStyle(el).position) ||
          el.matches('dialog, [role="dialog"], [role="alertdialog"]')) && visible(el)) apart.push(el);
    }
    if (apart.some((el) => { const text = textOf(el); return text.length <= MAX_TEXT && /cookie/i.test(text); })) {
      return { kind: "unreadable", where: "no-buttons" };
    }
    // Not everything was looked at: "none" would be a guess, and null is read as "could not tell".
    return candidates.length > MAX_CANDIDATES || all.length >= MAX_ELEMENTS ? null : { kind: "none" };
  }

  const { tool, box } = found;
  const colored = (color) => color !== "transparent" && !/^rgba\(.*,\s*0\)$/.test(color);
  const behind = (el) => {
    for (let at = above(el); at; at = above(at)) {
      const color = getComputedStyle(at).backgroundColor;
      if (colored(color)) return color;
    }
    return "rgb(255, 255, 255)";
  };
  const measure = (el) => {
    if (!el) return null;
    const style = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const back = behind(el);
    const own = (color) => colored(color) && color !== back;
    return {
      label: labelOf(el),
      width: Math.round(r.width),
      height: Math.round(r.height),
      fontSizePx: Math.round(parseFloat(style.fontSize) * 10) / 10,
      looksLikeButton: own(style.backgroundColor) || style.backgroundImage !== "none" ||
        (parseFloat(style.borderTopWidth) >= 1 && style.borderTopStyle !== "none" && own(style.borderTopColor)),
    };
  };
  const ticked = (el) => el.checked === true || el.getAttribute("aria-checked") === "true";
  const choices = all.filter((el) =>
    el.matches('input[type="checkbox"], [role="switch"], [role="checkbox"]') && inside(el, box) && ticked(el) &&
    !el.disabled && el.getAttribute("aria-disabled") !== "true" && [el, ...(el.labels || [])].some(visible));
  const choiceOf = (el) => cut(el.getAttribute("aria-label") || (el.labels && el.labels[0] && el.labels[0].innerText) ||
    (above(el) && above(el).innerText), 60);
  const within = all.filter((el) => el !== box && inside(el, box));
  const points = (el) => getComputedStyle(el).cursor === "pointer";
  const hasOwnText = (el) => Array.from(el.childNodes).some((node) => node.nodeType === 3 && node.data.trim() !== "");
  const lineage = (el) => {
    const found = [];
    for (let at = above(el); at && at !== box; at = above(at)) found.push(at);
    return found;
  };
  // What works like a button without being one: a <span> or <div> with a click handler, a place in
  // the tab order or the hand cursor. The cursor is inherited, so it counts where it starts.
  const FIELD = 'label, input, select, textarea, [role="switch"], [role="checkbox"]';
  const starts = within.filter((el) => !el.matches(BUTTON) && visible(el) &&
    (el.hasAttribute("onclick") || (el.hasAttribute("tabindex") && el.tabIndex >= 0) || (points(el) && !points(above(el)))) &&
    ![el, ...lineage(el)].some((at) => at.matches(BUTTON) || at.matches(FIELD)));
  if (starts.length > MAX_CANDIDATES) return null;
  // Only the innermost: whatever is around another button, a field or another of these is a frame.
  const frames = new Set();
  for (const el of [...within.filter((el) => el.matches(BUTTON) || el.matches(FIELD)), ...starts]) {
    for (let at = above(el); at && at !== box && !frames.has(at); at = above(at)) frames.add(at);
  }
  const lookalikes = starts.filter((el) => !frames.has(el)).flatMap((el) => {
    if (hasOwnText(el) || !points(el)) return [el];
    // A frame with the hand cursor around several texts: each text is a button of its own.
    const texts = within.filter((at) => visible(at) && hasOwnText(at) && lineage(at).includes(el));
    return texts.length === 0 ? [el] : texts.filter((at) => !lineage(at).some((up) => texts.includes(up)));
  });
  const answers = [...clickable.filter((el) => inside(el, box)), ...lookalikes];
  const own = answers.filter(hasLabel);
  // Links that explain, not answers to the notice.
  const EXPLAINS = /pol[ií]tica|aviso\s+de|termos|privacidade|privacy|policy|terms|saiba\s+mais|leia|mais\s+informa|detalhes|learn\s+more|more\s+info|(?:^|\s)aqui$|fornecedores|parceiros|vendors|partners|powered\s+by/i;
  // Opens another screen: a refusal hidden there is not on this one.
  const SETTINGS = /prefer|configur|personaliz|gerenci|gerir|op[cç][õo]es|defini[cç][õo]es|escolher|settings|manage|customi[sz]e|options/i;
  const CLOSE = /^(?:fechar|close|x|×)$/i;
  const isClose = (el) => CLOSE.test(labelOf(el));
  const isKnown = (el) => isClose(el) || (!isReject(el) && (EXPLAINS.test(labelOf(el)) || SETTINGS.test(labelOf(el)))) || (own.includes(el) && (isAccept(el) || isReject(el)));
  const others = answers.filter((el) => !isKnown(el));
  // "Rejeitar" written on a short visible leaf with no sign of being clicked (its handler may come
  // from addEventListener): it may well be the refusal, so it is not missing.
  const unmarkedReject = within.find((el) => el.childElementCount === 0 && !answers.some((a) => inside(el, a)) &&
    visible(el) && cut(el.textContent, MAX_LABEL + 1).length <= MAX_LABEL && REJECT.test(cut(el.textContent, MAX_LABEL)));
  return {
    kind: "seen",
    tool,
    accept: measure(own.find(isAccept)),
    reject: measure(own.find(isReject)),
    close: answers.some(isClose),
    others: others.map((el) => cut(labelOf(el), MAX_LABEL) || "botão sem texto").slice(0, 5),
    preTicked: choices.map(choiceOf).filter((label) => label !== "" && !NECESSARY.test(label)).slice(0, 10),
    necessaryOnly: NECESSARY_ONLY.test(textOf(box)),
    unmarkedReject: unmarkedReject ? cut(unmarkedReject.textContent, MAX_LABEL) : null,
  };
})()`;

const label = z.string().max(100);
const size = z.number().min(0).max(100_000);
const button = z
  .object({ label, width: size, height: size, fontSizePx: size, looksLikeButton: z.boolean() })
  .nullable();

/** The page could have replaced anything the script uses: nothing is trusted unchecked. */
const noticeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({
    kind: z.literal("unreadable"),
    where: z.enum(["iframe", "closed-shadow-root", "no-buttons"]),
  }),
  z.object({
    kind: z.literal("seen"),
    tool: z.enum(TOOLS.map(([name]) => name)).nullable(),
    accept: button,
    reject: button,
    close: z.boolean(),
    others: z.array(z.string().max(60)).max(5),
    preTicked: z.array(label).max(10),
    necessaryOnly: z.boolean(),
    unmarkedReject: z.string().max(60).nullable(),
  }),
]);

/**
 * The notice of an open page, or `null` when it could not be read: a page may break the functions the
 * script calls, and that must cost this answer, not the whole visit.
 */
export const readCookieNotice = async (
  page: Pick<Page, "evaluate">,
): Promise<CookieNotice | null> => {
  try {
    return parseCookieNotice(await page.evaluate(cookieNoticeScript));
  } catch {
    // A page that crashed or closed also ends here, and fails the visit at its next step.
    return null;
  }
};

/** Validates what the page script returned; `null` when it is not what the script produces. */
export const parseCookieNotice = (raw: unknown): CookieNotice | null => {
  const parsed = noticeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};
