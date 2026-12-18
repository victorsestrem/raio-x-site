import { err, ok, type Result } from "@raio-x-site/core";

/**
 * RDAP entry point. `rdap.org` reads the IANA bootstrap file and redirects to the registry's own
 * RDAP server (Verisign for `.com`, Registro.br for `.br`…), so one URL works for every TLD and the
 * engine does not download the bootstrap file itself (see ADR 0004).
 */
export const RDAP_BASE_URL = "https://rdap.org";

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * The first domain to ask RDAP about: the host without `www.`. Without the Public Suffix List we
 * cannot know the registrable domain for sure, so a 404 walks up one label at a time (see
 * `parentDomain`). IP addresses and single-label names have no domain registration.
 */
export const registrableGuess = (hostname: string): string | null => {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host.includes(":") || IPV4.test(host)) return null;
  const domain = host.startsWith("www.") ? host.slice(4) : host;
  return domain.includes(".") ? domain : null;
};

/** `loja.example.com.br` → `example.com.br`; `null` when only two labels are left. */
export const parentDomain = (domain: string): string | null => {
  const labels = domain.split(".");
  return labels.length > 2 ? labels.slice(1).join(".") : null;
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The `expiration` event of an RDAP domain answer (RFC 9083, section 4.5), as ISO 8601. `null` when
 * the registry publishes no expiration date (some ccTLDs do not). A body that is not RDAP JSON is an
 * error, not "no date".
 */
export const parseRdapExpiration = (body: string): Result<string | null> => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return err({ kind: "unavailable", message: "RDAP answered something that is not JSON" });
  }
  if (!isRecord(parsed)) {
    return err({ kind: "unavailable", message: "RDAP answered an unexpected body" });
  }
  const events = Array.isArray(parsed["events"]) ? (parsed["events"] as unknown[]) : [];
  for (const event of events) {
    if (!isRecord(event) || event["eventAction"] !== "expiration") continue;
    const date = typeof event["eventDate"] === "string" ? new Date(event["eventDate"]) : null;
    if (date === null || Number.isNaN(date.getTime())) {
      return err({ kind: "unavailable", message: "RDAP expiration date is unreadable" });
    }
    return ok(date.toISOString());
  }
  return ok(null);
};
