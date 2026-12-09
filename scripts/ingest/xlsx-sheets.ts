/**
 * Which sheets of an xlsx are hidden. DIA's files sometimes keep an older draft of the table
 * on a hidden sheet (Apr–Jun 2024 has one with a misspelt title and missing footnotes), so the
 * importer reads visible sheets first. read-excel-file doesn't say, so this reads
 * xl/workbook.xml straight from the zip.
 */
import { readFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";

function readZipEntry(zip: Buffer, wanted: string): Buffer | null {
  // End of central directory: the last 0x06054b50 in the file.
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && zip.readUInt32LE(p) === 0x02014b50; n++) {
    const method = zip.readUInt16LE(p + 10);
    const size = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const name = zip.toString("utf8", p + 46, p + 46 + nameLen);
    if (name === wanted) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      return method === 8 ? inflateRawSync(data) : method === 0 ? Buffer.from(data) : null;
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

const unescapeXml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

/** Names of hidden sheets. Empty if the workbook can't be read this way. */
export async function hiddenSheets(path: string): Promise<Set<string>> {
  const xml = readZipEntry(await readFile(path), "xl/workbook.xml")?.toString("utf8");
  const hidden = new Set<string>();
  for (const tag of xml?.match(/<(?:\w+:)?sheet\b[^>]*>/g) ?? []) {
    const name = tag.match(/\bname="([^"]*)"/)?.[1];
    const state = tag.match(/\bstate="([^"]*)"/)?.[1];
    if (name && state && state !== "visible") hidden.add(unescapeXml(name));
  }
  return hidden;
}
