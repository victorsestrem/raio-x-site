import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { userAgentFor } from "@raio-x-site/adapters";
import {
  createPlaywrightBrowser,
  FileScreenshotStore,
  NodeAddressGuard,
} from "@raio-x-site/adapters/node";

import {
  describeError,
  parseTargetUrl,
  stripControlCharacters,
  type BrowserPage,
  type PageSpeedClient,
  type Ports,
  type Report,
  type Result,
  type TargetUrl,
} from "@raio-x-site/core";
import { renderMarkdown } from "@raio-x-site/report";

import { analyze, type BrowserMode } from "./analyze.js";
import { parseCliArgs, USAGE, type CliOptions, type OutputFormat } from "./args.js";
import { createNodePageSpeed, createNodePorts } from "./node-ports.js";
import { formatSummary } from "./summary.js";

export const EXIT_OK = 0;
export const EXIT_CRITICAL = 1;
export const EXIT_ERROR = 2;

export interface CliIo {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

export interface CliDeps {
  /** Builds the ports. Defaults to the real Node.js adapters. */
  readonly createPorts?: (io: CliIo, version: string) => Ports;
  /** Writes `--out`. Defaults to `fs.writeFileSync`. */
  readonly writeFile?: (path: string, content: string) => void;
  /** Starts the browser for `--full`. Defaults to Playwright, if installed. */
  readonly createBrowser?: (version: string) => Promise<Result<BrowserPage>>;
  /** Where relative paths start. Defaults to `process.cwd()`. */
  readonly cwd?: string;
  /** Where `PAGESPEED_API_KEY` is read. Defaults to `process.env`. */
  readonly env?: Readonly<Record<string, string | undefined>>;
  /** Builds the PageSpeed client from the key. Defaults to Google's API. */
  readonly createPageSpeed?: (apiKey: string, version: string) => Result<PageSpeedClient>;
}

/**
 * The PageSpeed client, when `PAGESPEED_API_KEY` holds a key. Read here, at the edge, and only
 * here: the core never sees the environment. A malformed key is ignored with one line on stderr
 * that does not repeat it.
 */
const pageSpeedFor = (io: CliIo, version: string, deps: CliDeps): PageSpeedClient | null => {
  const apiKey = (deps.env ?? process.env)["PAGESPEED_API_KEY"]?.trim() ?? "";
  if (apiKey === "") return null;
  const created = (deps.createPageSpeed ?? createNodePageSpeed)(apiKey, version);
  if (created.ok) return created.value;
  io.stderr(`Velocidade não conferida: ${describeError(created.error)}.\n`);
  return null;
};

export const readVersion = (): string => {
  const raw: unknown = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  return typeof raw === "object" &&
    raw !== null &&
    "version" in raw &&
    typeof raw.version === "string"
    ? raw.version
    : "0.0.0";
};

/** Characters JSON.stringify leaves raw that a terminal may act on: DEL, C1 controls, bidi, separators. */
const TERMINAL_UNSAFE = /[\u007f-\u009f\u061c\u200e\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

/**
 * JSON output stays lossless (it is for machines) but safe to print: characters a terminal could
 * act on are written as `\uXXXX` escapes, which parse back to the same string.
 */
export const terminalSafeJson = (value: unknown): string =>
  JSON.stringify(value, null, 2).replace(
    TERMINAL_UNSAFE,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

const render = (report: Report, format: OutputFormat): string => {
  switch (format) {
    case "json":
      return `${terminalSafeJson(report)}\n`;
    case "markdown":
      return renderMarkdown(report);
    case "summary":
      return formatSummary(report);
  }
};

const defaultWriteFile = (path: string, content: string): void => {
  writeFileSync(path, content, "utf8");
};

const defaultPorts = (io: CliIo, version: string): Ports =>
  createNodePorts({ version, stderr: io.stderr });

const defaultBrowser = (version: string): Promise<Result<BrowserPage>> =>
  createPlaywrightBrowser({
    guard: new NodeAddressGuard(),
    userAgentSuffix: userAgentFor(version),
  });

interface PrintsFolder {
  /** Where the PNG files go. */
  readonly directory: string;
  /** Where the report is read from: print references are relative to it. */
  readonly referenceBase: string;
}

/**
 * Prints go next to the report: `<folder of --out>/prints`. Without `--out` the report is on the
 * terminal, so they go to `./raio-x-<host>/prints` and are referenced from the current folder.
 */
export const printsFolder = (target: TargetUrl, out: string | null, cwd: string): PrintsFolder => {
  if (out !== null) {
    const referenceBase = dirname(resolve(cwd, out));
    return { directory: join(referenceBase, "prints"), referenceBase };
  }
  const host = target.hostname.toLowerCase().replace(/[^a-z0-9.-]/g, "-");
  return { directory: join(cwd, `raio-x-${host}`, "prints"), referenceBase: cwd };
};

interface BrowserSetup {
  readonly mode: BrowserMode;
  readonly ports: Ports;
  readonly browser: BrowserPage | null;
}

const setUpBrowser = async (
  options: CliOptions,
  target: TargetUrl,
  ports: Ports,
  version: string,
  deps: CliDeps,
): Promise<BrowserSetup> => {
  if (!options.full) return { mode: { kind: "off" }, ports, browser: null };
  const started = await (deps.createBrowser ?? defaultBrowser)(version);
  if (!started.ok) {
    return {
      mode: { kind: "unavailable", reason: describeError(started.error) },
      ports,
      browser: null,
    };
  }
  const folder = printsFolder(target, options.out, deps.cwd ?? process.cwd());
  return {
    mode: { kind: "on" },
    ports: { ...ports, browser: started.value, screenshots: new FileScreenshotStore(folder) },
    browser: started.value,
  };
};

/**
 * The whole CLI as a function: arguments in, exit code out. `bin.ts` only wires it to the process.
 * A bug that throws must never look like "critical finding" (exit 1): it is an error (exit 2).
 */
export const run = async (
  argv: readonly string[],
  io: CliIo,
  deps: CliDeps = {},
): Promise<number> => {
  // Error text can quote the site (a redirect target, a header): stderr never prints it raw.
  const safeIo: CliIo = {
    stdout: io.stdout,
    stderr: (text) => {
      io.stderr(stripControlCharacters(text));
    },
  };
  try {
    return await runUnsafe(argv, safeIo, deps);
  } catch (thrown: unknown) {
    const message = thrown instanceof Error ? thrown.message : String(thrown);
    safeIo.stderr(`Erro inesperado: ${message}\n`);
    return EXIT_ERROR;
  }
};

const runUnsafe = async (argv: readonly string[], io: CliIo, deps: CliDeps): Promise<number> => {
  const args = parseCliArgs(argv);
  const version = readVersion();
  switch (args.kind) {
    case "help":
      io.stdout(USAGE);
      return EXIT_OK;
    case "version":
      io.stdout(`${version}\n`);
      return EXIT_OK;
    case "error":
      io.stderr(`${args.message}\n\n${USAGE}`);
      return EXIT_ERROR;
    case "run":
      break;
  }

  const target = parseTargetUrl(args.options.url);
  if (!target.ok) {
    io.stderr(`Endereço inválido: ${describeError(target.error)}\n`);
    return EXIT_ERROR;
  }

  const pagespeed = pageSpeedFor(io, version, deps);
  const createdPorts = (deps.createPorts ?? defaultPorts)(io, version);
  const basePorts: Ports = pagespeed === null ? createdPorts : { ...createdPorts, pagespeed };
  const setup = await setUpBrowser(args.options, target.value, basePorts, version, deps);
  let analysis: Awaited<ReturnType<typeof analyze>>;
  try {
    analysis = await analyze(target.value, setup.ports, {
      maxPages: args.options.maxPages,
      timeoutMs: args.options.timeoutMs,
      browser: setup.mode,
    });
  } finally {
    await setup.browser?.close();
  }
  if (!analysis.ok) {
    io.stderr(`Não foi possível analisar o site. ${describeError(analysis.error)}\n`);
    return EXIT_ERROR;
  }

  const { report } = analysis.value;
  const output = render(report, args.options.format);
  if (args.options.out === null) {
    io.stdout(output);
  } else {
    try {
      (deps.writeFile ?? defaultWriteFile)(args.options.out, output);
    } catch (thrown: unknown) {
      const message = thrown instanceof Error ? thrown.message : String(thrown);
      io.stderr(`Não foi possível gravar ${args.options.out}: ${message}\n`);
      return EXIT_ERROR;
    }
    io.stdout(`Relatório salvo em ${args.options.out}\n`);
  }
  if (
    report.screenshots.length > 0 &&
    (args.options.out !== null || args.options.format === "summary")
  ) {
    const folder = printsFolder(target.value, args.options.out, deps.cwd ?? process.cwd());
    const shown = relative(deps.cwd ?? process.cwd(), folder.directory) || ".";
    io.stdout(`${String(report.screenshots.length)} prints salvos em ${shown}\n`);
  }
  const critical = report.findings.some((f) => f.status === "failed" && f.severity === "critical");
  return critical ? EXIT_CRITICAL : EXIT_OK;
};
