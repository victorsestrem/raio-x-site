import { z } from "zod";

import { err, ok, type Result } from "./result.js";

/** A URL that passed `parseTargetUrl`: http(s), no credentials, default port, no fragment. */
export interface TargetUrl {
  readonly href: string;
  readonly origin: string;
  readonly hostname: string;
}

const MAX_LENGTH = 2048;
const ALLOWED_PORTS = new Set(["", "80", "443"]);
/** `scheme:` not followed by a digit, so `example.com:8080` is read as host:port, not as a scheme. */
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:(?!\d)/i;

const targetUrlSchema = z
  .string()
  .trim()
  .min(1, "Type the address of a website.")
  .max(MAX_LENGTH, `Addresses longer than ${String(MAX_LENGTH)} characters are not accepted.`)
  .transform((raw, ctx): TargetUrl => {
    // People type "example.com"; assume https when no scheme is given.
    const withScheme = HAS_SCHEME.test(raw) ? raw : `https://${raw}`;

    const fail = (message: string): never => {
      ctx.issues.push({ code: "custom", message, input: raw });
      return z.NEVER;
    };

    let url: URL;
    try {
      url = new URL(withScheme);
    } catch {
      return fail("This does not look like a web address.");
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return fail("Only http and https addresses can be analyzed.");
    }
    if (url.username !== "" || url.password !== "") {
      return fail("Remove the user name and password from the address.");
    }
    if (!ALLOWED_PORTS.has(url.port)) {
      return fail("Only the standard web ports (80 and 443) are allowed.");
    }

    url.hash = "";
    // WHATWG URL already lower-cases the host and drops default ports; an empty path becomes "/".
    return { href: url.href, origin: url.origin, hostname: url.hostname };
  });

/**
 * Validates and normalizes the address a person typed. Runs at every edge (web form, CLI, queue).
 * This is input validation only: SSRF protection (private IPs, DNS rebinding) is the HTTP adapter's job.
 */
export const parseTargetUrl = (input: unknown): Result<TargetUrl> => {
  const parsed = targetUrlSchema.safeParse(input);
  if (parsed.success) {
    return ok(parsed.data);
  }
  const reason = parsed.error.issues[0]?.message ?? "Invalid address.";
  return err({ kind: "invalid-url", reason });
};
