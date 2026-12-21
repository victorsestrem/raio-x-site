import { parseArgs } from "node:util";

import { MAX_PAGES_LIMIT } from "@raio-x-site/collector";
import { z } from "zod";

export type OutputFormat = "summary" | "json" | "markdown";

export interface CliOptions {
  readonly url: string;
  readonly format: OutputFormat;
  /** File to write the report to, instead of the terminal. */
  readonly out: string | null;
  readonly maxPages: number;
  readonly timeoutMs: number;
  /** Also open the pages in a real browser: prints in six sizes, mobile and front-end checks. */
  readonly full: boolean;
}

export type ParsedArgs =
  | { readonly kind: "run"; readonly options: CliOptions }
  | { readonly kind: "help" }
  | { readonly kind: "version" }
  | { readonly kind: "error"; readonly message: string };

export const USAGE = `Uso: raio-x-site <endereço> [opções]

Analisa um site usando só o que qualquer visitante vê: SEO, segurança visível,
links quebrados e de que o site é feito. Com --full, abre também as páginas num
navegador de verdade: prints em seis tamanhos, celular e erros do front.

Opções:
  --full             abre as páginas num navegador (precisa do Playwright: veja o README)
  --md               relatório completo em Markdown (para GitHub, e-mail, documento)
  --json             relatório completo em JSON (para programas)
  --out <arquivo>    grava o relatório no arquivo em vez de mostrar na tela
  --max-pages <n>    quantas páginas ler, a inicial incluída (1 a ${String(MAX_PAGES_LIMIT)}, padrão ${String(MAX_PAGES_LIMIT)})
  --timeout <seg>    prazo de cada pedido, em segundos (1 a 60, padrão 10)
  -h, --help         mostra esta ajuda
  -v, --version      mostra a versão

Velocidade: precisa de uma chave grátis do PageSpeed Insights, do Google, na
variável PAGESPEED_API_KEY (passo a passo no README). Sem ela, a área sai como
"não conferido" e o resto roda igual.

Saída: 0 sem problema crítico · 1 achou problema crítico · 2 erro (endereço inválido, site fora do ar…)

Exemplo:
  raio-x-site exemplo.com.br
  raio-x-site exemplo.com.br --md --out relatorio.md
  raio-x-site exemplo.com.br --full --md --out relatorio/relatorio.md
  PAGESPEED_API_KEY=<sua chave> raio-x-site exemplo.com.br
`;

const optionsSchema = z.object({
  url: z.string(),
  json: z.boolean(),
  md: z.boolean(),
  full: z.boolean(),
  out: z.string().trim().min(1, "--out precisa do nome de um arquivo").optional(),
  maxPages: z.coerce
    .number({ error: "--max-pages precisa ser um número" })
    .int("--max-pages precisa ser um número inteiro")
    .min(1, "--max-pages vai de 1 a 15")
    .max(MAX_PAGES_LIMIT, "--max-pages vai de 1 a 15"),
  timeoutSeconds: z.coerce
    .number({ error: "--timeout precisa ser um número" })
    .min(1, "--timeout vai de 1 a 60 segundos")
    .max(60, "--timeout vai de 1 a 60 segundos"),
});

/** Validates the command line at the edge; nothing past this point sees raw arguments. */
export const parseCliArgs = (argv: readonly string[]): ParsedArgs => {
  let parsed: ReturnType<typeof parseRaw>;
  try {
    parsed = parseRaw(argv);
  } catch (thrown: unknown) {
    return { kind: "error", message: thrown instanceof Error ? thrown.message : String(thrown) };
  }
  const { values, positionals } = parsed;
  if (values.help) return { kind: "help" };
  if (values.version) return { kind: "version" };
  if (positionals.length !== 1) {
    return {
      kind: "error",
      message: positionals.length === 0 ? "Falta o endereço do site." : "Passe um endereço só.",
    };
  }

  const checked = optionsSchema.safeParse({
    url: positionals[0],
    json: values.json,
    md: values.md,
    full: values.full,
    out: values.out,
    maxPages: values["max-pages"] ?? MAX_PAGES_LIMIT,
    timeoutSeconds: values.timeout ?? 10,
  });
  if (!checked.success) {
    return { kind: "error", message: checked.error.issues[0]?.message ?? "Opção inválida." };
  }
  const { url, json, md, full, out, maxPages, timeoutSeconds } = checked.data;
  if (json && md) return { kind: "error", message: "Use --json ou --md, não os dois." };
  return {
    kind: "run",
    options: {
      url,
      format: json ? "json" : md ? "markdown" : "summary",
      out: out ?? null,
      maxPages,
      timeoutMs: Math.round(timeoutSeconds * 1000),
      full,
    },
  };
};

const parseRaw = (argv: readonly string[]) =>
  parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: true,
    options: {
      json: { type: "boolean", default: false },
      md: { type: "boolean", default: false },
      full: { type: "boolean", default: false },
      out: { type: "string" },
      "max-pages": { type: "string" },
      timeout: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
  });
