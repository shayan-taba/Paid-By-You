import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { MAX_BYTES } from "./worker.js";

const env = { BOT_URL: "https://site.example/api/inbound/answers", INBOUND_SECRET: "s".repeat(40) };
const RAW = "Authentication-Results: mx.cloudflare.net; dmarc=pass\r\nFrom: a@b\r\n\r\nhello\r\n";

function message(raw = RAW) {
  const bytes = new TextEncoder().encode(raw);
  return {
    rawSize: bytes.length,
    raw: new Response(bytes).body!,
    setReject: vi.fn(),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("answers@ Email Worker", () => {
  it("posts the raw message, unchanged, with the secret", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const m = message();
    await worker.email(m, env);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(env.BOT_URL);
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${env.INBOUND_SECRET}`,
    );
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe(RAW);
    expect(m.setReject).not.toHaveBeenCalled();
  });

  it("fails (so the sender retries) when the site is down", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 500 })),
    );
    await expect(worker.email(message(), env)).rejects.toThrow(/500/);
  });

  it("refuses for good what the site will never take", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 413 })),
    );
    const m = message();
    await worker.email(m, env);
    expect(m.setReject).toHaveBeenCalled();

    const big = { ...message(), rawSize: MAX_BYTES + 1 };
    await worker.email(big, env);
    expect(big.setReject).toHaveBeenCalled();
  });

  it("fails without its settings", async () => {
    await expect(worker.email(message(), {})).rejects.toThrow(/BOT_URL/);
  });
});
