import { mkdir, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

import { err, ok, type Result, type ScreenshotStore } from "@raio-x-site/core";

/** Names the collector builds: lower-case words, digits and dashes, `.png`. Nothing from the site. */
const SAFE_NAME = /^[a-z0-9][a-z0-9-]{0,99}\.png$/;

export interface FileScreenshotStoreOptions {
  /** Folder the prints are written to; created when the first print is saved. */
  readonly directory: string;
  /** Folder the report lives in: returned references are relative to it, with `/` separators. */
  readonly referenceBase: string;
}

/**
 * Saves prints as PNG files next to the report (Node.js only). The report keeps the relative path,
 * never the image. A name that is not one the collector builds is refused, so no path can escape
 * the folder.
 */
export class FileScreenshotStore implements ScreenshotStore {
  constructor(private readonly options: FileScreenshotStoreOptions) {}

  async save(name: string, png: Uint8Array): Promise<Result<string>> {
    if (!SAFE_NAME.test(name)) {
      return err({ kind: "blocked", reason: `not a safe screenshot file name: ${name}` });
    }
    const path = join(this.options.directory, name);
    try {
      await mkdir(this.options.directory, { recursive: true });
      await writeFile(path, png);
    } catch (thrown: unknown) {
      const message = thrown instanceof Error ? thrown.message : String(thrown);
      return err({ kind: "unavailable", message: `could not save ${name}: ${message}` });
    }
    return ok(relative(this.options.referenceBase, path).split(sep).join("/"));
  }
}
