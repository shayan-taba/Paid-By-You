/**
 * Runs one of the data commands against the production database.
 *
 *   pnpm prod releases                       read-only: runs straight away
 *   pnpm prod releases publish --all         may write: shows the target, asks you to type "prod"
 *   pnpm prod disclosure invite 3f2a9c1d --send
 *
 * Reads `.env.production.local` (gitignored) for NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY
 * and anything else the command needs, such as the email provider. `.env.local` isn't read, so
 * the local settings can't leak in. Commands: see PROD_COMMANDS in scripts/lib/target.ts.
 */
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import {
  PROD_COMMANDS,
  PROD_ENV_FILE,
  PROD_MARKER,
  isLocalUrl,
  isReadOnly,
  parseEnvFile,
} from "./lib/target";

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const script = command ? PROD_COMMANDS[command] : undefined;
  if (!script) {
    throw new Error(
      `Usage: pnpm prod <command> [args]. Commands: ${Object.keys(PROD_COMMANDS).join(", ")}.`,
    );
  }
  let text: string;
  try {
    text = await readFile(PROD_ENV_FILE, "utf8");
  } catch {
    throw new Error(
      `${PROD_ENV_FILE} not found. Copy .env.example to it and fill in the hosted project's ` +
        "URL and secret key (docs/setup.md, Production commands).",
    );
  }
  const env = parseEnvFile(text);
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !env.SUPABASE_SECRET_KEY) {
    throw new Error(`Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in ${PROD_ENV_FILE}.`);
  }
  if (isLocalUrl(url)) {
    throw new Error(`${PROD_ENV_FILE} points at a local database (${url}). Use pnpm ${command}.`);
  }

  const host = new URL(url).host;
  console.log(`PRODUCTION database: ${host}`);
  if (!isReadOnly(command!, args)) {
    if (!process.stdin.isTTY) {
      throw new Error('This may change production; run it in a terminal to type "prod".');
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    // Shown as you'd type it: an argument with spaces keeps its quotes. It's passed on as is.
    const shown = args.map((a) =>
      /^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`,
    );
    const answer = await rl.question(`pnpm ${command} ${shown.join(" ")}\nType "prod" to run it: `);
    rl.close();
    process.stdin.pause();
    if (answer.trim() !== "prod") {
      console.log("Not run.");
      return;
    }
  }

  const child = spawn(process.execPath, ["--import", "tsx", script, ...args], {
    stdio: "inherit",
    // The production file wins over anything already in the shell.
    env: { ...process.env, ...env, [PROD_MARKER]: "production" },
  });
  child.on("exit", (code) => process.exit(code ?? 1));
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
