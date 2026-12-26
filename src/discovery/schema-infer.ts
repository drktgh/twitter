import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { RecordedExchange } from "../arena/recorder.ts";
import type { XApiCatalog } from "./catalog/index.ts";

/** Structural JSON schema inferred from live Arena captures. */
export type InferredSchema =
  | { readonly kind: "null" }
  | { readonly kind: "boolean" }
  | { readonly kind: "number" }
  | { readonly kind: "string"; readonly samples?: readonly string[] }
  | { readonly kind: "literal_union"; readonly values: readonly string[] }
  | { readonly kind: "array"; readonly items: InferredSchema }
  | {
      readonly kind: "object";
      readonly sampleCount: number;
      readonly typename?: string;
      readonly fields: Readonly<
        Record<string, { readonly schema: InferredSchema; readonly presentCount: number }>
      >;
    }
  | { readonly kind: "union"; readonly members: readonly InferredSchema[] }
  | { readonly kind: "unknown" };

export interface InferredEndpointEntry {
  readonly key: string;
  readonly sampleCount: number;
  readonly request: InferredSchema | null;
  readonly response: InferredSchema | null;
  readonly statuses: readonly number[];
  readonly errorCodes: readonly number[];
  readonly scenarios: readonly string[];
}

export interface InferredApiCorpus {
  readonly generatedAt: string;
  readonly totalExchanges: number;
  readonly graphql: Readonly<Record<string, InferredEndpointEntry>>;
  readonly rest: Readonly<Record<string, InferredEndpointEntry>>;
  readonly grpcWeb: Readonly<Record<string, InferredEndpointEntry>>;
}

export interface DriftFinding {
  readonly surface: "graphql" | "rest" | "grpcWeb";
  readonly key: string;
  readonly kind:
    | "added_endpoint"
    | "added_field"
    | "removed_field"
    | "now_optional"
    | "type_changed"
    | "new_error_code";
  readonly path: string;
  readonly detail: string;
}

export interface SchemaDriftReport {
  readonly generatedAt: string;
  readonly findings: readonly DriftFinding[];
  readonly summary: {
    readonly addedEndpoints: number;
    readonly addedFields: number;
    readonly removedFields: number;
    readonly nowOptional: number;
    readonly typeChanged: number;
    readonly newErrorCodes: number;
  };
}

const MAX_ENUM_VALUES = 12;
const ENUM_VALUE_RE = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;

function quoteKey(key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
}

function sanitizeComment(value: string): string {
  return value.replace(/[\r\n\u2028\u2029]+/g, " ").trim();
}

function createDict<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

/** Infer a structural {@link InferredSchema} from a single runtime JSON value. */
export function inferSchemaFromValue(value: unknown, depth = 0): InferredSchema {
  if (depth > 14) return { kind: "unknown" };
  if (value === null || value === undefined) return { kind: "null" };
  if (typeof value === "boolean") return { kind: "boolean" };
  if (typeof value === "number") return { kind: "number" };
  if (typeof value === "string") {
    if (ENUM_VALUE_RE.test(value)) {
      return { kind: "string", samples: [value] };
    }
    return { kind: "string" };
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return { kind: "array", items: { kind: "unknown" } };
    let acc = inferSchemaFromValue(value[0], depth + 1);
    for (let i = 1; i < value.length && i < 64; i += 1) {
      acc = mergeSchemas(acc, inferSchemaFromValue(value[i], depth + 1));
    }
    return { kind: "array", items: acc };
  }
  if (typeof value === "object") {
    const rec = value as Record<string, unknown>;
    const typename = typeof rec.__typename === "string" ? rec.__typename : undefined;
    const fields = createDict<{ readonly schema: InferredSchema; readonly presentCount: number }>();
    for (const [k, v] of Object.entries(rec)) {
      fields[k] = {
        schema: inferSchemaFromValue(v, depth + 1),
        presentCount: 1,
      };
    }
    return {
      kind: "object",
      sampleCount: 1,
      ...(typename ? { typename } : {}),
      fields,
    };
  }
  return { kind: "unknown" };
}

