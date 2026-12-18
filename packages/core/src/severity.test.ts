import { describe, expect, it } from "vitest";

import { SEVERITIES, severityRank } from "./severity.js";

describe("severityRank", () => {
  it("ranks critical as the most severe and info as the least", () => {
    expect(SEVERITIES.map(severityRank)).toEqual([0, 1, 2, 3, 4]);
    expect(severityRank("critical")).toBeLessThan(severityRank("info"));
  });
});
