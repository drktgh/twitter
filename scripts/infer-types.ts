import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { loadRecordedExchanges } from "../src/arena/recorder.ts";
import { loadCatalogFile } from "../src/discovery/catalog/index.ts";
import {
  detectSchemaDrift,
  formatDriftReport,
  generateInferredTypesToFile,
  inferCorpusFromCaptures,
  type InferredApiCorpus,
} from "../src/discovery/schema-infer.ts";

function getArg(flag: string, fallback: string): string {
  const idx = process.argv.indexOf(flag);
  const val = idx >= 0 ? process.argv[idx + 1] : undefined;
  return val && !val.startsWith("--") ? val : fallback;
}

const capturesDir = resolve(getArg("--captures", ".arena/captures"));
const catalogPath = resolve(getArg("--catalog", ".cache/x-apis.json"));
const outTypesPath = resolve(getArg("--out", "src/generated/x-api-types.d.ts"));
const corpusPath = resolve(getArg("--corpus", ".arena/inferred-corpus.json"));
const driftPath = resolve(getArg("--drift", ".arena/drift-report.md"));

const exchanges = loadRecordedExchanges(capturesDir);
const corpus = inferCorpusFromCaptures(exchanges);
const catalog = loadCatalogFile(catalogPath) ?? undefined;

const previousCorpus: InferredApiCorpus | null = existsSync(corpusPath)
  ? (JSON.parse(readFileSync(corpusPath, "utf8")) as InferredApiCorpus)
  : null;

const writtenTypes = generateInferredTypesToFile(outTypesPath, { corpus, catalog });
mkdirSync(dirname(corpusPath), { recursive: true });
writeFileSync(corpusPath, JSON.stringify(corpus, null, 2));

if (previousCorpus) {
  const drift = detectSchemaDrift(previousCorpus, corpus);
  mkdirSync(dirname(driftPath), { recursive: true });
  writeFileSync(driftPath, formatDriftReport(drift));
  process.stdout.write(
    `Drift report written to ${driftPath} (${drift.findings.length} findings)\n`,
  );
}

process.stdout.write(
  `Inferred ${writtenTypes} from ${exchanges.length} captures (${Object.keys(corpus.graphql).length} GraphQL, ${Object.keys(corpus.rest).length} REST, ${Object.keys(corpus.grpcWeb).length} gRPC-Web)\n`,
);
