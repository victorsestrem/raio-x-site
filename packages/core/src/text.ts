const REPLACEMENT = "�";

/**
 * Replaces C0 and C1 control characters (terminal escape sequences included) with U+FFFD, keeping
 * line breaks. Used on anything quoted from a website before it is shown to a person.
 */
export const stripControlCharacters = (text: string): string =>
  Array.from(text, (char) => {
    const code = char.codePointAt(0) ?? 0;
    const isControl = (code < 0x20 && code !== 0x0a) || (code >= 0x7f && code <= 0x9f);
    return isControl ? REPLACEMENT : char;
  }).join("");
