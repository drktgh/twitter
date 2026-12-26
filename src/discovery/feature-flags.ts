import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseSync } from "oxc-parser";

/** JSON-serializable feature-switch value. */
export type FeatureValue =
  | string
  | number
  | boolean
  | null
  | readonly FeatureValue[]
  | { readonly [key: string]: FeatureValue };

export type FeatureFlagSource = "default" | "remote" | "override" | "unset";

export interface FeatureFlagEntry {
  readonly value: FeatureValue | null;
  readonly source: FeatureFlagSource;
  readonly default?: FeatureValue;
}

export interface FeatureSwitchDefaults {
  readonly keys: readonly string[];
  readonly defaults: Readonly<Record<string, FeatureValue>>;
}

export interface FeatureFlagsSnapshot {
  readonly settingsVersion: string | null;
  readonly bundleUrl: string | null;
  readonly runtimeCount: number;
  readonly summary: {
    readonly total: number;
    readonly default: number;
    readonly remote: number;
    readonly override: number;
    readonly unset: number;
  };
  readonly flags: Readonly<Record<string, FeatureFlagEntry>>;
}

interface AstNode {
  readonly type: string;
  readonly [key: string]: unknown;
}

const FEATURE_KEY_PATTERN = /^[a-z][a-z0-9_]*$/;
const MIN_KEYS_COUNT = 50;
const MIN_DOTTED_PARTS = 40;
const LONG_DOTTED_PATTERN = /`[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){40,}`/;

