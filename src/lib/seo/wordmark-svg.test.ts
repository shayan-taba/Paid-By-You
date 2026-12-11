import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WORDMARK_SVG } from "./wordmark-svg";

describe("WORDMARK_SVG", () => {
  it("matches the wordmark in public/brand", () => {
    const file = readFileSync(join(process.cwd(), "public/brand/paid-by-you-wordmark.svg"), "utf8");
    expect(WORDMARK_SVG).toBe(file.trim());
  });
});
