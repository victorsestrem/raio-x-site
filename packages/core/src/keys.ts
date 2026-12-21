export interface KeyFormat {
  readonly label: string;
  readonly secret: boolean;
  /** Finds a key standing on its own, not as a piece of a longer token. */
  readonly pattern: RegExp;
  /** The same key wherever it appears, for hiding it: `%22AIza…%22` must be hidden too. */
  readonly anywhere: RegExp;
}

/**
 * Linear patterns: a fixed prefix, one bounded character class, look-arounds of one character. No
 * nested quantifier, so a hostile 2 MB page cannot make them backtrack.
 */
const format = (
  label: string,
  secret: boolean,
  key: string,
  before: string,
  after: string,
): KeyFormat => ({
  label,
  secret,
  pattern: new RegExp(`(?<!${before})${key}(?!${after})`, "g"),
  anywhere: new RegExp(key, "g"),
});

export const KEY_FORMATS: readonly KeyFormat[] = [
  format(
    "Stripe (chave secreta)",
    true,
    "[sr]k_live_[0-9A-Za-z]{20,99}",
    "[A-Za-z0-9_]",
    "[0-9A-Za-z]",
  ),
  format("AWS (chave de acesso)", true, "(?:AKIA|ASIA)[0-9A-Z]{16}", "[A-Z0-9]", "[0-9A-Z]"),
  format("GitHub (token)", true, "gh[pousr]_[A-Za-z0-9]{36}", "[A-Za-z0-9_]", "[A-Za-z0-9]"),
  format("Slack (token)", true, "xox[abprs]-[A-Za-z0-9-]{10,200}", "[A-Za-z0-9]", "[A-Za-z0-9-]"),
  format("Google (chave de API)", false, "AIza[0-9A-Za-z_-]{35}", "[A-Za-z0-9_-]", "[A-Za-z0-9_-]"),
];

/** `AIza…3f`: enough to find it in the code, never enough to use it. */
export const maskKey = (key: string): string => `${key.slice(0, 4)}…${key.slice(-2)}`;

/** Hides every known key in a text that quotes the site: a console message, a URL, a header. */
export const maskKeys = (text: string): string =>
  KEY_FORMATS.reduce((masked, { anywhere }) => masked.replace(anywhere, maskKey), text);
