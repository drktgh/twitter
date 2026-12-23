import type { CatalogIndex } from "../discovery/catalog/index.ts";
import type { TwitterLogger } from "../logger.ts";
import type { GraphQLCallOptions, RestCallOptions, SseEvent, StreamRequest } from "../types.ts";

/** Internal narrow contract passed from {@link TwitterClient} into every namespace module. */
export interface ClientCore {
  readonly isAuthenticated: boolean;
  readonly catalog: CatalogIndex;
  readonly featureFlags: Readonly<Record<string, unknown>>;
  readonly logger: TwitterLogger;
  graphql(
    operationNameOrAliases: string | readonly string[],
    options?: GraphQLCallOptions,
  ): Promise<unknown>;
  rest(path: string, options?: RestCallOptions): Promise<unknown>;
  grpcWeb(
    options: import("../runtime/grpc-web.ts").GrpcWebCallOptions,
  ): Promise<import("../runtime/grpc-web.ts").DecodedGrpcWebResponse>;
  streamNdjson<T = unknown>(req: StreamRequest): AsyncGenerator<T, void, void>;
  streamSse(req: StreamRequest): AsyncGenerator<SseEvent, void, void>;
  openWebSocket(
    url: string,
    options?: {
      readonly headers?: Readonly<Record<string, string>>;
      readonly protocols?: string | readonly string[];
    },
  ): Promise<WebSocket>;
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
