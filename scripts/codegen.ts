import { resolve } from "node:path";
import { loadCatalogFile } from "../src/discovery/catalog/index.ts";
import { generateCatalogTypesToFile } from "../src/discovery/codegen.ts";

function getArg(flag: string, fallback: string): string {
  const idx = process.argv.indexOf(flag);
  const val = idx >= 0 ? process.argv[idx + 1] : undefined;
  return val && !val.startsWith("--") ? val : fallback;
}

const catalogPath = resolve(getArg("--catalog", ".cache/x-apis.json"));
const outPath = resolve(getArg("--out", "src/generated/x-catalog.d.ts"));

const catalog = loadCatalogFile(catalogPath);
if (!catalog) {
  process.stderr.write(`Catalog file not found or invalid: ${catalogPath}\n`);
  process.exit(1);
}

const written = generateCatalogTypesToFile(catalog, outPath);
const fragCount =
  catalog.graphql.fragments && typeof catalog.graphql.fragments === "object"
    ? Object.keys(catalog.graphql.fragments).length
    : 0;
process.stdout.write(
  `Generated ${written} (${catalog.graphql.operations.length} GraphQL ops, ${fragCount} fragments, ${catalog.rest.length} REST endpoints)\n`,
);
