import { describe, expect, it } from "vitest";
import { summaryReport, type DayRow } from "./daily";
import { authResults, loopReason, senderAuthenticated } from "./headers";
import { botMode, isTestRound, mayReplyTo, testAddress } from "./mode";
import { senderRefusedReply } from "./replies";
import { parseStaffAddress, staffAction } from "./staff";

const h = (key: string, value: string) => ({ key: key.toLowerCase(), value });

describe("loop safety", () => {
  it("ignores automatic mail", () => {
    expect(loopReason([h("Auto-Submitted", "auto-replied")])).toMatch(/Auto-Submitted/);
    expect(loopReason([h("Precedence", "bulk")])).toMatch(/bulk/);
    expect(loopReason([h("Return-Path", "<>")])).toMatch(/bounce/);
    expect(loopReason([h("X-PaidByYou", "bot")])).toMatch(/our own/);
  });
  it("answers ordinary mail", () => {
    expect(loopReason([h("Auto-Submitted", "no"), h("Return-Path", "<a@b.nz>")])).toBeNull();
  });
});

describe("sender checks (ADR-003, ADR-021)", () => {
  const ours = h(
    "Authentication-Results",
    "mx.receiver.example; dkim=pass header.d=parliament.govt.nz header.s=s1; spf=pass smtp.mailfrom=parliament.govt.nz; dmarc=pass (p=reject) header.from=parliament.govt.nz",
  );
  const forged = h(
    "Authentication-Results",
    "mx.receiver.example.evil; dmarc=pass header.from=parliament.govt.nz",
  );

  it("trusts only the receiving server's results", () => {
    expect(authResults([forged], "mx.receiver.example")).toEqual({});
    expect(authResults([ours, forged], "mx.receiver.example")).toMatchObject({
      dmarc: "pass",
      dmarcFrom: "parliament.govt.nz",
      dkim: "pass",
      dkimDomain: "parliament.govt.nz",
    });
    expect(authResults([ours], undefined)).toEqual({});
    // Only the first field counts: the receiving server prepends its own.
    expect(authResults([forged, ours], "mx.receiver.example")).toEqual({});
    const fakeOfOurs = h(
      "Authentication-Results",
      "mx.receiver.example; dmarc=pass header.from=parliament.govt.nz",
    );
    const realFail = h(
      "Authentication-Results",
      "mx.receiver.example; dmarc=fail header.from=parliament.govt.nz",
    );
    expect(authResults([realFail, fakeOfOurs], "mx.receiver.example").dmarc).toBe("fail");
  });

  it("needs DMARC pass for parliament.govt.nz, or DKIM pass when DMARC isn't reported", () => {
    const from = "mp@parliament.govt.nz";
    expect(senderAuthenticated({ dmarc: "pass", dmarcFrom: "parliament.govt.nz" }, from)).toBe(
      true,
    );
    expect(
      senderAuthenticated({ dmarc: "fail", dkim: "pass", dkimDomain: "parliament.govt.nz" }, from),
    ).toBe(false);
    expect(senderAuthenticated({ dkim: "pass", dkimDomain: "parliament.govt.nz" }, from)).toBe(
      true,
    );
    expect(senderAuthenticated({ dkim: "pass", dkimDomain: "govt.nz" }, from)).toBe(false);
    expect(senderAuthenticated({ dkim: "pass", dkimDomain: "evil.example" }, from)).toBe(false);
    expect(senderAuthenticated({ dmarc: "pass" }, "someone@gmail.com")).toBe(false);
    expect(senderAuthenticated({}, from)).toBe(false);
  });
});

