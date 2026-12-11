/**
 * Which database a script is about to change, and how hard that should be.
 *
 * `.env.local` always points at the local database. The hosted (production) database is only
 * reached through `pnpm prod <command>`, which loads `.env.production.local`, shows the target
 * and, for anything that may write, asks for "prod" to be typed. createScriptClient refuses a
 * hosted URL that didn't come through that path, so a stray edit to .env.local can't quietly
 * point every command at production.
 */

export const PROD_ENV_FILE = ".env.production.local";
export const PROD_MARKER = "PAID_BY_YOU_TARGET";

/** True for the local Supabase stack (and a Docker host alias for it). */
export function isLocalUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return ["127.0.0.1", "localhost", "::1", "[::1]", "host.docker.internal"].includes(host);
  } catch {
    return false;
  }
}

/** The script each `pnpm prod <command>` runs: the same ones as the package.json commands. */
export const PROD_COMMANDS: Record<string, string> = {
  ingest: "scripts/ingest/ingest-release.ts",
  "import:members": "scripts/ingest/import-members.ts",
  "mps:import-current": "scripts/mps/import-current-mps.ts",
  review: "scripts/review/review.ts",
  releases: "scripts/releases/releases.ts",
  photos: "scripts/photos/photos.ts",
  disclosure: "scripts/disclosure/disclosure.ts",
};

/**
 * Commands that only read, so they run without typing "prod". Anything not listed here asks,
 * including dry runs, since the line between a dry run and a write is one flag.
 */
export function isReadOnly(command: string, args: string[]): boolean {
  const [sub = ""] = args;
  switch (command) {
    case "releases":
      return sub === "" || sub === "list";
    case "review":
      return ["", "list", "show", "find"].includes(sub);
    case "disclosure":
      return ["", "list", "status", "emails"].includes(sub);
    case "photos":
      return sub === "" || sub === "status";
    case "ingest":
    case "import:members":
      // Without --commit these only read the files and print what they'd do.
      return !args.includes("--commit");
    default:
      return false;
  }
}

/** KEY=value lines, as Node's --env-file reads them (comments and blank lines skipped). */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2]!.trim();
    if (/^(["']).*\1$/.test(value)) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "");
    out[m[1]!] = value;
  }
  return out;
}
