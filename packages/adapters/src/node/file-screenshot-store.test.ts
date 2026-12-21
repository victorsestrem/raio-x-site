import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { FileScreenshotStore } from "./file-screenshot-store.js";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

describe("FileScreenshotStore", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "raio-x-prints-"));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("writes the PNG and returns a path relative to the report folder", async () => {
    const store = new FileScreenshotStore({
      directory: join(root, "out", "prints"),
      referenceBase: join(root, "out"),
    });
    const saved = await store.save("01-inicio-celular-390x844.png", PNG);
    expect(saved).toEqual({ ok: true, value: "prints/01-inicio-celular-390x844.png" });
    expect(
      new Uint8Array(await readFile(join(root, "out", "prints", "01-inicio-celular-390x844.png"))),
    ).toEqual(PNG);
  });

  it("refuses names that could leave the folder or did not come from the collector", async () => {
    const store = new FileScreenshotStore({ directory: root, referenceBase: root });
    for (const name of ["../escape.png", "a/b.png", "Inicio.png", "x.jpg", ".png", "/etc/x.png"]) {
      const saved = await store.save(name, PNG);
      expect(saved.ok, name).toBe(false);
    }
  });

  it("reports a folder it cannot create as unavailable", async () => {
    const file = join(root, "a-file");
    await writeFile(file, "not a folder");
    const store = new FileScreenshotStore({ directory: join(file, "prints"), referenceBase: root });
    const saved = await store.save("print.png", PNG);
    expect(saved.ok).toBe(false);
    if (!saved.ok) expect(saved.error.kind).toBe("unavailable");
  });
});
