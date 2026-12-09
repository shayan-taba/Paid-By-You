/**
 * Reads and extends config/expense-columns.json, the column mappings for expense releases.
 * `pnpm review accept <id> --map-to <group>` adds entries through here; editing the file by
 * hand works just as well.
 */
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  indexMappings,
  mappingFileSchema,
  normaliseLabel,
  type ColumnMapping,
  type MappingIndex,
} from "../../src/lib/data/expense-columns";

export const MAPPINGS_FILE = resolve(process.cwd(), "config/expense-columns.json");

export async function readMappings(path = MAPPINGS_FILE): Promise<ColumnMapping[]> {
  const parsed = mappingFileSchema.safeParse(JSON.parse(await readFile(path, "utf8")));
  if (!parsed.success) {
    throw new Error(
      `${path} isn't valid:\n${parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n")}`,
    );
  }
  return parsed.data.columns;
}

export async function loadMappings(path = MAPPINGS_FILE): Promise<MappingIndex> {
  return indexMappings(await readMappings(path));
}

/** Adds one mapping. Refuses if that source and label are already mapped. */
export async function addMapping(entry: ColumnMapping, path = MAPPINGS_FILE) {
  const columns = await readMappings(path);
  const label = normaliseLabel(entry.label);
  if (columns.some((c) => c.source === entry.source && normaliseLabel(c.label) === label)) {
    throw new Error(`${entry.source} "${label}" is already in ${path}`);
  }
  const next = [...columns, { ...entry, label }];
  indexMappings(next); // throws on duplicates
  await writeFile(path, `${JSON.stringify({ columns: next }, null, 2)}\n`);
}
