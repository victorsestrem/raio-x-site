import { describe, expect, it } from "vitest";

import { stripControlCharacters } from "./text.js";

describe("stripControlCharacters", () => {
  it("replaces C0 and C1 controls but keeps line breaks and normal text", () => {
    expect(stripControlCharacters("a\u001b[2Jb\u0007c\u009bd\te\u007f")).toBe("a�[2Jb�c�d�e�");
    expect(stripControlCharacters("linha 1\nlinha 2 — ação ✓")).toBe("linha 1\nlinha 2 — ação ✓");
  });

  it("replaces bidi overrides, isolates and marks, and Unicode line separators", () => {
    const sneaky = "a\u202Eb\u202Ac\u2066d\u2069e\u200Ff\u061Cg\u2028h\u2029i";
    expect(stripControlCharacters(sneaky)).toBe(
      "a\uFFFDb\uFFFDc\uFFFDd\uFFFDe\uFFFDf\uFFFDg\uFFFDh\uFFFDi",
    );
  });

  it("keeps ordinary right-to-left text and emoji joiners", () => {
    expect(stripControlCharacters("שלום مرحبا 👩\u200D💻")).toBe("שלום مرحبا 👩\u200D💻");
  });
});
