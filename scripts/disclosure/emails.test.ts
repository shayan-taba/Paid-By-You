import { describe, expect, it } from "vitest";
import { invitationEmail, reminderEmail, type InvitationEmail } from "./emails";

const base: InvitationEmail = {
  mpName: "Aroha Tāne",
  source: "parliament",
  periodStart: "2027-01-01",
  periodEnd: "2027-03-31",
  deadline: new Date("2027-05-02T11:59:59Z"), // end of 2 May NZST... shown as NZ date
  link: "https://example.nz/respond/abc",
  blocks: [
    {
      group: "travel",
      officialCents: 1234500,
      outlier: true,
      outlierRule: "More than twice the median for comparable MPs this quarter",
    },
    { group: "accommodation_wellington", officialCents: 50000, outlier: false, outlierRule: null },
  ],
  firstOfTerm: true,
};
const from = { name: "Alex", contact: "hello@example.nz", siteUrl: "https://example.nz" };

describe("invitation email", () => {
  const { subject, text } = invitationEmail(base, from);

  it("opens with who is writing and why, then both ways to answer", () => {
    const lines = text.split("\n");
    expect(lines[0]).toBe("Kia ora Aroha Tāne MP,");
    expect(lines[2]).toContain("I'm Alex, and I run Paid By You");
    const seen = lines.find((l) => l.startsWith("Readers see your answers next to your figures"));
    expect(seen).toContain('"not described by the office"');
    expect(lines[4]).toContain("Parliament has published your expenses for Jan–Mar 2027");
    const online = text.indexOf("Online (recommended): https://example.nz/respond/abc");
    const reply = text.indexOf("Or simply reply to this email");
    const firstQuestion = text.indexOf("1. Travel");
    expect(online).toBeGreaterThan(text.indexOf("Answering is voluntary"));
    expect(reply).toBeGreaterThan(online);
    expect(firstQuestion).toBeGreaterThan(reply);
  });

  it("states the facts calmly, including that it's voluntary and not an OIA request", () => {
    expect(text).toContain("this is not a request under the Official Information Act");
    expect(text).toContain("Online answers are public as soon as they're submitted");
    expect(text).toContain("Emailed replies are entered by hand");
    expect(text).toContain('your figures are marked "No response"');
    expect(text).toContain("Sunday, 2 May 2027");
    expect(text).not.toMatch(/urgent|act now|final notice|immediately/i);
  });

  it("numbers the questions with the MP's figures, and flags only the outlier", () => {
    expect(text).toContain("1. Travel: $12,345");
    expect(text).toContain("2. Wellington accommodation: $500");
    expect(text.match(/above the published comparison rule/g)).toHaveLength(1);
    expect(text).toContain("3. Family travel");
    expect(text).toContain("4. Anything you'd like readers to know");
  });

  it("says what's in it for the MP, and how to check it's genuine", () => {
    expect(text).toContain("in your words rather than someone else's");
    expect(text).toContain("I'll never ask for a password, payment or bank details");
    expect(text).toContain("https://example.nz/about");
  });

  it("asks for up to 5 lines, with an example", () => {
    expect(text).toContain("Up to 5 lines, each with: amount, purpose, number of trips");
    expect(text).toContain("For example: $1,240");
    expect(text).toContain("That covers the whole figure.");
    expect(text).toContain('always when the purpose is "other"');
  });

  it("acknowledges nil figures without asking about them", () => {
    expect(text).toContain(
      "Nil this quarter, so nothing to explain: Other accommodation, Overseas travel (reported separately).",
    );
  });

  it("has one plain link and no tracking", () => {
    const links = text.match(/https?:\/\/\S+/g) ?? [];
    expect(links.every((l) => l.startsWith("https://example.nz"))).toBe(true);
    expect(text).not.toMatch(/utm_|bit\.ly|tinyurl/);
    expect(subject).toBe("Your Jan–Mar 2027 expenses: questions from Paid By You");
  });

  it("asks ministers about DIA figures, with who travelled", () => {
    const dia = invitationEmail({ ...base, source: "executive", firstOfTerm: false }, from).text;
    expect(dia).toContain("YOUR MINISTERIAL (DIA) FIGURES");
    expect(dia).toContain(
      "The Department of Internal Affairs has published your ministerial expenses",
    );
    expect(dia).toContain("share was for the minister, staff and spouse");
    expect(dia).not.toContain("Family travel");
    expect(dia).toContain("I'm Alex from Paid By You");
  });
});

describe("without a sender name", () => {
  it("writes as the Paid By You team", () => {
    const { text } = invitationEmail(base, { ...from, name: "" });
    expect(text).toContain("We're Paid By You (https://example.nz), an independent site");
    expect(text).toContain("We're inviting you");
    expect(text).toContain("We'll never ask for a password");
    expect(text).toContain("and we'll add them.");
    expect(text.trimEnd().split("\n").at(-2)).toBe("The Paid By You team");
    expect(text).not.toMatch(/\bI('m|'ll)?\b/);
    const reminder = reminderEmail({ ...base, answeredSoFar: 2 }, { ...from, name: "" }).text;
    expect(reminder).toContain("simply reply to our first email");
  });
});

describe("reminder email", () => {
  it("gives a count, never names", () => {
    const { text } = reminderEmail({ ...base, answeredSoFar: 18 }, from);
    expect(text).toContain("18 MPs have answered so far this quarter.");
    expect(reminderEmail({ ...base, answeredSoFar: 1 }, from).text).toContain("1 MP has answered");
  });
});
