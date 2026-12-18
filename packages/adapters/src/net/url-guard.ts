import { err, ok, type Result } from "@raio-x-site/core";

import { classifyIp } from "./ip.js";

/** Names that only ever point inside a network. */
const INTERNAL_SUFFIXES = [".localhost", ".local", ".internal", ".intranet", ".lan", ".home.arpa"];

const ALLOWED_PORTS = new Set(["", "80", "443"]);

const blocked = (reason: string): Result<never> => err({ kind: "blocked", reason });

/**
 * First half of SSRF protection, synchronous and runtime-agnostic: rejects a URL whose host is an
 * internal name or a reserved IP literal, before any DNS lookup or connection. It runs on the start
 * URL and again on every redirect. The second half (what the name resolves to) is the AddressGuard.
 */
export const checkUrlIsPublic = (raw: string): Result<URL> => {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return err({ kind: "invalid-url", reason: `Not a URL: ${raw}` });
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return blocked(`Only http and https are allowed, got ${url.protocol}`);
  }
  if (url.username !== "" || url.password !== "") {
    return blocked("URLs with credentials are not followed");
  }
  if (!ALLOWED_PORTS.has(url.port)) {
    return blocked(`Only the standard web ports are allowed, got ${url.port}`);
  }

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  switch (classifyIp(host)) {
    case "reserved":
      return blocked(`${host} is a private or reserved address`);
    case "public":
      return ok(url);
    case "not-an-ip":
      break;
  }
  if (host === "localhost" || INTERNAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return blocked(`${host} is an internal host name`);
  }
  if (!host.includes(".")) {
    return blocked(`${host} is not a public domain name`);
  }
  return ok(url);
};
