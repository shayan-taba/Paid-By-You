// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Next only finds server/client boundary mistakes at runtime, one page at a time. These
// checks read the source instead, so the same mistakes fail `pnpm test`:
//
// 1. A "use client" module may only export components (and types). Anything else, such as a
//    helper or a constant, becomes a client reference on the server: calling it throws, and
//    reading it gives a placeholder instead of the value. Shared helpers belong in a plain
//    module both sides import.
// 2. A server component can't pass a function to a client component. MUI components are all
//    client components, so this covers `component={NextLink}`, `sx={(t) => …}` and handlers
//    as well as our own client components.

const SRC = resolve(__dirname);

// Client exports that are meant to cross: MUI's ThemeProvider (itself a client component)
// takes the theme as a client reference, which is the documented App Router pattern.
const ALLOWED_CLIENT_EXPORTS = new Set(["theme.ts:theme"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const files = sourceFiles(SRC).map((path) => {
  const code = readFileSync(path, "utf8");
  return { path, rel: relative(SRC, path), code, client: /^\s*["']use client["']/.test(code) };
});
const clientPaths = new Set(files.filter((f) => f.client).map((f) => f.path));

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null;
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const candidate = base + ext;
    if (files.some((f) => f.path === candidate)) return candidate;
  }
  return null;
}

type Import = { names: string[]; spec: string };

function importsOf(code: string): Import[] {
  const out: Import[] = [];
  const re = /^import\s+(type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/gm;
  for (const m of code.matchAll(re)) {
    if (m[1]) continue;
    const names: string[] = [];
    const clause = m[2] ?? "";
    const named = clause.match(/\{([\s\S]*)\}/);
    if (named) {
      for (const part of (named[1] ?? "").split(",")) {
        const p = part.trim();
        if (!p || p.startsWith("type ")) continue;
        names.push(
          p
            .split(/\s+as\s+/)
            .pop()!
            .trim(),
        );
      }
    }
    const def = clause
      .replace(/\{[\s\S]*\}/, "")
      .replace(/,/g, "")
      .trim();
    if (def && !def.startsWith("*")) names.push(def);
    out.push({ names, spec: m[3] ?? "" });
  }
  return out;
}

const isComponentName = (name: string) => /^[A-Z][A-Za-z0-9]*$/.test(name);
const isScreamingCase = (name: string) => /^[A-Z][A-Z0-9_]*$/.test(name) && name.length > 1;

/** Opening tags of JSX elements with the given name, attributes included. */
function openingTags(code: string, name: string): string[] {
  const tags: string[] = [];
  const re = new RegExp(`<${name}(?=[\\s/>])`, "g");
  for (const m of code.matchAll(re)) {
    let depth = 0;
    let i = m.index! + m[0].length;
    for (; i < code.length; i++) {
      const c = code[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0 && code[i - 1] !== "=") break;
    }
    tags.push(code.slice(m.index!, i + 1));
  }
  return tags;
}

/** Attribute values in braces, e.g. `{() => x}` in `onClick={() => x}`. */
function braceAttributes(tag: string): { attr: string; value: string }[] {
  const out: { attr: string; value: string }[] = [];
  const re = /\s([A-Za-z][\w-]*)=\{/g;
  for (const m of tag.matchAll(re)) {
    let depth = 1;
    let i = m.index! + m[0].length;
    for (; i < tag.length && depth > 0; i++) {
      if (tag[i] === "{") depth++;
      else if (tag[i] === "}") depth--;
    }
    out.push({ attr: m[1] ?? "", value: tag.slice(m.index! + m[0].length, i - 1) });
  }
  return out;
}

describe("server/client boundary", () => {
  it("finds the client modules", () => {
    expect(clientPaths.size).toBeGreaterThan(0);
  });

  it('"use client" modules export only components', () => {
    const problems: string[] = [];
    for (const f of files.filter((x) => x.client)) {
      const re = /^export\s+(?:async\s+)?(?:const|let|function|class)\s+(\w+)/gm;
      for (const m of f.code.matchAll(re)) {
        const name = m[1] ?? "";
        if (ALLOWED_CLIENT_EXPORTS.has(`${f.rel}:${name}`)) continue;
        if (!isComponentName(name) || isScreamingCase(name)) problems.push(`${f.rel}: ${name}`);
      }
      for (const m of f.code.matchAll(/^export\s*\{([^}]*)\}/gm)) {
        for (const part of (m[1] ?? "").split(",")) {
          const name = part
            .trim()
            .split(/\s+as\s+/)
            .pop()!;
          if (name && !name.startsWith("type ") && !isComponentName(name)) {
            problems.push(`${f.rel}: ${name}`);
          }
        }
      }
    }
    expect(problems, 'move these into a module without "use client"').toEqual([]);
  });

  it("server modules import only components from client modules", () => {
    const problems: string[] = [];
    for (const f of files.filter((x) => !x.client)) {
      for (const imp of importsOf(f.code)) {
        const target = resolveImport(f.path, imp.spec);
        if (!target || !clientPaths.has(target)) continue;
        const targetRel = relative(SRC, target);
        for (const name of imp.names) {
          if (ALLOWED_CLIENT_EXPORTS.has(`${targetRel}:${name}`)) continue;
          if (!isComponentName(name) || isScreamingCase(name)) {
            problems.push(`${f.rel} imports ${name} from ${targetRel}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("server components pass no functions to client components", () => {
    const problems: string[] = [];
    for (const f of files.filter((x) => !x.client && x.path.endsWith(".tsx"))) {
      const clientNames = importsOf(f.code).flatMap((imp) => {
        const target = resolveImport(f.path, imp.spec);
        const isClient = imp.spec.startsWith("@mui/") || (target && clientPaths.has(target));
        return isClient ? imp.names.filter(isComponentName) : [];
      });
      for (const name of clientNames) {
        for (const tag of openingTags(f.code, name)) {
          for (const { attr, value } of braceAttributes(tag)) {
            const passesFunction =
              attr === "component" ||
              /^\s*(async\s+)?(\([^)]*\)|\w+)\s*=>/.test(value) ||
              /^\s*(async\s+)?function\b/.test(value) ||
              /^on[A-Z]/.test(attr);
            if (passesFunction) problems.push(`${f.rel}: <${name} ${attr}={…}>`);
          }
        }
      }
    }
    expect(problems, "wrap these in a small client component instead").toEqual([]);
  });
});
