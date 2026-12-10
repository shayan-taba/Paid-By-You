/**
 * Supabase returns errors as plain objects, which Next shows as "{code: ..., message: ...}"
 * with the message hidden. This turns one into a real Error that says what went wrong.
 */
type DbError = { message?: string; code?: string; details?: string | null; hint?: string | null };

const HINTS: Record<string, string> = {
  // undefined_column / undefined_table / undefined_function: the database is behind the code.
  "42703": "The database is missing a column the code uses. Run: pnpm exec supabase migration up",
  "42P01": "The database is missing a table the code uses. Run: pnpm exec supabase migration up",
  "42883": "The database is missing a function the code uses. Run: pnpm exec supabase migration up",
};

export function dbError(e: DbError, context?: string): Error {
  const parts = [
    context ? `${context}: ${e.message ?? "database error"}` : (e.message ?? "database error"),
  ];
  if (e.code) parts[0] += ` (${e.code})`;
  if (e.details) parts.push(e.details);
  if (e.hint) parts.push(e.hint);
  if (e.code && HINTS[e.code]) parts.push(HINTS[e.code]!);
  return new Error(parts.join(". "), { cause: e });
}
