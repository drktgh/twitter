import { parseSync } from "oxc-parser";

interface AstNode {
  readonly type?: string;
  readonly value?: unknown;
  readonly source?: AstNode | null;
  readonly quasis?: readonly {
    readonly value?: { readonly cooked?: string; readonly raw?: string };
  }[];
  readonly expressions?: readonly unknown[];
  readonly [key: string]: unknown;
}

function readStaticString(node: unknown): string | null {
  if (!node || typeof node !== "object") return null;
  const n = node as AstNode;
  if (n.type === "Literal" && typeof n.value === "string") {
    return n.value;
  }
  if (
    n.type === "TemplateLiteral" &&
    Array.isArray(n.expressions) &&
    n.expressions.length === 0 &&
    Array.isArray(n.quasis) &&
    n.quasis.length === 1
  ) {
    const q = n.quasis[0]?.value;
    return typeof q?.cooked === "string" ? q.cooked : typeof q?.raw === "string" ? q.raw : null;
  }
  return null;
}

function walkAst(root: unknown, visit: (node: AstNode) => void): void {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || typeof current !== "object") continue;
    if (Array.isArray(current)) {
      for (let i = current.length - 1; i >= 0; i -= 1) stack.push(current[i]);
      continue;
    }
    const node = current as AstNode;
    if (typeof node.type === "string") visit(node);
    for (const val of Object.values(node)) {
      if (val && typeof val === "object") stack.push(val);
    }
  }
}

/**
 * Extract all static module specifiers (`import ... from "..."`, `export ... from "..."`,
 * and dynamic `import("...")`) from JS source using `oxc-parser`.
 * Resilient to minifiers, `__vitePreload` wrappers, and async/await rewrites.
 */

/** In-memory grep hit returned by {@link NetworkLogSnapshot.grep}. */

export function extractModuleSpecifiersFromAst(
  source: string,
  preparsedAst?: unknown,
): {
  readonly staticImports: readonly string[];
  readonly dynamicImports: readonly string[];
} {
  const staticImports = new Set<string>();
  const dynamicImports = new Set<string>();

  if (!preparsedAst && !source.includes("import") && !source.includes("export")) {
    return { staticImports: [], dynamicImports: [] };
  }

  try {
    const program = preparsedAst ?? parseSync("chunk.js", source, { sourceType: "module" }).program;
    walkAst(program, (node) => {
      if (
        node.type === "ImportDeclaration" ||
        node.type === "ExportAllDeclaration" ||
        node.type === "ExportNamedDeclaration"
      ) {
        const spec = readStaticString(node.source);
        if (spec) staticImports.add(spec);
      } else if (node.type === "ImportExpression") {
        const spec = readStaticString(node.source);
        if (spec) dynamicImports.add(spec);
      }
    });
  } catch {
    // Caller falls back to regex if syntax is non-standard or truncated.
  }

  return {
    staticImports: [...staticImports],
    dynamicImports: [...dynamicImports],
  };
}

/**
 * Rewrite an ES module's default export (`export default <expr>` or `export { <id> as default }`)
 * into a global assignment (`window.<globalName> = ...`) using `oxc-parser` AST spans.
 * Falls back cleanly to `null` if no default export is present.
 */
export function rewriteDefaultExportToGlobal(source: string, globalName: string): string | null {
  try {
    const parsed = parseSync("esm.js", source, { sourceType: "module" });
    const body = parsed.program.body as unknown as readonly (AstNode & {
      readonly start?: number;
      readonly end?: number;
      readonly declaration?: AstNode & { readonly start?: number; readonly end?: number };
      readonly specifiers?: readonly {
        readonly type?: string;
        readonly local?: { readonly name?: string };
        readonly exported?: { readonly name?: string; readonly value?: string };
      }[];
    })[];

    for (let i = body.length - 1; i >= 0; i -= 1) {
      const stmt = body[i];
      if (!stmt || typeof stmt.start !== "number" || typeof stmt.end !== "number") continue;

      if (stmt.type === "ExportDefaultDeclaration" && stmt.declaration) {
        const declStart = stmt.declaration.start;
        if (typeof declStart === "number") {
          const expr = source.slice(declStart, stmt.end).replace(/;\s*$/, "");
          return `${source.slice(0, stmt.start)}window.${globalName}=(${expr});${source.slice(stmt.end)}`;
        }
      }

      if (stmt.type === "ExportNamedDeclaration" && Array.isArray(stmt.specifiers)) {
        const defSpec = stmt.specifiers.find(
          (s) => s.exported?.name === "default" || s.exported?.value === "default",
        );
        const localName = defSpec?.local?.name;
        if (localName) {
          return `${source.slice(0, stmt.start)}window.${globalName}=${localName};${source.slice(stmt.end)}`;
        }
      }
    }
  } catch {
    // Fallback handled below
  }

  const exportAt = source.lastIndexOf("export default ");
  if (exportAt !== -1) {
    return `${source.slice(0, exportAt)}window.${globalName}=${source
      .slice(exportAt + "export default ".length)
      .replace(/;\s*$/, "")};`;
  }
  return null;
}

/** Build-hash-keyed warm-boot cache persisted in `cacheDir/runtime-discovery.json`. */
