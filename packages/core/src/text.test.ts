import { describe, expect, it } from "vitest";

import { stripControlCharacters } from "./text.js";

describe("stripControlCharacters", () => {
  it("replaces C0 and C1 controls but keeps line breaks and normal text", () => {
    expect(stripControlCharacters("a\u001b[2Jb\u0007c\u009bd\te\u007f")).toBe("a�[2Jb�c�d�e�");
    expect(stripControlCharacters("linha 1\nlinha 2 — ação ✓")).toBe("linha 1\nlinha 2 — ação ✓");
  });
});
