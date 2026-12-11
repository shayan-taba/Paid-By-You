/** An https address from an environment variable, or null when it isn't set or isn't https. */
function httpsUrlFromEnv(name: string): string | null {
  const raw = process.env[name]?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Where the site's code can be read, from SOURCE_CODE_URL. Returns null when it isn't set or
 * isn't an https address, so the links are simply left out.
 */
export function sourceCodeUrl(): string | null {
  return httpsUrlFromEnv("SOURCE_CODE_URL");
}

/**
 * Where readers can chip in for running costs, from DONATE_URL (e.g. a Buy Me a Coffee page).
 * Returns null when it isn't set or isn't an https address, so the links are left out. Only
 * ever shown in the footer and on the How it works page, never beside an MP's figures.
 */
export function donateUrl(): string | null {
  return httpsUrlFromEnv("DONATE_URL");
}
