import {
  err,
  ok,
  stripControlCharacters,
  type AddressGuard,
  type DomainError,
  type FieldCategory,
  type FieldData,
  type FieldMetric,
  type HttpClient,
  type PageSpeedAudit,
  type PageSpeedClient,
  type PageSpeedResult,
  type PageSpeedStrategy,
  type PageSpeedTopic,
  type Result,
} from "@raio-x-site/core";
import { z } from "zod";

import { checkUrlIsPublic } from "../net/url-guard.js";

/**
 * `runPagespeed`, as the v5 reference documents it:
 * https://developers.google.com/speed/docs/insights/v5/reference/pagespeedapi/runpagespeed
 */
export const PAGESPEED_ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
/** Google loads the page in a lab and runs Lighthouse on it: tens of seconds is normal. */
export const DEFAULT_PAGESPEED_TIMEOUT_MS = 60_000;
/** The whole Lighthouse JSON is read and then dropped; past this size it is not read at all. */
export const DEFAULT_MAX_PAGESPEED_BYTES = 8 * 1024 * 1024;
/** Google API keys are letters, digits, `-` and `_`; anything else never goes into a URL. */
const KEY_FORMAT = /^[A-Za-z0-9_-]{20,100}$/;
const MAX_DISPLAY_VALUE = 120;
const MAX_URL = 2048;
const HIDDEN = "<chave>";

/**
 * Lighthouse audit ids per topic, newest first. Lighthouse 13 (October 2025) replaced several
 * audits by "insights" (https://developer.chrome.com/blog/lighthouse-13-0); the older ids stay as
 * a fallback for an answer from an older version. The first one present in the answer is used.
 */
export const TOPIC_AUDITS: Readonly<Record<PageSpeedTopic, readonly string[]>> = {
  "page-weight": ["total-byte-weight"],
  images: [
    "image-delivery-insight",
    "uses-optimized-images",
    "modern-image-formats",
    "uses-responsive-images",
  ],
  fonts: ["font-display-insight", "font-display"],
  "unused-javascript": ["unused-javascript"],
  "unused-css": ["unused-css-rules"],
  compression: ["document-latency-insight", "uses-text-compression"],
  cache: ["use-cache-insight", "cache-insight", "uses-long-cache-ttl"],
};

const auditSchema = z.object({
  score: z.number().min(0).max(1).nullable().optional(),
  numericValue: z.number().nonnegative().optional(),
  displayValue: z.string().optional(),
});

const experienceSchema = z.object({
  metrics: z
    .record(
      z.string(),
      z.object({
        percentile: z.number().nonnegative().optional(),
        category: z.string().optional(),
      }),
    )
    .optional(),
  overall_category: z.string().optional(),
  origin_fallback: z.boolean().optional(),
});

/** Only what is kept. Audits are read one by one, so the other ~150 are never validated. */
const responseSchema = z.object({
  loadingExperience: experienceSchema.optional(),
  originLoadingExperience: experienceSchema.optional(),
  lighthouseResult: z.object({
    finalUrl: z.string().max(MAX_URL).optional(),
    finalDisplayedUrl: z.string().max(MAX_URL).optional(),
    lighthouseVersion: z.string().max(30).optional(),
    runtimeError: z
      .object({ code: z.string().optional(), message: z.string().optional() })
      .optional(),
    categories: z
      .object({
        performance: z.object({ score: z.number().min(0).max(1).nullable().optional() }).optional(),
      })
      .optional(),
    audits: z.record(z.string(), z.unknown()).optional(),
  }),
});

const errorSchema = z.object({ error: z.object({ message: z.string().optional() }) });

type Experience = z.infer<typeof experienceSchema>;

const CATEGORIES: Readonly<Record<string, FieldCategory>> = {
  FAST: "fast",
  AVERAGE: "average",
  SLOW: "slow",
};

const categoryOf = (raw: string | undefined): FieldCategory | null =>
  raw === undefined ? null : (CATEGORIES[raw] ?? null);

const fieldMetric = (
  experience: Experience,
  key: string,
  inMilliseconds: boolean,
): FieldMetric | null => {
  const metric = experience.metrics?.[key];
  if (metric === undefined) return null;
  return {
    percentileMs: inMilliseconds && metric.percentile !== undefined ? metric.percentile : null,
    category: categoryOf(metric.category),
  };
};

