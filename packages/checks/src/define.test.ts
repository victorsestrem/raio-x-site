import { runCheck } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import {
  cleanEvidence,
  failed,
  listOf,
  pagesCount,
  pathOf,
  snapshotCheck,
  startPage,
  type Rule,
} from "./define.js";
import { page, site } from "./test-helpers.js";

describe("define helpers", () => {
  it("shortens long lists", () => {
    expect(listOf(["/a", "/b"])).toBe("/a, /b");
    expect(listOf(["1", "2", "3", "4", "5", "6", "7"])).toBe("1, 2, 3, 4, 5 e mais 2");
  });

  it("keeps path and query of a URL", () => {
    expect(pathOf("https://example.com/busca?q=pão")).toBe("/busca?q=p%C3%A3o");
  });

  it("neutralizes terminal escapes and caps the evidence length", () => {
    expect(cleanEvidence("Título\u001b[2J\u001b]0;pwned\u0007\u009b31m")).toBe(
      "Título�[2J�]0;pwned��31m",
    );
    expect(cleanEvidence("linha 1\nlinha 2")).toBe("linha 1\nlinha 2");
    const long = cleanEvidence("x".repeat(2000));
    expect(long).toHaveLength(500);
    expect(long.endsWith("…")).toBe(true);
    const rule = {
      id: "seo/x",
      area: "seo",
      severity: "low",
      title: "t",
      passedTitle: "p",
      whyItMatters: "w",
      howToFix: "h",
    } satisfies Rule;
    expect(failed(rule, "\u001b[31mred").evidence).toBe("�[31mred");
  });

  it("counts pages in Portuguese", () => {
    expect(pagesCount(1)).toBe("1 página");
    expect(pagesCount(3)).toBe("3 páginas");
  });

  it("finds the start page only when it is readable HTML", () => {
    expect(startPage(site())?.page.url).toBe("https://example.com/");
    expect(startPage(site({ pages: [page({ status: 500 })] }))).toBeNull();
    expect(startPage(site({ pages: [] }))).toBeNull();
  });

  it("lets runCheck turn a throwing check into not-checked", async () => {
    const broken = snapshotCheck({ id: "seo/broken", area: "seo", title: "Broken" }, () => {
      throw new Error("bug");
    });
    const logger = {
      debug: () => undefined,
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
    };
    const findings = await runCheck(broken, site(), { logger } as never);
    expect(findings).toMatchObject([{ id: "seo/broken", status: "not-checked" }]);
  });
});