function mergeObjects(
  a: Extract<InferredSchema, { kind: "object" }>,
  b: Extract<InferredSchema, { kind: "object" }>,
): Extract<InferredSchema, { kind: "object" }> {
  const fields = createDict<{ readonly schema: InferredSchema; readonly presentCount: number }>();
  const keys = new Set<string>([...Object.keys(a.fields), ...Object.keys(b.fields)]);
  for (const k of keys) {
    const fa = Object.hasOwn(a.fields, k) ? a.fields[k] : undefined;
    const fb = Object.hasOwn(b.fields, k) ? b.fields[k] : undefined;
    if (fa && fb) {
      fields[k] = {
        schema: mergeSchemas(fa.schema, fb.schema),
        presentCount: fa.presentCount + fb.presentCount,
      };
    } else if (fa) {
      fields[k] = fa;
    } else if (fb) {
      fields[k] = fb;
    }
  }
  const typename = a.typename && a.typename === b.typename ? a.typename : undefined;
  return {
    kind: "object",
    sampleCount: a.sampleCount + b.sampleCount,
    ...(typename ? { typename } : {}),
    fields,
  };
}

function mergeStringLike(
  a: Extract<InferredSchema, { kind: "string" | "literal_union" }>,
  b: Extract<InferredSchema, { kind: "string" | "literal_union" }>,
): InferredSchema {
  const valsA = a.kind === "literal_union" ? a.values : a.samples;
  const valsB = b.kind === "literal_union" ? b.values : b.samples;
  if (!valsA || !valsB) return { kind: "string" };
  const merged = new Set<string>([...valsA, ...valsB]);
  if (merged.size > MAX_ENUM_VALUES) return { kind: "string" };
  const list = [...merged].sort();
  return list.length >= 2
    ? { kind: "literal_union", values: list }
    : { kind: "string", samples: list };
}

function flattenUnion(schema: InferredSchema): readonly InferredSchema[] {
  return schema.kind === "union" ? schema.members : [schema];
}

/** Merge two {@link InferredSchema} trees preserving optionality, nullability, and `__typename` unions. */
export function mergeSchemas(a: InferredSchema, b: InferredSchema): InferredSchema {
  if (a.kind === "unknown") return b;
  if (b.kind === "unknown") return a;

  if (a.kind === "union" || b.kind === "union") {
    const members: InferredSchema[] = [];
    for (const candidate of [...flattenUnion(a), ...flattenUnion(b)]) {
      let merged = false;
      for (let i = 0; i < members.length; i += 1) {
        const cur = members[i];
        if (!cur) continue;
        if (cur.kind === candidate.kind) {
          if (cur.kind === "object" && candidate.kind === "object") {
            if (cur.typename === candidate.typename) {
              members[i] = mergeObjects(cur, candidate);
              merged = true;
              break;
            }
          } else {
            members[i] = mergeSchemas(cur, candidate);
            merged = true;
            break;
          }
        } else if (
          (cur.kind === "string" || cur.kind === "literal_union") &&
          (candidate.kind === "string" || candidate.kind === "literal_union")
        ) {
          members[i] = mergeStringLike(cur, candidate);
          merged = true;
          break;
        }
      }
      if (!merged) members.push(candidate);
    }
    return members.length === 1 && members[0] ? members[0] : { kind: "union", members };
  }

  if (a.kind === b.kind) {
    if (a.kind === "null" || a.kind === "boolean" || a.kind === "number") return a;
    if (a.kind === "array" && b.kind === "array") {
      return { kind: "array", items: mergeSchemas(a.items, b.items) };
    }
    if (a.kind === "object" && b.kind === "object") {
      if (a.typename && b.typename && a.typename !== b.typename) {
        return { kind: "union", members: [a, b] };
      }
      return mergeObjects(a, b);
    }
    if (
      (a.kind === "string" || a.kind === "literal_union") &&
      (b.kind === "string" || b.kind === "literal_union")
    ) {
      return mergeStringLike(a, b);
    }
  }

  if (
    (a.kind === "string" || a.kind === "literal_union") &&
    (b.kind === "string" || b.kind === "literal_union")
  ) {
    return mergeStringLike(a, b);
  }

  return { kind: "union", members: [a, b] };
}

function finalizeEnums(schema: InferredSchema): InferredSchema {
  switch (schema.kind) {
    case "string":
      return { kind: "string" };
    case "array":
      return { kind: "array", items: finalizeEnums(schema.items) };
    case "object": {
      const fields = createDict<{
        readonly schema: InferredSchema;
        readonly presentCount: number;
      }>();
      for (const [k, f] of Object.entries(schema.fields)) {
        fields[k] = { schema: finalizeEnums(f.schema), presentCount: f.presentCount };
      }
      return {
        kind: "object",
        sampleCount: schema.sampleCount,
        ...(schema.typename ? { typename: schema.typename } : {}),
        fields,
      };
    }
    case "union":
      return { kind: "union", members: schema.members.map(finalizeEnums) };
    default:
      return schema;
  }
}