const hasMetrics = (experience: Experience | undefined): experience is Experience =>
  experience?.metrics !== undefined && Object.keys(experience.metrics).length > 0;

/** Real visitors of the page, or of the whole site when Google says it fell back to it. */
const fieldData = (
  page: Experience | undefined,
  origin: Experience | undefined,
): FieldData | null => {
  const [experience, scope] = hasMetrics(page)
    ? [page, page.origin_fallback === true ? ("origin" as const) : ("page" as const)]
    : hasMetrics(origin)
      ? [origin, "origin" as const]
      : [null, null];
  if (experience === null) return null;
  return {
    scope,
    overall: categoryOf(experience.overall_category),
    lcp: fieldMetric(experience, "LARGEST_CONTENTFUL_PAINT_MS", true),
    inp: fieldMetric(experience, "INTERACTION_TO_NEXT_PAINT", true),
    cls: fieldMetric(experience, "CUMULATIVE_LAYOUT_SHIFT_SCORE", false),
  };
};

const cut = (text: string, max: number): string => {
  const clean = stripControlCharacters(text).replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

type Audit = z.infer<typeof auditSchema>;

const readAudit = (audits: Readonly<Record<string, unknown>>, id: string): Audit | null => {
  if (!Object.hasOwn(audits, id)) return null;
  const parsed = auditSchema.safeParse(audits[id]);
  return parsed.success ? parsed.data : null;
};

const ratedAudits = (audits: Readonly<Record<string, unknown>>): PageSpeedAudit[] =>
  (Object.keys(TOPIC_AUDITS) as PageSpeedTopic[]).flatMap((topic) => {
    for (const auditId of TOPIC_AUDITS[topic]) {
      const audit = readAudit(audits, auditId);
      if (audit === null) continue;
      if (audit.score === null || audit.score === undefined) return [];
      return [
        {
          topic,
          auditId,
          score: audit.score,
          displayValue:
            audit.displayValue === undefined || audit.displayValue.trim() === ""
              ? null
              : cut(audit.displayValue, MAX_DISPLAY_VALUE),
        },
      ];
    }
    return [];
  });

const httpUrl = (raw: string | undefined): string | null => {
  if (raw === undefined) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
};

/** Turns one answer into the compact result, or says why it cannot be used. */
export const parsePageSpeedAnswer = (
  json: unknown,
  strategy: PageSpeedStrategy,
): Result<PageSpeedResult> => {
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) {
    return err({ kind: "unavailable", message: "o PageSpeed respondeu num formato inesperado" });
  }
  const { lighthouseResult: lighthouse } = parsed.data;
  const score = lighthouse.categories?.performance?.score ?? null;
  if (score === null) {
    const code = lighthouse.runtimeError?.code ?? "";
    return err({
      kind: "unavailable",
      message: /^[A-Z_]{1,60}$/.test(code)
        ? `o Google não conseguiu medir a página (${code})`
        : "o Google não conseguiu medir a página",
    });
  }
  const audits = lighthouse.audits ?? {};
  const numeric = (id: string): number | null => readAudit(audits, id)?.numericValue ?? null;
  return ok({
    strategy,
    finalUrl: httpUrl(lighthouse.finalUrl ?? lighthouse.finalDisplayedUrl),
    lighthouseVersion:
      lighthouse.lighthouseVersion !== undefined &&
      /^\d+(\.\d+){0,3}$/.test(lighthouse.lighthouseVersion)
        ? lighthouse.lighthouseVersion
        : null,
    lab: {
      score: Math.round(score * 100),
      lcpMs: numeric("largest-contentful-paint"),
      cls: numeric("cumulative-layout-shift"),
      totalBytes: numeric("total-byte-weight"),
    },
    audits: ratedAudits(audits),
    field: fieldData(parsed.data.loadingExperience, parsed.data.originLoadingExperience),
  });
};

export interface PageSpeedClientOptions {
  /** A polite HTTP client whose body limit is at least `maxBytes`. */
  readonly http: HttpClient;
  /** Resolves the analyzed host: Google is only asked about a public address. */
  readonly guard: AddressGuard;
  /** Read by the edge from `PAGESPEED_API_KEY`; never logged, never returned. */
  readonly apiKey: string;
  readonly timeoutMs?: number;
  readonly maxBytes?: number;
}

/**
 * Builds the client, or refuses a key that is not shaped like one. The message never repeats it.
 */
