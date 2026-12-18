import { lookup as dnsLookup } from "node:dns/promises";

import { err, ok, type AddressGuard, type Result } from "@raio-x-site/core";

import { classifyIp } from "../net/ip.js";

export interface LookupAddress {
  readonly address: string;
  readonly family: number;
}

export type LookupAll = (hostname: string) => Promise<readonly LookupAddress[]>;

const systemLookup: LookupAll = (hostname) => dnsLookup(hostname, { all: true, order: "verbatim" });

/**
 * Resolves a host with the operating system resolver — the same one Node's `fetch` uses to
 * connect — and refuses it when ANY address is private or reserved. "Any", not "all": a name with
 * one public and one internal address could still be steered to the internal one.
 *
 * Known limit: `fetch` resolves the name again when it connects, so a DNS server that changes its
 * answer between the two lookups (DNS rebinding with a zero TTL) is not fully stopped here. The OS
 * cache narrows that window; pinning the checked address into the connection is a follow-up
 * (ADR 0003).
 */
export class NodeAddressGuard implements AddressGuard {
  constructor(private readonly lookup: LookupAll = systemLookup) {}

  async assertPublic(hostname: string): Promise<Result<void>> {
    const host = hostname.replace(/^\[|\]$/g, "");
    if (classifyIp(host) !== "not-an-ip") {
      return classifyIp(host) === "public"
        ? ok(undefined)
        : err({ kind: "blocked", reason: `${host} is a private or reserved address` });
    }

    let addresses: readonly LookupAddress[];
    try {
      addresses = await this.lookup(host);
    } catch (thrown: unknown) {
      const message = thrown instanceof Error ? thrown.message : String(thrown);
      return err({ kind: "network", message: `Could not resolve ${host}: ${message}` });
    }
    if (addresses.length === 0) {
      return err({ kind: "network", message: `${host} has no address` });
    }
    const reserved = addresses.find((a) => classifyIp(a.address) !== "public");
    if (reserved) {
      return err({
        kind: "blocked",
        reason: `${host} resolves to ${reserved.address}, a private or reserved address`,
      });
    }
    return ok(undefined);
  }
}
