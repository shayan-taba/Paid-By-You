/**
 * The answer bot against a real database, in a test round, with the testing addresses.
 * Runs only with BOT_DB_TEST=1 and a local Supabase (NEXT_PUBLIC_SUPABASE_URL and
 * SUPABASE_SECRET_KEY), as CI's end-to-end job does; skipped otherwise. Replies are caught
 * here, never sent.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renderActionBlock, renderBlock } from "@/lib/answer-block/render";
import type { Mail } from "@/lib/mailer";
import { handleInbound, type BotDeps } from "./handle";
import { findInvitation, type FoundInvitation } from "./invitation";
import { testAddress } from "./mode";
import { renderStaffBlock } from "./staff";

const enabled = process.env.BOT_DB_TEST === "1";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const key = process.env.SUPABASE_SECRET_KEY ?? "";

const rand = Math.floor(Math.random() * 1e9);
const slug = `bot-test-${rand}`;
const official = `bot.test.${rand}@parliament.govt.nz`;
// A quarter far in the future, picked at random so runs against the same local database don't
// clash (rounds are unique per quarter and are never deleted). It has to be the latest round
// to be open, since a quarter closes when a later one is sent; afterAll unsends it, so the
// database's own rounds open again. Test mode accepts testing addresses for any round.
const year = 3000 + (rand % 5000);
const q = 1 + (Math.floor(rand / 1000) % 4);
const periodStart = `${year}-${String(q * 3 - 2).padStart(2, "0")}-01`;
const periodEnd = new Date(Date.UTC(year, q * 3, 0)).toISOString().slice(0, 10);
const quarter = `${year} Q${q}`;

let db: SupabaseClient;
let mpId: string;
let roundId: string;
let laterRoundId: string | undefined;
let releaseId: string;
let inv: FoundInvitation;
const sent: Mail[] = [];
/** Every reply, for BOT_DB_TEST_DUMP=<file> to write out for reading. */
const allSent: Mail[] = [];

const deps = (over: Partial<BotDeps> = {}): BotDeps => ({
  db,
  mode: "test",
  send: async (m) => {
    sent.push(m);
    allSent.push(m);
    return { id: null };
  },
  from: "Paid By You <answers@paidbyyou.nz>",
  contact: "hello@paidbyyou.nz",
  siteUrl: "http://localhost:3000",
  ...over,
});

let n = 0;
function email(from: string, body: string, headers: string[] = []): string {
  n++;
  return [
    `From: Office <${from}>`,
    "To: answers@paidbyyou.nz",
    `Subject: Re: your expenses ${n}`,
    `Message-ID: <bot-test-${rand}-${n}@example.test>`,
    "Content-Type: text/plain; charset=utf-8",
    ...headers,
    "",
    body,
    "",
  ].join("\r\n");
}

const check = <T>(r: { data: T; error: unknown }) => {
  if (r.error) throw r.error;
  return r.data;
};

const status = async () =>
  (
    check(
      await db
        .from("invitation_status")
        .select("status")
        .eq("invitation_id", inv.invitationId)
        .single(),
    ) as { status: string }
  ).status;