function mergeIntoBucket(
  bucket: Record<
    string,
    {
      key: string;
      sampleCount: number;
      request: InferredSchema | null;
      response: InferredSchema | null;
      statuses: Set<number>;
      errorCodes: Set<number>;
      scenarios: Set<string>;
    }
  >,
  ex: RecordedExchange,
): void {
  let entry = bucket[ex.key];
  if (!entry) {
    entry = {
      key: ex.key,
      sampleCount: 0,
      request: null,
      response: null,
      statuses: new Set(),
      errorCodes: new Set(),
      scenarios: new Set(),
    };
    bucket[ex.key] = entry;
  }
  entry.sampleCount += 1;
  entry.statuses.add(ex.status);
  entry.scenarios.add(ex.scenario);
  for (const code of ex.errorCodes) entry.errorCodes.add(code);

  const reqPayload = ex.requestVariables ?? ex.requestBody ?? ex.requestQuery;
  if (reqPayload !== undefined) {
    const reqSchema = inferSchemaFromValue(reqPayload);
    entry.request = entry.request ? mergeSchemas(entry.request, reqSchema) : reqSchema;
  }

  if (ex.ok && ex.responseBody !== null && ex.responseBody !== undefined) {
    const respSchema = inferSchemaFromValue(ex.responseBody);
    entry.response = entry.response ? mergeSchemas(entry.response, respSchema) : respSchema;
  }
}

/** Aggregate sanitized Flight Recorder captures into an {@link InferredApiCorpus}. */
export function inferCorpusFromCaptures(exchanges: readonly RecordedExchange[]): InferredApiCorpus {
  type MutableEntry = {
    key: string;
    sampleCount: number;
    request: InferredSchema | null;
    response: InferredSchema | null;
    statuses: Set<number>;
    errorCodes: Set<number>;
    scenarios: Set<string>;
  };
  const graphql = createDict<MutableEntry>();
  const rest = createDict<MutableEntry>();
  const grpcWeb = createDict<MutableEntry>();

  for (const ex of exchanges) {
    if (ex.kind === "graphql") mergeIntoBucket(graphql, ex);
    else if (ex.kind === "grpc-web") mergeIntoBucket(grpcWeb, ex);
    else mergeIntoBucket(rest, ex);
  }

  const freeze = (map: Record<string, MutableEntry>): Record<string, InferredEndpointEntry> => {
    const out = createDict<InferredEndpointEntry>();
    for (const k of Object.keys(map).sort()) {
      const e = map[k];
      if (!e) continue;
      out[k] = {
        key: e.key,
        sampleCount: e.sampleCount,
        request: e.request ? finalizeEnums(e.request) : null,
        response: e.response ? finalizeEnums(e.response) : null,
        statuses: [...e.statuses].sort((a, b) => a - b),
        errorCodes: [...e.errorCodes].sort((a, b) => a - b),
        scenarios: [...e.scenarios].sort(),
      };
    }
    return out;
  };

  return {
    generatedAt: new Date().toISOString(),
    totalExchanges: exchanges.length,
    graphql: freeze(graphql),
    rest: freeze(rest),
    grpcWeb: freeze(grpcWeb),
  };
}

/** Render an {@link InferredSchema} as a strict, `any`-free TypeScript type expression. */
export function renderInferredType(schema: InferredSchema, maxDepth = 8, depth = 0): string {
  if (depth > maxDepth) return "unknown";
  switch (schema.kind) {
    case "null":
      return "null";
    case "boolean":
      return "boolean";
    case "number":
      return "number";
    case "string":
      return "string";
    case "literal_union":
      return schema.values.map((v) => JSON.stringify(v)).join(" | ");
    case "array":
      return `readonly (${renderInferredType(schema.items, maxDepth, depth + 1)})[]`;
    case "object": {
      const entries = Object.entries(schema.fields).sort(([a], [b]) => a.localeCompare(b));
      if (entries.length === 0) return "Readonly<Record<string, unknown>>";
      const props = entries.map(([k, f]) => {
        const optional = f.presentCount < schema.sampleCount ? "?" : "";
        const rendered =
          k === "__typename" && schema.typename
            ? JSON.stringify(schema.typename)
            : renderInferredType(f.schema, maxDepth, depth + 1);
        return `readonly ${quoteKey(k)}${optional}: ${rendered}`;
      });
      return `{ ${props.join("; ")} }`;
    }
    case "union": {
      const parts = [
        ...new Set(schema.members.map((m) => renderInferredType(m, maxDepth, depth + 1))),
      ];
      return parts.join(" | ") || "unknown";
    }
    default:
      return "unknown";
  }
}

