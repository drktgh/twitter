import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve, sep } from "node:path";

function resolveContainedPath(baseDir: string, relPath: string): string | null {
  const base = resolve(baseDir);
  const candidate = resolve(base, relPath.replace(/^\/+/, ""));
  if (candidate !== base && !candidate.startsWith(`${base}${sep}`)) {
    return null;
  }
  return candidate;
}
import { TwitterCatalogError } from "../../errors.ts";
import type { ProviderBinding } from "../providers.ts";
import {
  STARTUP_CHUNK_FILENAME_PATTERN,
  extractOperationArgsFromSource,
  extractProviderBindings,
  isRelevantProviderChunk,
} from "./discover.ts";
import type {
  DiscoveredGraphQLOperation,
  DiscoveredRestEndpoint,
  RequiredArgumentDef,
  XApiCatalog,
} from "./types.ts";

/** Indexed view over an {@link XApiCatalog} with alias fallback and lazy chunk enrichment. */
export class CatalogIndex {
  readonly raw: XApiCatalog;
  private readonly exactOps = new Map<string, DiscoveredGraphQLOperation>();
  private readonly lowerOps = new Map<string, DiscoveredGraphQLOperation>();
  private readonly restByPath = new Map<string, DiscoveredRestEndpoint>();
  private readonly bundlesDir: string | null;
  private cachedBindings: Record<string, ProviderBinding> | null = null;
  private readonly enrichedCache = new Map<
    string,
    {
      readonly variables: readonly string[];
      readonly providedVariables: readonly string[];
      readonly requiredArguments: readonly RequiredArgumentDef[];
    }
  >();

  constructor(catalog: XApiCatalog, options?: { readonly cacheDir?: string }) {
    this.raw = catalog;
    this.bundlesDir = options?.cacheDir ? join(resolve(options.cacheDir), "api-bundles") : null;
    if (catalog.providers !== undefined) {
      this.cachedBindings = { ...catalog.providers };
    }
    for (const op of catalog.graphql.operations) {
      this.exactOps.set(op.name, op);
      this.lowerOps.set(op.name.toLowerCase(), op);
    }
    for (const ep of catalog.rest) {
      this.restByPath.set(ep.path, ep);
    }
  }

  /** Return AST-discovered Relay provider bindings (lazily scanning cached bundles if needed). */
  getProviderBindings(): Readonly<Record<string, ProviderBinding>> {
    if (this.cachedBindings) return this.cachedBindings;
    if (!this.bundlesDir || this.exactOps.size === 0 || !existsSync(this.bundlesDir)) {
      this.cachedBindings = {};
      return this.cachedBindings;
    }
    const assetsDir = join(this.bundlesDir, "assets");
    if (!existsSync(assetsDir)) {
      this.cachedBindings = {};
      return this.cachedBindings;
    }
    const relevant = new Map<string, string>();
    try {
      for (const file of readdirSync(assetsDir)) {
        if (!file.endsWith(".js")) continue;
        const full = join(assetsDir, file);
        const src = readFileSync(full, "utf8");
        if (
          isRelevantProviderChunk(src) ||
          (src.includes("Shared chunk ") && src.includes("was not registered"))
        ) {
          relevant.set(`assets/${file}`, src);
        }
      }
      this.cachedBindings = extractProviderBindings(relevant);
    } catch {
      this.cachedBindings = {};
    }
    return this.cachedBindings;
  }

  /** Return the cached startup bundle source if available on disk. */
  readStartupBundleSource(): string | null {
    if (!this.bundlesDir) return null;
    if (this.raw.startupChunk) {
      const explicit = resolveContainedPath(this.bundlesDir, this.raw.startupChunk);
      if (explicit && existsSync(explicit)) {
        return readFileSync(explicit, "utf8");
      }
    }
    for (const dir of [this.bundlesDir, join(this.bundlesDir, "assets")]) {
      if (!existsSync(dir)) continue;
      try {
        const startupFile = readdirSync(dir).find((f) => STARTUP_CHUNK_FILENAME_PATTERN.test(f));
        if (startupFile) return readFileSync(join(dir, startupFile), "utf8");
      } catch {
        // Try next directory
      }
    }
    return null;
  }