describe("test mode", () => {
  it("is the default; live needs ANSWER_BOT_MODE=live", () => {
    expect(botMode({})).toBe("test");
    expect(botMode({ ANSWER_BOT_MODE: "live" })).toBe("live");
  });
  it("replies only to testing addresses in test mode, and never to them live", () => {
    expect(mayReplyTo(testAddress("jane-smith"), "test")).toBe(true);
    expect(mayReplyTo("jane.smith@parliament.govt.nz", "test")).toBe(false);
    expect(mayReplyTo("jane.smith@parliament.govt.nz", "live")).toBe(true);
    expect(mayReplyTo(testAddress("jane-smith"), "live")).toBe(false);
  });
  it("treats quarters before the first round as test rounds", () => {
    expect(isTestRound("2026-07-01")).toBe(true);
    expect(isTestRound("2027-01-01")).toBe(false);
  });
});

describe("staff changes", () => {
  it("reads the action and address", () => {
    expect(staffAction("add staff")).toBe("add-staff");
    expect(staffAction("remove staff")).toBe("remove-staff");
    expect(staffAction("explain")).toBeNull();
    const lines = [
      "--- START OF ANSWER ---",
      "MP: A (a)",
      "Action: add-staff",
      "Staff address: <Alex@Parliament.govt.nz>",
      "--- END OF ANSWER ---",
    ];
    expect(parseStaffAddress(lines)).toEqual({ ok: true, address: "alex@parliament.govt.nz" });
  });
  it("refuses a missing or broken address", () => {
    expect(parseStaffAddress(["Staff address:"]).ok).toBe(false);
    expect(parseStaffAddress(["Staff address: alex at parliament"]).ok).toBe(false);
    expect(parseStaffAddress(["MP: A"]).ok).toBe(false);
  });
});

describe("daily summary", () => {
  const row = (over: Partial<DayRow>): DayRow => ({
    id: 1,
    received_at: "2027-04-02T01:00:00Z",
    from_address: "a@parliament.govt.nz",
    subject: "Re",
    outcome: "accepted",
    problems: [],
    ...over,
  });
  it("is quiet when everything was accepted", () => {
    expect(summaryReport([row({}), row({ id: 2, outcome: "ignored" })])).toBeNull();
  });
  it("leads with allowed senders that failed the mail check", () => {
    const r = summaryReport([
      row({
        outcome: "sender_refused",
        problems: [{ message: "Allowed sender for a failed the mail check ({})" }],
      }),
      row({ id: 2, outcome: "refused", problems: [{ message: "Amount isn't a number" }] }),
    ])!;
    expect(r.subject).toMatch(/1 allowed sender/);
    expect(r.text).toMatch(/Amount isn't a number/);
  });
  it("lists replies that failed", () => {
    const r = summaryReport([row({ problems: [{ message: "Reply to a@b failed: x" }] })])!;
    expect(r.text).toMatch(/Reply to a@b failed/);
  });
});

describe("not accepted reply", () => {
  const contact = "hello@paidbyyou.nz";
  it("names the MPs a staff address can answer for, and how to be added for another", () => {
    const r = senderRefusedReply({
      contact,
      test: false,
      hint: { kind: "other_mps", allowedFor: ["Ann Lee", "Bo Tan"], target: "Cy Moa" },
    });
    expect(r.subject).toBe("Not accepted: this address can't answer for Cy Moa");
    expect(r.text).toMatch(/can answer for Ann Lee and Bo Tan, but not for Cy Moa/);
    expect(r.text).toMatch(/If you work for Cy Moa, ask them to add you/);
  });
  it("tells an unlisted parliament.govt.nz address how staff are added", () => {
    const r = senderRefusedReply({
      contact,
      test: false,
      hint: { kind: "not_added", target: "Cy Moa" },
    });
    expect(r.text).toMatch(/isn't on Cy Moa's list/);
    expect(r.text).toMatch(/add-staff form/);
    const noMp = senderRefusedReply({ contact, test: false, hint: { kind: "not_added" } });
    expect(noMp.text).toMatch(/isn't on any MP's list/);
  });
  it("asks other addresses to use parliament.govt.nz", () => {
    const r = senderRefusedReply({ contact, test: false, hint: { kind: "not_parliament" } });
    expect(r.text).toMatch(/from a parliament\.govt\.nz address/);
  });
});
