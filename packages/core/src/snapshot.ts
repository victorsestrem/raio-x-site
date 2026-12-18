/**
 * What the collectors saw, frozen in time. Checks are pure functions over a snapshot, which is what
 * makes them testable offline with a saved fixture. Fields grow as new collectors land.
 */
export interface PageSnapshot {
  readonly url: string;
  readonly status: number;
  /** Header names lower-cased. */
  readonly headers: Readonly<Record<string, string>>;
  readonly html: string;
}

export interface SiteSnapshot {
  /** Normalized URL the analysis started from (see `parseTargetUrl`). */
  readonly targetUrl: string;
  /** ISO 8601 timestamp of the collection. */
  readonly collectedAt: string;
  readonly pages: readonly PageSnapshot[];
}
