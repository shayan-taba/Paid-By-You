/**
 * The invitation email numbers its choices, so an office can reply "Type of work: 2" or
 * "Where did the MP stay: 3". When an emailed reply is entered, a number in the reply file is
 * turned into the stored choice it stands for, in the email's order. Nothing else changes:
 * the words are entered as written, and the database checks every other rule.
 */
import type { ExpenseSource } from "../../src/lib/data/expense-columns";
import { ARRANGEMENT_KEYS, purposeKeys } from "./emails";

type Loose = Record<string, unknown>;

function pick<T extends string>(value: unknown, keys: readonly T[], what: string): unknown {
  const n =
    typeof value === "number" ? value : /^\s*\d+\s*$/.test(String(value)) ? Number(value) : null;
  if (n == null) return value;
  const key = keys[n - 1];
  if (!key) throw new Error(`${what} ${n} isn't one of the email's choices (1–${keys.length})`);
  return key;
}

/** The reply file's blocks, with numbered choices turned into stored ones. */
export function fromNumbers(
  blocks: Record<string, Loose & { entries?: Loose[] }>,
  source: ExpenseSource,
): Record<string, Loose & { entries?: Loose[] }> {
  const purposes = purposeKeys(source);
  return Object.fromEntries(
    Object.entries(blocks).map(([group, b]) => [
      group,
      {
        ...b,
        ...(b.arrangement != null
          ? { arrangement: pick(b.arrangement, ARRANGEMENT_KEYS, "Where they stayed") }
          : {}),
        ...(b.entries
          ? {
              entries: b.entries.map((e) => ({
                ...e,
                ...(e.purpose != null && e.purpose !== ""
                  ? { purpose: pick(e.purpose, purposes, "Type of work") }
                  : {}),
                ...(e.arrangement != null && e.arrangement !== ""
                  ? { arrangement: pick(e.arrangement, ARRANGEMENT_KEYS, "Type of stay") }
                  : {}),
              })),
            }
          : {}),
      },
    ]),
  );
}
