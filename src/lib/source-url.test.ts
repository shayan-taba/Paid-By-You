import { afterEach, describe, expect, it, vi } from "vitest";
import { donateUrl, sourceCodeUrl } from "./source-url";

describe("sourceCodeUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is null when not set", () => {
    vi.stubEnv("SOURCE_CODE_URL", "");
    expect(sourceCodeUrl()).toBeNull();
  });

  it("returns an https address", () => {
    vi.stubEnv("SOURCE_CODE_URL", " https://github.com/example/paid-by-you ");
    expect(sourceCodeUrl()).toBe("https://github.com/example/paid-by-you");
  });

  it("ignores anything that isn't https", () => {
    vi.stubEnv("SOURCE_CODE_URL", "javascript:alert(1)");
    expect(sourceCodeUrl()).toBeNull();
    vi.stubEnv("SOURCE_CODE_URL", "not a url");
    expect(sourceCodeUrl()).toBeNull();
  });
});

describe("donateUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is null when not set", () => {
    vi.stubEnv("DONATE_URL", "");
    expect(donateUrl()).toBeNull();
  });

  it("returns an https address", () => {
    vi.stubEnv("DONATE_URL", "https://buymeacoffee.com/paidbyyounz");
    expect(donateUrl()).toBe("https://buymeacoffee.com/paidbyyounz");
  });

  it("ignores anything that isn't https", () => {
    vi.stubEnv("DONATE_URL", "http://buymeacoffee.com/paidbyyounz");
    expect(donateUrl()).toBeNull();
  });
});
