import type { TwitterLogger } from "./logger.ts";
import type { TimelinePage } from "./models/types.ts";

/** Options controlling cursor-based pagination helpers. */
export interface PaginateOptions {
  /** Maximum number of pages to fetch. */
  readonly maxPages?: number;
  /** Maximum total number of items to yield/collect. */
  readonly maxItems?: number;
  /**
   * Maximum consecutive empty pages (`items.length === 0`) before stopping.
   * Guards against X endpoints (such as `UserVideoTimeline`) that emit a fresh
   * bottom cursor on empty end-of-timeline pages.
   * @defaultValue `2`
   */
  readonly maxEmptyPages?: number;
  /** Optional starting cursor. */
  readonly initialCursor?: string;
  /** Pagination direction. @defaultValue `"bottom"` */
  readonly direction?: "bottom" | "top";
  /** Optional cancellation signal checked between pages. */
  readonly signal?: AbortSignal;
  readonly logger?: TwitterLogger;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  const reason = signal.reason;
  if (reason instanceof Error) throw reason;
  throw new Error(typeof reason === "string" ? reason : "Pagination aborted");
}

/**
 * Iterate pages of any cursor-paginated timeline endpoint until cursors stop advancing,
 * a limit (`maxPages` / `maxItems`) is reached, or `signal` aborts.
 */
export async function* paginate<T>(
  fetchPage: (cursor: string | undefined) => Promise<TimelinePage<T>>,
  options: PaginateOptions = {},
): AsyncGenerator<TimelinePage<T>, void, void> {
  const maxPages = options.maxPages ?? Number.POSITIVE_INFINITY;
  const maxItems = options.maxItems ?? Number.POSITIVE_INFINITY;
  const maxEmptyPages = options.maxEmptyPages ?? 2;
  const direction = options.direction ?? "bottom";
  const seenCursors = new Set<string>();

  let cursor = options.initialCursor;
  if (cursor) seenCursors.add(cursor);
  let pages = 0;
  let itemCount = 0;
  let consecutiveEmptyPages = 0;

  while (pages < maxPages && itemCount < maxItems) {
    throwIfAborted(options.signal);
    const page = await fetchPage(cursor);
    pages += 1;
    itemCount += page.items.length;
    if (page.items.length === 0) {
      consecutiveEmptyPages += 1;
    } else {
      consecutiveEmptyPages = 0;
    }
    yield page;

    if (pages >= maxPages || itemCount >= maxItems) return;
    if (consecutiveEmptyPages >= maxEmptyPages) return;
    const nextCursor = direction === "top" ? page.cursorTop : page.cursorBottom;
    if (!nextCursor || seenCursors.has(nextCursor)) return;
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }
}

/**
 * Collect items across multiple cursor-paginated pages (deduplicating items with string `id`).
 */
export async function collectPages<T>(
  fetchPage: (cursor: string | undefined) => Promise<TimelinePage<T>>,
  options: PaginateOptions = {},
): Promise<readonly T[]> {
  const maxItems = options.maxItems ?? Number.POSITIVE_INFINITY;
  const out: T[] = [];
  const seenIds = new Set<string>();

  for await (const page of paginate(fetchPage, options)) {
    for (const item of page.items) {
      if (out.length >= maxItems) return out;
      if (
        item &&
        typeof item === "object" &&
        "id" in item &&
        typeof (item as { readonly id: unknown }).id === "string"
      ) {
        const id = (item as { readonly id: string }).id;
        if (id) {
          if (seenIds.has(id)) continue;
          seenIds.add(id);
        }
      }
      out.push(item);
    }
    if (out.length >= maxItems) return out;
  }

  return out;
}
