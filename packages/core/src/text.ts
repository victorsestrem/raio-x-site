const REPLACEMENT = "\uFFFD";

/**
 * Invisible characters that change how a line reads without being control characters: bidi
 * embeddings, overrides and isolates (U+202A–202E, U+2066–2069) and marks (U+200E, U+200F, U+061C),
 * which can make a terminal show text in a different order ("Trojan Source"), plus the Unicode
 * line and paragraph separators (U+2028, U+2029), which some terminals and viewers break lines on.
 */
const isInvisibleFormatting = (code: number): boolean =>
  (code >= 0x202a && code <= 0x202e) ||
  (code >= 0x2066 && code <= 0x2069) ||
  code === 0x200e ||
  code === 0x200f ||
  code === 0x061c ||
  code === 0x2028 ||
  code === 0x2029;

/**
 * Replaces C0 and C1 control characters (terminal escape sequences included) and invisible bidi and
 * line-separator characters with U+FFFD, keeping `\n`. Used on anything quoted from a website
 * before it is shown to a person.
 */
export const stripControlCharacters = (text: string): string =>
  Array.from(text, (char) => {
    const code = char.codePointAt(0) ?? 0;
    const isControl = (code < 0x20 && code !== 0x0a) || (code >= 0x7f && code <= 0x9f);
    return isControl || isInvisibleFormatting(code) ? REPLACEMENT : char;
  }).join("");
