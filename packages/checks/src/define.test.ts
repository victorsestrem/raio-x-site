import { runCheck } from "@raio-x-site/core";
import { describe, expect, it } from "vitest";

import { listOf, pagesCount, pathOf, snapshotCheck, startPage } from "./define.js";
import { page, site } from "./test-helpers.js";

describe("define helpers", () => {
  it("shortens long lists", () => {
    expect(listOf(["/a", "/b"])).toBe("/a, /b");
    expect(listOf(["1", "2", "3", "4", "5", "6", "7"])).toBe("1, 2, 3, 4, 5 e mais 2");
  });

  it("keeps path and query of a URL", () => {
    expect(pathOf("https://example.com/busca?q=pão")).toBe("/busca?q=p%C3%A3o");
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