/**
 * Generate a strict, `any`-free TypeScript declaration file merging Layer 1
 * (optional static `XApiCatalog` `requiredArguments`) with Layer 2 (observed Arena corpus)
 * and augmenting `@drktgh/twitter`'s `TwitterGraphQLRegistry`, `TwitterRestRegistry`,
 * and `TwitterGrpcWebRegistry`.
 */
export function generateInferredTypes(options: {
  readonly corpus: InferredApiCorpus;
  readonly catalog?: XApiCatalog;
  readonly moduleName?: string;
  readonly maxDepth?: number;
}): string {
  const { corpus, catalog } = options;
  const moduleName = options.moduleName ?? "@drktgh/twitter";
  const maxDepth = options.maxDepth ?? 8;

  const lines: string[] = [
    "// Auto-generated by @drktgh/twitter Arena schema inference — do not edit manually.",
    `// Total observed exchanges: ${corpus.totalExchanges} (${sanitizeComment(corpus.generatedAt)})`,
    "",
  ];

  const renderGqlEntry = (name: string): string => {
    const entry = corpus.graphql[name];
    const catOp = catalog?.graphql.operations.find((o) => o.name === name);
    let reqType = entry?.request
      ? renderInferredType(entry.request, maxDepth)
      : "Readonly<Record<string, unknown>>";
    if (!entry?.request && catOp?.requiredArguments && catOp.requiredArguments.length > 0) {
      const fields = catOp.requiredArguments.map((arg) =>
        arg.isConditionBoolean
          ? `readonly ${quoteKey(arg.name)}: boolean`
          : `readonly ${quoteKey(arg.name)}?: unknown`,
      );
      reqType = `{ ${fields.join("; ")} }`;
    }
    const respType = entry?.response ? renderInferredType(entry.response, maxDepth) : "unknown";
    return `  readonly ${quoteKey(name)}: { readonly variables: ${reqType}; readonly response: ${respType} };`;
  };

  const gqlNames = Object.keys(corpus.graphql).sort();
  lines.push("export interface InferredGraphQLMap {");
  for (const name of gqlNames) {
    lines.push(renderGqlEntry(name));
  }
  lines.push("}", "");

  const restPaths = Object.keys(corpus.rest).sort();
  lines.push("export interface InferredRestMap {");
  for (const path of restPaths) {
    const entry = corpus.rest[path];
    const respType = entry?.response ? renderInferredType(entry.response, maxDepth) : "unknown";
    lines.push(`  readonly ${quoteKey(path)}: { readonly response: ${respType} };`);
  }
  lines.push("}", "");

  const grpcPaths = Object.keys(corpus.grpcWeb).sort();
  lines.push("export interface InferredGrpcWebMap {");
  for (const path of grpcPaths) {
    const entry = corpus.grpcWeb[path];
    const respType = entry?.response ? renderInferredType(entry.response, maxDepth) : "unknown";
    lines.push(`  readonly ${quoteKey(path)}: { readonly response: ${respType} };`);
  }
  lines.push("}", "");

  lines.push(`declare module ${JSON.stringify(moduleName)} {`);
  lines.push("  interface TwitterGraphQLRegistry extends InferredGraphQLMap {}");
  lines.push("  interface TwitterRestRegistry extends InferredRestMap {}");
  lines.push("  interface TwitterGrpcWebRegistry extends InferredGrpcWebMap {}");
  lines.push("}", "");

  return `${lines.join("\n")}\n`;
}

/** Write generated inferred TypeScript declarations to disk. */
export function generateInferredTypesToFile(
  outPath: string,
  options: {
    readonly corpus: InferredApiCorpus;
    readonly catalog?: XApiCatalog;
    readonly moduleName?: string;
    readonly maxDepth?: number;
  },
): string {
  const full = resolve(outPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, generateInferredTypes(options));
  return full;
}

