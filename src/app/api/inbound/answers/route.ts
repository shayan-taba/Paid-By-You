// The answer bot's webhook (ADR-021): the receiving provider posts each email sent to
// answers@ here. The raw message comes as the body (message/rfc822 or text/plain), or as
// JSON with the raw message in "raw". The provider is chosen by Phase 0's test; only this
// adapter changes with it.
//
// 200 once the message is stored and handled, whatever the outcome. 500 if something of ours
// failed: the provider retries, and the stored message is picked up where it stopped.
import { isAuthorised } from "@/lib/data/cron-auth";
import { botDeps } from "@/lib/bot/deps";
import { handleInbound } from "@/lib/bot/handle";
import { createAdminClient } from "@/lib/supabase/admin";

/** Bigger than any answer email; attachments aren't needed. */
const MAX_BYTES = 2_000_000;

export async function POST(request: Request) {
  if (!isAuthorised(request.headers.get("authorization"), process.env.INBOUND_SECRET)) {
    return new Response("Unauthorised", { status: 401 });
  }
  const body = await request.text();
  if (body.length > MAX_BYTES) return new Response("Too large", { status: 413 });
  let raw = body;
  if ((request.headers.get("content-type") ?? "").includes("application/json")) {
    const json = JSON.parse(body) as { raw?: unknown };
    if (typeof json.raw !== "string") {
      return new Response('JSON needs "raw", the whole message', { status: 400 });
    }
    raw = json.raw;
  }
  if (!raw.trim()) return new Response("Empty message", { status: 400 });

  try {
    const result = await handleInbound(raw, botDeps(createAdminClient()));
    return Response.json({ message: result.message, outcome: result.outcome });
  } catch (err) {
    console.error("answer bot", err);
    return new Response("Not handled; please retry", { status: 500 });
  }
}
