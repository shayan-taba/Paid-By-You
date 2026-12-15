/**
 * Every answer email in fixtures/answers is parsed as the bot will parse it, and must give its
 * expected result (ADR-015, ADR-020). Add real replies here as they're collected: save the
 * email as .eml, and write what it should give in a .expected.json beside it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { emailText } from "../../src/lib/answer-block/email";
import type { BlockSpec } from "../../src/lib/answer-block/fields";
import { parseBlock } from "../../src/lib/answer-block/parse";

const dir = join(__dirname, "fixtures", "answers");
const spec = JSON.parse(readFileSync(join(dir, "spec.json"), "utf8")) as BlockSpec;
const emails = readdirSync(dir).filter((f) => f.endsWith(".eml"));

type Expected =
  | { ok: true; action: string; answer?: unknown; over?: unknown; note?: string }
  | { ok: false; problems: string[] };

describe("answer email fixtures", () => {
  it("has fixtures", () => expect(emails.length).toBeGreaterThan(0));

  it.each(emails)("%s", async (file) => {
    const expected = JSON.parse(
      readFileSync(join(dir, file.replace(/\.eml$/, ".expected.json")), "utf8"),
    ) as Expected;
    const mail = await emailText(new Uint8Array(readFileSync(join(dir, file))));
    if (!mail.ok) {
      expect(expected.ok).toBe(false);
      if (!expected.ok) for (const p of expected.problems) expect(mail.message).toContain(p);
      return;
    }
    const r = parseBlock(mail.text, spec);
    if (!expected.ok) {
      expect(r.ok).toBe(false);
      const text = r.ok ? "" : r.problems.map((p) => p.message).join("\n");
      for (const p of expected.problems) expect(text).toContain(p);
      return;
    }
    if (!r.ok) throw new Error(r.problems.map((p) => `${p.line}: ${p.message}`).join("\n"));
    expect(r.action).toBe(expected.action);
    if (r.action === "explain" && expected.answer) expect(r.answer).toEqual(expected.answer);
    if (r.action === "explain" && expected.over) expect(r.over).toEqual(expected.over);
    if (r.action === "withdraw" && expected.note) expect(r.note).toBe(expected.note);
  });
});
