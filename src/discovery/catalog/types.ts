import type { VirtualSession } from "@drktgh/virtual";
import type { ProviderBinding } from "../providers.ts";

export interface RequestHeaderTemplate {
  readonly name: string;
  readonly value: string;
  readonly source: string;
  readonly when: string;
}

export interface RequestTemplate {
  readonly method: string | null;
  readonly url: string;
  readonly headers: readonly RequestHeaderTemplate[];
  readonly query?: Readonly<Record<string, unknown>> | null;
  readonly body?: {
    readonly contentType?: string | null;
    readonly kind?: string | null;
    readonly shape?: unknown;
  } | null;
}

export interface OperationMetadata {
  readonly forcePost: boolean;
  readonly keepalive: boolean;
  readonly asLoggedInAccount: boolean;
  readonly getSendVariables: boolean;
  readonly headers: Readonly<Record<string, string>>;
}

export interface RequiredArgumentDef {
  readonly name: string;
  readonly defaultValue: unknown;
  readonly isConditionBoolean: boolean;
}

export interface DiscoveredGraphQLOperation {
  readonly name: string;
  readonly id: string;
  readonly kind: "query" | "mutation" | "subscription";
  readonly url: string;
  readonly chunk: string;
  readonly text?: string | null;
  readonly metadata: OperationMetadata;
  readonly request: RequestTemplate;
  readonly variables?: readonly string[];
  readonly providedVariables?: readonly string[];
  readonly requiredArguments?: readonly RequiredArgumentDef[];
  readonly response?: unknown;
}

export interface DiscoveredRestEndpoint {
  readonly path: string;
  readonly url: string;
  readonly templated: boolean;
  readonly chunk: string;
  readonly request: RequestTemplate;
  readonly requests?: readonly RequestTemplate[];
  readonly response?: unknown;
}

export interface XApiCatalog {
  readonly generatedAt: string;
  readonly origin: string;
  readonly build: string | null;
  readonly entry: string | null;
  readonly entries?: readonly string[];
  readonly startupChunk?: string | null;
  readonly providers?: Readonly<Record<string, ProviderBinding>>;
  readonly graphql: {
    readonly endpoint: string;
    readonly operations: readonly DiscoveredGraphQLOperation[];
    readonly references?: readonly unknown[];
    readonly fragments?: Readonly<Record<string, unknown>>;
  };
  readonly rest: readonly DiscoveredRestEndpoint[];
}

export interface DiscoverCatalogOptions {
  readonly cacheDir?: string;
  readonly catalogPath?: string;
  readonly refresh?: boolean;
  readonly maxAgeMs?: number;
  readonly origin?: string;
  readonly assetBase?: string;
  readonly concurrency?: number;
  readonly fetchHtml?: (url: string) => Promise<string>;
  readonly fetchChunk?: (url: string) => Promise<string | null>;
  /** Optional live `@drktgh/virtual` session for browser-backed entry discovery. */
  readonly session?: VirtualSession;
}
