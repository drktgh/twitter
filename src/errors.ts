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
  readonly path?: readonly (string | number)[];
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
