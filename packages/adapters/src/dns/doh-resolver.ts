import { err, ok, type DnsResolver, type MxRecord, type Result } from "@raio-x-site/core";
import { z } from "zod";

/** JSON DNS-over-HTTPS endpoints, tried in order: Cloudflare first, Google as the fallback. */
export const DEFAULT_DOH_ENDPOINTS = [
  "https://cloudflare-dns.com/dns-query",
  "https://dns.google/resolve",
] as const;

export const DEFAULT_DOH_TIMEOUT_MS = 5000;

const RECORD_TYPE = { A: 1, AAAA: 28, MX: 15, TXT: 16 } as const;
type RecordType = keyof typeof RECORD_TYPE;

const NOERROR = 0;
const NXDOMAIN = 3;

const dohAnswerSchema = z.object({
  Status: z.number(),
  Answer: z.array(z.object({ type: z.number(), data: z.string() })).optional(),
});

export interface DohDnsResolverOptions {
  readonly fetch?: typeof fetch;
  readonly endpoints?: readonly string[];
  readonly timeoutMs?: number;
}

/**
 * DNS through the JSON API of public DNS-over-HTTPS resolvers. It only needs `fetch`, so the same
 * code runs on Node.js and on Cloudflare Workers (which have no `node:dns`). Each endpoint gets one
 * attempt with a deadline; the next endpoint is tried only when the previous one failed to answer.
 * A name that does not exist is a successful empty answer, not an error.
 */
export class DohDnsResolver implements DnsResolver {
  readonly #fetch: typeof fetch;
  readonly #endpoints: readonly string[];
  readonly #timeoutMs: number;

  constructor(options: DohDnsResolverOptions = {}) {
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.#endpoints = options.endpoints ?? DEFAULT_DOH_ENDPOINTS;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_DOH_TIMEOUT_MS;
  }

  async resolveTxt(hostname: string): Promise<Result<readonly string[]>> {
    const answers = await this.#query(hostname, "TXT");
    if (!answers.ok) return answers;
    return ok(answers.value.map(joinTxtStrings));
  }

  async resolveMx(hostname: string): Promise<Result<readonly MxRecord[]>> {
    const answers = await this.#query(hostname, "MX");
    if (!answers.ok) return answers;
    const records = answers.value.flatMap((data): MxRecord[] => {
      const match = /^(\d+)\s+(\S+)$/.exec(data.trim());
      if (!match?.[1] || !match[2]) return [];
      return [{ priority: Number(match[1]), exchange: match[2].replace(/\.$/, "") }];
    });
    return ok(records.sort((a, b) => a.priority - b.priority));
  }

  async resolveAddresses(hostname: string): Promise<Result<readonly string[]>> {
    const v4 = await this.#query(hostname, "A");
    if (!v4.ok) return v4;
    const v6 = await this.#query(hostname, "AAAA");
    if (!v6.ok) return v6;
    return ok([...v4.value, ...v6.value]);
  }

  /** The `data` of every answer of the requested type (CNAME hops are skipped). */
  async #query(hostname: string, type: RecordType): Promise<Result<readonly string[]>> {
    const failures: string[] = [];
    for (const endpoint of this.#endpoints) {
      const url = `${endpoint}?name=${encodeURIComponent(hostname)}&type=${type}`;
      const answer = await this.#ask(url);
      if (!answer.ok) {
        failures.push(answer.error);
        continue;
      }
      const { Status, Answer = [] } = answer.value;
      if (Status === NXDOMAIN) return ok([]);
      if (Status !== NOERROR) {
        failures.push(`${endpoint} answered DNS status ${String(Status)}`);
        continue;
      }
      return ok(Answer.filter((a) => a.type === RECORD_TYPE[type]).map((a) => a.data));
    }
    return err({ kind: "unavailable", message: `DNS lookup failed: ${failures.join("; ")}` });
  }

  async #ask(url: string): Promise<Result<z.infer<typeof dohAnswerSchema>, string>> {
    try {
      const response = await this.#fetch(url, {
        headers: { accept: "application/dns-json" },
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
      if (!response.ok) return err(`${url} returned HTTP ${String(response.status)}`);
      const parsed = dohAnswerSchema.safeParse(await response.json());
      return parsed.success ? ok(parsed.data) : err(`${url} returned an unexpected body`);
    } catch (thrown: unknown) {
      return err(`${url}: ${thrown instanceof Error ? thrown.message : String(thrown)}`);
    }
  }
}

/** Longest TXT value read: a DNS answer caps a record near 64 KiB; anything past that is cut. */
export const MAX_TXT_LENGTH = 65_536;

/**
 * A TXT record arrives as one or more quoted strings (`"v=spf1 " "-all"`) that form one value.
 * Read in one linear pass (no backtracking regex), so a record full of escaped quotes costs the
 * same as any other. `\x` keeps `x`; an unterminated last string is dropped; with no quoted
 * string at all, the data is returned as it came.
 */
export const joinTxtStrings = (raw: string): string => {
  const data = raw.length > MAX_TXT_LENGTH ? raw.slice(0, MAX_TXT_LENGTH) : raw;
  let joined = "";
  let current = "";
  let inside = false;
  let found = false;
  for (let i = 0; i < data.length; i += 1) {
    const char = data.charAt(i);
    if (!inside) {
      if (char === '"') {
        inside = true;
        current = "";
      }
    } else if (char === "\\" && i + 1 < data.length) {
      i += 1;
      current += data.charAt(i);
    } else if (char === '"') {
      inside = false;
      found = true;
      joined += current;
    } else {
      current += char;
    }
  }
  return found ? joined : data;
};
