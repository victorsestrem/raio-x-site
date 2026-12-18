/**
 * robots.txt as specified by RFC 9309: groups by user agent, the most specific (longest) matching
 * rule wins, `Allow` wins a tie, `*` matches any run of characters and `$` anchors the end.
 */

export const ROBOTS_PRODUCT_TOKEN = "raioxsite";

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
    const line = rawLine.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (key === "sitemap") {
      if (value !== "") sitemaps.push(value);
    } else if ((key === "allow" || key === "disallow") && current && value !== "") {
      current.rules.push({ allow: key === "allow", pattern: value });
    }
  }

  const ours = groups.filter((g) => g.agents.some((a) => a !== "*" && productToken.includes(a)));
  const chosen = ours.length > 0 ? ours : groups.filter((g) => g.agents.includes("*"));
  return { rules: chosen.flatMap((g) => g.rules), sitemaps };
};

const toRegExp = (pattern: string): RegExp => {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
};

/** `pathAndQuery` is the URL path plus `?query`, e.g. `/busca?q=1`. */
export const isAllowedByRobots = (robots: RobotsRules, pathAndQuery: string): boolean => {
  let best: Rule | null = null;
  for (const rule of robots.rules) {
    if (!toRegExp(rule.pattern).test(pathAndQuery)) continue;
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
