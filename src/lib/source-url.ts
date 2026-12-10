/**
 * Where the site's code can be read, from SOURCE_CODE_URL. Returns null when it isn't set or
 * isn't an https address, so the links are simply left out.
 */
export function sourceCodeUrl(): string | null {
  const raw = process.env.SOURCE_CODE_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
