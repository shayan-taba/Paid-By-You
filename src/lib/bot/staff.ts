/**
 * The staff-change block (ADR-003, ADR-020): sent from the MP's own address to add or remove
 * an address that may answer for them.
 *
 *   --- START OF ANSWER FORM ---
 *   MP: Jane Smith (jane-smith)
 *   Action: add-staff
 *   Staff address: alex.jones@parliament.govt.nz
 *   --- END OF ANSWER FORM ---
 */
import { END_MARKER, START_MARKER, normWords } from "@/lib/answer-block/fields";
import type { Problem } from "@/lib/answer-block/parse";

export const STAFF_ACTIONS = ["add-staff", "remove-staff"] as const;
export type StaffAction = (typeof STAFF_ACTIONS)[number];

/** The header's action, as readHeader normalises it ("add staff"), if it's a staff change. */
export function staffAction(normalisedAction: string | undefined): StaffAction | null {
  if (normalisedAction === "add staff") return "add-staff";
  if (normalisedAction === "remove staff") return "remove-staff";
  return null;
}

const ADDRESS = /^[^@\s<>"]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

/** The staff address from the block's lines, START and END included. */
export function parseStaffAddress(
  lines: string[],
): { ok: true; address: string } | { ok: false; problems: Problem[] } {
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*([^:]+?)\s*[:-]\s*(.*)$/.exec(lines[i]!);
    if (!m || normWords(m[1]!) !== "staff address") continue;
    const value = m[2]!
      .replace(/^mailto:/i, "")
      .replace(/^<|>$/g, "")
      .trim();
    if (!value) {
      return {
        ok: false,
        problems: [
          {
            line: i + 1,
            message: "Staff address is empty. Write the staff member's email address.",
          },
        ],
      };
    }
    if (!ADDRESS.test(value)) {
      return {
        ok: false,
        problems: [{ line: i + 1, message: `"${value}" isn't an email address.` }],
      };
    }
    return { ok: true, address: value.toLowerCase() };
  }
  return {
    ok: false,
    problems: [{ message: 'Add a line "Staff address: " with the staff member\'s email address.' }],
  };
}

export function renderStaffBlock(
  mp: { name: string; slug: string },
  action: StaffAction,
  address = "",
): string {
  return [
    START_MARKER,
    `MP: ${mp.name} (${mp.slug})`,
    `Action: ${action}`,
    `Staff address: ${address}`,
    END_MARKER,
  ].join("\n");
}