describe.skipIf(!enabled)("answer bot against the database (test mode)", () => {
  beforeAll(async () => {
    db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const mp = check(
      await db
        .from("mps")
        .insert({ slug, full_name: `Bot Test ${rand}`, official_email: official })
        .select("id")
        .single(),
    ) as { id: string };
    mpId = mp.id;
    check(
      await db.from("mp_terms").insert({
        mp_id: mpId,
        parliament_no: 47,
        started_on: "0999-01-01",
        ended_on: null,
        status: "sworn_in",
      }),
    );
    const cols = check(
      await db
        .from("expense_columns")
        .upsert(
          [
            {
              source: "parliament",
              label: "bot-test|wellington",
              key: "accommodation_wellington",
              comparison_group: "accommodation_wellington",
              name: "Wellington accommodation",
              in_total: true,
            },
            {
              source: "parliament",
              label: "bot-test|other",
              key: "accommodation_other",
              comparison_group: "accommodation_other",
              name: "Other accommodation",
              in_total: true,
            },
          ],
          { onConflict: "source,label" },
        )
        .select("id, label"),
    ) as { id: number; label: string }[];
    const release = check(
      await db
        .from("releases")
        .insert({
          source: "parliament",
          period_start: periodStart,
          period_end: periodEnd,
          version: 1000 + (rand % 30000),
          xlsx_url: `https://example.org/bot-test-${rand}.xlsx`,
          xlsx_sha256: rand.toString(16).padStart(64, "0"),
          published_at: new Date().toISOString(),
        })
        .select("id")
        .single(),
    ) as { id: string };
    releaseId = release.id;
    check(
      await db.from("expense_lines").insert(
        cols.map((c) => ({
          release_id: release.id,
          mp_id: mpId,
          column_id: c.id,
          amount_cents: c.label.endsWith("wellington") ? 500000 : 120000,
          reported_party: "X",
          reported_name: "x",
          source_row: 1,
        })),
      ),
    );
    const round = check(
      await db
        .from("disclosure_rounds")
        .insert({
          source: "parliament",
          period_start: periodStart,
          period_end: periodEnd,
          release_id: release.id,
        })
        .select("id")
        .single(),
    ) as { id: string };
    roundId = round.id;
    check(await db.rpc("prepare_round", { target_round: roundId }));
    check(
      await db
        .from("disclosure_rounds")
        .update({ invited_at: new Date().toISOString() })
        .eq("id", roundId),
    );
    check(
      await db
        .from("invitations")
        .update({ sent_at: new Date().toISOString(), sent_to: testAddress(slug) })
        .eq("round_id", roundId)
        .eq("mp_id", mpId),
    );
    check(await db.rpc("sync_official_senders"));
    const found = await findInvitation(db, { id: mpId, slug, name: `Bot Test ${rand}` }, quarter);
    if (!found) throw new Error("test invitation not found");
    inv = found;
  });

  afterAll(async () => {
    if (!enabled) return;
    if (process.env.BOT_DB_TEST_DUMP) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(
        process.env.BOT_DB_TEST_DUMP,
        allSent.map((m) => `To: ${m.to}\nSubject: ${m.subject}\n\n${m.text}`).join("\n\n=====\n\n"),
      );
    }
    for (const id of [roundId, laterRoundId].filter(Boolean)) {
      await db.from("invitations").update({ sent_at: null, sent_to: null }).eq("round_id", id);
      await db.from("disclosure_rounds").update({ invited_at: null }).eq("id", id);
    }
  });

  const filled = () =>
    renderBlock(inv.spec)
      .replace(/^(Where the MP stayed[^:]*:).*$/m, "$1 2")
      .replace(/^(Amount:).*$/m, "$1 1200")
      .replace(/^(Type of work[^:]*:).*$/m, "$1 2");

  it("publishes an answer from the MP's testing address, and replies only there", async () => {
    sent.length = 0;
    const raw = email(testAddress(slug), filled());
    const r = await handleInbound(raw, deps());
    expect(r.problems ?? []).toEqual([]);
    expect(r.outcome).toBe("accepted");
    expect(r.repliedTo).toBe(testAddress(slug));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(testAddress(slug));
    expect(sent[0]!.subject).toMatch(/^Published:/);
    expect(sent[0]!.headers?.["Auto-Submitted"]).toBe("auto-replied");
    expect(sent[0]!.text).toMatch(/\/withdraw\/[0-9a-f]{64}/);
    expect(await status()).toBe("answered");

    // The same email again does nothing.
    const again = await handleInbound(raw, deps());
    expect(again).toMatchObject({ duplicate: true, outcome: "accepted" });
    expect(sent).toHaveLength(1);
  });

  it("never expects the official address in test mode, and never emails it", async () => {
    sent.length = 0;
    const r = await handleInbound(email(official, filled()), deps());
    expect(r.outcome).toBe("sender_refused");
    expect(sent).toHaveLength(0);
  });

  it("refuses a block with a mistake, with the problem marked, to the testing address", async () => {
    sent.length = 0;
    const r = await handleInbound(
      email(testAddress(slug), filled().replace(/^Amount:.*$/m, "Amount: lots")),
      deps(),
    );
    expect(r.outcome).toBe("refused");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toMatch(/^Not published yet/);
    expect(sent[0]!.text).toMatch(/# <<< fix this/);
  });

  it("replies to every refusal from an allowed sender, not just the first", async () => {
    sent.length = 0;
    for (const amount of ["lots", "heaps"]) {
      const r = await handleInbound(
        email(testAddress(slug), filled().replace(/^Amount:.*$/m, `Amount: ${amount}`)),
        deps(),
      );
      expect(r.outcome).toBe("refused");
    }
    expect(sent).toHaveLength(2);
  });

  it("ignores automatic mail without replying", async () => {
    sent.length = 0;
    const r = await handleInbound(
      email(testAddress(slug), filled(), ["Auto-Submitted: auto-replied"]),
      deps(),
    );
    expect(r.outcome).toBe("ignored");
    expect(sent).toHaveLength(0);
  });

  it("declines, then withdraws a new answer by email", async () => {
    sent.length = 0;
    const d = await handleInbound(
      email(testAddress(slug), renderActionBlock(inv.spec, "decline")),
      deps(),
    );
    expect(d.outcome).toBe("accepted");
    expect(await status()).toBe("declined");

    const a = await handleInbound(email(testAddress(slug), filled()), deps());
    expect(a.outcome).toBe("accepted");
    const w = await handleInbound(
      email(testAddress(slug), renderActionBlock(inv.spec, "withdraw", "Sending a corrected one")),
      deps(),
    );
    expect(w.outcome).toBe("accepted");
    expect(await status()).toBe("withdrawn");
    expect(sent.map((m) => m.subject.split(":")[0])).toEqual(["Recorded", "Published", "Recorded"]);
    expect(sent.every((m) => m.to === testAddress(slug))).toBe(true);
  });

  it("checks staff changes in test mode without storing them", async () => {
    sent.length = 0;
    const r = await handleInbound(
      email(
        testAddress(slug),
        renderStaffBlock({ name: `Bot Test ${rand}`, slug }, "add-staff", "aide@mailpit.test"),
      ),
      deps(),
    );
    expect(r.outcome).toBe("accepted");
    expect(sent[0]!.text).toMatch(/Test mode: checked, but not stored/);
    const rows = check(
      await db.from("allowed_senders").select("address").eq("mp_id", mpId).eq("kind", "staff"),
    ) as unknown[];
    expect(rows).toHaveLength(0);
  });

  it("refuses changes once the next quarter is sent", async () => {
    const later = check(
      await db
        .from("disclosure_rounds")
        .insert({
          source: "parliament",
          period_start: `${year + 1}-01-01`,
          period_end: `${year + 1}-03-31`,
          release_id: releaseId,
          invited_at: new Date().toISOString(),
        })
        .select("id")
        .single(),
    ) as { id: string };
    laterRoundId = later.id;
    sent.length = 0;
    const r = await handleInbound(email(testAddress(slug), filled()), deps());
    expect(r.outcome).toBe("quarter_closed");
    expect(sent[0]!.subject).toMatch(/is closed$/);
  });

  it("live, says 'not accepted' only to senders whose domain passed DMARC", async () => {
    sent.length = 0;
    const authserv = "mx.receiver.example";
    const stranger = `stranger-${rand}@example.org`;
    const forged = await handleInbound(
      email(stranger, filled(), [
        `Authentication-Results: ${authserv}; dmarc=fail header.from=example.org`,
      ]),
      deps({ mode: "live", authservId: authserv }),
    );
    expect(forged.outcome).toBe("sender_refused");
    expect(sent).toHaveLength(0);

    const real = await handleInbound(
      email(stranger, filled(), [
        `Authentication-Results: ${authserv}; dmarc=pass header.from=example.org`,
      ]),
      deps({ mode: "live", authservId: authserv }),
    );
    expect(real.outcome).toBe("sender_refused");
    expect(sent.map((m) => m.to)).toEqual([stranger]);

    // Still once a day.
    await handleInbound(
      email(stranger, filled(), [
        `Authentication-Results: ${authserv}; dmarc=pass header.from=example.org`,
      ]),
      deps({ mode: "live", authservId: authserv }),
    );
    expect(sent).toHaveLength(1);
  });

  it("live, tells an unlisted parliament.govt.nz staffer how to be added", async () => {
    sent.length = 0;
    const authserv = "mx.receiver.example";
    const aide = `aide-${rand}@parliament.govt.nz`;
    const r = await handleInbound(
      email(aide, filled(), [
        `Authentication-Results: ${authserv}; dmarc=pass header.from=parliament.govt.nz`,
      ]),
      deps({ mode: "live", authservId: authserv }),
    );
    expect(r.outcome).toBe("sender_refused");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toMatch(new RegExp(`isn't on Bot Test ${rand}'s list`));
    expect(sent[0]!.text).toMatch(/add-staff form/);
  });

  it("live, tells another MP's address which MPs it can answer for", async () => {
    // A second MP, whose official address sends a block for the first.
    const otherSlug = `bot-test-b-${rand}`;
    const otherAddress = `bot.test.b.${rand}@parliament.govt.nz`;
    check(
      await db
        .from("mps")
        .insert({ slug: otherSlug, full_name: `Bot Other ${rand}`, official_email: otherAddress }),
    );
    check(await db.rpc("sync_official_senders"));
    sent.length = 0;
    const authserv = "mx.receiver.example";
    const r = await handleInbound(
      email(otherAddress, filled(), [
        `Authentication-Results: ${authserv}; dmarc=pass header.from=parliament.govt.nz`,
      ]),
      deps({ mode: "live", authservId: authserv }),
    );
    expect(r.outcome).toBe("sender_refused");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe(`Not accepted: this address can't answer for Bot Test ${rand}`);
    expect(sent[0]!.text).toMatch(
      new RegExp(`can answer for Bot Other ${rand}, but not for Bot Test ${rand}`),
    );
  });

  it("live, refuses testing addresses and test rounds, and doesn't reply to them", async () => {
    sent.length = 0;
    const r = await handleInbound(email(testAddress(slug), filled()), deps({ mode: "live" }));
    expect(r.outcome).toBe("sender_refused");
    expect(sent).toHaveLength(0);
  });
});
