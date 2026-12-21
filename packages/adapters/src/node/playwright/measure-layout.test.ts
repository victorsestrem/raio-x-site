import { describe, expect, it } from "vitest";

import { MAX_LISTED_MEASURES, measureLayoutScript, parseLayout } from "./measure-layout.js";

const valid = {
  viewportWidth: 390,
  viewportHeight: 844,
  scrollWidth: 390,
  scrollHeight: 2000,
  tapTargetCount: 3,
  smallTapTargetCount: 1,
  smallTapTargets: [{ label: 'a "Sobre"', width: 40, height: 20 }],
  smallTextCount: 0,
  smallText: [],
  largestOverlay: null,
  mobileMenu: { present: true, proof: 'botão button "Menu"' },
  primaryAction: { label: 'a "Fale conosco"', top: 300 },
};

describe("measureLayoutScript", () => {
  it("measures against the requested screen, never against what the page reports", () => {
    const script = measureLayoutScript({ width: 390.7, height: 844 });
    expect(script).toContain("const vw = 390;");
    expect(script).toContain("const vh = 844;");
    expect(script).not.toMatch(/const vw = window/);
  });
});

describe("parseLayout", () => {
  it("accepts what the page script returns", () => {
    expect(parseLayout(valid)).toEqual(valid);
  });

  it("refuses anything a hostile page could fake into nonsense", () => {
    expect(parseLayout(null)).toBeNull();
    expect(parseLayout("ok")).toBeNull();
    expect(parseLayout({ ...valid, scrollWidth: -1 })).toBeNull();
    expect(parseLayout({ ...valid, scrollWidth: Number.POSITIVE_INFINITY })).toBeNull();
    expect(parseLayout({ ...valid, largestOverlay: { label: "x", coverage: 7 } })).toBeNull();
    expect(parseLayout({ ...valid, mobileMenu: { present: "yes", proof: null } })).toBeNull();
  });

  it("caps lists and labels, whatever the page sends", () => {
    const many = Array.from({ length: 500 }, () => ({
      label: "x".repeat(5000),
      width: 1,
      height: 1,
    }));
    const parsed = parseLayout({ ...valid, smallTapTargets: many });
    expect(parsed?.smallTapTargets).toHaveLength(MAX_LISTED_MEASURES);
    expect(parsed?.smallTapTargets[0]?.label.length).toBeLessThanOrEqual(120);
  });
});
