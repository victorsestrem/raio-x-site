import { stripControlCharacters } from "@raio-x-site/core";

/** No single value from the site may take over the page. */
export const MAX_FIELD_LENGTH = 1000;

/** Characters that start Markdown syntax inline: links, images, emphasis, code, tables. */
const MARKDOWN_PUNCTUATION = /[\\`*_[\]{}|~!#]/g;

/**
 * Makes untrusted text inert in Markdown and in the HTML GitHub renders from it: control and bidi
 * characters replaced, line breaks folded, HTML escaped, Markdown punctuation escaped, length capped.
 * A hostile page can neither inject a link, an image (a tracking pixel), an HTML tag nor a fake line
 * of the report. Applied to every field, including our own texts, so nothing is forgotten.
 */
export const escapeMarkdown = (text: string): string => {
  // Cut before folding, so the whitespace regex never sees more than MAX_FIELD_LENGTH characters.
  const clean = stripControlCharacters(text);
  const cut = clean.length > MAX_FIELD_LENGTH ? `${clean.slice(0, MAX_FIELD_LENGTH - 1)}…` : clean;
  return cut
    .replace(/\s*\n\s*/g, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(MARKDOWN_PUNCTUATION, (char) => `\\${char}`);
};
