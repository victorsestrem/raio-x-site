import type { PageSnapshot, SiteSnapshot } from "@raio-x-site/core";

/** The start page as read (any status): its headers are the ones a visitor gets first. */
export const firstPage = (snapshot: SiteSnapshot): PageSnapshot | null => snapshot.pages[0] ?? null;

export const isHttps = (url: string): boolean => url.startsWith("https://");

/** A response header, trimmed; `null` when absent or empty. Names are lower-case in the snapshot. */
export const header = (page: PageSnapshot, name: string): string | null => {
  const value = page.headers[name]?.trim() ?? "";
  return value === "" ? null : value;
};

export const NO_START_PAGE = "A página inicial não foi lida.";
export const NOT_HTTPS = "O site não abre em https, então este item não se aplica.";

/**
 * Header checks look at the start page, and only when it is served over https: most of these
 * headers do nothing (HSTS) or matter less on a page without encryption, and `security/https`
 * already reports the missing https.
 */
export const httpsStartPage = (
  snapshot: SiteSnapshot,
): { readonly page: PageSnapshot } | { readonly skip: string } => {
  const page = firstPage(snapshot);
  if (page === null) return { skip: NO_START_PAGE };
  if (!isHttps(page.url)) return { skip: NOT_HTTPS };
  return { page };
};

/** `default-src 'self'; script-src 'self' cdn.com` → `{ "default-src": ["'self'"], … }`. */
export const cspDirectives = (policy: string): ReadonlyMap<string, readonly string[]> => {
  const directives = new Map<string, readonly string[]>();
  for (const part of policy.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name === undefined || name === "") continue;
    const key = name.toLowerCase();
    if (!directives.has(key)) directives.set(key, sources);
  }
  return directives;
};

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight UTC of the calendar day of an ISO 8601 date. */
const calendarDay = (iso: string): number => {
  const date = new Date(iso);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};

/** Calendar days from `now` until `date` (negative when past), as a person counts them. */
export const daysUntil = (date: string, now: string): number =>
  Math.round((calendarDay(date) - calendarDay(now)) / DAY_MS);

/** "14/01/2027": dates in the report are Brazilian. */
export const brDate = (iso: string): string => {
  const date = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${String(date.getUTCFullYear())}`;
};

export interface CookieFlags {
  /** Only the name ever reaches the report: cookie values are never quoted. */
  readonly name: string;
  readonly secure: boolean;
  readonly httpOnly: boolean;
  readonly sameSite: string | null;
}

const MAX_COOKIE_NAME = 60;

/**
 * Reads the attributes of every `Set-Cookie` of a response (one per line in the snapshot) and keeps
 * the cookie NAME only. The value is dropped right here, so no check can quote it by mistake.
 */
export const parseSetCookies = (raw: string | undefined): CookieFlags[] =>
  (raw ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => {
      const [pair = "", ...attributes] = line.split(";");
      const equals = pair.indexOf("=");
      const name = (equals === -1 ? pair : pair.slice(0, equals)).trim().slice(0, MAX_COOKIE_NAME);
      const flags = attributes.map((a) => a.trim().toLowerCase());
      const sameSite = flags.find((a) => a.startsWith("samesite="))?.slice("samesite=".length);
      return {
        name: name === "" ? "(sem nome)" : name,
        secure: flags.includes("secure"),
        httpOnly: flags.includes("httponly"),
        sameSite: sameSite === undefined || sameSite === "" ? null : sameSite,
      };
    });
