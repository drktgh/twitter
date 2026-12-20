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

  constructor(
    message: string,
    init: {
      readonly status: number;
      readonly url: string;
      readonly errors?: readonly GraphQLErrorEntry[];
      readonly body?: unknown;
      readonly cause?: unknown;
    },
  ) {
    super(message, "TWITTER_API_ERROR", { cause: init.cause });
    this.name = "TwitterApiError";
    this.status = init.status;
    this.url = init.url;
    this.errors = init.errors ?? [];
    this.body = init.body;
  }

  /** True when the server likely rejected a stale persisted query ID. */
  get isLikelyStaleOperation(): boolean {
    if (this.status === 404 || this.status === 400) return true;
    return this.errors.some((err) => {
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
