/** Query parameters that only track campaigns: the page is the same without them. */
const TRACKING_PARAMS =
  /^(utm_\w+|gclid|gbraid|wbraid|fbclid|msclkid|mc_cid|mc_eid|_ga|_gl|igshid|yclid)$/i;

/** Links to files that are not web pages: never fetched as pages. */
const NON_PAGE_EXTENSION =
  /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|bmp|tiff?|mp[34]|m4a|wav|ogg|webm|mov|avi|zip|rar|7z|gz|tgz|docx?|xlsx?|pptx?|odt|csv|css|js|mjs|json|xml|txt|woff2?|ttf|eot|apk|exe|dmg)$/i;

/** Drops the fragment and tracking parameters. Returns `null` for anything that is not http(s). */
export const normalizePageUrl = (raw: string): string | null => {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  url.hash = "";
  const params = new URLSearchParams(url.search);
  for (const key of [...params.keys()]) {
    if (TRACKING_PARAMS.test(key)) params.delete(key);
  }
  const search = params.toString();
  url.search = search === "" ? "" : `?${search}`;
  return url.href;
};

/** A URL worth reading as an internal page of `hostname`. */
export const isInternalPage = (href: string, hostname: string): boolean => {
  const url = new URL(href);
  return url.hostname === hostname && !NON_PAGE_EXTENSION.test(url.pathname);
};

/** The other spelling of a host: `www.example.com` ↔ `example.com`. */
export const hostTwin = (hostname: string): string =>
  hostname.startsWith("www.") ? hostname.slice(4) : `www.${hostname}`;

export const isHtmlContentType = (contentType: string | undefined, body: string): boolean => {
  if (contentType === undefined) return /^\s*</.test(body);
  return /\b(text\/html|application\/xhtml\+xml)\b/i.test(contentType);
};
