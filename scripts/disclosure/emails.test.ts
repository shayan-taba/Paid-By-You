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
    const reply = text.indexOf("Or reply to this email. Copy the questions below");
    const firstQuestion = text.indexOf("1. Travel");
    expect(online).toBeGreaterThan(text.indexOf("You can also decline"));
    expect(reply).toBeGreaterThan(online);
    expect(firstQuestion).toBeGreaterThan(reply);
  });

  it("states the facts calmly, including what declining shows, with no easy out", () => {
    expect(text).toContain(
      'You can also decline, online or by replying to this email. Your figures then show "Declined" for Jan–Mar 2027.',
    );
    expect(text).not.toMatch(/voluntary|Official Information Act|rather not|up to you/i);
    expect(text).toContain("Online answers are published the moment you submit them");
    expect(text).toContain("every emailed reply is read and entered by hand");
    expect(text).toContain('your figures are marked "No response"');
    expect(text).toContain("Sunday, 2 May 2027");
    expect(text).not.toMatch(/urgent|act now|final notice|immediately/i);
  });

  it("numbers the questions with the MP's figures, and doesn't ask about flags", () => {
    expect(text).toContain("1. Travel: $12,345");
    expect(text).toContain("2. Wellington accommodation: $500");
    expect(text).not.toMatch(/comparison rule|main reason/);
    expect(text).toContain("3. Family travel");
    expect(text).toContain("4. A note for readers (optional)");
  });

  it("says what's in it for the MP, and how to check it's genuine", () => {
    expect(text).toContain("in your words rather than someone else's");
    expect(text).toContain("I'll never ask for a password, payment or bank details");
    expect(text).toContain("https://example.nz/about");
  });

  it("reads like a form: blank fields to fill in, up to 8 expenses, with an example", () => {
    expect(text).toContain("Up to 8 expenses, each like this (copy it for each one):");
    expect(text).toMatch(
      /Any refund or adjustment \(only if money was paid back or corrected[^\n]*\n\s+Amount taken off: −\$\n\s+In your own words:/,
    );
    expect(text).toMatch(
      /Amount: \$\n\s+Type of work:\n\s+Number of trips:\n\s+Where \(NZ regions or cities, or countries\):\n\s+In your own words:/,
    );
    expect(text).toContain(
      "For example: Amount: $1,240 · Type of work: Electorate or constituency work",
    );
    expect(text).toContain("Plain sentences are fine too");
  });

  it("makes clear what the Wellington accommodation question asks", () => {
    expect(text).toContain(
      "Where did the MP stay in Wellington? (a home the MP owns, a place the MP rents, hotels or something else):",
    );
    expect(text).toContain("One answer covers the whole figure.");
    expect(text).toContain('always when the type of work is "other"');
  });

  it("sums up the terms and links to them", () => {
    expect(text).toContain("Your answer is published exactly as written");
    expect(text).toMatch(/Terms for offices: \S+\/office\/terms/);
  });

  it("acknowledges nil figures without asking about them", () => {
    expect(text).toContain("Nil this quarter, so nothing to explain: Other accommodation.");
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

  it("splits travel into its parts, and shows inter-parliamentary travel without asking", () => {
    const split = invitationEmail(
      {
        ...base,
        blocks: [
          {
            group: "travel",
            officialCents: 235000,
            outlier: false,
            outlierRule: null,
            parts: [
              { part: "domestic", officialCents: 35000, vipCents: 5000 },
              { part: "international", officialCents: 200000, vipCents: 0 },
            ],
          },
          {
            group: "reported_separately",
            officialCents: 400000,
            outlier: false,
            outlierRule: null,
          },
        ],
      },
      from,
    ).text;
    expect(split).toContain(
      "Domestic travel: $350 (includes $50 of VIP transport). Up to 8 expenses",
    );
    expect(split).toContain("International travel: $2,000. Up to 8 expenses");
    expect(split).toContain("Where (countries or cities):");
    expect(split).toContain("Inter-parliamentary travel: $4,000. These are official delegations");
    expect(split).toContain("2. Family travel");
  });

  it("shows a negative figure as a refund or adjustment, not as nil, and doesn't ask about it", () => {
    const text = invitationEmail(
      {
        ...base,
        blocks: [
          {
            group: "travel",
            officialCents: 300000,
            outlier: false,
            outlierRule: null,
            parts: [
              { part: "domestic", officialCents: -200000, vipCents: 0 },
              { part: "international", officialCents: 500000, vipCents: 0 },
            ],
          },
        ],
        adjustments: [{ group: "accommodation_wellington", officialCents: -1980000 }],
      },
      from,
    ).text;
    expect(text).toContain(
      "Domestic travel: -$2,000, a refund or adjustment.\n      About the refund (optional):",
    );
    expect(text).toContain(
      "Wellington accommodation: -$19,800, a refund or adjustment. Anything worth knowing about this refund is optional.",
    );
    expect(text).toContain("Nil this quarter, so nothing to explain: Other accommodation.");
    expect(text).not.toMatch(/Nil this quarter.*Wellington/);
  });
});

describe("HTML version", () => {
  const { text, html } = invitationEmail(base, from);

  it("writes the link out in full, with no banner, button, images, scripts or tracking", () => {
    expect(html).toContain('<a href="https://example.nz/respond/abc"');
    expect(html).toContain(
      'Answer online (recommended):</strong> <a href="https://example.nz/respond/abc" style="color:#1D4F73;">https://example.nz/respond/abc</a>',
    );
    expect(html).not.toMatch(/<img|<script|<link |@import|url\(|bgcolor|background:#5B3A84/i);
  });

  it("opens with the site name as text, styled like the logo", () => {
    expect(html).toContain('Paid By <span style="color:#5B3A84;">You</span>');
  });

  it("shows the figures in a table and keeps the fill-in lines", () => {
    expect(html).toContain("Your figures");
    expect(html).toContain("$12,345");
    expect(html).toContain("1. Travel: $12,345");
    expect(html).toContain("Amount: $");
    expect(html).toContain("Type of work:");
  });

  it("says nothing the text version doesn't", () => {
    for (const phrase of [
      'Your figures then show "Declined"',
      "Terms for offices: ",
      "https://example.nz/office/terms",
      "never ask for a password, payment or bank details",
      "Ngā mihi,",
    ]) {
      expect(text).toContain(phrase);
      expect(html).toContain(phrase);
    }
  });

  it("escapes names", () => {
    const { html: h } = invitationEmail({ ...base, mpName: "A <b>&</b> B" }, from);
    expect(h).toContain("Kia ora A &lt;b&gt;&amp;&lt;/b&gt; B MP,");
  });

  it("gives the reminder the same plain link", () => {
    const r = reminderEmail({ ...base, answeredSoFar: 3 }, from);
    expect(r.html).toContain('<a href="https://example.nz/respond/abc"');
    expect(r.html).toContain("3 MPs have answered so far");
  });
});
