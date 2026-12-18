/**
 * IP address classification for SSRF protection. Pure functions, no runtime APIs: shared by every
 * address guard (Node.js now, the Worker later).
 *
 * The rule is an allow-list in spirit: an address is public only if it falls in none of the special
 * ranges below (IANA special-purpose registries for IPv4 and IPv6).
 */

type Ipv4 = readonly [number, number, number, number];

const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** Parses strict dotted-quad IPv4 (`URL` already normalizes hex, octal and integer forms to this). */
export const parseIpv4 = (text: string): Ipv4 | null => {
  const match = IPV4_PATTERN.exec(text);
  if (!match) return null;
  const parts = match.slice(1, 5).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return parts as unknown as Ipv4;
};

/** [first octets, prefix length]: IPv4 ranges that are never a public website. */
const IPV4_RESERVED: readonly (readonly [Ipv4, number])[] = [
  [[0, 0, 0, 0], 8], // "this network"
  [[10, 0, 0, 0], 8], // private
  [[100, 64, 0, 0], 10], // carrier-grade NAT
  [[127, 0, 0, 0], 8], // loopback
  [[169, 254, 0, 0], 16], // link-local, includes cloud metadata 169.254.169.254
  [[172, 16, 0, 0], 12], // private
  [[192, 0, 0, 0], 24], // IETF protocol assignments
  [[192, 0, 2, 0], 24], // documentation
  [[192, 88, 99, 0], 24], // 6to4 relay anycast
  [[192, 168, 0, 0], 16], // private
  [[198, 18, 0, 0], 15], // benchmarking
  [[198, 51, 100, 0], 24], // documentation
  [[203, 0, 113, 0], 24], // documentation
  [[224, 0, 0, 0], 4], // multicast
  [[240, 0, 0, 0], 4], // reserved, includes broadcast 255.255.255.255
];

const ipv4ToInt = (ip: Ipv4): number =>
  ((ip[0] << 24) | (ip[1] << 16) | (ip[2] << 8) | ip[3]) >>> 0;

const inIpv4Range = (ip: Ipv4, base: Ipv4, prefix: number): boolean => {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (ipv4ToInt(ip) & mask) >>> 0 === (ipv4ToInt(base) & mask) >>> 0;
};

const isReservedIpv4 = (ip: Ipv4): boolean =>
  IPV4_RESERVED.some(([base, prefix]) => inIpv4Range(ip, base, prefix));

/** Eight 16-bit groups. */
type Ipv6 = readonly number[];

/** Parses IPv6, including `::` compression and a trailing dotted IPv4 (`::ffff:1.2.3.4`). */
export const parseIpv6 = (input: string): Ipv6 | null => {
  let text = input.toLowerCase();
  if (text.startsWith("[") && text.endsWith("]")) text = text.slice(1, -1);
  const zone = text.indexOf("%");
  if (zone !== -1) text = text.slice(0, zone);
  if (!/^[0-9a-f:.]+$/.test(text) || !text.includes(":")) return null;

  let tail: number[] = [];
  const lastColon = text.lastIndexOf(":");
  const last = text.slice(lastColon + 1);
  if (last.includes(".")) {
    const v4 = parseIpv4(last);
    if (!v4) return null;
    tail = [(v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]];
    text = text.slice(0, lastColon + 1);
    if (!text.endsWith("::")) text = text.slice(0, -1);
  }

  const halves = text.split("::");
  if (halves.length > 2) return null;
  const toGroups = (part: string): number[] | null => {
    if (part === "") return [];
    const parsed: number[] = [];
    for (const group of part.split(":")) {
      if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
      parsed.push(parseInt(group, 16));
    }
    return parsed;
  };

  const head = toGroups(halves[0] ?? "");
  const rest = halves.length === 2 ? toGroups(halves[1] ?? "") : [];
  if (!head || !rest) return null;

  const explicit = head.length + rest.length + tail.length;
  if (halves.length === 1) {
    return explicit === 8 ? [...head, ...tail] : null;
  }
  if (explicit > 7) return null;
  return [...head, ...Array<number>(8 - explicit).fill(0), ...rest, ...tail];
};

const embeddedIpv4 = (ip: Ipv6, from: number): Ipv4 => {
  const hi = ip[from] ?? 0;
  const lo = ip[from + 1] ?? 0;
  return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];
};

const startsWith = (ip: Ipv6, prefix: readonly number[]): boolean =>
  prefix.every((group, i) => ip[i] === group);

const isReservedIpv6 = (ip: Ipv6): boolean => {
  const first = ip[0] ?? 0;
  if (ip.every((g) => g === 0)) return true; // :: unspecified
  if (ip.slice(0, 7).every((g) => g === 0) && ip[7] === 1) return true; // ::1 loopback
  // IPv4-mapped (::ffff:a.b.c.d) and IPv4-compatible (::a.b.c.d): judge the IPv4 inside.
  if (ip.slice(0, 5).every((g) => g === 0) && (ip[5] === 0xffff || ip[5] === 0)) {
    return isReservedIpv4(embeddedIpv4(ip, 6));
  }
  if (startsWith(ip, [0x64, 0xff9b])) return isReservedIpv4(embeddedIpv4(ip, 6)); // NAT64
  if (first === 0x2002) return isReservedIpv4(embeddedIpv4(ip, 1)); // 6to4
  if (startsWith(ip, [0x2001, 0x0db8])) return true; // documentation
  if (startsWith(ip, [0x2001, 0x0000])) return true; // Teredo (tunnels to arbitrary IPv4)
  if (startsWith(ip, [0x0100, 0, 0, 0])) return true; // discard-only
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((first & 0xffc0) === 0xfec0) return true; // fec0::/10 deprecated site-local
  if ((first & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
};

export type IpClassification = "public" | "reserved" | "not-an-ip";

/** Says whether `text` is an IP literal and, if so, whether it is a public internet address. */
export const classifyIp = (text: string): IpClassification => {
  const v4 = parseIpv4(text);
  if (v4) return isReservedIpv4(v4) ? "reserved" : "public";
  const v6 = parseIpv6(text);
  if (v6) return isReservedIpv6(v6) ? "reserved" : "public";
  return "not-an-ip";
};
