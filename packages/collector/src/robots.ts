/**
 * robots.txt as specified by RFC 9309: groups by user agent, the most specific (longest) matching
 * rule wins, `Allow` wins a tie, `*` matches any run of characters and `$` anchors the end.
 */

export const ROBOTS_PRODUCT_TOKEN = "raioxsite";

/** Caps that keep a hostile robots.txt from costing more than a few milliseconds. */
const MAX_RULES = 1000;
const MAX_PATTERN_LENGTH = 500;

const UNRESERVED = /^[A-Za-z0-9\-._~]$/;

/**
 * One canonical percent-encoding for patterns and paths, so `/café`, `/caf%c3%a9` and `/caf%C3%A9`
 * compare equal: non-ASCII is encoded as UTF-8, hex digits are upper-cased and encoded unreserved
 * characters (`%41` → `A`) are decoded.
 */
export const normalizeRobotsPath = (text: string): string =>
  text
    .replace(/[^\p{ASCII}]/gu, (char) => encodeURIComponent(char))
    .replace(/%([0-9a-f]{2})/gi, (_match, hex: string) => {
      const char = String.fromCharCode(parseInt(hex, 16));
      return UNRESERVED.test(char) ? char : `%${hex.toUpperCase()}`;
    });

interface Rule {
  readonly allow: boolean;
  readonly pattern: string;
}

interface Group {
  readonly agents: string[];
  readonly rules: Rule[];
}

export interface RobotsRules {
  /** Rules that apply to us: our own group if the file has one, else the `*` group. */
  readonly rules: readonly Rule[];
  /** `Sitemap:` lines, in order. */
  readonly sitemaps: readonly string[];
}

export const parseRobots = (text: string, productToken = ROBOTS_PRODUCT_TOKEN): RobotsRules => {
  const groups: Group[] = [];
  const sitemaps: string[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    // indexOf, not a regex: `/#.*$/` backtracks quadratically on many `#` before a U+2028.
    const hash = rawLine.indexOf("#");
    const line = (hash === -1 ? rawLine : rawLine.slice(0, hash)).trim();
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      if (value !== "") current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (key === "sitemap") {
      if (value !== "") sitemaps.push(value);
    } else if ((key === "allow" || key === "disallow") && current && value !== "") {
      if (current.rules.length < MAX_RULES && value.length <= MAX_PATTERN_LENGTH) {
        current.rules.push({ allow: key === "allow", pattern: normalizeRobotsPath(value) });
      }
    }
  }

  // RFC 9309: the product token must match exactly (case-insensitive), not as a substring.
  const token = productToken.toLowerCase();
  const ours = groups.filter((g) => g.agents.includes(token));
  const chosen = ours.length > 0 ? ours : groups.filter((g) => g.agents.includes("*"));
  return { rules: chosen.flatMap((g) => g.rules), sitemaps };
};

/**
 * Linear-time glob match (no RegExp, so no catastrophic backtracking): the literal pieces between
 * `*` are found left to right with indexOf; `$` pins the last piece to the end.
 */
export const robotsPatternMatches = (pattern: string, path: string): boolean => {
  const anchored = pattern.endsWith("$");
  const pieces = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  const first = pieces[0] ?? "";
  if (!path.startsWith(first)) return false;
  let position = first.length;
  for (let i = 1; i < pieces.length; i++) {
    const piece = pieces[i] ?? "";
    const isLast = i === pieces.length - 1;
    if (isLast && anchored) {
      return path.length - piece.length >= position && path.endsWith(piece);
    }
    const found = path.indexOf(piece, position);
    if (found === -1) return false;
    position = found + piece.length;
  }
  return !anchored || position === path.length;
};

/** `pathAndQuery` is the URL path plus `?query`, e.g. `/busca?q=1`. */
export const isAllowedByRobots = (robots: RobotsRules, pathAndQuery: string): boolean => {
  const path = normalizeRobotsPath(pathAndQuery);
  let best: Rule | null = null;
  for (const rule of robots.rules) {
    if (!robotsPatternMatches(rule.pattern, path)) continue;
    if (
      best === null ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best === null || best.allow;
};