  /** Look up a GraphQL operation by exact name or ordered fallback aliases. */
  getOperation(nameOrAliases: string | readonly string[]): DiscoveredGraphQLOperation | null {
    const names = typeof nameOrAliases === "string" ? [nameOrAliases] : nameOrAliases;
    for (const name of names) {
      const exact = this.exactOps.get(name);
      if (exact) return this.withEnrichedArgs(exact);
    }
    for (const name of names) {
      const lower = this.lowerOps.get(name.toLowerCase());
      if (lower) return this.withEnrichedArgs(lower);
    }
    return null;
  }

  /** Resolve a GraphQL operation or throw {@link TwitterCatalogError} with close suggestions. */
  requireOperation(nameOrAliases: string | readonly string[]): DiscoveredGraphQLOperation {
    const found = this.getOperation(nameOrAliases);
    if (found) return found;

    const names = typeof nameOrAliases === "string" ? [nameOrAliases] : nameOrAliases;
    const first = names[0] ?? "";
    const needle = first.toLowerCase();
    const suggestions = [...this.exactOps.keys()]
      .filter((name) => name.toLowerCase().includes(needle.slice(0, 6)))
      .slice(0, 8);

    throw new TwitterCatalogError(
      `GraphQL operation not found in discovered catalog: ${names.join(" | ")}`,
      { suggestions },
    );
  }

  /** Look up a discovered REST endpoint by exact path or prefix match. */
  getRestEndpoint(pathPattern: string): DiscoveredRestEndpoint | null {
    const exact = this.restByPath.get(pathPattern);
    if (exact) return exact;
    for (const ep of this.raw.rest) {
      if (ep.path === pathPattern || ep.path.startsWith(`${pathPattern}?`)) {
        return ep;
      }
    }
    return null;
  }

  /** Substring search across discovered GraphQL operations and REST endpoints. */
  search(query: string): {
    readonly graphql: readonly DiscoveredGraphQLOperation[];
    readonly rest: readonly DiscoveredRestEndpoint[];
  } {
    const q = query.toLowerCase();
    return {
      graphql: [...this.exactOps.values()].filter((op) => op.name.toLowerCase().includes(q)),
      rest: this.raw.rest.filter((ep) => ep.path.toLowerCase().includes(q)),
    };
  }

  /** Merge additional discovered operations (e.g. from federated `chat.x.com` / `call.x.com` remotes). */
  mergeOperations(ops: readonly DiscoveredGraphQLOperation[]): number {
    let added = 0;
    for (const op of ops) {
      if (!this.exactOps.has(op.name)) added += 1;
      this.exactOps.set(op.name, op);
      this.lowerOps.set(op.name.toLowerCase(), op);
      this.enrichedCache.delete(op.name);
    }
    return added;
  }

  /** Summary counts for diagnostics and logging. */
  stats(): {
    readonly build: string | null;
    readonly graphqlCount: number;
    readonly restCount: number;
    readonly providerCount: number;
    readonly generatedAt: string;
  } {
    return {
      build: this.raw.build,
      graphqlCount: this.exactOps.size,
      restCount: this.raw.rest.length,
      providerCount: Object.keys(this.cachedBindings ?? this.raw.providers ?? {}).length,
      generatedAt: this.raw.generatedAt,
    };
  }

  private withEnrichedArgs(op: DiscoveredGraphQLOperation): DiscoveredGraphQLOperation {
    const hasProviders = Boolean(op.providedVariables && op.providedVariables.length > 0);
    const hasReqArgs = Boolean(op.requiredArguments && op.requiredArguments.length > 0);
    if (hasProviders && hasReqArgs) return op;
    if (!this.bundlesDir) return op;

    let cached = this.enrichedCache.get(op.name);
    if (!cached) {
      const chunkPath = resolveContainedPath(this.bundlesDir, op.chunk);
      if (!chunkPath || !existsSync(chunkPath)) return op;
      try {
        const src = readFileSync(chunkPath, "utf8");
        cached = extractOperationArgsFromSource(src, op.name);
        this.enrichedCache.set(op.name, cached);
      } catch {
        return op;
      }
    }

    return {
      ...op,
      variables: op.variables && op.variables.length > 0 ? op.variables : cached.variables,
      providedVariables: hasProviders ? op.providedVariables : cached.providedVariables,
      requiredArguments: hasReqArgs ? op.requiredArguments : cached.requiredArguments,
    };
  }
}