export const createPageSpeedClient = (options: PageSpeedClientOptions): Result<PageSpeedClient> =>
  KEY_FORMAT.test(options.apiKey)
    ? ok(new GooglePageSpeedClient(options))
    : err({
        kind: "invalid-url",
        reason:
          "PAGESPEED_API_KEY não parece uma chave do Google (só letras, números, “-” e “_”, de 20 a 100)",
      });

/**
 * PageSpeed Insights through the polite HTTP client: one `GET` per strategy, category performance,
 * results in Portuguese. The key travels only in the `key` parameter and is cut out of every text
 * this class returns.
 */
class GooglePageSpeedClient implements PageSpeedClient {
  constructor(private readonly options: PageSpeedClientOptions) {}

  async analyze(url: string, strategy: PageSpeedStrategy): Promise<Result<PageSpeedResult>> {
    const target = checkUrlIsPublic(url);
    if (!target.ok) return target;
    const guarded = await this.options.guard.assertPublic(target.value.hostname);
    if (!guarded.ok) return guarded;

    const request = new URL(PAGESPEED_ENDPOINT);
    request.searchParams.set("url", target.value.href);
    request.searchParams.set("strategy", strategy);
    request.searchParams.set("category", "performance");
    request.searchParams.set("locale", "pt-BR");
    request.searchParams.set("key", this.options.apiKey);

    const timeoutMs = this.options.timeoutMs ?? DEFAULT_PAGESPEED_TIMEOUT_MS;
    const response = await this.options.http.request({
      url: request.href,
      method: "GET",
      headers: { accept: "application/json" },
      timeoutMs,
    });
    if (!response.ok) return err(this.#hide(response.error));
    const { status, body, bodyTruncated } = response.value;
    if (status !== 200) return err(this.#hide(statusError(status, body)));
    const maxBytes = this.options.maxBytes ?? DEFAULT_MAX_PAGESPEED_BYTES;
    if (bodyTruncated || body.length > maxBytes) {
      return err({
        kind: "unavailable",
        message: `a resposta do PageSpeed passou de ${String(Math.round(maxBytes / 1024 / 1024))} MB`,
      });
    }
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return err({ kind: "unavailable", message: "o PageSpeed respondeu algo que não é JSON" });
    }
    return parsePageSpeedAnswer(json, strategy);
  }

  /** Every text that leaves this class goes through here: the key never does. */
  #hide(error: DomainError): DomainError {
    const key = this.options.apiKey;
    const clean = (text: string): string =>
      text
        .replaceAll(key, HIDDEN)
        .replaceAll(encodeURIComponent(key), HIDDEN)
        .replace(/([?&]key=)[^&\s#]*/gi, `$1${HIDDEN}`);
    switch (error.kind) {
      case "invalid-url":
        return { kind: error.kind, reason: clean(error.reason) };
      case "blocked":
        return { kind: error.kind, reason: clean(error.reason) };
      case "check-failed":
        return { kind: error.kind, checkId: error.checkId, message: clean(error.message) };
      case "network":
      case "unavailable":
        return { kind: error.kind, message: clean(error.message) };
      case "timeout":
        return error;
    }
  }
}

/** What Google said, when it said it in the usual `{ error: { message } }` shape. */
const googleMessage = (body: string): string => {
  try {
    const parsed = errorSchema.safeParse(JSON.parse(body));
    const message = parsed.success ? parsed.data.error.message : undefined;
    return message === undefined || message.trim() === "" ? "" : `: ${cut(message, 200)}`;
  } catch {
    return "";
  }
};

/**
 * `blocked` for answers that will be the same on the next call (key refused, quota), so the caller
 * does not ask again; `unavailable` for the rest.
 */
const statusError = (status: number, body: string): DomainError => {
  const code = String(status);
  if (status === 401 || status === 403) {
    return {
      kind: "blocked",
      reason: `o Google recusou a chave ou a API não está ativada no projeto (${code})`,
    };
  }
  if (status === 429) {
    return { kind: "blocked", reason: `o limite de pedidos do PageSpeed acabou (${code})` };
  }
  if (status === 400) {
    return {
      kind: "unavailable",
      message: `o PageSpeed não aceitou o pedido (${code})${googleMessage(body)}`,
    };
  }
  return {
    kind: "unavailable",
    message:
      status >= 500
        ? `o PageSpeed está com erro do lado do Google (${code})`
        : `o PageSpeed respondeu ${code}`,
  };
};