function isAstNode(value: unknown): value is AstNode {
  return typeof value === "object" && value !== null && "type" in value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function evalTemplateLiteral(node: AstNode): string | null {
  if (!Array.isArray(node.quasis) || !Array.isArray(node.expressions)) return null;
  const quasis = node.quasis;
  const exprs = node.expressions;
  if (quasis.length === 0) return null;

  let out = "";
  for (let i = 0; i < quasis.length; i += 1) {
    const quasi = quasis[i];
    if (!isAstNode(quasi) || !isRecord(quasi.value)) return null;
    const cooked = quasi.value.cooked ?? quasi.value.raw;
    if (typeof cooked !== "string") return null;
    out += cooked;

    if (i < exprs.length) {
      const evaluated = evalLiteral(exprs[i]);
      if (!evaluated) return null;
      const v = evaluated.value;
      if (v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        out += String(v);
      } else {
        return null;
      }
    }
  }
  return out;
}

function getPropertyKey(node: AstNode): string | null {
  const key = node.key;
  if (!isAstNode(key)) return null;
  if (node.computed === true) {
    const evaluated = evalLiteral(key);
    if (!evaluated) return null;
    if (
      typeof evaluated.value === "string" ||
      typeof evaluated.value === "number" ||
      typeof evaluated.value === "boolean"
    ) {
      return String(evaluated.value);
    }
    return null;
  }
  if (key.type === "Identifier" && typeof key.name === "string") return key.name;
  if (key.type === "Literal" && typeof key.value === "string") return key.value;
  if (key.type === "TemplateLiteral") return evalTemplateLiteral(key);
  return null;
}

function evalLiteral(node: unknown): { readonly ok: true; readonly value: FeatureValue } | null {
  while (isAstNode(node) && node.type === "ParenthesizedExpression") {
    node = node.expression;
  }
  if (!isAstNode(node)) return null;
  if (node.type === "NullLiteral") {
    return { ok: true, value: null };
  }
  if (node.type === "Literal") {
    const v = node.value;
    if (v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      return { ok: true, value: v };
    }
    return null;
  }
  if (node.type === "TemplateLiteral") {
    const str = evalTemplateLiteral(node);
    return str !== null ? { ok: true, value: str } : null;
  }
  if (node.type === "UnaryExpression") {
    const inner = evalLiteral(node.argument);
    if (!inner) return null;
    if (node.operator === "!") {
      return { ok: true, value: !inner.value };
    }
    if (node.operator === "-") {
      if (typeof inner.value === "number") {
        return { ok: true, value: -inner.value };
      }
      const coerced = Number(inner.value);
      return Number.isFinite(coerced) ? { ok: true, value: -coerced } : null;
    }
    if (node.operator === "+") {
      const coerced = Number(inner.value);
      return Number.isFinite(coerced) ? { ok: true, value: coerced } : null;
    }
    return null;
  }
  if (node.type === "BinaryExpression") {
    const left = evalLiteral(node.left);
    const right = evalLiteral(node.right);
    if (!left || !right) return null;
    if (node.operator === "+") {
      if (typeof left.value === "number" && typeof right.value === "number") {
        return { ok: true, value: left.value + right.value };
      }
      if (
        (typeof left.value === "string" ||
          typeof left.value === "number" ||
          typeof left.value === "boolean" ||
          left.value === null) &&
        (typeof right.value === "string" ||
          typeof right.value === "number" ||
          typeof right.value === "boolean" ||
          right.value === null)
      ) {
        return { ok: true, value: String(left.value) + String(right.value) };
      }
      return null;
    }
    if (node.operator === "-") {
      if (typeof left.value === "number" && typeof right.value === "number") {
        return { ok: true, value: left.value - right.value };
      }
      return null;
    }
    return null;
  }
  if (node.type === "CallExpression") {
    const callee = node.callee;
    if (
      isAstNode(callee) &&
      callee.type === "MemberExpression" &&
      callee.computed !== true &&
      isAstNode(callee.property) &&
      callee.property.type === "Identifier" &&
      callee.property.name === "split" &&
      Array.isArray(node.arguments) &&
      node.arguments.length >= 1
    ) {
      const target = evalLiteral(callee.object);
      const sep = evalLiteral(node.arguments[0]);
      if (target && typeof target.value === "string" && sep && typeof sep.value === "string") {
        const limit = node.arguments.length >= 2 ? evalLiteral(node.arguments[1]) : null;
        if (limit && typeof limit.value === "number") {
          return { ok: true, value: target.value.split(sep.value, limit.value) };
        }
        return { ok: true, value: target.value.split(sep.value) };
      }
    }
    return null;
  }
  if (node.type === "ArrayExpression" && Array.isArray(node.elements)) {
    const items: FeatureValue[] = [];
    for (const el of node.elements) {
      const parsed = evalLiteral(el);
      if (!parsed) return null;
      items.push(parsed.value);
    }
    return { ok: true, value: items };
  }
  if (node.type === "ObjectExpression" && Array.isArray(node.properties)) {
    const obj: Record<string, FeatureValue> = Object.create(null) as Record<string, FeatureValue>;
    for (const prop of node.properties) {
      if (!isAstNode(prop) || prop.type !== "Property") return null;
      const key = getPropertyKey(prop);
      if (!key) return null;
      const parsed = evalLiteral(prop.value);
      if (!parsed) return null;
      obj[key] = parsed.value;
    }
    return { ok: true, value: obj };
  }
  return null;
}

function walkAst(node: unknown, visit: (n: AstNode) => void): void {
  if (!isAstNode(node)) return;
  visit(node);
  for (const val of Object.values(node)) {
    if (Array.isArray(val)) {
      for (const item of val) walkAst(item, visit);
    } else if (isAstNode(val)) {
      walkAst(val, visit);
    }
  }
}

function extractDottedParts(raw: string): string[] | null {
  if (!raw.includes(".")) return null;
  const parts = raw.split(".");
  if (parts.length < MIN_DOTTED_PARTS) return null;
  for (const part of parts) {
    if (!FEATURE_KEY_PATTERN.test(part)) return null;
  }
  return parts;
}

/**
 * Extracts X feature-switch keys and static default values from a live startup JS bundle.
 */
export function extractFeatureSwitchDefaults(source: string): FeatureSwitchDefaults {
  const keys = new Set<string>();
  const defaults: Record<string, FeatureValue> = Object.create(null) as Record<
    string,
    FeatureValue
  >;

  let ast: unknown;
  try {
    ast = parseSync("feature-bundle.js", source, { sourceType: "module" }).program;
  } catch {
    const dotted = LONG_DOTTED_PATTERN.exec(source);
    if (dotted) {
      const raw = dotted[0].slice(1, -1);
      for (const part of raw.split(".")) {
        if (FEATURE_KEY_PATTERN.test(part)) keys.add(part);
      }
    }
    return { keys: [...keys].sort(), defaults };
  }

  // Locate the longest AST string/template literal consisting purely of dot-separated flag keys.
  let bestDottedParts: string[] = [];
  walkAst(ast, (node) => {
    let raw: string | null = null;
    if (node.type === "Literal" && typeof node.value === "string") {
      raw = node.value;
    } else if (
      node.type === "TemplateLiteral" &&
      Array.isArray(node.expressions) &&
      node.expressions.length === 0
    ) {
      raw = evalTemplateLiteral(node);
    }
    if (!raw || raw.length < 200) return;
    const parts = extractDottedParts(raw);
    if (parts && parts.length > bestDottedParts.length) {
      bestDottedParts = parts;
    }
  });
  for (const part of bestDottedParts) {
    keys.add(part);
  }

  let bestObj: AstNode | null = null;
  let bestOverlap = 0;

  walkAst(ast, (node) => {
    if (node.type !== "ObjectExpression" || !Array.isArray(node.properties)) return;
    if (node.properties.length < MIN_KEYS_COUNT) return;
    let overlap = 0;
    for (const prop of node.properties) {
      if (!isAstNode(prop) || prop.type !== "Property") continue;
      const key = getPropertyKey(prop);
      if (!key) continue;
      if (keys.size > 0 ? keys.has(key) : FEATURE_KEY_PATTERN.test(key)) {
        overlap += 1;
      }
    }
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestObj = node;
    }
  });

  if (bestObj !== null && bestOverlap >= 20) {
    const props = (bestObj as AstNode).properties;
    if (Array.isArray(props)) {
      for (const prop of props) {
        if (!isAstNode(prop) || prop.type !== "Property") continue;
        const key = getPropertyKey(prop);
        if (!key || !FEATURE_KEY_PATTERN.test(key)) continue;
        keys.add(key);
        const valNode = prop.value;
        const lit = evalLiteral(valNode);
        if (lit) {
          defaults[key] = lit.value;
        } else if (
          isAstNode(valNode) &&
          valNode.type === "ObjectExpression" &&
          Array.isArray(valNode.properties)
        ) {
          for (const inner of valNode.properties) {
            if (!isAstNode(inner) || inner.type !== "Property") continue;
            if (getPropertyKey(inner) === "value") {
              const innerLit = evalLiteral(inner.value);
              if (innerLit) defaults[key] = innerLit.value;
            }
          }
        }
      }
    }
  }

  return { keys: [...keys].sort(), defaults };
}

