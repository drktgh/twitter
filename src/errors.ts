import {
  BOUNCER_ERROR_CODES,
  EDIT_INELIGIBLE_ERROR_CODES,
  FATAL_AUTH_ERROR_CODES,
  FATAL_LOGOUT_ERROR_CODES,
  RATE_LIMIT_ERROR_CODES,
  SUSPENDED_ERROR_CODES,
  XErrorCode,
  getXErrorName,
} from "./error-codes.ts";

/** Parsed HTTP rate-limit headers returned by X's API. */
export interface RateLimitInfo {
  readonly limit: number | null;
  readonly remaining: number | null;
  readonly resetAt: number | null;
  readonly retryAfterMs: number | null;
}

function getHeaderCI(
  headers: Readonly<Record<string, string>>,
  target: string,
): string | undefined {
  const lower = target.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

function parseFiniteInt(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? Math.trunc(num) : null;
}

/** Parse X rate-limit and `retry-after` headers case-insensitively. */
export function parseRateLimitHeaders(headers: Readonly<Record<string, string>>): RateLimitInfo {
  const limit = parseFiniteInt(getHeaderCI(headers, "x-rate-limit-limit"));
  const remaining = parseFiniteInt(getHeaderCI(headers, "x-rate-limit-remaining"));
  const resetAt = parseFiniteInt(getHeaderCI(headers, "x-rate-limit-reset"));

  let retryAfterMs: number | null = null;
  const retryAfterRaw = getHeaderCI(headers, "retry-after")?.trim();
  if (retryAfterRaw) {
    const secs = Number(retryAfterRaw);
    if (Number.isFinite(secs) && secs >= 0) {
      retryAfterMs = Math.round(secs * 1000);
    } else {
      const dateMs = Date.parse(retryAfterRaw);
      if (Number.isFinite(dateMs)) {
        retryAfterMs = Math.max(0, dateMs - Date.now());
      }
    }
  }

  return { limit, remaining, resetAt, retryAfterMs };
}

/** Base error thrown by `@drktgh/twitter`. */
export class TwitterError extends Error {
  readonly code: string;

  constructor(message: string, code = "TWITTER_ERROR", options?: { readonly cause?: unknown }) {
    super(message, options);
    this.name = "TwitterError";
    this.code = code;
  }
}

/** Authentication, cookie, CSRF, Castle, or Jetfuel login error. */
export class TwitterAuthError extends TwitterError {
  constructor(message: string, options?: { readonly cause?: unknown }) {
    super(message, "TWITTER_AUTH_ERROR", options);
    this.name = "TwitterAuthError";
  }
}

/** Structured GraphQL error entry returned by X's API. */
export interface GraphQLErrorEntry {
  readonly message: string;
  readonly code?: number;
  readonly kind?: string;
  readonly name?: string;
  readonly source?: string;
  readonly path?: readonly (string | number)[];
  readonly bounceLocation?: string;
  readonly bounceNotSuppressible?: boolean;
  readonly traceId?: string;
  readonly retryable?: boolean;
  readonly retryAfter?: number;
}

const DELEGATE_BOUNCE_PATH = "/i/bouncer/static?view=teams_contributee_bounced";
const DELEGATE_NOT_SUPPORTED_LOCKED = "/i/delegate/not-supported?reason=locked";

function httpStatusFallbackCode(status: number): number | null {
  if (status === 401 || status === 403) return XErrorCode.GenericAccessDenied;
  if (status === 404) return XErrorCode.GenericNotFound;
  if (status === 429) return XErrorCode.RateLimitExceeded;
  return null;
}

/** HTTP or GraphQL API failure returned by X's servers. */
export class TwitterApiError extends TwitterError {
  readonly status: number;
  readonly url: string;
  readonly errors: readonly GraphQLErrorEntry[];
  readonly body: unknown;
  readonly rateLimit?: RateLimitInfo;

  constructor(
    message: string,
    init: {
      readonly status: number;
      readonly url: string;
      readonly errors?: readonly GraphQLErrorEntry[];
      readonly body?: unknown;
      readonly rateLimit?: RateLimitInfo;
      readonly cause?: unknown;
    },
    errorCode = "TWITTER_API_ERROR",
  ) {
    super(message, errorCode, { cause: init.cause });
    this.name = "TwitterApiError";
    this.status = init.status;
    this.url = init.url;
    this.errors = init.errors ?? [];
    this.body = init.body;
    this.rateLimit = init.rateLimit;
  }

  /** Primary numeric X API error code (with HTTP status fallback matching `x-web`). */
  get primaryCode(): number | null {
    const first = this.errors.find((e) => typeof e.code === "number")?.code;
    return first ?? httpStatusFallbackCode(this.status);
  }

  /** Canonical `x-web` symbol name for {@link primaryCode}, or `null` if unknown. */
  get errorName(): string | null {
    const code = this.primaryCode;
    return code === null ? null : getXErrorName(code);
  }

  /** True when any structured error entry carries the given numeric X error code. */
  hasCode(code: number): boolean {
    if (this.errors.some((e) => e.code === code)) return true;
    return this.errors.length === 0 && httpStatusFallbackCode(this.status) === code;
  }

  /** True when the session token must be logged out (codes `89`, `220`). */
  get requiresLogout(): boolean {
    return this.errors.some((e) => e.code !== undefined && FATAL_LOGOUT_ERROR_CODES.has(e.code));
  }

  /** True when the error represents a fatal auth/session failure (codes `32`, `89`, `215`, `220`). */
  get isFatalAuth(): boolean {
    return this.errors.some((e) => e.code !== undefined && FATAL_AUTH_ERROR_CODES.has(e.code));
  }

  /** True when the account hit a Bouncer / read-only lock challenge (codes `326`, `445`). */
  get isBounced(): boolean {
    return this.errors.some((e) => e.code !== undefined && BOUNCER_ERROR_CODES.has(e.code));
  }

  /** Normalized Bouncer destination path (rewriting `teams_contributee_bounced`), or `null`. */
  get bounceLocation(): string | null {
    if (!this.isBounced) return null;
    const raw =
      this.errors.find((e) => typeof e.bounceLocation === "string" && e.bounceLocation.length > 0)
        ?.bounceLocation ?? "/account/access";
    if (raw.startsWith(DELEGATE_BOUNCE_PATH)) {
      return DELEGATE_NOT_SUPPORTED_LOCKED;
    }
    return raw;
  }

  /** True when the server marked the Bouncer redirect as non-suppressible. */
  get bounceNotSuppressible(): boolean {
    return this.errors.some((e) => e.bounceNotSuppressible === true);
  }

  /** True when the action requires password re-verification (code `410`). */
  get needsPasswordVerification(): boolean {
    return this.hasCode(XErrorCode.PasswordVerificationRequired);
  }

  /** True when the action is disallowed while acting as a delegate account (code `90`). */
  get isDelegateNotPermitted(): boolean {
    return this.hasCode(XErrorCode.ContributionNotPermitted);
  }

  /** True when a tweet edit failed due to eligibility, expiry, or staleness. */
  get isEditIneligible(): boolean {
    return this.errors.some((e) => e.code !== undefined && EDIT_INELIGIBLE_ERROR_CODES.has(e.code));
  }

  /** True when the account exceeded its daily post limit (code `501`). */
  get isDailyPostLimit(): boolean {
    return this.hasCode(XErrorCode.DailyPostLimitExceeded);
  }

  /** True when the acting account is suspended or inactive (codes `64`, `141`, `159`). */
  get isSuspended(): boolean {
    return this.errors.some((e) => e.code !== undefined && SUSPENDED_ERROR_CODES.has(e.code));
  }

  /** True when rate limited by HTTP `429` or X error codes `88`, `344`, `501`. */
  get isRateLimited(): boolean {
    if (this.status === 429) return true;
    return this.errors.some((e) => e.code !== undefined && RATE_LIMIT_ERROR_CODES.has(e.code));
  }

  /** True when GraphQL extensions match `x-web`'s client validation predicate (`ZP`). */
  get isClientValidationError(): boolean {
    return this.errors.some(
      (e) =>
        e.source === "Client" && (e.kind === "Validation" || e.name === "BadRequestError"),
    );
  }

  /** True when the server likely rejected a stale persisted query ID. */
  get isLikelyStaleOperation(): boolean {
    const matchesStaleError = this.errors.some((err) => {
      const msg = err.message.toLowerCase();
      return (
        msg.includes("persisted") ||
        msg.includes("queryid") ||
        msg.includes("query id") ||
        msg.includes("unknown operation") ||
        msg.includes("operation not found") ||
        msg.includes("cannot query field") ||
        err.code === 34
      );
    });
    if (matchesStaleError) return true;

    if (this.status === 404 && this.url.includes("/graphql/")) {
      return this.errors.length === 0;
    }

    return false;
  }
}

/** Rate-limit error (HTTP `429`) carrying parsed reset/retry headers. */
export class TwitterRateLimitError extends TwitterApiError {
  override readonly rateLimit: RateLimitInfo;

  constructor(
    message: string,
    init: {
      readonly status?: number;
      readonly url: string;
      readonly errors?: readonly GraphQLErrorEntry[];
      readonly body?: unknown;
      readonly rateLimit: RateLimitInfo;
      readonly cause?: unknown;
    },
  ) {
    super(
      message,
      {
        status: init.status ?? 429,
        url: init.url,
        errors: init.errors,
        body: init.body,
        rateLimit: init.rateLimit,
        cause: init.cause,
      },
      "TWITTER_RATE_LIMIT_ERROR",
    );
    this.name = "TwitterRateLimitError";
    this.rateLimit = init.rateLimit;
  }
}

/** Dynamic catalog discovery or unknown operation lookup error. */
export class TwitterCatalogError extends TwitterError {
  readonly suggestions: readonly string[];

  constructor(
    message: string,
    options?: { readonly suggestions?: readonly string[]; readonly cause?: unknown },
  ) {
    super(message, "TWITTER_CATALOG_ERROR", { cause: options?.cause });
    this.name = "TwitterCatalogError";
    this.suggestions = options?.suggestions ?? [];
  }
}
