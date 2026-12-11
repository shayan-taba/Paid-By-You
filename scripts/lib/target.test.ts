import { describe, expect, it } from "vitest";
import { isLocalUrl, isReadOnly, parseEnvFile } from "./target";

describe("isLocalUrl", () => {
  it("knows the local stack", () => {
    expect(isLocalUrl("http://127.0.0.1:54321")).toBe(true);
    expect(isLocalUrl("http://localhost:54321")).toBe(true);
  });
  it("treats anything else as hosted", () => {
    expect(isLocalUrl("https://abcd.supabase.co")).toBe(false);
    expect(isLocalUrl("not a url")).toBe(false);
  });
});

describe("isReadOnly", () => {
  it("lets listing commands through", () => {
    expect(isReadOnly("releases", [])).toBe(true);
    expect(isReadOnly("review", ["list"])).toBe(true);
    expect(isReadOnly("disclosure", ["status", "3f2a"])).toBe(true);
    expect(isReadOnly("ingest", ["--dir", "data/x"])).toBe(true);
  });
  it("asks for anything that may write", () => {
    expect(isReadOnly("releases", ["publish", "--all"])).toBe(false);
    expect(isReadOnly("review", ["accept", "12"])).toBe(false);
    expect(isReadOnly("disclosure", ["import-emails"])).toBe(false);
    expect(isReadOnly("disclosure", ["invite", "3f2a", "--send"])).toBe(false);
    expect(isReadOnly("ingest", ["--dir", "data/x", "--commit"])).toBe(false);
    expect(isReadOnly("mps:import-current", [])).toBe(false);
  });
});

describe("parseEnvFile", () => {
  it("reads KEY=value lines", () => {
    expect(
      parseEnvFile(
        '# hosted\nNEXT_PUBLIC_SUPABASE_URL="https://x.supabase.co"\n\nexport A=b # note\n',
      ),
    ).toEqual({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", A: "b" });
  });
});
