import { describe, expect, it } from "vitest";

import { classifyIp, parseIpv4, parseIpv6 } from "./ip.js";

describe("classifyIp — reserved addresses are refused", () => {
  it.each([
    "0.0.0.0",
    "10.0.0.1",
    "10.255.255.255",
    "100.64.0.1",
    "127.0.0.1",
    "127.1.2.3",
    "169.254.169.254", // cloud metadata
    "169.254.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.0.0.8",
    "192.0.2.10",
    "192.168.1.1",
    "198.18.0.1",
    "198.51.100.7",
    "203.0.113.9",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "[::1]",
    "fe80::1",
    "fe80::1%en0",
    "fc00::1",
    "fd12:3456:789a::1",
    "fec0::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:169.254.169.254",
    "::127.0.0.1",
    "64:ff9b::10.0.0.1",
    "2002:a00:1::", // 6to4 wrapping 10.0.0.1
    "2001:db8::1",
    "2001:0:4136:e378::1", // Teredo
    "100::1",
    "64:ff9b:1::a00:1", // local-use NAT64 (RFC 8215)
    "64:ff9b:1::808:808",
    "2001:2::1", // benchmarking
    "2001:10::1", // ORCHID
    "3fff::1", // documentation (RFC 9637)
    "5f00::1", // SRv6 SIDs, outside 2000::/3
    "4000::1",
    "::0.0.0.1",
  ])("%s", (ip) => {
    expect(classifyIp(ip)).toBe("reserved");
  });
});

describe("classifyIp — public addresses are allowed", () => {
  it.each([
    "8.8.8.8",
    "1.1.1.1",
    "172.32.0.1",
    "100.128.0.1",
    "169.255.0.1",
    "2606:4700:4700::1111",
    "2001:4860:4860::8888",
    "::ffff:8.8.8.8",
    "64:ff9b::808:808",
    "2002:808:808::",
    "2001:200::1",
    "2a00:1450:4001::200e",
  ])("%s", (ip) => {
    expect(classifyIp(ip)).toBe("public");
  });
});

describe("classifyIp — names and garbage are not IPs", () => {
  it.each([
    "example.com",
    "localhost",
    "1.2.3",
    "1:2:3",
    "1::2::3",
    "::ffff:1.2.3.999",
    "gggg::1",
    "1:2:3:4:5:6:7:8:9",
  ])("%s", (text) => {
    expect(classifyIp(text)).toBe("not-an-ip");
  });
});

describe("parsers", () => {
  it("parses dotted IPv4", () => {
    expect(parseIpv4("192.168.0.1")).toEqual([192, 168, 0, 1]);
    expect(parseIpv4("1.2.3.256")).toBeNull();
    expect(parseIpv4("0.0.0.0")).toEqual([0, 0, 0, 0]);
  });

  it.each([["010.0.0.1"], ["8.8.8.08"], ["00.1.2.3"], ["127.000.0.1"]])(
    "refuses the ambiguous leading-zero IPv4 %s and classifies it as reserved",
    (text) => {
      expect(parseIpv4(text)).toBeNull();
      expect(classifyIp(text)).toBe("reserved");
    },
  );

  it("classifies a dotted quad with a part over 255 as reserved, never as a host name", () => {
    expect(classifyIp("1.2.3.256")).toBe("reserved");
    expect(classifyIp("256.1.1.1")).toBe("reserved");
    expect(classifyIp("1.2.3.4000")).toBe("reserved");
  });

  it("expands IPv6 compression and embedded IPv4", () => {
    expect(parseIpv6("::1")).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(parseIpv6("1::")).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    expect(parseIpv6("1:2:3:4:5:6:7:8")).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(parseIpv6("1:2:3:4:5:6:1.2.3.4")).toEqual([1, 2, 3, 4, 5, 6, 0x102, 0x304]);
    expect(parseIpv6("::ffff:1.2.3.4")).toEqual([0, 0, 0, 0, 0, 0xffff, 0x102, 0x304]);
    expect(parseIpv6("1:2:3:4:5:6:7::8")).toBeNull();
  });
});