/** Merge bundle defaults with live runtime feature flags and optional overrides. */
export function mergeFeatureFlags(input: {
  readonly bundleUrl?: string | null;
  readonly settingsVersion?: string | null;
  readonly defaults: FeatureSwitchDefaults;
  readonly runtimeFlags?: Readonly<Record<string, unknown>>;
  readonly overrides?: Readonly<Record<string, unknown>>;
}): FeatureFlagsSnapshot {
  const allKeys = new Set<string>(input.defaults.keys);
  for (const key of Object.keys(input.runtimeFlags ?? {})) allKeys.add(key);
  for (const key of Object.keys(input.overrides ?? {})) allKeys.add(key);

  const flags: Record<string, FeatureFlagEntry> = Object.create(null) as Record<
    string,
    FeatureFlagEntry
  >;
  let defaultCount = 0;
  let remoteCount = 0;
  let overrideCount = 0;
  let unsetCount = 0;

  for (const key of [...allKeys].sort()) {
    const defVal = Object.hasOwn(input.defaults.defaults, key)
      ? input.defaults.defaults[key]
      : undefined;
    const hasOverride =
      input.overrides !== undefined && Object.prototype.hasOwnProperty.call(input.overrides, key);
    const hasRemote =
      input.runtimeFlags !== undefined &&
      Object.prototype.hasOwnProperty.call(input.runtimeFlags, key);

    if (hasOverride) {
      overrideCount += 1;
      flags[key] = {
        value: (input.overrides?.[key] as FeatureValue | null | undefined) ?? null,
        source: "override",
        ...(defVal !== undefined ? { default: defVal } : {}),
      };
    } else if (hasRemote) {
      remoteCount += 1;
      const raw = input.runtimeFlags?.[key];
      const val =
        raw && typeof raw === "object" && "value" in raw
          ? (raw as { readonly value: FeatureValue | null }).value
          : ((raw as FeatureValue | null | undefined) ?? null);
      flags[key] = {
        value: val,
        source: "remote",
        ...(defVal !== undefined ? { default: defVal } : {}),
      };
    } else if (defVal !== undefined) {
      defaultCount += 1;
      flags[key] = { value: defVal, source: "default" };
    } else {
      unsetCount += 1;
      flags[key] = { value: null, source: "unset" };
    }
  }

  return {
    settingsVersion: input.settingsVersion ?? null,
    bundleUrl: input.bundleUrl ?? null,
    runtimeCount: Object.keys(input.runtimeFlags ?? {}).length,
    summary: {
      total: allKeys.size,
      default: defaultCount,
      remote: remoteCount,
      override: overrideCount,
      unset: unsetCount,
    },
    flags,
  };
}

/** Load a cached `x-feature-flags.json` snapshot if it exists and is readable. */
export function loadFeatureFlagsFile(path: string): FeatureFlagsSnapshot | null {
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Partial<FeatureFlagsSnapshot> & {
      readonly bundle?: { readonly url?: string | null } | null;
    };
    if (!parsed.flags || typeof parsed.flags !== "object") return null;
    return {
      settingsVersion: parsed.settingsVersion ?? null,
      bundleUrl: parsed.bundleUrl ?? parsed.bundle?.url ?? null,
      runtimeCount: parsed.runtimeCount ?? 0,
      summary: parsed.summary ?? {
        total: Object.keys(parsed.flags).length,
        default: 0,
        remote: 0,
        override: 0,
        unset: 0,
      },
      flags: parsed.flags,
    };
  } catch {
    return null;
  }
}

/** Persist a feature-flags snapshot to disk atomically. */
export function saveFeatureFlagsFile(path: string, snapshot: FeatureFlagsSnapshot): void {
  const fullPath = resolve(path);
  mkdirSync(dirname(fullPath), { recursive: true });
  const tmpPath = `${fullPath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
  renameSync(tmpPath, fullPath);
}

/** Extract a flat `{ [flagName]: value }` map from a {@link FeatureFlagsSnapshot}. */
export function flattenFeatureFlags(snapshot: FeatureFlagsSnapshot): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const [key, entry] of Object.entries(snapshot.flags)) {
    if (entry.value !== null && entry.value !== undefined) {
      out[key] = entry.value;
    }
  }
  return out;
}
