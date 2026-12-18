/**
 * A typed alternative to throwing: domain operations return `Result` so that callers must handle
 * failure explicitly. Exceptions are reserved for programmer errors.
 */
export type Result<T, E = DomainError> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/** Errors the domain knows about. Discriminated by `kind`. */
export type DomainError =
  | { readonly kind: "invalid-url"; readonly reason: string }
  | { readonly kind: "check-failed"; readonly checkId: string; readonly message: string }
  | { readonly kind: "network"; readonly message: string }
  | { readonly kind: "timeout"; readonly afterMs: number }
  | { readonly kind: "unavailable"; readonly message: string }
  /** Refused on purpose: private address (SSRF), forbidden path or a host that is not public. */
  | { readonly kind: "blocked"; readonly reason: string };
