import type { CatalogIndex } from "../discovery/catalog.ts";
import type { GraphQLCallOptions, RestCallOptions } from "../types.ts";

/** Internal narrow contract passed from {@link TwitterClient} into every namespace module. */
export interface ClientCore {
  readonly isAuthenticated: boolean;
  readonly catalog: CatalogIndex;
  readonly featureFlags: Readonly<Record<string, unknown>>;
  graphql(
    operationNameOrAliases: string | readonly string[],
    options?: GraphQLCallOptions,
  ): Promise<unknown>;
  rest(path: string, options?: RestCallOptions): Promise<unknown>;
}

/** Shared helper extracting nested values cleanly without `any`. */
export function getPath(root: unknown, ...keys: readonly string[]): unknown {
  let cur: unknown = root;
  for (const key of keys) {
    if (!cur || typeof cur !== "object" || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}
