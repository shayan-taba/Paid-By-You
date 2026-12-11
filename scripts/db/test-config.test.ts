import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { testConfig } from "./test-config";

const dev = readFileSync(resolve(import.meta.dirname, "../../supabase/config.jsonc"), "utf8");
const out = testConfig(dev);

describe("testConfig", () => {
  it("gives the test database its own project id", () => {
    expect(out).toContain('"project_id": "paid-for-you-test"');
  });

  it("moves every port so it can run next to the dev stack", () => {
    expect(out).toMatch(/"port": 54422,/);
    expect(out).toMatch(/"shadow_port": 54420,/);
    expect(out).toMatch(/"inspector_port": 8183,/);
    expect(out).not.toMatch(/^\s*"[a-z_]*port":\s*543\d\d,/m);
  });

  it("leaves commented-out ports alone", () => {
    expect(out).toContain('// "pop3_port": 54326');
  });

  it("switches off the services the tests don't need, and keeps the database side", () => {
    expect(out).toMatch(/"studio":\s*\{\s*"enabled": false/);
    expect(out).toMatch(/"storage":\s*\{\s*"enabled": false/);
    expect(out).toMatch(/"api":\s*\{\s*"enabled": true/);
  });
});