function diffSchema(
  surface: "graphql" | "rest" | "grpcWeb",
  key: string,
  path: string,
  base: InferredSchema | null,
  cur: InferredSchema | null,
  findings: DriftFinding[],
): void {
  if (!base || !cur) return;
  if (base.kind !== cur.kind) {
    findings.push({
      surface,
      key,
      kind: "type_changed",
      path,
      detail: `${base.kind} -> ${cur.kind}`,
    });
    return;
  }
  if (base.kind === "object" && cur.kind === "object") {
    for (const [field, cf] of Object.entries(cur.fields)) {
      const bf = Object.hasOwn(base.fields, field) ? base.fields[field] : undefined;
      const fieldPath = path ? `${path}.${field}` : field;
      if (!bf) {
        findings.push({
          surface,
          key,
          kind: "added_field",
          path: fieldPath,
          detail: renderInferredType(cf.schema, 3),
        });
      } else {
        const wasRequired = bf.presentCount >= base.sampleCount;
        const isOptional = cf.presentCount < cur.sampleCount;
        if (wasRequired && isOptional) {
          findings.push({
            surface,
            key,
            kind: "now_optional",
            path: fieldPath,
            detail: `present ${cf.presentCount}/${cur.sampleCount}`,
          });
        }
        diffSchema(surface, key, fieldPath, bf.schema, cf.schema, findings);
      }
    }
    for (const field of Object.keys(base.fields)) {
      if (!Object.hasOwn(cur.fields, field)) {
        findings.push({
          surface,
          key,
          kind: "removed_field",
          path: path ? `${path}.${field}` : field,
          detail: "absent in current capture",
        });
      }
    }
  } else if (base.kind === "array" && cur.kind === "array") {
    diffSchema(surface, key, `${path}[]`, base.items, cur.items, findings);
  }
}

/** Compare a baseline {@link InferredApiCorpus} against a newer run to detect API drift. */
export function detectSchemaDrift(
  baseline: InferredApiCorpus,
  current: InferredApiCorpus,
): SchemaDriftReport {
  const findings: DriftFinding[] = [];

  for (const surface of ["graphql", "rest", "grpcWeb"] as const) {
    const baseMap = baseline[surface];
    const curMap = current[surface];
    for (const [key, curEntry] of Object.entries(curMap)) {
      const baseEntry = Object.hasOwn(baseMap, key) ? baseMap[key] : undefined;
      if (!baseEntry) {
        findings.push({
          surface,
          key,
          kind: "added_endpoint",
          path: key,
          detail: `${curEntry.sampleCount} samples`,
        });
        continue;
      }
      diffSchema(surface, key, "", baseEntry.response, curEntry.response, findings);
      for (const code of curEntry.errorCodes) {
        if (!baseEntry.errorCodes.includes(code)) {
          findings.push({
            surface,
            key,
            kind: "new_error_code",
            path: key,
            detail: `error code ${code}`,
          });
        }
      }
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    findings,
    summary: {
      addedEndpoints: findings.filter((f) => f.kind === "added_endpoint").length,
      addedFields: findings.filter((f) => f.kind === "added_field").length,
      removedFields: findings.filter((f) => f.kind === "removed_field").length,
      nowOptional: findings.filter((f) => f.kind === "now_optional").length,
      typeChanged: findings.filter((f) => f.kind === "type_changed").length,
      newErrorCodes: findings.filter((f) => f.kind === "new_error_code").length,
    },
  };
}

/** Render a {@link SchemaDriftReport} as concise Markdown. */
export function formatDriftReport(report: SchemaDriftReport): string {
  const lines: string[] = [
    "# Arena Schema Drift Report",
    "",
    `Generated: ${report.generatedAt}`,
    "",
    `- Added endpoints: ${report.summary.addedEndpoints}`,
    `- Added fields: ${report.summary.addedFields}`,
    `- Removed fields: ${report.summary.removedFields}`,
    `- Now optional: ${report.summary.nowOptional}`,
    `- Type changed: ${report.summary.typeChanged}`,
    `- New error codes: ${report.summary.newErrorCodes}`,
    "",
  ];
  if (report.findings.length === 0) {
    lines.push("No drift detected.");
  } else {
    lines.push("| Surface | Key | Kind | Path | Detail |", "|---|---|---|---|---|");
    for (const f of report.findings) {
      lines.push(
        `| \`${f.surface}\` | \`${f.key}\` | \`${f.kind}\` | \`${f.path || "(root)"}\` | ${f.detail} |`,
      );
    }
  }
  return `${lines.join("\n")}\n`;
}
