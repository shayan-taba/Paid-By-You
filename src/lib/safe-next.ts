/**
 * Where to go after signing in: only our own office and admin pages, so a crafted link can't
 * send someone to another site ("//evil.example") or a lookalike path ("/officer").
 */
export function safeNext(next: unknown): string {
  const path = typeof next === "string" ? next : "";
  return /^\/(office|admin)(\/|\?|#|$)/.test(path) ? path : "/office";
}
